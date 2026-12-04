package id.apotek.lestari.ui

import id.apotek.lestari.ui.theme.tr

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Rect
import android.graphics.RectF
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.print.PageRange
import android.print.PrintAttributes
import android.print.PrintDocumentAdapter
import android.print.PrintDocumentInfo
import android.print.PrintManager
import android.print.pdf.PrintedPdfDocument
import androidx.core.content.FileProvider
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.io.IOException

// Tangkap struk menjadi PNG untuk bagikan/cetak; indeks halaman PrintDocumentAdapter dimulai dari 0.

/** Simpan bitmap struk sebagai PNG di cache (IO) dan bagikan; bersihkan file lama setelah penulisan baru selesai. */
suspend fun shareReceiptBitmap(context: Context, bitmap: Bitmap, invoiceNo: String) {
    if (bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) {
        throw IllegalStateException(tr("Struk belum siap dibagikan", "The receipt is not ready to share"))
    }
    try {
        val uri = withContext(Dispatchers.IO) {
            val dir = File(context.cacheDir, "receipts").apply { mkdirs() }
            // Sanitasi '/' pada nomor invoice ("INV - dd/MM/yy") agar tidak terbaca sebagai pemisah subdirektori.
            val safeName = invoiceNo.replace(Regex("[^A-Za-z0-9._-]"), "-").replace(Regex("-+"), "-")
            val file = File(dir, "Struk-$safeName-${System.currentTimeMillis()}.png")
            FileOutputStream(file).use { out ->
                if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)) {
                    throw IOException("Gagal menulis gambar struk")
                }
            }
            // Bersihkan PNG struk lama (> 1 jam) selain file yang baru ditulis ini
            // supaya URI struk yang baru dibagikan ke aplikasi lain tetap terbaca.
            val batasRetensi = System.currentTimeMillis() - 3_600_000L
            dir.listFiles()?.filter { it != file && it.lastModified() < batasRetensi }?.forEach {
                runCatching { it.delete() }
            }
            FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        }
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "image/png"
            putExtra(Intent.EXTRA_STREAM, uri)
            putExtra(Intent.EXTRA_TEXT, "Struk $invoiceNo - Apotek Lestari")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        var cur: Context? = context
        while (cur is ContextWrapper && cur !is Activity) cur = cur.baseContext
        val chooser = Intent.createChooser(intent, "Bagikan struk").apply {
            if (cur !is Activity) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(chooser)
    } catch (e: IllegalStateException) {
        throw e
    } catch (e: IOException) {
        throw IllegalStateException("Tidak bisa menyimpan struk: ${e.message}", e)
    } catch (e: IllegalArgumentException) {
        throw IllegalStateException("Tidak bisa membagikan struk: ${e.message}", e)
    }
}

/** Cetak bitmap struk lewat PrintManager (printer atau "Simpan sebagai PDF"). */
fun printReceiptBitmap(context: Context, bitmap: Bitmap, invoiceNo: String) {
    if (bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) {
        throw IllegalStateException("Struk belum siap dicetak")
    }
    val printManager = context.getSystemService(Context.PRINT_SERVICE) as? PrintManager
        ?: throw IllegalStateException("Cetak tidak tersedia di HP ini")
    printManager.print("Struk $invoiceNo", ReceiptPrintAdapter(context, bitmap, "Struk $invoiceNo"), null)
}

private class ReceiptPrintAdapter(
    private val context: Context,
    private val bitmap: Bitmap,
    private val jobName: String
) : PrintDocumentAdapter() {
    private var attributes: PrintAttributes? = null
    private var pageCount = 1

    /** Hitung jumlah halaman berdasar tinggi struk dengan skala pas-lebar (points 1/72 inci). */
    private fun computePageCount(attrs: PrintAttributes): Int {
        val media = attrs.mediaSize ?: PrintAttributes.MediaSize.ISO_A4
        val pageW = (media.widthMils * 72f / 1000f).coerceAtLeast(1f)
        val pageH = (media.heightMils * 72f / 1000f).coerceAtLeast(1f)
        val scale = pageW / bitmap.width.toFloat()
        val scaledH = bitmap.height * scale
        return maxOf(1, kotlin.math.ceil(scaledH / pageH).toInt())
    }

    override fun onLayout(
        oldAttributes: PrintAttributes?,
        newAttributes: PrintAttributes?,
        cancellationSignal: CancellationSignal?,
        callback: LayoutResultCallback?,
        extras: Bundle?
    ) {
        try {
            attributes = newAttributes
            if (cancellationSignal?.isCanceled == true) {
                callback?.onLayoutCancelled()
                return
            }
            // Struk kosong (layer belum sempat direkam) tidak bisa dicetak.
            if (bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) {
                callback?.onLayoutFailed("Struk belum siap dicetak")
                return
            }
            val attrs = newAttributes ?: oldAttributes
            if (attrs != null) pageCount = computePageCount(attrs)
            val info = PrintDocumentInfo.Builder(jobName)
                .setContentType(PrintDocumentInfo.CONTENT_TYPE_PHOTO)
                .setPageCount(pageCount)
                .build()
            callback?.onLayoutFinished(info, newAttributes != oldAttributes)
        } catch (e: Exception) {
            callback?.onLayoutFailed(e.message)
        }
    }

    override fun onWrite(
        pages: Array<out PageRange>,
        destination: ParcelFileDescriptor,
        cancellationSignal: CancellationSignal?,
        callback: WriteResultCallback?
    ) {
        try {
            val attrs = attributes
            if (attrs == null) {
                callback?.onWriteFailed("Atribut cetak belum tersedia")
                return
            }
            // Struk kosong (layer belum sempat direkam) tidak bisa dicetak:
            // laporkan gagal daripada menghitung skala dari ukuran 0.
            if (bitmap.isRecycled || bitmap.width <= 0 || bitmap.height <= 0) {
                callback?.onWriteFailed("Struk belum siap dicetak")
                return
            }
            if (cancellationSignal?.isCanceled == true) {
                callback?.onWriteCancelled()
                return
            }
            val pdf = PrintedPdfDocument(context, attrs)
            try {
                // Struk panjang dibagi ke beberapa halaman (pas-lebar) supaya
                // teks tetap terbaca — bukan dikecilkan ke 1 halaman.
                val written = mutableListOf<PageRange>()
                for (range in pages) {
                    val start = range.start.coerceAtLeast(0)
                    val end = range.end.coerceAtMost(pageCount - 1)
                    if (start > end) continue
                    for (pageNo in start..end) {
                        if (cancellationSignal?.isCanceled == true) {
                            callback?.onWriteCancelled()
                            return
                        }
                        val page = pdf.startPage(pageNo)
                        val pageWidth = page.canvas.width.toFloat()
                        val pageHeight = page.canvas.height.toFloat()
                        val scale = (pageWidth / bitmap.width.toFloat()).coerceAtLeast(0.01f)
                        val srcSliceH = (pageHeight / scale).toInt().coerceAtLeast(1)
                        val srcTop = pageNo * srcSliceH
                        val srcBottom = minOf(srcTop + srcSliceH, bitmap.height)
                        if (srcTop < bitmap.height) {
                            val src = Rect(0, srcTop, bitmap.width, srcBottom)
                            val dst = RectF(0f, 0f, pageWidth, (srcBottom - srcTop) * scale)
                            page.canvas.drawBitmap(bitmap, src, dst, null)
                        }
                        pdf.finishPage(page)
                    }
                    written.add(PageRange(start, end))
                }
                try {
                    FileOutputStream(destination.fileDescriptor).use { pdf.writeTo(it) }
                    callback?.onWriteFinished(written.toTypedArray())
                } catch (e: IOException) {
                    callback?.onWriteFailed(e.message)
                }
            } finally {
                pdf.close()
            }
        } catch (e: Exception) {
            callback?.onWriteFailed(e.message)
        }
    }
}
