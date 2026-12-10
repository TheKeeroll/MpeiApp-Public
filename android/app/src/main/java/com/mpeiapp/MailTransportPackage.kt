package com.mpeiapp

import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Log
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.ViewManager
import okhttp3.Call
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.JavaNetCookieJar
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.Response
import okio.Buffer
import okio.BufferedSource
import okio.buffer
import okio.sink
import java.io.File
import java.io.FileNotFoundException
import java.net.CookieManager
import java.net.CookiePolicy
import java.net.URLEncoder
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.UUID

class MailTransportPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(MailTransport(context))

    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> =
        emptyList()
}

private class MailTransport(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private data class OutgoingFile(val file: File, val name: String)
    private val executor = Executors.newSingleThreadExecutor()
    private val offlineExecutor = Executors.newSingleThreadExecutor()
    private val previewDirectory = File(context.cacheDir, "mail-preview")
    private val openInDirectory = File(context.cacheDir, "mail-open-in")
    private val outgoingDirectory = File(context.cacheDir, "mail-outgoing")
    private val outgoingFiles = mutableMapOf<String, OutgoingFile>()
    private var picker: Promise? = null
    private val savedSignIn = MailEncryptedFile(File(context.noBackupFilesDir, "mail-sign-in"), "com.mpeiapp.mail.sign-in")
    private val offline = MailOfflineStorage(context.noBackupFilesDir)
    private var offlinePaths: Set<String> = emptySet()
    private var offlineCall: Pair<String, Call>? = null
    private var session: OkHttpClient? = null
    private var pdfFile: File? = null
    private var pdfPageFile: File? = null

    override fun getName() = "MpeiMailTransport"

    init {
        outgoingDirectory.listFiles()?.forEach { it.delete() }
        context.addActivityEventListener(object : BaseActivityEventListener() {
            override fun onActivityResult(activity: Activity, requestCode: Int, resultCode: Int, data: Intent?) {
                if (requestCode != PICK_MAIL_FILES) return
                val promise = picker ?: return
                picker = null
                if (resultCode != Activity.RESULT_OK || data == null) {
                    promise.resolve(Arguments.createArray())
                    return
                }
                val clip = data.clipData
                val uris = if (clip == null) listOfNotNull(data.data)
                    else (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri }
                executor.execute { stageFiles(context, uris.distinct(), promise) }
            }
        })
    }

    @ReactMethod
    fun pickOutgoingFiles(promise: Promise) {
        val activity = reactApplicationContext.currentActivity
        if (activity == null) {
            promise.reject("MAIL_FILES", "No document picker activity")
            return
        }
        activity.runOnUiThread {
            if (picker != null) {
                promise.reject("MAIL_FILES", "Document picker already open")
                return@runOnUiThread
            }
            try {
                picker = promise
                activity.startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "*/*"
                    putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }, PICK_MAIL_FILES)
            } catch (_: Exception) {
                picker = null
                promise.reject("MAIL_FILES", "Could not open document picker")
            }
        }
    }

    private fun stageFiles(context: ReactApplicationContext, uris: List<Uri>, promise: Promise) {
        val staged = mutableListOf<String>()
        try {
            require(uris.size + outgoingFiles.size <= MAX_OUTGOING_FILES)
            var remaining = MAX_OUTGOING_BYTES - outgoingFiles.values.sumOf { it.file.length() }
            val resolver = context.contentResolver
            val result = Arguments.createArray()
            check(outgoingDirectory.isDirectory || outgoingDirectory.mkdirs())
            for (uri in uris) {
                require(uri.scheme == "content")
                val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)
                    ?.use { cursor -> if (cursor.moveToFirst()) cursor.getString(0) else null } ?: "attachment"
                val id = UUID.randomUUID().toString()
                val file = File(outgoingDirectory, id)
                outgoingFiles[id] = OutgoingFile(file, name)
                staged.add(id)
                checkNotNull(resolver.openInputStream(uri)).use { input ->
                    file.outputStream().use { output ->
                        val buffer = ByteArray(8192)
                        while (true) {
                            val count = input.read(buffer)
                            if (count < 0) break
                            remaining -= count
                            require(remaining >= 0)
                            output.write(buffer, 0, count)
                        }
                    }
                }
                result.pushMap(Arguments.createMap().apply {
                    putString("id", id)
                    putString("name", name)
                    putDouble("size", file.length().toDouble())
                })
            }
            promise.resolve(result)
        } catch (_: Exception) {
            staged.forEach { outgoingFiles.remove(it)?.file?.delete() }
            promise.reject("MAIL_FILES", "Could not import selected files within the attachment limit")
        }
    }

    @ReactMethod
    fun releaseOutgoingFile(id: String) = executor.execute {
        outgoingFiles.remove(id)?.file?.delete()
    }

    @ReactMethod
    fun uploadOutgoingFile(id: String, form: String, promise: Promise) = executor.execute {
        resolve(promise) {
            val active = session ?: error("No active mail session")
            val file = outgoingFiles[id] ?: error("Attachment unavailable")
            val url = (ORIGIN + ADD_ATTACHMENT_PATH).toHttpUrl()
            val fields = ("https://mail.mpei.ru/?" + form).toHttpUrl()
            val cookie = active.cookieJar.loadForRequest(url).firstOrNull { it.name == "UserContext" }?.value
            val parts = MultipartBody.Builder().setType(MultipartBody.FORM)
            for (name in fields.queryParameterNames) {
                val value = fields.queryParameter(name) ?: ""
                parts.addFormDataPart(name, if (name == "hidcanary") cookie ?: value else value)
            }
            parts.addFormDataPart("attach", file.name, file.file.asRequestBody("application/octet-stream".toMediaType()))
            messageAction(active, Request.Builder().url(url).header("Origin", ORIGIN)
                .header("Referer", ORIGIN + "/owa/?ae=Dialog&t=Attach").post(parts.build()).build())
        }
    }

    @ReactMethod
    fun submitDialog(path: String, form: String, promise: Promise) = executor.execute {
        resolve(promise) {
            val active = session ?: error("No active mail session")
            require(path in COMPOSER_POST_PATHS || listOf(MOVE_PICK_PATH, MOVE_PATH).any {
                path.startsWith(it) && path.removePrefix(it).matches(ENCODED_MESSAGE_ID)
            })
            messageAction(active, postForm(active, path, form, "/owa/"))
        }
    }

    @ReactMethod
    fun loadSignInPreference(promise: Promise) = executor.execute {
        try {
            promise.resolve(savedSignIn.read().toString(Charsets.UTF_8))
        } catch (_: FileNotFoundException) {
            promise.resolve(null)
        } catch (_: Exception) {
            promise.reject("MAIL_STORAGE", "Could not restore the mail sign-in preference")
        }
    }

    @ReactMethod
    fun saveSignInPreference(value: String, promise: Promise) = executor.execute {
        try {
            val bytes = value.toByteArray(Charsets.UTF_8)
            savedSignIn.write(bytes)
            check(savedSignIn.read().contentEquals(bytes))
            promise.resolve(null)
        } catch (_: Exception) {
            promise.reject("MAIL_STORAGE", "Could not save the mail sign-in preference")
        }
    }

    @ReactMethod
    fun loadOfflineInbox(promise: Promise) = executor.execute {
        try {
            promise.resolve(offline.readIndex())
        } catch (_: FileNotFoundException) {
            promise.resolve(null)
        } catch (_: Exception) {
            promise.reject("MAIL_STORAGE", "Could not read the offline inbox")
        }
    }

    @ReactMethod
    fun saveOfflineInbox(data: String, paths: ReadableArray, promise: Promise) = executor.execute {
        try {
            val keep = offlinePaths(paths)
            val saved = offline.saveIndex(data, keep)
            offlinePaths = keep.toSet()
            if (offlineCall?.first?.let { it !in offlinePaths } == true) cancelOfflineDownload()
            promise.resolve(Arguments.fromList(saved))
        } catch (_: Exception) {
            promise.reject("MAIL_STORAGE", "Could not save the offline inbox")
        }
    }

    @ReactMethod
    fun offlineAttachmentPaths(paths: ReadableArray, promise: Promise) = executor.execute {
        resolve(promise) { Arguments.fromList(offline.available(offlinePaths(paths))) }
    }

    private fun offlinePaths(paths: ReadableArray) = (0 until paths.size()).mapNotNull(paths::getString)
        .filter { it.startsWith("/owa/attachment.ashx?") && it.length <= 8192 }

    @ReactMethod
    fun cacheOfflineAttachment(path: String, promise: Promise) = executor.execute {
        val active = session
        if (active == null || path !in offlinePaths || offlineCall != null) {
            promise.reject("MAIL_REQUEST", "Offline attachment unavailable")
            return@execute
        }
        val call = active.newCall(attachmentRequest(path))
        offlineCall = path to call
        offlineExecutor.execute {
            val result = runCatching {
                attachmentResponse(call).use { response ->
                    val body = response.body ?: error("Empty attachment")
                    val source = body.source()
                    if (body.contentLength() >= OFFLINE_ATTACHMENT_LIMIT || source.request(OFFLINE_ATTACHMENT_LIMIT)) {
                        throw MailAttachmentTooLarge()
                    }
                    source.readByteArray()
                }
            }
            executor.execute {
                resolve(promise) {
                    check(offlineCall?.second === call)
                    offlineCall = null
                    offline.saveAttachment(path, result.getOrThrow())
                    null
                }
            }
        }
    }

    @ReactMethod
    fun cancelOfflineDownloads() = executor.execute { cancelOfflineDownload() }

    private fun cancelOfflineDownload() {
        offlineCall?.second?.cancel()
        offlineCall = null
    }

    @ReactMethod
    fun clearOfflineInbox(promise: Promise) = executor.execute {
        offlinePaths = emptySet()
        cancelOfflineDownload()
        clearPreview()
        openInDirectory.listFiles()?.forEach { it.deleteRecursively() }
        resolve(promise) { offline.clear(); null }
    }

    @ReactMethod
    fun discardSession(promise: Promise) = executor.execute {
        cancelOfflineDownload()
        session?.connectionPool?.evictAll()
        session = null
        clearPreview()
        promise.resolve(null)
    }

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
            val command = postForm(active, path, form, path)
            val html = active.newCall(command).execute().use { response ->
                if (redirectTarget(response)?.encodedPath == "/owa/") null else readHtml(response)
            }
            html ?: read(active, path)
        }
    }

    @ReactMethod
    fun sendMessage(form: String, promise: Promise) = executor.execute {
        resolve(promise) {
            val active = session ?: error("No active mail session")
            messageAction(active, postForm(active, SEND_PATH, form, "/owa/"))
        }
    }

    @ReactMethod
    fun prepareReply(path: String, promise: Promise) = executor.execute {
        resolve(promise) {
            val active = session ?: error("No active mail session")
            require(path.startsWith(REPLY_PATH) && path.removePrefix(REPLY_PATH).matches(ENCODED_MESSAGE_ID))
            messageAction(active, Request.Builder().url(ORIGIN + path).build())
        }
    }

    private fun messageAction(active: OkHttpClient, request: Request) = active.newCall(request).execute().use { response ->
        val target = redirectTarget(response)
        if (isLogonPage(target)) throw MailHttpError(401)
        Arguments.createMap().apply {
            if (target != null) putString("redirect", target.toString())
            else putString("html", readHtml(response))
        }
    }

    private fun postForm(active: OkHttpClient, path: String, form: String, referer: String): Request {
        val url = (ORIGIN + path).toHttpUrl()
        val userContext = active.cookieJar.loadForRequest(url).firstOrNull { it.name == "UserContext" }?.value
        // OWA Light submits its form token unchanged and updates hidcanary from the session cookie.
        val body = if (userContext != null) form.replace(HIDDEN_USER_CONTEXT) { match ->
            match.groupValues[1] + "hidcanary=" + URLEncoder.encode(userContext, "UTF-8")
        } else form
        return Request.Builder().url(url)
            .header("Origin", ORIGIN)
            .header("Referer", ORIGIN + referer)
            .post(body.toRequestBody(FORM_CONTENT_TYPE)).build()
    }

    @ReactMethod
    fun close(promise: Promise) = executor.execute {
        cancelOfflineDownload()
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
            require(kind in setOf("image", "pdf", "text"))
            clearPreview()
            try {
                downloadAttachment(path).use { response ->
                    val body = response.body ?: error("Empty attachment")
                    preview(body.source(), body.contentLength(), body.contentType(), kind, encoding)
                }
            } catch (error: Exception) {
                clearPreview()
                throw error
            }
        }
    }

    @ReactMethod
    fun previewOfflineAttachment(path: String, kind: String, encoding: String?, promise: Promise) = executor.execute {
        resolve(promise) {
            require(kind in setOf("image", "pdf", "text"))
            clearPreview()
            try {
                val bytes = offline.readAttachment(path)
                preview(Buffer().write(bytes), bytes.size.toLong(), null, kind, encoding)
            } catch (error: Exception) {
                clearPreview()
                throw error
            }
        }
    }

    private fun preview(source: BufferedSource, length: Long, contentType: MediaType?, kind: String, encoding: String?): Any {
        val allowed = when (kind) {
            "image" -> IMAGE_MIME_TYPES
            "pdf" -> setOf("application/pdf")
            else -> setOf("text/plain")
        }
        val mime = contentType?.let { "${it.type}/${it.subtype}" }
        check(mime == null || mime == "application/octet-stream" || mime in allowed)
        val limit = if (kind == "text") MAX_TEXT_BYTES else MAX_ATTACHMENT_BYTES
        if (length > limit || source.request(limit + 1)) throw MailAttachmentTooLarge()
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
            return Arguments.createMap().apply {
                putString("kind", "text")
                putString("text", text)
            }
        }
        val file = newPreviewFile(if (kind == "pdf") ".pdf" else ".image")
        file.sink().buffer().use { source.readAll(it) }
        if (kind == "pdf") {
            pdfFile = file
            return renderPdfPage(0)
        }
        val dimensions = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, dimensions)
        val width = dimensions.outWidth
        val height = dimensions.outHeight
        check(dimensions.outMimeType in IMAGE_MIME_TYPES && width > 0 && height > 0 &&
            width.toLong() * height <= MAX_IMAGE_PIXELS)
        return imagePreview(file, width, height)
    }

    @ReactMethod
    fun openAttachmentInApp(path: String, name: String, promise: Promise) = executor.execute {
        openLocalAttachment(name, promise) { file ->
            downloadAttachment(path).use { response ->
                val body = response.body ?: error("Empty attachment")
                val source = body.source()
                if (body.contentLength() > MAX_ATTACHMENT_BYTES || source.request(MAX_ATTACHMENT_BYTES + 1)) {
                    throw MailAttachmentTooLarge()
                }
                file.sink().buffer().use { source.readAll(it) }
                body.contentType()?.let { "${it.type}/${it.subtype}" }
            }
        }
    }

    @ReactMethod
    fun openOfflineAttachmentInApp(path: String, name: String, promise: Promise) = executor.execute {
        openLocalAttachment(name, promise) { file ->
            file.writeBytes(offline.readAttachment(path))
            null
        }
    }

    private fun openLocalAttachment(name: String, promise: Promise, write: (File) -> String?) {
        val directory = File(openInDirectory, UUID.randomUUID().toString())
        try {
            val activity = reactApplicationContext.currentActivity ?: error("No active screen")
            val safeName = name.replace(Regex("[\\p{Cntrl}/\\\\:]"), "_").trim().trim('.')
                .takeLast(70).ifEmpty { "attachment" }
            val file = File(directory, safeName)
            val expiresBefore = System.currentTimeMillis() - TimeUnit.DAYS.toMillis(1)
            openInDirectory.listFiles()?.filter { it.lastModified() < expiresBefore }?.forEach { it.deleteRecursively() }
            check(directory.mkdirs())
            val declared = write(file)
            val mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.extension.lowercase())
                ?: declared ?: "application/octet-stream"
            val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.mail-attachments", file)
            val open = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, mime)
                clipData = ClipData.newRawUri(safeName, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
            activity.runOnUiThread {
                try {
                    activity.startActivity(Intent.createChooser(open, "Открыть с помощью приложения"))
                    promise.resolve(null)
                } catch (_: Exception) {
                    executor.execute { directory.deleteRecursively() }
                    promise.reject("MAIL_OPEN_IN", "No application can open the attachment")
                }
            }
        } catch (error: Exception) {
            directory.deleteRecursively()
            resolve(promise) { throw error }
        }
    }

    private fun downloadAttachment(path: String): Response {
        val active = session ?: error("No active mail session")
        return attachmentResponse(active.newCall(attachmentRequest(path)))
    }

    private fun attachmentRequest(path: String): Request {
        require(path.startsWith("/owa/attachment.ashx?") && path.length <= 8192)
        return Request.Builder().url(ORIGIN + path).header("Referer", ORIGIN + "/owa/").build()
    }

    private fun attachmentResponse(call: Call): Response {
        val response = call.execute()
        if (response.isSuccessful) return response
        val status = if (response.code == 440 || isLogonPage(redirectTarget(response))) 401 else response.code
        response.close()
        throw MailHttpError(status)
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
        if (response.code == 440 || isLogonPage(redirectTarget(response))) throw MailHttpError(401)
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

    private fun resolve(promise: Promise, read: () -> Any?) {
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
        private const val SEND_PATH = "/owa/?ae=PreFormAction&t=IPM.Note&a=Send"
        private const val ATTACH_PATH = "/owa/?ae=PreFormAction&t=IPM.Note&a=Attach"
        private val COMPOSER_POST_PATHS = setOf(ATTACH_PATH, "/owa/?ae=Item&t=IPM.Note&a=New",
            "/owa/?ae=Item&t=IPM.Note&s=Draft&a=Open")
        private const val ADD_ATTACHMENT_PATH = "/owa/?ae=Dialog&t=Attach&a=Add"
        private const val MOVE_PICK_PATH = "/owa/?ae=Dialog&t=IPF.Note&a=Move&fid="
        private const val MOVE_PATH = "/owa/?ae=PreFormAction&a=Move&t=IPF.Note&fid="
        private const val PICK_MAIL_FILES = 27041
        private const val MAX_OUTGOING_FILES = 10
        private const val MAX_OUTGOING_BYTES = 10L * 1024 * 1024
        private const val REPLY_PATH = "/owa/?ae=PreFormAction&t=IPM.Note&a=Reply&id="
        private val ENCODED_MESSAGE_ID = Regex("[a-zA-Z0-9._~%!-]+")
        private val FORM_CONTENT_TYPE = "application/x-www-form-urlencoded; charset=UTF-8".toMediaType()
        private val HIDDEN_USER_CONTEXT = Regex("(^|&)hidcanary=[^&]*")
        private const val MAX_HTML_BYTES = 2L * 1024 * 1024
        private const val MAX_ATTACHMENT_BYTES = 12L * 1024 * 1024
        private const val OFFLINE_ATTACHMENT_LIMIT = 12_000_000L
        private const val MAX_TEXT_BYTES = 256L * 1024
        private const val MAX_IMAGE_PIXELS = 12_000_000L
        private val IMAGE_MIME_TYPES = setOf("image/png", "image/jpeg")
    }
}
