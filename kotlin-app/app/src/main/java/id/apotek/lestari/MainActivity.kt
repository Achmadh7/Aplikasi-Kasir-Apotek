package id.apotek.lestari

import android.app.Activity
import android.content.Context
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.core.view.WindowCompat
import androidx.compose.foundation.background
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.border
import androidx.compose.foundation.Image
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Backup
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.CloudDone
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.CloudSync
import androidx.compose.material.icons.filled.DarkMode
import androidx.compose.material.icons.filled.DeleteForever
import androidx.compose.material.icons.filled.ErrorOutline
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.Leaderboard
import androidx.compose.material.icons.filled.LightMode
import androidx.compose.material.icons.filled.LocalPharmacy
import androidx.compose.material.icons.filled.LocalShipping
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Logout
import androidx.compose.material.icons.filled.Medication
import androidx.compose.material.icons.filled.MoreHoriz
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material.icons.filled.PointOfSale
import androidx.compose.material.icons.filled.ReceiptLong
import androidx.compose.material.icons.filled.Store
import androidx.compose.material.icons.filled.TrendingUp
import androidx.compose.material.icons.outlined.AccountBalanceWallet
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Medication
import androidx.compose.material.icons.outlined.MoreHoriz
import androidx.compose.material.icons.outlined.PointOfSale
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.core.view.drawToBitmap
import androidx.compose.material3.*
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.calculateWindowSizeClass
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.navigation.NavBackStackEntry
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import id.apotek.lestari.data.FirebaseKit
import id.apotek.lestari.data.HasilReset
import id.apotek.lestari.data.HasilSync
import id.apotek.lestari.data.PREF_AUTO_BACKUP_NAMA_TERAKHIR
import id.apotek.lestari.data.PREF_AUTO_BACKUP_TERAKHIR
import id.apotek.lestari.data.Repository
import id.apotek.lestari.data.SyncManager
import id.apotek.lestari.data.jadwalkanBackupOtomatis
import id.apotek.lestari.data.jadwalkanSyncBerkala
import id.apotek.lestari.data.local.DatabaseProvider
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import kotlinx.coroutines.launch
import kotlinx.coroutines.delay
import kotlinx.coroutines.Job
import androidx.room.InvalidationTracker
import id.apotek.lestari.ui.rememberLogoBitmap
import id.apotek.lestari.ui.screens.*
import id.apotek.lestari.ui.theme.*

@OptIn(ExperimentalMaterial3WindowSizeClassApi::class)
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        DatabaseProvider.init(applicationContext)
        setContent {
            // Pilihan tema (Gelap/Terang) tersimpan di SharedPreferences,
            // dibaca sekali saat aplikasi dibuka.
            val prefs = remember { getSharedPreferences("apotek_prefs", Context.MODE_PRIVATE) }
            var isDark by remember { mutableStateOf(prefs.getBoolean("dark_theme", true)) }
            // Status bar icons stay light above the permanent top strip; navigation bar follows isDark.
            val activity = LocalContext.current as Activity
            SideEffect {
                WindowCompat.getInsetsController(activity.window, activity.window.decorView).apply {
                    isAppearanceLightStatusBars = false
                    isAppearanceLightNavigationBars = !isDark
                }
            }
            // Bahasa aplikasi (id/en) — tersimpan seperti tema, dan disalin
            // ke AppLang.code yang dibaca tr() di semua layar.
            var appLang by remember { mutableStateOf(prefs.getString("app_language", "id") ?: "id") }
            AppLang.code = appLang
            // Tangkap bitmap layar lama sebelum theme/bahasa berubah lalu pudarkan 300ms; fallback instan jika gagal.
            val rootView = LocalView.current
            var gambarLama by remember { mutableStateOf<ImageBitmap?>(null) }
            val alphaLama by animateFloatAsState(
                targetValue = if (gambarLama == null) 1f else 0f,
                animationSpec = tween(300), label = "memudar tema/bahasa"
            )
            LaunchedEffect(gambarLama) {
                if (gambarLama != null) {
                    delay(300)
                    gambarLama = null
                }
            }
            fun tangkapLalu(aksi: () -> Unit) {
                if (gambarLama != null) return // sedang memudar — abaikan
                gambarLama = runCatching { rootView.drawToBitmap().asImageBitmap() }.getOrNull()
                aksi()
            }
            // Kelas lebar jendela (HP/tablet, portrait/landscape) untuk layout adaptif.
            val windowSizeClass = calculateWindowSizeClass(this)
            CompositionLocalProvider(LocalWindowWidthClass provides windowSizeClass.widthSizeClass) {
                ApotikLestariTheme(darkTheme = isDark) {
                    Box(Modifier.fillMaxSize()) {
                        ApotekApp(
                            isDark = isDark,
                            onToggleTheme = {
                                tangkapLalu {
                                    val next = !isDark
                                    isDark = next
                                    prefs.edit().putBoolean("dark_theme", next).apply()
                                }
                            },
                            appLang = appLang,
                            onLanguageChange = { next ->
                                tangkapLalu {
                                    appLang = next
                                    prefs.edit().putString("app_language", next).apply()
                                }
                            }
                        )
                        // Bitmap layar lama di atas segalanya, memudar 300ms.
                        gambarLama?.let { bmp ->
                            Image(
                                bitmap = bmp,
                                contentDescription = null,
                                contentScale = ContentScale.FillBounds,
                                modifier = Modifier.fillMaxSize().alpha(alphaLama)
                            )
                        }
                    }
                }
            }
        }
    }
}

enum class StatusSync { NONAKTIF, BELUM_MASUK, PROSES, BERHASIL, GAGAL }

data class TabDef(
    val route: String,
    val label: String,
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
    val iconOutlined: androidx.compose.ui.graphics.vector.ImageVector
)
// Tab bar bawah: 5 tab (Kasir tab biasa, bukan FAB melayang). Tiap tab punya
// ikon garis (outlined, saat tidak aktif) dan ikon terisi (filled, saat aktif).
val TABS = listOf(
    TabDef("beranda", "Beranda", Icons.Default.Home, Icons.Outlined.Home),
    TabDef("stok", "Stok", Icons.Default.Medication, Icons.Outlined.Medication),
    TabDef("kasir", "Kasir", Icons.Default.PointOfSale, Icons.Outlined.PointOfSale),
    TabDef("keuangan", "Keuangan", Icons.Default.AccountBalanceWallet, Icons.Outlined.AccountBalanceWallet),
    TabDef("lainnya", "Lainnya", Icons.Default.MoreHoriz, Icons.Outlined.MoreHoriz)
)

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun ApotekApp(isDark: Boolean, onToggleTheme: () -> Unit, appLang: String, onLanguageChange: (String) -> Unit) {
    val nav = rememberNavController()
    val backStack by nav.currentBackStackEntryAsState()
    val current = backStack?.destination?.route ?: "beranda"
    val appScope = rememberCoroutineScope()
    // Online sync layer is active only when google-services.json configures Firebase.
    val context = LocalContext.current
    val onlinePrefs = remember { context.getSharedPreferences("apotek_prefs", Context.MODE_PRIVATE) }
    val repoOnline = remember { Repository() }
    val onlineSiap = remember { FirebaseKit.siap(context) }
    var emailOnline by remember { mutableStateOf(if (onlineSiap) FirebaseKit.emailMasuk() else null) }
    var lewatiLogin by rememberSaveable { mutableStateOf(false) }
    var statusSync by remember {
        mutableStateOf(
            // Mulai dengan BELUM_MASUK (bukan BERHASIL/PROSES) agar guard sync pertama tidak terblokir.
            when {
                !onlineSiap -> StatusSync.NONAKTIF
                else -> StatusSync.BELUM_MASUK
            }
        )
    }
    var syncTerakhir by remember { mutableLongStateOf(onlinePrefs.getLong("online_sync_terakhir", 0L)) }
    var sibukOnline by remember { mutableStateOf(false) }
    // True hanya untuk login Google pada sesi aktif ini guna membedakan badge dari auto-sync startup.
    var baruSajaMasuk by remember { mutableStateOf(false) }
    // Tampilkan badge singkat untuk sync berhasil; galat tetap memakai snackbar agar pesan terbaca penuh.
    var tampilLencanaSync by remember { mutableStateOf(false) }
    // Increment nonce setiap kali badge ditampilkan agar timer 2,6 detik ter-reset saat sync berulang.
    var lencanaSyncKey by remember { mutableIntStateOf(0) }
    LaunchedEffect(lencanaSyncKey) {
        if (tampilLencanaSync) {
            delay(2600)
            tampilLencanaSync = false
        }
    }
    var pesanOnline by remember { mutableStateOf<String?>(null) }
    var pesanStatus by remember { mutableStateOf<String?>(null) }
    var tampilInfoOnline by remember { mutableStateOf(false) }
    var tampilKonfirmasiKeluar by remember { mutableStateOf(false) }
    var tampilKonfirmasiReset by remember { mutableStateOf(false) }
    var sibukReset by remember { mutableStateOf(false) }
    var emailGantiAkunLama by remember { mutableStateOf<String?>(null) }
    var sibukGantiAkun by remember { mutableStateOf(false) }
    val snackbarHostState = remember { SnackbarHostState() }
    val perluLogin = onlineSiap && emailOnline == null && !lewatiLogin

    // senyap = true menonaktifkan badge dan snackbar agar sync latar tidak mengganggu.
    var antreSyncBerikutnya by remember { mutableStateOf(false) }
    var antreSyncSenyap by remember { mutableStateOf(true) }
    fun jalankanSync(senyap: Boolean = false) {
        if (!onlineSiap || emailOnline == null) return
        if (statusSync == StatusSync.PROSES) {
            antreSyncBerikutnya = true
            if (!senyap) antreSyncSenyap = false
            return
        }
        antreSyncBerikutnya = false
        statusSync = StatusSync.PROSES
        appScope.launch {
            when (val h = SyncManager(repoOnline).sinkronSekarang(context)) {
                is HasilSync.Berhasil -> {
                    statusSync = StatusSync.BERHASIL
                    syncTerakhir = System.currentTimeMillis()
                    onlinePrefs.edit().putLong("online_sync_terakhir", syncTerakhir).apply()
                    if (!senyap) { tampilLencanaSync = true; lencanaSyncKey++ }
                }
                is HasilSync.Gagal -> {
                    statusSync = StatusSync.GAGAL
                    if (!senyap) pesanStatus = h.pesan
                }
                HasilSync.BelumMasuk -> statusSync = StatusSync.BELUM_MASUK
                HasilSync.BelumDikonfigurasi -> statusSync = StatusSync.NONAKTIF
            }
            if (
                antreSyncBerikutnya &&
                emailGantiAkunLama == null &&
                statusSync != StatusSync.BELUM_MASUK &&
                statusSync != StatusSync.NONAKTIF
            ) {
                val senyapBerikutnya = antreSyncSenyap
                antreSyncBerikutnya = false
                antreSyncSenyap = true
                if (!senyapBerikutnya || repoOnline.adaDataKotor()) {
                    jalankanSync(senyap = senyapBerikutnya)
                }
            }
        }
    }

    // Hapus data awan dulu sebelum mengosongkan Room agar sync berikutnya tidak menurunkan ulang data lama.
    fun aksiResetSemua() {
        appScope.launch {
            sibukReset = true
            try {
                if (onlineSiap && emailOnline != null) {
                    val h = SyncManager(repoOnline).hapusSemuaDataCloud(context)
                    if (h is HasilReset.Gagal) {
                        pesanStatus = tr("Gagal menghapus data awan: ", "Failed to delete cloud data: ") + h.pesan
                        return@launch
                    }
                }
                repoOnline.hapusSemuaDataLokal()
                val resetUid = FirebaseKit.auth()?.currentUser?.uid
                onlinePrefs.edit()
                    .remove("online_sync_terakhir")
                    .remove("pending_restore_replace_at")
                    .apply {
                        if (resetUid != null) {
                            remove("online_sync_synced_at_$resetUid")
                        }
                    }
                    .remove("last_backup_at")
                    .remove("last_backup_name")
                    .remove(PREF_AUTO_BACKUP_TERAKHIR)
                    .remove(PREF_AUTO_BACKUP_NAMA_TERAKHIR)
                    .apply()
                syncTerakhir = 0L
                tampilKonfirmasiReset = false
                pesanStatus = tr("Semua data dihapus. Mulai dari nol.", "All data deleted. Starting from zero.")
            } finally {
                sibukReset = false
            }
        }
    }

    fun aksiSinkronTap() {
        when {
            !onlineSiap -> tampilInfoOnline = true
            emailOnline != null -> jalankanSync()
            else -> lewatiLogin = false
        }
    }

    fun aksiMasukGoogle() {
        appScope.launch {
            sibukOnline = true
            pesanOnline = null
            try {
                emailOnline = FirebaseKit.masukDenganGoogle(context)
                baruSajaMasuk = true
                lewatiLogin = false
            } catch (e: Exception) {
                pesanOnline = e.message ?: tr("Gagal masuk dengan Google", "Google sign-in failed")
            } finally {
                sibukOnline = false
            }
        }
    }

    LaunchedEffect(emailOnline) {
        // Tegaskan jadwal auto-backup lokal setiap app dibuka, terlepas dari status akun.
        jadwalkanBackupOtomatis(context)
        if (emailOnline != null) {
            val emailSebelumnya = onlinePrefs.getString("online_email_terakhir", null)
            val gantiAkunBeda = emailSebelumnya != null && emailSebelumnya != emailOnline
            if (gantiAkunBeda && repoOnline.adaDataLokal()) {
                // Tahan sync saat ganti akun sampai pengguna memilih reset atau gabung data lokal.
                emailGantiAkunLama = emailSebelumnya
            } else {
                if (emailSebelumnya != emailOnline) {
                    if (emailSebelumnya == null) repoOnline.tandaiSemuaKotor()
                    onlinePrefs.edit().putString("online_email_terakhir", emailOnline).apply()
                }
                jadwalkanSyncBerkala(context)
                val bersuara = baruSajaMasuk
                baruSajaMasuk = false
                jalankanSync(senyap = !bersuara)
            }
        } else if (onlineSiap) {
            emailGantiAkunLama = null
            statusSync = StatusSync.BELUM_MASUK
        }
    }

    // Pantau perubahan Room untuk memicu auto-sync ~5 detik setelah mutasi lokal saat sudah login.
    DisposableEffect(emailOnline) {
        if (!onlineSiap || emailOnline == null) {
            onDispose { }
        } else {
            var tunda: Job? = null
            val pengamat = object : InvalidationTracker.Observer(
                "medicines", "sales", "sale_items", "cash_entries", "purchases", "purchase_items", "suppliers"
            ) {
                override fun onInvalidated(tables: Set<String>) {
                    tunda?.cancel()
                    tunda = appScope.launch {
                        delay(5000)
                        // Jalankan sync latar hanya jika ada baris kotor agar pull sync tidak memicu echo.
                        if (emailGantiAkunLama == null && repoOnline.adaDataKotor()) jalankanSync(senyap = true)
                    }
                }
            }
            DatabaseProvider.db.invalidationTracker.addObserver(pengamat)
            onDispose {
                tunda?.cancel()
                DatabaseProvider.db.invalidationTracker.removeObserver(pengamat)
            }
        }
    }
    LaunchedEffect(pesanStatus) {
        pesanStatus?.let {
            snackbarHostState.showSnackbar(it)
            pesanStatus = null
        }
    }
    // Nonce memastikan navigasi berulang dari Pengingat dengan query obat yang sama tetap memicu filter Stok.
    var stokCariAwal by rememberSaveable { mutableStateOf("") }
    var stokCariNonce by rememberSaveable { mutableIntStateOf(0) }
    // Sub-menu yang ditumpuk di atas tab (dari Beranda/Lainnya) — dipakai
    // logika Kembali di goToTab dan penyama durasi transisi NavHost.
    val subRoutes = listOf("laba", "pengingat", "riwayat", "backup", "terlaris", "tentang", "pbf", "pemasok", "tutupBuku")
    fun tabPosition(route: String): Int = when (route) {
        "beranda" -> 0
        "stok" -> 1
        "kasir" -> 2
        "keuangan" -> 3
        else -> 4 // Lainnya + sub-menunya
    }
    fun goToTab(route: String) {
        // Gunakan popBackStack saat kembali ke tab induk dari sub-halaman agar memainkan transisi mundur.
        if (current in subRoutes && nav.popBackStack(route, false)) return
        // Pertahankan SavedStateRegistry tiap tab (mis. keranjang Kasir) lewat saveState/restoreState.
        nav.navigate(route) {
            popUpTo("beranda") { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
    }
    val density = LocalDensity.current
    if (perluLogin) {
        LayarLogin(
            googleSiap = FirebaseKit.googleSiap(context),
            sibuk = sibukOnline,
            pesan = pesanOnline,
            onGoogle = { aksiMasukGoogle() },
            onLewati = { lewatiLogin = true }
        )
    } else {
    Box(Modifier.fillMaxSize()) {
    Scaffold(
        snackbarHost = { SnackbarHost(snackbarHostState) },
        bottomBar = {
            if (current != "tentang") {
                ShortNavigationBar(
                    arrangement = ShortNavigationBarArrangement.EqualWeight,
                    containerColor = MaterialTheme.colorScheme.surfaceContainerLow
                ) {
                    TABS.forEach { tab ->
                        val selected = when (tab.route) {
                            "beranda" -> current == "beranda"
                            "stok" -> current == "stok"
                            "kasir" -> current == "kasir"
                            "keuangan" -> current == "keuangan"
                            else -> current == "lainnya" || current in listOf("laba", "pengingat", "riwayat", "backup", "terlaris", "tentang", "pbf", "pemasok", "tutupBuku")
                        }
                        ShortNavigationBarItem(
                            selected = selected,
                            onClick = { goToTab(tab.route) },
                            icon = {
                                Icon(
                                    if (selected) tab.icon else tab.iconOutlined,
                                    contentDescription = tab.label,
                                )
                            },
                            label = {
                                Text(
                                    when (tab.route) {
                                        "beranda" -> tr("Beranda", "Home")
                                        "stok" -> tr("Stok", "Stock")
                                        "kasir" -> tr("Kasir", "Cashier")
                                        "keuangan" -> tr("Keuangan", "Finance")
                                        else -> tr("Lainnya", "More")
                                    }
                                )
                            }
                        )
                    }
                }
            }
        }
    ) { padding ->
        // Lebar konten dibatasi ~840.dp dan dipusatkan di layar lebar (tablet/landscape),
        // supaya daftar tidak merentang dari ujung ke ujung. Navigasi bawah tetap selebar layar.
        Box(modifier = Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            // Transisi horizontal shared-axis 30dp (300ms); arah antar tab dihitung dinamis dari urutan tab.
            val geserSumbuX = with(density) { 30.dp.toPx().toInt() }
            val subEnter: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition = { slideInHorizontally(tween(300, easing = FastOutSlowInEasing)) { geserSumbuX } + fadeIn(tween(300)) }
            val subExit: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition = { slideOutHorizontally(tween(300, easing = FastOutSlowInEasing)) { -geserSumbuX } + fadeOut(tween(300)) }
            val subPopEnter: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition = { slideInHorizontally(tween(300, easing = FastOutSlowInEasing)) { -geserSumbuX } + fadeIn(tween(300)) }
            val subPopExit: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition = { slideOutHorizontally(tween(300, easing = FastOutSlowInEasing)) { geserSumbuX } + fadeOut(tween(300)) }
            // Hitung arah slide langsung dari initialState/targetState (state luar bisa basi saat tombol kembali).
            val tabMasuk: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition = { slideInHorizontally(tween(300, easing = FastOutSlowInEasing)) { if (tabPosition(targetState.destination.route ?: "") >= tabPosition(initialState.destination.route ?: "")) geserSumbuX else -geserSumbuX } + fadeIn(tween(300)) }
            val tabKeluar: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition = { slideOutHorizontally(tween(300, easing = FastOutSlowInEasing)) { if (tabPosition(targetState.destination.route ?: "") >= tabPosition(initialState.destination.route ?: "")) -geserSumbuX else geserSumbuX } + fadeOut(tween(300)) }
            val diSubAtauLainnya = { route: String? -> route == "lainnya" || route in subRoutes }
            val subMasuk: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition = { if (diSubAtauLainnya(initialState.destination.route)) subEnter() else tabMasuk() }
            val subKeluar: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition = { if (diSubAtauLainnya(targetState.destination.route)) subExit() else tabKeluar() }
            val subPopMasuk: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition = { if (diSubAtauLainnya(initialState.destination.route)) subPopEnter() else tabMasuk() }
            val subPopKeluar: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition = { if (diSubAtauLainnya(targetState.destination.route)) subPopExit() else tabKeluar() }
            val lainnyaMasuk: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition = { if (initialState.destination.route in subRoutes) subPopEnter() else tabMasuk() }
            val lainnyaKeluar: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition = { if (targetState.destination.route in subRoutes) subExit() else tabKeluar() }
            val lainnyaPopMasuk: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition = { if (initialState.destination.route in subRoutes) subPopEnter() else tabMasuk() }
            val lainnyaPopKeluar: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition = { if (targetState.destination.route in subRoutes) subPopExit() else tabKeluar() }
            NavHost(
                navController = nav,
                startDestination = "beranda",
                enterTransition = tabMasuk,
                exitTransition = tabKeluar,
                popEnterTransition = tabMasuk,
                popExitTransition = tabKeluar,
                modifier = Modifier.fillMaxHeight().widthIn(max = 840.dp).fillMaxWidth()
            ) {
                composable("beranda") { BerandaScreen(onGoStok = { goToTab("stok") }, onGoPengingat = { goToTab("pengingat") }, onGoLaba = { goToTab("laba") }, onGoRiwayat = { goToTab("riwayat") }, statusSync = statusSync, onSyncTap = { aksiSinkronTap() }) }
                composable("kasir") { KasirScreen() }
                composable("stok") { StokScreen(cariAwal = stokCariAwal, cariNonce = stokCariNonce) }
                composable("keuangan") { KeuanganScreen() }
                // Sub-menu Lainnya memakai navigate() biasa (bukan goToTab) agar tombol Kembali kembali ke Lainnya.
                composable("lainnya", enterTransition = lainnyaMasuk, exitTransition = lainnyaKeluar, popEnterTransition = lainnyaPopMasuk, popExitTransition = lainnyaPopKeluar) { LainnyaScreen(onGo = { route -> nav.navigate(route) { launchSingleTop = true } }, isDark = isDark, onToggleTheme = onToggleTheme, appLang = appLang, onLanguageChange = onLanguageChange, onlineSiap = onlineSiap, emailOnline = emailOnline, statusSync = statusSync, syncTerakhir = syncTerakhir, onSinkronTap = { aksiSinkronTap() }, onKeluarTap = { tampilKonfirmasiKeluar = true }, onResetTap = { tampilKonfirmasiReset = true }) }
                composable("laba", enterTransition = subMasuk, exitTransition = subKeluar, popEnterTransition = subPopMasuk, popExitTransition = subPopKeluar) { LabaScreen() }
                composable("pengingat", enterTransition = subMasuk, exitTransition = subKeluar, popEnterTransition = subPopMasuk, popExitTransition = subPopKeluar) { PengingatScreen(onGoStok = { nama -> stokCariAwal = nama; stokCariNonce++; goToTab("stok") }, onGoPbf = { goToTab("pbf") }) }
                composable("riwayat", enterTransition = subMasuk, exitTransition = subKeluar, popEnterTransition = subPopMasuk, popExitTransition = subPopKeluar) { RiwayatScreen() }
                composable("backup", enterTransition = subMasuk, exitTransition = subKeluar, popEnterTransition = subPopMasuk, popExitTransition = subPopKeluar) { BackupScreen() }
                composable("terlaris", enterTransition = subMasuk, exitTransition = subKeluar, popEnterTransition = subPopMasuk, popExitTransition = subPopKeluar) { ObatTerlarisScreen() }
                composable("pbf", enterTransition = subMasuk, exitTransition = subKeluar, popEnterTransition = subPopMasuk, popExitTransition = subPopKeluar) { PbfScreen() }
                composable("pemasok", enterTransition = subMasuk, exitTransition = subKeluar, popEnterTransition = subPopMasuk, popExitTransition = subPopKeluar) { PemasokScreen() }
                composable("tentang", enterTransition = subMasuk, exitTransition = subKeluar, popEnterTransition = subPopMasuk, popExitTransition = subPopKeluar) { TentangScreen(onBack = { nav.popBackStack() }) }
                composable("tutupBuku", enterTransition = subMasuk, exitTransition = subKeluar, popEnterTransition = subPopMasuk, popExitTransition = subPopKeluar) { TutupBukuScreen(onMintaSync = { jalankanSync() }) }
            }
        }
    }
    // Strip status bar eksplisit untuk batas visual edge-to-edge Android 15+.
    Box(
        Modifier
            .align(Alignment.TopCenter)
            .fillMaxWidth()
            .windowInsetsTopHeight(WindowInsets.statusBars)
            .background(WarnaHeaderN2)
    )
    // Badge sync harus menjadi anak langsung Box root agar Alignment.TopCenter berlaku.
    AnimatedVisibility(
        visible = tampilLencanaSync,
        enter = slideInVertically(tween(300)) { -it } + fadeIn(tween(300)),
        exit = slideOutVertically(tween(250)) { -it } + fadeOut(tween(250)),
        modifier = Modifier
            .align(Alignment.TopCenter)
            .statusBarsPadding()
            .padding(top = 10.dp)
    ) {
        Surface(
            shape = RoundedCornerShape(50),
            color = WarnaHeaderN2,
            border = BorderStroke(1.dp, Color.White.copy(alpha = 0.14f)),
            shadowElevation = 6.dp
        ) {
            Row(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 9.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    Icons.Default.CloudDone,
                    contentDescription = null,
                    tint = ForestMint,
                    modifier = Modifier.size(18.dp)
                )
                Spacer(Modifier.width(8.dp))
                Text(
                    tr("Tersinkron", "Synced"),
                    color = Color.White,
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
    if (tampilInfoOnline) {
        AlertDialog(
            onDismissRequest = { tampilInfoOnline = false },
            title = { Text(tr("Mode Online", "Online Mode")) },
            text = {
                Text(
                    tr(
                        "Build ini belum dikonfigurasi untuk Mode Online, jadi aplikasi berjalan lokal sepenuhnya di HP ini. Mode Online aktif setelah proyek Firebase disiapkan dan file google-services.json masuk ke repo.",
                        "This build is not configured for Online Mode yet, so the app runs fully locally on this phone. Online Mode activates once a Firebase project is set up and google-services.json is added to the repo."
                    )
                )
            },
            confirmButton = {
                TextButton(onClick = { tampilInfoOnline = false }) { Text(tr("Mengerti", "Got it")) }
            }
        )
    }
    if (tampilKonfirmasiKeluar) {
        AlertDialog(
            onDismissRequest = { tampilKonfirmasiKeluar = false },
            title = { Text(tr("Keluar Akun?", "Sign Out?")) },
            text = {
                Text(
                    tr(
                        "Data di HP ini tidak berubah dan tidak terhapus. Sinkronisasi berhenti sampai kamu masuk lagi.",
                        "Data on this phone stays unchanged and is not deleted. Syncing stops until you sign in again."
                    )
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        tampilKonfirmasiKeluar = false
                        FirebaseKit.keluar()
                        emailOnline = null
                        lewatiLogin = false
                    }
                ) { Text(tr("Keluar", "Sign Out"), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = {
                TextButton(onClick = { tampilKonfirmasiKeluar = false }) { Text(tr("Batal", "Cancel")) }
            }
        )
    }

if (tampilKonfirmasiReset) {
        AlertDialog(
            onDismissRequest = { if (!sibukReset) tampilKonfirmasiReset = false },
            title = { Text(tr("Reset Semua Data?", "Reset All Data?")) },
            text = {
                Text(
                    if (emailOnline != null) tr(
                        "Semua data obat, penjualan, kas, dan Faktur PBF di HP ini DAN salinan awannya untuk akun " + emailOnline + " akan dihapus permanen. Aplikasi mulai dari kosong. Ini tidak bisa dibatalkan, buat Backup dulu bila masih ada yang dibutuhkan.",
                        "All medicine, sales, cash, and PBF invoice data on this phone AND its cloud copy for account " + emailOnline + " will be permanently deleted. The app starts empty. This cannot be undone, make a Backup first if anything is still needed."
                    ) else tr(
                        "Semua data obat, penjualan, kas, dan Faktur PBF di HP ini akan dihapus permanen dan aplikasi mulai dari kosong. Ini tidak bisa dibatalkan, buat Backup dulu bila masih ada yang dibutuhkan. (Mode tamu: bila nanti masuk ke akun yang sudah punya data, data akun itu akan turun lagi.)",
                        "All medicine, sales, cash, and PBF invoice data on this phone will be permanently deleted and the app starts empty. This cannot be undone, make a Backup first if anything is still needed. (Guest mode: signing in later to an account that already has data will bring that data back down.)"
                    )
                )
            },
            confirmButton = {
                TextButton(onClick = { aksiResetSemua() }, enabled = !sibukReset) {
                    Text(if (sibukReset) tr("Menghapus…", "Deleting…") else tr("Ya", "Yes"), color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = {
                TextButton(onClick = { tampilKonfirmasiReset = false }, enabled = !sibukReset) { Text(tr("Tidak", "No")) }
            }
        )
    }
    if (emailGantiAkunLama != null && emailOnline != null) {
        val akunLama = emailGantiAkunLama
        val akunBaru = emailOnline
        AlertDialog(
            onDismissRequest = { /* wajib pilih agar data akun lama tidak salah terunggah */ },
            title = { Text(tr("Ganti Akun Google", "Switch Google Account")) },
            text = {
                Text(
                    tr(
                        "HP ini masih menyimpan data lokal dari akun $akunLama. Anda sekarang masuk sebagai $akunBaru.\n\nPilih \"Kosongkan & Tarik Data Baru\" (disarankan) agar data akun lama tidak menyalin ke akun baru, atau \"Gabungkan\" jika memang ingin memindahkan data ke akun baru.",
                        "This phone still holds local data from $akunLama. You are now signed in as $akunBaru.\n\nChoose \"Clear & Pull New\" (recommended) so previous account data is not uploaded to the new account, or \"Merge\" if you intentionally want to move local data."
                    )
                )
            },
            confirmButton = {
                TextButton(
                    enabled = !sibukGantiAkun,
                    onClick = {
                        appScope.launch {
                            sibukGantiAkun = true
                            try {
                                repoOnline.hapusSemuaDataLokal()
                                val uidBaru = FirebaseKit.auth()?.currentUser?.uid
                                onlinePrefs.edit()
                                    .putString("online_email_terakhir", akunBaru)
                                    .remove("online_sync_terakhir")
                                    .remove("pending_restore_replace_at")
                                    .remove("last_reset_seen_at")
                                    .apply {
                                        if (uidBaru != null) {
                                            remove("online_sync_synced_at_$uidBaru")
                                        }
                                    }
                                    .apply()
                                syncTerakhir = 0L
                                emailGantiAkunLama = null
                                baruSajaMasuk = false
                                jadwalkanSyncBerkala(context)
                                jalankanSync(senyap = false)
                            } finally {
                                sibukGantiAkun = false
                            }
                        }
                    }
                ) {
                    Text(
                        if (sibukGantiAkun) tr("Memproses…", "Processing…")
                        else tr("Kosongkan & Tarik Data Baru", "Clear & Pull New")
                    )
                }
            },
            dismissButton = {
                TextButton(
                    enabled = !sibukGantiAkun,
                    onClick = {
                        appScope.launch {
                            sibukGantiAkun = true
                            try {
                                repoOnline.tandaiSemuaKotor()
                                onlinePrefs.edit().putString("online_email_terakhir", akunBaru).apply()
                                emailGantiAkunLama = null
                                baruSajaMasuk = false
                                jadwalkanSyncBerkala(context)
                                jalankanSync(senyap = false)
                            } finally {
                                sibukGantiAkun = false
                            }
                        }
                    }
                ) { Text(tr("Gabungkan", "Merge")) }
            }
        )
    }
    }
    }
}


private data class LainnyaTile(
    val route: String,
    val label: String,
    val sub: String,
    val icon: androidx.compose.ui.graphics.vector.ImageVector
)

@Composable
private fun BarisGrupLainnya(
    ikon: androidx.compose.ui.graphics.vector.ImageVector,
    judul: String,
    sub: String?,
    warnaIkon: Color? = null,
    warnaKotak: Color? = null,
    onClick: (() -> Unit)? = null,
    trailing: @Composable () -> Unit = { Icon(Icons.Default.ChevronRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant) }
) {
    Row(
        Modifier.fillMaxWidth().then(if (onClick != null) Modifier.clickable { onClick() } else Modifier).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        val kotakIkon = warnaKotak ?: if (warnaIkon != null) MaterialTheme.colorScheme.errorContainer else MaterialTheme.colorScheme.primaryContainer
        val tintIkon = if (warnaKotak != null) Color.White else if (warnaIkon != null) MaterialTheme.colorScheme.onErrorContainer else MaterialTheme.colorScheme.onPrimaryContainer
        Surface(color = kotakIkon, shape = RoundedCornerShape(12.dp), modifier = Modifier.size(40.dp)) {
            AnimatedContent(
                targetState = ikon,
                transitionSpec = { fadeIn(tween(250)) togetherWith fadeOut(tween(250)) },
                label = "ikonBarisLainnya"
            ) { ikonAnim ->
                Icon(ikonAnim, null, tint = tintIkon, modifier = Modifier.padding(8.dp).fillMaxSize())
            }
        }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text(judul, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Medium)
            AnimatedContent(
                targetState = sub,
                transitionSpec = { fadeIn(tween(250)) togetherWith fadeOut(tween(250)) },
                label = "subBarisLainnya"
            ) { subAnim ->
                if (subAnim != null) {
                    Text(subAnim, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        trailing()
    }
}

@Composable
private fun PemisahGrup() {
    HorizontalDivider(
        color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f),
        modifier = Modifier.padding(start = 68.dp, end = 16.dp)
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LainnyaScreen(
    onGo: (String) -> Unit,
    isDark: Boolean,
    onToggleTheme: () -> Unit,
    appLang: String,
    onLanguageChange: (String) -> Unit,
    onlineSiap: Boolean,
    emailOnline: String?,
    statusSync: StatusSync,
    syncTerakhir: Long,
    onSinkronTap: () -> Unit,
    onKeluarTap: () -> Unit,
    onResetTap: () -> Unit
) {
    Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 16.dp)) {
        KartuHeaderPremium(tr("Lainnya", "More"))
        Spacer(Modifier.height(SpaceM))
        // Status Mode Online/Offline (kartu info)
        val subStatus = when {
            emailOnline != null -> emailOnline + "\n" + (
                if (syncTerakhir > 0) {
                    tr("Sinkron terakhir: ", "Last sync: ") +
                        SimpleDateFormat("d MMM yyyy, HH.mm", Locale("id", "ID")).apply { timeZone = JAKARTA_TZ }.format(Date(syncTerakhir))
                } else {
                    tr("Belum pernah sinkron", "Never synced")
                }
                )
            onlineSiap -> tr("Mode tamu: data hanya tersimpan di HP ini", "Guest mode: data is only stored on this phone")
            else -> tr("Aplikasi berjalan lokal sepenuhnya di HP ini", "The app runs fully locally on this phone")
        }
        val kotakStatus = if (emailOnline != null) ForestStatusOnline else ForestStatusOffline
        val tiles = listOf(
            LainnyaTile("laba", tr("Laba", "Profit"), tr("Laba & margin", "Profit & margins"), Icons.Default.TrendingUp),
            LainnyaTile("terlaris", tr("Terlaris", "Best Sellers"), tr("Peringkat penjualan", "Sales ranking"), Icons.Default.Leaderboard),
            LainnyaTile("pengingat", tr("Pengingat", "Reminders"), tr("Stok & tagihan", "Stock & bills"), Icons.Default.NotificationsActive),
            LainnyaTile("riwayat", tr("Riwayat", "History"), tr("Semua penjualan", "All sales"), Icons.Default.ReceiptLong),
            LainnyaTile("tutupBuku", tr("Tutup Buku", "Close Books"), tr("Kunci bulan lalu", "Lock past months"), Icons.Default.Lock),
            LainnyaTile("pbf", tr("Faktur PBF", "PBF Invoices"), tr("Pembelian distributor", "Distributor purchases"), Icons.Default.LocalShipping),
            LainnyaTile("pemasok", tr("Supplier", "Suppliers"), tr("Daftar PBF", "PBF list"), Icons.Default.Store),
            LainnyaTile("backup", tr("Backup", "Backup"), tr("Cadangkan data", "Back up data"), Icons.Default.Backup)
        )
        Text(
            tr("Menu", "Menu"),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(start = 4.dp, bottom = 8.dp)
        )
        ExpressiveCard(modifier = Modifier.fillMaxWidth(), containerColor = MaterialTheme.colorScheme.surfaceContainer) {
            Column(Modifier.padding(vertical = 4.dp)) {
                tiles.forEachIndexed { idx, tile ->
                    if (idx > 0) PemisahGrup()
                    BarisGrupLainnya(tile.icon, tile.label, tile.sub, onClick = { onGo(tile.route) })
                }
            }
        }
        Spacer(Modifier.height(SpaceM))
        Text(
            tr("Akun", "Account"),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(start = 4.dp, bottom = 8.dp)
        )
        ExpressiveCard(modifier = Modifier.fillMaxWidth(), containerColor = MaterialTheme.colorScheme.surfaceContainer) {
            Column(Modifier.padding(vertical = 4.dp)) {
                BarisGrupLainnya(
                    if (emailOnline != null) Icons.Default.CloudDone else Icons.Default.CloudOff,
                    if (emailOnline != null) tr("Mode Online", "Online Mode") else tr("Mode Offline", "Offline Mode"),
                    subStatus,
                    warnaKotak = kotakStatus,
                    trailing = { }
                )
                PemisahGrup()
                BarisGrupLainnya(
                    Icons.Default.CloudSync,
                    tr("Sinkronisasi", "Sync"),
                    when {
                        statusSync == StatusSync.PROSES -> tr("Sedang menyinkron\u2026", "Syncing\u2026")
                        emailOnline != null -> tr("Ketuk untuk sinkron sekarang", "Tap to sync now")
                        onlineSiap -> tr("Masuk untuk mengaktifkan cadangan awan", "Sign in to enable cloud backup")
                        else -> tr("Belum dikonfigurasi", "Not configured")
                    },
                    onClick = { onSinkronTap() },
                    trailing = {
                        if (statusSync == StatusSync.PROSES) {
                            CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
                        } else {
                            Icon(Icons.Default.ChevronRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                )
                if (emailOnline != null) {
                    PemisahGrup()
                    BarisGrupLainnya(
                        Icons.Default.Logout,
                        tr("Keluar Akun", "Sign Out"),
                        emailOnline,
                        warnaIkon = MaterialTheme.colorScheme.error,
                        onClick = { onKeluarTap() }
                    )
                }
            }
        }
        Spacer(Modifier.height(SpaceM))
        Text(
            tr("Pengaturan", "Settings"),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(start = 4.dp, bottom = 8.dp)
        )
        ExpressiveCard(modifier = Modifier.fillMaxWidth(), containerColor = MaterialTheme.colorScheme.surfaceContainer) {
            Column(Modifier.padding(vertical = 4.dp)) {
                BarisGrupLainnya(
                    if (isDark) Icons.Default.DarkMode else Icons.Default.LightMode,
                    tr("Mode Gelap", "Dark Mode"),
                    if (isDark) tr("Aktif", "On") else tr("Nonaktif", "Off"),
                    trailing = { Switch(checked = isDark, onCheckedChange = { onToggleTheme() }) }
                )
                PemisahGrup()
                BarisGrupLainnya(
                    Icons.Default.Language,
                    tr("Bahasa", "Language"),
                    if (appLang == "en") "English" else "Bahasa Indonesia",
                    onClick = { onLanguageChange(if (appLang == "en") "id" else "en") }
                )
            }
        }
        Spacer(Modifier.height(SpaceM))
        Text(
            tr("Tentang", "About"),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = FontWeight.SemiBold,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(start = 4.dp, bottom = 8.dp)
        )
        ExpressiveCard(modifier = Modifier.fillMaxWidth(), containerColor = MaterialTheme.colorScheme.surfaceContainer) {
            Column(Modifier.padding(vertical = 4.dp)) {
                BarisGrupLainnya(
                    Icons.Default.Info,
                    tr("Tentang Aplikasi", "About App"),
                    tr("Versi ${BuildConfig.VERSION_NAME} • Info aplikasi", "Version ${BuildConfig.VERSION_NAME} • App info"),
                    onClick = { onGo("tentang") }
                )
            }
        }
        Spacer(Modifier.height(SpaceM))
        // Zona berbahaya paling bawah: Reset Semua Data (opsi B).
        ListItem(
            headlineContent = { Text(tr("Reset Semua Data", "Reset All Data"), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.error) },
            supportingContent = { Text(tr("Hapus data di HP ini dan di awan, mulai dari nol", "Delete data on this phone and in the cloud, start from zero")) },
            leadingContent = {
                Surface(color = MaterialTheme.colorScheme.errorContainer, shape = CircleShape) {
                    Icon(Icons.Default.DeleteForever, null, tint = MaterialTheme.colorScheme.onErrorContainer, modifier = Modifier.padding(10.dp).size(22.dp))
                }
            },
            colors = ListItemDefaults.colors(containerColor = Color.Transparent),
            modifier = Modifier.clickable { onResetTap() }
        )
    }
}

private data class LoginPillar(
    val id: String,
    val label: String,
    val title: String,
    val desc: String
)

private val LoginEaseOut = CubicBezierEasing(0.23f, 1f, 0.32f, 1f)

internal fun salamWaktuWib(hourOfDay: Int): String = when (hourOfDay) {
    in 4..10 -> tr("Selamat pagi.", "Good morning.")
    in 11..14 -> tr("Selamat siang.", "Good afternoon.")
    in 15..17 -> tr("Selamat sore.", "Good afternoon.")
    else -> tr("Selamat malam.", "Good evening.")
}

// Gerbang login Google Mode Online (Horizon Prism Sheet adaptif Terang/Gelap).
@Composable
fun LayarLogin(
    googleSiap: Boolean,
    sibuk: Boolean,
    pesan: String?,
    onGoogle: () -> Unit,
    onLewati: () -> Unit
) {
    val context = LocalContext.current
    val isDark = LocalIsDarkTheme.current
    val density = LocalDensity.current

    val reduceMotion = remember(context) {
        runCatching {
            Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        }.getOrDefault(false)
    }

    var entered by remember { mutableStateOf(reduceMotion) }
    LaunchedEffect(reduceMotion) { entered = true }

    var nowMillis by remember { mutableStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(15_000L)
            nowMillis = System.currentTimeMillis()
        }
    }

    val wibCal = remember(nowMillis) {
        Calendar.getInstance(JAKARTA_TZ).apply { timeInMillis = nowMillis }
    }
    val clockLabel = remember(nowMillis) {
        SimpleDateFormat("HH:mm", Locale.US).apply { timeZone = JAKARTA_TZ }.format(Date(nowMillis)) + " WIB"
    }
    val greeting = salamWaktuWib(wibCal.get(Calendar.HOUR_OF_DAY))

    val pillars = listOf(
        LoginPillar(
            id = "kasir",
            label = tr("Kasir", "Cashier"),
            title = tr("Transaksi cepat & struk Bluetooth", "Fast checkout & Bluetooth receipts"),
            desc = tr(
                "Tunai, QRIS, Transfer langsung cetak thermal 58/80mm dan simpan riwayat harian.",
                "Cash, QRIS, and Transfer with 58/80mm thermal printing and daily history."
            )
        ),
        LoginPillar(
            id = "stok",
            label = tr("Stok & ED", "Stock & Exp"),
            title = tr("Pantau stok menipis & batas ED", "Track low stock & expiry dates"),
            desc = tr(
                "Peringatan otomatis obat hampir habis serta kedaluwarsa 30 hari sebelumnya.",
                "Automatic alerts for low-stock medicines and items expiring within 30 days."
            )
        ),
        LoginPillar(
            id = "pbf",
            label = tr("PBF & Laba", "PBF & Profit"),
            title = tr("Faktur PBF, arus kas, dan laba bersih", "PBF invoices, cash flow & net profit"),
            desc = tr(
                "Kelola faktur tunai/kredit supplier, tutup buku bulanan, dan ekspor Excel.",
                "Manage cash or credit supplier invoices, monthly closing, and Excel exports."
            )
        )
    )
    var selectedPillarIdx by rememberSaveable { mutableStateOf(0) }
    val activePillar = pillars[selectedPillarIdx.coerceIn(0, pillars.lastIndex)]

    val horizonScale by animateFloatAsState(
        targetValue = if (entered) 1f else 0f,
        animationSpec = if (reduceMotion) tween(0) else tween(420, easing = LoginEaseOut),
        label = "horizonLine"
    )
    val sheetProgress by animateFloatAsState(
        targetValue = if (entered) 1f else 0f,
        animationSpec = if (reduceMotion) tween(0) else expressiveSpring(),
        label = "sheetRise"
    )
    val errorShakeX = remember { Animatable(0f) }
    LaunchedEffect(pesan, reduceMotion) {
        if (pesan != null && !reduceMotion) {
            errorShakeX.snapTo(0f)
            for (target in listOf(-4f, 3f, -1.5f, 0f)) {
                errorShakeX.animateTo(target, tween(55, easing = LoginEaseOut))
            }
        } else {
            errorShakeX.snapTo(0f)
        }
    }

    // Token warna terverifikasi WCAG AA untuk sheet Mode Terang & Mode Gelap.
    val canopyBrush = Brush.verticalGradient(listOf(Color(0xFF091713), Color(0xFF112822)))
    val wrapBg = if (isDark) Color(0xFF0E1714) else Color(0xFFEFF4F1)
    val sheetBg = if (isDark) Color(0xFF17231F) else Color(0xFFFAFDFB)
    val sheetBorder = if (isDark) Color(0x2E6EE7B7) else Color(0xFFCBD7D0)
    val tabsBg = if (isDark) Color(0xFF0F1C18) else Color(0xFFEEF5F1)
    val tabsBorder = if (isDark) Color(0x246EE7B7) else Color(0xFFDCE5DF)
    val tabInactive = if (isDark) Color(0xFFB3D8CA) else Color(0xFF45524C)
    val tabActiveBg = if (isDark) Color(0xFF20352E) else Color.White
    val tabActiveInk = if (isDark) Color(0xFFECFDF5) else Color(0xFF112822)
    val pillarBg = if (isDark) Color(0xFF13221D) else Color(0xFFF2F7F4)
    val pillarBorder = if (isDark) Color(0x246EE7B7) else Color(0xFFDCE5DF)
    val sheetInk = if (isDark) Color(0xFFECFDF5) else Color(0xFF112822)
    val sheetMuted = if (isDark) Color(0xFFB3D8CA) else Color(0xFF45524C)
    val dividerColor = if (isDark) Color(0x336EE7B7) else Color(0xFFDCE5DF)
    val metaBorder = if (isDark) Color(0x246EE7B7) else Color(0xFFE5ECE8)
    val metaInk = if (isDark) Color(0xFFCBE7DC) else Color(0xFF3F4E48)
    val metaIcon = if (isDark) ForestMint else Color(0xFF15803D)
    val ctaBg = if (isDark) Color(0xFF34D399) else Color(0xFF15803D)
    val ctaInk = if (isDark) ForestOnAccent else Color.White
    val secBg = if (isDark) Color.Transparent else Color.White
    val secBorder = if (isDark) Color(0x73A7F3D0) else Color(0xFFB7C9BF)
    val secInk = if (isDark) ForestMintSoft else Color(0xFF142E27)
    val errBg = if (isDark) Color(0xFF3B1518) else Color(0xFFFEF2F2)
    val errBorder = if (isDark) Color(0x61FECACA) else Color(0xFFFECACA)
    val errInk = if (isDark) Color(0xFFFECACA) else Color(0xFF991B1B)

    val googleInteraction = remember { MutableInteractionSource() }
    val googlePressed by googleInteraction.collectIsPressedAsState()
    val googleScale by animateFloatAsState(
        targetValue = if (googlePressed && !reduceMotion) 0.97f else 1f,
        animationSpec = tween(120, easing = LoginEaseOut),
        label = "googlePress"
    )

    val guestInteraction = remember { MutableInteractionSource() }
    val guestPressed by guestInteraction.collectIsPressedAsState()
    val guestScale by animateFloatAsState(
        targetValue = if (guestPressed && !reduceMotion) 0.97f else 1f,
        animationSpec = tween(120, easing = LoginEaseOut),
        label = "guestPress"
    )

    Column(
        Modifier
            .fillMaxSize()
            .background(wrapBg)
            .verticalScroll(rememberScrollState())
    ) {
        // Kanopi botani gelap di bagian atas (tanpa subjudul sync) + garis aksen zamrud.
        Box(
            Modifier
                .fillMaxWidth()
                .background(canopyBrush)
        ) {
            Column(
                Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .padding(horizontal = 20.dp)
                    .padding(top = 16.dp, bottom = 44.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Column(Modifier.fillMaxWidth().widthIn(max = 420.dp)) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .padding(bottom = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                            val logoGate = rememberLogoBitmap()
                            Box(
                                Modifier
                                    .size(42.dp)
                                    .border(1.dp, Color.White.copy(alpha = 0.24f), RoundedCornerShape(11.dp))
                                    .clip(RoundedCornerShape(11.dp))
                                    .background(Color.White),
                                contentAlignment = Alignment.Center
                            ) {
                                if (logoGate != null) {
                                    Image(
                                        logoGate,
                                        tr("Logo Apotek Lestari", "Apotek Lestari Logo"),
                                        contentScale = ContentScale.Fit,
                                        modifier = Modifier.padding(3.dp).fillMaxSize()
                                    )
                                } else {
                                    Icon(
                                        Icons.Default.LocalPharmacy,
                                        null,
                                        tint = ForestHeroLightStart,
                                        modifier = Modifier.padding(8.dp).fillMaxSize()
                                    )
                                }
                            }
                            Spacer(Modifier.width(10.dp))
                            Column {
                                Text(
                                    "Apotek Lestari",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = Color.White
                                )
                                Text(
                                    tr("Kasir & Inventori Obat", "Pharmacy Cashier & Inventory"),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color(0xFFB7DDD0)
                                )
                            }
                        }
                        Spacer(Modifier.width(8.dp))
                        Text(
                            clockLabel,
                            style = MaterialTheme.typography.labelMedium,
                            fontFamily = FontFamily.Monospace,
                            fontWeight = FontWeight.SemiBold,
                            color = Color(0xFF4ADE80)
                        )
                    }

                    HorizontalDivider(color = Color(0x732E6253))
                    Spacer(Modifier.height(22.dp))

                    Text(
                        "$greeting\n${tr("Siap melayani kasir.", "Ready for cashier shift.")}",
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.ExtraBold,
                        lineHeight = 30.sp,
                        letterSpacing = (-0.5).sp,
                        color = Color.White
                    )
                }
            }

            // Garis aksen zamrud tergambar dari tengah ke tepi sekali saat masuk.
            Box(
                Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .height(2.dp)
                    .graphicsLayer { scaleX = horizonScale }
                    .background(
                        Brush.horizontalGradient(
                            0.04f to Color.Transparent,
                            0.50f to Color(0xFF34D399),
                            0.96f to Color.Transparent
                        )
                    )
            )
        }

        // Lembar aksi yang menumpang halus di batas kanopi gelap.
        Box(
            Modifier
                .fillMaxWidth()
                .offset(y = (-20).dp)
                .padding(horizontal = 14.dp)
                .navigationBarsPadding()
                .padding(bottom = 16.dp),
            contentAlignment = Alignment.TopCenter
        ) {
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .widthIn(max = 420.dp)
                    .graphicsLayer {
                        translationY = (1f - sheetProgress) * with(density) { 18.dp.toPx() }
                        alpha = 0.72f + 0.28f * sheetProgress
                    },
                shape = RoundedCornerShape(24.dp),
                color = sheetBg,
                border = BorderStroke(1.dp, sheetBorder),
                shadowElevation = if (isDark) 0.dp else 6.dp
            ) {
                Column(Modifier.padding(horizontal = 16.dp, vertical = 18.dp)) {
                    // Tab 3 modul operasional (Kasir, Stok & ED, PBF & Laba).
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                        color = tabsBg,
                        border = BorderStroke(1.dp, tabsBorder)
                    ) {
                        Row(
                            Modifier
                                .fillMaxWidth()
                                .padding(4.dp),
                            horizontalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            pillars.forEachIndexed { idx, pillar ->
                                val isSelected = idx == selectedPillarIdx
                                Box(
                                    Modifier
                                        .weight(1f)
                                        .heightIn(min = 44.dp)
                                        .clip(RoundedCornerShape(9.dp))
                                        .background(if (isSelected) tabActiveBg else Color.Transparent)
                                        .semantics { selected = isSelected }
                                        .clickable(role = Role.Tab) { selectedPillarIdx = idx }
                                        .padding(horizontal = 6.dp, vertical = 8.dp),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(
                                        pillar.label,
                                        style = MaterialTheme.typography.labelMedium,
                                        fontWeight = FontWeight.Bold,
                                        color = if (isSelected) tabActiveInk else tabInactive,
                                        maxLines = 1
                                    )
                                }
                            }
                        }
                    }

                    Spacer(Modifier.height(12.dp))

                    // Ringkasan modul aktif dengan crossfade halus dari opacity 0.65.
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(13.dp),
                        color = pillarBg,
                        border = BorderStroke(1.dp, pillarBorder)
                    ) {
                        AnimatedContent(
                            targetState = activePillar,
                            transitionSpec = {
                                if (reduceMotion) {
                                    fadeIn(tween(100)) togetherWith fadeOut(tween(80))
                                } else {
                                    (fadeIn(tween(170, easing = LoginEaseOut), initialAlpha = 0.65f) +
                                        slideInVertically(tween(170, easing = LoginEaseOut)) { it / 12 }) togetherWith
                                        fadeOut(tween(90))
                                }
                            },
                            label = "loginPillarContent"
                        ) { item ->
                            Column(
                                Modifier
                                    .fillMaxWidth()
                                    .heightIn(min = 76.dp)
                                    .padding(horizontal = 13.dp, vertical = 12.dp)
                            ) {
                                Text(
                                    item.title,
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.ExtraBold,
                                    color = sheetInk
                                )
                                Spacer(Modifier.height(3.dp))
                                Text(
                                    item.desc,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = sheetMuted,
                                    lineHeight = 18.sp
                                )
                            }
                        }
                    }

                    Spacer(Modifier.height(14.dp))
                    HorizontalDivider(color = metaBorder)
                    Spacer(Modifier.height(12.dp))

                    // Info ringkas akurat perilaku Android (sync antar HP akun sama + JSON/Excel).
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                Icons.Default.CloudDone,
                                contentDescription = null,
                                tint = metaIcon,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(Modifier.width(9.dp))
                            Text(
                                tr("Cadangan cloud & sinkron antar HP", "Cloud backup & sync across phones"),
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.Medium,
                                color = metaInk
                            )
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(
                                Icons.Default.Backup,
                                contentDescription = null,
                                tint = metaIcon,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(Modifier.width(9.dp))
                            Text(
                                tr("Mendukung cadangan JSON & ekspor Excel", "Supports JSON backup & Excel export"),
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.Medium,
                                color = metaInk
                            )
                        }
                    }

                    // Banner galat dengan animasi buka vertikal + ikon peringatan + TalkBack live region.
                    AnimatedVisibility(
                        visible = pesan != null,
                        enter = if (reduceMotion) fadeIn(tween(100)) else expandVertically(tween(200, easing = LoginEaseOut)) + fadeIn(tween(160)),
                        exit = if (reduceMotion) fadeOut(tween(80)) else shrinkVertically(tween(160, easing = LoginEaseOut)) + fadeOut(tween(120))
                    ) {
                        Column {
                            Spacer(Modifier.height(12.dp))
                            Surface(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .graphicsLayer { translationX = with(density) { errorShakeX.value.dp.toPx() } }
                                    .semantics { liveRegion = LiveRegionMode.Polite },
                                shape = RoundedCornerShape(12.dp),
                                color = errBg,
                                border = BorderStroke(1.dp, errBorder)
                            ) {
                                Row(
                                    Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.Top
                                ) {
                                    Icon(
                                        Icons.Default.ErrorOutline,
                                        contentDescription = tr("Peringatan", "Alert"),
                                        tint = errInk,
                                        modifier = Modifier.size(18.dp).padding(top = 1.dp)
                                    )
                                    Spacer(Modifier.width(8.dp))
                                    Text(
                                        pesan.orEmpty(),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = errInk,
                                        lineHeight = 18.sp
                                    )
                                }
                            }
                        }
                    }

                    Spacer(Modifier.height(16.dp))
                    HorizontalDivider(color = metaBorder)
                    Spacer(Modifier.height(14.dp))

                    // Blok tombol aksi login yang rapat dan ergonomis.
                    if (googleSiap) {
                        Button(
                            onClick = onGoogle,
                            enabled = !sibuk,
                            interactionSource = googleInteraction,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = ctaBg,
                                contentColor = ctaInk,
                                disabledContainerColor = ctaBg.copy(alpha = 0.68f),
                                disabledContentColor = ctaInk.copy(alpha = 0.85f)
                            ),
                            shape = RoundedCornerShape(14.dp),
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(52.dp)
                                .graphicsLayer {
                                    scaleX = googleScale
                                    scaleY = googleScale
                                }
                        ) {
                            if (sibuk) {
                                CircularProgressIndicator(
                                    Modifier.size(18.dp),
                                    strokeWidth = 2.dp,
                                    color = ctaInk
                                )
                            } else {
                                LogoGoogle(Modifier.size(20.dp))
                            }
                            Spacer(Modifier.width(10.dp))
                            Text(
                                if (sibuk) tr("Membuka Google...", "Opening Google...")
                                else tr("Masuk dengan Google", "Sign in with Google"),
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.Bold
                            )
                        }
                    } else {
                        Text(
                            tr("Masuk dengan Google belum tersedia di build ini.", "Google sign-in is not available in this build."),
                            style = MaterialTheme.typography.bodySmall,
                            color = sheetMuted,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.fillMaxWidth()
                        )
                    }

                    Spacer(Modifier.height(9.dp))
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                        HorizontalDivider(modifier = Modifier.weight(1f), color = dividerColor)
                        Text(
                            tr("atau", "or"),
                            style = MaterialTheme.typography.bodySmall,
                            color = sheetMuted,
                            modifier = Modifier.padding(horizontal = 10.dp)
                        )
                        HorizontalDivider(modifier = Modifier.weight(1f), color = dividerColor)
                    }
                    Spacer(Modifier.height(9.dp))

                    OutlinedButton(
                        onClick = onLewati,
                        enabled = !sibuk,
                        interactionSource = guestInteraction,
                        border = BorderStroke(1.dp, secBorder),
                        colors = ButtonDefaults.outlinedButtonColors(
                            containerColor = secBg,
                            contentColor = secInk
                        ),
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp)
                            .graphicsLayer {
                                scaleX = guestScale
                                scaleY = guestScale
                            }
                    ) {
                        Text(
                            tr("Lewati, pakai tanpa akun", "Skip, use without an account"),
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold
                        )
                    }

                    Spacer(Modifier.height(10.dp))
                    Text(
                        tr("Mode tamu: data hanya tersimpan di HP ini", "Guest mode: data is only stored on this phone"),
                        style = MaterialTheme.typography.bodySmall,
                        color = sheetMuted,
                        textAlign = TextAlign.Center,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }
        }
    }
}

// Logo "G" Google digambar dengan Canvas (empat warna resmi di atas cakram
// putih) — tanpa aset gambar tambahan.
@Composable
private fun LogoGoogle(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val r = size.minDimension / 2f
        val c = Offset(size.width / 2f, size.height / 2f)
        drawCircle(Color.White, r, c)
        val stroke = r * 0.5f
        val arcR = r * 0.6f
        val kiri = Offset(c.x - arcR, c.y - arcR)
        val uk = Size(arcR * 2f, arcR * 2f)
        drawArc(Color(0xFF4285F4), -50f, 100f, false, kiri, uk, style = Stroke(stroke, cap = StrokeCap.Butt))
        drawArc(Color(0xFFEA4335), -140f, 90f, false, kiri, uk, style = Stroke(stroke, cap = StrokeCap.Butt))
        drawArc(Color(0xFFFBBC05), 130f, 80f, false, kiri, uk, style = Stroke(stroke, cap = StrokeCap.Butt))
        drawArc(Color(0xFF34A853), 50f, 80f, false, kiri, uk, style = Stroke(stroke, cap = StrokeCap.Butt))
        drawRect(
            Color(0xFF4285F4),
            topLeft = Offset(c.x - stroke * 0.2f, c.y - stroke / 2f),
            size = Size(arcR + stroke * 0.2f, stroke)
        )
    }
}
