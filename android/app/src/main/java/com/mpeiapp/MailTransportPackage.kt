package com.mpeiapp

import android.graphics.BitmapFactory
import android.net.Uri
import android.util.Log
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import okhttp3.HttpUrl
import okhttp3.JavaNetCookieJar
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okio.buffer
import okio.sink
import java.io.File
import java.net.CookieManager
import java.net.CookiePolicy
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class MailTransportPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(MailTransport(context))

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}

private class MailTransport(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val executor = Executors.newSingleThreadExecutor()
    private val previewDirectory = File(context.cacheDir, "mail-preview")
    private var session: OkHttpClient? = null
    private var pdfFile: File? = null
    private var pdfPageFile: File? = null

    override fun getName() = "MpeiMailTransport"

    @ReactMethod
    fun open(form: String, promise: Promise) = executor.execute {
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
        session = client
        resolve(promise) {
            val logon = Request.Builder()
                .url(ORIGIN + "/CookieAuth.dll?Logon")
                .header("Origin", ORIGIN)
                .header("Referer", LOGON_PAGE)
                .header("Cookie", "PBack=0")
                .post(form.toRequestBody(FORM_CONTENT_TYPE))
                .build()
            client.newCall(logon).execute().use { response ->
                val target = redirectTarget(response)
                if (isLogonPage(target)) throw MailHttpError(401)
                if (target?.encodedPath != "/owa/" && target?.encodedPath != "/owa") {
                    throw MailHttpError(response.code)
                }
            }
            read(client, "/owa/")
        }
    }

    @ReactMethod
    fun get(path: String, promise: Promise) = executor.execute {
        resolve(promise) {
            val active = session ?: error("No active mail session")
            require(path == "/owa/" || path.startsWith("/owa/?"))
            read(active, path)
        }
    }

    @ReactMethod
    fun markUnread(path: String, form: String, promise: Promise) = executor.execute {
        resolve(promise) {
            val active = session ?: error("No active mail session")
            require(path.startsWith("/owa/?ae=Folder&"))
            val command = Request.Builder().url(ORIGIN + path)
                .header("Origin", ORIGIN)
                .header("Referer", ORIGIN + path)
                .post(form.toRequestBody(FORM_CONTENT_TYPE)).build()
            val html = active.newCall(command).execute().use { response ->
                if (redirectTarget(response)?.encodedPath == "/owa/") null else readHtml(response)
            }
            html ?: read(active, path)
        }
    }

    @ReactMethod
    fun close(promise: Promise) = executor.execute {
        val active = session
        session = null
        clearPreview()
        val confirmed = if (active == null) true else try {
            val logoff = Request.Builder()
                .url(ORIGIN + "/owa/logoff.owa")
                .header("Referer", ORIGIN + "/owa/")
                .build()
            val (status, signedOut) = active.newCall(logoff).execute().use {
                it.code to isLogonPage(redirectTarget(it))
            }
            // Some OWA clients receive a sign-out page instead of a redirect.
            // Check whether the session still grants access before discarding it.
            signedOut || (status == 200 && request(active, "/owa/").use {
                val redirectedToSignIn = it.code == 401 || isLogonPage(redirectTarget(it))
                if (BuildConfig.DEBUG && !redirectedToSignIn) Log.d("MpeiMail", "Unconfirmed logoff check HTTP " + it.code)
                redirectedToSignIn
            })
        } catch (_: Exception) {
            false
        } finally {
            active.connectionPool.evictAll()
        }
        promise.resolve(confirmed)
    }

    @ReactMethod
    fun previewAttachment(path: String, kind: String, encoding: String?, promise: Promise) = executor.execute {
        resolve(promise) {
            val active = session ?: error("No active mail session")
            require(path.startsWith("/owa/attachment.ashx?") && path.length <= 8192)
            require(kind in setOf("image", "pdf", "text"))
            clearPreview()
            try {
                val download = Request.Builder().url(ORIGIN + path).header("Referer", ORIGIN + "/owa/").build()
                active.newCall(download).execute().use { response ->
                    if (!response.isSuccessful) throw MailHttpError(response.code)
                    val body = response.body ?: error("Empty attachment")
                    val contentType = body.contentType()
                    val mime = response.header("Content-Type")?.substringBefore(';')?.trim()?.lowercase()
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
                        val bytes = source.readByteArray()
                        val windows1251 = charset("windows-1251")
                        val declared = contentType?.charset()
                        val selected = when {
                            bytes.size >= 3 && bytes[0] == 0xEF.toByte() && bytes[1] == 0xBB.toByte() &&
                                bytes[2] == 0xBF.toByte() -> Charsets.UTF_8
                            encoding == "windows-1251" -> windows1251
                            else -> declared ?: Charsets.UTF_8
                        }
                        val text = try {
                            selected.newDecoder().decode(ByteBuffer.wrap(bytes)).toString().removePrefix("\uFEFF")
                        } catch (error: CharacterCodingException) {
                            if (declared != null || selected != Charsets.UTF_8) throw error
                            String(bytes, windows1251)
                        }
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

    private fun read(active: OkHttpClient, path: String): String = request(active, path).use(::readHtml)

    private fun readHtml(response: Response): String {
        if (!response.isSuccessful) throw MailHttpError(response.code)
        val body = response.body ?: error("Empty response")
        val source = body.source()
        check(!source.request(MAX_HTML_BYTES + 1))
        return source.readString(body.contentType()?.charset(Charsets.UTF_8) ?: Charsets.UTF_8)
    }

    private fun request(active: OkHttpClient, path: String) =
        active.newCall(Request.Builder().url(ORIGIN + path).build()).execute()

    private fun redirectTarget(response: Response): HttpUrl? {
        if (response.code != 302 && response.code != 303) return null
        val target = response.header("Location")?.let(response.request.url::resolve) ?: return null
        return target.takeIf {
            it.scheme == "https" && it.host == "mail.mpei.ru" && it.port == 443 &&
                it.username.isEmpty() && it.password.isEmpty()
        }
    }

    private fun isLogonPage(target: HttpUrl?) =
        target?.encodedPath.equals("/CookieAuth.dll", ignoreCase = true) &&
            target?.encodedQuery?.startsWith("GetLogon", ignoreCase = true) == true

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
        private const val ORIGIN = "https://mail.mpei.ru"
        private const val LOGON_PAGE = "$ORIGIN/CookieAuth.dll?GetLogon?curl=Z2FowaZ2F&reason=0&formdir=2"
        private val FORM_CONTENT_TYPE = "application/x-www-form-urlencoded; charset=UTF-8".toMediaType()
        private const val MAX_HTML_BYTES = 2L * 1024 * 1024
        private const val MAX_ATTACHMENT_BYTES = 12L * 1024 * 1024
        private const val MAX_TEXT_BYTES = 256L * 1024
        private const val MAX_IMAGE_PIXELS = 12_000_000L
        private val IMAGE_MIME_TYPES = setOf("image/png", "image/jpeg")
    }
}
