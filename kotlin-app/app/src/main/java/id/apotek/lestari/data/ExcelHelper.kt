package id.apotek.lestari.data

import org.apache.poi.ss.usermodel.BorderStyle
import org.apache.poi.ss.usermodel.CellType
import org.apache.poi.ss.usermodel.DataFormatter
import org.apache.poi.ss.usermodel.DateUtil
import org.apache.poi.ss.usermodel.FillPatternType
import org.apache.poi.ss.usermodel.IndexedColors
import org.apache.poi.ss.usermodel.PrintOrientation
import org.apache.poi.ss.usermodel.Row
import org.apache.poi.ss.util.CellRangeAddress
import org.apache.poi.ss.util.CellRangeAddressList
import org.apache.poi.ss.usermodel.WorkbookFactory
import org.apache.poi.xssf.usermodel.XSSFColor
import org.apache.poi.xssf.usermodel.XSSFWorkbook
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.text.SimpleDateFormat
import java.time.DateTimeException
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.ResolverStyle
import java.util.Locale
import java.util.TimeZone

/**
 * Import, ekspor, dan template .xlsx Stok Obat yang kompatibel dengan web app.
 * Import membaca kolom dari nama header sehingga file lama tanpa Harga Beli tetap diterima.
 */
object ExcelHelper {
    const val MIME_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    const val SHEET_STOK = "Stok Obat"
    const val SHEET_PETUNJUK = "Petunjuk"
    const val SHEET_REKAP_HARIAN = "Rekap Harian"
    const val SHEET_REKAP_OBAT = "Per Obat"

    /** Lindungi ekspor Excel dari formula injection (teks diawali =, +, -, @, tab, CR). */
    internal fun sanitasiSelTeks(nilai: String): String {
        if (nilai.isEmpty()) return nilai
        return when (nilai[0]) {
            '=', '+', '-', '@', '\t', '\r' -> "'$nilai"
            else -> nilai
        }
    }

    val HEADERS = arrayOf(
        "Nama Obat", "Kategori", "Satuan",
        "Harga Jual", "Harga Jual Grosir", "Harga Beli", "Stok", "Tanggal Kadaluarsa"
    )

    // Harus selaras dengan CATEGORIES/UNITS di Screens.kt untuk dropdown validasi dan petunjuk.
    val KATEGORI_LIST = arrayOf(
        "Umum", "Obat Bebas", "Obat Bebas Terbatas", "Obat Keras", "Antibiotik",
        "Vitamin", "Pereda Nyeri", "Obat Batuk & Flu", "Pencernaan", "Kulit",
        "Mata", "Lainnya"
    )
    val SATUAN_LIST = arrayOf(
        "Strip", "Botol", "Vial", "Ampul", "Box", "Tablet", "Kapsul", "Tube",
        "Drop", "Sachet", "Pcs"
    )

    private val TEMPLATE_EXAMPLES = listOf(
        arrayOf<Any>("Paracetamol 500mg", "Pereda Nyeri", "Strip", 12000, 10500, 8000, 50, "2027-12-31"),
        arrayOf<Any>("Amoxicillin 500mg", "Antibiotik", "Strip", 22000, 19000, 15000, 30, "2026-11-30"),
        arrayOf<Any>("Vitamin C 1000mg", "Vitamin", "Botol", 50000, 42000, 35000, 20, "2028-06-30"),
    )

    private val PETUNJUK = listOf(
        "Template Import Stok Obat — Petunjuk",
        "",
        "1. Isi data obat di sheet 'Stok Obat', satu obat per baris.",
        "2. Template ini sudah berisi stok obat saat ini (atau 3 baris contoh jika stok masih kosong).",
        "   Edit, tambah, atau hapus baris sesuai kebutuhan, lalu simpan sebelum import.",
        "3. Kolom wajib: Nama Obat. Kolom lain boleh kosong (akan diisi nilai bawaan).",
        "   - Kategori: " + KATEGORI_LIST.joinToString(", "),
        "   - Satuan: " + SATUAN_LIST.joinToString(", "),
        "   - Harga Jual: angka saja, contoh 12000 atau 12.000 (boleh pakai titik ribuan)",
        "   - Harga Jual Grosir: harga khusus pembelian banyak (boleh kosong = tidak ada harga grosir)",
        "   - Harga Beli: harga modal per satuan, dipakai menghitung HPP dan Laba Kotor (boleh kosong = 0)",
        "   - Stok: angka bulat",
        "   - Tanggal Kadaluarsa: format YYYY-MM-DD, contoh 2027-12-31 (boleh kosong)",
        "   - Kategori dan Satuan punya daftar pilihan — ketuk panah di sel untuk memilih; nilai di luar daftar ditolak.",
        "   - Baris judul kolom dibekukan (tetap terlihat saat menggulir) dan bisa difilter.",
        "4. Simpan file, lalu di aplikasi buka Stok > Import Excel dan pilih file ini.",
        "5. Jika obat dengan Nama + Kategori + Satuan yang sama sudah ada di stok, data obat itu diperbarui; jika belum ada, ditambahkan sebagai obat baru.",
    )

    /** Template berisi stok saat ini (supaya tinggal diedit lalu di-import lagi untuk
     *  sinkron), atau 3 baris contoh jika stok masih kosong. Dilengkapi sheet Petunjuk. */
    fun templateBytes(medicines: List<Medicine>): ByteArray {
        val wb = XSSFWorkbook()
        val rows = if (medicines.isEmpty()) TEMPLATE_EXAMPLES else medicines.map { m ->
            arrayOf<Any>(
                m.name, m.category, m.unit,
                m.sellPrice, m.wholesalePrice, m.buyPrice, m.stock, m.expiryDate ?: ""
            )
        }
        buildStockSheet(wb, rows)
        val info = wb.createSheet(SHEET_PETUNJUK)
        PETUNJUK.forEachIndexed { i, line -> info.createRow(i).createCell(0).setCellValue(line) }
        info.setColumnWidth(0, 110 * 256)
        return wbBytes(wb)
    }

    /** Ekspor seluruh stok saat ini ke .xlsx satu sheet (termasuk kolom Harga Beli dan Barcode). */
    fun exportBytes(medicines: List<Medicine>): ByteArray {
        val wb = XSSFWorkbook()
        val rows = medicines.map { m ->
            arrayOf<Any>(
                m.name, m.category, m.unit,
                m.sellPrice, m.wholesalePrice, m.buyPrice, m.stock, m.expiryDate ?: "", m.barcode ?: ""
            )
        }
        // "Harga Beli" di samping Harga Jual Grosir (indeks 5);
        // "Barcode" paling ujung; tanggal kadaluarsa di indeks 7.
        buildStockSheet(wb, rows, HEADERS + "Barcode", intArrayOf(32, 20, 10, 14, 16, 14, 10, 18, 20))
        return wbBytes(wb)
    }

    /** Ekspor rekap penjualan .xlsx dua sheet ("Rekap Harian" dan "Per Obat") beserta total HPP/Laba Kotor. */
    fun rekapPenjualanBytes(rekap: RekapPenjualan, judulPeriode: String): ByteArray {
        val wb = XSSFWorkbook()
        buildRekapSheet(
            wb, SHEET_REKAP_HARIAN, "Rekap Penjualan \u2014 $judulPeriode",
            arrayOf("Tanggal", "Transaksi", "Item Terjual", "Total Penjualan (Rp)", "HPP (Rp)", "Laba Kotor (Rp)"),
            intArrayOf(18, 12, 14, 22, 22, 22),
            rekap.daily.map { listOf<Any>(it.date, it.transactions, it.itemsSold, it.revenue, it.hpp, it.revenue - it.hpp) },
            dateCol = 0,
            totalRow = listOf<Any>("TOTAL", rekap.totalTransactions, rekap.totalItemsSold, rekap.totalRevenue, rekap.totalHpp, rekap.totalRevenue - rekap.totalHpp)
        )
        buildRekapSheet(
            wb, SHEET_REKAP_OBAT, "Per Obat \u2014 $judulPeriode",
            arrayOf("Nama Obat", "Kategori", "Item Terjual", "Total Penjualan (Rp)", "HPP (Rp)", "Laba Kotor (Rp)"),
            intArrayOf(32, 20, 14, 22, 22, 22),
            rekap.byMedicine.map { listOf<Any>(it.name, it.category, it.qty, it.revenue, it.hpp, it.revenue - it.hpp) },
            dateCol = -1,
            // Pakai total rekap agregat agar selalu sinkron dengan total sheet Rekap Harian.
            totalRow = listOf<Any>("TOTAL", "", rekap.byMedicine.sumOf { it.qty }, rekap.totalRevenue, rekap.totalHpp, rekap.totalRevenue - rekap.totalHpp)
        )
        return wbBytes(wb)
    }

    /** Bangun satu sheet rekap berformat tanggal Excel asli dengan header berulang dan baris total. */
    private fun buildRekapSheet(
        wb: XSSFWorkbook,
        sheetName: String,
        title: String,
        headers: Array<String>,
        widths: IntArray,
        rows: List<List<Any>>,
        dateCol: Int,
        totalRow: List<Any>
    ) {
        val sheet = wb.createSheet(sheetName)
        // Gunakan setter warna eksplisit + XSSFColor(byte[]) karena java.awt.Color tidak tersedia di Android.
        fun xwarna(r: Int, g: Int, b: Int) =
            XSSFColor(byteArrayOf(r.toByte(), g.toByte(), b.toByte()), null)
        val biruBaja = xwarna(46, 117, 182)
        val biruMuda = xwarna(217, 226, 243)
        val navyTeks = xwarna(31, 56, 100)
        val abuBaris = xwarna(242, 242, 242)
        val titleStyle = wb.createCellStyle().apply {
            setFont(wb.createFont().apply {
                bold = true
                fontHeightInPoints = 14
                setColor(navyTeks)
            })
        }
        val titleRow = sheet.createRow(0)
        titleRow.createCell(0).apply { setCellValue(title); cellStyle = titleStyle }
        sheet.addMergedRegion(CellRangeAddress(0, 0, 0, headers.size - 1))
        val headerStyle = wb.createCellStyle().apply {
            setFont(wb.createFont().apply {
                bold = true
                color = IndexedColors.WHITE.index
            })
            setFillForegroundColor(biruBaja)
            fillPattern = FillPatternType.SOLID_FOREGROUND
        }
        val header = sheet.createRow(1)
        headers.forEachIndexed { i, h ->
            header.createCell(i).apply { setCellValue(h); cellStyle = headerStyle }
        }
        val numberStyle = wb.createCellStyle().apply {
            dataFormat = wb.createDataFormat().getFormat("#,##0")
        }
        val numberStyleBand = wb.createCellStyle().apply {
            dataFormat = wb.createDataFormat().getFormat("#,##0")
            setFillForegroundColor(abuBaris)
            fillPattern = FillPatternType.SOLID_FOREGROUND
        }
        val boldNumberStyle = wb.createCellStyle().apply {
            setFont(wb.createFont().apply { bold = true; setColor(navyTeks) })
            dataFormat = wb.createDataFormat().getFormat("#,##0")
            setFillForegroundColor(biruMuda)
            fillPattern = FillPatternType.SOLID_FOREGROUND
            borderTop = BorderStyle.MEDIUM
            setTopBorderColor(navyTeks)
        }
        val boldStyle = wb.createCellStyle().apply {
            setFont(wb.createFont().apply { bold = true; setColor(navyTeks) })
            setFillForegroundColor(biruMuda)
            fillPattern = FillPatternType.SOLID_FOREGROUND
            borderTop = BorderStyle.MEDIUM
            setTopBorderColor(navyTeks)
        }
        val dateStyle = wb.createCellStyle().apply {
            dataFormat = wb.createDataFormat().getFormat("yyyy-mm-dd")
        }
        val dateStyleBand = wb.createCellStyle().apply {
            dataFormat = wb.createDataFormat().getFormat("yyyy-mm-dd")
            setFillForegroundColor(abuBaris)
            fillPattern = FillPatternType.SOLID_FOREGROUND
        }
        val textStyleBand = wb.createCellStyle().apply {
            setFillForegroundColor(abuBaris)
            fillPattern = FillPatternType.SOLID_FOREGROUND
        }
        fun writeRow(rowIdx: Int, values: List<Any>, bold: Boolean, banded: Boolean = false) {
            val row = sheet.createRow(rowIdx)
            values.forEachIndexed { c, v ->
                val cell = row.createCell(c)
                when (v) {
                    is Int -> {
                        cell.setCellValue(v.toDouble())
                        cell.cellStyle = if (bold) boldNumberStyle else if (banded) numberStyleBand else numberStyle
                    }
                    is Long -> {
                        cell.setCellValue(v.toDouble())
                        cell.cellStyle = if (bold) boldNumberStyle else if (banded) numberStyleBand else numberStyle
                    }
                    else -> {
                        val s = v.toString()
                        if (c == dateCol) {
                            val parsed = runCatching { LocalDate.parse(s, DateTimeFormatter.ISO_LOCAL_DATE) }.getOrNull()
                            if (parsed != null) {
                                cell.setCellValue(DateUtil.getExcelDate(parsed))
                                cell.cellStyle = if (banded) dateStyleBand else dateStyle
                            } else {
                                cell.setCellValue(sanitasiSelTeks(s))
                                if (bold) cell.cellStyle = boldStyle
                            }
                        } else {
                            cell.setCellValue(sanitasiSelTeks(s))
                            if (bold) cell.cellStyle = boldStyle
                            else if (banded) cell.cellStyle = textStyleBand
                        }
                    }
                }
            }
        }
        rows.forEachIndexed { i, values -> writeRow(i + 2, values, false, i % 2 == 1) }
        writeRow(rows.size + 2, totalRow, true)
        widths.forEachIndexed { i, w -> sheet.setColumnWidth(i, w * 256) }
        sheet.createFreezePane(0, 2)
        sheet.setAutoFilter(CellRangeAddress(1, rows.size + 1, 0, headers.size - 1))
        // XSSFPrintSetup menggunakan fitWidth/fitHeight (bukan fitToWidth/fitToHeight).
        sheet.printSetup.orientation = PrintOrientation.LANDSCAPE
        sheet.setFitToPage(true)
        sheet.printSetup.fitWidth = 1
        sheet.printSetup.fitHeight = 0
        sheet.setRepeatingRows(CellRangeAddress(0, 1, 0, headers.size - 1))
    }

    data class ParsedImport(val items: List<MedicineArgs>, val skippedRows: List<Int>)

    /** Baca file .xlsx berdasarkan nama header; baris kosong diabaikan dan baris cacat dicatat ke skippedRows. */
    fun parseImport(bytes: ByteArray): ParsedImport {
        val items = mutableListOf<MedicineArgs>()
        val skipped = mutableListOf<Int>()
        ByteArrayInputStream(bytes).use { input ->
            val wb = WorkbookFactory.create(input)
            try {
            val sheet = wb.getSheet(SHEET_STOK)
                ?: wb.getSheet("Input Stok Obat")
                ?: wb.getSheetAt(0)
                // Paksa locale Indonesia agar DataFormatter tidak memformat angka #,##0 sebagai "12,000".
                val formatter = DataFormatter(Locale("id", "ID"))
                fun normalizeHeader(raw: String): String =
                    raw.trim().removeSuffix("*").trim().lowercase()
                var headerRowIdx = -1
                var colIndex = mutableMapOf<String, Int>()
                val maxScan = minOf(10, sheet.lastRowNum)
                for (r in 0..maxScan) {
                    val candidate = mutableMapOf<String, Int>()
                    sheet.getRow(r)?.forEach { cell ->
                        val h = normalizeHeader(formatter.formatCellValue(cell))
                        if (h.isNotEmpty() && !candidate.containsKey(h)) {
                            candidate[h] = cell.columnIndex
                        }
                    }
                    if (candidate.containsKey("nama obat")) {
                        headerRowIdx = r
                        colIndex = candidate
                        break
                    }
                }
                if (headerRowIdx < 0) {
                    throw IllegalArgumentException(
                        "File bukan template Stok Obat: kolom 'Nama Obat' tidak ditemukan"
                    )
                }
                fun colOf(vararg aliases: String): Int? =
                    aliases.firstNotNullOfOrNull { colIndex[it] }
                val nameCol = colOf("nama obat") ?: 0
                val catCol = colOf("kategori", "golongan")
                val typeCol = colOf("jenis obat")
                val unitCol = colOf("satuan")
                val sellCol = colOf("harga jual", "harga jual ecer")
                val grosirCol = colOf("harga jual grosir", "harga grosir")
                val beliCol = colOf("harga beli")
                val stockCol = colOf("stok")
                val expiryCol = colOf("tanggal kadaluarsa", "kadaluarsa (yyyy-mm-dd)", "kadaluarsa")
                val barcodeCol = colOf("barcode")
                fun textAt(row: Row, colIdx: Int): String {
                    val cell = row.getCell(colIdx) ?: return ""
                    return formatter.formatCellValue(cell).trim()
                }
                val knownCols = listOfNotNull(nameCol, catCol, typeCol, unitCol, sellCol, grosirCol, beliCol, stockCol, expiryCol, barcodeCol)
                for (rowIdx in (headerRowIdx + 1)..sheet.lastRowNum) {
                    val row = sheet.getRow(rowIdx) ?: continue
                    val name = textAt(row, nameCol)
                    if (name.isBlank()) {
                        val anyValue = knownCols.any { textAt(row, it).isNotEmpty() }
                        if (anyValue) skipped.add(row.rowNum + 1)
                        continue
                    }
                    if (name.equals("TOTAL", ignoreCase = true)) continue
                    val category = catCol?.let { textAt(row, it) }.orEmpty().ifBlank { "Umum" }
                    val medicineType = typeCol?.let { textAt(row, it) }.orEmpty().trim()
                    val unit = unitCol?.let { textAt(row, it) }.orEmpty().ifBlank { "Strip" }
                    fun parseOptionalInt(colIdx: Int?): Int? {
                        val txt = colIdx?.let { textAt(row, it) }.orEmpty()
                        return if (txt.isBlank()) 0 else txt.toIntOrNullStrict()
                    }
                    val sell = parseOptionalInt(sellCol)
                    val stock = parseOptionalInt(stockCol)
                    val grosir = parseOptionalInt(grosirCol)
                    val beli = parseOptionalInt(beliCol)
                    if (sell == null || stock == null || grosir == null || beli == null) {
                        skipped.add(row.rowNum + 1)
                        continue
                    }
                    val expiryRaw = expiryCol?.let { textAt(row, it) }.orEmpty()
                    val expiry = if (expiryRaw.isBlank() || expiryCol == null) {
                        null
                    } else {
                        readExpiry(row, expiryCol, formatter)
                    }
                    if (expiryRaw.isNotBlank() && expiry == null) {
                        skipped.add(row.rowNum + 1)
                        continue
                    }
                    val barcode = barcodeCol?.let { textAt(row, it) }.orEmpty().ifBlank { null }
                    items.add(MedicineArgs(name, category, unit, sell, stock, expiry, barcode = barcode, wholesalePrice = grosir, buyPrice = beli, medicineType = medicineType))
                }
            } finally {
                wb.close()
            }
        }
        return ParsedImport(items, skipped)
    }

    private fun buildStockSheet(
        wb: XSSFWorkbook,
        rows: List<Array<Any>>,
        headers: Array<String> = HEADERS,
        widths: IntArray = intArrayOf(32, 20, 10, 14, 16, 14, 10, 18)
    ) {
        val sheet = wb.createSheet(SHEET_STOK)
        // Set warna teks header eksplisit agar tidak hilang di penampil Excel dengan tema gelap/terang.
        val headerStyle = wb.createCellStyle().apply {
            setFont(wb.createFont().apply {
                bold = true
                color = IndexedColors.BLACK.index
            })
            fillForegroundColor = IndexedColors.PALE_BLUE.index
            fillPattern = FillPatternType.SOLID_FOREGROUND
        }
        val header = sheet.createRow(0)
        headers.forEachIndexed { i, h ->
            header.createCell(i).apply { setCellValue(h); cellStyle = headerStyle }
        }
        // Tulis tanggal kadaluarsa sebagai serial Excel agar bisa diurutkan/difilter langsung.
        val numberStyle = wb.createCellStyle().apply {
            dataFormat = wb.createDataFormat().getFormat("#,##0")
        }
        val dateStyle = wb.createCellStyle().apply {
            dataFormat = wb.createDataFormat().getFormat("yyyy-mm-dd")
        }
        rows.forEachIndexed { r, values ->
            val row = sheet.createRow(r + 1)
            values.forEachIndexed { c, v ->
                val cell = row.createCell(c)
                when (v) {
                    is Int -> { cell.setCellValue(v.toDouble()); cell.cellStyle = numberStyle }
                    is Long -> { cell.setCellValue(v.toDouble()); cell.cellStyle = numberStyle }
                    else -> {
                        val s = v.toString()
                        if (c == 7 && s.isNotBlank()) {
                            val parsed = runCatching { LocalDate.parse(s, DateTimeFormatter.ISO_LOCAL_DATE) }.getOrNull()
                            if (parsed != null) {
                                cell.setCellValue(DateUtil.getExcelDate(parsed))
                                cell.cellStyle = dateStyle
                            } else cell.setCellValue(sanitasiSelTeks(s))
                        } else cell.setCellValue(sanitasiSelTeks(s))
                    }
                }
            }
        }
        widths.forEachIndexed { i, w ->
            sheet.setColumnWidth(i, w * 256)
        }
        sheet.createFreezePane(0, 1)
        sheet.setAutoFilter(CellRangeAddress(0, 0, 0, headers.size - 1))
        val validationHelper = sheet.dataValidationHelper
        fun addDropdown(col: Int, items: Array<String>) {
            val constraint = validationHelper.createExplicitListConstraint(items)
            val range = CellRangeAddressList(1, 1000, col, col)
            val validation = validationHelper.createValidation(constraint, range)
            validation.showErrorBox = true
            validation.suppressDropDownArrow = false
            sheet.addValidationData(validation)
        }
        addDropdown(1, KATEGORI_LIST)
        addDropdown(2, SATUAN_LIST)
    }

    private fun wbBytes(wb: XSSFWorkbook): ByteArray {
        val out = ByteArrayOutputStream()
        wb.write(out)
        wb.close()
        val bytes = out.toByteArray()
        // Gagal eksplisit jika output kosong (misalnya akibat kelas POI terhapus R8).
        require(bytes.isNotEmpty()) { "File Excel kosong (POI tidak menulis apa-apa)" }
        return bytes
    }

    /** Parser bilangan bulat Indonesia (pemisah ribuan '.'); kembalikan null jika tidak valid atau desimal. */
    private fun String.toIntOrNullStrict(): Int? {
        val s = replace(" ", "").trim()
        if (s.isEmpty()) return null
        if (s.startsWith("-")) return null
        if (s.any { !it.isDigit() && it != '.' && it != ',' }) return null
        val normalized = when {
            s.contains(',') && s.contains('.') -> s.replace(".", "").replace(',', '.')
            s.contains(',') -> s.replace(',', '.')
            s.contains('.') && s.matches(Regex("\\d{1,3}(\\.\\d{3})+")) -> s.replace(".", "")
            else -> s
        }
        val value = normalized.toDoubleOrNull() ?: return null
        if (value < 0 || value % 1.0 != 0.0) return null
        if (value > Int.MAX_VALUE.toDouble()) return null
        return value.toInt()
    }

    private fun readExpiry(row: Row, colIdx: Int, formatter: DataFormatter): String? {
        val cell = row.getCell(colIdx) ?: return null
        if (cell.cellType == CellType.NUMERIC && DateUtil.isCellDateFormatted(cell)) {
            return SimpleDateFormat("yyyy-MM-dd", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("Asia/Jakarta")
            }.format(cell.dateCellValue)
        }
        return normalizeDate(formatter.formatCellValue(cell))
    }

    /** Normalisasi tanggal dengan validasi kalender ketat (DD/MM/YYYY didahulukan); kembalikan "yyyy-MM-dd" atau null. */
    private fun normalizeDate(raw: String): String? {
        val s = raw.trim()
        if (s.isEmpty()) return null
        if (s.matches(Regex("\\d{4}-\\d{2}-\\d{2}"))) {
            return try {
                LocalDate.parse(s, DateTimeFormatter.ISO_LOCAL_DATE.withResolverStyle(ResolverStyle.STRICT)).toString()
            } catch (e: DateTimeException) {
                null
            }
        }
        Regex("(\\d{2})/(\\d{2})/(\\d{4})").matchEntire(s)?.let {
            // DD/MM/YYYY (Indonesia); bila hari > 12 maka pasti DD/MM,
            // bila keduanya <= 12 tetap dianggap DD/MM.
            return strictDate(it.groupValues[3], it.groupValues[2], it.groupValues[1])
        }
        Regex("(\\d{4})/(\\d{2})/(\\d{2})").matchEntire(s)?.let {
            return strictDate(it.groupValues[1], it.groupValues[2], it.groupValues[3])
        }
        Regex("(\\d{2})-(\\d{2})-(\\d{4})").matchEntire(s)?.let {
            return strictDate(it.groupValues[3], it.groupValues[2], it.groupValues[1])
        }
        return null
    }

    /** Validasi kalender ketat via LocalDate; kembalikan "yyyy-MM-dd" atau null. */
    private fun strictDate(year: String, month: String, day: String): String? {
        return try {
            LocalDate.of(year.toInt(), month.toInt(), day.toInt()).toString()
        } catch (e: DateTimeException) {
            null
        }
    }
}
