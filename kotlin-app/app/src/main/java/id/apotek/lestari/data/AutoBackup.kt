package id.apotek.lestari.data

import android.content.Context
import android.net.Uri
import android.provider.DocumentsContract
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.workDataOf
import androidx.work.WorkerParameters
import id.apotek.lestari.data.local.DatabaseProvider
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID
import java.util.concurrent.TimeUnit

/**
 * Backup otomatis JSON ke folder SAF lewat WorkManager menggunakan konfigurasi
 * di apotek_prefs; berjalan lokal tanpa memerlukan akun atau koneksi internet.
 */

const val PREF_AUTO_BACKUP_AKTIF = "auto_backup_aktif"
const val PREF_AUTO_BACKUP_FOLDER_URI = "auto_backup_folder_uri"
const val PREF_AUTO_BACKUP_FOLDER_NAMA = "auto_backup_folder_nama"
const val PREF_AUTO_BACKUP_FREKUENSI = "auto_backup_frekuensi"
const val PREF_AUTO_BACKUP_TERAKHIR = "auto_backup_terakhir"
const val PREF_AUTO_BACKUP_NAMA_TERAKHIR = "auto_backup_nama_terakhir"

const val AUTO_BACKUP_WORK_NAME = "apotek-autobackup"
const val AUTO_BACKUP_ONETIME_NAME = "apotek-autobackup-sekali"

enum class FrekuensiBackup {
    HARIAN, MINGGUAN;

    companion object {
        fun dariString(nilai: String?): FrekuensiBackup =
            if (nilai == "harian") HARIAN else MINGGUAN
    }

    fun keString(): String = if (this == HARIAN) "harian" else "mingguan"
}

data class PengaturanBackupOtomatis(
    val aktif: Boolean = false,
    val folderUri: String? = null,
    val folderNama: String = "",
    val frekuensi: FrekuensiBackup = FrekuensiBackup.MINGGUAN,
    val terakhir: Long = 0L,
    val namaTerakhir: String = ""
)

fun bacaPengaturanBackupOtomatis(context: Context): PengaturanBackupOtomatis {
    val prefs = context.getSharedPreferences("apotek_prefs", Context.MODE_PRIVATE)
    return PengaturanBackupOtomatis(
        aktif = prefs.getBoolean(PREF_AUTO_BACKUP_AKTIF, false),
        folderUri = prefs.getString(PREF_AUTO_BACKUP_FOLDER_URI, null),
        folderNama = prefs.getString(PREF_AUTO_BACKUP_FOLDER_NAMA, "") ?: "",
        frekuensi = FrekuensiBackup.dariString(prefs.getString(PREF_AUTO_BACKUP_FREKUENSI, null)),
        terakhir = prefs.getLong(PREF_AUTO_BACKUP_TERAKHIR, 0L),
        namaTerakhir = prefs.getString(PREF_AUTO_BACKUP_NAMA_TERAKHIR, "") ?: ""
    )
}

/** Nama file backup otomatis berstempel waktu WIB hingga milidetik agar tidak bertabrakan. */
fun namaFileBackupOtomatis(tanggal: Date = Date()): String =
    "backup-otomatis-" + SimpleDateFormat("yyyy-MM-dd-HHmmssSSS", Locale("id", "ID")).apply {
        timeZone = TimeZone.getTimeZone("Asia/Jakarta")
    }.format(tanggal) + ".json"

/** Hapus file *.tmp di folder backup yang lebih lama dari 1 jam. */
private fun sapuTmpLama(context: Context, folderUri: Uri) {
    val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(
        folderUri, DocumentsContract.getTreeDocumentId(folderUri)
    )
    val jamLalu = System.currentTimeMillis() - 3_600_000L
    context.contentResolver.query(
        childrenUri,
        arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_LAST_MODIFIED
        ), null, null, null
    )?.use { cursor ->
        val idIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
        val nameIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
        val modIdx = cursor.getColumnIndex(DocumentsContract.Document.COLUMN_LAST_MODIFIED)
        while (cursor.moveToNext()) {
            val name = cursor.getString(nameIdx) ?: continue
            if (!name.endsWith(".tmp")) continue
            if (modIdx >= 0 && cursor.getLong(modIdx) > jamLalu) continue
            val docUri = DocumentsContract.buildDocumentUriUsingTree(folderUri, cursor.getString(idIdx))
            runCatching { DocumentsContract.deleteDocument(context.contentResolver, docUri) }
        }
    }
}

/** Jadwalkan atau batalkan backup otomatis berkala sesuai konfigurasi tersimpan. */
fun jadwalkanBackupOtomatis(context: Context) {
    val pengaturan = bacaPengaturanBackupOtomatis(context)
    val workManager = WorkManager.getInstance(context)
    if (!pengaturan.aktif || pengaturan.folderUri.isNullOrBlank()) {
        workManager.cancelUniqueWork(AUTO_BACKUP_WORK_NAME)
        return
    }
    val intervalHari = if (pengaturan.frekuensi == FrekuensiBackup.HARIAN) 1L else 7L
    val permintaan = PeriodicWorkRequestBuilder<AutoBackupWorker>(intervalHari, TimeUnit.DAYS).build()
    workManager.enqueueUniquePeriodicWork(
        AUTO_BACKUP_WORK_NAME,
        ExistingPeriodicWorkPolicy.UPDATE,
        permintaan
    )
}

/** Jalankan backup sekali sekarang dan kembalikan UUID WorkRequest untuk pemantauan status. */
fun jalankanBackupOtomatisSekali(context: Context): UUID {
    // Tandai pekerjaan sekali agar doWork() membedakannya dari jadwal berkala.
    val permintaan = OneTimeWorkRequestBuilder<AutoBackupWorker>()
        .setInputData(workDataOf("sekali" to true))
        .build()
    WorkManager.getInstance(context).enqueueUniqueWork(
        AUTO_BACKUP_ONETIME_NAME,
        ExistingWorkPolicy.KEEP,
        permintaan
    )
    return permintaan.id
}

class AutoBackupWorker(context: Context, params: WorkerParameters) :
    CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        val prefs = applicationContext.getSharedPreferences("apotek_prefs", Context.MODE_PRIVATE)
        val folderUriString = prefs.getString(PREF_AUTO_BACKUP_FOLDER_URI, null)
            ?: return Result.success() // belum ada folder = tidak ada yang dikerjakan
        val folderUri = Uri.parse(folderUriString)
        // Abaikan pekerjaan berkala jika auto-backup sudah dimatikan, kecuali pekerjaan sekali.
        if (!inputData.getBoolean("sekali", false) &&
            !prefs.getBoolean(PREF_AUTO_BACKUP_AKTIF, false)) return Result.success()
        runCatching { sapuTmpLama(applicationContext, folderUri) }
        if (!DatabaseProvider.isInitialized()) DatabaseProvider.init(applicationContext)
        val hasil = Repository().exportBackup()
        if (hasil !is ApiResult.Success) return Result.retry()
        return try {
            val nama = namaFileBackupOtomatis()
            // Tulis ke file sementara lalu rename agar kegagalan tulis tidak meninggalkan file rusak.
            val tempUri = DocumentsContract.createDocument(
                applicationContext.contentResolver, folderUri, "application/json", "$nama.tmp"
            ) ?: return Result.retry()
            val tulisOk = try {
                applicationContext.contentResolver.openOutputStream(tempUri)?.use {
                    it.write(hasil.data.toByteArray(Charsets.UTF_8))
                } != null
            } catch (e: Exception) {
                false
            }
            if (!tulisOk) {
                runCatching { DocumentsContract.deleteDocument(applicationContext.contentResolver, tempUri) }
                return Result.retry()
            }
            val finalUri = try {
                DocumentsContract.renameDocument(applicationContext.contentResolver, tempUri, nama)
            } catch (e: Exception) {
                null
            }
            if (finalUri == null) {
                runCatching { DocumentsContract.deleteDocument(applicationContext.contentResolver, tempUri) }
                return Result.retry()
            }
            val stamp = System.currentTimeMillis()
            prefs.edit()
                .putLong(PREF_AUTO_BACKUP_TERAKHIR, stamp)
                .putString(PREF_AUTO_BACKUP_NAMA_TERAKHIR, nama)
                .putLong("last_backup_at", stamp)
                .putString("last_backup_name", nama)
                .apply()
            Result.success()
        } catch (e: SecurityException) {
            // Izin folder dicabut pengguna — retry tidak akan menolong.
            Result.failure()
        } catch (e: Exception) {
            Result.retry()
        }
    }
}
