(() => {
  'use strict';

  const UTF8 = new TextEncoder();
  const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, b) => {
    for (let i = 0; i < 8; i++) b = (b >>> 1) ^ (b & 1 ? 0xedb88320 : 0);
    return b >>> 0;
  });

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ bytes[i]) & 0xff];
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function xmlEscape(text) {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function buildZip(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (const { name, data } of entries) {
      const nameBytes = UTF8.encode(name);
      const dataBytes = typeof data === 'string' ? UTF8.encode(data) : data;
      const crc = crc32(dataBytes);

      const local = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5421, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, dataBytes.length, true);
      lv.setUint32(22, dataBytes.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      localParts.push(local, dataBytes);

      const central = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, dataBytes.length, true);
      cv.setUint32(24, dataBytes.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);

      centralParts.push(central);
      offset += local.length + dataBytes.length;
    }

    const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const total = offset + centralSize + eocd.length;
    const out = new Uint8Array(total);
    let pos = 0;
    for (const part of localParts) { out.set(part, pos); pos += part.length; }
    for (const part of centralParts) { out.set(part, pos); pos += part.length; }
    out.set(eocd, pos);
    return out;
  }

  function inlineCell(ref, value) {
    return `<c r="${ref}" t="inlineStr"><is><t>${xmlEscape(value)}</t></is></c>`;
  }

  function buildSampleXlsxBytes() {
    const today = new Date().toISOString().slice(0, 10);
    const headers = [
      'Date', 'Topic', 'Title', 'Description', 'Tags', 'Image file (relative)', 'Image path (Windows)',
    ];
    const sampleRows = [
      [
        today,
        'Cozy woodland fox',
        'Cozy Autumn Fox with Warm Cocoa',
        'A charming woodland fox holding a steaming mug of hot cocoa surrounded by autumn leaves.',
        'cozy fox, autumn fox, hot cocoa, woodland art, cute animal, fall vibes, forest illustration, warm mug, nature lover, cottagecore',
        '01-cozy-autumn-fox.png',
        `D:\\Code\\pod_assets\\DailyBatches\\${today}\\01-cozy-autumn-fox.png`,
      ],
      [
        today,
        'Minimalist botanical sun',
        'Boho Golden Sun and Botanical Leaves',
        'Modern minimalist golden sun framed by delicate botanical line-art leaves.',
        'boho sun, botanical line art, minimalist sun, modern floral, golden sun, earthy decor, nature print, boho aesthetic, clean line art, warm palette',
        '02-boho-golden-sun.png',
        `D:\\Code\\pod_assets\\DailyBatches\\${today}\\02-boho-golden-sun.png`,
      ],
      [
        today,
        'Retro coffee lover',
        'Retro Vintage Coffee Cup Morning Club',
        'Bold retro typography paired with a classic steaming ceramic coffee cup illustration.',
        'coffee lover, morning coffee, retro coffee, vintage cafe, espresso club, caffeine art, cozy morning, barista gift, diner mug, bold retro',
        '03-retro-coffee-club.png',
        `D:\\Code\\pod_assets\\DailyBatches\\${today}\\03-retro-coffee-club.png`,
      ],
    ];

    const rowXml = [];
    rowXml.push(`<row r="2">${inlineCell('A2', `POD Studio Sample Listings | ${today}`)}</row>`);
    rowXml.push(`<row r="4">${headers.map((h, i) => inlineCell(`${String.fromCharCode(65 + i)}4`, h)).join('')}</row>`);
    sampleRows.forEach((vals, idx) => {
      const r = 5 + idx;
      rowXml.push(`<row r="${r}">${vals.map((v, i) => inlineCell(`${String.fromCharCode(65 + i)}${r}`, v)).join('')}</row>`);
    });

    const sheetXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      `<sheetData>${rowXml.join('')}</sheetData>` +
      '</worksheet>';

    const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '</Types>';

    const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>';

    const workbookXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Listings" sheetId="1" r:id="rId1"/></sheets>' +
      '</workbook>';

    const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '</Relationships>';

    return buildZip([
      { name: '[Content_Types].xml', data: contentTypes },
      { name: '_rels/.rels', data: rootRels },
      { name: 'xl/workbook.xml', data: workbookXml },
      { name: 'xl/_rels/workbook.xml.rels', data: workbookRels },
      { name: 'xl/worksheets/sheet1.xml', data: sheetXml },
    ]);
  }

  function downloadSampleWorkbook() {
    const bytes = buildSampleXlsxBytes();
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pod-studio-sample-listings.xlsx';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  window.PodXlsxExport = Object.freeze({ buildSampleXlsxBytes, downloadSampleWorkbook });
})();
