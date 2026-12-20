(() => {
  'use strict';

  const LISTING_HEADERS = [
    'Date', 'Topic', 'Title', 'Description', 'Tags', 'Image file (relative)', 'Image path (Windows)',
  ];
  const TRANSLATION_HEADERS = ['Image file (relative)', 'Language', 'Title', 'Description', 'Tags'];
  const HEADER_ROW = 4;
  const MAX_LISTINGS = 30;
  const MAX_ARCHIVE_BYTES = 8 * 1024 * 1024;
  const MAX_PART_BYTES = 2 * 1024 * 1024;
  const MAX_EXPANDED_BYTES = 16 * 1024 * 1024;
  const MAX_PARTS = 128;
  const DAY_MS = 86_400_000;
  const SPREADSHEET_NS = [
    'http://schemas.openxmlformats.org/spreadsheetml/2006/main',
    'http://purl.oclc.org/ooxml/spreadsheetml/main',
  ];
  const DOCUMENT_REL_NS = [
    'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    'http://purl.oclc.org/ooxml/officeDocument/relationships',
  ];
  const PACKAGE_REL_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const UTF8 = new TextDecoder('utf-8', { fatal: true });
  const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
    for (let bit = 0; bit < 8; bit++) {
      byte = (byte >>> 1) ^ (byte & 1 ? 0xedb88320 : 0);
    }
    return byte;
  });

  function require(condition, message) {
    if (!condition) throw new Error(message);
  }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 0xff];
    return (crc ^ 0xffffffff) >>> 0;
  }

  function zipIndex(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = (offset) => view.getUint16(offset, true);
    const u32 = (offset) => view.getUint32(offset, true);
    const formatError = 'The workbook ZIP is damaged or has an unsupported structure.';
    const unsupported = 'The workbook ZIP uses an unsupported ZIP64, encryption, or compression format.';
    let end = bytes.length - 22;
    const minimum = Math.max(0, end - 65_535);
    while (end >= minimum) {
      if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break;
      end--;
    }
    require(end >= minimum, 'Choose an intact .xlsx workbook.');

    const count = u16(end + 10);
    const directorySize = u32(end + 12);
    const directoryStart = u32(end + 16);
    require(!u16(end + 4) && !u16(end + 6) && u16(end + 8) === count, formatError);
    require(count !== 0xffff && directorySize !== 0xffffffff && directoryStart !== 0xffffffff, unsupported);
    require(count > 0 && count <= MAX_PARTS, 'The workbook ZIP contains an unsupported number of parts.');
    require(directoryStart + directorySize === end, formatError);

    function checkExtra(start, length) {
      const endOfExtra = start + length;
      while (start < endOfExtra) {
        require(start + 4 <= endOfExtra, formatError);
        require(u16(start) !== 1, unsupported);
        start += 4 + u16(start + 2);
      }
      require(start === endOfExtra, formatError);
    }

    const parts = new Map();
    const intervals = [];
    let expandedBytes = 0;
    let entry = directoryStart;
    for (let index = 0; index < count; index++) {
      require(entry + 46 <= end && u32(entry) === 0x02014b50, formatError);
      const flags = u16(entry + 8);
      const method = u16(entry + 10);
      const checksum = u32(entry + 16);
      const compressed = u32(entry + 20);
      const size = u32(entry + 24);
      const nameLength = u16(entry + 28);
      const extraLength = u16(entry + 30);
      const commentLength = u16(entry + 32);
      const header = u32(entry + 42);
      const next = entry + 46 + nameLength + extraLength + commentLength;
      require(next <= end && nameLength && !u16(entry + 34), formatError);
      require(!(flags & ~0x080e) && (method === 0 || method === 8) &&
        compressed !== 0xffffffff && size !== 0xffffffff && header !== 0xffffffff, unsupported);
      expandedBytes += size;
      require(size <= MAX_PART_BYTES && expandedBytes <= MAX_EXPANDED_BYTES,
        'The workbook expands beyond the size supported for a daily listings file.');
      require(method === 8 || compressed === size, formatError);

      const nameBytes = bytes.subarray(entry + 46, entry + 46 + nameLength);
      let name;
      try {
        name = UTF8.decode(nameBytes);
      } catch {
        throw new Error(formatError);
      }
      const segments = name.replace(/\/$/, '').split('/');
      require(!/[\\:\x00-\x1f\x7f?#]/.test(name) &&
        segments.every((segment) => segment && segment !== '.' && segment !== '..') &&
        !parts.has(name), formatError);
      checkExtra(entry + 46 + nameLength, extraLength);

      require(header + 30 <= directoryStart && u32(header) === 0x04034b50, formatError);
      const localExtraLength = u16(header + 28);
      const start = header + 30 + nameLength + localExtraLength;
      const dataEnd = start + compressed;
      require(dataEnd <= directoryStart && u16(header + 6) === flags &&
        u16(header + 8) === method && u16(header + 26) === nameLength &&
        nameBytes.every((byte, offset) => byte === bytes[header + 30 + offset]), formatError);
      checkExtra(header + 30 + nameLength, localExtraLength);

      let entryEnd = dataEnd;
      if (flags & 8) {
        // Streaming ZIP writers can place the CRC and sizes after the compressed data.
        const matchesDescriptor = (offset) => offset + 12 <= directoryStart &&
          u32(offset) === checksum && u32(offset + 4) === compressed && u32(offset + 8) === size;
        require([0, checksum].includes(u32(header + 14)) &&
          [0, compressed].includes(u32(header + 18)) && [0, size].includes(u32(header + 22)), formatError);
        const signed = dataEnd + 4 <= directoryStart && u32(dataEnd) === 0x08074b50 &&
          matchesDescriptor(dataEnd + 4);
        require(signed || matchesDescriptor(dataEnd), formatError);
        entryEnd += signed ? 16 : 12;
      } else {
        require(u32(header + 14) === checksum && u32(header + 18) === compressed &&
          u32(header + 22) === size, formatError);
      }

      parts.set(name, { name, method, checksum, size, start, dataEnd });
      intervals.push({ start: header, end: entryEnd });
      entry = next;
    }
    require(entry === end, formatError);
    intervals.sort((first, second) => first.start - second.start);
    require(intervals.every((interval, index) => !index || intervals[index - 1].end <= interval.start), formatError);
    return parts;
  }

  async function inflatePart(compressed, part) {
    let decompressor;
    try {
      decompressor = new DecompressionStream('deflate-raw');
    } catch {
      throw new Error('Update Chrome or Edge to open compressed Excel workbooks.');
    }

    const reader = new Blob([compressed]).stream().pipeThrough(decompressor).getReader();
    const output = new Uint8Array(part.size);
    let written = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (written + value.byteLength > output.length) {
          await reader.cancel();
          throw new Error('Unexpected expanded size.');
        }
        output.set(value, written);
        written += value.byteLength;
      }
    } catch {
      throw new Error(`The workbook has damaged compressed data in "${part.name}".`);
    } finally {
      reader.releaseLock();
    }
    require(written === output.length, `The workbook has truncated data in "${part.name}".`);
    return output;
  }

  async function readXml(bytes, parts, name) {
    const part = parts.get(name);
    require(part && !name.endsWith('/'), `The workbook is missing its "${name}" part.`);
    const compressed = bytes.subarray(part.start, part.dataEnd);
    const content = part.method === 8 ? await inflatePart(compressed, part) : compressed;
    require(crc32(content) === part.checksum, `The workbook has a damaged "${name}" part.`);
    let xml;
    try {
      const utf16 = content[0] === 0xff && content[1] === 0xfe ? 'utf-16le'
        : content[0] === 0xfe && content[1] === 0xff ? 'utf-16be' : null;
      xml = (utf16 ? new TextDecoder(utf16, { fatal: true }) : UTF8).decode(content);
    } catch {
      throw new Error(`The workbook has invalid text encoding in "${name}".`);
    }
    require(!/<!DOCTYPE|<!ENTITY/i.test(xml), `The workbook contains unsupported XML declarations in "${name}".`);
    const parsed = new DOMParser().parseFromString(xml, 'application/xml');
    require(!parsed.getElementsByTagNameNS('*', 'parsererror').length,
      `The workbook contains malformed XML in "${name}".`);
    return parsed.documentElement;
  }

  function children(element, name) {
    return Array.from(element.children).filter((node) => node.namespaceURI === element.namespaceURI && node.localName === name);
  }

  function readRelationships(root) {
    require(root.namespaceURI === PACKAGE_REL_NS && root.localName === 'Relationships',
      'The workbook contains an invalid relationship part.');
    const relationships = new Map();
    for (const element of children(root, 'Relationship')) {
      const id = element.getAttribute('Id');
      require(id && !relationships.has(id), 'The workbook contains invalid or duplicate relationship IDs.');
      relationships.set(id, element);
    }
    return relationships;
  }

  function hasRelationshipType(relationship, type) {
    return relationship && DOCUMENT_REL_NS.some((namespace) =>
      relationship.getAttribute('Type') === `${namespace}/${type}`);
  }

  function relationshipOfType(relationships, type, required = true) {
    const matches = Array.from(relationships.values()).filter((element) => hasRelationshipType(element, type));
    require(matches.length <= 1 && (!required || matches.length === 1),
      `The workbook must contain one ${type} relationship.`);
    return matches[0];
  }

  function relationshipPath(relationship, sourceName) {
    const target = relationship.getAttribute('Target');
    const mode = relationship.getAttribute('TargetMode') || 'Internal';
    const error = 'The workbook points to an invalid or external part.';
    require(mode === 'Internal' && target && !/[\\:\x00-\x1f\x7f?#%]/.test(target), error);
    const absolute = target.startsWith('/');
    const segments = absolute ? [] : sourceName.split('/').slice(0, -1);
    for (const segment of (absolute ? target.slice(1) : target).split('/')) {
      require(segment, error);
      if (segment === '..') {
        require(segments.length, error);
        segments.pop();
      } else if (segment !== '.') {
        segments.push(segment);
      }
    }
    require(segments.length, error);
    return segments.join('/');
  }

  function relationshipsName(sourceName) {
    const segments = sourceName.split('/');
    const filename = segments.pop();
    return [...segments, '_rels', `${filename}.rels`].join('/');
  }

  function cellText(node, location) {
    require(!node.children.length, `${location} contains an invalid cell value.`);
    return node.textContent;
  }

  function decodeCellText(value) {
    return value.replace(/_x([\da-f]{4})_/gi, (_, code) => String.fromCharCode(parseInt(code, 16)));
  }

  function richText(node, location) {
    const pieces = [];
    for (const part of node.children) {
      if (part.namespaceURI !== node.namespaceURI) continue;
      if (part.localName === 't') pieces.push(cellText(part, location));
      if (part.localName === 'r') pieces.push(...children(part, 't').map((text) => cellText(text, location)));
    }
    return pieces.map(decodeCellText).join('');
  }

  function readCell(cell, sharedStrings, location) {
    require(!children(cell, 'f').length, `${location} contains a formula. Paste its value as plain text or a date.`);
    const type = cell.getAttribute('t') || 'n';
    const values = children(cell, 'v');
    const inline = children(cell, 'is');
    require(values.length + inline.length <= 1, `${location} contains multiple cell values.`);
    if (type === 'inlineStr' && inline.length) return { text: richText(inline[0], location), type };
    require(!inline.length, `${location} contains invalid inline text.`);
    if (!values.length) return { text: '', type };
    const value = cellText(values[0], location);
    if (type === 's') {
      const index = Number(value);
      require(/^\d+$/.test(value) && index < sharedStrings.length, `${location} refers to a missing shared string.`);
      return { text: sharedStrings[index], type };
    }
    require(['str', 'n', 'd'].includes(type), `${location} needs a text, number, or date value.`);
    return { text: type === 'str' ? decodeCellText(value) : value, type };
  }

  function listingDate(value, date1904, rowNumber) {
    const location = `Listings cell A${rowNumber}`;
    if (value.type === 'n') {
      require(/^\+?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value.text),
        `${location} contains an invalid Excel date.`);
      const day = Math.floor(Number(value.text));
      require(day >= (date1904 ? 0 : 1) && day <= 2_958_465 && (date1904 || day !== 60),
        `${location} contains an invalid Excel date.`);
      const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 31);
      const elapsed = !date1904 && day > 60 ? day - 1 : day;
      const date = new Date(epoch + elapsed * DAY_MS).toISOString();
      require(date[0] !== '+', `${location} contains an invalid Excel date.`);
      return date.slice(0, 10);
    }

    const isoDate = /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)?)?$/.exec(value.text)?.[1];
    const timestamp = isoDate ? Date.parse(`${isoDate}T00:00:00Z`) : NaN;
    require(Number.isFinite(timestamp) && !isoDate.startsWith('0000-') &&
      new Date(timestamp).toISOString().slice(0, 10) === isoDate, `${location} needs a valid date in YYYY-MM-DD format.`);
    return isoDate;
  }

  function validWindowsName(name) {
    return name.length > 0 && name.length <= 255 && !/[<>:"/\\|?*\x00-\x1f]/.test(name) &&
      !/[ .]$/.test(name) && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name);
  }

  function imageIdentity(value) {
    return value.toLowerCase().normalize('NFC');
  }

  function validateImagePath(path, image, rowNumber) {
    const normalized = path.replaceAll('/', '\\');
    const drive = /^[a-z]:\\/i.test(normalized);
    const unc = normalized.startsWith('\\\\');
    const segments = normalized.slice(drive ? 3 : 2).split('\\');
    require((drive || (unc && segments.length >= 3)) && segments.every(validWindowsName),
      `Listings cell G${rowNumber} needs an absolute Windows image path.`);
    require(imageIdentity(segments.at(-1)) === imageIdentity(image),
      `Listings cell G${rowNumber} must end with the image filename from F${rowNumber}.`);
  }

  function* readRows(sheet, sheetName, headers, sharedStrings) {
    const sheetData = children(sheet, 'sheetData');
    require(sheetData.length === 1, `The ${sheetName} worksheet is missing its cell data.`);
    const lastColumn = String.fromCharCode(64 + headers.length);
    const headerError = `The ${sheetName} worksheet needs the daily batch headers in A4:${lastColumn}4.`;
    let previousRow = 0;
    let foundHeader = false;

    for (const row of children(sheetData[0], 'row')) {
      const rowNumber = Number(row.getAttribute('r'));
      require(Number.isInteger(rowNumber) && rowNumber > previousRow && rowNumber <= 1_048_576,
        `The ${sheetName} worksheet contains invalid or out-of-order row numbers.`);
      previousRow = rowNumber;
      if (rowNumber < HEADER_ROW) continue;
      if (rowNumber > HEADER_ROW) require(foundHeader, headerError);

      const cells = Array.from({ length: headers.length }, () => ({ text: '', type: 'str' }));
      const occupied = new Set();
      for (const cell of children(row, 'c')) {
        const address = cell.getAttribute('r') || '';
        const match = /^([A-Z]{1,3})([1-9]\d*)$/.exec(address);
        require(match && Number(match[2]) === rowNumber && !occupied.has(address),
          `${sheetName} row ${rowNumber} contains an invalid or duplicate cell address.`);
        occupied.add(address);
        if (match[1].length !== 1 || match[1] > lastColumn) continue;
        const index = match[1].charCodeAt(0) - 65;
        cells[index] = readCell(cell, sharedStrings, `${sheetName} cell ${address}`);
      }

      if (rowNumber === HEADER_ROW) {
        headers.forEach((header, index) => {
          const column = String.fromCharCode(65 + index);
          require(cells[index].text === header, `${sheetName} cell ${column}4 needs the header "${header}".`);
        });
        foundHeader = true;
        continue;
      }

      const values = cells.map(({ text }) => text.trim());
      if (!values.some(Boolean)) continue;
      values.forEach((value, index) => {
        require(!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value),
          `${sheetName} row ${rowNumber} contains invalid characters in "${headers[index]}".`);
      });
      yield { rowNumber, values, firstCellType: cells[0].type };
    }

    require(foundHeader, headerError);
  }

  function readMetadata(title, description, tagValue, location, rowNumber) {
    require([...title].length <= 100, `${location} cell C${rowNumber} needs a title of 100 characters or fewer.`);
    require([...description].length <= 250, `${location} cell D${rowNumber} needs a description of 250 characters or fewer.`);
    if (!tagValue) return { title, description, tags: [] };
    const tags = tagValue.split(',').map((tag) => tag.trim());
    require(tags.length <= 15 && tags.every((tag) => tag && [...tag].length <= 50),
      `${location} cell E${rowNumber} needs 1–15 comma-separated tags of at most 50 characters each.`);
    require(new Set(tags.map((tag) => tag.toLowerCase())).size === tags.length,
      `${location} cell E${rowNumber} contains duplicate tags.`);
    return { title, description, tags };
  }

  function readListings(sheet, sharedStrings, date1904) {
    const listings = [];
    const images = new Map();
    for (const { rowNumber, values, firstCellType } of readRows(sheet, 'Listings', LISTING_HEADERS, sharedStrings)) {
      require(listings.length < MAX_LISTINGS,
        `Listings row ${rowNumber} exceeds the ${MAX_LISTINGS}-listing daily batch limit.`);
      values.forEach((value, index) => {
        require(value, `Listings row ${rowNumber} is missing "${LISTING_HEADERS[index]}".`);
      });
      const [dateValue, topic, title, description, tagValue, image, imagePath] = values;
      const metadata = readMetadata(title, description, tagValue, 'Listings', rowNumber);
      require(/\.png$/i.test(image) && validWindowsName(image),
        `Listings cell F${rowNumber} needs a plain .png filename.`);
      const nameKey = imageIdentity(image);
      validateImagePath(imagePath, image, rowNumber);
      const duplicate = images.get(nameKey);
      require(!duplicate, `Listings row ${rowNumber} repeats the image from row ${duplicate}.`);
      images.set(nameKey, rowNumber);
      listings.push({
        date: listingDate({ text: dateValue, type: firstCellType }, date1904, rowNumber),
        topic, ...metadata, image, imagePath, rowNumber,
      });
    }

    require(listings.length, 'The Listings worksheet does not contain any artwork rows.');
    return listings;
  }

  function readTranslations(sheet, sharedStrings, listings) {
    const byImage = new Map(listings.map((listing) => [listing.image, listing]));
    for (const { rowNumber, values } of readRows(sheet, 'Translations', TRANSLATION_HEADERS, sharedStrings)) {
      const [image, languageValue, title, description, tagValue] = values;
      const listing = byImage.get(image);
      require(listing, `Translations cell A${rowNumber} must exactly match an image filename in Listings.`);
      const language = languageValue.toLowerCase();
      require(/^[a-z]{2,3}$/.test(language), `Translations cell B${rowNumber} needs a two- or three-letter language code.`);
      require(title || description || tagValue, `Translations row ${rowNumber} needs a title, description, or tags.`);
      const translations = listing.translations ??= [];
      require(!translations.some((translation) => translation.language === language),
        `Translations row ${rowNumber} repeats language "${language}" for "${image}".`);
      translations.push({ language, ...readMetadata(title, description, tagValue, 'Translations', rowNumber) });
    }
  }

  async function importListings(file) {
    require(file instanceof Blob && file.size >= 22, 'Choose an intact .xlsx workbook.');
    require(file.size <= MAX_ARCHIVE_BYTES, 'Choose a daily listings workbook of 8 MB or less.');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const parts = zipIndex(bytes);
    const rootRelationships = readRelationships(await readXml(bytes, parts, '_rels/.rels'));
    const workbookName = relationshipPath(relationshipOfType(rootRelationships, 'officeDocument'), '');
    const workbook = await readXml(bytes, parts, workbookName);
    const namespace = SPREADSHEET_NS.indexOf(workbook.namespaceURI);
    require(namespace >= 0 && workbook.localName === 'workbook', 'Choose an Excel workbook with a Listings worksheet.');

    const sheets = children(workbook, 'sheets');
    require(sheets.length === 1, 'The workbook is missing its worksheet list.');
    const worksheets = children(sheets[0], 'sheet');
    const workbookRelationships = readRelationships(await readXml(bytes, parts, relationshipsName(workbookName)));
    const usedWorksheetPaths = new Set();
    async function openWorksheet(name, required = true) {
      const matches = worksheets.filter((sheet) => sheet.getAttribute('name') === name);
      require(matches.length <= 1 && (!required || matches.length === 1), `The workbook needs one worksheet named "${name}".`);
      if (!matches.length) return null;
      const sheetId = matches[0].getAttributeNS(DOCUMENT_REL_NS[namespace], 'id');
      require(sheetId, `The ${name} worksheet is missing its relationship ID.`);
      const relationship = workbookRelationships.get(sheetId);
      require(hasRelationshipType(relationship, 'worksheet'), `The ${name} worksheet is missing its worksheet relationship.`);
      const path = relationshipPath(relationship, workbookName);
      require(!usedWorksheetPaths.has(path), `The ${name} worksheet shares a part with another worksheet.`);
      usedWorksheetPaths.add(path);
      const sheet = await readXml(bytes, parts, path);
      require(sheet.localName === 'worksheet' && sheet.namespaceURI === workbook.namespaceURI,
        `The workbook contains an invalid ${name} worksheet.`);
      return sheet;
    }
    const listingSheet = await openWorksheet('Listings');
    const translationSheet = await openWorksheet('Translations', false);

    let sharedStrings = [];
    const sharedRelationship = relationshipOfType(workbookRelationships, 'sharedStrings', false);
    if (sharedRelationship) {
      const shared = await readXml(bytes, parts, relationshipPath(sharedRelationship, workbookName));
      require(shared.localName === 'sst' && shared.namespaceURI === workbook.namespaceURI,
        'The workbook contains an invalid shared strings part.');
      sharedStrings = children(shared, 'si').map((string) => richText(string, 'A workbook shared string'));
    }
    const dateSetting = children(workbook, 'workbookPr')[0]?.getAttribute('date1904');
    const listings = readListings(listingSheet, sharedStrings, dateSetting === '1' || dateSetting === 'true');
    if (translationSheet) readTranslations(translationSheet, sharedStrings, listings);
    return listings;
  }

  window.RedbubbleXlsx = Object.freeze({ importListings });
})();
