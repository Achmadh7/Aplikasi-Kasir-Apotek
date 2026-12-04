package id.apotek.lestari.data

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.firebase.FirebaseApp
import com.google.firebase.Timestamp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.DocumentReference
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.SetOptions
import id.apotek.lestari.data.local.CashEntryEntity
import id.apotek.lestari.data.local.DatabaseProvider
import id.apotek.lestari.data.local.MedicineEntity
import id.apotek.lestari.data.local.SaleEntity
import id.apotek.lestari.data.local.SaleItemEntity
import id.apotek.lestari.ui.theme.tr
import java.util.Date
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout

/**
 * Lapisan sinkronisasi Firebase opsional; tetap nonaktif bila google-services.json
 * tidak tersedia sehingga aplikasi berjalan offline penuh.
 */
object FirebaseKit {
    fun siap(context: Context): Boolean = FirebaseApp.getApps(context).isNotEmpty()

    fun auth(): FirebaseAuth? = try {
        FirebaseAuth.getInstance()
    } catch (e: Exception) {
        null
    }

    fun firestore(): FirebaseFirestore? = try {
        FirebaseFirestore.getInstance()
    } catch (e: Exception) {
        null
    }

    fun emailMasuk(): String? = auth()?.currentUser?.email

    fun keluar() {
        auth()?.signOut()
    }

    /** Cek ketersediaan web client id via getIdentifier agar modul tetap terkompilasi saat offline. */
    fun googleSiap(context: Context): Boolean =
        context.resources.getIdentifier(
            "default_web_client_id", "string", context.packageName
        ) != 0

    suspend fun masukDenganGoogle(context: Context): String {
        val auth = auth() ?: throw IllegalStateException("Firebase belum dikonfigurasi")
        val idRes = context.resources.getIdentifier(
            "default_web_client_id", "string", context.packageName
        )
        if (idRes == 0) throw IllegalStateException("Login Google belum dikonfigurasi")
        val opsi = GetGoogleIdOption.Builder()
            .setFilterByAuthorizedAccounts(false)
            .setServerClientId(context.getString(idRes))
            .build()
        val permintaan = GetCredentialRequest.Builder()
            .addCredentialOption(opsi)
            .build()
        val hasil = CredentialManager.create(context).getCredential(context, permintaan)
        val kredensial = hasil.credential
        if (kredensial is CustomCredential &&
            kredensial.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
        ) {
            val akun = GoogleIdTokenCredential.createFrom(kredensial.data)
            val hasilMasuk = auth.signInWithCredential(
                GoogleAuthProvider.getCredential(akun.idToken, null)
            ).await()
            return hasilMasuk.user?.email ?: akun.id
        }
        throw IllegalStateException("Kredensial Google tidak dikenal")
    }
}

sealed interface HasilReset {
    data object Berhasil : HasilReset
    data object BelumMasuk : HasilReset
    data object BelumDikonfigurasi : HasilReset
    data class Gagal(val pesan: String) : HasilReset
}

sealed interface HasilSync {
    data object BelumDikonfigurasi : HasilSync
    data object BelumMasuk : HasilSync
    data class Berhasil(val didorong: Int, val ditarik: Int) : HasilSync
    data class Gagal(val pesan: String, val permanen: Boolean = false) : HasilSync
}

/**
 * Sinkronisasi dua arah Room <-> Firestore (last-write-wins) di bawah users/{uid}/,
 * dengan urutan push induk sebelum item.
 */
class SyncManager(private val repository: Repository) {

    // Cache updatedAt per koleksi selama satu siklus sync untuk menghindari query N+1 ke Firestore.
    private val cacheAwan = mutableMapOf<String, Map<String, Long>>()

    private suspend fun petaAwan(akar: DocumentReference, koleksi: String): Map<String, Long> {
        // Pakai lookup manual karena lambda getOrPut bukan fungsi suspend.
        cacheAwan[koleksi]?.let { return it }
        val peta = akar.collection(koleksi).get().await().documents.associate { doc ->
            doc.id to (doc.getLong("updatedAt") ?: 0L)
        }
        cacheAwan[koleksi] = peta
        return peta
    }

    /** True jika versi awan lebih baru agar push tidak menimpa data terbaru di server. */
    private suspend fun awanLebihBaru(
        akar: DocumentReference,
        koleksi: String,
        remoteId: String,
        lokalUpdatedAt: Long,
        cekLangsung: Boolean = false
    ): Boolean {
        val remoteUpdatedAt = if (cekLangsung) {
            val snap = akar.collection(koleksi).document(remoteId).get().await()
            if (!snap.exists()) return false
            snap.getLong("updatedAt") ?: 0L
        } else {
            petaAwan(akar, koleksi)[remoteId] ?: return false
        }
        return remoteUpdatedAt > lokalUpdatedAt
    }

    /** True untuk galat permanen Firestore yang tidak perlu dicoba ulang. */
    private fun galatSyncPermanen(e: Exception): Boolean {
        val firestore = e as? FirebaseFirestoreException ?: return false
        return firestore.code == FirebaseFirestoreException.Code.PERMISSION_DENIED ||
            firestore.code == FirebaseFirestoreException.Code.UNAUTHENTICATED ||
            firestore.code == FirebaseFirestoreException.Code.INVALID_ARGUMENT
    }

    suspend fun sinkronSekarang(context: Context, paksaPenuh: Boolean = false): HasilSync {
        if (!FirebaseKit.siap(context)) return HasilSync.BelumDikonfigurasi
        val uid = FirebaseKit.auth()?.currentUser?.uid ?: return HasilSync.BelumMasuk
        val fs = FirebaseKit.firestore() ?: return HasilSync.BelumDikonfigurasi
        cacheAwan.clear() // Segarkan peta guard di tiap siklus sinkron.
        return try {
            var didorong = 0
            var ditarik = 0
            var maxServerSyncedAt = 0L
            val akar = fs.collection("users").document(uid)
            val prefs = context.getSharedPreferences("apotek_prefs", Context.MODE_PRIVATE)
            val deltaKey = "online_sync_synced_at_$uid"

            // Hormati reset epoch awan agar perangkat lain tidak membangkitkan data lama
            val akarSnap = akar.get().await()
            val remoteResetAt = akarSnap.getLong("resetAt") ?: 0L
            val lastResetSeen = prefs.getLong("last_reset_seen_at", 0L)
            val pendingRestoreAt = prefs.getLong("pending_restore_replace_at", 0L)
            val prevCursor = prefs.getLong(deltaKey, 0L)
            val baruReset = remoteResetAt > lastResetSeen
            val sinceMs = SyncLogic.hitungDeltaSinceMs(
                lastSyncAt = prevCursor,
                pendingRestoreAt = pendingRestoreAt,
                remoteResetAt = remoteResetAt,
                lastResetSeenAt = lastResetSeen,
                paksaPenuh = paksaPenuh
            )
            if (baruReset) {
                repository.bersihkanDataSebelumReset(remoteResetAt)
                prefs.edit().putLong("last_reset_seen_at", remoteResetAt).apply()
            }

            suspend fun tombstoneObatAwan(remoteIds: List<String>, minUpdatedAt: Long = 0L) {
                if (remoteIds.isEmpty()) return
                val deletedAt = maxOf(System.currentTimeMillis(), minUpdatedAt)
                for (potongan in remoteIds.chunked(400)) {
                    val batch = fs.batch()
                    for (remoteId in potongan) {
                        batch.set(
                            akar.collection("obat").document(remoteId),
                            mapOf(
                                "remoteId" to remoteId,
                                "terhapus" to true,
                                "updatedAt" to deletedAt,
                                "syncedAt" to FieldValue.serverTimestamp()
                            ),
                            SetOptions.merge()
                        )
                    }
                    batch.commit().await()
                }
            }

            // Gabungkan obat duplikat lokal lalu tandai tombstone di awan.
            tombstoneObatAwan(repository.gabungkanObatDuplikat())

            // Push baris kotor per batch 400 (induk dulu, lalu item).
            suspend fun <T> dorongKoleksi(
                koleksi: String,
                rows: List<T>,
                remoteIdOf: (T) -> String,
                updatedAtOf: (T) -> Long,
                bolehDorong: suspend (T) -> Boolean = { true },
                petaOf: suspend (T) -> Map<String, Any?>?,
                tandaiBersih: suspend (String, Long) -> Unit
            ) {
                if (rows.isEmpty()) return
                val kandidat = mutableListOf<Triple<T, String, Long>>()
                for (e in rows) {
                    val rid = remoteIdOf(e)
                    if (rid.isBlank() || !bolehDorong(e)) continue
                    kandidat.add(Triple(e, rid, updatedAtOf(e)))
                }
                if (kandidat.isEmpty()) return
                val cekLangsung = SyncLogic.pakaiCekDokumenLangsung(
                    jumlahKotor = kandidat.size,
                    sudahAdaCache = cacheAwan.containsKey(koleksi)
                )
                val toPush = mutableListOf<Triple<String, Long, Map<String, Any?>>>()
                for ((e, rid, uAt) in kandidat) {
                    if (awanLebihBaru(akar, koleksi, rid, uAt, cekLangsung = cekLangsung)) continue
                    val map = petaOf(e) ?: continue
                    toPush.add(Triple(rid, uAt, map))
                }
                for (potongan in toPush.chunked(400)) {
                    val batch = fs.batch()
                    for ((rid, _, map) in potongan) {
                        val payload = map.toMutableMap().apply {
                            put("syncedAt", FieldValue.serverTimestamp())
                        }
                        batch.set(akar.collection(koleksi).document(rid), payload)
                    }
                    batch.commit().await()
                    repository.dalamTransaksi {
                        for ((rid, uAt, _) in potongan) {
                            tandaiBersih(rid, uAt)
                            didorong++
                        }
                    }
                }
            }

            suspend fun bolehDorongIso(koleksi: String, iso: String): Boolean {
                val b = bulanKeyDariIso(iso)
                val terkunci = b != null && repository.bulanTerkunci(b)
                val boleh = SyncLogic.bolehDorongBulanTertutup(terkunci, pendingRestoreAt)
                if (!boleh) Log.w("TutupBuku", "Lewati dorong $koleksi di bulan tertutup $b")
                return boleh
            }

            dorongKoleksi(
                "obat",
                repository.obatKotor(),
                { it.remoteId },
                { it.updatedAt },
                petaOf = { SyncLogic.obatKePeta(it) },
                tandaiBersih = { rid, uAt -> repository.tandaiBersihObat(rid, uAt) }
            )
            dorongKoleksi(
                "penjualan",
                repository.penjualanKotor(),
                { it.remoteId },
                { it.updatedAt },
                bolehDorong = { bolehDorongIso("penjualan", it.createdAt) },
                petaOf = { SyncLogic.penjualanKePeta(it) },
                tandaiBersih = { rid, uAt -> repository.tandaiBersihPenjualan(rid, uAt) }
            )
            dorongKoleksi(
                "pbf",
                repository.pbfKotor(),
                { it.remoteId },
                { it.updatedAt },
                bolehDorong = { bolehDorongIso("pbf", it.date) },
                petaOf = { SyncLogic.pbfKePeta(it) },
                tandaiBersih = { rid, uAt -> repository.tandaiBersihPbf(rid, uAt) }
            )
            dorongKoleksi(
                "kas",
                repository.kasKotor(),
                { it.remoteId },
                { it.updatedAt },
                bolehDorong = { bolehDorongIso("kas", it.createdAt) },
                petaOf = { SyncLogic.kasKePeta(it) },
                tandaiBersih = { rid, uAt -> repository.tandaiBersihKas(rid, uAt) }
            )
            dorongKoleksi(
                "pemasok",
                repository.pemasokKotor(),
                { it.remoteId },
                { it.updatedAt },
                petaOf = { SyncLogic.pemasokKePeta(it) },
                tandaiBersih = { rid, uAt -> repository.tandaiBersihPemasok(rid, uAt) }
            )
            dorongKoleksi(
                "penjualan_item",
                repository.itemJualKotor(),
                { it.remoteId },
                { it.updatedAt },
                petaOf = { e ->
                    val induk = repository.penjualanByIdSync(e.saleId)
                    if (induk == null || !bolehDorongIso("penjualan_item", induk.createdAt)) null
                    else {
                        val obat = repository.obatByIdSync(e.medicineId)
                        SyncLogic.itemJualKePeta(e, induk.remoteId, obat?.remoteId ?: "")
                    }
                },
                tandaiBersih = { rid, uAt -> repository.tandaiBersihItemJual(rid, uAt) }
            )
            dorongKoleksi(
                "pbf_item",
                repository.itemPbfKotor(),
                { it.remoteId },
                { it.updatedAt },
                petaOf = { e ->
                    val induk = repository.pembelianByIdSync(e.purchaseId)
                    if (induk == null || !bolehDorongIso("pbf_item", induk.date)) null
                    else SyncLogic.itemPbfKePeta(e, induk.remoteId)
                },
                tandaiBersih = { rid, uAt -> repository.tandaiBersihItemPbf(rid, uAt) }
            )

            // Pull dokumen via delta query atau muat penuh bila sinkron awal/restore/reset.
            val aktifIds = if (pendingRestoreAt > 0L) repository.remoteIdsAktif() else null

            suspend fun bacaDanBersihkan(
                nama: String,
                aktifSet: Set<String>?
            ): List<Map<String, Any>> {
                val col = akar.collection(nama)
                val docs = if (sinceMs > 0L) {
                    col.whereGreaterThan("syncedAt", Timestamp(Date(sinceMs))).get().await().documents
                } else {
                    col.get().await().documents
                }
                val hasil = mutableListOf<Map<String, Any>>()
                val stale = mutableListOf<DocumentSnapshot>()
                for (doc in docs) {
                    val sAt = doc.getTimestamp("syncedAt")?.toDate()?.time ?: 0L
                    if (sAt > maxServerSyncedAt) maxServerSyncedAt = sAt
                    val data = doc.data ?: continue
                    val remUpdated = (data["updatedAt"] as? Number)?.toLong() ?: 0L
                    val sudahTerhapus = data["terhapus"] == true
                    if (pendingRestoreAt > 0L && aktifSet != null && !aktifSet.contains(doc.id) && !sudahTerhapus && remUpdated <= pendingRestoreAt) {
                        stale.add(doc)
                        continue
                    }
                    hasil.add(data)
                }
                if (stale.isNotEmpty()) {
                    for (potongan in stale.chunked(400)) {
                        val batch = fs.batch()
                        for (d in potongan) {
                            val merged = (d.data ?: emptyMap()).toMutableMap()
                            merged["remoteId"] = d.id
                            merged["terhapus"] = true
                            merged["updatedAt"] = pendingRestoreAt
                            merged["syncedAt"] = FieldValue.serverTimestamp()
                            batch.set(d.reference, merged)
                        }
                        batch.commit().await()
                    }
                }
                return hasil
            }

            val daftarObat = bacaDanBersihkan("obat", aktifIds?.obat)
            val duplikatObatAwan = mutableListOf<String>()
            var maxDupUpdatedAt = 0L
            repository.dalamTransaksi {
                for (data in daftarObat) {
                    val e = SyncLogic.obatDariPeta(data) ?: continue
                    val digabung = repository.terapkanRemoteObat(e)
                    if (digabung != null) {
                        duplikatObatAwan.add(digabung)
                        if (e.updatedAt >= maxDupUpdatedAt) maxDupUpdatedAt = e.updatedAt + 1L
                    }
                    ditarik++
                }
            }
            tombstoneObatAwan(duplikatObatAwan, maxDupUpdatedAt)

            // Tarik semua data awan ke memori dahulu, lalu terapkan dalam 1 transaksi WAL tanpa network I/O.
            val daftarPenjualan = bacaDanBersihkan("penjualan", aktifIds?.penjualan)
            val daftarPbf = bacaDanBersihkan("pbf", aktifIds?.pbf)
            val daftarKas = bacaDanBersihkan("kas", aktifIds?.kas)
            val daftarPemasok = bacaDanBersihkan("pemasok", aktifIds?.pemasok)
            val daftarItemJual = bacaDanBersihkan("penjualan_item", aktifIds?.penjualanItem)
            val daftarItemPbf = bacaDanBersihkan("pbf_item", aktifIds?.pbfItem)
            repository.dalamTransaksi {
                for (data in daftarPenjualan) {
                    val e = SyncLogic.penjualanDariPeta(data) ?: continue
                    repository.terapkanRemotePenjualan(e)
                    ditarik++
                }
                for (data in daftarPbf) {
                    val e = SyncLogic.pbfDariPeta(data) ?: continue
                    repository.terapkanRemotePbf(e)
                    ditarik++
                }
                for (data in daftarKas) {
                    val e = SyncLogic.kasDariPeta(data) ?: continue
                    repository.terapkanRemoteKas(e)
                    ditarik++
                }
                for (data in daftarPemasok) {
                    val e = SyncLogic.pemasokDariPeta(data) ?: continue
                    repository.terapkanRemotePemasok(e)
                    ditarik++
                }
                for (data in daftarItemJual) {
                    val indukRemote = SyncLogic.itemJualIndukRemoteId(data) ?: continue
                    val induk = repository.penjualanByRemoteId(indukRemote) ?: continue
                    val obatRemote = SyncLogic.itemJualObatRemoteId(data)
                    val sementara = SyncLogic.itemJualDariPeta(data, induk.id, 0) ?: continue
                    var obat = if (obatRemote != null) repository.obatByRemoteId(obatRemote) else null
                    if (obat == null && obatRemote != null) {
                        obat = repository.obatByNama(sementara.medicineName, sementara.category, sementara.unit)
                    }
                    val e = sementara.copy(medicineId = obat?.id ?: 0)
                    repository.terapkanRemoteItemJual(e)
                    ditarik++
                }
                for (data in daftarItemPbf) {
                    val indukRemote = SyncLogic.itemPbfIndukRemoteId(data) ?: continue
                    val induk = repository.pembelianByRemoteId(indukRemote) ?: continue
                    val e = SyncLogic.itemPbfDariPeta(data, induk.id) ?: continue
                    repository.terapkanRemoteItemPbf(e)
                    ditarik++
                }
            }

            // Setelah dorong+tarik, pastikan isi cacheAwan tidak dipakai lintas siklus
            cacheAwan.clear()
            var anchorMs = 0L
            if ((if (baruReset) 0L else prevCursor) == 0L && maxServerSyncedAt == 0L) {
                akar.set(mapOf("syncClock" to FieldValue.serverTimestamp()), SetOptions.merge()).await()
                anchorMs = akar.get().await().getTimestamp("syncClock")?.toDate()?.time ?: 0L
            }
            val nextCursor = SyncLogic.hitungNextDeltaCursor(
                prevCursor = prevCursor,
                maxPulledSyncedAt = maxServerSyncedAt,
                anchorServerMs = anchorMs,
                baruReset = baruReset
            )
            prefs.edit().apply {
                if (nextCursor > 0L) putLong(deltaKey, nextCursor)
                if (pendingRestoreAt > 0L) remove("pending_restore_replace_at")
            }.apply()

            // Catat di log bila ada penjualan yang totalnya tidak cocok dengan subtotal item.
            val tidakCocok = repository.rekonsiliasiPenjualanDitarik()
            if (tidakCocok > 0) Log.w("OnlineSync", "rekonsiliasi: $tidakCocok penjualan totalnya tidak cocok dengan jumlah subtotal itemnya (periksa log Repository)")
            repository.purgeTombstones()
            HasilSync.Berhasil(didorong, ditarik)
        } catch (e: Exception) {
            HasilSync.Gagal(e.message ?: "Sinkronisasi gagal", galatSyncPermanen(e))
        }
    }

    /** Hapus semua dokumen awan akun ini; kembalikan Gagal bila parsial agar data lokal tidak terhapus dulu. */
    suspend fun hapusSemuaDataCloud(context: Context): HasilReset {
        if (!FirebaseKit.siap(context)) return HasilReset.BelumDikonfigurasi
        val uid = FirebaseKit.auth()?.currentUser?.uid ?: return HasilReset.BelumMasuk
        val fs = FirebaseKit.firestore() ?: return HasilReset.BelumDikonfigurasi
        return try {
            val resetMs = System.currentTimeMillis()
            val akar = fs.collection("users").document(uid)
            // Tulis resetAt sebelum menghapus koleksi agar reset parsial tetap idempoten bagi klien lain.
            akar.set(mapOf("resetAt" to resetMs), SetOptions.merge()).await()
            for (nama in listOf("obat", "penjualan", "penjualan_item", "kas", "pbf", "pbf_item", "pemasok")) {
                val docs = akar.collection(nama).get().await().documents
                for (potongan in docs.chunked(400)) {
                    val batch = fs.batch()
                    for (doc in potongan) batch.delete(doc.reference)
                    batch.commit().await()
                }
            }
            context.getSharedPreferences("apotek_prefs", Context.MODE_PRIVATE)
                .edit()
                .putLong("last_reset_seen_at", resetMs)
                .remove("pending_restore_replace_at")
                .remove("online_sync_synced_at_$uid")
                .apply()
            HasilReset.Berhasil
        } catch (e: Exception) {
            HasilReset.Gagal(e.message ?: "Gagal menghapus data awan")
        }
    }
}

/**
 * Penolakan checkout atomik karena stok di server tidak cukup atau obat
 * sudah dihapus di perangkat lain. Menyimpan snapshot stok server (bila ada)
 * supaya DB lokal bisa langsung diperbarui sebelum pesan galat tampil.
 */
class StokCloudException(
    pesan: String,
    val medicineId: Int,
    val cloudStock: Int? = null,
    val cloudUpdatedAt: Long? = null
) : IllegalStateException(pesan)

data class ItemCheckoutAtomik(val med: MedicineEntity, val qty: Int)

/**
 * Checkout atomik lintas 2+ perangkat via Firestore runTransaction:
 * baca stok server terbaru, tolak jika kurang/terhapus, lalu kurangi stok
 * dan tulis nota penjualan + item + kas dalam satu transaksi atomik dengan
 * cap waktu server (`syncedAt`).
 */
object OnlineCheckout {
    private const val TIMEOUT_MS = 12_000L

    suspend fun bayarAtomik(
        context: Context,
        itemsUnik: List<ItemCheckoutAtomik>,
        sale: SaleEntity,
        saleItems: List<Pair<SaleItemEntity, String>>,
        cash: CashEntryEntity,
        nowMs: Long
    ): Map<Int, Pair<Int, Long>>? {
        if (!FirebaseKit.siap(context)) return null
        val uid = FirebaseKit.auth()?.currentUser?.uid ?: return null
        val fs = FirebaseKit.firestore() ?: return null
        if (itemsUnik.isEmpty() || itemsUnik.any { it.med.remoteId.isBlank() }) return null

        val akar = fs.collection("users").document(uid)
        return try {
            withTimeout(TIMEOUT_MS) {
                fs.runTransaction { tx ->
                    data class RencanaObat(
                        val ref: DocumentReference,
                        val sudahAda: Boolean,
                        val medBaru: MedicineEntity
                    )

                    // Baca seluruh stok dulu sesuai syarat Firestore runTransaction.
                    val rencana = mutableListOf<RencanaObat>()
                    val hasil = mutableMapOf<Int, Pair<Int, Long>>()
                    for (item in itemsUnik) {
                        val ref = akar.collection("obat").document(item.med.remoteId)
                        val snap = tx.get(ref)
                        if (snap.exists()) {
                            if (snap.getBoolean("terhapus") == true) {
                                throw StokCloudException(
                                    tr(
                                        "Obat ${item.med.name} sudah dihapus di perangkat lain",
                                        "Medicine ${item.med.name} was deleted on another device"
                                    ),
                                    medicineId = item.med.id
                                )
                            }
                            val cloudStock = snap.getLong("stock") ?: 0L
                            val cloudUpdatedAt = snap.getLong("updatedAt") ?: 0L
                            val next = SyncLogic.hitungStokCheckoutAtomik(
                                stokCloud = cloudStock,
                                qty = item.qty,
                                nowMs = nowMs,
                                cloudUpdatedAt = cloudUpdatedAt
                            ) ?: throw StokCloudException(
                                tr(
                                    "Stok ${item.med.name} di server tinggal $cloudStock, tidak cukup untuk ${item.qty}",
                                    "Server stock for ${item.med.name} is only $cloudStock, not enough for ${item.qty}"
                                ),
                                medicineId = item.med.id,
                                cloudStock = cloudStock.coerceIn(0L, Int.MAX_VALUE.toLong()).toInt(),
                                cloudUpdatedAt = cloudUpdatedAt
                            )
                            rencana.add(
                                RencanaObat(
                                    ref = ref,
                                    sudahAda = true,
                                    medBaru = item.med.copy(stock = next.first, updatedAt = next.second)
                                )
                            )
                            hasil[item.med.id] = next
                        } else {
                            val next = SyncLogic.hitungStokCheckoutAtomik(
                                stokCloud = item.med.stock.toLong(),
                                qty = item.qty,
                                nowMs = nowMs,
                                cloudUpdatedAt = item.med.updatedAt
                            ) ?: throw StokCloudException(
                                tr(
                                    "Stok ${item.med.name} tidak cukup",
                                    "Not enough stock of ${item.med.name}"
                                ),
                                medicineId = item.med.id
                            )
                            rencana.add(
                                RencanaObat(
                                    ref = ref,
                                    sudahAda = false,
                                    medBaru = item.med.copy(stock = next.first, updatedAt = next.second)
                                )
                            )
                            hasil[item.med.id] = next
                        }
                    }

                    // Tulis seluruh mutasi setelah fase baca selesai.
                    for (r in rencana) {
                        if (r.sudahAda) {
                            tx.update(
                                r.ref,
                                mapOf(
                                    "stock" to r.medBaru.stock.toLong(),
                                    "updatedAt" to r.medBaru.updatedAt,
                                    "syncedAt" to FieldValue.serverTimestamp()
                                )
                            )
                        } else {
                            val payload = SyncLogic.obatKePeta(r.medBaru).toMutableMap().apply {
                                put("syncedAt", FieldValue.serverTimestamp())
                            }
                            tx.set(r.ref, payload)
                        }
                    }

                    val salePayload = SyncLogic.penjualanKePeta(sale).toMutableMap().apply {
                        put("syncedAt", FieldValue.serverTimestamp())
                    }
                    tx.set(akar.collection("penjualan").document(sale.remoteId), salePayload)

                    for ((saleItem, medRemoteId) in saleItems) {
                        val itemPayload = SyncLogic.itemJualKePeta(saleItem, sale.remoteId, medRemoteId)
                            .toMutableMap()
                            .apply { put("syncedAt", FieldValue.serverTimestamp()) }
                        tx.set(akar.collection("penjualan_item").document(saleItem.remoteId), itemPayload)
                    }

                    val cashPayload = SyncLogic.kasKePeta(cash).toMutableMap().apply {
                        put("syncedAt", FieldValue.serverTimestamp())
                    }
                    tx.set(akar.collection("kas").document(cash.remoteId), cashPayload)

                    hasil
                }.await()
            }
        } catch (e: TimeoutCancellationException) {
            Log.w("OnlineCheckout", "Transaksi atomik timeout (${TIMEOUT_MS}ms), lanjut jalur offline Room")
            null
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            val stokErr = e as? StokCloudException ?: e.cause as? StokCloudException
            if (stokErr != null) throw stokErr
            val kode = (e as? FirebaseFirestoreException)?.code?.name
            if (SyncLogic.bolehFallbackOfflineCheckout(kode, timeout = false)) {
                Log.w("OnlineCheckout", "Offline/jaringan ($kode), lanjut jalur offline Room")
            } else {
                Log.e("OnlineCheckout", "Gagal transaksi atomik ($kode): ${e.message}, lanjut jalur offline Room")
            }
            null
        }
    }
}

/** Sync berkala di latar belakang; diam bila belum dikonfigurasi/masuk. */

class SyncWorker(context: Context, params: WorkerParameters) :
    CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        if (!FirebaseKit.siap(applicationContext)) return Result.success()
        if (FirebaseKit.auth()?.currentUser == null) return Result.success()
        if (!DatabaseProvider.isInitialized()) DatabaseProvider.init(applicationContext)
        val repository = Repository()
        return when (val hasil = SyncManager(repository).sinkronSekarang(applicationContext)) {
            is HasilSync.Berhasil -> {
                applicationContext
                    .getSharedPreferences("apotek_prefs", Context.MODE_PRIVATE)
                    .edit()
                    .putLong("online_sync_terakhir", System.currentTimeMillis())
                    .apply()
                Result.success()
            }
            is HasilSync.Gagal -> if (hasil.permanen) Result.failure() else Result.retry()
            else -> Result.success()
        }
    }
}

/** Jadwalkan sync berkala 6 jam sekali (hanya berjalan saat ada jaringan). */
fun jadwalkanSyncBerkala(context: Context) {
    val syarat = Constraints.Builder()
        .setRequiredNetworkType(NetworkType.CONNECTED)
        .build()
    val permintaan = PeriodicWorkRequestBuilder<SyncWorker>(6, TimeUnit.HOURS)
        .setConstraints(syarat)
        .build()
    WorkManager.getInstance(context).enqueueUniquePeriodicWork(
        "apotek-sync",
        ExistingPeriodicWorkPolicy.KEEP,
        permintaan
    )
}
