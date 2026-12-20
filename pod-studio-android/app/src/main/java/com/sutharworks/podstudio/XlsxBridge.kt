package com.sutharworks.podstudio

import android.annotation.SuppressLint
import android.content.Context
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.w3c.dom.Element
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.time.LocalDate
import java.util.zip.ZipInputStream
import javax.xml.parsers.DocumentBuilderFactory

/**
 * Parses Redbubble/POD .xlsx workbooks natively on a background thread (instant, zero WebView
 * DecompressionStream/threading hangs on Android 12) while keeping schema parity with xlsx-import.js,
 * and reuses xlsx-export.js for sample workbook generation.
 */
class XlsxBridge(private val context: Context) {

    private val mainHandler = Handler(Looper.getMainLooper())

    fun parseXlsx(bytes: ByteArray, onResult: (List<ListingItem>?, String?) -> Unit) {
        Thread {
            try {
                val items = parseWorkbookNative(bytes)
                mainHandler.post { onResult(items, null) }
            } catch (e: Exception) {
                mainHandler.post { onResult(null, e.message ?: "Failed to parse workbook") }
            }
        }.start()
    }

    private fun parseWorkbookNative(bytes: ByteArray): List<ListingItem> {
        val parts = readZipEntries(bytes)
        val workbookBytes = parts["xl/workbook.xml"]
            ?: throw IllegalArgumentException("Invalid .xlsx: missing xl/workbook.xml")

        val dbf = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }
        val workbookDoc = dbf.newDocumentBuilder().parse(ByteArrayInputStream(workbookBytes))

        var date1904 = false
        val wbPrList = workbookDoc.getElementsByTagNameNS("*", "workbookPr")
        if (wbPrList.length > 0) {
            val attr = (wbPrList.item(0) as Element).getAttribute("date1904")
            date1904 = attr == "1" || attr.equals("true", ignoreCase = true)
        }

        val relsMap = mutableMapOf<String, String>()
        parts["xl/_rels/workbook.xml.rels"]?.let { relBytes ->
            val relDoc = dbf.newDocumentBuilder().parse(ByteArrayInputStream(relBytes))
            val relNodes = relDoc.getElementsByTagNameNS("*", "Relationship")
            for (i in 0 until relNodes.length) {
                val el = relNodes.item(i) as Element
                val id = el.getAttribute("Id")
                val target = el.getAttribute("Target").trimStart('/')
                if (id.isNotBlank() && target.isNotBlank()) {
                    relsMap[id] = if (target.startsWith("xl/")) target else "xl/$target"
                }
            }
        }

        val sheetPaths = mutableMapOf<String, String>()
        val sheetNodes = workbookDoc.getElementsByTagNameNS("*", "sheet")
        for (i in 0 until sheetNodes.length) {
            val el = sheetNodes.item(i) as Element
            val name = el.getAttribute("name")
            val rId = el.getAttributeNS(
                "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
                "id"
            ).ifBlank { el.getAttribute("r:id") }
            val path = relsMap[rId]
            if (name.isNotBlank() && path != null) {
                sheetPaths[name] = path
            }
        }

        val listingsPath = sheetPaths["Listings"]
            ?: parts.keys.firstOrNull { it.equals("xl/worksheets/sheet1.xml", ignoreCase = true) }
            ?: throw IllegalArgumentException("The workbook needs a worksheet named \"Listings\".")

        val sharedStrings = parts["xl/sharedStrings.xml"]?.let { ssBytes ->
            parseSharedStrings(dbf, ssBytes)
        } ?: emptyList()

        val listingRows = readSheetRows(dbf, parts[listingsPath]
            ?: throw IllegalArgumentException("Missing Listings worksheet data."), sharedStrings, maxColIndex = 6)

        val items = mutableListOf<ListingItem>()
        for (row in listingRows) {
            val dateRaw = row.values[0].trim()
            val topic = row.values[1].trim()
            val title = row.values[2].trim()
            val description = row.values[3].trim()
            val tagStr = row.values[4].trim()
            val image = row.values[5].trim()
            if (title.isEmpty() && image.isEmpty()) continue
            val dateStr = formatExcelDate(dateRaw, row.firstCellType, date1904)
            val tags = tagStr.split(",").map { it.trim() }.filter { it.isNotEmpty() }
            items.add(
                ListingItem(
                    number = items.size + 1,
                    id = "$dateStr::$image",
                    date = dateStr,
                    topic = topic,
                    title = title,
                    description = description,
                    tags = tags,
                    imageName = image
                )
            )
        }
        if (items.isEmpty()) {
            throw IllegalArgumentException("The Listings worksheet does not contain any artwork rows.")
        }

        val translationsPath = sheetPaths["Translations"]
        if (translationsPath != null && parts.containsKey(translationsPath)) {
            val trRows = readSheetRows(dbf, parts[translationsPath]!!, sharedStrings, maxColIndex = 4)
            val byImage = items.associateBy { it.imageName }
            val trMap = mutableMapOf<String, MutableList<ListingTranslation>>()
            for (row in trRows) {
                val image = row.values[0].trim()
                val lang = row.values[1].trim().lowercase()
                val title = row.values[2].trim()
                val desc = row.values[3].trim()
                val tagStr = row.values[4].trim()
                if (image.isEmpty() || lang.isEmpty() || !byImage.containsKey(image)) continue
                val tags = tagStr.split(",").map { it.trim() }.filter { it.isNotEmpty() }
                trMap.getOrPut(image) { mutableListOf() }.add(
                    ListingTranslation(language = lang, title = title, description = desc, tags = tags)
                )
            }
            return items.map { item ->
                val trList = trMap[item.imageName]
                if (trList != null) item.copy(translations = trList) else item
            }
        }

        return items
    }

    private fun readZipEntries(bytes: ByteArray): Map<String, ByteArray> {
        val map = mutableMapOf<String, ByteArray>()
        ZipInputStream(ByteArrayInputStream(bytes)).use { zis ->
            val buf = ByteArray(8192)
            while (true) {
                val entry = zis.nextEntry ?: break
                if (!entry.isDirectory) {
                    val out = ByteArrayOutputStream()
                    while (true) {
                        val n = zis.read(buf)
                        if (n <= 0) break
                        out.write(buf, 0, n)
                    }
                    map[entry.name.replace('\\', '/').trimStart('/')] = out.toByteArray()
                }
                zis.closeEntry()
            }
        }
        return map
    }

    private fun parseSharedStrings(dbf: DocumentBuilderFactory, ssBytes: ByteArray): List<String> {
        val doc = dbf.newDocumentBuilder().parse(ByteArrayInputStream(ssBytes))
        val siNodes = doc.getElementsByTagNameNS("*", "si")
        val list = ArrayList<String>(siNodes.length)
        for (i in 0 until siNodes.length) {
            val si = siNodes.item(i) as Element
            val tNodes = si.getElementsByTagNameNS("*", "t")
            val sb = StringBuilder()
            for (j in 0 until tNodes.length) {
                sb.append(tNodes.item(j).textContent ?: "")
            }
            list.add(sb.toString())
        }
        return list
    }

    private data class SheetRow(val values: Array<String>, val firstCellType: String)

    private fun readSheetRows(
        dbf: DocumentBuilderFactory,
        sheetBytes: ByteArray,
        sharedStrings: List<String>,
        maxColIndex: Int
    ): List<SheetRow> {
        val doc = dbf.newDocumentBuilder().parse(ByteArrayInputStream(sheetBytes))
        val rowNodes = doc.getElementsByTagNameNS("*", "row")
        val result = mutableListOf<SheetRow>()
        for (i in 0 until rowNodes.length) {
            val rowEl = rowNodes.item(i) as Element
            val rowNum = rowEl.getAttribute("r").toIntOrNull() ?: continue
            if (rowNum < 5) continue

            val values = Array(maxColIndex + 1) { "" }
            var firstType = "n"
            val children = rowEl.childNodes
            for (j in 0 until children.length) {
                val node = children.item(j) as? Element ?: continue
                if (node.localName != "c") continue
                val ref = node.getAttribute("r")
                val colLetters = ref.takeWhile { it.isLetter() }
                if (colLetters.length != 1) continue
                val colIdx = colLetters[0].uppercaseChar() - 'A'
                if (colIdx !in 0..maxColIndex) continue

                val type = node.getAttribute("t").ifBlank { "n" }
                if (colIdx == 0) firstType = type
                values[colIdx] = readCellText(node, type, sharedStrings)
            }
            if (values.any { it.isNotBlank() }) {
                result.add(SheetRow(values, firstType))
            }
        }
        return result
    }

    private fun readCellText(cellEl: Element, type: String, sharedStrings: List<String>): String {
        return when (type) {
            "s" -> {
                val idx = cellEl.getElementsByTagNameNS("*", "v").item(0)?.textContent?.trim()?.toIntOrNull()
                if (idx != null && idx in sharedStrings.indices) sharedStrings[idx] else ""
            }
            "inlineStr" -> {
                val tNodes = cellEl.getElementsByTagNameNS("*", "t")
                buildString {
                    for (k in 0 until tNodes.length) append(tNodes.item(k).textContent ?: "")
                }
            }
            else -> cellEl.getElementsByTagNameNS("*", "v").item(0)?.textContent ?: ""
        }
    }

    private fun formatExcelDate(raw: String, cellType: String, date1904: Boolean): String {
        if (raw.isBlank()) return ""
        if (Regex("""^\d{4}-\d{2}-\d{2}$""").matches(raw)) return raw
        if (cellType == "n") {
            val serial = raw.toDoubleOrNull()?.toLong()
            if (serial != null) {
                val base = if (date1904) LocalDate.of(1904, 1, 1) else LocalDate.of(1899, 12, 30)
                return base.plusDays(serial).toString()
            }
        }
        return raw
    }

    @SuppressLint("SetJavaScriptEnabled")
    fun buildSampleXlsx(onResult: (ByteArray?, String?) -> Unit) {
        val webView = WebView(context)
        webView.settings.javaScriptEnabled = true
        val exportJs = context.assets.open("extension/xlsx-export.js").bufferedReader().use { it.readText() }

        webView.addJavascriptInterface(object {
            @JavascriptInterface
            fun onBuilt(b64: String) {
                webView.post {
                    onResult(Base64.decode(b64, Base64.DEFAULT), null)
                    webView.destroy()
                }
            }

            @JavascriptInterface
            fun onError(err: String) {
                webView.post {
                    onResult(null, err)
                    webView.destroy()
                }
            }
        }, "AndroidBridge")

        val html = """
            <!doctype html><html><head><script>$exportJs</script></head><body>
            <script>
            try {
              const bytes = window.PodXlsxExport.buildSampleXlsxBytes();
              let bin = '';
              for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
              AndroidBridge.onBuilt(btoa(bin));
            } catch (e) {
              AndroidBridge.onError(e && e.message ? e.message : String(e));
            }
            </script></body></html>
        """.trimIndent()

        webView.loadDataWithBaseURL("https://localhost/", html, "text/html", "UTF-8", null)
    }
}
