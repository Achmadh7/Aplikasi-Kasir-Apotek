@file:OptIn(ExperimentalMaterial3WindowSizeClassApi::class, ExperimentalFoundationApi::class, ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)

package id.apotek.lestari.ui.screens

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.CalendarMonth
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material.icons.filled.LocalShipping
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material3.*
import androidx.compose.material3.windowsizeclass.ExperimentalMaterial3WindowSizeClassApi
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLifecycleOwner
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import id.apotek.lestari.data.*
import id.apotek.lestari.ui.theme.*
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Date

// Layar Faktur PBF dan formulir catat pembelian.

class PurchaseItemRow {
    var name by mutableStateOf("")
    var unit by mutableStateOf("Strip")
    var qty by mutableStateOf("")
    var price by mutableStateOf(TextFieldValue(""))
}


@Composable
fun PbfScreen() {
    var purchases by remember { mutableStateOf<List<Purchase>>(emptyList()) }
    var expanded by rememberSaveable { mutableStateOf<Int?>(null) }
    var loadError by remember { mutableStateOf<String?>(null) }
    var showForm by remember { mutableStateOf(false) }
    var editTarget by remember { mutableStateOf<Purchase?>(null) }
    var deleteTarget by remember { mutableStateOf<Purchase?>(null) }
    var paidTarget by remember { mutableStateOf<Purchase?>(null) }
    var dueTarget by remember { mutableStateOf<Purchase?>(null) }
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }

    // Muat ulang setiap kali layar kembali tampil (ON_RESUME), pola yang
    // sama seperti Obat Terlaris.
    var resumeKey by rememberResumeTrigger()
    LaunchedEffect(resumeKey) {
        when (val r = repo.listPurchases()) {
            is ApiResult.Success -> { purchases = r.data.purchases; loadError = null }
            is ApiResult.Error -> loadError = r.message
            is ApiResult.Loading -> Unit
        }
    }

    // Tanggal pembelian disimpan sebagai kunci hari "yyyy-MM-dd", jadi
    // pengelompokan per hari cukup membandingkan string (tanpa konversi).
    val todayKey = dayKeyID(Date())
    val yesterdayKey = dayKeyID(Date(System.currentTimeMillis() - 86_400_000L))
    val monthPrefix = todayKey.substring(0, 7)
    val monthLabel = SimpleDateFormat("MMMM yyyy", appLocale()).apply { timeZone = JAKARTA_TZ }.format(Date())
    // Ringkasan total belanja hanya menjumlahkan faktur CASH; faktur Kredit tetap tampil di daftar.
    val todayPurchases by remember {
        derivedStateOf { purchases.filter { it.date == todayKey && it.paymentType == "CASH" } }
    }
    val todayTotal by remember { derivedStateOf { todayPurchases.sumOf { it.total.toLong() } } }
    val monthTotal by remember {
        derivedStateOf { purchases.filter { it.date.startsWith(monthPrefix) && it.paymentType == "CASH" }.sumOf { it.total.toLong() } }
    }
    val sortedGroups by remember {
        derivedStateOf { purchases.groupBy { it.date }.entries.sortedByDescending { it.key } }
    }
    // Kredit belum lunas juga naik ke sini: scope LazyColumn di bawah bukan
    // @Composable, jadi remember() tidak bisa dipanggil di sana.
    val outstanding by remember { derivedStateOf { purchases.filter { it.paymentType == "KREDIT" } } }
    val outstandingTotal by remember { derivedStateOf { outstanding.sumOf { it.total.toLong() } } }
    val outstandingSorted by remember {
        derivedStateOf { outstanding.sortedWith(compareBy({ it.dueDate.isBlank() }, { it.dueDate })) }
    }

    val listState = rememberLazyListState()

    Box(Modifier.fillMaxSize()) {
        LazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp),
            contentPadding = PaddingValues(top = 20.dp, bottom = 96.dp),
            verticalArrangement = Arrangement.spacedBy(SpaceL)
        ) {
            item {
                KartuHeaderPremium(tr("Faktur PBF", "PBF Invoices"))
                Spacer(Modifier.height(SpaceL))
                if (loadError != null) {
                    Spacer(Modifier.height(SpaceL))
                    LoadErrorCard(tr("Gagal memuat faktur PBF.", "Failed to load the PBF invoices."), loadError) {
                        loadError = null
                        resumeKey++
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(SpaceM), modifier = Modifier.fillMaxWidth()) {
                    ExpressiveCard(shape = RoundedCornerShape(RadiusCard), containerColor = MaterialTheme.colorScheme.surfaceContainerHigh, modifier = Modifier.weight(1f)) {
                        Column(Modifier.padding(16.dp)) {
                            Text(tr("Belanja hari ini", "Today's purchases"), style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Spacer(Modifier.height(SpaceXS))
                            AnimatedAmount(todayTotal, MaterialTheme.typography.titleLarge, MaterialTheme.colorScheme.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(tr("${todayPurchases.size} pembelian", "${todayPurchases.size} purchases"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    ExpressiveCard(shape = RoundedCornerShape(RadiusCard), containerColor = MaterialTheme.colorScheme.surfaceContainerHigh, modifier = Modifier.weight(1f)) {
                        Column(Modifier.padding(16.dp)) {
                            Text(tr("Belanja bulan ini", "This month's purchases"), style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Spacer(Modifier.height(SpaceXS))
                            AnimatedAmount(monthTotal, MaterialTheme.typography.titleLarge, MaterialTheme.colorScheme.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(monthLabel, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            if (outstanding.isNotEmpty()) {
                item {
                    ExpressiveCard(containerColor = MaterialTheme.colorScheme.tertiaryContainer, modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.padding(16.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(tr("Kredit belum lunas", "Outstanding credit"), color = warningAmberText(), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                                Text(formatIDR(outstandingTotal), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onTertiaryContainer)
                            }
                            Spacer(Modifier.height(SpaceS))
                            outstandingSorted.take(3).forEach { p ->
                                Row(
                                    Modifier.fillMaxWidth().clickable {
                                        expanded = p.id
                                        scope.launch {
                                            var flatIndex = if (outstanding.isNotEmpty()) 2 else 1
                                            var found = -1
                                            for ((_, dayPurchases) in sortedGroups) {
                                                val idx = dayPurchases.indexOfFirst { it.id == p.id }
                                                if (idx >= 0) { found = flatIndex + 1 + idx; break }
                                                flatIndex += 1 + dayPurchases.size
                                            }
                                            if (found >= 0) listState.animateScrollToItem(found)
                                        }
                                    }.padding(vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Box(Modifier.size(8.dp).background(warningAmber(), CircleShape))
                                    Spacer(Modifier.width(10.dp))
                                    Column(Modifier.weight(1f)) {
                                        Text(p.pbfName, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onTertiaryContainer)
                                        val dueText = if (p.dueDate.isNotBlank()) {
                                            val daysLeft = dueDaysLeft(p.dueDate)
                                            if (daysLeft != null) {
                                                val lbl = when {
                                                    daysLeft < 0L -> tr("Lewat ${-daysLeft} hari", "${-daysLeft} days overdue")
                                                    daysLeft == 0L -> tr("Jatuh tempo hari ini", "Due today")
                                                    daysLeft == 1L -> tr("Besok jatuh tempo", "Due tomorrow")
                                                    else -> tr("$daysLeft hari lagi", "Due in $daysLeft days")
                                                }
                                                tr("Jatuh tempo ${formatDateID(p.dueDate)} • $lbl", "Due ${formatDateID(p.dueDate)} • $lbl")
                                            } else formatDateID(p.dueDate)
                                        } else tr("Tanpa jatuh tempo", "No due date")
                                        Text(dueText, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.75f))
                                    }
                                    Text(formatIDR(p.total), style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.onTertiaryContainer)
                                }
                            }
                            if (outstandingSorted.size > 3) {
                                Text(tr("+${outstandingSorted.size - 3} pembelian kredit lainnya", "+${outstandingSorted.size - 3} more credit purchases"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.75f))
                            }
                            Spacer(Modifier.height(SpaceS))
                            Text(tr("Ketuk baris untuk membuka kartunya. Tandai Lunas dan Atur Jatuh Tempo ada di detail kartu.", "Tap a row to open its card. Mark as Paid and Set Due Date are in the card details."), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.75f))
                        }
                    }
                }
            }
            if (purchases.isEmpty()) {
                item {
                    ExpressiveCard(shape = MaterialTheme.shapes.extraLarge, modifier = Modifier.fillMaxWidth()) {
                        Column(Modifier.fillMaxWidth().padding(16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                            Surface(color = MaterialTheme.colorScheme.primaryContainer, shape = CircleShape) {
                                Icon(Icons.Default.LocalShipping, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.padding(14.dp).size(28.dp))
                            }
                            Spacer(Modifier.height(SpaceM))
                            Text(tr("Belum ada catatan pembelian", "No purchase records yet"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                            Spacer(Modifier.height(SpaceXS))
                            Text(tr("Catat belanja dari PBF lewat tombol + di kanan bawah. Ini murni catatan, tidak mengubah stok dan kas.", "Record PBF purchases with the + button at the bottom right. These are records only and do not change stock or cash."), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
                        }
                    }
                }
            }
            sortedGroups.forEach { (day, dayPurchases) ->
                item(key = "pbf-header-$day") {
                    val label = when (day) {
                        todayKey -> tr("Hari ini", "Today")
                        yesterdayKey -> tr("Kemarin", "Yesterday")
                        else -> formatDateID(day)
                    }
                    val dayTotal = dayPurchases.sumOf { it.total.toLong() }
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth().padding(top = 4.dp)) {
                        Text(label, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.width(8.dp))
                        HorizontalDivider(modifier = Modifier.weight(1f), color = MaterialTheme.colorScheme.outlineVariant)
                        Spacer(Modifier.width(8.dp))
                        Text(tr("${dayPurchases.size} pembelian • ${formatIDR(dayTotal)}", "${dayPurchases.size} purchases • ${formatIDR(dayTotal)}"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                itemsIndexed(dayPurchases, key = { _, item -> "pbf-${item.id}" }) { index, p ->
                    
                    val isOpen = expanded == p.id
                    ExpressiveCard(
                        shape = RoundedCornerShape(20.dp),
                        containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                        modifier = Modifier.fillMaxWidth().clickable { expanded = if (isOpen) null else p.id }
                    ) {
                        Column(Modifier.padding(12.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Column(Modifier.weight(1f)) {
                                    Text(p.pbfName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                    val namesPreview = p.items.take(3).joinToString(", ") { it.medicineName }
                                    val suffix = if (p.items.size > 3) tr(" +${p.items.size - 3} lagi", " +${p.items.size - 3} more") else ""
                                    Text(tr("${p.items.size} obat • $namesPreview$suffix", "${p.items.size} medicines • $namesPreview$suffix"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                Spacer(Modifier.width(8.dp))
                                PurchasePaymentChip(p.paymentType)
                                Spacer(Modifier.width(10.dp))
                                Text(formatIDR(p.total), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                                Icon(if (isOpen) Icons.Default.KeyboardArrowUp else Icons.Default.KeyboardArrowDown, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            if (p.paymentType == "KREDIT" && p.dueDate.isNotBlank()) {
                                val daysLeft = dueDaysLeft(p.dueDate)
                                if (daysLeft != null) {
                                    val (dueLabel, dueColor) = when {
                                        daysLeft < 0L -> tr("Lewat ${-daysLeft} hari", "${-daysLeft} days overdue") to MaterialTheme.colorScheme.error
                                        daysLeft == 0L -> tr("Jatuh tempo hari ini", "Due today") to MaterialTheme.colorScheme.error
                                        daysLeft == 1L -> tr("Besok jatuh tempo", "Due tomorrow") to warningAmber()
                                        daysLeft <= 7L -> tr("$daysLeft hari lagi", "Due in $daysLeft days") to warningAmber()
                                        else -> tr("$daysLeft hari lagi", "Due in $daysLeft days") to MaterialTheme.colorScheme.onSurfaceVariant
                                    }
                                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 6.dp)) {
                                        Icon(Icons.Default.Schedule, null, tint = dueColor, modifier = Modifier.size(14.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text(tr("Jatuh tempo ${formatDateID(p.dueDate)} • $dueLabel", "Due ${formatDateID(p.dueDate)} • $dueLabel"), style = MaterialTheme.typography.bodySmall, color = dueColor)
                                    }
                                }
                            }
                            if (isOpen) {
                                Spacer(Modifier.height(SpaceM))
                                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                                Spacer(Modifier.height(SpaceM))
                                Surface(color = MaterialTheme.colorScheme.surfaceContainer, shape = RoundedCornerShape(14.dp)) {
                                    Column(Modifier.padding(12.dp)) {
                                        if (p.invoiceNo.isNotBlank()) {
                                            Text(tr("No. Faktur: ${p.invoiceNo}", "Invoice No.: ${p.invoiceNo}"), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            Spacer(Modifier.height(SpaceS))
                                        }
                                        p.items.forEach { pItem ->
                                            Row(Modifier.fillMaxWidth().padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                                                Column(Modifier.weight(1f)) {
                                                    Text(pItem.medicineName, style = MaterialTheme.typography.bodyMedium)
                                                    Text("${pItem.qty} ${pItem.unit} × ${formatIDR(pItem.buyPrice)}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                                }
                                                Text(formatIDR(pItem.subtotal), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                                            }
                                        }
                                        Spacer(Modifier.height(SpaceS))
                                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                                        Spacer(Modifier.height(SpaceS))
                                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                            Text(tr("Subtotal", "Subtotal"), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                                            Text(formatIDR(p.items.sumOf { it.subtotal.toLong() }), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                                        }
                                        if (p.ppn > 0) {
                                            Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                                Text("PPN", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                                                Text(formatIDR(p.ppn), style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                                            }
                                        }
                                        Row(Modifier.fillMaxWidth().padding(top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                                            Text(tr("Total", "Total"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                                            Text(formatIDR(p.total), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                                        }
                                    }
                                }
                                Spacer(Modifier.height(SpaceS))
                                // Tandai Lunas hanya untuk pembelian Kredit:
                                // mengubahnya jadi Cash supaya masuk ringkasan.
                                if (p.paymentType == "KREDIT") {
                                    Row(Modifier.fillMaxWidth()) {
                                        TextButton(onClick = { paidTarget = p }) {
                                            Icon(Icons.Default.CheckCircle, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                                            Spacer(Modifier.width(4.dp))
                                            Text(tr("Tandai Lunas", "Mark as Paid"), color = MaterialTheme.colorScheme.primary)
                                        }
                                    }
                                }
                                // Tombol Edit faktur PBF: memungkinkan menambah obat
                                // yang terlewat atau memperbaiki harga/jumlah/PPN.
                                OutlinedButton(
                                    onClick = { editTarget = p },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth().height(48.dp)
                                ) {
                                    Icon(Icons.Default.Edit, null, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(8.dp))
                                    Text(tr("Edit Faktur", "Edit Invoice"))
                                }
                                Spacer(Modifier.height(SpaceS))
                                Button(
                                    onClick = { deleteTarget = p },
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = MaterialTheme.colorScheme.error,
                                        contentColor = MaterialTheme.colorScheme.onError
                                    ),
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth().height(48.dp)
                                ) {
                                    Icon(Icons.Default.Delete, null, modifier = Modifier.size(18.dp))
                                    Spacer(Modifier.width(8.dp))
                                    Text(tr("Hapus", "Delete"))
                                }
                                if (p.paymentType == "KREDIT") {
                                    Row(Modifier.fillMaxWidth()) {
                                        TextButton(onClick = { dueTarget = p }) {
                                            Icon(Icons.Default.Schedule, null, tint = MaterialTheme.colorScheme.primary, modifier = Modifier.size(18.dp))
                                            Spacer(Modifier.width(4.dp))
                                            Text(tr("Atur Jatuh Tempo", "Set Due Date"), color = MaterialTheme.colorScheme.primary)
                                        }
                                    }
                                }
                            }
                        }
                    }
                    
                }
            }
        }
        SnackbarHost(hostState = snackbarHostState, modifier = Modifier.align(Alignment.BottomCenter).padding(start = 16.dp, end = 88.dp, bottom = 16.dp))
        // Tombol melayang Catat Pembelian (desain P1C) menggantikan
        // tombol lebar di bawah kartu ringkasan.
        FloatingActionButton(
            onClick = { showForm = true },
            modifier = Modifier.align(Alignment.BottomEnd).padding(20.dp)
        ) {
            Icon(Icons.Default.Add, tr("Catat Pembelian", "Record Purchase"))
        }
    }

    if (showForm) {
        PurchaseFormSheet(
            onDismiss = { showForm = false },
            onSaved = {
                showForm = false
                resumeKey++
                scope.launch { snackbarHostState.showSnackbar(tr("Pembelian tercatat.", "Purchase recorded.")) }
            }
        )
    }

    editTarget?.let { target ->
        PurchaseFormSheet(
            initial = target,
            onDismiss = { editTarget = null },
            onSaved = {
                editTarget = null
                resumeKey++
                scope.launch { snackbarHostState.showSnackbar(tr("Faktur PBF diperbarui.", "PBF invoice updated.")) }
            }
        )
    }

    deleteTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { deleteTarget = null },
            title = { Text(tr("Hapus Catatan Pembelian?", "Delete Purchase Record?")) },
            text = { Text(tr("Catatan belanja dari ${target.pbfName} (${formatDateID(target.date)}) sebesar ${formatIDR(target.total)} akan dihapus. Ini hanya menghapus catatan, stok dan kas tidak berubah.", "The purchase record from ${target.pbfName} (${formatDateID(target.date)}) of ${formatIDR(target.total)} will be deleted. This only deletes the record, stock and cash are unchanged.")) },
            confirmButton = {
                TextButton(onClick = {
                    deleteTarget = null
                    scope.launch {
                        val res = repo.deletePurchase(target.id)
                        if (res is ApiResult.Success) {
                            if (expanded == target.id) expanded = null
                            resumeKey++
                            snackbarHostState.showSnackbar(tr("Catatan pembelian dihapus.", "Purchase record deleted."))
                        } else {
                            snackbarHostState.showSnackbar((res as? ApiResult.Error)?.message ?: tr("Gagal menghapus", "Failed to delete"))
                        }
                    }
                }) { Text(tr("Hapus", "Delete"), color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton(onClick = { deleteTarget = null }) { Text(tr("Batal", "Cancel")) } }
        )
    }

    // Simpan/hapus tanggal jatuh tempo dari editor di detail pembelian.
    val saveDueDate: (Purchase, String) -> Unit = { target, newDue ->
        scope.launch {
            val res = repo.setPurchaseDueDate(target.id, newDue)
            if (res is ApiResult.Success) {
                resumeKey++
                snackbarHostState.showSnackbar(
                    if (newDue.isBlank()) tr("Jatuh tempo dihapus.", "Due date cleared.")
                    else tr("Jatuh tempo disimpan.", "Due date saved.")
                )
            } else {
                snackbarHostState.showSnackbar((res as? ApiResult.Error)?.message ?: tr("Gagal menyimpan jatuh tempo", "Failed to save the due date"))
            }
        }
    }

    if (dueTarget != null) {
        val target = checkNotNull(dueTarget)
        // Initial date diset null bila dueDate kosong agar tombol OK tidak otomatis mengisi tanggal beli.
        val dueEditState = rememberDatePickerState(initialSelectedDateMillis = target.dueDate.takeIf { it.isNotBlank() }?.let { utcMidnightMillis(it) })
        AppDatePickerDialog(
            state = dueEditState,
            onDismiss = { dueTarget = null },
            onConfirm = {
                val millis = dueEditState.selectedDateMillis
                if (millis != null) {
                    dueTarget = null
                    saveDueDate(target, dayKeyID(Date(millis)))
                }
            },
            onClear = if (target.dueDate.isNotBlank()) {
                {
                    dueTarget = null
                    saveDueDate(target, "")
                }
            } else null
        )
    }

    paidTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { paidTarget = null },
            title = { Text(tr("Tandai Lunas?", "Mark as Paid?")) },
            text = { Text(tr("Pembelian dari ${target.pbfName} (${formatDateID(target.date)}) sebesar ${formatIDR(target.total)} akan diubah jadi Cash. Nominalnya masuk ke ringkasan Belanja Hari Ini/Bulan Ini mengikuti tanggal belinya.", "The purchase from ${target.pbfName} (${formatDateID(target.date)}) of ${formatIDR(target.total)} will be changed to Cash. Its amount joins the Today/This Month Purchases summary following its purchase date.")) },
            confirmButton = {
                TextButton(onClick = {
                    paidTarget = null
                    scope.launch {
                        val res = repo.markPurchasePaid(target.id)
                        if (res is ApiResult.Success) {
                            resumeKey++
                            snackbarHostState.showSnackbar(tr("Pembelian ditandai lunas.", "Purchase marked as paid."))
                        } else {
                            snackbarHostState.showSnackbar((res as? ApiResult.Error)?.message ?: tr("Gagal menandai lunas", "Failed to mark as paid"))
                        }
                    }
                }) { Text(tr("Tandai Lunas", "Mark as Paid"), fontWeight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { paidTarget = null }) { Text(tr("Batal", "Cancel")) } }
        )
    }
}


@Composable
fun PurchaseFormSheet(initial: Purchase? = null, onDismiss: () -> Unit, onSaved: () -> Unit) {
    val isEdit = initial != null
    var pbfName by remember(initial?.id) { mutableStateOf(initial?.pbfName ?: "") }
    var invoiceNo by remember(initial?.id) { mutableStateOf(initial?.invoiceNo ?: "") }
    var ppn by remember(initial?.id) {
        mutableStateOf(
            if (initial != null && initial.ppn > 0) {
                val formatted = formatDecimal(initial.ppn.toString())
                TextFieldValue(formatted, TextRange(formatted.length))
            } else TextFieldValue("")
        )
    }
    var paymentType by remember(initial?.id) { mutableStateOf(initial?.paymentType ?: "CASH") }
    var dueDate by remember(initial?.id) { mutableStateOf(initial?.dueDate ?: "") }
    var date by remember(initial?.id) { mutableStateOf(initial?.date ?: dayKeyID(Date())) }
    var rows by remember(initial?.id) {
        mutableStateOf(
            if (initial != null && initial.items.isNotEmpty()) {
                initial.items.map { item ->
                    val priceFormatted = formatDecimal(item.buyPrice.toString())
                    PurchaseItemRow().apply {
                        name = item.medicineName
                        unit = item.unit.ifBlank { "Strip" }
                        qty = item.qty.toString()
                        price = TextFieldValue(priceFormatted, TextRange(priceFormatted.length))
                    }
                }
            } else listOf(PurchaseItemRow())
        )
    }
    var activeRow by remember { mutableStateOf<PurchaseItemRow?>(null) }
    var unitPickerRow by remember { mutableStateOf<PurchaseItemRow?>(null) }
    var meds by remember { mutableStateOf<List<Medicine>>(emptyList()) }
    var showDatePicker by remember { mutableStateOf(false) }
    var showDuePicker by remember { mutableStateOf(false) }
    var formError by remember { mutableStateOf("") }
    var suppliers by remember { mutableStateOf<List<Supplier>>(emptyList()) }
    var showSupplierPicker by remember { mutableStateOf(false) }
    var showAddSupplier by remember { mutableStateOf(false) }
    var newSupplierName by remember { mutableStateOf("") }
    var newSupplierContact by remember { mutableStateOf("") }
    var supplierFormError by remember { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    // Saran nama dan satuan obat hanya untuk melengkapi isian form, tidak mengubah Stok.
    LaunchedEffect(Unit) {
        (repo.listMedicines() as? ApiResult.Success)?.let { res -> meds = res.data.medicines }
        (repo.listSuppliers() as? ApiResult.Success)?.let { res -> suppliers = res.data.suppliers }
    }

    // Field tanggal read-only: ketukan ditangkap lewat interactionSource
    // (pola yang sama seperti field Kadaluwarsa di formulir obat).
    val dateInteraction = remember { MutableInteractionSource() }
    LaunchedEffect(dateInteraction) {
        dateInteraction.interactions.collect { if (it is PressInteraction.Press) showDatePicker = true }
    }
    // Field Tanggal Jatuh Tempo: pola read-only + interactionSource yang sama.
    val dueInteraction = remember { MutableInteractionSource() }
    LaunchedEffect(dueInteraction) {
        dueInteraction.interactions.collect { if (it is PressInteraction.Press) showDuePicker = true }
    }
    val supplierInteraction = remember { MutableInteractionSource() }
    LaunchedEffect(supplierInteraction) {
        supplierInteraction.interactions.collect { if (it is PressInteraction.Press) showSupplierPicker = true }
    }

    val itemsTotal = rows.sumOf { (it.qty.toIntOrNull() ?: 0).toLong() * parseDecimal(it.price.text) }
    val total = itemsTotal + parseDecimal(ppn.text)
    val valid = pbfName.isNotBlank() && rows.all {
        it.name.isNotBlank() && (it.qty.toIntOrNull() ?: 0) > 0 && parseDecimal(it.price.text) > 0
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        sheetMaxWidth = adaptiveSheetMaxWidth(),
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        Column(Modifier.verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(top = 8.dp, bottom = 24.dp).imePadding(), verticalArrangement = Arrangement.spacedBy(SpaceS)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    if (isEdit) tr("Edit Pembelian PBF", "Edit PBF Purchase")
                    else tr("Catat Pembelian PBF", "Record PBF Purchase"),
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1f)
                )
                IconButton(onClick = onDismiss) { Icon(Icons.Default.Close, tr("Tutup", "Close")) }
            }
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            ExpressiveCard(modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(SpaceS)) {
                    Text(tr("Faktur", "Invoice"), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.primary)
                OutlinedTextField(
                    value = pbfName, onValueChange = {}, label = { Text(tr("Nama PBF", "PBF Name")) },
                    placeholder = { Text(tr("Pilih supplier", "Choose a supplier")) },
                    readOnly = true, singleLine = true,
                    trailingIcon = { Icon(Icons.Default.ArrowDropDown, contentDescription = tr("Pilih supplier", "Choose a supplier")) },
                    interactionSource = supplierInteraction,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(invoiceNo, { invoiceNo = it }, label = { Text(tr("Nomor Faktur (boleh kosong)", "Invoice Number (optional)")) }, placeholder = { Text(tr("mis. nomor faktur dari PBF", "e.g. the invoice number from the PBF")) }, singleLine = true, modifier = Modifier.fillMaxWidth())
                OutlinedTextField(
                    value = formatDateID(date), onValueChange = {}, label = { Text(tr("Tanggal Beli", "Purchase Date")) },
                    readOnly = true, singleLine = true,
                    trailingIcon = { Icon(Icons.Default.CalendarMonth, contentDescription = tr("Pilih tanggal", "Pick a date")) },
                    interactionSource = dateInteraction,
                    modifier = Modifier.fillMaxWidth()
                )
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(tr("Pembayaran", "Payment"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    PriceModeChip("Cash", selected = paymentType == "CASH") { paymentType = "CASH" }
                    Spacer(Modifier.width(6.dp))
                    PriceModeChip(tr("Kredit", "Credit"), selected = paymentType == "KREDIT") { paymentType = "KREDIT" }
                }
                if (paymentType == "KREDIT") {
                    OutlinedTextField(
                        value = if (dueDate.isBlank()) "" else formatDateID(dueDate), onValueChange = {}, label = { Text(tr("Tanggal Jatuh Tempo (boleh kosong)", "Due Date (optional)")) },
                        placeholder = { Text(tr("Pilih tanggal", "Pick a date")) },
                        readOnly = true, singleLine = true,
                        trailingIcon = { Icon(Icons.Default.CalendarMonth, contentDescription = tr("Pilih tanggal jatuh tempo", "Pick the due date")) },
                        interactionSource = dueInteraction,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
                }
            }
            ExpressiveCard(modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(SpaceS)) {
                    Text(tr("Item belanja", "Purchased items"), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.primary)
                rows.forEachIndexed { index, row ->
                    Column {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text(tr("Obat ${index + 1}", "Medicine ${index + 1}"), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
                            if (rows.size > 1) {
                                IconButton(
                                    onClick = { rows = rows - row; if (activeRow == row) activeRow = null },
                                    modifier = Modifier.size(44.dp)
                                ) {
                                    Icon(Icons.Default.Delete, tr("Hapus obat ini", "Delete this item"), tint = MaterialTheme.colorScheme.error, modifier = Modifier.size(20.dp))
                                }
                            }
                        }
                        // Kunci remember dan LaunchedEffect pada objek baris agar hapus baris tidak menggeser target sheet.
                        val unitInteraction = remember(row) { MutableInteractionSource() }
                        LaunchedEffect(row, unitInteraction) {
                            unitInteraction.interactions.collect { if (it is PressInteraction.Press) unitPickerRow = row }
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(SpaceS)) {
                            OutlinedTextField(
                                value = row.name,
                                onValueChange = { row.name = it; activeRow = row },
                                label = { Text(tr("Nama Obat", "Medicine Name")) },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = row.unit, onValueChange = {}, label = { Text(tr("Satuan", "Unit")) },
                                readOnly = true, singleLine = true,
                                trailingIcon = { Icon(Icons.Default.ArrowDropDown, contentDescription = tr("Pilih satuan", "Pick a unit")) },
                                interactionSource = unitInteraction,
                                modifier = Modifier.width(118.dp)
                            )
                        }
                        if (activeRow == row && row.name.isNotBlank()) {
                            val suggestions = meds.filter {
                                it.name.contains(row.name.trim(), ignoreCase = true) && !it.name.equals(row.name.trim(), ignoreCase = true)
                            }.take(5)
                            if (suggestions.isNotEmpty()) {
                                Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(SpaceS)) {
                                    suggestions.forEach { s ->
                                        AssistChip(onClick = { row.name = s.name; row.unit = s.unit }, label = { Text(s.name) })
                                    }
                                }
                            }
                        }
                        Spacer(Modifier.height(SpaceS))
                        Row(horizontalArrangement = Arrangement.spacedBy(SpaceS)) {
                            OutlinedTextField(
                                value = row.qty,
                                onValueChange = { row.qty = it.filter { c -> c.isDigit() } },
                                label = { Text(tr("Jumlah", "Quantity")) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = row.price,
                                onValueChange = { row.price = formatDecimalFieldValue(it) },
                                label = { Text(tr("Harga Satuan", "Unit Price")) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.weight(2f)
                            )
                        }
                        val rowSubtotal = (row.qty.toIntOrNull() ?: 0).toLong() * parseDecimal(row.price.text)
                        if (rowSubtotal > 0) {
                            Text("Subtotal: ${formatIDR(rowSubtotal)}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.fillMaxWidth().padding(top = 4.dp), textAlign = TextAlign.End)
                        }
                    }
                }
                OutlinedButton(
                    onClick = { rows = rows + PurchaseItemRow(); activeRow = null },
                    shape = RoundedCornerShape(RadiusCard),
                    modifier = Modifier.fillMaxWidth().heightIn(min = 44.dp)
                ) {
                    Icon(Icons.Default.Add, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(tr("Tambah Obat", "Add Item"))
                }
                }
            }
            ExpressiveCard(modifier = Modifier.fillMaxWidth()) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(SpaceS)) {
                    Text(tr("Ringkasan", "Summary"), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.SemiBold, color = MaterialTheme.colorScheme.primary)
                OutlinedTextField(ppn, { ppn = formatDecimalFieldValue(it) }, label = { Text(tr("Jumlah PPN (Rp)", "PPN/VAT Amount (Rp)")) }, placeholder = { Text("0") }, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), singleLine = true, modifier = Modifier.fillMaxWidth())
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text(tr("Total Belanja", "Total Purchases"), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    Text(formatIDR(total), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
                }
                }
            }
            if (formError.isNotEmpty()) Text(formError, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
            Button(
                onClick = {
                    scope.launch {
                        formError = ""
                        val payload = CreatePurchaseArgs(
                            pbfName = pbfName,
                            date = date,
                            items = rows.map { CreatePurchaseItemArgs(it.name, it.qty.toIntOrNull() ?: 0, parseDecimal(it.price.text), it.unit) },
                            invoiceNo = invoiceNo,
                            ppn = parseDecimal(ppn.text),
                            paymentType = paymentType,
                            dueDate = if (paymentType == "KREDIT") dueDate else ""
                        )
                        val res = if (initial != null) repo.updatePurchase(initial.id, payload) else repo.createPurchase(payload)
                        if (res is ApiResult.Success) onSaved()
                        else formError = (res as? ApiResult.Error)?.message ?: tr("Gagal menyimpan", "Failed to save")
                    }
                },
                enabled = valid,
                modifier = Modifier.fillMaxWidth().padding(top = 8.dp).height(52.dp),
                shape = RoundedCornerShape(28.dp),
            ) { Text(if (isEdit) tr("Simpan Perubahan", "Save Changes") else tr("Simpan", "Save")) }
        }
    }
    if (showDatePicker) {
        val datePickerState = rememberDatePickerState(initialSelectedDateMillis = utcMidnightMillis(date), selectableDates = NoFutureDates)
        AppDatePickerDialog(
            state = datePickerState,
            onDismiss = { showDatePicker = false },
            onConfirm = {
                datePickerState.selectedDateMillis?.let { date = dayKeyID(Date(it)) }
                showDatePicker = false
            }
        )
    }
    if (showDuePicker) {
        val duePickerState = rememberDatePickerState(initialSelectedDateMillis = dueDate.takeIf { it.isNotBlank() }?.let { utcMidnightMillis(it) })
        AppDatePickerDialog(
            state = duePickerState,
            onDismiss = { showDuePicker = false },
            onConfirm = {
                duePickerState.selectedDateMillis?.let { dueDate = dayKeyID(Date(it)) }
                showDuePicker = false
            },
            onClear = { dueDate = ""; showDuePicker = false }
        )
    }
    unitPickerRow?.let { target ->
        val options = if (target.unit in UNITS) UNITS else listOf(target.unit) + UNITS
        OptionPickerSheet(title = tr("Satuan", "Unit"), options = options, selected = target.unit, onSelect = { target.unit = it; unitPickerRow = null }, onDismiss = { unitPickerRow = null })
    }
    if (showSupplierPicker) {
        AlertDialog(
            onDismissRequest = { showSupplierPicker = false },
            title = { Text(tr("Pilih Supplier", "Choose Supplier")) },
            text = {
                Column {
                    if (suppliers.isEmpty()) {
                        Text(
                            tr("Belum ada supplier. Tambah dulu di bawah, atau impor dari riwayat di layar Supplier.", "No suppliers yet. Add one below, or import from history on the Suppliers screen."),
                            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    } else {
                        LazyColumn(modifier = Modifier.fillMaxWidth().heightIn(max = 320.dp)) {
                            items(suppliers, key = { it.id }) { s ->
                                Row(
                                    Modifier.fillMaxWidth().clickable {
                                        pbfName = s.name
                                        showSupplierPicker = false
                                    }.padding(vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(Modifier.weight(1f)) {
                                        Text(s.name, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.Medium)
                                        if (s.contact.isNotBlank()) {
                                            Text(s.contact, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                    }
                                    if (s.name == pbfName) {
                                        Icon(Icons.Default.Check, null, tint = MaterialTheme.colorScheme.primary)
                                    }
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = {
                    showSupplierPicker = false
                    newSupplierName = ""
                    newSupplierContact = ""
                    supplierFormError = ""
                    showAddSupplier = true
                }) {
                    Icon(Icons.Default.Add, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(tr("Tambah supplier baru", "Add a new supplier"))
                }
            },
            dismissButton = { TextButton(onClick = { showSupplierPicker = false }) { Text(tr("Batal", "Cancel")) } }
        )
    }
    if (showAddSupplier) {
        AlertDialog(
            onDismissRequest = { showAddSupplier = false },
            title = { Text(tr("Tambah Supplier", "Add Supplier")) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(SpaceS)) {
                    OutlinedTextField(
                        value = newSupplierName,
                        onValueChange = { newSupplierName = it },
                        label = { Text(tr("Nama PBF", "PBF Name")) },
                        placeholder = { Text(tr("cth: Kimia Farma", "e.g. Kimia Farma")) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = newSupplierContact,
                        onValueChange = { newSupplierContact = it },
                        label = { Text(tr("Kontak (boleh kosong)", "Contact (optional)")) },
                        placeholder = { Text(tr("mis. nomor WA/telepon", "e.g. WhatsApp/phone number")) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    if (supplierFormError.isNotEmpty()) Text(supplierFormError, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
                }
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        scope.launch {
                            supplierFormError = ""
                            val res = repo.createSupplier(SupplierArgs(newSupplierName, newSupplierContact))
                            if (res is ApiResult.Success) {
                                (repo.listSuppliers() as? ApiResult.Success)?.let { suppliers = it.data.suppliers }
                                pbfName = newSupplierName.trim()
                                showAddSupplier = false
                            } else {
                                supplierFormError = (res as? ApiResult.Error)?.message ?: tr("Gagal menyimpan", "Failed to save")
                            }
                        }
                    },
                    enabled = newSupplierName.isNotBlank()
                ) { Text(tr("Simpan", "Save")) }
            },
            dismissButton = { TextButton(onClick = { showAddSupplier = false }) { Text(tr("Batal", "Cancel")) } }
        )
    }
}
