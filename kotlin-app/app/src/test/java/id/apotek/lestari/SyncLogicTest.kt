package id.apotek.lestari

import id.apotek.lestari.data.BackupData
import id.apotek.lestari.data.BackupHelper
import id.apotek.lestari.data.ExcelHelper
import id.apotek.lestari.data.SyncLogic
import id.apotek.lestari.data.local.CashEntryEntity
import id.apotek.lestari.data.local.MedicineEntity
import id.apotek.lestari.data.local.PurchaseEntity
import id.apotek.lestari.data.local.PurchaseItemEntity
import id.apotek.lestari.data.local.SaleEntity
import id.apotek.lestari.data.local.SaleItemEntity
import id.apotek.lestari.data.local.SupplierEntity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Unit test JVM untuk logika sinkronisasi Mode Online (SyncLogic):
 * pemetaan Entity <-> peta dokumen Firestore harus bolak-balik utuh,
 * dan aturan konflik last-write-wins harus konsisten — regresinya
 * tertangkap di CI, bukan di HP.
 */
class SyncLogicTest {

    @Test
    fun remoteMenang_hanyaBilaLebihBaru() {
        assertTrue(SyncLogic.remoteMenang(200, false, 100, false))
        assertFalse(SyncLogic.remoteMenang(100, false, 200, false))
        assertFalse(SyncLogic.remoteMenang(100, false, 100, false))
    }

    @Test
    fun remoteMenang_capSamaTombstoneYangMenang() {
        assertTrue(SyncLogic.remoteMenang(100, true, 100, false))
        assertFalse(SyncLogic.remoteMenang(100, false, 100, true))
        assertFalse(SyncLogic.remoteMenang(100, true, 100, true))
    }

    @Test
    fun obat_bolakBalikPeta() {
        val asal = MedicineEntity(
            id = 7, name = "Paracetamol 500mg", category = "Pereda Nyeri", medicineType = "Analgesik & Antipiretik", unit = "Strip",
            buyPrice = 3000, sellPrice = 5000, wholesalePrice = 4500, stock = 33,
            expiryDate = "2026-11-30", barcode = "8991234567890",
            createdAt = "2026-10-26T00:15:00.000Z",
            remoteId = "obat-7", updatedAt = 123456789L, terhapus = 0, kotor = 1
        )
        val hasil = SyncLogic.obatDariPeta(SyncLogic.obatKePeta(asal))!!
        assertEquals(0, hasil.id)
        assertEquals(asal.name, hasil.name)
        assertEquals(asal.category, hasil.category)
        assertEquals(asal.medicineType, hasil.medicineType)
        assertEquals(asal.buyPrice, hasil.buyPrice) // HPP kembali 2026-11-15: Harga Beli ikut tersinkron
        assertEquals(asal.sellPrice, hasil.sellPrice)
        assertEquals(asal.wholesalePrice, hasil.wholesalePrice)
        assertEquals(asal.stock, hasil.stock)
        assertEquals(asal.expiryDate, hasil.expiryDate)
        assertEquals(asal.barcode, hasil.barcode)
        assertEquals(asal.createdAt, hasil.createdAt)
        assertEquals("obat-7", hasil.remoteId)
        assertEquals(123456789L, hasil.updatedAt)
        assertEquals(0, hasil.terhapus)
        assertEquals(0, hasil.kotor)
    }

    @Test
    fun obat_tanpaRemoteIdDitolak() {
        val peta = SyncLogic.obatKePeta(
            MedicineEntity(name = "X", category = "Umum", unit = "Strip",
                buyPrice = 1, sellPrice = 2, stock = 0, expiryDate = null,
                barcode = null, createdAt = "", remoteId = "")
        )
        assertNull(SyncLogic.obatDariPeta(peta))
    }

    @Test
    fun penjualanDanItem_bolakBalikPeta() {
        val jual = SaleEntity(
            id = 3, invoiceNo = "INV - 10/11/26", total = 15000, paymentMethod = "QRIS",
            amountPaid = 15000, changeAmount = 0, createdAt = "2026-11-10T02:00:00.000Z",
            remoteId = "jual-3", updatedAt = 500L, terhapus = 1, kotor = 1
        )
        val hasilJual = SyncLogic.penjualanDariPeta(SyncLogic.penjualanKePeta(jual))!!
        assertEquals(jual.invoiceNo, hasilJual.invoiceNo)
        assertEquals(jual.total, hasilJual.total)
        assertEquals(jual.paymentMethod, hasilJual.paymentMethod)
        assertEquals(1, hasilJual.terhapus)

        val item = SaleItemEntity(
            id = 9, saleId = 3, medicineId = 7, medicineName = "Paracetamol 500mg",
            category = "Pereda Nyeri", unit = "Strip", qty = 3, price = 5000,
            priceType = "GROSIR", buyPrice = 3000, subtotal = 15000,
            remoteId = "jualitem-9", updatedAt = 600L, terhapus = 0, kotor = 1
        )
        val peta = SyncLogic.itemJualKePeta(item, "jual-3", "obat-7")
        assertEquals("jual-3", SyncLogic.itemJualIndukRemoteId(peta))
        assertEquals("obat-7", SyncLogic.itemJualObatRemoteId(peta))
        val hasilItem = SyncLogic.itemJualDariPeta(peta, saleIdLokal = 42, medicineIdLokal = 24)!!
        assertEquals(42, hasilItem.saleId)
        assertEquals(24, hasilItem.medicineId)
        assertEquals(item.medicineName, hasilItem.medicineName)
        assertEquals(item.qty, hasilItem.qty)
        assertEquals(item.priceType, hasilItem.priceType)
        assertEquals(item.buyPrice, hasilItem.buyPrice)
        assertEquals(item.subtotal, hasilItem.subtotal)
    }

    @Test
    fun kas_bolakBalikPeta_danTypeTidakSahDitolak() {
        val kas = CashEntryEntity(
            id = 5, type = "out", category = "Operasional", description = "Beli plastik",
            amount = 25000, source = "manual", createdAt = "2026-11-10T03:00:00.000Z",
            remoteId = "kas-5", updatedAt = 700L, terhapus = 0, kotor = 1
        )
        val hasil = SyncLogic.kasDariPeta(SyncLogic.kasKePeta(kas))!!
        assertEquals(kas.type, hasil.type)
        assertEquals(kas.amount, hasil.amount)
        val rusak = SyncLogic.kasKePeta(kas).toMutableMap().apply { put("type", "samping") }
        assertNull(SyncLogic.kasDariPeta(rusak))
    }

    @Test
    fun pbfDanItem_bolakBalikPeta() {
        val pbf = PurchaseEntity(
            id = 2, pbfName = "PBF Sehat", invoiceNo = "FKT-001", date = "2026-11-09",
            total = 399555, ppn = 0, paymentType = "KREDIT", dueDate = "2026-12-09",
            createdAt = "2026-11-09T01:00:00.000Z",
            remoteId = "pbf-2", updatedAt = 800L, terhapus = 0, kotor = 1
        )
        val hasil = SyncLogic.pbfDariPeta(SyncLogic.pbfKePeta(pbf))!!
        assertEquals(pbf.pbfName, hasil.pbfName)
        assertEquals(pbf.invoiceNo, hasil.invoiceNo)
        assertEquals(pbf.paymentType, hasil.paymentType)
        assertEquals(pbf.dueDate, hasil.dueDate)
        assertEquals(pbf.total, hasil.total)

        val item = PurchaseItemEntity(
            id = 4, purchaseId = 2, medicineName = "Amoxicillin 500mg", qty = 10,
            unit = "Box", buyPrice = 39955, subtotal = 399550,
            remoteId = "pbfitem-4", updatedAt = 900L, terhapus = 0, kotor = 1
        )
        val peta = SyncLogic.itemPbfKePeta(item, "pbf-2")
        assertEquals("pbf-2", SyncLogic.itemPbfIndukRemoteId(peta))
        val hasilItem = SyncLogic.itemPbfDariPeta(peta, purchaseIdLokal = 11)!!
        assertEquals(11, hasilItem.purchaseId)
        assertEquals(item.medicineName, hasilItem.medicineName)
        assertEquals(item.subtotal, hasilItem.subtotal)
    }

    @Test
    fun int_dariPeta_dijepitKeRentangValid() {
        // S13 (audit 2026-11-15): nilai awan > Int.MAX_VALUE dijepit
        // (bukan terpotong jadi negatif), nilai negatif dijepit ke 0.
        val peta = SyncLogic.obatKePeta(
            MedicineEntity(name = "X", category = "Umum", unit = "Strip",
                buyPrice = 0, sellPrice = 100, wholesalePrice = 0, stock = 5,
                expiryDate = null, barcode = null, createdAt = "", remoteId = "obat-1")
        ).toMutableMap().apply {
            put("sellPrice", Int.MAX_VALUE.toLong() + 1000L)
            put("stock", -7L)
        }
        val hasil = SyncLogic.obatDariPeta(peta)!!
        assertEquals(Int.MAX_VALUE, hasil.sellPrice)
        assertEquals(0, hasil.stock)
    }

    @Test
    fun pemasok_bolakBalikPeta_danTanpaRemoteIdDitolak() {
        val pemasok = SupplierEntity(
            id = 3, name = "PBF Sehat", contact = "0812-3456-7890",
            createdAt = "2026-11-12T01:00:00.000Z",
            remoteId = "pemasok-3", updatedAt = 1000L, terhapus = 0, kotor = 1
        )
        val hasil = SyncLogic.pemasokDariPeta(SyncLogic.pemasokKePeta(pemasok))!!
        assertEquals(pemasok.name, hasil.name)
        assertEquals(pemasok.contact, hasil.contact)
        assertEquals(pemasok.createdAt, hasil.createdAt)
        assertEquals(pemasok.remoteId, hasil.remoteId)
        val tanpaId = SyncLogic.pemasokKePeta(pemasok).toMutableMap().apply { put("remoteId", "") }
        assertNull(SyncLogic.pemasokDariPeta(tanpaId))
    }

    @Test
    fun hitungDeltaSinceMs_pakaiOverlapDanFallbackPenuhSaatPerlu() {
        val base = 1_000_000L
        assertEquals(
            base - SyncLogic.DELTA_OVERLAP_MS,
            SyncLogic.hitungDeltaSinceMs(
                lastSyncAt = base,
                pendingRestoreAt = 0L,
                remoteResetAt = 500L,
                lastResetSeenAt = 500L,
                paksaPenuh = false
            )
        )
        assertEquals(0L, SyncLogic.hitungDeltaSinceMs(0L, 0L, 0L, 0L, false))
        assertEquals(0L, SyncLogic.hitungDeltaSinceMs(5_000L, 0L, 0L, 0L, false))
        assertEquals(0L, SyncLogic.hitungDeltaSinceMs(base, 999L, 0L, 0L, false))
        assertEquals(0L, SyncLogic.hitungDeltaSinceMs(base, 0L, 600L, 500L, false))
        assertEquals(0L, SyncLogic.hitungDeltaSinceMs(base, 0L, 500L, 500L, true))
    }

    @Test
    fun pakaiCekDokumenLangsung_hanyaUntukBatchKecilBelumTerCache() {
        assertFalse(SyncLogic.pakaiCekDokumenLangsung(0, false))
        assertTrue(SyncLogic.pakaiCekDokumenLangsung(1, false))
        assertTrue(SyncLogic.pakaiCekDokumenLangsung(SyncLogic.TARGETED_PUSH_CHECK_LIMIT, false))
        assertFalse(SyncLogic.pakaiCekDokumenLangsung(SyncLogic.TARGETED_PUSH_CHECK_LIMIT + 1, false))
        assertFalse(SyncLogic.pakaiCekDokumenLangsung(3, true))
    }

    @Test
    fun hitungNextDeltaCursor_pakaiWaktuServerDanResetBersih() {
        assertEquals(500L, SyncLogic.hitungNextDeltaCursor(500L, 0L, 0L, false))
        assertEquals(900L, SyncLogic.hitungNextDeltaCursor(500L, 900L, 0L, false))
        assertEquals(700L, SyncLogic.hitungNextDeltaCursor(0L, 0L, 700L, false))
        assertEquals(300L, SyncLogic.hitungNextDeltaCursor(999L, 300L, 0L, true))
        assertEquals(400L, SyncLogic.hitungNextDeltaCursor(999L, 0L, 400L, true))
    }

    @Test
    fun hitungStokCheckoutAtomik_tolakStokKurangDanMajukanUpdatedAt() {
        assertNull(SyncLogic.hitungStokCheckoutAtomik(stokCloud = 2L, qty = 3, nowMs = 1000L, cloudUpdatedAt = 500L))
        assertNull(SyncLogic.hitungStokCheckoutAtomik(stokCloud = 5L, qty = 0, nowMs = 1000L, cloudUpdatedAt = 500L))
        // Jam lokal normal lebih besar dari cloudUpdatedAt
        assertEquals(7 to 1000L, SyncLogic.hitungStokCheckoutAtomik(stokCloud = 10L, qty = 3, nowMs = 1000L, cloudUpdatedAt = 500L))
        // Jam lokal telat dibanding cloudUpdatedAt -> tetap lebih baru +1ms agar menang LWW
        assertEquals(0 to 2001L, SyncLogic.hitungStokCheckoutAtomik(stokCloud = 2L, qty = 2, nowMs = 1000L, cloudUpdatedAt = 2000L))
    }

    @Test
    fun bolehFallbackOfflineCheckout_hanyaUntukGangguanJaringanAtauTimeout() {
        assertTrue(SyncLogic.bolehFallbackOfflineCheckout(null, timeout = true))
        assertTrue(SyncLogic.bolehFallbackOfflineCheckout("UNAVAILABLE", timeout = false))
        assertTrue(SyncLogic.bolehFallbackOfflineCheckout("DEADLINE_EXCEEDED", timeout = false))
        assertTrue(SyncLogic.bolehFallbackOfflineCheckout("ABORTED", timeout = false))
        assertFalse(SyncLogic.bolehFallbackOfflineCheckout("PERMISSION_DENIED", timeout = false))
        assertFalse(SyncLogic.bolehFallbackOfflineCheckout("FAILED_PRECONDITION", timeout = false))
    }

    @Test
    fun excelSanitasiSelTeks_cegahFormulaInjection() {
        assertEquals("'=1+1", ExcelHelper.sanitasiSelTeks("=1+1"))
        assertEquals("'+SUM(A1)", ExcelHelper.sanitasiSelTeks("+SUM(A1)"))
        assertEquals("'-2+3", ExcelHelper.sanitasiSelTeks("-2+3"))
        assertEquals("'@HYPERLINK", ExcelHelper.sanitasiSelTeks("@HYPERLINK"))
        assertEquals("Paracetamol 500mg", ExcelHelper.sanitasiSelTeks("Paracetamol 500mg"))
        assertEquals("", ExcelHelper.sanitasiSelTeks(""))
    }

    @Test
    fun bolehDorongBulanTertutup_izinkanHanyaSaatBukaAtauRestore() {
        assertTrue(SyncLogic.bolehDorongBulanTertutup(bulanTerkunci = false, pendingRestoreAt = 0L))
        assertFalse(SyncLogic.bolehDorongBulanTertutup(bulanTerkunci = true, pendingRestoreAt = 0L))
        assertTrue(SyncLogic.bolehDorongBulanTertutup(bulanTerkunci = true, pendingRestoreAt = 1_700_000_000_000L))
    }

    @Test
    fun backupHelper_medicineType_bolakBalikDanKompatibelJsonLama() {
        val asal = BackupData(
            medicines = listOf(
                MedicineEntity(
                    id = 1, name = "Amoxicillin 500mg", category = "Obat Keras",
                    medicineType = "Antibiotik", unit = "Strip",
                    buyPrice = 4000, sellPrice = 7000, wholesalePrice = 6000, stock = 15,
                    expiryDate = "2028-01-01", barcode = null,
                    createdAt = "2026-11-01T00:00:00.000Z", remoteId = "obat-1", updatedAt = 100L
                )
            )
        )
        val json = BackupHelper.buildJson(asal)
        val parsed = BackupHelper.parseJson(json)
        assertEquals("Antibiotik", parsed.medicines.single().medicineType)

        // Pastikan JSON backup lama tanpa key medicineType tetap lolos dengan default "".
        val legacyJson = json.replace("\"medicineType\": \"Antibiotik\",", "")
        val parsedLegacy = BackupHelper.parseJson(legacyJson)
        assertEquals("", parsedLegacy.medicines.single().medicineType)
    }

    @Test
    fun obatDariPeta_dokumenLamaTanpaMedicineType_defaultKosong() {
        val peta = SyncLogic.obatKePeta(
            MedicineEntity(
                name = "X", category = "Umum", unit = "Strip",
                buyPrice = 1, sellPrice = 2, stock = 5, expiryDate = null,
                barcode = null, createdAt = "", remoteId = "obat-x"
            )
        ).toMutableMap().apply { remove("medicineType") }
        assertEquals("", SyncLogic.obatDariPeta(peta)!!.medicineType)
    }

    @Test
    fun backupHelper_menolakPurchaseIdYatimDanRemoteIdDuplikat() {
        val yatimJson = """
            {
              "version": 1,
              "app": "apotek-lestari",
              "medicines": [],
              "sales": [],
              "saleItems": [],
              "cashEntries": [],
              "purchases": [],
              "purchaseItems": [
                { "id": 1, "purchaseId": 99, "medicineName": "Obat", "qty": 2, "unit": "Strip", "buyPrice": 1000, "subtotal": 2000 }
              ]
            }
        """.trimIndent()
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            BackupHelper.parseJson(yatimJson)
        }

        val duplikatRemoteJson = BackupHelper.buildJson(
            BackupData(
                medicines = listOf(
                    MedicineEntity(id = 1, name = "A", category = "Umum", unit = "Strip", buyPrice = 100, sellPrice = 200, stock = 1, expiryDate = null, barcode = null, createdAt = "", remoteId = "rid-sama"),
                    MedicineEntity(id = 2, name = "B", category = "Umum", unit = "Strip", buyPrice = 100, sellPrice = 200, stock = 1, expiryDate = null, barcode = null, createdAt = "", remoteId = "rid-sama")
                )
            )
        )
        org.junit.Assert.assertThrows(IllegalArgumentException::class.java) {
            BackupHelper.parseJson(duplikatRemoteJson)
        }
    }
}
