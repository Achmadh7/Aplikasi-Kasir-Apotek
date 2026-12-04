package id.apotek.lestari

import id.apotek.lestari.data.agregatRekapPenjualan
import id.apotek.lestari.data.agregatRekapPenjualanPerBulan
import id.apotek.lestari.data.bulanKeyDariIso
import id.apotek.lestari.data.bulanKeyDariMillis
import id.apotek.lestari.data.bulanSebelumnya
import id.apotek.lestari.data.bulanSelesai
import id.apotek.lestari.data.bulanValid
import id.apotek.lestari.data.local.MedicineEntity
import id.apotek.lestari.data.local.SaleEntity
import id.apotek.lestari.data.local.SaleItemEntity
import id.apotek.lestari.data.namaBulanIndonesia
import id.apotek.lestari.data.rentangBulan
import java.util.Calendar
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit test JVM untuk logika murni Tutup Buku Bulanan (TB1): kunci
 * bulan, rentang bulan, dan aturan "bulan sudah selesai" — semuanya
 * dalam Asia/Jakarta (WIB). Regresinya tertangkap di CI, bukan di HP.
 */
class TutupBukuLogicTest {

    /** Epoch ms untuk tanggal/jam WIB tertentu. */
    private fun wib(year: Int, month: Int, day: Int, hour: Int = 0, minute: Int = 0, second: Int = 0): Long =
        Calendar.getInstance(TimeZone.getTimeZone("Asia/Jakarta")).apply {
            clear()
            set(year, month - 1, day, hour, minute, second)
        }.timeInMillis

    @Test
    fun bulanKeyDariMillis_memakaiWibBukanUtc() {
        // 1 Nov 2026 00:00 WIB = 31 Okt 2026 17:00 UTC — kunci harus November.
        assertEquals("2026-11", bulanKeyDariMillis(wib(2026, 11, 1, 0, 0, 0)))
        assertEquals("2026-10", bulanKeyDariMillis(wib(2026, 10, 31, 23, 59, 59)))
        assertEquals("2025-12", bulanKeyDariMillis(wib(2025, 12, 31, 23, 59, 59)))
    }

    @Test
    fun bulanKeyDariIso_mengonversiUtcKeWib() {
        // 31 Okt 17:00 UTC = 1 Nov 00:00 WIB.
        assertEquals("2026-11", bulanKeyDariIso("2026-10-31T17:00:00.000Z"))
        // 31 Okt 16:59:59 UTC = 31 Okt 23:59:59 WIB.
        assertEquals("2026-10", bulanKeyDariIso("2026-10-31T16:59:59.000Z"))
        assertEquals("2026-11", bulanKeyDariIso("2026-11-17T10:30:00.000Z"))
        // Tanggal saja (tanpa jam) juga diterima.
        assertEquals("2026-11", bulanKeyDariIso("2026-11-05"))
        // R5 (audit 2026-11-18): pola tanpa milidetik juga dibaca sebagai
        // UTC — 31 Okt 17:30 UTC = 1 Nov 00:30 WIB.
        assertEquals("2026-11", bulanKeyDariIso("2026-10-31T17:30:00Z"))
        assertEquals("2026-11", bulanKeyDariIso("2026-10-31T17:30:00"))
        assertEquals("2026-10", bulanKeyDariIso("2026-10-31T16:30:00Z"))
        assertNull(bulanKeyDariIso(null))
        assertNull(bulanKeyDariIso(""))
        assertNull(bulanKeyDariIso("2026-13-01"))
        assertNull(bulanKeyDariIso("bukan-tanggal"))
    }

    @Test
    fun rentangBulan_batasAwalDanAkhir() {
        val november = rentangBulan("2026-11")!!
        assertEquals("2026-11", bulanKeyDariMillis(november.first))
        assertEquals("2026-12", bulanKeyDariMillis(november.second))
        // November 30 hari.
        assertEquals(30L * 24 * 3600 * 1000, november.second - november.first)
        // Februari 2026 (bukan kabisat) 28 hari.
        val februari = rentangBulan("2026-02")!!
        assertEquals(28L * 24 * 3600 * 1000, februari.second - februari.first)
        assertNull(rentangBulan("2026-13"))
        assertNull(rentangBulan("2026-1"))
        assertNull(rentangBulan("2026-11-01"))
    }

    @Test
    fun bulanSelesai_hanyaBulanYangSudahLewat() {
        val pertengahanNovember = wib(2026, 11, 17, 12, 0, 0)
        assertTrue(bulanSelesai("2026-10", pertengahanNovember))
        assertFalse(bulanSelesai("2026-11", pertengahanNovember))
        assertFalse(bulanSelesai("2026-12", pertengahanNovember))
        // Batas persis: 1 Des 00:00 WIB, November selesai.
        assertTrue(bulanSelesai("2026-11", wib(2026, 12, 1, 0, 0, 0)))
        // Satu detik sebelumnya, November belum selesai.
        assertFalse(bulanSelesai("2026-11", wib(2026, 11, 30, 23, 59, 59)))
    }

    @Test
    fun bulanSebelumnya_melewatiPergantianTahun() {
        assertEquals("2025-12", bulanSebelumnya("2026-01"))
        assertEquals("2026-10", bulanSebelumnya("2026-11"))
        assertNull(bulanSebelumnya("2026-13"))
    }

    @Test
    fun bulanValid_menolakBulanDiLuarKalender() {
        assertTrue(bulanValid("2026-11"))
        assertTrue(bulanValid("2026-01"))
        assertFalse(bulanValid("2026-00"))
        assertFalse(bulanValid("2026-13"))
        assertFalse(bulanValid("2026-1"))
        assertFalse(bulanValid("2026-11-01"))
    }

    @Test
    fun namaBulanIndonesia_namaBulanBahasaIndonesia() {
        assertEquals("November 2026", namaBulanIndonesia("2026-11"))
        assertEquals("Januari 2026", namaBulanIndonesia("2026-01"))
        assertEquals("Agustus 2026", namaBulanIndonesia("2026-08"))
        assertEquals("2026-13", namaBulanIndonesia("2026-13"))
    }

    @Test
    fun agregatRekapPenjualanPerBulan_cocokDenganAgregatTunggalLintasBatasWib() {
        val meds = listOf(
            MedicineEntity(
                id = 1, name = "Paracetamol 500mg", category = "Pereda Nyeri", unit = "Strip",
                buyPrice = 2000, sellPrice = 5000, wholesalePrice = 4000, stock = 10,
                expiryDate = null, barcode = null, createdAt = "2026-09-01T00:00:00.000Z"
            )
        )
        val sales = listOf(
            // 31 Okt 16:59:59 UTC = 23:59:59 WIB (Oktober)
            SaleEntity(id = 1, invoiceNo = "INV-OKT", total = 10000, paymentMethod = "Tunai", amountPaid = 10000, changeAmount = 0, createdAt = "2026-10-31T16:59:59.000Z"),
            // 31 Okt 17:00:00 UTC = 1 Nov 00:00:00 WIB (November)
            SaleEntity(id = 2, invoiceNo = "INV-NOV1", total = 15000, paymentMethod = "QRIS", amountPaid = 15000, changeAmount = 0, createdAt = "2026-10-31T17:00:00.000Z"),
            // Item obat yang sudah dihapus (medicineId = 0, fallback snapshot)
            SaleEntity(id = 3, invoiceNo = "INV-NOV2", total = 8000, paymentMethod = "Transfer", amountPaid = 8000, changeAmount = 0, createdAt = "2026-11-15T05:00:00.000Z")
        )
        val items = listOf(
            SaleItemEntity(id = 1, saleId = 1, medicineId = 1, medicineName = "Paracetamol", category = "Pereda Nyeri", unit = "Strip", qty = 2, price = 5000, priceType = "ECER", buyPrice = 2000, subtotal = 10000),
            SaleItemEntity(id = 2, saleId = 2, medicineId = 1, medicineName = "Paracetamol", category = "Pereda Nyeri", unit = "Strip", qty = 3, price = 5000, priceType = "ECER", buyPrice = 2000, subtotal = 15000),
            SaleItemEntity(id = 3, saleId = 3, medicineId = 0, medicineName = "Obat Terhapus", category = "", unit = "Strip", qty = 1, price = 8000, priceType = "ECER", buyPrice = 3000, subtotal = 8000)
        )
        val medById = meds.associateBy { it.id }
        val kunci = listOf("2026-12", "2026-11", "2026-10", "2026-11", "invalid-bulan", "")

        val hasilBatch = agregatRekapPenjualanPerBulan(kunci, sales, items, medById)
        assertEquals(setOf("2026-12", "2026-11", "2026-10"), hasilBatch.keys)
        for (b in listOf("2026-12", "2026-11", "2026-10")) {
            val (s, e) = rentangBulan(b)!!
            val expected = agregatRekapPenjualan(sales, items, medById, s, e, b)
            assertEquals(expected, hasilBatch[b])
        }
        assertEquals(0, hasilBatch["2026-12"]!!.totalTransactions)
        assertEquals(2, hasilBatch["2026-11"]!!.totalTransactions)
        assertEquals(23000, hasilBatch["2026-11"]!!.totalRevenue)
        assertEquals(9000, hasilBatch["2026-11"]!!.totalHpp)
        assertEquals(1, hasilBatch["2026-10"]!!.totalTransactions)
        assertEquals(10000, hasilBatch["2026-10"]!!.totalRevenue)
    }
}
