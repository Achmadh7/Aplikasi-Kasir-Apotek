@file:OptIn(ExperimentalMaterial3WindowSizeClassApi::class, ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)

package id.apotek.lestari.ui.screens

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.EventBusy
import androidx.compose.material.icons.filled.Inventory
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.LocalShipping
import androidx.compose.material.icons.filled.NotificationsActive
import androidx.compose.material.icons.filled.PriorityHigh
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.ShoppingCart
import androidx.compose.material3.*
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import id.apotek.lestari.data.*
import id.apotek.lestari.ui.theme.*

// Layar Pengingat (stok menipis/habis, kedaluwarsa, tagihan PBF).

@Composable
fun PengingatScreen(onGoStok: (String) -> Unit, onGoPbf: () -> Unit) {
    var medicines by remember { mutableStateOf<List<Medicine>>(emptyList()) }
    var dueBills by remember { mutableStateOf<List<Purchase>>(emptyList()) }
    var noDateBills by remember { mutableStateOf<List<Purchase>>(emptyList()) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var window by rememberSaveable { mutableIntStateOf(90) }
    var filter by rememberSaveable { mutableStateOf("all") } // all | expiry | low | critical
    var resumeKey by rememberResumeTrigger()
    LaunchedEffect(resumeKey) {
        var gagal: String? = null
        medicines = when (val r = repo.listMedicines()) {
            is ApiResult.Success -> r.data.medicines
            is ApiResult.Error -> { gagal = r.message; emptyList() }
            is ApiResult.Loading -> emptyList()
        }
        // Urutkan tagihan PBF kredit jatuh tempo <= 7 hari / lewat dari paling awal.
        val purchases = when (val r = repo.listPurchases()) {
            is ApiResult.Success -> r.data.purchases
            is ApiResult.Error -> { gagal = r.message; emptyList() }
            is ApiResult.Loading -> emptyList()
        }
        dueBills = purchases.filter { p ->
            p.paymentType == "KREDIT" && p.dueDate.isNotBlank() && (dueDaysLeft(p.dueDate) ?: Long.MAX_VALUE) <= 7L
        }.sortedBy { it.dueDate }
        noDateBills = purchases.filter { p ->
            p.paymentType == "KREDIT" && p.dueDate.isBlank()
        }
        loadError = gagal
    }
    val expiryDaysById by remember {
        derivedStateOf { medicines.associate { it.id to daysUntilExpiry(it.expiryDate) } }
    }
    val expired by remember { derivedStateOf { medicines.filter { (expiryDaysById[it.id] ?: Int.MAX_VALUE) < 0 } } }
    val withinWindow by remember { derivedStateOf { medicines.filter { val d = expiryDaysById[it.id]; d != null && d >= 0 && d <= window } } }
    val low by remember { derivedStateOf { medicines.filter { it.stock in 1..9 } } }
    val critical by remember { derivedStateOf { medicines.filter { it.stock == 0 } } }
    val priority by remember {
        derivedStateOf {
            medicines.filter { m ->
                val d = expiryDaysById[m.id]
                m.stock < 10 || (d != null && d <= window)
            }.sortedWith(
                compareBy<Medicine> { if (it.stock == 0) 0 else 1 }
                    .thenBy { expiryDaysById[it.id] ?: Int.MAX_VALUE }
                    .thenBy { it.stock }
            )
        }
    }
    val shown by remember {
        derivedStateOf {
            priority.filter { m ->
                val d = expiryDaysById[m.id]
                when (filter) {
                    "expiry" -> d != null && d <= window
                    "low" -> m.stock in 1..9
                    "critical" -> m.stock == 0
                    else -> true
                }
            }
        }
    }
    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
        contentPadding = PaddingValues(vertical = 20.dp),
        verticalArrangement = Arrangement.spacedBy(SpaceL)
    ) {
        item {
            KartuHeaderPremium(tr("Pengingat", "Reminders"))
            Spacer(Modifier.height(SpaceL))
            if (loadError != null) {
                Spacer(Modifier.height(SpaceL))
                LoadErrorCard(tr("Gagal memuat data pengingat.", "Failed to load the reminder data."), loadError) {
                    loadError = null
                    resumeKey++
                }
            }
            Text(tr("Masa kadaluarsa", "Expiry window"), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(SpaceS))
            Row(horizontalArrangement = Arrangement.spacedBy(SpaceS)) {
                listOf(30, 60, 90).forEach { w ->
                    FilterChip(
                        selected = window == w, onClick = { window = w },
                        label = { Text(tr("$w Hari", "$w Days")) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primary,
                            selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                        )
                    )
                }
            }
        }
        item {
            Column(verticalArrangement = Arrangement.spacedBy(SpaceM)) {
                Row(horizontalArrangement = Arrangement.spacedBy(SpaceM)) {
                    ExpressiveCard(containerColor = MaterialTheme.colorScheme.error.copy(alpha = 0.18f).compositeOver(MaterialTheme.colorScheme.surface), elevation = 0.dp, modifier = Modifier.weight(1f)) {
                        ReminderCount(Icons.Default.EventBusy, tr("Kedaluwarsa", "Expired"), "${expired.size}", MaterialTheme.colorScheme.error, Modifier.fillMaxWidth().padding(16.dp))
                    }
                    ExpressiveCard(containerColor = warningAmber().copy(alpha = 0.18f).compositeOver(MaterialTheme.colorScheme.surface), elevation = 0.dp, modifier = Modifier.weight(1f)) {
                        ReminderCount(Icons.Default.Schedule, tr("≤ $window Hari", "≤ $window Days"), "${withinWindow.size}", warningAmberText(), Modifier.fillMaxWidth().padding(16.dp))
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(SpaceM)) {
                    ExpressiveCard(containerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.18f).compositeOver(MaterialTheme.colorScheme.surface), elevation = 0.dp, modifier = Modifier.weight(1f)) {
                        ReminderCount(Icons.Default.Inventory, tr("Rendah", "Low"), "${low.size}", MaterialTheme.colorScheme.primary, Modifier.fillMaxWidth().padding(16.dp))
                    }
                    ExpressiveCard(containerColor = if (critical.isNotEmpty()) MaterialTheme.colorScheme.error.copy(alpha = 0.18f).compositeOver(MaterialTheme.colorScheme.surface) else MaterialTheme.colorScheme.surfaceContainerHigh, elevation = 0.dp, modifier = Modifier.weight(1f)) {
                        ReminderCount(Icons.Default.PriorityHigh, tr("Habis", "Out"), "${critical.size}", if (critical.isNotEmpty()) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface, Modifier.fillMaxWidth().padding(16.dp))
                    }
                }
            }
        }
        if (dueBills.isNotEmpty()) {
            item {
                Text(tr("Tagihan PBF jatuh tempo", "PBF bills due"), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(SpaceS))
                Column(verticalArrangement = Arrangement.spacedBy(SpaceM)) {
                    dueBills.forEach { p ->
                        val daysLeft = dueDaysLeft(p.dueDate) ?: 0L
                        val (dueLabel, dueColor) = when {
                            daysLeft < 0L -> tr("Lewat ${-daysLeft} hari", "${-daysLeft} days overdue") to MaterialTheme.colorScheme.error
                            daysLeft == 0L -> tr("Jatuh tempo hari ini", "Due today") to MaterialTheme.colorScheme.error
                            daysLeft == 1L -> tr("Besok jatuh tempo", "Due tomorrow") to warningAmberText()
                            else -> tr("$daysLeft hari lagi", "Due in $daysLeft days") to warningAmberText()
                        }
                        ExpressiveCard(modifier = Modifier.fillMaxWidth().clickable { onGoPbf() }) {
                            Column(Modifier.padding(16.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Surface(color = MaterialTheme.colorScheme.surfaceContainerHigh, shape = CircleShape) {
                                        Icon(Icons.Default.LocalShipping, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(8.dp).size(20.dp))
                                    }
                                    Spacer(Modifier.width(12.dp))
                                    Text(p.pbfName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(formatIDR(p.total), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.primary)
                                }
                                Spacer(Modifier.height(SpaceS))
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Default.Schedule, null, tint = dueColor, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(8.dp))
                                    Text(tr("Jatuh tempo ${formatDateID(p.dueDate)} • $dueLabel", "Due ${formatDateID(p.dueDate)} • $dueLabel"), style = MaterialTheme.typography.bodySmall, color = dueColor)
                                }
                            }
                        }
                    }
                }
            }
        }
        if (noDateBills.isNotEmpty()) {
            item {
                Text(tr("Kredit tanpa jatuh tempo", "Credit without a due date"), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.height(SpaceS))
                Column(verticalArrangement = Arrangement.spacedBy(SpaceM)) {
                    noDateBills.forEach { p ->
                        ExpressiveCard(modifier = Modifier.fillMaxWidth().clickable { onGoPbf() }) {
                            Column(Modifier.padding(16.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Surface(color = MaterialTheme.colorScheme.surfaceContainerHigh, shape = CircleShape) {
                                        Icon(Icons.Default.LocalShipping, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(8.dp).size(20.dp))
                                    }
                                    Spacer(Modifier.width(12.dp))
                                    Text(p.pbfName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(formatIDR(p.total), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.primary)
                                }
                                Spacer(Modifier.height(SpaceS))
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Icon(Icons.Default.Schedule, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(16.dp))
                                    Spacer(Modifier.width(8.dp))
                                    Text(tr("Beli ${formatDateID(p.date)} • belum ada jatuh tempo", "Bought ${formatDateID(p.date)} • no due date yet"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(SpaceS), modifier = Modifier.horizontalScroll(rememberScrollState())) {
                listOf("all" to tr("Semua", "All"), "expiry" to tr("Kadaluwarsa", "Expiry"), "low" to tr("Rendah", "Low"), "critical" to tr("Habis", "Out")).forEach { (k, l) ->
                    FilterChip(
                        selected = filter == k, onClick = { filter = k }, label = { Text(l) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = MaterialTheme.colorScheme.primary,
                            selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                        )
                    )
                }
            }
        }
        itemsIndexed(shown, key = { _, m -> m.id }) { index, m ->
            val d = daysUntilExpiry(m.expiryDate)
            val isCritical = m.stock == 0
            val isExpired = d != null && d < 0
            // Gabungkan keterangan stok dan kadaluarsa jika kedua kondisi terjadi bersamaan.
            val stockNote = when {
                // am208: tanpa jumlah "disarankan ..." lagi.
                isCritical -> tr("Stok habis, restock segera.", "Out of stock, restock soon.")
                m.stock in 1..9 -> tr("Stok rendah, restock segera.", "Low stock, restock soon.")
                else -> null
            }
            val expiryNote = when {
                d != null && d < 0 -> tr("Sudah kadaluarsa, jangan dijual dan segera pisahkan dari stok.", "Expired, do not sell it and separate it from stock right away.")
                d != null && d <= 30 -> tr("Kedaluwarsa dalam $d hari, prioritaskan penjualan.", "Expires in $d days, prioritize selling it.")
                else -> null
            }
            val advice = listOfNotNull(stockNote, expiryNote).joinToString(" ")
            
            Column {
            ExpressiveCard(shape = MaterialTheme.shapes.extraLarge, modifier = Modifier.fillMaxWidth().clickable { onGoStok(m.name) }) {
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Max)) {
                    Box(
                        Modifier.width(6.dp).fillMaxHeight()
                            .background(if (isCritical || isExpired) MaterialTheme.colorScheme.error else warningAmber())
                    )
                    Column(Modifier.weight(1f).padding(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Surface(color = if (isCritical || isExpired) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.surfaceContainerHigh, shape = CircleShape) {
                                Icon(
                                    if (isCritical) Icons.Default.ShoppingCart else Icons.Default.Inventory, null,
                                    tint = if (isCritical || isExpired) MaterialTheme.colorScheme.onError else MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.padding(8.dp).size(20.dp)
                                )
                            }
                            Spacer(Modifier.width(12.dp))
                            Column(Modifier.weight(1f)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(m.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                    Spacer(Modifier.width(8.dp))
                                    Row(verticalAlignment = Alignment.CenterVertically) {
                                        val pills = buildList {
                                            if (isCritical) add(tr("Habis", "Out") to true)
                                            if (isExpired) add(tr("Kadaluarsa", "Expired") to true)
                                            if (isEmpty()) add(tr("Pantau", "Watch") to false)
                                        }
                                        pills.forEachIndexed { idx, (label, merah) ->
                                            if (idx > 0) Spacer(Modifier.width(8.dp))
                                            Surface(
                                                color = if (merah) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.surfaceContainerHigh,
                                                shape = RoundedCornerShape(RadiusSmall)
                                            ) {
                                                Text(
                                                    label,
                                                    color = if (merah) MaterialTheme.colorScheme.onError else MaterialTheme.colorScheme.primary,
                                                    style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.SemiBold,
                                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                                Text(
                                    "${m.category} • Stok ${m.stock} ${m.unit}" +
                                        if (m.expiryDate != null) " • Exp ${formatDateID(m.expiryDate)}" else " • Tanpa tanggal kadaluarsa",
                                    style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Icon(Icons.Default.ChevronRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        if (advice.isNotBlank()) {
                            Spacer(Modifier.height(SpaceS))
                            Row(verticalAlignment = Alignment.Top) {
                                Icon(Icons.Default.Lightbulb, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(
                                    advice,
                                    style = MaterialTheme.typography.bodyMedium
                                )
                            }
                        }
                    }
                }
            }
            if (index < shown.size - 1) {
                Spacer(Modifier.height(SpaceM))
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            }
            }
            
        }
        // Tahan status "semua aman" saat gagal muat karena kartu galat sudah ditampilkan.
        if (shown.isEmpty() && loadError == null) {
            item { Text(tr("Tidak ada pengingat, semua stok dan kadaluarsa aman.", "No reminders, all stock and expiry dates are safe."), style = MaterialTheme.typography.bodyMedium) }
        }
        item {
            Text(
                tr("Untuk mengubah stok atau tanggal kadaluarsa, buka obatnya di menu Stok.", "To change stock or an expiry date, open the medicine in the Stock menu."),
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}


@Composable
fun ReminderCount(icon: ImageVector, label: String, count: String, countColor: Color, modifier: Modifier = Modifier) {
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Icon(icon, null, tint = countColor, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(4.dp))
            Text(label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
        }
        Spacer(Modifier.height(SpaceXS))
        Text(count, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = countColor)
    }
}
