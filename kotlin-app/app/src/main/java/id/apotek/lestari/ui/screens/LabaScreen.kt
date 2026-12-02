@file:OptIn(ExperimentalMaterial3WindowSizeClassApi::class, ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)

package id.apotek.lestari.ui.screens

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Download
import androidx.compose.material.icons.filled.Leaderboard
import androidx.compose.material.icons.filled.TrendingUp
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.material3.*
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import id.apotek.lestari.data.*
import id.apotek.lestari.ui.theme.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

// Layar Laporan Laba dan Obat Terlaris.

@Composable
fun LabaScreen() {
    var report by remember { mutableStateOf<ProfitReport?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var period by rememberSaveable { mutableStateOf("today") }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var msg by remember { mutableStateOf("") }
    var pendingRekap by remember { mutableStateOf<ByteArray?>(null) }
    var tampilPilihExport by remember { mutableStateOf(false) }
    val rekapLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(ExcelHelper.MIME_XLSX)) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult
        val bytes = pendingRekap ?: return@rememberLauncherForActivityResult
        scope.launch {
            val ok = withContext(Dispatchers.IO) {
                runCatching {
                    context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
                        ?: throw IllegalStateException("Tidak bisa membuka file tujuan")
                }.isSuccess
            }
            msg = if (ok) tr("Rekap penjualan Excel berhasil disimpan.", "Sales recap Excel saved.")
            else tr("Gagal menyimpan rekap Excel.", "Failed to save the sales recap Excel.")
        }
    }
    fun exportRekap(periode: String) {
        scope.launch {
            runCatching {
                when (val r = repo.getRekapPenjualan(periode)) {
                    is ApiResult.Success -> {
                        val label = when (periode) {
                            "today" -> tr("Hari Ini", "Today")
                            "month" -> tr("Bulan Ini", "This Month")
                            "last30" -> tr("30 Hari", "Last 30 Days")
                            else -> tr("Semua Periode", "All Periods")
                        }
                        val slug = when (periode) {
                            "today" -> "hari-ini"
                            "month" -> "bulan-ini"
                            "last30" -> "30-hari"
                            else -> "semua-periode"
                        }
                        val bytes = withContext(Dispatchers.IO) {
                            ExcelHelper.rekapPenjualanBytes(r.data, label)
                        }
                        pendingRekap = bytes
                        val stamp = SimpleDateFormat("yyyy-MM-dd", Locale("id", "ID")).apply { timeZone = TimeZone.getTimeZone("Asia/Jakarta") }.format(Date())
                        rekapLauncher.launch("Rekap-Penjualan-$slug-$stamp.xlsx")
                    }
                    is ApiResult.Error -> msg = tr("Gagal memuat rekap: ", "Failed to load recap: ") + r.message
                    is ApiResult.Loading -> Unit
                }
            }.onFailure { e ->
                msg = tr("Gagal membuat rekap Excel: ", "Failed to create the sales recap Excel: ") + (e.message ?: tr("tidak diketahui", "unknown"))
            }
        }
    }
    var resumeKey by rememberResumeTrigger()
    LaunchedEffect(period, resumeKey) {
        when (val r = repo.getProfitReport(period)) {
            is ApiResult.Success -> { report = r.data; loadError = null }
            is ApiResult.Error -> loadError = r.message
            // Loading tidak pernah dihasilkan repo (call() hanya Success/
            // Error); cabang ini hanya untuk memenuhi exhaustive 'when'.
            is ApiResult.Loading -> Unit
        }
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
        contentPadding = PaddingValues(vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(SpaceL)
    ) {
        item {
            
            Column {
            KartuHeaderPremium(tr("Laba", "Profit"))
            Spacer(Modifier.height(SpaceL))
            Row(horizontalArrangement = Arrangement.spacedBy(SpaceS), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                listOf("today" to tr("Hari Ini", "Today"), "month" to tr("Bulan Ini", "This Month"), "last30" to tr("30 Hari", "Last 30 Days"), "all" to tr("Semua", "All")).forEach { (k, l) ->
                    FilterChip(selected = period == k, onClick = { period = k }, label = { Text(l) })
                }
            }
            Spacer(Modifier.height(SpaceM))
            OutlinedButton(
                onClick = { tampilPilihExport = true },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(20.dp)
            ) {
                Icon(Icons.Default.Download, null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(4.dp))
                Text(tr("Export Excel", "Export Excel"), maxLines = 1)
            }
            if (msg.isNotEmpty()) {
                Spacer(Modifier.height(SpaceS))
                Text(msg, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
            }
            }
            
        }
        report?.let { r ->
            item {
                
                val netMarginPct = if (r.revenue > 0) r.netProfit * 100.0 / r.revenue else 0.0
                val bersihBg = netProfitBg()
                val bersihOn = netProfitOn()
                val bersihLabel = netProfitLabel()
                val bersihAmount = if (r.netProfit < 0) MaterialTheme.colorScheme.error else bersihOn
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(SpaceS)) {
                    ExpressiveCard(shape = RoundedCornerShape(RadiusHero), containerColor = MaterialTheme.colorScheme.primaryContainer, modifier = Modifier.weight(1f)) {
                        Column(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                            Text(tr("Penjualan", "Revenue"), color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.85f), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                            Spacer(Modifier.height(SpaceS))
                            AnimatedAmount(r.revenue, MaterialTheme.typography.titleLarge, MaterialTheme.colorScheme.onPrimaryContainer, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Spacer(Modifier.height(SpaceXS))
                            Text(tr("${r.itemsSold} item terjual", "${r.itemsSold} items sold"), color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.85f), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                    ExpressiveCard(shape = RoundedCornerShape(RadiusHero), containerColor = bersihBg, modifier = Modifier.weight(1f)) {
                        Column(Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
                            Text(tr("Laba bersih", "Net profit"), color = bersihLabel, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold)
                            Spacer(Modifier.height(SpaceS))
                            AnimatedAmount(r.netProfit, MaterialTheme.typography.titleLarge, bersihAmount, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Spacer(Modifier.height(SpaceXS))
                            Text("Margin ${marginTextID(netMarginPct)}%", color = bersihLabel, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                
            }
            item {
                
                ExpressiveCard(shape = RoundedCornerShape(20.dp), containerColor = MaterialTheme.colorScheme.surfaceContainerHigh, modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        val detailRows = listOf(
                            tr("HPP", "Cost of Goods Sold") to formatIDR(r.hpp),
                            tr("Laba Kotor", "Gross Profit") to formatIDR(r.grossProfit),
                            tr("Biaya Operasional", "Operating Costs") to formatIDR(r.operationalExpense)
                        )
                        detailRows.forEachIndexed { index, (label, value) ->
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Text(label, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                                Text(value, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                            if (index < detailRows.lastIndex) {
                                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant, modifier = Modifier.padding(vertical = 12.dp))
                            }
                        }
                        Text(tr("Margin Kotor ${marginTextID(r.grossMarginPct)}% \u2022 Margin Bersih ${marginTextID(r.marginPct)}%", "Gross Margin ${marginTextID(r.grossMarginPct)}% \u2022 Net Margin ${marginTextID(r.marginPct)}%"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Spacer(Modifier.height(SpaceM))
                        Text(tr("${r.transactionCount} transaksi \u2022 ${r.itemsSold} item terjual", "${r.transactionCount} transactions \u2022 ${r.itemsSold} items sold"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                
            }
            item {
                
                ExpressiveCard(shape = MaterialTheme.shapes.extraLarge, modifier = Modifier.fillMaxWidth()) {
                    Column(Modifier.padding(16.dp)) {
                        // Judul grafik mengikuti periode; "Hari Ini" menampilkan
                        // 7 hari terakhir (judulnya pun demikian).
                        val chartTitle = when (period) {
                            "today" -> tr("Laba Bersih 7 Hari Terakhir", "Net Profit - Last 7 Days")
                            "month" -> tr("Laba Bersih Bulan Ini", "Net Profit - This Month")
                            "last30" -> tr("Laba Bersih 30 Hari Terakhir", "Net Profit - Last 30 Days")
                            else -> tr("Laba Bersih Semua", "Net Profit - All Time")
                        }
                        Text(chartTitle, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(SpaceL))
                        val daily = r.daily
                        if (daily.isEmpty()) {
                            Text(tr("Belum ada data laba harian.", "No daily profit data yet."), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        } else {
                            val maxProfit = daily.maxOf { it.profit }.coerceAtLeast(1)
                            val todayIndex = daily.lastIndex
                            val scrollable = daily.size > 7
                            val useLazy = daily.size > 14
                            val chartScroll = rememberScrollState()
                            val chartLazyState = rememberLazyListState()
                            val chartGrow = remember { Animatable(0f) }
                            LaunchedEffect(period, daily.size) {
                                chartGrow.snapTo(0f)
                                chartGrow.animateTo(1f, tween(durationMillis = 650, easing = FastOutSlowInEasing))
                            }
                            if (useLazy) {
                                LaunchedEffect(period, daily.size) {
                                    if (daily.isNotEmpty()) chartLazyState.scrollToItem(daily.lastIndex)
                                }
                            } else if (scrollable) {
                                LaunchedEffect(period, daily.size) {
                                    withFrameNanos { }
                                    chartScroll.scrollTo(chartScroll.maxValue)
                                }
                            }
                            Column {
                                if (useLazy) {
                                    LazyRow(
                                        state = chartLazyState,
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(SpaceXS),
                                        verticalAlignment = Alignment.Bottom
                                    ) {
                                        itemsIndexed(daily, key = { idx, _ -> idx }) { barIndex, day ->
                                            LabaBarColumn(
                                                label = day.label,
                                                profit = day.profit,
                                                isMax = day.profit == maxProfit && day.profit > 0,
                                                isToday = barIndex == todayIndex,
                                                maxProfit = maxProfit,
                                                growValue = chartGrow.value,
                                                modifier = Modifier.width(44.dp)
                                            )
                                        }
                                    }
                                } else {
                                    Row(
                                        modifier = Modifier.fillMaxWidth().then(if (scrollable) Modifier.horizontalScroll(chartScroll) else Modifier),
                                        horizontalArrangement = Arrangement.spacedBy(SpaceXS),
                                        verticalAlignment = Alignment.Bottom
                                    ) {
                                        daily.forEachIndexed { barIndex, day ->
                                            LabaBarColumn(
                                                label = day.label,
                                                profit = day.profit,
                                                isMax = day.profit == maxProfit && day.profit > 0,
                                                isToday = barIndex == todayIndex,
                                                maxProfit = maxProfit,
                                                growValue = chartGrow.value,
                                                modifier = if (scrollable) Modifier.width(44.dp) else Modifier.weight(1f)
                                            )
                                        }
                                    }
                                }
                                Spacer(Modifier.height(SpaceS))
                                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                                Spacer(Modifier.height(SpaceS))
                                Text(
                                    if (scrollable) tr("Geser untuk melihat hari lain • Batang hijau pekat = laba tertinggi • Label hari ini ditebalkan", "Scroll to see other days • Dark green bar = highest profit • Today's label is bold")
                                    else tr("Batang hijau pekat = laba tertinggi • Label hari ini ditebalkan", "Dark green bar = highest profit • Today's label is bold"),
                                    style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }
                
            }
        } ?: item {
            val err = loadError
            if (err != null) {
                LoadErrorContent(tr("Gagal memuat laporan laba.", "Failed to load the profit report."), err, boldTitle = false) {
                    loadError = null
                    resumeKey++
                }
            } else {
                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { LoadingIndicator() }
            }
        }
    }

    if (tampilPilihExport) {
        AlertDialog(
            onDismissRequest = { tampilPilihExport = false },
            title = { Text(tr("Export Rekap Excel", "Export Sales Recap")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(SpaceS)) {
                    Text(tr("Pilih penjualan yang mau diexport ke Excel:", "Choose which sales to export to Excel:"))
                    Button(
                        onClick = { tampilPilihExport = false; exportRekap("today") },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text(tr("Hari Ini", "Today")) }
                    OutlinedButton(
                        onClick = { tampilPilihExport = false; exportRekap("all") },
                        modifier = Modifier.fillMaxWidth()
                    ) { Text(tr("Semua Periode", "All Periods")) }
                }
            },
            confirmButton = {},
            dismissButton = {
                TextButton(onClick = { tampilPilihExport = false }) { Text(tr("Batal", "Cancel")) }
            }
        )
    }
}




/** Hitung persentase bulat tiap irisan donat agar berjumlah 100 lewat largest remainder; kembalikan nol semua jika kosong. */
private fun pangsaDonat(qtys: List<Int>): List<Int> {
    if (qtys.isEmpty()) return emptyList()
    val total = qtys.sum()
    if (total <= 0) return List(qtys.size) { 0 }
    val raw = qtys.map { it * 100.0 / total }
    val base = raw.map { it.toInt() }.toMutableList()
    var sisa = 100 - base.sum()
    val order = raw.indices.sortedByDescending { raw[it] - base[it] }
    var i = 0
    while (sisa > 0) {
        base[order[i % order.size]] += 1
        sisa--
        i++
    }
    return base
}

@Composable
fun ObatTerlarisScreen() {
    var sellers by remember { mutableStateOf<List<BestSeller>?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var period by rememberSaveable { mutableStateOf("today") }
    // Muat ulang setiap kali layar kembali tampil (ON_RESUME), supaya
    // penjualan terbaru dari Kasir ikut terhitung.
    var resumeKey by rememberResumeTrigger()
    LaunchedEffect(period, resumeKey) {
        when (val r = repo.getBestSellers(period)) {
            is ApiResult.Success -> { sellers = r.data; loadError = null }
            is ApiResult.Error -> loadError = r.message
            is ApiResult.Loading -> Unit
        }
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
        contentPadding = PaddingValues(vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(SpaceL)
    ) {
        item {
            KartuHeaderPremium(tr("Terlaris", "Best Sellers"))
            Spacer(Modifier.height(SpaceL))
            Row(horizontalArrangement = Arrangement.spacedBy(SpaceS), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                listOf("today" to tr("Hari Ini", "Today"), "month" to tr("Bulan Ini", "This Month"), "last30" to tr("30 Hari", "Last 30 Days"), "all" to tr("Semua", "All")).forEach { (k, l) ->
                    FilterChip(selected = period == k, onClick = { period = k }, label = { Text(l) })
                }
            }
        }
        val sellersError = loadError
        if (sellers == null && sellersError != null) {
            item {
                LoadErrorCard(tr("Gagal memuat data terlaris.", "Failed to load best-seller data."), sellersError, boldTitle = false) {
                    loadError = null
                    resumeKey++
                }
            }
        }
        sellers?.let { list ->
            if (list.isEmpty()) {
                item {
                    ExpressiveCard(shape = MaterialTheme.shapes.extraLarge, modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.fillMaxWidth().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            Icon(Icons.Default.Leaderboard, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(32.dp))
                            Spacer(Modifier.height(SpaceS))
                            Text(tr("Belum ada penjualan pada periode ini.", "No sales in this period yet."), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            } else {
                val totalQty = list.sumOf { it.qty }
                val maxQty = list.maxOf { it.qty }.coerceAtLeast(1)
                if (totalQty > 0) {
                    item {
                        // Hitung di dalam item{} karena tr() memerlukan konteks composable.
                        val irisanQty = if (list.size > 3) {
                            list.take(3).map { it.qty } + list.drop(3).sumOf { it.qty }
                        } else {
                            list.map { it.qty }
                        }
                        val irisanNama = if (list.size > 3) {
                            list.take(3).map { it.name } + tr("Lainnya", "Others")
                        } else {
                            list.map { it.name }
                        }
                        val irisanPangsa = pangsaDonat(irisanQty)
                        val warnaDonat = listOf(
                            DonutPrimaryAccent,
                            MaterialTheme.colorScheme.primary,
                            warningAmber(),
                            MaterialTheme.colorScheme.surfaceContainerHighest
                        )
                        ExpressiveCard(shape = MaterialTheme.shapes.extraLarge, modifier = Modifier.fillMaxWidth()) {
                            Row(Modifier.fillMaxWidth().padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                                Box(Modifier.size(120.dp), contentAlignment = Alignment.Center) {
                                    Canvas(Modifier.size(120.dp)) {
                                        val stroke = 18.dp.toPx()
                                        var start = -90f
                                        irisanQty.forEachIndexed { i, qty ->
                                            val sweep = 360f * qty / totalQty.coerceAtLeast(1)
                                            if (sweep > 0f) {
                                                drawArc(
                                                    color = warnaDonat[i],
                                                    startAngle = start,
                                                    sweepAngle = sweep,
                                                    useCenter = false,
                                                    topLeft = Offset(stroke / 2, stroke / 2),
                                                    size = Size(size.width - stroke, size.height - stroke),
                                                    style = Stroke(width = stroke, cap = StrokeCap.Butt)
                                                )
                                            }
                                            start += sweep
                                        }
                                    }
                                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                        AnimatedAmount(totalQty, MaterialTheme.typography.titleLarge, MaterialTheme.colorScheme.onSurface) { "$it" }
                                        Text(tr("item", "items"), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                                Spacer(Modifier.width(16.dp))
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                    irisanNama.forEachIndexed { i, nama ->
                                        Row(verticalAlignment = Alignment.CenterVertically) {
                                            Box(Modifier.size(12.dp).background(warnaDonat[i], CircleShape))
                                            Spacer(Modifier.width(8.dp))
                                            Column(Modifier.weight(1f)) {
                                                Text(nama, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                Text(tr("${irisanQty[i]} item", "${irisanQty[i]} items"), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            }
                                            Text("${irisanPangsa[i]}%", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
                item {
                    ExpressiveCard(shape = MaterialTheme.shapes.extraLarge, modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.fillMaxWidth().padding(16.dp)) {
                            list.forEachIndexed { index, s ->
                                
                                Column {
                                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                                    Surface(
                                        color = if (index == 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh,
                                        shape = CircleShape, modifier = Modifier.size(32.dp)
                                    ) {
                                        Box(contentAlignment = Alignment.Center, modifier = Modifier.fillMaxSize()) {
                                            Text(
                                                "${index + 1}",
                                                style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold,
                                                color = if (index == 0) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.primary
                                            )
                                        }
                                    }
                                    Spacer(Modifier.width(12.dp))
                                    Column(Modifier.weight(1f)) {
                                        Text(s.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                        Spacer(Modifier.height(SpaceS))
                                        Box(Modifier.fillMaxWidth().height(6.dp).background(MaterialTheme.colorScheme.surfaceContainerHighest, RoundedCornerShape(3.dp))) {
                                            Box(Modifier.fillMaxWidth(s.qty.toFloat() / maxQty).height(6.dp).background(MaterialTheme.colorScheme.primary, RoundedCornerShape(3.dp)))
                                        }
                                    }
                                    Spacer(Modifier.width(12.dp))
                                    Text(tr("${s.qty} item terjual", "${s.qty} items sold"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                                }
                                if (index < list.lastIndex) {
                                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant, modifier = Modifier.padding(vertical = 12.dp))
                                }
                                }
                                
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LabaBarColumn(
    label: String,
    profit: Int,
    isMax: Boolean,
    isToday: Boolean,
    maxProfit: Int,
    growValue: Float,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(
            formatCompactIDR(profit),
            style = MaterialTheme.typography.labelSmall,
            fontWeight = if (isMax) FontWeight.Bold else FontWeight.Medium,
            color = when {
                profit < 0 -> MaterialTheme.colorScheme.error
                isMax -> MaterialTheme.colorScheme.primary
                else -> MaterialTheme.colorScheme.onSurfaceVariant
            },
            maxLines = 1
        )
        Spacer(Modifier.height(SpaceXS))
        val barH = ((110.0 * profit / maxProfit * growValue).toFloat().coerceIn(0f, 110f)).let {
            when {
                profit > 0 -> it.coerceAtLeast(4f)
                profit < 0 -> 4f
                else -> 0f
            }
        }
        Box(
            Modifier.width(28.dp).height(barH.dp)
                .background(
                    if (profit < 0) MaterialTheme.colorScheme.error else if (isMax) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.primaryContainer,
                    RoundedCornerShape(topStart = 4.dp, topEnd = 4.dp)
                )
        )
        Spacer(Modifier.height(SpaceS))
        Text(
            label,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = if (isToday) FontWeight.Bold else FontWeight.Normal,
            color = if (isToday) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1
        )
    }
}

