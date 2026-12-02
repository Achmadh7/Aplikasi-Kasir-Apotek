@file:OptIn(ExperimentalMaterial3WindowSizeClassApi::class, ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)

package id.apotek.lestari.ui.screens

import android.content.res.Configuration
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalance
import androidx.compose.material.icons.filled.ArrowBackIosNew
import androidx.compose.material.icons.filled.Cancel
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Money
import androidx.compose.material.icons.filled.QrCode
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Sort
import androidx.compose.material.icons.filled.Tonality
import androidx.compose.material.icons.filled.Warning
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.animateIntAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.material3.*
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.material3.windowsizeclass.WindowWidthSizeClass
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.util.lerp
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.sp
import id.apotek.lestari.data.*
import id.apotek.lestari.ui.theme.*
import java.util.Date

// Berkas bersama ui.screens: konstanta, helper, dan komponen kecil lintas layar.

val repo = Repository()


val CATEGORIES = listOf("Umum","Obat Bebas","Obat Bebas Terbatas","Obat Keras","Antibiotik","Vitamin","Pereda Nyeri","Obat Batuk & Flu","Pencernaan","Kulit","Mata","Lainnya")


val UNITS = listOf("Strip","Botol","Vial","Ampul","Box","Tablet","Kapsul","Tube","Drop","Sachet","Pcs")


// WindowWidthSizeClass dari MainActivity untuk layout adaptif lintas layar.
val LocalWindowWidthClass = compositionLocalOf { WindowWidthSizeClass.Compact }


/** Jumlah kolom grid adaptif menurut kelas lebar jendela. */
@Composable
fun adaptiveColumns(compact: Int, medium: Int, expanded: Int): Int = when (LocalWindowWidthClass.current) {
    WindowWidthSizeClass.Medium -> medium
    WindowWidthSizeClass.Expanded -> expanded
    else -> compact
}


/** Lebar maksimal bottom sheet: selebar layar di HP potret, 360dp di HP lanskap, 640dp di tablet. */
@Composable
fun adaptiveSheetMaxWidth() = when {
    // Tablet: layar lebar (Expanded) atau tablet potret (Medium + potret).
    LocalWindowWidthClass.current == WindowWidthSizeClass.Expanded -> 640.dp
    LocalWindowWidthClass.current == WindowWidthSizeClass.Medium &&
        LocalConfiguration.current.orientation != Configuration.ORIENTATION_LANDSCAPE -> 640.dp
    // HP potret memakai 640dp (selebar layar) karena 360dp terlalu sempit.
    LocalWindowWidthClass.current == WindowWidthSizeClass.Compact &&
        LocalConfiguration.current.orientation != Configuration.ORIENTATION_LANDSCAPE -> 640.dp
    // HP lanskap: tetap 360dp supaya tidak terlalu lebar.
    else -> 360.dp
}


/** Warna status bar & lencana sinkron (Forest Emerald gelap). */
val WarnaHeaderN2 = ForestHeroLightStart

@Composable
fun KartuHeaderPremium(
    judul: String,
    onBack: (() -> Unit)? = null
) {
    val brush = forestHeroBrush()
    Box(
        modifier = Modifier
            .fillMaxWidth()
            .defaultMinSize(minHeight = 48.dp)
            .background(brush, RoundedCornerShape(RadiusHeader))
            .padding(horizontal = 16.dp, vertical = 12.dp)
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (onBack != null) {
                Surface(
                    color = Color.White.copy(alpha = 0.12f),
                    shape = RoundedCornerShape(RadiusSmall),
                    border = BorderStroke(1.dp, Color.White.copy(alpha = 0.22f)),
                    modifier = Modifier.size(44.dp).clickable { onBack() }
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(Icons.Default.ArrowBackIosNew, tr("Kembali", "Back"), tint = Color.White, modifier = Modifier.size(16.dp))
                    }
                }
                Spacer(Modifier.width(12.dp))
            }
            Text(
                judul,
                style = MaterialTheme.typography.titleMedium,
                fontSize = 16.sp,
                fontWeight = FontWeight.SemiBold,
                color = Color.White,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}




/** Animasi hitung naik angka saat komposisi pertama muncul. */
@Composable
fun AnimatedAmount(value: Int, style: TextStyle, color: Color, maxLines: Int = Int.MAX_VALUE, overflow: TextOverflow = TextOverflow.Clip, format: (Int) -> String = { formatIDR(it) }) {
    // Biarkan format sebagai parameter terakhir agar pemanggil trailing lambda (LabaScreen) tetap valid.
    var shown by remember { mutableStateOf(0) }
    val animated by animateIntAsState(
        targetValue = shown,
        animationSpec = tween(durationMillis = 800, easing = FastOutSlowInEasing),
        label = "amount"
    )
    LaunchedEffect(value) { shown = value }
    Text(format(animated), color = color, style = style, fontWeight = FontWeight.SemiBold, maxLines = maxLines, overflow = overflow)
}

/** Overload Long untuk agregasi Rupiah yang bisa melampaui Int.MAX_VALUE tanpa truncation. */
@Composable
fun AnimatedAmount(value: Long, style: TextStyle, color: Color, maxLines: Int = Int.MAX_VALUE, overflow: TextOverflow = TextOverflow.Clip, format: (Long) -> String = { formatIDR(it) }) {
    var from by remember { mutableStateOf(0L) }
    var target by remember { mutableStateOf(0L) }
    val progress = remember { Animatable(1f) }
    LaunchedEffect(value) {
        from = if (progress.value >= 1f) target else (from + ((target - from).toDouble() * progress.value)).toLong()
        target = value
        progress.snapTo(0f)
        progress.animateTo(1f, tween(durationMillis = 800, easing = FastOutSlowInEasing))
    }
    val displayed = if (progress.value >= 1f) target else (from + ((target - from).toDouble() * progress.value)).toLong()
    Text(format(displayed), color = color, style = style, fontWeight = FontWeight.SemiBold, maxLines = maxLines, overflow = overflow)
}


@Composable
fun StepperButton(icon: ImageVector, description: String, onClick: () -> Unit) {
    IconButton(onClick = onClick, modifier = Modifier.size(48.dp)) {
        Icon(icon, description, modifier = Modifier.size(20.dp))
    }
}


/** Chip status pembayaran PBF (Cash / Kredit). */
@Composable
fun PurchasePaymentChip(paymentType: String) {
    val kredit = paymentType == "KREDIT"
    val fg = if (kredit) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.primary
    val icon = if (kredit) Icons.Default.Schedule else Icons.Default.Money
    Surface(
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        shape = RoundedCornerShape(RadiusSmall)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            Icon(icon, null, tint = fg, modifier = Modifier.size(15.dp))
            Text(
                if (kredit) tr("Kredit", "Credit") else tr("Tunai", "Cash"),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
                color = fg
            )
        }
    }
}


@Composable
fun SalePaymentChip(paymentMethod: String) {
    val icon = when (paymentMethod) {
        "QRIS" -> Icons.Default.QrCode
        "Transfer" -> Icons.Default.AccountBalance
        else -> Icons.Default.Money
    }
    val fg = MaterialTheme.colorScheme.primary
    Surface(
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        shape = RoundedCornerShape(RadiusSmall)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            Icon(icon, null, tint = fg, modifier = Modifier.size(15.dp))
            Text(
                paymentMethod,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
                color = fg
            )
        }
    }
}


/** Sisa hari menuju tanggal jatuh tempo berbasis tanggal WIB via tengah malam UTC. */
fun dueDaysLeft(dueDate: String): Long? {
    val due = utcMidnightMillis(dueDate) ?: return null
    val today = utcMidnightMillis(dayKeyID(Date())) ?: return null
    return (due - today) / 86_400_000L
}


/** Pilihan harga satuan di keranjang Kasir: "Ecer" (harga jual biasa) atau
 *  "Grosir" (harga jual grosir). FilterChip resmi Material 3. */
@Composable
fun PriceModeChip(label: String, selected: Boolean, onClick: () -> Unit) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        label = {
            Text(
                label,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal
            )
        }
    )
}


/** Ikon centang sukses pembayaran beranimasi yang menskalakan padding dan ketebalan garis sesuai ukuran. */
@Composable
fun AnimatedCheckmark(size: Dp = 56.dp) {
    var started by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { started = true }
    val circleScale by animateFloatAsState(
        targetValue = if (started) 1f else 0f,
        animationSpec = expressiveSpring(),
        label = "checkCircle"
    )
    val trim by animateFloatAsState(
        targetValue = if (started) 1f else 0f,
        animationSpec = tween(durationMillis = 350, delayMillis = 120, easing = FastOutSlowInEasing),
        label = "checkTrim"
    )
    val checkColor = MaterialTheme.colorScheme.primary
    val scaleF = size.value / 56f
    Surface(
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        shape = CircleShape,
        modifier = Modifier.size(size).graphicsLayer(scaleX = circleScale, scaleY = circleScale)
    ) {
        Canvas(Modifier.fillMaxSize().padding((14 * scaleF).dp)) {
            // this.size = ukuran kanvas (DrawScope); parameter `size: Dp`
            // menaungi nama itu, jadi harus ditulis eksplisit lewat this.
            val w = this.size.width
            val h = this.size.height
            val stroke = (7 * scaleF).dp.toPx()
            val t1 = (trim * 2f).coerceIn(0f, 1f)
            val t2 = (trim * 2f - 1f).coerceIn(0f, 1f)
            if (t1 > 0f) {
                drawLine(
                    checkColor,
                    Offset(0.22f * w, 0.52f * h),
                    Offset(lerp(0.22f, 0.45f, t1) * w, lerp(0.52f, 0.72f, t1) * h),
                    strokeWidth = stroke,
                    cap = StrokeCap.Round
                )
            }
            if (t2 > 0f) {
                drawLine(
                    checkColor,
                    Offset(0.45f * w, 0.72f * h),
                    Offset(lerp(0.45f, 0.80f, t2) * w, lerp(0.72f, 0.30f, t2) * h),
                    strokeWidth = stroke,
                    cap = StrokeCap.Round
                )
            }
        }
    }
}


val KasMasukBlue = ForestStatusOnline

@Composable
fun rememberResumeTrigger(): MutableIntState {
    val lifecycleOwner = LocalLifecycleOwner.current
    val resumeKey = remember { mutableIntStateOf(0) }
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) resumeKey.intValue++
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }
    return resumeKey
}

@Composable
fun LoadErrorContent(title: String, detail: String?, boldTitle: Boolean = true, onRetry: () -> Unit) {
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            title,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = if (boldTitle) FontWeight.Bold else FontWeight.Normal,
            color = MaterialTheme.colorScheme.error
        )
        Spacer(Modifier.height(SpaceS))
        Text(detail.orEmpty(), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(SpaceS))
        Button(onClick = onRetry) { Text(tr("Coba lagi", "Try again")) }
    }
}

@Composable
fun LoadErrorCard(
    title: String,
    detail: String?,
    boldTitle: Boolean = true,
    useExtraLargeShape: Boolean = true,
    onRetry: () -> Unit
) {
    ExpressiveCard(
        shape = if (useExtraLargeShape) MaterialTheme.shapes.extraLarge else RoundedCornerShape(RadiusCard),
        modifier = Modifier.fillMaxWidth()
    ) {
        Box(Modifier.padding(16.dp)) {
            LoadErrorContent(title = title, detail = detail, boldTitle = boldTitle, onRetry = onRetry)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppDatePickerDialog(
    state: DatePickerState,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit,
    onClear: (() -> Unit)? = null
) {
    DatePickerDialog(
        onDismissRequest = onDismiss,
        confirmButton = {
            TextButton(onClick = onConfirm) { Text("OK") }
        },
        dismissButton = {
            Row {
                if (onClear != null) {
                    TextButton(onClick = onClear) { Text(tr("Hapus", "Clear")) }
                }
                TextButton(onClick = onDismiss) { Text(tr("Batal", "Cancel")) }
            }
        }
    ) {
        Column(Modifier.verticalScroll(rememberScrollState())) {
            DatePicker(state = state)
        }
    }
}


@Composable
fun StockBadge(stock: Int, showCount: Boolean = true, large: Boolean = false) {
    val label = stockLabel(stock)
    // Teks badge mengikuti bahasa aktif; `label` sendiri tetap berbahasa
    // Indonesia karena dipakai sebagai kunci logika warna/ikon di bawah.
    val displayLabel = when (label) {
        "Aman" -> tr("Aman", "Safe")
        "Sedang" -> tr("Sedang", "Medium")
        "Rendah" -> tr("Rendah", "Low")
        else -> tr("Habis", "Out of stock")
    }
    // Warna pil status dibuat tetap di kedua tema demi kontras teks putih.
    val bg = when (label) {
        "Aman" -> StockSafeBg
        "Sedang" -> StockMediumBg
        "Rendah" -> StockLowBg
        else -> MaterialTheme.colorScheme.error
    }
    val statusIcon = when (label) {
        "Aman" -> Icons.Default.CheckCircle
        "Sedang" -> Icons.Default.Tonality
        "Rendah" -> Icons.Default.Warning
        else -> Icons.Default.Cancel
    }
    Surface(
        color = bg,
        shape = RoundedCornerShape(RadiusSmall)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(statusIcon, null, tint = Color.White, modifier = Modifier.size(14.dp))
            Spacer(Modifier.width(4.dp))
            Text(
                if (showCount) "${tr("Stok", "Stock")} $stock • $displayLabel" else displayLabel,
                style = if (large) MaterialTheme.typography.labelMedium else MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                color = Color.White
            )
        }
    }
}



// Pakai BasicTextField alih-alih OutlinedTextField agar teks tidak terpotong di tinggi 48dp.
@Composable
fun SearchField(
    value: String,
    onValueChange: (String) -> Unit,
    modifier: Modifier = Modifier
) {
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        singleLine = true,
        textStyle = MaterialTheme.typography.bodyMedium.copy(color = MaterialTheme.colorScheme.onSurface),
        modifier = modifier
            .height(48.dp),
        decorationBox = { innerTextField ->
            Surface(
                color = MaterialTheme.colorScheme.surfaceContainer,
                shape = RoundedCornerShape(14.dp),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.fillMaxSize()
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxSize().padding(horizontal = 12.dp)
                ) {
                    Icon(
                        Icons.Default.Search, null,
                        tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(Modifier.width(8.dp))
                    Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                        if (value.isEmpty()) {
                            Text(
                                tr("Cari obat…", "Search medicines…"),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1
                            )
                        }
                        innerTextField()
                    }
                    if (value.isNotEmpty()) {
                        IconButton(onClick = { onValueChange("") }) {
                            Icon(
                                Icons.Default.Close, tr("Hapus pencarian", "Clear search"),
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(20.dp)
                            )
                        }
                    }
                }
            }
        }
    )
}


@Composable
fun SortToggle(sortAz: Boolean, onToggle: () -> Unit) {
    OutlinedButton(
        onClick = onToggle,
        shape = RoundedCornerShape(RadiusHero),
        contentPadding = PaddingValues(horizontal = 12.dp),
        modifier = Modifier.heightIn(min = 44.dp)
    ) {
        Icon(Icons.Default.Sort, null, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(4.dp))
        Text(if (sortAz) "A-Z" else "Z-A", style = MaterialTheme.typography.bodyMedium)
    }
}

