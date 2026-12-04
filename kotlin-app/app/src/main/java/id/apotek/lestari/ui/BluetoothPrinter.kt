package id.apotek.lestari.ui

import android.bluetooth.BluetoothClass
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import id.apotek.lestari.data.Sale
import id.apotek.lestari.ui.theme.formatDateTimeID
import id.apotek.lestari.ui.theme.formatIDR
import id.apotek.lestari.ui.theme.tr
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runInterruptible
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.io.ByteArrayOutputStream
import java.io.Closeable
import java.io.IOException
import java.text.Normalizer
import java.util.UUID
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.TimeoutException

// Cetak struk ESC/POS 58mm lewat Bluetooth SPP; hanya memakai perangkat bonded agar tidak perlu izin lokasi/SCAN.

/** Printer Bluetooth yang sudah terpasang (bonded). */
data class BtPrinter(val name: String, val address: String)

/** Profil Serial Port — yang dipakai hampir semua printer thermal Bluetooth. */
private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

/** Lebar kertas 58mm: 32 karakter per baris (font default). */
private const val LINE_WIDTH = 32

private const val PREFS_NAME = "bt_printer"
private const val KEY_PRINTER_NAME = "name"
private const val KEY_PRINTER_ADDRESS = "address"

private val ESC_INIT = byteArrayOf(0x1B, 0x40) // reset printer
private val ALIGN_LEFT = byteArrayOf(0x1B, 0x61, 0x00)
private val ALIGN_CENTER = byteArrayOf(0x1B, 0x61, 0x01)
private val BOLD_ON = byteArrayOf(0x1B, 0x45, 0x01)
private val BOLD_OFF = byteArrayOf(0x1B, 0x45, 0x00)
private val DOUBLE_ON = byteArrayOf(0x1D, 0x21, 0x11) // huruf lebar+tinggi ganda
private val DOUBLE_OFF = byteArrayOf(0x1D, 0x21, 0x00)
private val CUT = byteArrayOf(0x1D, 0x56, 0x00) // potong kertas penuh
private val LF = byteArrayOf(0x0A)

/** Ratakan teks ke tengah (dipotong kalau lebih dari lebar kertas). */
private fun center(text: String): String {
    val t = text.take(LINE_WIDTH)
    val pad = ((LINE_WIDTH - t.length) / 2).coerceAtLeast(0)
    return " ".repeat(pad) + t
}

/** Ratakan tengah untuk mode lebar ganda (DOUBLE_ON), menghitung lebar efektif 2 kolom per karakter. */
private fun centerDouble(text: String): String {
    val t = text.take(LINE_WIDTH / 2)
    val pad = ((LINE_WIDTH - t.length * 2) / 2).coerceAtLeast(0)
    return " ".repeat(pad) + t
}

/** Gabungkan teks kiri dan kanan dalam 32 kolom; sisi kiri dipotong bila melebihi lebar kertas agar nominal tetap utuh. */
private fun leftRight(left: String, right: String): String {
    val r = right.take(LINE_WIDTH)
    val maxLeft = (LINE_WIDTH - r.length - 1).coerceAtLeast(0)
    val l = left.take(maxLeft)
    val spaces = (LINE_WIDTH - l.length - r.length).coerceAtLeast(if (l.isEmpty()) 0 else 1)
    return l + " ".repeat(spaces) + r
}

/** Konversi teks menjadi byte ASCII ESC/POS dengan normalisasi aksen dasar. */
private fun String.toAscii(): ByteArray {
    val decomposed = Normalizer.normalize(this, Normalizer.Form.NFD)
    val stripped = decomposed.replace(Regex("\\p{InCombiningDiacriticalMarks}+"), "")
    val safe = stripped.map { c -> if (c.code in 32..126) c else '?' }.joinToString("")
    return safe.toByteArray(Charsets.US_ASCII)
}

/** Susun byte struk ESC/POS dari objek Sale. */
fun buildReceiptBytes(sale: Sale): ByteArray {
    val out = ByteArrayOutputStream()
    fun raw(bytes: ByteArray) {
        out.write(bytes)
    }
    fun line(text: String = "") {
        out.write(text.toAscii())
        out.write(LF)
    }

    raw(ESC_INIT)
    // Header: nama apotek (tengah, tebal, ukuran ganda) + jenis struk.
    // Nama memakai centerDouble karena dicetak lebar ganda (2 kolom/karakter).
    raw(ALIGN_CENTER)
    raw(DOUBLE_ON)
    raw(BOLD_ON)
    line(centerDouble("APOTEK LESTARI"))
    raw(DOUBLE_OFF)
    raw(BOLD_OFF)
    line(center(tr("Invoice Penjualan", "Sales Invoice")))
    raw(ALIGN_LEFT)
    line("-".repeat(LINE_WIDTH))
    line("No: ${sale.invoiceNo}".take(LINE_WIDTH))
    line(tr("Tgl: ${formatDateTimeID(sale.createdAt)}", "Date: ${formatDateTimeID(sale.createdAt)}").take(LINE_WIDTH))
    line(tr("Metode: ${sale.paymentMethod}", "Method: ${if (sale.paymentMethod.trim().equals("Tunai", ignoreCase = true)) "Cash" else sale.paymentMethod}").take(LINE_WIDTH))
    line("-".repeat(LINE_WIDTH))
    sale.items.forEach { item ->
        // Jenis harga (Ecer/Grosir) ditempel di belakang nama obat — baris
        // qty x harga tidak cukup lebar untuk label di kertas 32 karakter.
        line((item.medicineName + if (item.priceType == "GROSIR") tr(" (Grosir)", " (Wholesale)") else tr(" (Ecer)", " (Retail)")).take(LINE_WIDTH))
        line(leftRight("  ${item.qty} x ${formatIDR(item.price)}", formatIDR(item.subtotal)))
    }
    line("-".repeat(LINE_WIDTH))
    line(leftRight(tr("Total", "Total"), formatIDR(sale.total)))
    // Metode dicocokkan case-insensitive ("tunai"/"Cash" tidak lagi
    // menghilangkan baris Dibayar/Kembalian).
    if (sale.paymentMethod.trim().equals("Tunai", ignoreCase = true)) {
        line(leftRight(tr("Dibayar", "Paid"), formatIDR(sale.amountPaid)))
        if (sale.changeAmount > 0) {
            line(leftRight(tr("Kembalian", "Change"), formatIDR(sale.changeAmount)))
        } else if (sale.amountPaid < sale.total) {
            // Kurang bayar: tampilkan kekurangannya supaya struk tidak
            // terlihat lunas padahal belum.
            line(leftRight(tr("Kurang", "Short"), formatIDR(sale.total - sale.amountPaid)))
        }
    }
    line("-".repeat(LINE_WIDTH))
    raw(ALIGN_CENTER)
    line(center(tr("Semoga Cepat Sembuh", "Get Well Soon")))
    line(center(tr("Terima Kasih Atas Kunjungan Anda", "Thank You for Your Visit")))
    line(center(tr("Barang yang sudah dibeli", "Goods that have been purchased")))
    line(center(tr("tidak dapat ditukar", "cannot be exchanged")))
    raw(ALIGN_LEFT)
    // Jeda sebelum potong supaya struk tidak terpotong mepet.
    line()
    line()
    line()
    raw(CUT)
    return out.toByteArray()
}


/** True kalau aplikasi boleh terhubung ke perangkat Bluetooth. Di Android 12+ butuh izin runtime BLUETOOTH_CONNECT; di bawah itu selalu true. */
fun hasBluetoothPermission(context: Context): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return true
    return ContextCompat.checkSelfPermission(
        context,
        android.Manifest.permission.BLUETOOTH_CONNECT
    ) == PackageManager.PERMISSION_GRANTED
}

/** True kalau Bluetooth HP menyala (dan perangkat punya Bluetooth). */
fun isBluetoothEnabled(context: Context): Boolean {
    val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    return manager?.adapter?.isEnabled == true
}


/** Filter perangkat non-printer (audio, komputer, ponsel); perangkat tak dikenal tetap ditampilkan. */
private fun isClearlyNotPrinter(device: BluetoothDevice): Boolean {
    // Tangkap SecurityException secara eksplisit (bukan runCatching) agar lolos pemeriksaan lint izin Android 12+.
    val major = try {
        device.bluetoothClass?.majorDeviceClass
    } catch (_: SecurityException) {
        null
    }
    if (major == BluetoothClass.Device.Major.AUDIO_VIDEO ||
        major == BluetoothClass.Device.Major.COMPUTER ||
        major == BluetoothClass.Device.Major.PHONE
    ) return true
    val n = (try {
        device.name
    } catch (_: SecurityException) {
        null
    } ?: "").lowercase()
    return n.contains("headphone") || n.contains("headset") || n.contains("earbud") ||
        n.contains("airpod") || n.contains("speaker") || n.contains("galaxy buds")
}

/** Daftar perangkat Bluetooth yang sudah terpasang (bonded), diurutkan berdasarkan nama. Kosong kalau Bluetooth mati / izin belum diberikan. Perangkat yang jelas-jelas bukan printer (audio, komputer, HP) disaring. */
fun getPairedPrinters(context: Context): List<BtPrinter> {
    val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    val adapter = manager?.adapter ?: return emptyList()
    return try {
        adapter.bondedDevices
            .filterNot { runCatching { isClearlyNotPrinter(it) }.getOrDefault(false) }
            .map { BtPrinter(it.name ?: it.address, it.address) }
            .sortedBy { it.name.lowercase() }
    } catch (_: SecurityException) {
        emptyList()
    }
}

/** Simpan printer pilihan supaya berikutnya langsung cetak tanpa memilih lagi. */
fun savePrinter(context: Context, printer: BtPrinter) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
        .putString(KEY_PRINTER_NAME, printer.name)
        .putString(KEY_PRINTER_ADDRESS, printer.address)
        .apply()
}

/** Kembalikan printer tersimpan, atau null jika belum dipilih / sudah unpaired. */
fun loadSavedPrinter(context: Context): BtPrinter? {
    val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    val address = prefs.getString(KEY_PRINTER_ADDRESS, null) ?: return null
    val name = prefs.getString(KEY_PRINTER_NAME, address) ?: address
    val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
    val stillBonded = try {
        manager?.adapter?.bondedDevices?.any { it.address.equals(address, ignoreCase = true) }
    } catch (_: SecurityException) {
        null
    }
    // null = tidak bisa memeriksa (mis. izin belum diberikan): tetap kembalikan
    // supaya tidak memblokir; false = pasti sudah tidak terpasang.
    if (stillBonded == false) return null
    return BtPrinter(name, address)
}

/** Hapus printer tersimpan (dipakai saat mau ganti printer). */
fun clearSavedPrinter(context: Context) {
    context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
}


/** Batas waktu connect ke printer (connect() Bluetooth tanpa timeout bisa blokir ±12 detik bila printer mati). */
private const val CONNECT_TIMEOUT_MS = 10_000L
private const val WRITE_TIMEOUT_MS = 10_000L

/** Mutex cetak: hanya satu pencetakan dalam satu waktu supaya dua struk tidak interleave bila tombol Cetak diketuk 2×. */
private val printMutex = Mutex()

/** Jalankan blok I/O soket berbatas waktu dan tangani cancel coroutine dengan menutup soket sebelum mutex dilepas. */
private suspend fun awaitSocketIo(timeoutMs: Long, timeoutMsg: String, socket: Closeable, block: () -> Unit) {
    val executor = Executors.newSingleThreadExecutor()
    val future = executor.submit { block() }
    try {
        runInterruptible(Dispatchers.IO) {
            try {
                future.get(timeoutMs, TimeUnit.MILLISECONDS)
            } catch (_: TimeoutException) {
                runCatching { socket.close() }
                throw IOException(timeoutMsg)
            } catch (e: java.util.concurrent.ExecutionException) {
                throw e.cause ?: e
            }
        }
    } catch (e: CancellationException) {
        future.cancel(true)
        runCatching { socket.close() }
        throw e
    } finally {
        executor.shutdownNow()
        runCatching { executor.awaitTermination(1500, TimeUnit.MILLISECONDS) }
    }
}

/** Kirim byte struk lewat Bluetooth SPP di Dispatchers.IO karena socket connect bersifat memblokir. */
suspend fun printReceiptToPrinter(context: Context, address: String, bytes: ByteArray): Result<Unit> =
    printMutex.withLock {
        withContext(Dispatchers.IO) {
            try {
                val manager = context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
                val adapter = manager?.adapter
                    ?: return@withContext Result.failure(IllegalStateException("Bluetooth tidak tersedia di HP ini"))
                val device = adapter.getRemoteDevice(address)
                val socket = device.createRfcommSocketToServiceRecord(SPP_UUID)
                try {
                    // connect() memblokir tanpa timeout; tutup socket lalu tunggu thread selesai
                    // sebelum melepas printMutex agar pemanggilan berikutnya tidak bertabrakan.
                    awaitSocketIo(
                        CONNECT_TIMEOUT_MS,
                        "Printer tidak merespons (timeout ${CONNECT_TIMEOUT_MS / 1000} dtk), pastikan printer menyala dan dalam jangkauan",
                        socket
                    ) { socket.connect() }
                    awaitSocketIo(
                        WRITE_TIMEOUT_MS,
                        "Printer tidak merespons saat mencetak (timeout ${WRITE_TIMEOUT_MS / 1000} dtk), pastikan printer menyala dan dalam jangkauan",
                        socket
                    ) {
                        val out = socket.outputStream
                        out.write(bytes)
                        out.flush()
                    }
                } finally {
                    runCatching { socket.close() }
                }
                Result.success(Unit)
            } catch (e: CancellationException) {
                throw e
            } catch (_: SecurityException) {
                Result.failure(IllegalStateException("Izin Bluetooth belum diberikan"))
            } catch (e: Exception) {
                Result.failure(e)
            }
        }
    }
