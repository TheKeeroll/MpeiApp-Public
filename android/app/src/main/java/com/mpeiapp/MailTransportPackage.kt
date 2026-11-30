package com.mpeiapp

import android.graphics.BitmapFactory
import android.net.Uri
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import okhttp3.Credentials
import okhttp3.JavaNetCookieJar
import okhttp3.OkHttpClient
import okhttp3.Request
import okio.buffer
import okio.sink
import java.io.File
import java.net.CookieManager
import java.net.CookiePolicy
import java.nio.ByteBuffer
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class MailTransportPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(MailTransport(context))

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}

private class MailTransport(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private data class Session(val client: OkHttpClient, val authorization: String)

    private val executor = Executors.newSingleThreadExecutor()
    private val previewDirectory = File(context.cacheDir, "mail-preview")
    private var session: Session? = null
    private var pdfFile: File? = null
    private var pdfPageFile: File? = null

    override fun getName() = "MpeiMailTransport"

    @ReactMethod
    fun open(login: String, password: String, promise: Promise) = executor.execute {
        if (session != null) {
            promise.reject("MAIL_BUSY", "A mail session is already active")
            return@execute
        }
        clearPreview()
        val client = OkHttpClient.Builder()
            .cookieJar(JavaNetCookieJar(CookieManager(null, CookiePolicy.ACCEPT_ORIGINAL_SERVER)))
            .followRedirects(false)
            .followSslRedirects(false)
            .retryOnConnectionFailure(false)
            .callTimeout(15, TimeUnit.SECONDS)
            .build()
        val active = Session(client, Credentials.basic(login, password, Charsets.UTF_8))
        session = active
        resolve(promise) { read(active, "/owa/?modurl=0") }
    }

    @ReactMethod
    fun get(path: String, promise: Promise) = executor.execute {
        resolve(promise) {
            val active = session ?: error("No active mail session")
            require(path.startsWith("/owa/?"))
            read(active, path)
        }
    }

    @ReactMethod
    fun close(promise: Promise) = executor.execute {
        val active = session
        session = null
        clearPreview()
        if (active != null) {
            runCatching { request(active, "/owa/logoff.owa").close() }
            active.client.connectionPool.evictAll()
        }
        promise.resolve(null)
    }

    @ReactMethod
    fun previewAttachment(path: String, kind: String, promise: Promise) = executor.execute {
        resolve(promise) {
            val active = session ?: error("No active mail session")
            require(path.startsWith("/owa/attachment.ashx?") && path.length <= 8192)
            require(kind in setOf("image", "pdf", "text"))
            clearPreview()
            try {
                request(active, path).use { response ->
                    if (!response.isSuccessful) throw MailHttpError(response.code)
                    val body = response.body ?: error("Empty attachment")
                    val contentType = body.contentType()
                    val mime = contentType?.let { it.type + "/" + it.subtype }
                    val allowed = when (kind) {
                        "image" -> IMAGE_MIME_TYPES
                        "pdf" -> setOf("application/pdf")
                        else -> setOf("text/plain")
                    }
                    check(mime == null || mime == "application/octet-stream" || mime in allowed)
                    val limit = if (kind == "text") MAX_TEXT_BYTES else MAX_ATTACHMENT_BYTES
                    val source = body.source()
                    if (body.contentLength() > limit || source.request(limit + 1)) {
                        throw MailAttachmentTooLarge()
                    }
                    if (kind == "text") {
                        val charset = contentType?.charset(Charsets.UTF_8) ?: Charsets.UTF_8
                        val text = charset.newDecoder().decode(ByteBuffer.wrap(source.readByteArray()))
                            .toString().removePrefix("\uFEFF")
                        check('\u0000' !in text)
                        return@use Arguments.createMap().apply {
                            putString("kind", "text")
                            putString("text", text)
                        }
                    }

                    val file = newPreviewFile(if (kind == "pdf") ".pdf" else ".image")
                    file.sink().buffer().use { source.readAll(it) }
                    if (kind == "pdf") {
                        pdfFile = file
                        renderPdfPage(0)
                    } else {
                        val dimensions = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                        BitmapFactory.decodeFile(file.path, dimensions)
                        val width = dimensions.outWidth
                        val height = dimensions.outHeight
                        check(dimensions.outMimeType in IMAGE_MIME_TYPES && width > 0 && height > 0 &&
                            width.toLong() * height <= MAX_IMAGE_PIXELS)
                        imagePreview(file, width, height)
                    }
                }
            } catch (error: Exception) {
                clearPreview()
                throw error
            }
        }
    }

    @ReactMethod
    fun previewPdfPage(index: Int, promise: Promise) = executor.execute {
        resolve(promise) { renderPdfPage(index) }
    }

    @ReactMethod
    fun releaseAttachment(promise: Promise) = executor.execute {
        clearPreview()
        promise.resolve(null)
    }

    private fun newPreviewFile(extension: String): File {
        check(previewDirectory.isDirectory || previewDirectory.mkdirs())
        return File.createTempFile("attachment-", extension, previewDirectory)
    }

    private fun clearPreview() {
        pdfFile = null
        pdfPageFile = null
        previewDirectory.listFiles()?.forEach { it.delete() }
    }

    private fun imagePreview(file: File, width: Int, height: Int) = Arguments.createMap().apply {
        putString("kind", "image")
        putString("uri", Uri.fromFile(file).toString())
        putInt("width", width)
        putInt("height", height)
    }

    private fun renderPdfPage(index: Int): Any {
        val source = pdfFile ?: error("No PDF attachment")
        val rendered = newPreviewFile(".png")
        try {
            val page = renderMailPdfPage(reactApplicationContext, source, rendered, index)
            pdfPageFile?.delete()
            pdfPageFile = rendered
            return imagePreview(rendered, page.width, page.height).apply {
                putInt("pageCount", page.count)
            }
        } catch (error: Exception) {
            rendered.delete()
            throw error
        }
    }

    private fun read(active: Session, path: String): String = request(active, path).use {
        if (!it.isSuccessful) throw MailHttpError(it.code)
        val body = it.body ?: error("Empty response")
        val source = body.source()
        check(!source.request(MAX_HTML_BYTES + 1))
        source.readString(body.contentType()?.charset(Charsets.UTF_8) ?: Charsets.UTF_8)
    }

    private fun request(active: Session, path: String) =
        active.client.newCall(Request.Builder()
            .url("https://mail.mpei.ru" + path)
            .header("Authorization", active.authorization)
            .build()).execute()

    private fun resolve(promise: Promise, read: () -> Any) {
        try {
            promise.resolve(read())
        } catch (error: MailHttpError) {
            promise.reject("MAIL_HTTP_${error.status}", "Mail server returned an error")
        } catch (_: MailAttachmentTooLarge) {
            promise.reject("MAIL_ATTACHMENT_SIZE", "Attachment is too large to preview")
        } catch (_: Exception) {
            promise.reject("MAIL_NETWORK", "Mail server unavailable")
        }
    }

    private class MailHttpError(val status: Int) : Exception()
    private class MailAttachmentTooLarge : Exception()

    companion object {
        private const val MAX_HTML_BYTES = 2L * 1024 * 1024
        private const val MAX_ATTACHMENT_BYTES = 12L * 1024 * 1024
        private const val MAX_TEXT_BYTES = 256L * 1024
        private const val MAX_IMAGE_PIXELS = 12_000_000L
        private val IMAGE_MIME_TYPES = setOf("image/png", "image/jpeg")
    }
}
