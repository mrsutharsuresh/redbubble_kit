import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { Workbook, SpreadsheetFile } from "@oai/artifact-tool";

const [payloadPath, outputPath, previewPath] = process.argv.slice(2);
const { date, entries, translations } = JSON.parse(await readFile(payloadPath, "utf8"));
const serialDate = (Date.parse(`${date}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;
const includeProducts = entries.some((entry) => entry.productFormat);
const endColumn = includeProducts ? "I" : "G";
const headers = ["Date", "Topic", "Title", "Description", "Tags", "Image file (relative)", "Image path (Windows)"];
const columnWidths = [110, 180, 240, 355, 400, 280, 385];
if (includeProducts) {
  headers.push("Product format", "Lead product");
  columnWidths.push(135, 190);
}
const rows = entries.map((entry) => [
  serialDate, entry.topic, entry.title, entry.description,
  entry.tags.join(", "), entry.image, entry.imagePath,
  ...(includeProducts ? [entry.productFormat ?? "", entry.leadProduct ?? ""] : []),
]);
const workbook = Workbook.create();
const sheet = workbook.worksheets.add("Listings");
sheet.showGridLines = false;
sheet.getRange("A2").values = [[`Redbubble artwork | ${date}`]];
sheet.getRange("A2").format.font = { name: "Arial", size: 16, bold: true, color: "#233749" };

const endRow = 4 + rows.length;
const headerRange = sheet.getRange(`A4:${endColumn}4`);
const dataRange = sheet.getRange(`A5:${endColumn}${endRow}`);
headerRange.values = [headers];
dataRange.values = rows;
const table = sheet.tables.add(`A4:${endColumn}${endRow}`, true, "DailyListings");
table.style = "TableStyleMedium2";
table.showBandedRows = true;

dataRange.format.font = { name: "Arial", size: 10, color: "#203040" };
dataRange.format.verticalAlignment = "center";
dataRange.format.wrapText = true;
dataRange.format.rowHeight = 72;
headerRange.format.rowHeight = 27;
sheet.getRange(`A5:A${endRow}`).format.numberFormat = "yyyy-mm-dd";
columnWidths.forEach((width, index) => {
  sheet.getRangeByIndexes(3, index, rows.length + 1, 1).format.columnWidthPx = width;
});
sheet.freezePanes.freezeRows(4);

if (translations.length) {
  const localeSheet = workbook.worksheets.add("Translations");
  localeSheet.showGridLines = false;
  localeSheet.getRange("A2").values = [[`Localized listing copy | ${date}`]];
  localeSheet.getRange("A2").format.font = { name: "Arial", size: 16, bold: true, color: "#233749" };
  localeSheet.getRange("A3").values = [[
    "Keep localized tags in this sheet. The default listing uses English tags.",
  ]];
  const headers = ["Image file (relative)", "Language", "Title", "Description", "Tags"];
  const last = translations.length + 4;
  const data = localeSheet.getRange(`A5:E${last}`);
  localeSheet.getRange("A4:E4").values = [headers];
  data.values = translations;
  const localeTable = localeSheet.tables.add(`A4:E${last}`, true, "LocalizedListings");
  localeTable.style = "TableStyleMedium2";
  localeTable.showBandedRows = true;
  data.format.font = { name: "Arial", size: 10, color: "#203040" };
  data.format.verticalAlignment = "center";
  data.format.wrapText = true;
  data.format.rowHeight = 72;
  localeSheet.getRange("A4:E4").format.rowHeight = 27;
  [280, 85, 260, 410, 390].forEach((width, index) => {
    localeSheet.getRangeByIndexes(3, index, translations.length + 1, 1).format.columnWidthPx = width;
  });
  localeSheet.freezePanes.freezeRows(4);
  assert.deepEqual(localeSheet.getRange("A4:E4").values, [headers]);
  assert.deepEqual(data.values, translations);
}

workbook.recalculate();
assert.deepEqual(headerRange.values, [headers]);
assert.deepEqual(dataRange.values, rows);

const previewRange = includeProducts ? "A1:I8" : "A1:F8";
const preview = await workbook.render({ sheetName: "Listings", range: previewRange, scale: 1 });
await writeFile(previewPath, new Uint8Array(await preview.arrayBuffer()));
if (translations.length) {
  const translationPreview = await workbook.render({ sheetName: "Translations", range: "A1:E9", scale: 1 });
  await writeFile(join(dirname(previewPath), "translations-preview.png"),
    new Uint8Array(await translationPreview.arrayBuffer()));
}
const output = await SpreadsheetFile.exportXlsx(workbook);
await output.save(outputPath);
