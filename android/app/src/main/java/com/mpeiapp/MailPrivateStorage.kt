package com.mpeiapp

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import java.io.File
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal class MailEncryptedFile(file: File, private val alias: String) {
    private val atomic = AtomicFile(file)

    fun read(): ByteArray {
        val encrypted = atomic.readFully()
        require(encrypted.size > IV_BYTES)
        val key = keyStore().getKey(alias, null) as SecretKey
        val cipher = Cipher.getInstance(CIPHER)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, encrypted, 0, IV_BYTES))
        return cipher.doFinal(encrypted, IV_BYTES, encrypted.size - IV_BYTES)
    }

    fun write(bytes: ByteArray) {
        val key = keyStore().getKey(alias, null) as? SecretKey ?: KeyGenerator
            .getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
            .apply {
                init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                    .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                    .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                    .build())
            }.generateKey()
        val cipher = Cipher.getInstance(CIPHER)
        cipher.init(Cipher.ENCRYPT_MODE, key)
        require(cipher.iv.size == IV_BYTES)
        val encrypted = cipher.doFinal(bytes)
        val output = atomic.startWrite()
        try {
            output.write(cipher.iv)
            output.write(encrypted)
            atomic.finishWrite(output)
        } catch (error: Exception) {
            atomic.failWrite(output)
            throw error
        }
    }

    private fun keyStore() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    companion object {
        private const val CIPHER = "AES/GCM/NoPadding"
        private const val IV_BYTES = 12
    }
}

internal class MailOfflineStorage(noBackupDir: File) {
    private val directory = File(noBackupDir, "mail-offline")
    private val index = MailEncryptedFile(File(directory, "inbox"), KEY)

    fun readIndex() = index.read().toString(Charsets.UTF_8)

    fun saveIndex(data: String, paths: List<String>): List<String> {
        index.write(data.toByteArray(Charsets.UTF_8))
        val keep = paths.mapTo(mutableSetOf(), ::fileName)
        directory.listFiles()?.filter { it.name != "inbox" && it.name !in keep }?.forEach { it.delete() }
        return available(paths)
    }

    fun available(paths: List<String>) = paths.filter { File(directory, fileName(it)).isFile }

    fun saveAttachment(path: String, bytes: ByteArray) = encryptedAttachment(path).write(bytes)

    fun readAttachment(path: String) = encryptedAttachment(path).read()

    fun clear() { check(directory.deleteRecursively()) }

    private fun encryptedAttachment(path: String) = MailEncryptedFile(File(directory, fileName(path)), KEY)

    private fun fileName(path: String): String {
        val hash = MessageDigest.getInstance("SHA-256").digest(path.toByteArray(Charsets.UTF_8))
        return hash.joinToString("") { "%02x".format(it) }
    }

    companion object {
        private const val KEY = "com.mpeiapp.mail.offline"
    }
}
