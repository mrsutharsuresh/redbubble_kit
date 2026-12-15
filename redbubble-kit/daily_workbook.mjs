import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { Workbook, SpreadsheetFile } from "@oai/artifact-tool";

const [payloadPath, outputPath, previewPath] = process.argv.slice(2);
const { date, entries } = JSON.parse(await readFile(payloadPath, "utf8"));
const serialDate = (Date.parse(`${date}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86_400_000;
const headers = ["Date", "Topic", "Title", "Description", "Tags", "Image file (relative)", "Image path (Windows)"];
const rows = entries.map((entry) => [
  serialDate, entry.topic, entry.title, entry.description,
  entry.tags.join(", "), entry.image, entry.imagePath,
]);
const workbook = Workbook.create();
const sheet = workbook.worksheets.add("Listings");
sheet.showGridLines = false;
sheet.getRange("A2").values = [[`Redbubble artwork | ${date}`]];
sheet.getRange("A2").format.font = { name: "Arial", size: 16, bold: true, color: "#233749" };

const endRow = 4 + rows.length;
sheet.getRange("A4:G4").values = [headers];
sheet.getRange(`A5:G${endRow}`).values = rows;
const table = sheet.tables.add(`A4:G${endRow}`, true, "DailyListings");
table.style = "TableStyleMedium2";
table.showBandedRows = true;

const dataRange = sheet.getRange(`A5:G${endRow}`);
dataRange.format.font = { name: "Arial", size: 10, color: "#203040" };
dataRange.format.verticalAlignment = "center";
dataRange.format.wrapText = true;
dataRange.format.rowHeight = 72;
sheet.getRange("A4:G4").format.rowHeight = 27;
sheet.getRange(`A5:A${endRow}`).format.numberFormat = "yyyy-mm-dd";
[110, 180, 240, 355, 400, 280, 385].forEach((width, index) => {
  sheet.getRangeByIndexes(3, index, rows.length + 1, 1).format.columnWidthPx = width;
});
sheet.freezePanes.freezeRows(4);
workbook.recalculate();
assert.deepEqual(sheet.getRange("A4:G4").values, [headers]);
assert.deepEqual(dataRange.values, rows);

const preview = await workbook.render({ sheetName: "Listings", range: "A1:F8", scale: 1 });
await writeFile(previewPath, new Uint8Array(await preview.arrayBuffer()));
const output = await SpreadsheetFile.exportXlsx(workbook);
await output.save(outputPath);
