package id.apotek.lestari.data.local

import android.content.Context
import android.content.SharedPreferences
import androidx.room.Dao
import androidx.room.ColumnInfo
import androidx.room.Database
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.Update
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone


@Entity(tableName = "medicines", indices = [Index(value = ["barcode"], unique = true), Index(value = ["remoteId"]), Index(value = ["kotor"])])
data class MedicineEntity(
    @PrimaryKey(autoGenerate = true) val id: Int = 0,
    val name: String,
    val category: String,
    @ColumnInfo(defaultValue = "") val medicineType: String = "",
    val unit: String,
    val buyPrice: Int,
    val sellPrice: Int,
    // 0 = harga grosir belum diatur (Kasir hanya menampilkan opsi Grosir jika > 0).
    @ColumnInfo(defaultValue = "0") val wholesalePrice: Int = 0,
    val stock: Int,
    val expiryDate: String?, // "yyyy-MM-dd" atau null
    val barcode: String?,
    val createdAt: String, // ISO UTC mis. "2026-10-26T00:15:00.000Z",
    @ColumnInfo(defaultValue = "") val remoteId: String = "",
    @ColumnInfo(defaultValue = "0") val updatedAt: Long = 0,
    @ColumnInfo(defaultValue = "0") val terhapus: Int = 0,
    @ColumnInfo(defaultValue = "1") val kotor: Int = 1
)

@Entity(tableName = "sales", indices = [Index(value = ["invoiceNo"]), Index(value = ["remoteId"]), Index(value = ["kotor"])])
data class SaleEntity(
    @PrimaryKey(autoGenerate = true) val id: Int = 0,
    val invoiceNo: String,
    val total: Int,
    val paymentMethod: String,
    val amountPaid: Int,
    val changeAmount: Int,
    val createdAt: String, // ISO UTC
    @ColumnInfo(defaultValue = "") val remoteId: String = "",
    @ColumnInfo(defaultValue = "0") val updatedAt: Long = 0,
    @ColumnInfo(defaultValue = "0") val terhapus: Int = 0,
    @ColumnInfo(defaultValue = "1") val kotor: Int = 1
)

@Entity(tableName = "sale_items", indices = [Index(value = ["saleId"]), Index(value = ["remoteId"]), Index(value = ["kotor"])])
data class SaleItemEntity(
    @PrimaryKey(autoGenerate = true) val id: Int = 0,
    val saleId: Int,
    val medicineId: Int,
    val medicineName: String, // snapshot nama — riwayat tetap utuh walau obat dihapus
    val category: String = "", // snapshot kategori saat transaksi
    val unit: String = "", // snapshot satuan saat transaksi
    val qty: Int,
    val price: Int, // harga jual saat transaksi
    // "ECER" atau "GROSIR" (default "ECER" untuk transaksi lama).
    @ColumnInfo(defaultValue = "ECER") val priceType: String = "ECER",
    val buyPrice: Int, // harga beli saat transaksi (snapshot HPP)
    val subtotal: Int,
    @ColumnInfo(defaultValue = "") val remoteId: String = "",
    @ColumnInfo(defaultValue = "0") val updatedAt: Long = 0,
    @ColumnInfo(defaultValue = "0") val terhapus: Int = 0,
    @ColumnInfo(defaultValue = "1") val kotor: Int = 1
)

@Entity(tableName = "cash_entries", indices = [Index(value = ["remoteId"]), Index(value = ["kotor"])])
data class CashEntryEntity(
    @PrimaryKey(autoGenerate = true) val id: Int = 0,
    val type: String, // "in" | "out"
    val category: String,
    val description: String,
    val amount: Int,
    val source: String, // "sale" | "manual"
    val createdAt: String, // ISO UTC
    @ColumnInfo(defaultValue = "") val remoteId: String = "",
    @ColumnInfo(defaultValue = "0") val updatedAt: Long = 0,
    @ColumnInfo(defaultValue = "0") val terhapus: Int = 0,
    @ColumnInfo(defaultValue = "1") val kotor: Int = 1
)

// Catatan pembelian PBF (tidak mengubah stok obat maupun saldo kas).
@Entity(tableName = "purchases", indices = [Index(value = ["remoteId"]), Index(value = ["kotor"])])
data class PurchaseEntity(
    @PrimaryKey(autoGenerate = true) val id: Int = 0,
    val pbfName: String, // nama perusahaan PBF (distributor)
    @ColumnInfo(defaultValue = "") val invoiceNo: String = "",
    val date: String, // "yyyy-MM-dd" — tanggal pembelian yang dipilih pengguna
    val total: Int, // total belanja TERMASUK ppn
    @ColumnInfo(defaultValue = "0") val ppn: Int = 0,
    // "CASH" / "KREDIT" (hanya CASH yang masuk ringkasan belanja).
    @ColumnInfo(defaultValue = "CASH") val paymentType: String = "CASH",
    // Tanggal jatuh tempo Kredit ("yyyy-MM-dd" atau ""); hanya informasi pengingat.
    @ColumnInfo(defaultValue = "") val dueDate: String = "",
    val createdAt: String, // ISO UTC — kapan catatan dibuat
    @ColumnInfo(defaultValue = "") val remoteId: String = "",
    @ColumnInfo(defaultValue = "0") val updatedAt: Long = 0,
    @ColumnInfo(defaultValue = "0") val terhapus: Int = 0,
    @ColumnInfo(defaultValue = "1") val kotor: Int = 1
)

@Entity(tableName = "purchase_items", indices = [Index(value = ["purchaseId"]), Index(value = ["remoteId"]), Index(value = ["kotor"])])
data class PurchaseItemEntity(
    @PrimaryKey(autoGenerate = true) val id: Int = 0,
    val purchaseId: Int,
    val medicineName: String, // teks bebas (snapshot nama) — tidak terikat data Stok
    val qty: Int,
    @ColumnInfo(defaultValue = "Strip") val unit: String = "Strip",
    val buyPrice: Int, // harga satuan dari PBF
    val subtotal: Int,
    @ColumnInfo(defaultValue = "") val remoteId: String = "",
    @ColumnInfo(defaultValue = "0") val updatedAt: Long = 0,
    @ColumnInfo(defaultValue = "0") val terhapus: Int = 0,
    @ColumnInfo(defaultValue = "1") val kotor: Int = 1
)

// Direktori pemasok PBF; catatan pembelian menyimpan pbfName sebagai snapshot teks.
@Entity(tableName = "suppliers", indices = [Index(value = ["remoteId"]), Index(value = ["kotor"])])
data class SupplierEntity(
    @PrimaryKey(autoGenerate = true) val id: Int = 0,
    val name: String, // nama perusahaan PBF (distributor)
    // Kontak pemasok (mis. nomor WA/telepon); "" = tidak diisi.
    @ColumnInfo(defaultValue = "") val contact: String = "",
    val createdAt: String, // ISO UTC — kapan pemasok ditambahkan
    @ColumnInfo(defaultValue = "") val remoteId: String = "",
    @ColumnInfo(defaultValue = "0") val updatedAt: Long = 0,
    @ColumnInfo(defaultValue = "0") val terhapus: Int = 0,
    @ColumnInfo(defaultValue = "1") val kotor: Int = 1
)

// Status Tutup Buku lokal per perangkat ("yyyy-MM", WIB); tidak disinkronkan ke Firestore atau backup JSON.
@Entity(tableName = "tutup_buku", indices = [Index(value = ["bulan"], unique = true)])
data class ClosedMonthEntity(
    @PrimaryKey(autoGenerate = true) val id: Int = 0,
    val bulan: String, // "yyyy-MM" (Asia/Jakarta)
    val ditutupPada: Long // epoch ms saat bulan ditutup
)


@Dao
interface MedicineDao {
    @Query("SELECT * FROM medicines WHERE terhapus = 0 ORDER BY id DESC")
    suspend fun getAll(): List<MedicineEntity>

    @Query("SELECT * FROM medicines WHERE terhapus = 0 AND (name LIKE '%' || :q || '%' OR category LIKE '%' || :q || '%' OR barcode LIKE '%' || :q || '%') ORDER BY id DESC")
    suspend fun searchActive(q: String): List<MedicineEntity>

    @Query("SELECT * FROM medicines WHERE id = :id AND terhapus = 0")
    suspend fun getById(id: Int): MedicineEntity?

    // Tanpa saringan terhapus: dipakai jalur sinkronisasi (tombstone ikut)
    // dan pemeriksaan barcode saat menghidupkan lagi obat yang terhapus.
    @Query("SELECT * FROM medicines WHERE barcode = :barcode LIMIT 1")
    suspend fun findByBarcodeAny(barcode: String): MedicineEntity?

    @Query("SELECT * FROM medicines WHERE remoteId = :remoteId LIMIT 1")
    suspend fun getByRemoteId(remoteId: String): MedicineEntity?

    // Cari obat aktif berdasarkan nama+kategori+satuan (urutan update terbaru).
    @Query("SELECT * FROM medicines WHERE LOWER(TRIM(name)) = LOWER(TRIM(:nama)) AND LOWER(TRIM(category)) = LOWER(TRIM(:kategori)) AND LOWER(TRIM(unit)) = LOWER(TRIM(:satuan)) AND terhapus = 0 ORDER BY updatedAt DESC, id ASC LIMIT 1")
    suspend fun cariDuplikat(nama: String, kategori: String, satuan: String): MedicineEntity?

    // Varian impor Excel dengan urutan id DESC agar konsisten saat ada duplikat lama.
    @Query("SELECT * FROM medicines WHERE LOWER(TRIM(name)) = LOWER(TRIM(:nama)) AND LOWER(TRIM(category)) = LOWER(TRIM(:kategori)) AND LOWER(TRIM(unit)) = LOWER(TRIM(:satuan)) AND terhapus = 0 ORDER BY id DESC LIMIT 1")
    suspend fun cariDuplikatPerIdDesc(nama: String, kategori: String, satuan: String): MedicineEntity?

    @Query("SELECT * FROM medicines WHERE id = :id")
    suspend fun getByIdAny(id: Int): MedicineEntity?

    @Query("SELECT * FROM medicines WHERE kotor = 1")
    suspend fun getKotor(): List<MedicineEntity>

    @Insert
    suspend fun insert(medicine: MedicineEntity): Long

    @Update
    suspend fun update(medicine: MedicineEntity): Int

    // Soft-delete guarded terhapus = 0 agar tombstone lama tidak memperbarui updatedAt dan kalahkan LWW.
    @Query("UPDATE medicines SET terhapus = 1, kotor = 1, updatedAt = :now WHERE id = :id AND terhapus = 0")
    suspend fun deleteById(id: Int, now: Long): Int

    @Query("UPDATE medicines SET terhapus = 0, kotor = 1, updatedAt = :now WHERE id IN (:ids) AND terhapus = 1")
    suspend fun restoreByIds(ids: List<Int>, now: Long): Int

    @Query("UPDATE medicines SET kotor = 0 WHERE remoteId = :remoteId AND updatedAt = :updatedAt")
    suspend fun tandaiBersih(remoteId: String, updatedAt: Long): Int

    @Query("UPDATE medicines SET kotor = 1")
    suspend fun tandaiSemuaKotor(): Int

    @Query("DELETE FROM medicines WHERE terhapus = 1 AND kotor = 0")
    suspend fun purge(): Int

    // Hapus fisik hanya untuk penggabungan duplikat setelah item dialihkan.
    @Query("DELETE FROM medicines WHERE id = :id")
    suspend fun hapusFisik(id: Int): Int

    @Query("DELETE FROM medicines")
    suspend fun deleteAll()

    @Query("DELETE FROM medicines WHERE updatedAt <= :resetAt")
    suspend fun deleteBeforeReset(resetAt: Long): Int

    @Query("UPDATE medicines SET stock = stock - :qty, kotor = 1, updatedAt = :now WHERE id = :id AND stock >= :qty AND terhapus = 0")
    suspend fun decrementStock(id: Int, qty: Int, now: Long): Int

    @Query("UPDATE medicines SET stock = :stock, updatedAt = :updatedAt, kotor = 0 WHERE id = :id AND terhapus = 0")
    suspend fun setStockBersih(id: Int, stock: Int, updatedAt: Long): Int
}

@Dao
interface SaleDao {
    @Query("SELECT * FROM sales WHERE terhapus = 0 ORDER BY id DESC")
    suspend fun getAll(): List<SaleEntity>

    @Query("SELECT * FROM sales WHERE terhapus = 0 AND createdAt >= :sinceIso ORDER BY id DESC")
    suspend fun getSince(sinceIso: String): List<SaleEntity>

    @Query("SELECT * FROM sales WHERE terhapus = 0 ORDER BY id DESC LIMIT :limit")
    suspend fun getRecent(limit: Int): List<SaleEntity>

    @Insert
    suspend fun insert(sale: SaleEntity): Long

    @Update
    suspend fun update(sale: SaleEntity): Int

    @Query("SELECT * FROM sales WHERE remoteId = :remoteId LIMIT 1")
    suspend fun getByRemoteId(remoteId: String): SaleEntity?

    @Query("SELECT * FROM sales WHERE id = :id")
    suspend fun getByIdAny(id: Int): SaleEntity?

    @Query("SELECT * FROM sales WHERE kotor = 1")
    suspend fun getKotor(): List<SaleEntity>

    @Query("UPDATE sales SET kotor = 0 WHERE remoteId = :remoteId AND updatedAt = :updatedAt")
    suspend fun tandaiBersih(remoteId: String, updatedAt: Long): Int

    @Query("UPDATE sales SET kotor = 1")
    suspend fun tandaiSemuaKotor(): Int

    @Query("DELETE FROM sales WHERE terhapus = 1 AND kotor = 0")
    suspend fun purge(): Int

    @Query("SELECT * FROM sale_items WHERE saleId = :saleId AND terhapus = 0 ORDER BY id")
    suspend fun getItemsForSale(saleId: Int): List<SaleItemEntity>

    @Query("SELECT * FROM sale_items WHERE saleId IN (:saleIds) AND terhapus = 0 ORDER BY id")
    suspend fun getItemsForSales(saleIds: List<Int>): List<SaleItemEntity>

    @Query("SELECT * FROM sale_items WHERE terhapus = 0")
    suspend fun getAllItems(): List<SaleItemEntity>

    @Query("SELECT * FROM sale_items WHERE terhapus = 0 AND saleId IN (SELECT id FROM sales WHERE terhapus = 0 AND createdAt >= :sinceIso)")
    suspend fun getItemsSince(sinceIso: String): List<SaleItemEntity>

    @Insert
    suspend fun insertItems(items: List<SaleItemEntity>)

    @Update
    suspend fun updateItem(item: SaleItemEntity): Int

    @Query("SELECT * FROM sale_items WHERE remoteId = :remoteId LIMIT 1")
    suspend fun getItemByRemoteId(remoteId: String): SaleItemEntity?

    @Query("SELECT * FROM sale_items WHERE kotor = 1")
    suspend fun getKotorItems(): List<SaleItemEntity>

    @Query("UPDATE sale_items SET kotor = 0 WHERE remoteId = :remoteId AND updatedAt = :updatedAt")
    suspend fun tandaiBersihItem(remoteId: String, updatedAt: Long): Int

    @Query("SELECT DISTINCT s.createdAt FROM sale_items si INNER JOIN sales s ON s.id = si.saleId WHERE si.medicineId = :medicineId")
    suspend fun saleDatesForMedicine(medicineId: Int): List<String>

    // Alihkan item ke obat pemenang dedup dan tandai kotor agar remoteId baru ikut tersinkron.
    @Query("UPDATE sale_items SET medicineId = :keId, kotor = 1, updatedAt = :now WHERE medicineId = :dariId")
    suspend fun alihkanObatItem(dariId: Int, keId: Int, now: Long): Int

    @Query(
        """
        SELECT COALESCE(SUM(si.qty), 0) FROM sale_items si
        INNER JOIN sales s ON s.id = si.saleId
        WHERE si.medicineId = :medicineId
          AND si.terhapus = 0 AND s.terhapus = 0
          AND s.updatedAt > :sinceMs
        """
    )
    suspend fun totalQtyTerjualSetelah(medicineId: Int, sinceMs: Long): Int

    @Query("UPDATE sale_items SET kotor = 1")
    suspend fun tandaiSemuaKotorItem(): Int

    @Query("DELETE FROM sale_items WHERE terhapus = 1 AND kotor = 0")
    suspend fun purgeItems(): Int

    @Query("UPDATE sale_items SET terhapus = 1, kotor = 1, updatedAt = :now WHERE saleId = :saleId AND terhapus = 0")
    suspend fun deleteItemsForSale(saleId: Int, now: Long): Int

    @Query("DELETE FROM sales")
    suspend fun deleteAll()

    @Query("DELETE FROM sale_items")
    suspend fun deleteAllItems()

    @Query("DELETE FROM sales WHERE updatedAt <= :resetAt")
    suspend fun deleteBeforeReset(resetAt: Long): Int

    @Query("DELETE FROM sale_items WHERE updatedAt <= :resetAt")
    suspend fun deleteItemsBeforeReset(resetAt: Long): Int
}

@Dao
interface CashDao {
    @Query("SELECT * FROM cash_entries WHERE terhapus = 0 ORDER BY id DESC")
    suspend fun getAll(): List<CashEntryEntity>

    @Query("SELECT * FROM cash_entries WHERE terhapus = 0 ORDER BY id DESC LIMIT :limit")
    suspend fun getRecent(limit: Int): List<CashEntryEntity>

    @Query("SELECT * FROM cash_entries WHERE terhapus = 0 AND createdAt >= :sinceIso ORDER BY id DESC")
    suspend fun getSince(sinceIso: String): List<CashEntryEntity>

    @Query("SELECT * FROM cash_entries WHERE id = :id AND terhapus = 0 LIMIT 1")
    suspend fun getById(id: Int): CashEntryEntity?

    @Insert
    suspend fun insert(entry: CashEntryEntity): Long

    @Update
    suspend fun update(entry: CashEntryEntity): Int

    @Query("SELECT * FROM cash_entries WHERE remoteId = :remoteId LIMIT 1")
    suspend fun getByRemoteId(remoteId: String): CashEntryEntity?

    @Query("SELECT * FROM cash_entries WHERE kotor = 1")
    suspend fun getKotor(): List<CashEntryEntity>

    @Query("UPDATE cash_entries SET terhapus = 1, kotor = 1, updatedAt = :now WHERE id = :id AND terhapus = 0")
    suspend fun deleteById(id: Int, now: Long): Int

    @Query("UPDATE cash_entries SET kotor = 0 WHERE remoteId = :remoteId AND updatedAt = :updatedAt")
    suspend fun tandaiBersih(remoteId: String, updatedAt: Long): Int

    @Query("UPDATE cash_entries SET kotor = 1")
    suspend fun tandaiSemuaKotor(): Int

    @Query("DELETE FROM cash_entries WHERE terhapus = 1 AND kotor = 0")
    suspend fun purge(): Int

    @Query("DELETE FROM cash_entries")
    suspend fun deleteAll()

    @Query("DELETE FROM cash_entries WHERE updatedAt <= :resetAt")
    suspend fun deleteBeforeReset(resetAt: Long): Int
}

@Dao
interface PurchaseDao {
    @Query("SELECT * FROM purchases WHERE terhapus = 0 ORDER BY date DESC, id DESC")
    suspend fun getAll(): List<PurchaseEntity>

    @Query("SELECT * FROM purchase_items WHERE terhapus = 0 ORDER BY id")
    suspend fun getAllItems(): List<PurchaseItemEntity>

    @Insert
    suspend fun insert(purchase: PurchaseEntity): Long

    @Update
    suspend fun update(purchase: PurchaseEntity): Int

    @Insert
    suspend fun insertItems(items: List<PurchaseItemEntity>)

    @Update
    suspend fun updateItem(item: PurchaseItemEntity): Int

    @Query("SELECT * FROM purchases WHERE remoteId = :remoteId LIMIT 1")
    suspend fun getByRemoteId(remoteId: String): PurchaseEntity?

    @Query("SELECT * FROM purchases WHERE id = :id")
    suspend fun getByIdAny(id: Int): PurchaseEntity?

    @Query("SELECT * FROM purchases WHERE kotor = 1")
    suspend fun getKotor(): List<PurchaseEntity>

    @Query("SELECT * FROM purchase_items WHERE remoteId = :remoteId LIMIT 1")
    suspend fun getItemByRemoteId(remoteId: String): PurchaseItemEntity?

    @Query("SELECT * FROM purchase_items WHERE kotor = 1")
    suspend fun getKotorItems(): List<PurchaseItemEntity>

    @Query("UPDATE purchases SET terhapus = 1, kotor = 1, updatedAt = :now WHERE id = :id AND terhapus = 0")
    suspend fun deleteById(id: Int, now: Long): Int

    @Query("UPDATE purchase_items SET terhapus = 1, kotor = 1, updatedAt = :now WHERE purchaseId = :purchaseId AND terhapus = 0")
    suspend fun deleteItemsForPurchase(purchaseId: Int, now: Long): Int

    @Query("UPDATE purchases SET kotor = 0 WHERE remoteId = :remoteId AND updatedAt = :updatedAt")
    suspend fun tandaiBersih(remoteId: String, updatedAt: Long): Int

    @Query("UPDATE purchases SET kotor = 1")
    suspend fun tandaiSemuaKotor(): Int

    @Query("UPDATE purchase_items SET kotor = 0 WHERE remoteId = :remoteId AND updatedAt = :updatedAt")
    suspend fun tandaiBersihItem(remoteId: String, updatedAt: Long): Int

    @Query("UPDATE purchase_items SET kotor = 1")
    suspend fun tandaiSemuaKotorItem(): Int

    @Query("DELETE FROM purchases WHERE terhapus = 1 AND kotor = 0")
    suspend fun purge(): Int

    @Query("DELETE FROM purchase_items WHERE terhapus = 1 AND kotor = 0")
    suspend fun purgeItems(): Int

    @Query("UPDATE purchases SET paymentType = :paymentType, kotor = 1, updatedAt = :now WHERE id = :id AND terhapus = 0")
    suspend fun updatePaymentType(id: Int, paymentType: String, now: Long): Int

    @Query("UPDATE purchases SET dueDate = :dueDate, kotor = 1, updatedAt = :now WHERE id = :id AND terhapus = 0")
    suspend fun updateDueDate(id: Int, dueDate: String, now: Long): Int

    @Query("DELETE FROM purchases")
    suspend fun deleteAll()

    @Query("DELETE FROM purchase_items")
    suspend fun deleteAllItems()

    @Query("DELETE FROM purchases WHERE updatedAt <= :resetAt")
    suspend fun deleteBeforeReset(resetAt: Long): Int

    @Query("DELETE FROM purchase_items WHERE updatedAt <= :resetAt")
    suspend fun deleteItemsBeforeReset(resetAt: Long): Int
}

@Dao
interface SupplierDao {
    @Query("SELECT * FROM suppliers WHERE terhapus = 0 ORDER BY name ASC")
    suspend fun getAll(): List<SupplierEntity>

    @Query("SELECT * FROM suppliers WHERE id = :id AND terhapus = 0")
    suspend fun getById(id: Int): SupplierEntity?

    @Query("SELECT * FROM suppliers WHERE remoteId = :remoteId LIMIT 1")
    suspend fun getByRemoteId(remoteId: String): SupplierEntity?

    @Query("SELECT * FROM suppliers WHERE id = :id")
    suspend fun getByIdAny(id: Int): SupplierEntity?

    @Query("SELECT * FROM suppliers WHERE kotor = 1")
    suspend fun getKotor(): List<SupplierEntity>

    @Insert
    suspend fun insert(supplier: SupplierEntity): Long

    @Update
    suspend fun update(supplier: SupplierEntity): Int

    @Query("UPDATE suppliers SET terhapus = 1, kotor = 1, updatedAt = :now WHERE id = :id AND terhapus = 0")
    suspend fun deleteById(id: Int, now: Long): Int

    @Query("UPDATE suppliers SET kotor = 0 WHERE remoteId = :remoteId AND updatedAt = :updatedAt")
    suspend fun tandaiBersih(remoteId: String, updatedAt: Long): Int

    @Query("UPDATE suppliers SET kotor = 1")
    suspend fun tandaiSemuaKotor(): Int

    @Query("DELETE FROM suppliers WHERE terhapus = 1 AND kotor = 0")
    suspend fun purge(): Int

    @Query("DELETE FROM suppliers")
    suspend fun deleteAll()

    @Query("DELETE FROM suppliers WHERE updatedAt <= :resetAt")
    suspend fun deleteBeforeReset(resetAt: Long): Int
}

@Dao
interface ClosedMonthDao {
    @Query("SELECT * FROM tutup_buku ORDER BY bulan DESC")
    suspend fun getAll(): List<ClosedMonthEntity>

    @Query("SELECT * FROM tutup_buku WHERE bulan = :bulan LIMIT 1")
    suspend fun getByBulan(bulan: String): ClosedMonthEntity?

    @Insert
    suspend fun insert(row: ClosedMonthEntity): Long

    @Query("DELETE FROM tutup_buku WHERE bulan = :bulan")
    suspend fun deleteByBulan(bulan: String): Int

    @Query("DELETE FROM tutup_buku")
    suspend fun deleteAll(): Int
}


val MIGRATION_1_2 = object : Migration(1, 2) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE sale_items ADD COLUMN category TEXT NOT NULL DEFAULT ''")
        db.execSQL("ALTER TABLE sale_items ADD COLUMN unit TEXT NOT NULL DEFAULT ''")
        db.execSQL("UPDATE medicines SET barcode = NULL WHERE id NOT IN (SELECT MIN(id) FROM medicines WHERE barcode IS NOT NULL GROUP BY barcode)")
        db.execSQL("CREATE UNIQUE INDEX index_medicines_barcode ON medicines(barcode)")
        db.execSQL("UPDATE sales SET invoiceNo = invoiceNo || '-' || id WHERE id NOT IN (SELECT MIN(id) FROM sales GROUP BY invoiceNo)")
        db.execSQL("CREATE UNIQUE INDEX index_sales_invoiceNo ON sales(invoiceNo)")
    }
}

val MIGRATION_2_3 = object : Migration(2, 3) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // Buat ulang tabel medicines untuk membuang minStock agar kompatibel dengan SQLite Android lama.
        db.execSQL("CREATE TABLE IF NOT EXISTS `medicines_new` (`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `name` TEXT NOT NULL, `category` TEXT NOT NULL, `unit` TEXT NOT NULL, `buyPrice` INTEGER NOT NULL, `sellPrice` INTEGER NOT NULL, `stock` INTEGER NOT NULL, `expiryDate` TEXT, `barcode` TEXT, `createdAt` TEXT NOT NULL)")
        db.execSQL("INSERT INTO `medicines_new` (`id`, `name`, `category`, `unit`, `buyPrice`, `sellPrice`, `stock`, `expiryDate`, `barcode`, `createdAt`) SELECT `id`, `name`, `category`, `unit`, `buyPrice`, `sellPrice`, `stock`, `expiryDate`, `barcode`, `createdAt` FROM `medicines`")
        db.execSQL("DROP TABLE IF EXISTS `medicines`")
        db.execSQL("ALTER TABLE `medicines_new` RENAME TO `medicines`")
        db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_medicines_barcode` ON `medicines` (`barcode`)")
    }
}

val MIGRATION_3_4 = object : Migration(3, 4) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("CREATE TABLE IF NOT EXISTS `purchases` (`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `pbfName` TEXT NOT NULL, `date` TEXT NOT NULL, `total` INTEGER NOT NULL, `createdAt` TEXT NOT NULL)")
        db.execSQL("CREATE TABLE IF NOT EXISTS `purchase_items` (`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `purchaseId` INTEGER NOT NULL, `medicineName` TEXT NOT NULL, `qty` INTEGER NOT NULL, `buyPrice` INTEGER NOT NULL, `subtotal` INTEGER NOT NULL)")
    }
}

val MIGRATION_4_5 = object : Migration(4, 5) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // Kolom satuan (unit) untuk item pembelian PBF. Catatan lama diberi
        // satuan bawaan "Strip" lewat DEFAULT kolom.
        db.execSQL("ALTER TABLE `purchase_items` ADD COLUMN `unit` TEXT NOT NULL DEFAULT 'Strip'")
    }
}

val MIGRATION_5_6 = object : Migration(5, 6) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // Kolom harga jual grosir untuk obat. Obat lama bernilai 0 (belum
        // diatur) lewat DEFAULT kolom.
        db.execSQL("ALTER TABLE `medicines` ADD COLUMN `wholesalePrice` INTEGER NOT NULL DEFAULT 0")
    }
}

val MIGRATION_6_7 = object : Migration(6, 7) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // Jenis harga (ECER/GROSIR) per item penjualan, untuk keterangan di
        // invoice. Penjualan lama dianggap ECER lewat DEFAULT kolom.
        db.execSQL("ALTER TABLE `sale_items` ADD COLUMN `priceType` TEXT NOT NULL DEFAULT 'ECER'")
    }
}

val MIGRATION_7_8 = object : Migration(7, 8) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // Nomor faktur untuk catatan pembelian PBF (menu "Faktur PBF").
        // Catatan lama kosong lewat DEFAULT kolom.
        db.execSQL("ALTER TABLE `purchases` ADD COLUMN `invoiceNo` TEXT NOT NULL DEFAULT ''")
    }
}

val MIGRATION_8_9 = object : Migration(8, 9) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // Jumlah PPN (Rp) untuk catatan Faktur PBF. Catatan lama 0 (tanpa
        // PPN) lewat DEFAULT kolom; total lama tidak berubah.
        db.execSQL("ALTER TABLE `purchases` ADD COLUMN `ppn` INTEGER NOT NULL DEFAULT 0")
    }
}

val MIGRATION_9_10 = object : Migration(9, 10) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE `purchases` ADD COLUMN `paymentType` TEXT NOT NULL DEFAULT 'CASH'")
    }
}

val MIGRATION_10_11 = object : Migration(10, 11) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // Tanggal jatuh tempo untuk pembelian Kredit Faktur PBF. Catatan
        // lama kosong ('') lewat DEFAULT kolom — tidak ada jatuh tempo.
        db.execSQL("ALTER TABLE `purchases` ADD COLUMN `dueDate` TEXT NOT NULL DEFAULT ''")
    }
}

val MIGRATION_12_13 = object : Migration(12, 13) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // Tambah kolom sinkronisasi di keenam tabel dan backfill remoteId/updatedAt untuk data lama.
        val tabel = listOf(
            "medicines" to "obat", "sales" to "jual", "sale_items" to "jualitem",
            "cash_entries" to "kas", "purchases" to "pbf", "purchase_items" to "pbfitem"
        )
        for ((nama, awalan) in tabel) {
            db.execSQL("ALTER TABLE `$nama` ADD COLUMN `remoteId` TEXT NOT NULL DEFAULT ''")
            db.execSQL("ALTER TABLE `$nama` ADD COLUMN `updatedAt` INTEGER NOT NULL DEFAULT 0")
            db.execSQL("ALTER TABLE `$nama` ADD COLUMN `terhapus` INTEGER NOT NULL DEFAULT 0")
            db.execSQL("ALTER TABLE `$nama` ADD COLUMN `kotor` INTEGER NOT NULL DEFAULT 1")
            db.execSQL("UPDATE `$nama` SET `remoteId` = '$awalan-' || `id`")
        }
        for (nama in listOf("medicines", "sales", "cash_entries", "purchases")) {
            db.execSQL("UPDATE `$nama` SET `updatedAt` = COALESCE(CAST(strftime('%s', `createdAt`) AS INTEGER), 0) * 1000")
        }
    }
}

val MIGRATION_11_12 = object : Migration(11, 12) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // Ubah index invoiceNo menjadi non-unik karena transaksi di hari yang sama berbagi format nomor.
        db.execSQL("DROP INDEX IF EXISTS `index_sales_invoiceNo`")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_sales_invoiceNo` ON `sales` (`invoiceNo`)")
    }
}

val MIGRATION_13_14 = object : Migration(13, 14) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // Reset histori buyPrice lama pada migrasi v13->v14.
        db.execSQL("UPDATE medicines SET buyPrice = 0")
        db.execSQL("UPDATE sale_items SET buyPrice = 0")
    }
}

val MIGRATION_14_15 = object : Migration(14, 15) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("CREATE TABLE IF NOT EXISTS `suppliers` (`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `name` TEXT NOT NULL, `contact` TEXT NOT NULL DEFAULT '', `createdAt` TEXT NOT NULL, `remoteId` TEXT NOT NULL DEFAULT '', `updatedAt` INTEGER NOT NULL DEFAULT 0, `terhapus` INTEGER NOT NULL DEFAULT 0, `kotor` INTEGER NOT NULL DEFAULT 1)")
    }
}

val MIGRATION_15_16 = object : Migration(15, 16) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // Nama index mengikuti konvensi Room (index_<tabel>_<kolom>) agar validasi skema lolos.
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_medicines_remoteId` ON `medicines` (`remoteId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_medicines_kotor` ON `medicines` (`kotor`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_sales_remoteId` ON `sales` (`remoteId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_sales_kotor` ON `sales` (`kotor`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_sale_items_saleId` ON `sale_items` (`saleId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_sale_items_remoteId` ON `sale_items` (`remoteId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_sale_items_kotor` ON `sale_items` (`kotor`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_cash_entries_remoteId` ON `cash_entries` (`remoteId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_cash_entries_kotor` ON `cash_entries` (`kotor`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_purchases_remoteId` ON `purchases` (`remoteId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_purchases_kotor` ON `purchases` (`kotor`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_purchase_items_purchaseId` ON `purchase_items` (`purchaseId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_purchase_items_remoteId` ON `purchase_items` (`remoteId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_purchase_items_kotor` ON `purchase_items` (`kotor`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_suppliers_remoteId` ON `suppliers` (`remoteId`)")
        db.execSQL("CREATE INDEX IF NOT EXISTS `index_suppliers_kotor` ON `suppliers` (`kotor`)")
    }
}

val MIGRATION_16_17 = object : Migration(16, 17) {
    override fun migrate(db: SupportSQLiteDatabase) {
        // Backfill updatedAt pada item dari createdAt induknya (COALESCE ke 0 agar NOT NULL terjaga).
        db.execSQL("UPDATE `sale_items` SET `updatedAt` = COALESCE((SELECT CAST(strftime('%s', s.`createdAt`) AS INTEGER) * 1000 FROM `sales` s WHERE s.`id` = `sale_items`.`saleId`), 0) WHERE `updatedAt` = 0")
        db.execSQL("UPDATE `purchase_items` SET `updatedAt` = COALESCE((SELECT CAST(strftime('%s', p.`createdAt`) AS INTEGER) * 1000 FROM `purchases` p WHERE p.`id` = `purchase_items`.`purchaseId`), 0) WHERE `updatedAt` = 0")
    }
}

// Skema SQL tutup_buku mengikuti output Room (keunikan dijamin oleh index).
val MIGRATION_17_18 = object : Migration(17, 18) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("CREATE TABLE IF NOT EXISTS `tutup_buku` (`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, `bulan` TEXT NOT NULL, `ditutupPada` INTEGER NOT NULL)")
        db.execSQL("CREATE UNIQUE INDEX IF NOT EXISTS `index_tutup_buku_bulan` ON `tutup_buku` (`bulan`)")
    }
}

val MIGRATION_18_19 = object : Migration(18, 19) {
    override fun migrate(db: SupportSQLiteDatabase) {
        db.execSQL("ALTER TABLE `medicines` ADD COLUMN `medicineType` TEXT NOT NULL DEFAULT ''")
    }
}

const val DATABASE_VERSION = 19

@Database(
    entities = [MedicineEntity::class, SaleEntity::class, SaleItemEntity::class, CashEntryEntity::class, PurchaseEntity::class, PurchaseItemEntity::class, SupplierEntity::class, ClosedMonthEntity::class],
    version = DATABASE_VERSION,
    exportSchema = true
)
abstract class AppDatabase : RoomDatabase() {
    abstract fun medicineDao(): MedicineDao
    abstract fun saleDao(): SaleDao
    abstract fun cashDao(): CashDao
    abstract fun purchaseDao(): PurchaseDao
    abstract fun supplierDao(): SupplierDao
    abstract fun closedMonthDao(): ClosedMonthDao
}

object DatabaseProvider {
    @Volatile
    private var _db: AppDatabase? = null

    @Volatile
    private var appContext: Context? = null

    val db: AppDatabase
        get() = _db ?: throw IllegalStateException("DatabaseProvider belum diinisialisasi. Panggil init() terlebih dahulu.")

    fun prefs(): SharedPreferences? =
        appContext?.getSharedPreferences("apotek_prefs", Context.MODE_PRIVATE)

    // Salin DB sebelum Room menjalankan migrasi saat lastUpdateTime paket berubah (maks 3 snapshot internal).
    private fun snapshotDatabaseBeforeUpdate(context: Context) {
        try {
            val prefs = context.getSharedPreferences("apotek_prefs", Context.MODE_PRIVATE)
            val lastUpdate = try {
                context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime
            } catch (e: Exception) { 0L }
            if (lastUpdate == 0L || prefs.getLong("last_update_time", -1L) == lastUpdate) return
            val dbFile = context.getDatabasePath("apotek-lestari.db")
            if (dbFile.exists()) {
                val dir = File(context.filesDir, "db-snapshots").apply { mkdirs() }
                val stamp = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).apply {
                    timeZone = TimeZone.getTimeZone("Asia/Jakarta")
                }.format(Date())
                val target = File(dir, "apotek-lestari-$stamp.db")
                dbFile.copyTo(target, overwrite = true)
                // Berkas pendamping WAL ikut disalin supaya salinan lengkap.
                for (suffix in listOf("-wal", "-shm")) {
                    val side = File(dbFile.path + suffix)
                    if (side.exists()) side.copyTo(File(target.path + suffix), overwrite = true)
                }
                dir.listFiles { f -> f.name.endsWith(".db") }
                    ?.sortedByDescending { it.lastModified() }
                    ?.drop(3)
                    ?.forEach { f -> f.delete(); File(f.path + "-wal").delete(); File(f.path + "-shm").delete() }
            }
            prefs.edit().putLong("last_update_time", lastUpdate).apply()
        } catch (e: Exception) {
            // Abaikan: snapshot gagal tidak boleh menghalangi aplikasi.
        }
    }

    fun init(context: Context) {
        appContext = context.applicationContext
        snapshotDatabaseBeforeUpdate(context)
        if (_db == null) {
            synchronized(this) {
                if (_db == null) {
                    _db = Room.databaseBuilder(
                        context.applicationContext,
                        AppDatabase::class.java,
                        "apotek-lestari.db"
                    ).addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4, MIGRATION_4_5, MIGRATION_5_6, MIGRATION_6_7, MIGRATION_7_8, MIGRATION_8_9, MIGRATION_9_10, MIGRATION_10_11, MIGRATION_11_12, MIGRATION_12_13, MIGRATION_13_14, MIGRATION_14_15, MIGRATION_15_16, MIGRATION_16_17, MIGRATION_17_18, MIGRATION_18_19).build()
                }
            }
        }
    }

    fun isInitialized(): Boolean = _db != null
}
