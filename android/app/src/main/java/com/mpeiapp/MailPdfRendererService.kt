package com.mpeiapp

import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.ParcelFileDescriptor
import java.io.File
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

private const val RENDER_PAGE = 1
private const val PAGE_READY = 2
private const val RENDER_FAILED = 3
private const val MAX_PAGE_EDGE = 1800

internal data class MailPdfPage(val width: Int, val height: Int, val count: Int)

// The process receives file descriptors without access to the mailbox or app storage.
class MailPdfRendererService : Service() {
    private val worker = HandlerThread("MailPdfRenderer").apply { start() }
    private val messenger = Messenger(Handler(worker.looper, ::renderRequest))

    override fun onBind(intent: Intent): IBinder = messenger.binder

    override fun onDestroy() {
        worker.quitSafely()
        super.onDestroy()
    }

    @Suppress("DEPRECATION")
    private fun renderRequest(request: Message): Boolean {
        if (request.what != RENDER_PAGE) return false
        val result = runCatching {
            val input = requireNotNull(request.data.getParcelable<ParcelFileDescriptor>("input"))
            input.use { source ->
                val output = requireNotNull(request.data.getParcelable<ParcelFileDescriptor>("output"))
                output.use { render(source, it, request.arg1) }
            }
        }.getOrNull()
        val reply = if (result == null) {
            Message.obtain(null, RENDER_FAILED)
        } else {
            Message.obtain(null, PAGE_READY, result.width, result.height).apply {
                data = Bundle().apply { putInt("count", result.count) }
            }
        }
        runCatching { request.replyTo.send(reply) }
        return true
    }

    private fun render(input: ParcelFileDescriptor, output: ParcelFileDescriptor, index: Int) =
        PdfRenderer(input).use { document ->
            document.openPage(index).use { page ->
                val scale = minOf(2f, MAX_PAGE_EDGE.toFloat() / maxOf(page.width, page.height))
                val width = maxOf(1, (page.width * scale).toInt())
                val height = maxOf(1, (page.height * scale).toInt())
                val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                try {
                    bitmap.eraseColor(Color.WHITE)
                    page.render(bitmap, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
                    ParcelFileDescriptor.AutoCloseOutputStream(output).use { stream ->
                        check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream))
                    }
                    MailPdfPage(width, height, document.pageCount)
                } finally {
                    bitmap.recycle()
                }
            }
        }
}

internal fun renderMailPdfPage(context: Context, source: File, destination: File, page: Int): MailPdfPage {
    val binding = CompletableFuture<Messenger>()
    val rendered = CompletableFuture<MailPdfPage>()
    val replies = Messenger(Handler(Looper.getMainLooper()) { reply ->
        if (reply.what == PAGE_READY) {
            rendered.complete(MailPdfPage(reply.arg1, reply.arg2, reply.data.getInt("count")))
        } else {
            rendered.completeExceptionally(IllegalStateException("Unable to read PDF page"))
        }
        true
    })
    val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName, service: IBinder) {
            binding.complete(Messenger(service))
        }

        override fun onServiceDisconnected(name: ComponentName) {
            rendered.completeExceptionally(IllegalStateException("PDF renderer disconnected"))
        }
    }
    val intent = Intent(context, MailPdfRendererService::class.java)
    check(context.bindService(intent, connection, Context.BIND_AUTO_CREATE))
    try {
        val service = binding.get(5, TimeUnit.SECONDS)
        ParcelFileDescriptor.open(source, ParcelFileDescriptor.MODE_READ_ONLY).use { input ->
            ParcelFileDescriptor.open(destination, ParcelFileDescriptor.MODE_WRITE_ONLY).use { output ->
                service.send(Message.obtain(null, RENDER_PAGE, page, 0).apply {
                    replyTo = replies
                    data = Bundle().apply {
                        putParcelable("input", input)
                        putParcelable("output", output)
                    }
                })
            }
        }
        return rendered.get(12, TimeUnit.SECONDS)
    } finally {
        context.unbindService(connection)
    }
}
