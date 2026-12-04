package id.apotek.lestari.data

import id.apotek.lestari.ui.theme.tr

import id.apotek.lestari.data.local.CashEntryEntity
import id.apotek.lestari.data.local.MedicineEntity
import id.apotek.lestari.data.local.PurchaseEntity
import id.apotek.lestari.data.local.PurchaseItemEntity
import id.apotek.lestari.data.local.SaleEntity
import id.apotek.lestari.data.local.SaleItemEntity
import id.apotek.lestari.data.local.SupplierEntity
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/**
 * Backup & Restore JSON seluruh database lokal (purchases, suppliers, dan closedMonths opsional saat parsing).
 * Restore mengganti seluruh data lokal dengan mempertahankan ID agar relasi tetap utuh.
 */
data class BackupData(
    val medicines: List<MedicineEntity> = emptyList(),
    val sales: List<SaleEntity> = emptyList(),
    val saleItems: List<SaleItemEntity> = emptyList(),
    val cashEntries: List<CashEntryEntity> = emptyList(),
    val purchases: List<PurchaseEntity> = emptyList(),
    val purchaseItems: List<PurchaseItemEntity> = emptyList(),
    val suppliers: List<SupplierEntity> = emptyList(),
    // Cap waktu pembuatan file (ms epoch); 0 = file lama tanpa cap waktu.
    val exportedAtMillis: Long = 0,
    // Daftar bulan tertutup ("yyyy-MM"); kosong pada format backup lama.
    val closedMonths: List<String> = emptyList()
)

object BackupHelper {
    const val VERSION = 1

    fun buildJson(data: BackupData): String {
        val root = JSONObject()
        root.put("version", VERSION)
        root.put("app", "apotek-lestari")
        root.put("exportedAtMillis", System.currentTimeMillis())

        val meds = JSONArray()
        for (m in data.medicines) {
            val o = JSONObject()
            o.put("id", m.id)
            o.put("name", m.name)
            o.put("category", m.category)
            o.put("medicineType", m.medicineType)
            o.put("unit", m.unit)
            o.put("sellPrice", m.sellPrice)
            o.put("wholesalePrice", m.wholesalePrice)
            o.put("buyPrice", m.buyPrice)
            o.put("stock", m.stock)
            if (m.expiryDate != null) o.put("expiryDate", m.expiryDate) else o.put("expiryDate", JSONObject.NULL)
            if (m.barcode != null) o.put("barcode", m.barcode) else o.put("barcode", JSONObject.NULL)
            o.put("createdAt", m.createdAt)
            o.put("remoteId", m.remoteId)
            o.put("updatedAt", m.updatedAt)
            meds.put(o)
        }
        root.put("medicines", meds)

        val sales = JSONArray()
        for (s in data.sales) {
            val o = JSONObject()
            o.put("id", s.id)
            o.put("invoiceNo", s.invoiceNo)
            o.put("total", s.total)
            o.put("paymentMethod", s.paymentMethod)
            o.put("amountPaid", s.amountPaid)
            o.put("changeAmount", s.changeAmount)
            o.put("createdAt", s.createdAt)
            o.put("remoteId", s.remoteId)
            o.put("updatedAt", s.updatedAt)
            sales.put(o)
        }
        root.put("sales", sales)

        val items = JSONArray()
        for (it in data.saleItems) {
            val o = JSONObject()
            o.put("id", it.id)
            o.put("saleId", it.saleId)
            o.put("medicineId", it.medicineId)
            o.put("medicineName", it.medicineName)
            o.put("category", it.category)
            o.put("unit", it.unit)
            o.put("qty", it.qty)
            o.put("price", it.price)
            o.put("priceType", it.priceType)
            o.put("buyPrice", it.buyPrice)
            o.put("subtotal", it.subtotal)
            o.put("remoteId", it.remoteId)
            o.put("updatedAt", it.updatedAt)
            items.put(o)
        }
        root.put("saleItems", items)

        val entries = JSONArray()
        for (e in data.cashEntries) {
            val o = JSONObject()
            o.put("id", e.id)
            o.put("type", e.type)
            o.put("category", e.category)
            o.put("description", e.description)
            o.put("amount", e.amount)
            o.put("source", e.source)
            o.put("createdAt", e.createdAt)
            o.put("remoteId", e.remoteId)
            o.put("updatedAt", e.updatedAt)
            entries.put(o)
        }
        root.put("cashEntries", entries)

        val purchases = JSONArray()
        for (p in data.purchases) {
            val o = JSONObject()
            o.put("id", p.id)
            o.put("pbfName", p.pbfName)
            o.put("invoiceNo", p.invoiceNo)
            o.put("ppn", p.ppn)
            o.put("paymentType", p.paymentType)
            o.put("dueDate", p.dueDate)
            o.put("date", p.date)
            o.put("total", p.total)
            o.put("createdAt", p.createdAt)
            o.put("remoteId", p.remoteId)
            o.put("updatedAt", p.updatedAt)
            purchases.put(o)
        }
        root.put("purchases", purchases)

        val purchaseItems = JSONArray()
        for (pi in data.purchaseItems) {
            val o = JSONObject()
            o.put("id", pi.id)
            o.put("purchaseId", pi.purchaseId)
            o.put("medicineName", pi.medicineName)
            o.put("qty", pi.qty)
            o.put("unit", pi.unit)
            o.put("buyPrice", pi.buyPrice)
            o.put("subtotal", pi.subtotal)
            o.put("remoteId", pi.remoteId)
            o.put("updatedAt", pi.updatedAt)
            purchaseItems.put(o)
        }
        root.put("purchaseItems", purchaseItems)

        val suppliers = JSONArray()
        for (sp in data.suppliers) {
            val o = JSONObject()
            o.put("id", sp.id)
            o.put("name", sp.name)
            o.put("contact", sp.contact)
            o.put("createdAt", sp.createdAt)
            o.put("remoteId", sp.remoteId)
            o.put("updatedAt", sp.updatedAt)
            suppliers.put(o)
        }
        root.put("suppliers", suppliers)

        val closed = JSONArray()
        for (b in data.closedMonths) closed.put(b)
        root.put("closedMonths", closed)

        return root.toString(2)
    }

    /** Membaca file backup. Melempar IllegalArgumentException kalau formatnya bukan backup yang sah. */
    fun parseJson(json: String): BackupData {
        val root = try {
            JSONObject(json)
        } catch (e: Exception) {
            throw IllegalArgumentException(tr("File bukan backup yang sah (bukan JSON)", "Not a valid backup file (not JSON)"))
        }
        val version = root.optInt("version", 0)
        if (version != VERSION) throw IllegalArgumentException(tr("Versi backup tidak dikenali (versi $version)", "Unrecognized backup version (version $version)"))
        if (root.optString("app", "") != "apotek-lestari") throw IllegalArgumentException(tr("File bukan backup Apotek Lestari", "Not an Apotek Lestari backup file"))
        val exportedAtMillis = root.optLong("exportedAtMillis", 0)

        // Tolak file bila salah satu dari empat array inti hilang.
        val medArr = requireArray(root, "medicines")
        val saleArr = requireArray(root, "sales")
        val itemArr = requireArray(root, "saleItems")
        val entryArr = requireArray(root, "cashEntries")

        val medicines = mutableListOf<MedicineEntity>()
        for (i in 0 until medArr.length()) {
            val label = tr("Baris obat ke-${i + 1}", "Medicine row ${i + 1}")
            val o = rowObject(medArr, i, label)
            try {
                medicines.add(
                    MedicineEntity(
                        id = reqInt(o, "id", label),
                        name = reqString(o, "name", label),
                        category = o.optString("category", "Umum"),
                        medicineType = o.optString("medicineType", "").trim(),
                        unit = o.optString("unit", "Strip"),
                        buyPrice = o.optInt("buyPrice", 0),
                        sellPrice = reqInt(o, "sellPrice", label),
                        wholesalePrice = o.optInt("wholesalePrice", 0),
                        stock = reqInt(o, "stock", label),
                        expiryDate = if (o.isNull("expiryDate")) null else o.optString("expiryDate"),
                        barcode = if (o.isNull("barcode")) null else o.optString("barcode"),
                        createdAt = o.optString("createdAt", ""),
                        remoteId = o.optString("remoteId", ""),
                        updatedAt = o.optLong("updatedAt", 0)
                    )
                )
            } catch (e: JSONException) {
                throw IllegalArgumentException(tr("$label rusak: ${e.message}", "$label is invalid: ${e.message}"))
            }
        }

        val sales = mutableListOf<SaleEntity>()
        for (i in 0 until saleArr.length()) {
            val label = tr("Baris penjualan ke-${i + 1}", "Sale row ${i + 1}")
            val o = rowObject(saleArr, i, label)
            try {
                sales.add(
                    SaleEntity(
                        id = reqInt(o, "id", label),
                        invoiceNo = reqString(o, "invoiceNo", label),
                        total = reqInt(o, "total", label),
                        paymentMethod = o.optString("paymentMethod", "Tunai"),
                        amountPaid = reqInt(o, "amountPaid", label),
                        changeAmount = reqInt(o, "changeAmount", label),
                        createdAt = o.optString("createdAt", ""),
                        remoteId = o.optString("remoteId", ""),
                        updatedAt = o.optLong("updatedAt", 0)
                    )
                )
            } catch (e: JSONException) {
                throw IllegalArgumentException(tr("$label rusak: ${e.message}", "$label is invalid: ${e.message}"))
            }
        }

        val items = mutableListOf<SaleItemEntity>()
        for (i in 0 until itemArr.length()) {
            val label = tr("Baris item penjualan ke-${i + 1}", "Sale item row ${i + 1}")
            val o = rowObject(itemArr, i, label)
            try {
                val qty = reqInt(o, "qty", label)
                val price = reqInt(o, "price", label)
                val subtotal = reqInt(o, "subtotal", label)
                // Validasi konsistensi subtotal = qty * price.
                if (subtotal.toLong() != qty.toLong() * price.toLong()) {
                    throw IllegalArgumentException(
                        tr("$label rusak: subtotal $subtotal tidak sama dengan qty $qty x harga $price", "$label is invalid: subtotal $subtotal does not equal qty $qty x price $price")
                    )
                }
                items.add(
                    SaleItemEntity(
                        id = reqInt(o, "id", label),
                        saleId = reqInt(o, "saleId", label),
                        medicineId = reqInt(o, "medicineId", label),
                        medicineName = o.optString("medicineName", ""),
                        category = o.optString("category", ""),
                        unit = o.optString("unit", ""),
                        qty = qty,
                        price = price,
                        priceType = o.optString("priceType", "ECER"),
                        buyPrice = o.optInt("buyPrice", 0),
                        subtotal = subtotal,
                        remoteId = o.optString("remoteId", ""),
                        updatedAt = o.optLong("updatedAt", 0)
                    )
                )
            } catch (e: JSONException) {
                throw IllegalArgumentException(tr("$label rusak: ${e.message}", "$label is invalid: ${e.message}"))
            }
        }

        val entries = mutableListOf<CashEntryEntity>()
        for (i in 0 until entryArr.length()) {
            val label = tr("Baris kas ke-${i + 1}", "Cash row ${i + 1}")
            val o = rowObject(entryArr, i, label)
            try {
                // Type wajib "in" atau "out" agar pengeluaran tidak terbaca sebagai pemasukan.
                val type = o.optString("type", "")
                if (type != "in" && type != "out") {
                    throw IllegalArgumentException(
                        tr("$label rusak: type \"$type\" tidak valid (harus \"in\" atau \"out\")", "$label is invalid: type \"$type\" is invalid (must be \"in\" or \"out\")")
                    )
                }
                entries.add(
                    CashEntryEntity(
                        id = reqInt(o, "id", label),
                        type = type,
                        category = o.optString("category", ""),
                        description = o.optString("description", ""),
                        amount = reqInt(o, "amount", label),
                        source = o.optString("source", "manual"),
                        createdAt = o.optString("createdAt", ""),
                        remoteId = o.optString("remoteId", ""),
                        updatedAt = o.optLong("updatedAt", 0)
                    )
                )
            } catch (e: JSONException) {
                throw IllegalArgumentException(tr("$label rusak: ${e.message}", "$label is invalid: ${e.message}"))
            }
        }

        // Pastikan setiap item penjualan merujuk pada penjualan induk yang ada.
        val saleIds = sales.map { it.id }.toSet()
        for ((index, item) in items.withIndex()) {
            if (item.saleId !in saleIds) {
                throw IllegalArgumentException(
                    tr("Baris item penjualan ke-${index + 1} rusak: saleId ${item.saleId} ", "Sale item row ${index + 1} is invalid: saleId ${item.saleId} ") +
                        tr("tidak ditemukan di daftar sales", "was not found in the sales list")
                )
            }
        }

        // Validasi silang total penjualan terhadap jumlah subtotal item, amountPaid, dan changeAmount.
        val itemsBySale = items.groupBy { it.saleId }
        for ((i, s) in sales.withIndex()) {
            val l = tr("Baris penjualan ke-${i + 1}", "Sale row ${i + 1}")
            val jumlahSubtotal = itemsBySale[s.id].orEmpty().sumOf { it.subtotal.toLong() }
            if (s.total.toLong() != jumlahSubtotal) {
                throw IllegalArgumentException(
                    tr("$l rusak: total ${s.total} tidak sama dengan jumlah subtotal item $jumlahSubtotal", "$l is invalid: total ${s.total} does not equal the sum of item subtotals $jumlahSubtotal")
                )
            }
            if (s.amountPaid < s.total) {
                throw IllegalArgumentException(
                    tr("$l rusak: amountPaid ${s.amountPaid} kurang dari total ${s.total}", "$l is invalid: amountPaid ${s.amountPaid} is less than total ${s.total}")
                )
            }
            if (s.changeAmount.toLong() != s.amountPaid.toLong() - s.total.toLong()) {
                throw IllegalArgumentException(
                    tr("$l rusak: changeAmount ${s.changeAmount} tidak sama dengan amountPaid ${s.amountPaid} - total ${s.total}", "$l is invalid: changeAmount ${s.changeAmount} does not equal amountPaid ${s.amountPaid} - total ${s.total}")
                )
            }
        }

        // Array pembelian PBF opsional untuk kompatibilitas backup lama.
        val purchases = mutableListOf<PurchaseEntity>()
        val purchaseArr = root.optJSONArray("purchases")
        if (purchaseArr != null) {
            for (i in 0 until purchaseArr.length()) {
                val label = tr("Baris pembelian ke-${i + 1}", "Purchase row ${i + 1}")
                val o = rowObject(purchaseArr, i, label)
                try {
                    purchases.add(
                        PurchaseEntity(
                            id = reqInt(o, "id", label),
                            pbfName = reqString(o, "pbfName", label),
                            invoiceNo = o.optString("invoiceNo", ""),
                            date = o.optString("date", ""),
                            total = reqInt(o, "total", label),
                            ppn = o.optInt("ppn", 0),
                            paymentType = o.optString("paymentType", "CASH"),
                            dueDate = o.optString("dueDate", ""),
                            createdAt = o.optString("createdAt", ""),
                            remoteId = o.optString("remoteId", ""),
                            updatedAt = o.optLong("updatedAt", 0)
                        )
                    )
                } catch (e: JSONException) {
                    throw IllegalArgumentException(tr("$label rusak: ${e.message}", "$label is invalid: ${e.message}"))
                }
            }
        }

        val purchaseItems = mutableListOf<PurchaseItemEntity>()
        val purchaseItemArr = root.optJSONArray("purchaseItems")
        if (purchaseItemArr != null) {
            for (i in 0 until purchaseItemArr.length()) {
                val label = tr("Baris item pembelian ke-${i + 1}", "Purchase item row ${i + 1}")
                val o = rowObject(purchaseItemArr, i, label)
                try {
                    val qty = reqInt(o, "qty", label)
                    val buyPrice = reqInt(o, "buyPrice", label)
                    val subtotal = reqInt(o, "subtotal", label)
                    // Validasi konsistensi subtotal = qty * buyPrice.
                    if (subtotal.toLong() != qty.toLong() * buyPrice.toLong()) {
                        throw IllegalArgumentException(
                            tr("$label rusak: subtotal $subtotal tidak sama dengan qty $qty x harga $buyPrice", "$label is invalid: subtotal $subtotal does not equal qty $qty x buy price $buyPrice")
                        )
                    }
                    purchaseItems.add(
                        PurchaseItemEntity(
                            id = reqInt(o, "id", label),
                            purchaseId = reqInt(o, "purchaseId", label),
                            medicineName = o.optString("medicineName", ""),
                            qty = qty,
                            unit = o.optString("unit", "Strip"),
                            buyPrice = buyPrice,
                            subtotal = subtotal,
                            remoteId = o.optString("remoteId", ""),
                            updatedAt = o.optLong("updatedAt", 0)
                        )
                    )
                } catch (e: JSONException) {
                    throw IllegalArgumentException(tr("$label rusak: ${e.message}", "$label is invalid: ${e.message}"))
                }
            }
        }

        // Pastikan setiap item pembelian merujuk pada pembelian induk yang ada.
        val purchaseIds = purchases.map { it.id }.toSet()
        for ((index, pItem) in purchaseItems.withIndex()) {
            if (pItem.purchaseId !in purchaseIds) {
                throw IllegalArgumentException(
                    tr("Baris item pembelian ke-${index + 1} rusak: purchaseId ${pItem.purchaseId} ", "Purchase item row ${index + 1} is invalid: purchaseId ${pItem.purchaseId} ") +
                        tr("tidak ditemukan di daftar purchases", "was not found in the purchases list")
                )
            }
        }

        // Array pemasok opsional untuk kompatibilitas backup lama.
        val suppliers = mutableListOf<SupplierEntity>()
        val supplierArr = root.optJSONArray("suppliers")
        if (supplierArr != null) {
            for (i in 0 until supplierArr.length()) {
                val label = tr("Baris pemasok ke-${i + 1}", "Supplier row ${i + 1}")
                val o = rowObject(supplierArr, i, label)
                try {
                    suppliers.add(
                        SupplierEntity(
                            id = reqInt(o, "id", label),
                            name = reqString(o, "name", label),
                            contact = o.optString("contact", ""),
                            createdAt = o.optString("createdAt", ""),
                            remoteId = o.optString("remoteId", ""),
                            updatedAt = o.optLong("updatedAt", 0)
                        )
                    )
                } catch (e: JSONException) {
                    throw IllegalArgumentException(tr("$label rusak: ${e.message}", "$label is invalid: ${e.message}"))
                }
            }
        }

        // Array closedMonths opsional; entri bulan tidak valid dilewati.
        val closedMonths = mutableListOf<String>()
        val closedArr = root.optJSONArray("closedMonths")
        if (closedArr != null) {
            for (i in 0 until closedArr.length()) {
                val b = closedArr.optString(i, "")
                if (bulanValid(b)) closedMonths.add(b)
            }
        }

        // Tolak nilai negatif di seluruh field nominal, qty, dan stok.
        fun nonNeg(nilai: Int, kolom: String, label: String) {
            if (nilai < 0) throw IllegalArgumentException(
                tr("$label rusak: $kolom tidak boleh negatif ($nilai)", "$label is invalid: $kolom must not be negative ($nilai)")
            )
        }
        for ((i, m) in medicines.withIndex()) {
            val l = tr("Baris obat ke-${i + 1}", "Medicine row ${i + 1}")
            nonNeg(m.buyPrice, "buyPrice", l)
            nonNeg(m.sellPrice, "sellPrice", l)
            nonNeg(m.wholesalePrice, "wholesalePrice", l)
            nonNeg(m.stock, "stock", l)
        }
        for ((i, s) in sales.withIndex()) {
            val l = tr("Baris penjualan ke-${i + 1}", "Sale row ${i + 1}")
            nonNeg(s.total, "total", l)
            nonNeg(s.amountPaid, "amountPaid", l)
            nonNeg(s.changeAmount, "changeAmount", l)
        }
        for ((i, it) in items.withIndex()) {
            val l = tr("Baris item penjualan ke-${i + 1}", "Sale item row ${i + 1}")
            nonNeg(it.qty, "qty", l)
            nonNeg(it.price, "price", l)
            nonNeg(it.subtotal, "subtotal", l)
        }
        for ((i, e) in entries.withIndex()) {
            val l = tr("Baris kas ke-${i + 1}", "Cash row ${i + 1}")
            nonNeg(e.amount, "amount", l)
        }
        for ((i, p) in purchases.withIndex()) {
            val l = tr("Baris pembelian ke-${i + 1}", "Purchase row ${i + 1}")
            nonNeg(p.total, "total", l)
            nonNeg(p.ppn, "ppn", l)
        }
        for ((i, pi) in purchaseItems.withIndex()) {
            val l = tr("Baris item pembelian ke-${i + 1}", "Purchase item row ${i + 1}")
            nonNeg(pi.qty, "qty", l)
            nonNeg(pi.buyPrice, "buyPrice", l)
            nonNeg(pi.subtotal, "subtotal", l)
        }

        // Cek duplikat ID/barcode sebelum menulis ke Room agar pesan galat spesifik baris.
        val seenMedIds = HashSet<Int>()
        val seenBarcodes = HashSet<String>()
        for (med in medicines) {
            if (!seenMedIds.add(med.id)) {
                throw IllegalArgumentException(tr("ID obat duplikat di file backup: ${med.id} (${med.name})", "Duplicate medicine ID in the backup file: ${med.id} (${med.name})"))
            }
            val bc = med.barcode?.trim().orEmpty()
            if (bc.isNotEmpty() && !seenBarcodes.add(bc)) {
                throw IllegalArgumentException(tr("Barcode duplikat di file backup: $bc (${med.name})", "Duplicate barcode in the backup file: $bc (${med.name})"))
            }
        }
        val seenSaleIds = HashSet<Int>()
        for (sale in sales) {
            if (!seenSaleIds.add(sale.id)) {
                throw IllegalArgumentException(tr("ID penjualan duplikat di file backup: ${sale.id} (${sale.invoiceNo})", "Duplicate sale ID in the backup file: ${sale.id} (${sale.invoiceNo})"))
            }
        }
        val seenPurchaseIds = HashSet<Int>()
        for (purchase in purchases) {
            if (!seenPurchaseIds.add(purchase.id)) {
                throw IllegalArgumentException(tr("ID pembelian duplikat di file backup: ${purchase.id} (${purchase.pbfName})", "Duplicate purchase ID in the backup file: ${purchase.id} (${purchase.pbfName})"))
            }
        }
        val seenSupplierIds = HashSet<Int>()
        for (supplier in suppliers) {
            if (!seenSupplierIds.add(supplier.id)) {
                throw IllegalArgumentException(tr("ID pemasok duplikat di file backup: ${supplier.id} (${supplier.name})", "Duplicate supplier ID in the backup file: ${supplier.id} (${supplier.name})"))
            }
        }
        val seenCashIds = HashSet<Int>()
        for (entry in entries) {
            if (!seenCashIds.add(entry.id)) {
                throw IllegalArgumentException(tr("ID kas duplikat di file backup: ${entry.id} (${entry.description})", "Duplicate cash ID in the backup file: ${entry.id} (${entry.description})"))
            }
        }
        val seenSaleItemIds = HashSet<Int>()
        for (item in items) {
            if (!seenSaleItemIds.add(item.id)) {
                throw IllegalArgumentException(tr("ID item penjualan duplikat di file backup: ${item.id} (${item.medicineName})", "Duplicate sale item ID in the backup file: ${item.id} (${item.medicineName})"))
            }
        }
        val seenPurchaseItemIds = HashSet<Int>()
        for (pItem in purchaseItems) {
            if (!seenPurchaseItemIds.add(pItem.id)) {
                throw IllegalArgumentException(tr("ID item pembelian duplikat di file backup: ${pItem.id} (${pItem.medicineName})", "Duplicate purchase item ID in the backup file: ${pItem.id} (${pItem.medicineName})"))
            }
        }
        // Pastikan remoteId tak-kosong unik agar sync tidak menimpa baris yang salah.
        val seenRemoteIds = HashSet<String>()
        fun cekRemoteId(remoteId: String, label: String) {
            val r = remoteId.trim()
            if (r.isNotEmpty() && !seenRemoteIds.add(r)) {
                throw IllegalArgumentException(tr("remoteId duplikat di file backup: $r ($label)", "Duplicate remoteId in the backup file: $r ($label)"))
            }
        }
        for (med in medicines) cekRemoteId(med.remoteId, med.name)
        for (sale in sales) cekRemoteId(sale.remoteId, sale.invoiceNo)
        for (item in items) cekRemoteId(item.remoteId, item.medicineName)
        for (entry in entries) cekRemoteId(entry.remoteId, entry.description)
        for (purchase in purchases) cekRemoteId(purchase.remoteId, purchase.pbfName)
        for (pItem in purchaseItems) cekRemoteId(pItem.remoteId, pItem.medicineName)
        for (supplier in suppliers) cekRemoteId(supplier.remoteId, supplier.name)

        return BackupData(medicines, sales, items, entries, purchases, purchaseItems, suppliers, exportedAtMillis, closedMonths)
    }

    /** Pastikan array wajib ada dan bertipe JSONArray. */
    private fun requireArray(root: JSONObject, key: String): JSONArray {
        if (!root.has(key) || root.optJSONArray(key) == null) {
            throw IllegalArgumentException(tr("Backup tidak lengkap: array \"$key\" tidak ditemukan", "Incomplete backup: the \"$key\" array was not found"))
        }
        return root.getJSONArray(key)
    }

    /** Ambil elemen objek ke-i atau lempar galat dengan nomor baris. */
    private fun rowObject(arr: JSONArray, index: Int, label: String): JSONObject {
        return try {
            arr.getJSONObject(index)
        } catch (e: JSONException) {
            throw IllegalArgumentException(tr("$label rusak: ${e.message}", "$label is invalid: ${e.message}"))
        }
    }

    /** Wajibkan field Int non-null agar nilai hilang/rusak tidak diam-diam dianggap 0. */
    private fun reqInt(o: JSONObject, key: String, label: String): Int {
        if (!o.has(key) || o.isNull(key)) {
            throw IllegalArgumentException(tr("$label rusak: field \"$key\" hilang", "$label is invalid: field \"$key\" is missing"))
        }
        return try {
            o.getInt(key)
        } catch (e: JSONException) {
            throw IllegalArgumentException(tr("$label rusak: field \"$key\" tidak valid (${e.message})", "$label is invalid: field \"$key\" is invalid (${e.message})"))
        }
    }

    /** Wajibkan field String non-null. */
    private fun reqString(o: JSONObject, key: String, label: String): String {
        if (!o.has(key) || o.isNull(key)) {
            throw IllegalArgumentException(tr("$label rusak: field \"$key\" hilang", "$label is invalid: field \"$key\" is missing"))
        }
        return try {
            o.getString(key)
        } catch (e: JSONException) {
            throw IllegalArgumentException(tr("$label rusak: field \"$key\" tidak valid (${e.message})", "$label is invalid: field \"$key\" is invalid (${e.message})"))
        }
    }
}
