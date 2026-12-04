package id.apotek.lestari.data

import android.content.Context
import android.util.Log
import id.apotek.lestari.data.local.CashEntryEntity
import id.apotek.lestari.data.local.ClosedMonthEntity
import id.apotek.lestari.data.local.DatabaseProvider
import id.apotek.lestari.data.local.MedicineEntity
import id.apotek.lestari.data.local.PurchaseEntity
import id.apotek.lestari.data.local.PurchaseItemEntity
import id.apotek.lestari.data.local.SaleEntity
import id.apotek.lestari.data.local.SaleItemEntity
import id.apotek.lestari.data.local.SupplierEntity
import androidx.room.withTransaction
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import id.apotek.lestari.ui.theme.dayKeyID
import id.apotek.lestari.ui.theme.tr
import id.apotek.lestari.ui.theme.parseISODate
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

/**
 * Titik masuk data tunggal antara UI dan Room/Firestore.
 * Seluruh batas hari/bulan dihitung dalam zona Asia/Jakarta (WIB).
 */
class Repository {

    private val jakarta: TimeZone = TimeZone.getTimeZone("Asia/Jakarta")

    private suspend fun <T> call(block: suspend () -> T): ApiResult<T> = try {
        ApiResult.Success(block())
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        ApiResult.Error(e.message ?: "Terjadi kesalahan", e)
    }


    /** Waktu sekarang sebagai string ISO UTC, sama seperti fmtDate() di web. */
    private fun nowIso(): String =
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }.format(Date())

    /** Awal hari (00:00 WIB) pada tanggal hari ini + offset, dalam milidetik epoch. */
    private fun jakartaDayStartMillis(offsetDays: Int = 0): Long =
        Calendar.getInstance(jakarta).apply {
            time = Date()
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            add(Calendar.DAY_OF_YEAR, offsetDays)
        }.timeInMillis

    /** Awal bulan ini (00:00 WIB tanggal 1), dalam milidetik epoch. */
    private fun jakartaMonthStartMillis(): Long =
        Calendar.getInstance(jakarta).apply {
            time = Date()
            set(Calendar.DAY_OF_MONTH, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis

    /** Cap waktu sekarang (ms epoch) untuk kolom sinkronisasi updatedAt. */
    private fun nowMillis(): Long = System.currentTimeMillis()

    /** Batas awal aman filter SQL (`createdAt >= :sinceIso`) — mundur 1 hari UTC
     *  agar perbedaan +07:00 WIB maupun string tanggal polos tidak pernah terlewat. */
    private fun sqlWindowStart(startMillis: Long): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
            timeZone = TimeZone.getTimeZone("UTC")
        }.format(Date(startMillis - 86_400_000L))

    /** Validasi tanggal kalender ketat berformat yyyy-MM-dd (menolak misalnya 2026-02-30). */
    private fun tanggalValid(s: String): Boolean {
        if (!Regex("""\d{4}-\d{2}-\d{2}""").matches(s)) return false
        return try {
            SimpleDateFormat("yyyy-MM-dd", Locale.US).apply { isLenient = false }.parse(s) != null
        } catch (_: Exception) {
            false
        }
    }

    /** Identitas awan acak untuk baris baru (awalan menandai tabelnya). */
    private fun genRemoteId(awalan: String): String = awalan + "-" + UUID.randomUUID().toString()

    /** Cocokkan barcode (kosong setara kosong, atau sama case-insensitive setelah trim). */
    private fun barcodeCocok(a: String?, b: String?): Boolean {
        val na = a?.trim()?.lowercase()?.ifBlank { null }
        val nb = b?.trim()?.lowercase()?.ifBlank { null }
        return na == nb
    }

    /** Label hari Indonesia: "Sen", "Sel", ... "Min". */
    private fun dayLabelID(date: Date): String =
        SimpleDateFormat("EEE", Locale("id", "ID")).apply { timeZone = jakarta }.format(date)

    /** Label tanggal Indonesia: "27 Okt" (untuk grafik laba per periode). */
    private fun dayDateLabelID(date: Date): String =
        SimpleDateFormat("d MMM", Locale("id", "ID")).apply { timeZone = jakarta }.format(date)


    private fun MedicineEntity.toModel() = Medicine(
        id, name, category, medicineType, unit, buyPrice, sellPrice, wholesalePrice, stock, expiryDate, barcode, createdAt
    )

    private fun CashEntryEntity.toModel() = CashEntry(
        id, type, category, description, amount, source, createdAt
    )


    suspend fun getDashboard(): ApiResult<Dashboard> = call {
        val db = DatabaseProvider.db
        val startToday = jakartaDayStartMillis(0)
        val endToday = jakartaDayStartMillis(1)
        val startYesterday = jakartaDayStartMillis(-1)
        val startMonth = jakartaMonthStartMillis()
        val earliestStart = minOf(startMonth, startYesterday, jakartaDayStartMillis(-6))
        val sinceIso = sqlWindowStart(earliestStart)
        val entries = db.cashDao().getSince(sinceIso)
        val meds = db.medicineDao().getAll()
        val salesRows = db.saleDao().getSince(sinceIso)
        val items = db.saleDao().getItemsSince(sinceIso)
        val in30Key = dayKeyID(Date(jakartaDayStartMillis(30)))
        val medById = meds.associateBy { it.id }

        fun instantOf(iso: String): Long? = parseISODate(iso)?.time
        // Akumulasi sebagai Long sebelum dijepit ke Int untuk menghindari overflow di atas Int.MAX_VALUE.
        var todayIn = 0L
        var yesterdayIn = 0L
        var todayOut = 0L
        var monthIn = 0L
        var monthOut = 0L
        for (e in entries) {
            val t = instantOf(e.createdAt) ?: continue
            // Pemasukan Beranda hanya menghitung source "sale"; kas masuk manual hanya masuk Saldo Kas.
            if (t in startToday until endToday) {
                if (e.type == "in" && e.source == "sale") todayIn += e.amount
                else if (e.type == "out") todayOut += e.amount
            }
            // Pemasukan kemarin (untuk insight "vs kemarin" di hero Beranda).
            if (t in startYesterday until startToday) {
                if (e.type == "in" && e.source == "sale") yesterdayIn += e.amount
            }
            if (t in startMonth until endToday) {
                if (e.type == "in" && e.source == "sale") monthIn += e.amount
                else if (e.type == "out") monthOut += e.amount
            }
        }
<<<<<<< HEAD
=======
        // Stok perlu perhatian: Habis (0) + Rendah (1-9) pada skala status
        // stok yang baru, dipakai Beranda sebagai penanda ada stok mendesak.
        val lowStockCount = meds.count { it.stock < 10 }
>>>>>>> e9be6db55c7a3da06e7f85876589132499d353d3
        // Sertakan obat yang sudah lewat tanggal maupun akan kedaluwarsa dalam 30 hari ke depan (WIB).
        val expiringCount = meds.count {
            val exp = it.expiryDate
            !exp.isNullOrBlank() && exp <= in30Key
        }
        val todaySales = salesRows.filter { (instantOf(it.createdAt) ?: -1) in startToday until endToday }
        // "Obat yang Terjual" di Beranda hanya dari penjualan hari ini.
        val todaySaleIds = todaySales.map { it.id }.toSet()
        val bestSellers = items.filter { it.saleId in todaySaleIds }
            .groupBy { it.medicineId }
            .map { (id, list) -> BestSeller(medById[id]?.name ?: list.first().medicineName, list.sumOf { it.qty }, list.sumOf { it.subtotal }) }
            .sortedByDescending { it.qty }
        val last7Days = (6 downTo 0).map { offset ->
            val dayStart = jakartaDayStartMillis(-offset)
            val next = dayStart + 24L * 60 * 60 * 1000
            var income = 0
            var expense = 0
            for (e in entries) {
                val t = instantOf(e.createdAt) ?: continue
                if (t in dayStart until next) {
                    if (e.type == "in" && e.source == "sale") income += e.amount
                    else if (e.type == "out") expense += e.amount
                }
            }
            val date = Date(dayStart)
            DayCash(dayKeyID(date), dayLabelID(date), income, expense)
        }
        Dashboard(
            todayIn = todayIn.toIntClamped(), yesterdayIn = yesterdayIn.toIntClamped(), todayOut = todayOut.toIntClamped(), todayProfit = (todayIn - todayOut).toIntClamped(),
            monthIn = monthIn.toIntClamped(), monthOut = monthOut.toIntClamped(), monthProfit = (monthIn - monthOut).toIntClamped(),
            totalMedicines = meds.size, expiringCount = expiringCount,
            bestSellers = bestSellers, last7Days = last7Days
        )
    }

    suspend fun listMedicines(search: String = ""): ApiResult<ListMedicinesResponse> = call {
        val dao = DatabaseProvider.db.medicineDao()
        val q = search.trim()
        val filtered = if (q.isBlank()) dao.getAll() else dao.searchActive(q)
        ListMedicinesResponse(filtered.map { it.toModel() })
    }

    suspend fun createMedicine(args: MedicineArgs): ApiResult<IdResponse> = call {
        if (args.name.isBlank()) throw IllegalArgumentException(tr("Nama obat tidak boleh kosong", "Medicine name must not be empty"))
        if (args.sellPrice < 0) throw IllegalArgumentException(tr("Harga jual tidak boleh negatif", "Sell price must not be negative"))
        if (args.stock < 0) throw IllegalArgumentException(tr("Stok tidak boleh negatif", "Stock must not be negative"))
        if (args.wholesalePrice < 0) throw IllegalArgumentException(tr("Harga grosir tidak boleh negatif", "Wholesale price must not be negative"))
        if (args.buyPrice < 0) throw IllegalArgumentException(tr("Harga beli tidak boleh negatif", "Buy price must not be negative"))
        val dao = DatabaseProvider.db.medicineDao()
        val barcode = args.barcode?.trim().orEmpty().ifBlank { null }
        if (barcode != null) {
            val dup = dao.findByBarcodeAny(barcode)
            if (dup != null && dup.terhapus == 0) {
                throw IllegalStateException("Barcode $barcode sudah dipakai untuk ${dup.name}")
            }
            if (dup != null) {
                // Hidupkan ulang tombstone jika barcode sama agar tidak menabrak indeks unik SQLite.
                dao.update(
                    dup.copy(
                        name = args.name, category = args.category, medicineType = args.medicineType.trim(), unit = args.unit,
                        sellPrice = args.sellPrice,
                        buyPrice = args.buyPrice,
                        wholesalePrice = args.wholesalePrice, stock = args.stock,
                        expiryDate = args.expiryDate, terhapus = 0,
                        updatedAt = nowMillis(), kotor = 1
                    )
                )
                return@call IdResponse(dup.id)
            }
        }
        val id = dao.insert(
            MedicineEntity(
                name = args.name, category = args.category, medicineType = args.medicineType.trim(), unit = args.unit,
                buyPrice = args.buyPrice, sellPrice = args.sellPrice,
                wholesalePrice = args.wholesalePrice,
                stock = args.stock,
                expiryDate = args.expiryDate, barcode = barcode, createdAt = nowIso(),
                remoteId = genRemoteId("obat"), updatedAt = nowMillis()
            )
        ).toInt()
        IdResponse(id)
    }

    suspend fun updateMedicine(args: UpdateMedicineArgs): ApiResult<OkResponse> = call {
        if (args.name.isBlank()) throw IllegalArgumentException(tr("Nama obat tidak boleh kosong", "Medicine name must not be empty"))
        if (args.sellPrice < 0) throw IllegalArgumentException(tr("Harga jual tidak boleh negatif", "Sell price must not be negative"))
        if (args.stock < 0) throw IllegalArgumentException(tr("Stok tidak boleh negatif", "Stock must not be negative"))
        if (args.wholesalePrice < 0) throw IllegalArgumentException(tr("Harga grosir tidak boleh negatif", "Wholesale price must not be negative"))
        if (args.buyPrice < 0) throw IllegalArgumentException(tr("Harga beli tidak boleh negatif", "Buy price must not be negative"))
        val dao = DatabaseProvider.db.medicineDao()
        val barcode = args.barcode?.trim().orEmpty().ifBlank { null }
        if (barcode != null) {
            // Cek findByBarcodeAny agar tidak bentrok dengan indeks unik barcode milik baris tombstone lain.
            val dup = dao.findByBarcodeAny(barcode)
            if (dup != null && dup.id != args.id) {
                throw IllegalStateException("Barcode $barcode sudah dipakai untuk ${dup.name}")
            }
        }
        val old = dao.getById(args.id)
        val changed = dao.update(
            MedicineEntity(
                id = args.id, name = args.name, category = args.category,
                medicineType = (args.medicineType ?: old?.medicineType ?: "").trim(),
                unit = args.unit,
                buyPrice = args.buyPrice, sellPrice = args.sellPrice,
                wholesalePrice = args.wholesalePrice,
                stock = args.stock,
                expiryDate = args.expiryDate, barcode = barcode,
                createdAt = old?.createdAt ?: nowIso(),
                remoteId = old?.remoteId?.ifBlank { null } ?: genRemoteId("obat"),
                updatedAt = nowMillis(), kotor = 1
            )
        )
        if (changed == 0) throw IllegalStateException("Obat tidak ditemukan")
        OkResponse(true)
    }

    suspend fun deleteMedicine(id: Int): ApiResult<OkResponse> = call {
        // Riwayat penjualan tetap utuh: item penjualan menyimpan snapshot
        // nama obat, jadi menghapus obat tidak menghapus riwayat.
        val deleted = DatabaseProvider.db.medicineDao().deleteById(id, nowMillis())
        if (deleted == 0) throw IllegalStateException("Obat tidak ditemukan")
        OkResponse(true)
    }

    suspend fun restoreMedicines(ids: List<Int>): ApiResult<Int> = call {
        if (ids.isEmpty()) return@call 0
        val db = DatabaseProvider.db
        val dao = db.medicineDao()
        val now = nowMillis()
        var restored = 0
        db.withTransaction {
            for (chunk in ids.distinct().chunked(500)) {
                restored += dao.restoreByIds(chunk, now)
            }
        }
        restored
    }

    suspend fun bulkImport(args: BulkImportArgs): ApiResult<BulkImportResponse> = call {
        val db = DatabaseProvider.db
        val dao = db.medicineDao()
        var inserted = 0
        var updated = 0
        var skipped = 0
        db.withTransaction {
            for (item in args.items) {
                if (item.name.isBlank()) {
                    skipped++
                    continue
                }
                if (item.sellPrice < 0) {
                    skipped++
                    continue
                }
                if (item.stock < 0 || item.wholesalePrice < 0 || item.buyPrice < 0) {
                    skipped++
                    continue
                }
                val barcode = item.barcode?.trim().orEmpty().ifBlank { null }
                // Baris tanpa barcode: cocokkan juga via nama (+ kategori/satuan,
                // case-insensitive) supaya impor ulang tidak menggandakan obat.
                val existing = if (barcode != null) {
                    dao.findByBarcodeAny(barcode)
                } else {
                    // Cocokkan langsung di SQL berdasar id DESC.
                    dao.cariDuplikatPerIdDesc(item.name, item.category, item.unit)
                }
                if (existing != null) {
                    dao.update(
                        existing.copy(
                            name = item.name, category = item.category,
                            medicineType = item.medicineType.trim().ifBlank { existing.medicineType },
                            unit = item.unit,
                            sellPrice = if (item.sellPrice > 0) item.sellPrice else existing.sellPrice,
                            // Pertahankan nilai grosir/beli/kadaluarsa/barcode lama bila sel impor kosong.
                            wholesalePrice = if (item.wholesalePrice > 0) item.wholesalePrice else existing.wholesalePrice,
                            buyPrice = if (item.buyPrice > 0) item.buyPrice else existing.buyPrice,
                            stock = item.stock,
                            expiryDate = item.expiryDate ?: existing.expiryDate, barcode = barcode ?: existing.barcode,
                            terhapus = 0,
                            updatedAt = nowMillis(), kotor = 1
                        )
                    )
                    updated++
                } else {
                    dao.insert(
                        MedicineEntity(
                            name = item.name, category = item.category, medicineType = item.medicineType.trim(), unit = item.unit,
                            buyPrice = item.buyPrice, sellPrice = item.sellPrice,
                            wholesalePrice = item.wholesalePrice,
                            stock = item.stock,
                            expiryDate = item.expiryDate, barcode = barcode, createdAt = nowIso(),
                            remoteId = genRemoteId("obat"), updatedAt = nowMillis()
                        )
                    )
                    inserted++
                }
            }
        }
        BulkImportResponse(inserted = inserted, updated = updated, skipped = skipped, total = args.items.size)
    }


    suspend fun createSale(args: CreateSaleArgs, context: Context? = null): ApiResult<CreateSaleResponse> = call {
        // Guard pengaman bila bulan berjalan suatu saat bisa ditutup.
        if (bulanTerkunci(bulanKeyDariMillis(nowMillis()))) throw IllegalStateException(tr("Bulan ini sudah ditutup, penjualan tidak bisa ditambah", "This month is closed, sales cannot be added"))
        // Validasi metode bayar agar agregasi ringkasan tidak kehilangan nominal.
        if (args.paymentMethod !in setOf("Tunai", "QRIS", "Transfer")) throw IllegalArgumentException(tr("Cara bayar tidak dikenal: ${args.paymentMethod}", "Unknown payment method: ${args.paymentMethod}"))
        val db = DatabaseProvider.db
        if (args.items.isEmpty()) throw IllegalArgumentException(tr("Keranjang kosong", "The cart is empty"))
        for (item in args.items) {
            if (item.qty <= 0) throw IllegalArgumentException(tr("Jumlah obat harus lebih dari 0", "Quantity must be more than 0"))
        }
        // Gabungkan qty per obat lebih dulu sebelum validasi stok untuk keranjang duplikat.
        val qtyById = args.items.groupBy { it.medicineId }
            .mapValues { (_, list) -> list.sumOf { it.qty } }
        var total = 0L
        data class Line(val med: MedicineEntity, val qty: Int, val unitPrice: Int, val priceType: String, val subtotal: Long)
        val lines = args.items.map { item ->
            val med = db.medicineDao().getById(item.medicineId)
                ?: throw IllegalStateException("Obat tidak ditemukan")
            // Gunakan harga grosir hanya jika dipilih dan wholesalePrice > 0.
            val wholesale = item.useWholesale && med.wholesalePrice > 0
            val unitPrice = if (wholesale) med.wholesalePrice else med.sellPrice
            if (unitPrice <= 0) throw IllegalArgumentException(tr("Harga jual ${med.name} belum diatur", "Sell price for ${med.name} is not set"))
            val subtotal = unitPrice.toLong() * item.qty
            total += subtotal
            Line(med, item.qty, unitPrice, if (wholesale) "GROSIR" else "ECER", subtotal)
        }
        // Tolak total > Int.MAX_VALUE secara eksplisit karena kolom entity Room bertipe Int.
        if (total > Int.MAX_VALUE) throw IllegalArgumentException(tr("Total penjualan terlalu besar", "The sale total is too large"))
        // Kurang bayar ditolak sebagai Error (bukan lunas dengan kembalian 0).
        if (args.amountPaid < total) throw IllegalArgumentException(tr("Uang dibayar kurang dari total", "The amount paid is less than the total"))
        val change = args.amountPaid - total
        val now = Date()
        val nowMs = nowMillis()
        // Format invoice "INV - dd/MM/yy" sengaja dibagi semua transaksi pada tanggal yang sama.
        val invoiceNo = "INV - " + SimpleDateFormat("dd/MM/yy", Locale("id", "ID")).apply {
            timeZone = jakarta
        }.format(now)
        val createdAt = nowIso()
        val medById = lines.associate { it.med.id to it.med }
        val nameById = lines.associate { it.med.id to it.med.name }

        val saleSeed = SaleEntity(
            invoiceNo = invoiceNo, total = total.toInt(), paymentMethod = args.paymentMethod,
            amountPaid = args.amountPaid, changeAmount = change.toInt(), createdAt = createdAt,
            remoteId = genRemoteId("jual"), updatedAt = nowMs
        )
        val itemSeeds = lines.map {
            SaleItemEntity(
                saleId = 0, medicineId = it.med.id, medicineName = it.med.name,
                qty = it.qty, price = it.unitPrice, priceType = it.priceType, buyPrice = it.med.buyPrice,
                subtotal = it.subtotal.toInt(), category = it.med.category, unit = it.med.unit,
                remoteId = genRemoteId("jualitem"), updatedAt = nowMs
            ) to it.med.remoteId
        }
        val cashSeed = CashEntryEntity(
            type = "in", category = "Penjualan", description = "Penjualan $invoiceNo",
            amount = total.toInt(), source = "sale", createdAt = createdAt,
            remoteId = genRemoteId("kas"), updatedAt = nowMs
        )
        val itemsUnik = qtyById.mapNotNull { (medicineId, qty) ->
            medById[medicineId]?.let { ItemCheckoutAtomik(it, qty) }
        }

        // Jalankan checkout atomik di Firestore bila online; fallback ke Room lokal jika offline/timeout.
        val stokCloud = if (context != null) {
            try {
                OnlineCheckout.bayarAtomik(
                    context = context,
                    itemsUnik = itemsUnik,
                    sale = saleSeed,
                    saleItems = itemSeeds,
                    cash = cashSeed,
                    nowMs = nowMs
                )
            } catch (e: StokCloudException) {
                if (e.cloudStock != null && e.cloudUpdatedAt != null) {
                    db.medicineDao().setStockBersih(e.medicineId, e.cloudStock, e.cloudUpdatedAt)
                }
                throw e
            }
        } else null

        val sudahSinkron = stokCloud != null
        val kotorFlag = if (sudahSinkron) 0 else 1

        db.withTransaction {
            if (stokCloud != null) {
                for ((medicineId, hasilStok) in stokCloud) {
                    db.medicineDao().setStockBersih(medicineId, hasilStok.first, hasilStok.second)
                }
            } else {
                // Kurangi stok secara atomik lokal; decrementStock return 0 = stok tidak cukup.
                for ((medicineId, qty) in qtyById) {
                    val changed = db.medicineDao().decrementStock(medicineId, qty, nowMs)
                    if (changed == 0) throw IllegalStateException(tr("Stok ${nameById[medicineId] ?: "obat"} tidak cukup", "Not enough stock of ${nameById[medicineId] ?: "the medicine"}"))
                }
            }
            val saleId = db.saleDao().insert(saleSeed.copy(kotor = kotorFlag)).toInt()
            db.saleDao().insertItems(
                itemSeeds.map { (item, _) -> item.copy(saleId = saleId, kotor = kotorFlag) }
            )
            // Catat kas masuk supaya Keuangan & Beranda ikut berubah
            db.cashDao().insert(cashSeed.copy(kotor = kotorFlag))
            CreateSaleResponse(saleId, invoiceNo, total.toInt(), change.toInt())
        }
    }

    suspend fun listSales(limit: Int = Int.MAX_VALUE): ApiResult<ListSalesResponse> = call {
        val db = DatabaseProvider.db
        // Muat jendela penjualan + itemnya dalam satu query SQL (hindari N+1).
        val saleRows = db.saleDao().getRecent(limit)
        val itemRows = if (saleRows.isEmpty()) emptyList() else db.saleDao().getItemsForSales(saleRows.map { it.id })
        val itemsBySale = itemRows.groupBy { it.saleId }
        val sales = saleRows.map { s ->
            val items = itemsBySale[s.id].orEmpty().map {
                SaleItem(it.medicineName, it.qty, it.price, it.subtotal, it.category, it.unit, it.priceType)
            }
            Sale(s.id, s.invoiceNo, s.total, s.paymentMethod, s.amountPaid, s.changeAmount, s.createdAt, items)
        }
        ListSalesResponse(sales)
    }

    // Saring tombstone di sini karena getByIdAny tidak memfilter terhapus.
    suspend fun getSaleById(id: Int): ApiResult<Sale?> = call {
        val db = DatabaseProvider.db
        val s = db.saleDao().getByIdAny(id)
        if (s == null || s.terhapus != 0) null
        else {
            val items = db.saleDao().getItemsForSale(id).map {
                SaleItem(it.medicineName, it.qty, it.price, it.subtotal, it.category, it.unit, it.priceType)
            }
            Sale(s.id, s.invoiceNo, s.total, s.paymentMethod, s.amountPaid, s.changeAmount, s.createdAt, items)
        }
    }

    // Total penjualan bulan ini per metode dari seluruh DB (bukan hanya halaman listSales).
    suspend fun getMonthSalesByMethod(): ApiResult<Map<String, Long>> = call {
        val startMonth = jakartaMonthStartMillis()
        val endToday = jakartaDayStartMillis(1)
        val hasil = agregatPenjualanPerMetode(DatabaseProvider.db.saleDao().getSince(sqlWindowStart(startMonth)), startMonth, endToday)
        if (hasil.metodeTakDikenal.isNotEmpty()) {
            Log.w("Repository", "MB1: ${hasil.metodeTakDikenal.size} penjualan bulan ini metodenya tak dikenal dan tidak masuk ringkasan: ${hasil.metodeTakDikenal.distinct().take(5)}")
        }
        hasil.totals
    }


    // Muat seluruh entri kas agar perhitungan Saldo Kas selalu lengkap.
    suspend fun listCashEntries(limit: Int = Int.MAX_VALUE): ApiResult<ListCashResponse> = call {
        val dao = DatabaseProvider.db.cashDao()
        val entries = (if (limit == Int.MAX_VALUE) dao.getAll() else dao.getRecent(limit)).map { it.toModel() }
        ListCashResponse(entries)
    }

    suspend fun createCashEntry(args: CreateCashEntryArgs): ApiResult<IdResponse> = call {
        if (args.type != "in" && args.type != "out")
            throw IllegalArgumentException(tr("Jenis kas harus \"in\" atau \"out\"", "Cash type must be \"in\" or \"out\""))
        if (args.amount < 0)
            throw IllegalArgumentException(tr("Jumlah kas tidak boleh negatif", "Cash amount must not be negative"))
        if (args.createdAt != null && parseISODate(args.createdAt) == null)
            throw IllegalArgumentException(tr("Tanggal kas tidak valid", "Invalid cash date"))
        // Tolak entri kas bila tanggalnya jatuh di bulan yang sudah ditutup.
        val bulanKasBaru = args.createdAt?.let { bulanKeyDariIso(it) }
        if (bulanKasBaru != null && bulanTerkunci(bulanKasBaru))
            throw IllegalArgumentException(tr("Bulan $bulanKasBaru sudah ditutup, entri kas tidak bisa ditambah", "Month $bulanKasBaru is closed, cash entries cannot be added"))
        val id = DatabaseProvider.db.cashDao().insert(
            CashEntryEntity(
                type = args.type, category = args.category, description = args.description,
                amount = args.amount, source = "manual", createdAt = args.createdAt ?: nowIso(),
                remoteId = genRemoteId("kas"), updatedAt = nowMillis()
            )
        ).toInt()
        IdResponse(id)
    }

    suspend fun deleteCashEntry(id: Int): ApiResult<OkResponse> = call {
        // Kas dari penjualan tidak bisa dihapus, kalau bisa, Saldo Kas dan
        // laporan tidak lagi cocok dengan riwayat penjualan.
        val entry = DatabaseProvider.db.cashDao().getById(id)
        if (entry?.source == "sale") throw IllegalStateException("Kas penjualan tidak bisa dihapus")
        val bulanKasHapus = entry?.createdAt?.let { bulanKeyDariIso(it) }
        if (bulanKasHapus != null && bulanTerkunci(bulanKasHapus)) throw IllegalStateException(tr("Bulan $bulanKasHapus sudah ditutup, entri kas tidak bisa dihapus", "Month $bulanKasHapus is closed, cash entries cannot be deleted"))
        val deleted = DatabaseProvider.db.cashDao().deleteById(id, nowMillis())
        if (deleted == 0) throw IllegalStateException("Kas tidak ditemukan")
        OkResponse(true)
    }


    suspend fun getProfitReport(period: String = "month"): ApiResult<ProfitReport> = call {
        val db = DatabaseProvider.db
        val now = Date()
        val startToday = jakartaDayStartMillis(0)
        val endToday = jakartaDayStartMillis(1)
        val startMonth = jakartaMonthStartMillis()
        val startLast30 = jakartaDayStartMillis(-29)
        val start = when (period) {
            "today" -> startToday
            "month" -> startMonth
            "last30" -> startLast30
            "all" -> 0L
            else -> throw IllegalArgumentException(tr("Periode tidak dikenal: $period", "Unknown period: $period"))
        }
        val end = if (period == "all") Long.MAX_VALUE else endToday
        val windowSince = if (period == "all") null else sqlWindowStart(minOf(start, if (period == "today") jakartaDayStartMillis(-6) else start))
        val salesRows = if (windowSince != null) db.saleDao().getSince(windowSince) else db.saleDao().getAll()
        val items = if (windowSince != null) db.saleDao().getItemsSince(windowSince) else db.saleDao().getAllItems()
        val meds = db.medicineDao().getAll()
        val entries = if (windowSince != null) db.cashDao().getSince(windowSince) else db.cashDao().getAll()
        val medById = meds.associateBy { it.id }
        fun inPeriod(iso: String): Boolean {
            val t = parseISODate(iso)?.time ?: return false
            return t in start until end
        }
        val periodSales = salesRows.filter { inPeriod(it.createdAt) }
        val periodSaleIds = periodSales.map { it.id }.toSet()
        val periodItems = items.filter { it.saleId in periodSaleIds }

        // HPP = sum(qty * buyPrice snapshot); akumulasi sebagai Long lalu jepit ke Int.
        val revenue = periodItems.sumOf { it.subtotal.toLong() }.toIntClamped()
        val itemsSold = periodItems.sumOf { it.qty }
        val hpp = periodItems.sumOf { it.qty.toLong() * it.buyPrice.toLong() }.toIntClamped()

        val periodOut = entries.filter { it.type == "out" && inPeriod(it.createdAt) }
        val operationalExpense = periodOut.filter { !it.category.trim().equals("Beli Stok", ignoreCase = true) }.sumOf { it.amount.toLong() }.toIntClamped()
        val laba = hitungLaba(revenue, hpp, operationalExpense)
        val netProfit = laba.netProfit
        val marginPct = laba.marginPct

        data class Agg(var qty: Int = 0, var revenue: Long = 0)
        val medAgg = linkedMapOf<Int, Agg>()
        val medName = mutableMapOf<Int, String>()
        val medCategory = mutableMapOf<Int, String>()
        for (it in periodItems) {
            val category = medById[it.medicineId]?.category ?: "Lainnya"
            val cur = medAgg.getOrPut(it.medicineId) { Agg() }
            cur.qty += it.qty; cur.revenue += it.subtotal.toLong()
            // Nama tampilan: nama obat saat ini, fallback ke snapshot nama item.
            medName[it.medicineId] = medById[it.medicineId]?.name ?: it.medicineName
            medCategory[it.medicineId] = category
        }
        val byMedicine = medAgg.entries.map { (id, a) ->
            ProfitByMedicine(medName[id] ?: "", medCategory[id] ?: "Lainnya", a.qty, a.revenue.toIntClamped())
        }.sortedByDescending { it.revenue }

        // Mode "Hari Ini" tetap menampilkan grafik 7 hari terakhir; mode "Semua" dibatasi 365 hari.
        val saleById = salesRows.associateBy { it.id }
        val firstDayStart = when (period) {
            "today" -> jakartaDayStartMillis(-6)
            "month" -> startMonth
            "last30" -> startLast30
            "all" -> periodSales.minOfOrNull { parseISODate(it.createdAt)?.time ?: Long.MAX_VALUE }
                ?.let { t ->
                    Calendar.getInstance(jakarta).apply {
                        time = Date(t)
                        set(Calendar.HOUR_OF_DAY, 0); set(Calendar.MINUTE, 0); set(Calendar.SECOND, 0); set(Calendar.MILLISECOND, 0)
                    }.timeInMillis
                } ?: startToday
            else -> startToday
        }
        val dayCount = ((endToday - firstDayStart) / (24L * 60 * 60 * 1000)).toInt().coerceAtLeast(1).coerceAtMost(365)
        // Kelompokkan item dan kas per kunci hari WIB dalam sekali pindai (O(N), pakai Long).
        val revByDay = mutableMapOf<String, Long>()
        for (it in items) {
            val sale = saleById[it.saleId] ?: continue
            val t = parseISODate(sale.createdAt)?.time ?: continue
            val key = dayKeyID(Date(t))
            revByDay[key] = (revByDay[key] ?: 0L) + it.subtotal.toLong()
        }
        val opxByDay = mutableMapOf<String, Long>()
        for (e in entries) {
            if (e.type != "out") continue
            if (e.category.trim().equals("Beli Stok", ignoreCase = true)) continue
            val t = parseISODate(e.createdAt)?.time ?: continue
            val key = dayKeyID(Date(t))
            opxByDay[key] = (opxByDay[key] ?: 0L) + e.amount.toLong()
        }
        val hppByDay = mutableMapOf<String, Int>()
        for (it in items) {
            val sale = saleById[it.saleId] ?: continue
            val t = parseISODate(sale.createdAt)?.time ?: continue
            val key = dayKeyID(Date(t))
            hppByDay[key] = ((hppByDay[key] ?: 0).toLong() + it.qty.toLong() * it.buyPrice.toLong()).toIntClamped()
        }
        val daily = (dayCount - 1 downTo 0).map { offset ->
            val dayStart = jakartaDayStartMillis(-offset)
            val date = Date(dayStart)
            val key = dayKeyID(date)
            val rev = (revByDay[key] ?: 0L).toIntClamped()
            val opx = (opxByDay[key] ?: 0L).toIntClamped()
            val hppDay = hppByDay[key] ?: 0
            ProfitDaily(key, dayDateLabelID(date), rev, (rev.toLong() - hppDay - opx).toIntClamped())
        }

        ProfitReport(
            period = period, revenue = revenue,
            marginPct = marginPct, hpp = laba.hpp,
            grossProfit = laba.grossProfit, grossMarginPct = laba.grossMarginPct,
            operationalExpense = operationalExpense,
            netProfit = netProfit,
            transactionCount = periodSales.size, itemsSold = itemsSold,
            byMedicine = byMedicine,
            daily = daily
        )
    }


    /** Rekap penjualan untuk ekspor Excel; agregasinya delegasi ke [agregatRekapPenjualan]. */
    suspend fun getRekapPenjualan(period: String = "month"): ApiResult<RekapPenjualan> = call {
        val db = DatabaseProvider.db
        val startToday = jakartaDayStartMillis(0)
        val endToday = jakartaDayStartMillis(1)
        val startMonth = jakartaMonthStartMillis()
        val startLast30 = jakartaDayStartMillis(-29)
        val start = when (period) {
            "today" -> startToday
            "month" -> startMonth
            "last30" -> startLast30
            "all" -> 0L
            else -> throw IllegalArgumentException(tr("Periode tidak dikenal: $period", "Unknown period: $period"))
        }
        val end = if (period == "all") Long.MAX_VALUE else endToday
        val sinceIso = if (period == "all") null else sqlWindowStart(start)
        val salesRows = if (sinceIso != null) db.saleDao().getSince(sinceIso) else db.saleDao().getAll()
        val items = if (sinceIso != null) db.saleDao().getItemsSince(sinceIso) else db.saleDao().getAllItems()
        val meds = db.medicineDao().getAll()
        val medById = meds.associateBy { it.id }
        agregatRekapPenjualan(salesRows, items, medById, start, end, period)
    }


    /** True jika bulan ("yyyy-MM") terkunci; dipakai juga oleh guard sync OnlineSync. */
    suspend fun bulanTerkunci(bulan: String): Boolean =
        DatabaseProvider.db.closedMonthDao().getByBulan(bulan) != null

    /** Daftar bulan yang sudah ditutup, terbaru dulu. */
    suspend fun listBulanTertutup(): ApiResult<List<ClosedMonthEntity>> = call {
        DatabaseProvider.db.closedMonthDao().getAll()
    }

    /** Tutup satu bulan: hanya bulan yang sudah lewat dan belum ditutup. */
    suspend fun tutupBulan(bulan: String): ApiResult<OkResponse> = call {
        if (!bulanValid(bulan)) throw IllegalArgumentException(tr("Bulan tidak valid: $bulan", "Invalid month: $bulan"))
        if (!bulanSelesai(bulan)) throw IllegalStateException(tr("Bulan $bulan belum selesai", "Month $bulan has not ended yet"))
        val dao = DatabaseProvider.db.closedMonthDao()
        if (dao.getByBulan(bulan) != null) throw IllegalStateException(tr("Bulan $bulan sudah ditutup", "Month $bulan is already closed"))
        dao.insert(ClosedMonthEntity(bulan = bulan, ditutupPada = nowMillis()))
        OkResponse(true)
    }

    /** Buka lagi bulan yang sudah ditutup (dengan konfirmasi di UI). */
    suspend fun bukaBulan(bulan: String): ApiResult<OkResponse> = call {
        val hapus = DatabaseProvider.db.closedMonthDao().deleteByBulan(bulan)
        if (hapus == 0) throw IllegalStateException(tr("Bulan $bulan belum ditutup", "Month $bulan is not closed"))
        OkResponse(true)
    }

    /** Rekap penjualan satu bulan ("yyyy-MM") untuk Tutup Buku dan ekspor Excel. */
    suspend fun getRekapPenjualanBulan(bulan: String): ApiResult<RekapPenjualan> = call {
        val (start, end) = rentangBulan(bulan)
            ?: throw IllegalArgumentException(tr("Bulan tidak valid: $bulan", "Invalid month: $bulan"))
        val db = DatabaseProvider.db
        val sinceIso = sqlWindowStart(start)
        val salesRows = db.saleDao().getSince(sinceIso)
        val items = db.saleDao().getItemsSince(sinceIso)
        val meds = db.medicineDao().getAll()
        withContext(Dispatchers.Default) {
            val medById = meds.associateBy { it.id }
            agregatRekapPenjualan(salesRows, items, medById, start, end, bulan)
        }
    }

    /** Rekap penjualan banyak bulan dalam satu baca database untuk TutupBukuScreen. */
    suspend fun getRekapPenjualanBulanan(bulanList: List<String>): ApiResult<Map<String, RekapPenjualan>> = call {
        val rentangList = bulanList.distinct().mapNotNull { b -> rentangBulan(b)?.let { b to it } }
        if (rentangList.isEmpty()) return@call emptyMap()
        val minStart = rentangList.minOf { it.second.first }
        val db = DatabaseProvider.db
        val sinceIso = sqlWindowStart(minStart)
        val salesRows = db.saleDao().getSince(sinceIso)
        val items = db.saleDao().getItemsSince(sinceIso)
        val meds = db.medicineDao().getAll()
        withContext(Dispatchers.Default) {
            val medById = meds.associateBy { it.id }
            agregatRekapPenjualanPerBulan(rentangList.map { it.first }, salesRows, items, medById)
        }
    }


    suspend fun getBestSellers(period: String = "month"): ApiResult<List<BestSeller>> = call {
        val db = DatabaseProvider.db
        val startToday = jakartaDayStartMillis(0)
        val endToday = jakartaDayStartMillis(1)
        val startMonth = jakartaMonthStartMillis()
        val startLast30 = jakartaDayStartMillis(-29)
        val start = when (period) {
            "today" -> startToday
            "month" -> startMonth
            "last30" -> startLast30
            "all" -> 0L
            else -> throw IllegalArgumentException(tr("Periode tidak dikenal: $period", "Unknown period: $period"))
        }
        val end = if (period == "all") Long.MAX_VALUE else endToday
        val sinceIso = if (period == "all") null else sqlWindowStart(start)
        val salesRows = if (sinceIso != null) db.saleDao().getSince(sinceIso) else db.saleDao().getAll()
        val items = if (sinceIso != null) db.saleDao().getItemsSince(sinceIso) else db.saleDao().getAllItems()
        val medById = db.medicineDao().getAll().associateBy { it.id }
        fun inPeriod(iso: String): Boolean {
            val t = parseISODate(iso)?.time ?: return false
            return t in start until end
        }
        val periodSaleIds = salesRows.filter { inPeriod(it.createdAt) }.map { it.id }.toSet()
        items.filter { it.saleId in periodSaleIds }
            .groupBy { it.medicineId }
            .map { (id, list) -> BestSeller(medById[id]?.name ?: list.first().medicineName, list.sumOf { it.qty }, list.sumOf { it.subtotal }) }
            .sortedByDescending { it.qty }
            .take(20)
    }

    // Pembelian PBF bersifat catatan saja (tidak mengubah stok, saldo kas, atau harga beli obat).

    private fun PurchaseItemEntity.toModel() =
        PurchaseItem(medicineName, qty, unit, buyPrice, subtotal)

    suspend fun listPurchases(): ApiResult<ListPurchasesResponse> = call {
        val dao = DatabaseProvider.db.purchaseDao()
        val itemsByPurchase = dao.getAllItems().groupBy { it.purchaseId }
        val purchases = dao.getAll().map { p ->
            Purchase(
                id = p.id,
                pbfName = p.pbfName,
                invoiceNo = p.invoiceNo,
                date = p.date,
                total = p.total,
                ppn = p.ppn,
                paymentType = p.paymentType,
                dueDate = p.dueDate,
                createdAt = p.createdAt,
                items = itemsByPurchase[p.id].orEmpty().map { it.toModel() }
            )
        }
        ListPurchasesResponse(purchases)
    }

    suspend fun createPurchase(args: CreatePurchaseArgs): ApiResult<IdResponse> = call {
        if (args.pbfName.isBlank()) throw IllegalArgumentException(tr("Faktur PBF tidak boleh kosong", "The PBF name must not be empty"))
        if (args.items.isEmpty()) throw IllegalArgumentException(tr("Isi minimal satu obat yang dibeli", "Add at least one purchased medicine"))
        args.items.forEach {
            if (it.medicineName.isBlank()) throw IllegalArgumentException(tr("Nama obat tidak boleh kosong", "Medicine name must not be empty"))
            if (it.qty <= 0) throw IllegalArgumentException(tr("Jumlah obat harus lebih dari 0", "Quantity must be more than 0"))
            if (it.buyPrice <= 0) throw IllegalArgumentException(tr("Harga beli harus lebih dari 0", "Buy price must be more than 0"))
        }
        if (args.ppn < 0) throw IllegalArgumentException(tr("PPN tidak boleh negatif", "PPN/VAT must not be negative"))
        if (args.paymentType !in setOf("CASH", "KREDIT")) throw IllegalArgumentException(tr("Jenis pembayaran PBF tidak dikenal: ${args.paymentType}", "Unknown PBF payment type: ${args.paymentType}"))
        // Validasi format yyyy-MM-dd untuk tanggal beli dan jatuh tempo Kredit (jika terisi).
        if (!tanggalValid(args.date)) throw IllegalArgumentException(tr("Tanggal beli tidak valid (format yyyy-MM-dd)", "Purchase date is invalid (yyyy-MM-dd format)"))
        if (args.paymentType == "KREDIT" && args.dueDate.isNotBlank() && !tanggalValid(args.dueDate)) throw IllegalArgumentException(tr("Tanggal jatuh tempo tidak valid (format yyyy-MM-dd)", "Due date is invalid (yyyy-MM-dd format)"))
        val bulanBeli = bulanKeyDariIso(args.date)
        if (bulanBeli != null && bulanTerkunci(bulanBeli))
            throw IllegalArgumentException(tr("Bulan $bulanBeli sudah ditutup, faktur PBF tidak bisa ditambah", "Month $bulanBeli is closed, PBF invoices cannot be added"))
        val db = DatabaseProvider.db
        val dao = db.purchaseDao()
        var newId = 0
        db.withTransaction {
            val total = args.items.sumOf { it.qty.toLong() * it.buyPrice } + args.ppn
            if (total > Int.MAX_VALUE) throw IllegalArgumentException(tr("Total pembelian terlalu besar", "The purchase total is too large"))
            newId = dao.insert(
                PurchaseEntity(
                    pbfName = args.pbfName.trim(),
                    invoiceNo = args.invoiceNo.trim(),
                    date = args.date,
                    total = total.toInt(),
                    ppn = args.ppn,
                    paymentType = args.paymentType,
                    // Jatuh tempo hanya berlaku untuk Kredit; selain itu
                    // selalu disimpan kosong supaya tidak ada sisa tanggal.
                    dueDate = if (args.paymentType == "KREDIT") args.dueDate.trim() else "",
                    createdAt = nowIso(),
                    remoteId = genRemoteId("pbf"), updatedAt = nowMillis()
                )
            ).toInt()
            dao.insertItems(args.items.map {
                PurchaseItemEntity(
                    purchaseId = newId,
                    medicineName = it.medicineName.trim(),
                    qty = it.qty,
                    unit = it.unit.ifBlank { "Strip" },
                    buyPrice = it.buyPrice,
                    subtotal = (it.qty.toLong() * it.buyPrice).toInt(),
                    remoteId = genRemoteId("pbfitem"), updatedAt = nowMillis()
                )
            })
        }
        IdResponse(newId)
    }

    suspend fun updatePurchase(id: Int, args: CreatePurchaseArgs): ApiResult<OkResponse> = call {
        if (args.pbfName.isBlank()) throw IllegalArgumentException(tr("Faktur PBF tidak boleh kosong", "The PBF name must not be empty"))
        if (args.items.isEmpty()) throw IllegalArgumentException(tr("Isi minimal satu obat yang dibeli", "Add at least one purchased medicine"))
        args.items.forEach {
            if (it.medicineName.isBlank()) throw IllegalArgumentException(tr("Nama obat tidak boleh kosong", "Medicine name must not be empty"))
            if (it.qty <= 0) throw IllegalArgumentException(tr("Jumlah obat harus lebih dari 0", "Quantity must be more than 0"))
            if (it.buyPrice <= 0) throw IllegalArgumentException(tr("Harga beli harus lebih dari 0", "Buy price must be more than 0"))
        }
        if (args.ppn < 0) throw IllegalArgumentException(tr("PPN tidak boleh negatif", "PPN/VAT must not be negative"))
        if (args.paymentType !in setOf("CASH", "KREDIT")) throw IllegalArgumentException(tr("Jenis pembayaran PBF tidak dikenal: ${args.paymentType}", "Unknown PBF payment type: ${args.paymentType}"))
        if (!tanggalValid(args.date)) throw IllegalArgumentException(tr("Tanggal beli tidak valid (format yyyy-MM-dd)", "Purchase date is invalid (yyyy-MM-dd format)"))
        if (args.paymentType == "KREDIT" && args.dueDate.isNotBlank() && !tanggalValid(args.dueDate)) throw IllegalArgumentException(tr("Tanggal jatuh tempo tidak valid (format yyyy-MM-dd)", "Due date is invalid (yyyy-MM-dd format)"))

        val db = DatabaseProvider.db
        val dao = db.purchaseDao()
        val ada = dao.getByIdAny(id)?.takeIf { it.terhapus == 0 }
            ?: throw IllegalStateException(tr("Catatan pembelian tidak ditemukan", "Purchase record not found"))
        val bulanLama = bulanKeyDariIso(ada.date)
        if (bulanLama != null && bulanTerkunci(bulanLama))
            throw IllegalStateException(tr("Bulan $bulanLama sudah ditutup, faktur PBF tidak bisa diubah", "Month $bulanLama is closed, PBF invoices cannot be edited"))
        val bulanBaru = bulanKeyDariIso(args.date)
        if (bulanBaru != null && bulanTerkunci(bulanBaru))
            throw IllegalArgumentException(tr("Bulan $bulanBaru sudah ditutup, tanggal faktur tidak bisa dipindahkan ke bulan tersebut", "Month $bulanBaru is closed, invoice date cannot be moved into it"))

        val total = args.items.sumOf { it.qty.toLong() * it.buyPrice } + args.ppn
        if (total > Int.MAX_VALUE) throw IllegalArgumentException(tr("Total pembelian terlalu besar", "The purchase total is too large"))

        db.withTransaction {
            val cap = maxOf(nowMillis(), ada.updatedAt + 1L)
            dao.update(
                ada.copy(
                    pbfName = args.pbfName.trim(),
                    invoiceNo = args.invoiceNo.trim(),
                    date = args.date,
                    total = total.toInt(),
                    ppn = args.ppn,
                    paymentType = args.paymentType,
                    dueDate = if (args.paymentType == "KREDIT") args.dueDate.trim() else "",
                    updatedAt = cap,
                    kotor = 1
                )
            )
            // Soft-delete item lama agar sinkronisasi lintas perangkat men-tombstone
            // item lama, lalu sisipkan item baru yang sudah diedit.
            dao.deleteItemsForPurchase(id, cap)
            dao.insertItems(args.items.map {
                PurchaseItemEntity(
                    purchaseId = id,
                    medicineName = it.medicineName.trim(),
                    qty = it.qty,
                    unit = it.unit.ifBlank { "Strip" },
                    buyPrice = it.buyPrice,
                    subtotal = (it.qty.toLong() * it.buyPrice).toInt(),
                    remoteId = genRemoteId("pbfitem"),
                    updatedAt = cap,
                    kotor = 1
                )
            })
        }
        OkResponse(true)
    }

    suspend fun deletePurchase(id: Int): ApiResult<OkResponse> = call {
        val db = DatabaseProvider.db
        val dao = db.purchaseDao()
        val ada = dao.getByIdAny(id) ?: throw IllegalStateException("Catatan pembelian tidak ditemukan")
        val bulanHapus = bulanKeyDariIso(ada.date)
        if (bulanHapus != null && bulanTerkunci(bulanHapus)) throw IllegalStateException(tr("Bulan $bulanHapus sudah ditutup, faktur PBF tidak bisa dihapus", "Month $bulanHapus is closed, PBF invoices cannot be deleted"))
        db.withTransaction {
            val cap = nowMillis()
            val deleted = dao.deleteById(id, cap)
            if (deleted == 0) throw IllegalStateException("Catatan pembelian tidak ditemukan")
            dao.deleteItemsForPurchase(id, cap)
        }
        OkResponse(true)
    }

    /** Tandai pembelian Kredit sebagai lunas: paymentType diubah ke CASH,
     *  sehingga nominalnya masuk ringkasan belanja (sesuai tanggal belinya). */
    suspend fun markPurchasePaid(id: Int): ApiResult<OkResponse> = call {
        val ada = DatabaseProvider.db.purchaseDao().getByIdAny(id) ?: throw IllegalStateException("Catatan pembelian tidak ditemukan")
        val bulanLunas = bulanKeyDariIso(ada.date)
        if (bulanLunas != null && bulanTerkunci(bulanLunas)) throw IllegalStateException(tr("Bulan $bulanLunas sudah ditutup, status faktur tidak bisa diubah", "Month $bulanLunas is closed, invoice status cannot be changed"))
        val changed = DatabaseProvider.db.purchaseDao().updatePaymentType(id, "CASH", nowMillis())
        if (changed == 0) throw IllegalStateException("Catatan pembelian tidak ditemukan")
        OkResponse(true)
    }

    /** Ubah atau hapus ("") dueDate pada pembelian Kredit tercatat. */
    suspend fun setPurchaseDueDate(id: Int, dueDate: String): ApiResult<OkResponse> = call {
        if (dueDate.isNotBlank() && !tanggalValid(dueDate)) throw IllegalArgumentException(tr("Tanggal jatuh tempo tidak valid (format yyyy-MM-dd)", "Due date is invalid (yyyy-MM-dd format)"))
        val ada = DatabaseProvider.db.purchaseDao().getByIdAny(id) ?: throw IllegalStateException("Catatan pembelian tidak ditemukan")
        val bulanTempo = bulanKeyDariIso(ada.date)
        if (bulanTempo != null && bulanTerkunci(bulanTempo)) throw IllegalStateException(tr("Bulan $bulanTempo sudah ditutup, jatuh tempo tidak bisa diubah", "Month $bulanTempo is closed, due date cannot be changed"))
        val changed = DatabaseProvider.db.purchaseDao().updateDueDate(id, dueDate.trim(), nowMillis())
        if (changed == 0) throw IllegalStateException("Catatan pembelian tidak ditemukan")
        OkResponse(true)
    }

    // Direktori pemasok PBF dengan pengecekan keunikan nama case-insensitive.

    suspend fun listSuppliers(): ApiResult<ListSuppliersResponse> = call {
        val suppliers = DatabaseProvider.db.supplierDao().getAll()
            .map { Supplier(it.id, it.name, it.contact) }
        ListSuppliersResponse(suppliers)
    }

    suspend fun createSupplier(args: SupplierArgs): ApiResult<IdResponse> = call {
        val nama = args.name.trim()
        if (nama.isBlank()) throw IllegalArgumentException(tr("Nama pemasok tidak boleh kosong", "Supplier name must not be empty"))
        val dao = DatabaseProvider.db.supplierDao()
        if (dao.getAll().any { it.name.equals(nama, ignoreCase = true) }) {
            throw IllegalArgumentException(tr("Pemasok \"$nama\" sudah ada di daftar", "Supplier \"$nama\" is already in the list"))
        }
        val id = dao.insert(
            SupplierEntity(
                name = nama,
                contact = args.contact.trim(),
                createdAt = nowIso(),
                remoteId = genRemoteId("pemasok"), updatedAt = nowMillis()
            )
        ).toInt()
        IdResponse(id)
    }

    suspend fun updateSupplier(args: UpdateSupplierArgs): ApiResult<OkResponse> = call {
        val nama = args.name.trim()
        if (nama.isBlank()) throw IllegalArgumentException(tr("Nama pemasok tidak boleh kosong", "Supplier name must not be empty"))
        val dao = DatabaseProvider.db.supplierDao()
        val lama = dao.getById(args.id)
            ?: throw IllegalStateException("Pemasok tidak ditemukan")
        if (dao.getAll().any { it.id != args.id && it.name.equals(nama, ignoreCase = true) }) {
            throw IllegalArgumentException(tr("Pemasok \"$nama\" sudah ada di daftar", "Supplier \"$nama\" is already in the list"))
        }
        dao.update(lama.copy(name = nama, contact = args.contact.trim(), updatedAt = nowMillis(), kotor = 1))
        OkResponse(true)
    }

    /** Hapus lunak: baris menjadi tombstone supaya penghapusan ikut
     *  tersinkron; catatan pembelian lama tetap menyimpan namanya. */
    suspend fun deleteSupplier(id: Int): ApiResult<OkResponse> = call {
        val changed = DatabaseProvider.db.supplierDao().deleteById(id, nowMillis())
        if (changed == 0) throw IllegalStateException("Pemasok tidak ditemukan")
        OkResponse(true)
    }


    /** Seluruh isi database (obat, penjualan, item, kas) sebagai string JSON. */
    suspend fun exportBackup(): ApiResult<String> = call {
        val db = DatabaseProvider.db
        val data = BackupData(
            medicines = db.medicineDao().getAll(),
            sales = db.saleDao().getAll(),
            saleItems = db.saleDao().getAllItems(),
            cashEntries = db.cashDao().getAll(),
            purchases = db.purchaseDao().getAll(),
            purchaseItems = db.purchaseDao().getAllItems(),
            suppliers = db.supplierDao().getAll(),
            closedMonths = db.closedMonthDao().getAll().map { it.bulan }
        )
        withContext(Dispatchers.Default) { BackupHelper.buildJson(data) }
    }

    /** Baca dan validasi JSON backup untuk pratinjau tanpa mengubah database lokal. */
    suspend fun previewBackup(json: String): ApiResult<Pair<BackupData, BackupData>> = call {
        val fileData = withContext(Dispatchers.Default) { BackupHelper.parseJson(json) } // melempar kalau format bukan backup
        val db = DatabaseProvider.db
        val current = BackupData(
            medicines = db.medicineDao().getAll(),
            sales = db.saleDao().getAll(),
            saleItems = db.saleDao().getAllItems(),
            cashEntries = db.cashDao().getAll(),
            purchases = db.purchaseDao().getAll(),
            purchaseItems = db.purchaseDao().getAllItems(),
            suppliers = db.supplierDao().getAll()
        )
        fileData to current
    }

    /** Ganti seluruh data lokal dari backup JSON secara atomik (mempertahankan ID relasi). */
    suspend fun importBackup(json: String): ApiResult<String> = call {
        val data = withContext(Dispatchers.Default) { BackupHelper.parseJson(json) } // melempar kalau format bukan backup
        val db = DatabaseProvider.db
        val restoreAt = nowMillis()
        db.withTransaction {
            db.medicineDao().deleteAll()
            db.saleDao().deleteAll()
            db.saleDao().deleteAllItems()
            db.cashDao().deleteAll()
            db.purchaseDao().deleteAll()
            db.purchaseDao().deleteAllItems()
            db.supplierDao().deleteAll()
            data.medicines.map { it.copy(remoteId = it.remoteId.ifBlank { genRemoteId("obat") }, updatedAt = maxOf(it.updatedAt, restoreAt), kotor = 1) }
                .forEach { db.medicineDao().insert(it) }
            data.sales.map { it.copy(remoteId = it.remoteId.ifBlank { genRemoteId("jual") }, updatedAt = maxOf(it.updatedAt, restoreAt), kotor = 1) }
                .forEach { db.saleDao().insert(it) }
            if (data.saleItems.isNotEmpty()) db.saleDao().insertItems(
                data.saleItems.map { it.copy(remoteId = it.remoteId.ifBlank { genRemoteId("jualitem") }, updatedAt = maxOf(it.updatedAt, restoreAt), kotor = 1) }
            )
            data.cashEntries.map { it.copy(remoteId = it.remoteId.ifBlank { genRemoteId("kas") }, updatedAt = maxOf(it.updatedAt, restoreAt), kotor = 1) }
                .forEach { db.cashDao().insert(it) }
            data.purchases.map { it.copy(remoteId = it.remoteId.ifBlank { genRemoteId("pbf") }, updatedAt = maxOf(it.updatedAt, restoreAt), kotor = 1) }
                .forEach { db.purchaseDao().insert(it) }
            if (data.purchaseItems.isNotEmpty()) db.purchaseDao().insertItems(
                data.purchaseItems.map { it.copy(remoteId = it.remoteId.ifBlank { genRemoteId("pbfitem") }, updatedAt = maxOf(it.updatedAt, restoreAt), kotor = 1) }
            )
            data.suppliers.map { it.copy(remoteId = it.remoteId.ifBlank { genRemoteId("pemasok") }, updatedAt = maxOf(it.updatedAt, restoreAt), kotor = 1) }
                .forEach { db.supplierDao().insert(it) }
            // Gabungkan kunci tutup buku agar bulan yang sudah ditutup lokal tetap terkunci.
            data.closedMonths.filter { bulanValid(it) }.forEach { bulan ->
                if (db.closedMonthDao().getByBulan(bulan) == null) {
                    db.closedMonthDao().insert(ClosedMonthEntity(bulan = bulan, ditutupPada = nowMillis()))
                }
            }
        }
        DatabaseProvider.prefs()?.edit()?.putLong("pending_restore_replace_at", restoreAt)?.apply()
        tr("Dipulihkan: ${data.medicines.size} obat, ${data.sales.size} penjualan, ${data.saleItems.size} item, ${data.cashEntries.size} kas, ${data.purchases.size} pembelian PBF.", "Restored: ${data.medicines.size} medicines, ${data.sales.size} sales, ${data.saleItems.size} items, ${data.cashEntries.size} cash entries, ${data.purchases.size} PBF purchases.")
    }


    suspend fun obatKotor(): List<MedicineEntity> = DatabaseProvider.db.medicineDao().getKotor()
    suspend fun penjualanKotor(): List<SaleEntity> = DatabaseProvider.db.saleDao().getKotor()
    suspend fun itemJualKotor(): List<SaleItemEntity> = DatabaseProvider.db.saleDao().getKotorItems()
    suspend fun kasKotor(): List<CashEntryEntity> = DatabaseProvider.db.cashDao().getKotor()
    suspend fun pbfKotor(): List<PurchaseEntity> = DatabaseProvider.db.purchaseDao().getKotor()
    suspend fun itemPbfKotor(): List<PurchaseItemEntity> = DatabaseProvider.db.purchaseDao().getKotorItems()
    suspend fun pemasokKotor(): List<SupplierEntity> = DatabaseProvider.db.supplierDao().getKotor()

    /** Kosongkan semua tabel lokal (Reset Semua Data). */
    suspend fun hapusSemuaDataLokal() {
        withContext(Dispatchers.IO) { DatabaseProvider.db.clearAllTables() }
    }

    data class RemoteIdSnapshot(
        val obat: Set<String>,
        val penjualan: Set<String>,
        val penjualanItem: Set<String>,
        val kas: Set<String>,
        val pbf: Set<String>,
        val pbfItem: Set<String>,
        val pemasok: Set<String>
    )

    suspend fun remoteIdsAktif(): RemoteIdSnapshot {
        val db = DatabaseProvider.db
        return RemoteIdSnapshot(
            obat = db.medicineDao().getAll().mapNotNull { it.remoteId.takeIf(String::isNotBlank) }.toSet(),
            penjualan = db.saleDao().getAll().mapNotNull { it.remoteId.takeIf(String::isNotBlank) }.toSet(),
            penjualanItem = db.saleDao().getAllItems().mapNotNull { it.remoteId.takeIf(String::isNotBlank) }.toSet(),
            kas = db.cashDao().getAll().mapNotNull { it.remoteId.takeIf(String::isNotBlank) }.toSet(),
            pbf = db.purchaseDao().getAll().mapNotNull { it.remoteId.takeIf(String::isNotBlank) }.toSet(),
            pbfItem = db.purchaseDao().getAllItems().mapNotNull { it.remoteId.takeIf(String::isNotBlank) }.toSet(),
            pemasok = db.supplierDao().getAll().mapNotNull { it.remoteId.takeIf(String::isNotBlank) }.toSet()
        )
    }

    suspend fun bersihkanDataSebelumReset(resetAt: Long) {
        val db = DatabaseProvider.db
        db.withTransaction {
            db.medicineDao().deleteBeforeReset(resetAt)
            db.saleDao().deleteBeforeReset(resetAt)
            db.saleDao().deleteItemsBeforeReset(resetAt)
            db.cashDao().deleteBeforeReset(resetAt)
            db.purchaseDao().deleteBeforeReset(resetAt)
            db.purchaseDao().deleteItemsBeforeReset(resetAt)
            db.supplierDao().deleteBeforeReset(resetAt)
            if (db.saleDao().getAll().isEmpty() && db.purchaseDao().getAll().isEmpty() && db.cashDao().getAll().isEmpty()) {
                db.closedMonthDao().deleteAll()
            }
        }
    }

    suspend fun adaDataLokal(): Boolean {
        val db = DatabaseProvider.db
        return db.medicineDao().getAll().isNotEmpty() ||
            db.saleDao().getAll().isNotEmpty() ||
            db.cashDao().getAll().isNotEmpty() ||
            db.purchaseDao().getAll().isNotEmpty() ||
            db.supplierDao().getAll().isNotEmpty()
    }

    suspend fun adaDataKotor(): Boolean =
        obatKotor().isNotEmpty() || penjualanKotor().isNotEmpty() || itemJualKotor().isNotEmpty() ||
            kasKotor().isNotEmpty() || pbfKotor().isNotEmpty() || itemPbfKotor().isNotEmpty() ||
            pemasokKotor().isNotEmpty()

    /** Tandai semua baris kotor saat pindah akun; pertahankan updatedAt agar LWW tetap akurat. */
    suspend fun tandaiSemuaKotor() {
        DatabaseProvider.db.medicineDao().tandaiSemuaKotor()
        DatabaseProvider.db.saleDao().tandaiSemuaKotor()
        DatabaseProvider.db.saleDao().tandaiSemuaKotorItem()
        DatabaseProvider.db.cashDao().tandaiSemuaKotor()
        DatabaseProvider.db.purchaseDao().tandaiSemuaKotor()
        DatabaseProvider.db.purchaseDao().tandaiSemuaKotorItem()
        DatabaseProvider.db.supplierDao().tandaiSemuaKotor()
    }

    suspend fun obatByRemoteId(remoteId: String): MedicineEntity? =
        DatabaseProvider.db.medicineDao().getByRemoteId(remoteId)

    /** Cari obat aktif berdasar identitas untuk fallback relasi item saat pull. */
    suspend fun obatByNama(nama: String, kategori: String, satuan: String): MedicineEntity? =
        DatabaseProvider.db.medicineDao().cariDuplikat(nama, kategori, satuan)

    suspend fun penjualanByRemoteId(remoteId: String): SaleEntity? =
        DatabaseProvider.db.saleDao().getByRemoteId(remoteId)

    suspend fun pembelianByRemoteId(remoteId: String): PurchaseEntity? =
        DatabaseProvider.db.purchaseDao().getByRemoteId(remoteId)

    suspend fun obatByIdSync(id: Int): MedicineEntity? =
        DatabaseProvider.db.medicineDao().getByIdAny(id)

    suspend fun penjualanByIdSync(id: Int): SaleEntity? =
        DatabaseProvider.db.saleDao().getByIdAny(id)

    suspend fun pembelianByIdSync(id: Int): PurchaseEntity? =
        DatabaseProvider.db.purchaseDao().getByIdAny(id)

    /** Jalankan sekumpulan operasi Room secara atomik dalam satu transaksi WAL. */
    suspend fun <T> dalamTransaksi(block: suspend () -> T): T =
        DatabaseProvider.db.withTransaction { block() }

    /** Terapkan baris obat LWW dari awan dan gabungkan duplikat beridentitas sama; kembalikan remoteId duplikat bila ada. */
    suspend fun terapkanRemoteObat(e: MedicineEntity): String? {
        val dao = DatabaseProvider.db.medicineDao()
        val ada = dao.getByRemoteId(e.remoteId)
        if (ada != null) {
            if (SyncLogic.remoteMenang(e.updatedAt, e.terhapus == 1, ada.updatedAt, ada.terhapus == 1)) {
                dao.update(e.copy(id = ada.id, kotor = 0))
            } else if (e.updatedAt < ada.updatedAt && ada.kotor == 0) {
                // Versi lokal lebih baru dari awan; tandai kotor agar terunggah kembali.
                dao.update(ada.copy(kotor = 1))
            }
            return null
        }
        // Jangan sisipkan tombstone baru dari awan bila tidak ada baris lokalnya.
        if (e.terhapus == 1) return null
        // Dedup sinkron mensyaratkan nama, kategori, satuan, dan barcode cocok.
        val calonKembar = dao.cariDuplikat(e.name, e.category, e.unit)
        val kembar = if (calonKembar != null && barcodeCocok(e.barcode, calonKembar.barcode)) calonKembar else null
        if (kembar == null) {
            val bc = e.barcode
            val tabrak = if (bc != null) dao.findByBarcodeAny(bc) else null
            if (tabrak != null && tabrak.remoteId != e.remoteId) {
                // Kosongkan barcode saat terjadi konflik indeks unik dengan baris lokal lain.
                Log.w("Repository", "terapkanRemoteObat: barcode ${e.barcode} sudah dipakai ${tabrak.name} (remoteId ${e.remoteId}), disisipkan tanpa barcode")
                dao.insert(e.copy(id = 0, barcode = null, kotor = 0))
            } else {
                dao.insert(e.copy(id = 0, kotor = 0))
            }
            return null
        }
        // Gabungkan ke kembaran lokal dengan mempertahankan remoteId lokal.
        if (SyncLogic.remoteMenang(e.updatedAt, e.terhapus == 1, kembar.updatedAt, kembar.terhapus == 1)) {
            var barcodeBaru = e.barcode
            if (barcodeBaru != null) {
                val pemilik = dao.findByBarcodeAny(barcodeBaru)
                if (pemilik != null && pemilik.remoteId != kembar.remoteId) {
                    Log.w("Repository", "terapkanRemoteObat: barcode $barcodeBaru sudah dipakai ${pemilik.name}, dibuang saat gabung ke ${kembar.name}")
                    barcodeBaru = null
                }
            }
            // Kurangi stok awan dengan penjualan lokal yang terjadi setelah timestamp versi awan.
            val terjualLokal = DatabaseProvider.db.saleDao().totalQtyTerjualSetelah(kembar.id, e.updatedAt)
            val stokGabungan = (e.stock - terjualLokal).coerceAtLeast(0)
            dao.update(e.copy(id = kembar.id, remoteId = kembar.remoteId, barcode = barcodeBaru, stock = stokGabungan, kotor = 1))
        }
        return e.remoteId
    }

    /** Gabungkan obat duplikat lokal dan alihkan itemnya; kembalikan daftar remoteId terhapus untuk dibersihkan di awan. */
    suspend fun gabungkanObatDuplikat(): List<String> {
        val db = DatabaseProvider.db
        fun keyOf(m: MedicineEntity) = Pair(
            Triple(m.name.trim().lowercase(), m.category.trim().lowercase(), m.unit.trim().lowercase()),
            m.barcode?.trim()?.lowercase()?.ifBlank { null }
        )
        // Skip membuka transaksi tulis saat tidak ada kandidat duplikat.
        if (db.medicineDao().getAll().groupBy(::keyOf).values.none { it.size >= 2 }) return emptyList()
        val dihapus = mutableListOf<String>()
        val sekarang = nowMillis()
        db.withTransaction {
            val grup = db.medicineDao().getAll().groupBy(::keyOf)
            for ((_, baris) in grup) {
                if (baris.size < 2) continue
                val dipertahankan = baris.sortedWith(compareByDescending<MedicineEntity> { it.updatedAt }.thenBy { it.id }).first()
                var stokBerjalan = dipertahankan.stock
                var stokBerubah = false
                for (lain in baris) {
                    if (lain.id == dipertahankan.id) continue
                    // Lewati penggabungan jika obat kalah dipakai oleh item di bulan tertutup.
                    val saleDates = db.saleDao().saleDatesForMedicine(lain.id)
                    val adaTertutup = saleDates.any { iso ->
                        val bulan = bulanKeyDariIso(iso)
                        bulan != null && bulanTerkunci(bulan)
                    }
                    if (adaTertutup) continue
                    val terjualKalah = db.saleDao().totalQtyTerjualSetelah(lain.id, dipertahankan.updatedAt)
                    val stokBaru = (stokBerjalan - terjualKalah).coerceAtLeast(0)
                    if (stokBaru != stokBerjalan) {
                        stokBerjalan = stokBaru
                        stokBerubah = true
                    }
                    db.saleDao().alihkanObatItem(lain.id, dipertahankan.id, sekarang)
                    db.medicineDao().hapusFisik(lain.id)
                    if (lain.remoteId.isNotBlank()) dihapus.add(lain.remoteId)
                }
                if (stokBerubah) {
                    db.medicineDao().update(dipertahankan.copy(stock = stokBerjalan, updatedAt = sekarang, kotor = 1))
                }
            }
        }
        return dihapus
    }

    suspend fun terapkanRemotePenjualan(e: SaleEntity) {
        // Tolak pembaruan awan jika masuk atau memindahkan keluar dari bulan tertutup.
        val bulanJual = bulanKeyDariIso(e.createdAt)
        if (bulanJual != null && bulanTerkunci(bulanJual)) {
            Log.w("TutupBuku", "Lewati penjualan awan di bulan tertutup $bulanJual")
            return
        }
        val dao = DatabaseProvider.db.saleDao()
        val ada = dao.getByRemoteId(e.remoteId)
        if (ada != null) {
            val bulanLokal = bulanKeyDariIso(ada.createdAt)
            if (bulanLokal != null && bulanTerkunci(bulanLokal)) {
                Log.w("TutupBuku", "Lewati penjualan awan: baris lokal di bulan tertutup $bulanLokal")
                return
            }
        }
        if (ada == null) {
            if (e.terhapus == 1) return
            dao.insert(e.copy(id = 0, kotor = 0))
        }
        else if (SyncLogic.remoteMenang(e.updatedAt, e.terhapus == 1, ada.updatedAt, ada.terhapus == 1)) {
            dao.update(e.copy(id = ada.id, kotor = 0))
            // Tombstone induk ikut menandai itemnya terhapus dan kotor agar tidak tersisa yatim di awan.
            if (e.terhapus == 1) dao.deleteItemsForSale(ada.id, e.updatedAt)
        } else if (e.updatedAt < ada.updatedAt && ada.kotor == 0) {
            // Versi lokal lebih baru dari awan; tandai kotor agar terunggah kembali.
            dao.update(ada.copy(kotor = 1))
        }
    }

    suspend fun terapkanRemoteItemJual(e: SaleItemEntity) {
        // Lewati item jika induknya belum ada secara lokal atau berada di bulan tertutup.
        val dao = DatabaseProvider.db.saleDao()
        val induk = dao.getByIdAny(e.saleId)
        if (induk == null) {
            Log.w("TutupBuku", "Lewati item jual awan tanpa induk (saleId ${e.saleId})")
            return
        }
        val bulanInduk = bulanKeyDariIso(induk.createdAt)
        if (bulanInduk != null && bulanTerkunci(bulanInduk)) {
            Log.w("TutupBuku", "Lewati item jual awan di bulan tertutup $bulanInduk")
            return
        }
        val ada = dao.getItemByRemoteId(e.remoteId)
        if (ada == null) {
            if (e.terhapus == 1) return
            dao.insertItems(listOf(e.copy(id = 0, kotor = 0)))
        }
        else if (SyncLogic.remoteMenang(e.updatedAt, e.terhapus == 1, ada.updatedAt, ada.terhapus == 1)) {
            dao.updateItem(e.copy(id = ada.id, kotor = 0))
        } else if (e.updatedAt < ada.updatedAt && ada.kotor == 0) {
            // Versi lokal lebih baru dari awan; tandai kotor agar terunggah kembali.
            dao.updateItem(ada.copy(kotor = 1))
        }
    }

    suspend fun terapkanRemoteKas(e: CashEntryEntity) {
        val bulanKasAwan = bulanKeyDariIso(e.createdAt)
        if (bulanKasAwan != null && bulanTerkunci(bulanKasAwan)) {
            Log.w("TutupBuku", "Lewati kas awan di bulan tertutup $bulanKasAwan")
            return
        }
        val dao = DatabaseProvider.db.cashDao()
        val ada = dao.getByRemoteId(e.remoteId)
        if (ada != null) {
            val bulanLokal = bulanKeyDariIso(ada.createdAt)
            if (bulanLokal != null && bulanTerkunci(bulanLokal)) {
                Log.w("TutupBuku", "Lewati kas awan: baris lokal di bulan tertutup $bulanLokal")
                return
            }
        }
        if (ada == null) {
            if (e.terhapus == 1) return
            dao.insert(e.copy(id = 0, kotor = 0))
        }
        else if (SyncLogic.remoteMenang(e.updatedAt, e.terhapus == 1, ada.updatedAt, ada.terhapus == 1)) {
            dao.update(e.copy(id = ada.id, kotor = 0))
        } else if (e.updatedAt < ada.updatedAt && ada.kotor == 0) {
            // Versi lokal lebih baru dari awan; tandai kotor agar terunggah kembali.
            dao.update(ada.copy(kotor = 1))
        }
    }

    suspend fun terapkanRemotePbf(e: PurchaseEntity) {
        val bulanPbf = bulanKeyDariIso(e.date)
        if (bulanPbf != null && bulanTerkunci(bulanPbf)) {
            Log.w("TutupBuku", "Lewati PBF awan di bulan tertutup $bulanPbf")
            return
        }
        val dao = DatabaseProvider.db.purchaseDao()
        val ada = dao.getByRemoteId(e.remoteId)
        if (ada != null) {
            val bulanLokal = bulanKeyDariIso(ada.date)
            if (bulanLokal != null && bulanTerkunci(bulanLokal)) {
                Log.w("TutupBuku", "Lewati PBF awan: baris lokal di bulan tertutup $bulanLokal")
                return
            }
        }
        if (ada == null) {
            if (e.terhapus == 1) return
            dao.insert(e.copy(id = 0, kotor = 0))
        }
        else if (SyncLogic.remoteMenang(e.updatedAt, e.terhapus == 1, ada.updatedAt, ada.terhapus == 1)) {
            dao.update(e.copy(id = ada.id, kotor = 0))
            if (e.terhapus == 1) dao.deleteItemsForPurchase(ada.id, e.updatedAt)
        } else if (e.updatedAt < ada.updatedAt && ada.kotor == 0) {
            // Versi lokal lebih baru dari awan; tandai kotor agar terunggah kembali.
            dao.update(ada.copy(kotor = 1))
        }
    }

    suspend fun terapkanRemoteItemPbf(e: PurchaseItemEntity) {
        val dao = DatabaseProvider.db.purchaseDao()
        val induk = dao.getByIdAny(e.purchaseId)
        if (induk == null) {
            Log.w("TutupBuku", "Lewati item PBF awan tanpa induk (purchaseId ${e.purchaseId})")
            return
        }
        val bulanInduk = bulanKeyDariIso(induk.date)
        if (bulanInduk != null && bulanTerkunci(bulanInduk)) {
            Log.w("TutupBuku", "Lewati item PBF awan di bulan tertutup $bulanInduk")
            return
        }
        val ada = dao.getItemByRemoteId(e.remoteId)
        if (ada == null) {
            if (e.terhapus == 1) return
            dao.insertItems(listOf(e.copy(id = 0, kotor = 0)))
        }
        else if (SyncLogic.remoteMenang(e.updatedAt, e.terhapus == 1, ada.updatedAt, ada.terhapus == 1)) {
            dao.updateItem(e.copy(id = ada.id, kotor = 0))
        } else if (e.updatedAt < ada.updatedAt && ada.kotor == 0) {
            // Versi lokal lebih baru dari awan; tandai kotor agar terunggah kembali.
            dao.updateItem(ada.copy(kotor = 1))
        }
    }

    suspend fun terapkanRemotePemasok(e: SupplierEntity) {
        val dao = DatabaseProvider.db.supplierDao()
        val ada = dao.getByRemoteId(e.remoteId)
        if (ada == null) {
            if (e.terhapus == 1) return
            dao.insert(e.copy(id = 0, kotor = 0))
        }
        else if (SyncLogic.remoteMenang(e.updatedAt, e.terhapus == 1, ada.updatedAt, ada.terhapus == 1)) {
            dao.update(e.copy(id = ada.id, kotor = 0))
        } else if (e.updatedAt < ada.updatedAt && ada.kotor == 0) {
            // Versi lokal lebih baru dari awan; tandai kotor agar terunggah kembali.
            dao.update(ada.copy(kotor = 1))
        }
    }

    suspend fun tandaiBersihObat(remoteId: String, updatedAt: Long) {
        DatabaseProvider.db.medicineDao().tandaiBersih(remoteId, updatedAt)
    }

    suspend fun tandaiBersihPenjualan(remoteId: String, updatedAt: Long) {
        DatabaseProvider.db.saleDao().tandaiBersih(remoteId, updatedAt)
    }

    suspend fun tandaiBersihItemJual(remoteId: String, updatedAt: Long) {
        DatabaseProvider.db.saleDao().tandaiBersihItem(remoteId, updatedAt)
    }

    suspend fun tandaiBersihKas(remoteId: String, updatedAt: Long) {
        DatabaseProvider.db.cashDao().tandaiBersih(remoteId, updatedAt)
    }

    suspend fun tandaiBersihPbf(remoteId: String, updatedAt: Long) {
        DatabaseProvider.db.purchaseDao().tandaiBersih(remoteId, updatedAt)
    }

    suspend fun tandaiBersihItemPbf(remoteId: String, updatedAt: Long) {
        DatabaseProvider.db.purchaseDao().tandaiBersihItem(remoteId, updatedAt)
    }

    suspend fun tandaiBersihPemasok(remoteId: String, updatedAt: Long) {
        DatabaseProvider.db.supplierDao().tandaiBersih(remoteId, updatedAt)
    }

    /** Catat di log jika total penjualan awan tidak sama dengan subtotal item tanpa menghapus datanya. */
    suspend fun rekonsiliasiPenjualanDitarik(): Int {
        val dao = DatabaseProvider.db.saleDao()
        val itemsBySale = dao.getAllItems().groupBy { it.saleId }
        var tidakCocok = 0
        for (sale in dao.getAll()) {
            val jumlahItem = itemsBySale[sale.id].orEmpty().sumOf { it.subtotal.toLong() }
            if (sale.total.toLong() != jumlahItem) {
                tidakCocok++
                Log.w("Repository", "rekonsiliasi: penjualan ${sale.invoiceNo} (id ${sale.id}) total ${sale.total} != jumlah subtotal item $jumlahItem — dibiarkan, periksa data awan")
            }
        }
        return tidakCocok
    }

    suspend fun purgeTombstones() {
        val db = DatabaseProvider.db
        db.withTransaction {
            db.medicineDao().purge()
            db.saleDao().purge()
            db.saleDao().purgeItems()
            db.cashDao().purge()
            db.purchaseDao().purge()
            db.purchaseDao().purgeItems()
            db.supplierDao().purge()
        }
    }
}


/** Margin persen (satu desimal); 0 bila tidak ada penjualan. */
private fun marginPctOf(revenue: Int, profit: Int): Double =
    if (revenue > 0) Math.round(profit.toDouble() / revenue * 1000) / 10.0 else 0.0

/** Hasil hitung laba dari angka periode — murni, bisa diuji unit tanpa database. */
data class HasilLaba(
    val hpp: Int,
    val grossProfit: Int,
    val netProfit: Int,
    val grossMarginPct: Double,
    val marginPct: Double
)

/** Laba Kotor = Penjualan - HPP; Laba Bersih = Laba Kotor - Biaya Operasional. */
fun hitungLaba(revenue: Int, hpp: Int, operationalExpense: Int): HasilLaba {
    // Kurangi sebagai Long lalu jepit ke rentang Int agar laba negatif besar tidak overflow.
    val grossProfit = (revenue.toLong() - hpp).toIntClamped()
    val netProfit = (grossProfit.toLong() - operationalExpense).toIntClamped()
    return HasilLaba(
        hpp = hpp,
        grossProfit = grossProfit,
        netProfit = netProfit,
        grossMarginPct = marginPctOf(revenue, grossProfit),
        marginPct = marginPctOf(revenue, netProfit)
    )
}

/** Long -> Int dengan jepit (bukan bungkus) bila di luar rentang Int. */
private fun Long.toIntClamped(): Int =
    coerceIn(Int.MIN_VALUE.toLong(), Int.MAX_VALUE.toLong()).toInt()


/** Validasi tanggal kadaluarsa wajib diisi atau ditandai tidak punya kadaluarsa. */
fun isExpiryValid(expiry: String, noExpiry: Boolean): Boolean = noExpiry || expiry.isNotBlank()

/** Hasil agregasi total penjualan per cara bayar beserta daftar metode tak dikenal. */
data class HasilAgregatMetode(val totals: Map<String, Long>, val metodeTakDikenal: List<String>)

/** Hitung total penjualan per cara bayar dalam rentang [start, end) WIB secara murni. */
fun agregatPenjualanPerMetode(sales: List<SaleEntity>, start: Long, end: Long): HasilAgregatMetode {
    val totals = mutableMapOf("Tunai" to 0L, "QRIS" to 0L, "Transfer" to 0L)
    val takDikenal = mutableListOf<String>()
    for (sale in sales) {
        val t = parseISODate(sale.createdAt)?.time ?: continue
        if (t !in start until end) continue
        val method = sale.paymentMethod.trim()
        val key = when {
            method.equals("Tunai", ignoreCase = true) -> "Tunai"
            method.equals("QRIS", ignoreCase = true) -> "QRIS"
            method.equals("Transfer", ignoreCase = true) -> "Transfer"
            else -> null
        }
        if (key == null) {
            takDikenal.add(method)
            continue
        }
        totals[key] = (totals[key] ?: 0L) + sale.total.toLong()
    }
    return HasilAgregatMetode(totals, takDikenal)
}

/** Bangun rekap penjualan harian dan per obat dalam [start, end) WIB untuk ekspor Excel. */
fun agregatRekapPenjualan(
    sales: List<SaleEntity>,
    items: List<SaleItemEntity>,
    medById: Map<Int, MedicineEntity>,
    start: Long,
    end: Long,
    period: String
): RekapPenjualan {
    fun inPeriod(iso: String): Boolean {
        val t = parseISODate(iso)?.time ?: return false
        return t in start until end
    }
    val periodSales = sales.filter { inPeriod(it.createdAt) }
    val periodSaleIds = periodSales.map { it.id }.toSet()
    val periodItems = items.filter { it.saleId in periodSaleIds }
    val saleById = periodSales.associateBy { it.id }

    data class AggHarian(var transactions: Int = 0, var itemsSold: Int = 0, var revenue: Long = 0, var hpp: Long = 0)
    val harian = linkedMapOf<String, AggHarian>()
    for (s in periodSales) {
        val key = parseISODate(s.createdAt)?.let { dayKeyID(it) } ?: continue
        harian.getOrPut(key) { AggHarian() }.transactions += 1
    }
    for (it in periodItems) {
        val sale = saleById[it.saleId] ?: continue
        val key = parseISODate(sale.createdAt)?.let { dayKeyID(it) } ?: continue
        val a = harian.getOrPut(key) { AggHarian() }
        a.itemsSold += it.qty
        a.revenue += it.subtotal.toLong()
        a.hpp += it.qty.toLong() * it.buyPrice.toLong()
    }
    val daily = harian.entries.sortedBy { it.key }.map { (date, a) ->
        RekapHarian(date, a.transactions, a.itemsSold, a.revenue.toIntClamped(), a.hpp.toIntClamped())
    }

    data class Agg(var qty: Int = 0, var revenue: Long = 0, var hpp: Long = 0)
    // Kunci grup memakai pasangan (medicineId, nama tampil) agar item id 0 berbeda nama tidak menyatu.
    val medAgg = linkedMapOf<Pair<Int, String>, Agg>()
    val medCategory = mutableMapOf<Pair<Int, String>, String>()
    for (it in periodItems) {
        val nama = medById[it.medicineId]?.name ?: it.medicineName
        val key = it.medicineId to nama
        val cur = medAgg.getOrPut(key) { Agg() }
        cur.qty += it.qty; cur.revenue += it.subtotal.toLong(); cur.hpp += it.qty.toLong() * it.buyPrice.toLong()
        medCategory[key] =
            (medById[it.medicineId]?.category ?: it.category).ifBlank { "Lainnya" }
    }
    val byMedicine = medAgg.entries.map { (key, a) ->
        ProfitByMedicine(key.second, medCategory[key] ?: "Lainnya", a.qty, a.revenue.toIntClamped(), a.hpp.toIntClamped())
    }.sortedByDescending { it.revenue }

    return RekapPenjualan(
        period = period,
        daily = daily,
        byMedicine = byMedicine,
        totalTransactions = periodSales.size,
        totalItemsSold = periodItems.sumOf { it.qty },
        totalRevenue = periodItems.sumOf { it.subtotal.toLong() }.toIntClamped(),
        totalHpp = periodItems.sumOf { it.qty.toLong() * it.buyPrice.toLong() }.toIntClamped()
    )
}

/** Bangun rekap penjualan untuk banyak bulan sekaligus dalam satu pindai O(S + I + B). */
fun agregatRekapPenjualanPerBulan(
    bulanList: List<String>,
    sales: List<SaleEntity>,
    items: List<SaleItemEntity>,
    medById: Map<Int, MedicineEntity>
): Map<String, RekapPenjualan> {
    val kunciValid = bulanList.distinct().filter { bulanValid(it) }
    if (kunciValid.isEmpty()) return emptyMap()
    val salesByBulan = sales.groupBy { bulanKeyDariIso(it.createdAt) }
    val itemsBySaleId = items.groupBy { it.saleId }
    val hasil = LinkedHashMap<String, RekapPenjualan>(kunciValid.size)
    for (bulan in kunciValid) {
        val (start, end) = rentangBulan(bulan) ?: continue
        val salesBulan = salesByBulan[bulan].orEmpty()
        val itemsBulan = if (salesBulan.isEmpty()) emptyList() else salesBulan.flatMap { itemsBySaleId[it.id].orEmpty() }
        hasil[bulan] = agregatRekapPenjualan(salesBulan, itemsBulan, medById, start, end, bulan)
    }
    return hasil
}
