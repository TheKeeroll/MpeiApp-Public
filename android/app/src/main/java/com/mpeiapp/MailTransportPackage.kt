package com.mpeiapp

import com.facebook.react.ReactPackage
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
import java.net.CookieManager
import java.net.CookiePolicy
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
    private var session: Session? = null

    override fun getName() = "MpeiMailTransport"

    @ReactMethod
    fun open(login: String, password: String, promise: Promise) = executor.execute {
        if (session != null) {
            promise.reject("MAIL_BUSY", "A mail session is already active")
            return@execute
        }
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
        if (active != null) {
            runCatching { request(active, "/owa/logoff.owa").close() }
            active.client.connectionPool.evictAll()
        }
        promise.resolve(null)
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

    private fun resolve(promise: Promise, read: () -> String) {
        try {
            promise.resolve(read())
        } catch (error: MailHttpError) {
            promise.reject("MAIL_HTTP_${error.status}", "Mail server returned an error")
        } catch (_: Exception) {
            promise.reject("MAIL_NETWORK", "Mail server unavailable")
        }
    }

    private class MailHttpError(val status: Int) : Exception()

    companion object {
        private const val MAX_HTML_BYTES = 2L * 1024 * 1024
    }
}
