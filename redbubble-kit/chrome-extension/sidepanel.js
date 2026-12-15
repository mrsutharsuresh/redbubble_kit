(() => {
  'use strict';

  const NEW_WORK_URL = 'https://www.redbubble.com/portfolio/images/new';
  const MANAGE_WORKS_URL = 'https://www.redbubble.com/portfolio/manage_works';
  const USPTO_URL = 'https://tmsearch.uspto.gov/';
  const LANG_NAMES = { de: 'Deutsch (DE)', fr: 'Français (FR)', es: 'Español (ES)' };
  const DAILY_LIMIT = 30;
  const EXCEL_QUEUE_KEY = 'rbcomp:active-excel:v1';

  let works = [];
  let ledger = null;
  let activeId = null;
  let objectUrls = [];
  let renderSeq = 0;
  let loadSeq = 0;
  let excelQueue = null;
  let queueWrites = Promise.resolve();

  const els = {
    quotaBadge: document.getElementById('quota-badge'),
    btnLoadFolder: document.getElementById('btn-load-folder'),
    btnLoadJson: document.getElementById('btn-load-json'),
    btnLoadExcel: document.getElementById('btn-load-excel'),
    inputFolder: document.getElementById('input-folder'),
    inputJson: document.getElementById('input-json'),
    inputExcel: document.getElementById('input-excel'),
    importStatus: document.getElementById('import-status'),
    queueBar: document.getElementById('queue-bar'),
    queueNote: document.getElementById('queue-note'),
    workSelect: document.getElementById('work-select'),
    hideRecorded: document.getElementById('hide-recorded'),
    hideRecordedLabel: document.getElementById('hide-recorded-label'),
    emptyState: document.getElementById('empty-state'),
    dropZone: document.getElementById('drop-zone'),
    workView: document.getElementById('work-view'),
    bottombar: document.getElementById('bottombar'),
    footerMeta: document.getElementById('footer-meta'),
    btnResetChecks: document.getElementById('btn-reset-checks'),
  };

  // --- storage abstraction (chrome.storage.local in extension, localStorage fallback) ---
  async function loadState(key) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      try {
        const res = await chrome.storage.local.get(key);
        return res[key] || {};
      } catch (_) { /* fall through */ }
    }
    try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch (_) { return {}; }
  }

  async function saveState(key, value) {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      try { await chrome.storage.local.set({ [key]: value }); return; } catch (_) { /* fall through */ }
    }
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (_) { /* ignore */ }
  }

  // --- clipboard helper ---
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) { /* fallback */ }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
    ta.remove();
    return ok;
  }

  // --- safe DOM builder (never uses innerHTML for untrusted text) ---
  function h(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'className') node.className = v;
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) node.setAttribute(k, '');
      else node.setAttribute(k, String(v));
    }
    for (const child of children.flat()) {
      if (child === null || child === undefined || child === false) continue;
      node.appendChild(typeof child === 'string' || typeof child === 'number'
        ? document.createTextNode(String(child)) : child);
    }
    return node;
  }

  function slug(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'item';
  }

  function stripBold(text) {
    return String(text || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1');
  }

  function revokeUrls() {
    for (const u of objectUrls) {
      try { URL.revokeObjectURL(u); } catch (_) { /* ignore */ }
    }
    objectUrls = [];
  }

  function makeCopyBtn(text, label = 'Copy', extraClass = 'copy', stateKey = null, stateObj = null, chipKey = null) {
    const btn = h('button', { type: 'button', className: extraClass, dataset: { label } }, label);
    if (chipKey && stateObj && stateObj[chipKey]) btn.classList.add('used');
    btn.addEventListener('click', async () => {
      const ok = await copyText(text);
      if (ok && chipKey && stateKey && stateObj) {
        btn.classList.add('used');
        stateObj[chipKey] = true;
        saveState(stateKey, stateObj);
      }
      btn.textContent = ok ? 'Copied' : 'Copy failed';
      btn.classList.toggle('copied', ok);
      btn.classList.toggle('failed', !ok);
      clearTimeout(btn._t);
      btn._t = setTimeout(() => {
        btn.textContent = label;
        btn.classList.remove('copied', 'failed');
      }, 1200);
    });
    return btn;
  }

  function makeCheckbox(checkKey, labelText, stateKey, stateObj) {
    const cb = h('input', { type: 'checkbox' });
    cb.checked = !!stateObj[checkKey];
    cb.addEventListener('change', () => {
      stateObj[checkKey] = cb.checked;
      saveState(stateKey, stateObj);
    });
    return h('label', { className: 'field-label' }, cb, labelText);
  }

  function makeCheckLi(checkKey, contentNodes, stateKey, stateObj) {
    const cb = h('input', { type: 'checkbox' });
    cb.checked = !!stateObj[checkKey];
    cb.addEventListener('change', () => {
      stateObj[checkKey] = cb.checked;
      saveState(stateKey, stateObj);
    });
    return h('li', {}, cb, h('span', {}, ...contentNodes));
  }

  // --- file / folder parsing ---
  function reportImport(message, error = false) {
    els.importStatus.textContent = message;
    els.importStatus.hidden = !message;
    els.importStatus.classList.toggle('error', error);
  }

  function showQueue() {
    updateQuotaBadge();
    populateSelector();
    els.emptyState.hidden = true;
    els.queueBar.hidden = false;
    els.workView.hidden = false;
    els.bottombar.hidden = false;
    els.btnResetChecks.hidden = !!excelQueue;
    renderSelected();
  }

  function workbookId(row) {
    return JSON.stringify([row.date, row.imagePath.replace(/\//g, '\\').toLowerCase()]);
  }

  function rememberQueue() {
    const snapshot = excelQueue ? {
      name: excelQueue.name,
      rows: excelQueue.rows,
      activeId,
      hideUploaded: els.hideRecorded.checked,
    } : {};
    queueWrites = queueWrites.then(() => saveState(EXCEL_QUEUE_KEY, snapshot));
  }

  async function showWorkbook(rows, name, seq, savedQueue = {}) {
    const groups = [...new Set(rows.map((row) => {
      const parent = row.imagePath.replace(/\//g, '\\').toLowerCase().split('\\').slice(0, -1).join('\\');
      return JSON.stringify([row.date, parent]);
    }))].sort();
    const progressKey = `rbcomp:excel-done:v1:${JSON.stringify(groups)}`;
    await queueWrites;
    const savedProgress = await loadState(progressKey);
    if (seq !== loadSeq) return;
    revokeUrls();
    ledger = null;
    excelQueue = {
      name, rows, progressKey,
      uploaded: new Set(Array.isArray(savedProgress) ? savedProgress : []),
    };
    works = rows.map((row, index) => ({ id: workbookId(row), row, number: index + 1 }));
    activeId = savedQueue.activeId || null;
    els.hideRecorded.checked = savedQueue.hideUploaded !== false;
    els.hideRecordedLabel.textContent = 'Hide uploaded';
    reportImport('');
    showQueue();
    rememberQueue();
  }

  async function loadFiles(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const seq = ++loadSeq;

    const byRel = new Map();
    for (const f of files) {
      const rel = (f.webkitRelativePath || f.name).replace(/\\/g, '/');
      byRel.set(rel, f);
    }
    const resolvedName = 'listing.resolved.json';
    const workbookFiles = files.filter((f) => /\.xlsx$/i.test(f.name) && !f.name.startsWith('~$'));
    if (![...byRel.keys()].some((rel) => rel === resolvedName || rel.endsWith(`/${resolvedName}`))) {
      if (workbookFiles.length !== 1) {
        reportImport(workbookFiles.length
          ? 'This folder has multiple workbooks. Use Load Excel to choose one.'
          : 'Choose a daily listing workbook or a folder containing prepared listing JSON files.', true);
        return;
      }
      const file = workbookFiles[0];
      reportImport(`Reading ${file.name}…`);
      try {
        const rows = await window.RedbubbleXlsx.importListings(file);
        if (seq === loadSeq) await showWorkbook(rows, file.name, seq);
      } catch (error) {
        if (seq === loadSeq) reportImport(error?.message || 'Could not read this workbook.', true);
      }
      return;
    }
    reportImport('Reading prepared listings…');

    // Parse redbubble-uploads.json if present
    let loadedLedger = null;
    const loadedUrls = [];
    for (const [rel, f] of byRel.entries()) {
      if (rel.endsWith('/redbubble-uploads.json') || rel === 'redbubble-uploads.json') {
        try { loadedLedger = JSON.parse(await f.text()); } catch (_) { loadedLedger = null; }
        break;
      }
    }

    // Group by parent directory of each listing.resolved.json
    const loaded = [];
    for (const [rel, f] of byRel.entries()) {
      if (!rel.endsWith('/listing.resolved.json') && rel !== 'listing.resolved.json') continue;
      let listing;
      try { listing = JSON.parse(await f.text()); } catch (_) { continue; }
      if (!listing || typeof listing !== 'object' || Array.isArray(listing)) continue;
      const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '';
      const lookup = (name) => {
        if (!name) return null;
        return byRel.get(dir ? `${dir}/${name}` : name) || null;
      };
      let qa = null;
      const qaFile = lookup('qa-report.json');
      if (qaFile) {
        try { qa = JSON.parse(await qaFile.text()); } catch (_) { qa = null; }
      }
      const previews = {};
      const previewMap = listing.previews || {};
      const mainPrev = lookup(previewMap.main || 'preview-main.png');
      if (mainPrev) {
        previews.main = URL.createObjectURL(mainPrev);
        loadedUrls.push(previews.main);
      }
      const cutPrev = lookup(previewMap.cut || 'cut-main.png') || lookup('cut-stickers-magnets.png');
      if (cutPrev) {
        previews.cut = URL.createObjectURL(cutPrev);
        loadedUrls.push(previews.cut);
      }
      const cutBeforePrev = lookup(previewMap.cutBefore || 'cut-main-before.png') || lookup('cut-stickers-magnets-before.png');
      if (cutBeforePrev) {
        previews.cutBefore = URL.createObjectURL(cutBeforePrev);
        loadedUrls.push(previews.cutBefore);
      }

      const folderName = listing.folderName || (dir ? dir.split('/').filter((s) => s !== 'upload-kit').pop() : 'artwork');
      const mainSha = qa && Array.isArray(qa.images) && qa.images[0] ? qa.images[0].sha256 : null;
      const recordedHit = findLedgerHit(loadedLedger, listing, folderName, mainSha);
      loaded.push({
        id: `${folderName}::${listing.title || ''}`,
        folderName,
        listing,
        qa,
        previews,
        recordedHit,
      });
    }

    if (seq !== loadSeq || !loaded.length) {
      loadedUrls.forEach((url) => URL.revokeObjectURL(url));
      if (seq === loadSeq) reportImport('No readable prepared listing JSON was found in the selected files.', true);
      return;
    }
    revokeUrls();
    objectUrls = loadedUrls;
    ledger = loadedLedger;
    if (excelQueue) {
      excelQueue = null;
      els.hideRecorded.checked = true;
      rememberQueue();
    }
    els.hideRecordedLabel.textContent = 'Hide recorded';
    works = loaded.sort((a, b) => a.folderName.localeCompare(b.folderName));
    reportImport('');
    showQueue();
  }

  function findLedgerHit(loadedLedger, listing, folderName, mainSha) {
    if (!loadedLedger || !Array.isArray(loadedLedger.works)) return null;
    const normFolder = String(listing.folder || '').toLowerCase();
    return loadedLedger.works.find((w) => {
      if (mainSha && w.mainSha256 && w.mainSha256 === mainSha) return true;
      const wf = String(w.folder || '').toLowerCase();
      if (normFolder && wf && wf === normFolder) return true;
      const tail = wf.split(/[\\/]/).pop();
      return tail && tail === String(folderName || '').toLowerCase();
    }) || null;
  }

  function updateQuotaBadge() {
    if (excelQueue) {
      els.quotaBadge.textContent = `${works.length} Excel listings · manual upload`;
      return;
    }
    if (!ledger || !Array.isArray(ledger.works)) {
      els.quotaBadge.textContent = works.length ? `${works.length} design(s) loaded` : 'Manual helper · no automation';
      return;
    }
    const now = new Date();
    const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const count = ledger.works.filter((w) => String(w.recordedAt || '').slice(0, 10) === today).length;
    els.quotaBadge.textContent = `Today: ${count}/${DAILY_LIMIT} · ${ledger.works.length} recorded`;
  }

  function visibleWorks() {
    if (excelQueue) {
      const pending = works.filter((work) => !excelQueue.uploaded.has(work.id));
      const uploaded = works.length - pending.length;
      els.queueNote.textContent = pending.length
        ? `${uploaded}/${works.length} marked uploaded · ${pending.length} remaining`
        : `All ${works.length} listings are marked uploaded.`;
      els.queueNote.hidden = false;
      els.queueNote.classList.add('progress');
      return els.hideRecorded.checked && pending.length ? pending : works;
    }
    els.queueNote.classList.remove('progress');
    if (els.hideRecorded.checked) {
      const unrec = works.filter((w) => !w.recordedHit);
      if (unrec.length) {
        els.queueNote.hidden = true;
        return unrec;
      }
      if (works.length) {
        els.queueNote.textContent = 'All loaded designs are already recorded in redbubble-uploads.json (showing them anyway).';
        els.queueNote.hidden = false;
      }
    } else {
      els.queueNote.hidden = true;
    }
    return works;
  }

  function populateSelector() {
    const list = visibleWorks();
    els.workSelect.textContent = '';
    for (const w of list) {
      if (excelQueue) {
        const status = excelQueue.uploaded.has(w.id) ? 'Uploaded' : 'Pending';
        els.workSelect.appendChild(h('option', { value: w.id }, `${w.number}. ${w.row.title} · ${status}`));
        continue;
      }
      const errs = (w.qa && w.qa.errors ? w.qa.errors.length : 0);
      const warns = (w.qa && w.qa.warnings ? w.qa.warnings.length : 0);
      const tag = w.recordedHit ? `[RECORDED #${w.recordedHit.workId}]`
        : errs ? `[${errs} err]`
        : warns ? `[${warns} warn]` : '[READY]';
      els.workSelect.appendChild(h('option', { value: w.id }, `${tag} ${w.folderName}`));
    }
    if (!list.some((w) => w.id === activeId)) {
      activeId = list[0] ? list[0].id : null;
    }
    if (activeId) els.workSelect.value = activeId;
  }

  function selectWorkbookWork(id) {
    activeId = id;
    populateSelector();
    renderSelected();
    rememberQueue();
  }

  function markWorkbookWork(id) {
    if (excelQueue.uploaded.has(id)) {
      excelQueue.uploaded.delete(id);
    } else {
      excelQueue.uploaded.add(id);
      const index = works.findIndex((work) => work.id === id);
      const next = works.slice(index + 1).concat(works.slice(0, index))
        .find((work) => !excelQueue.uploaded.has(work.id));
      if (next) activeId = next.id;
    }
    const key = excelQueue.progressKey;
    const done = [...excelQueue.uploaded];
    queueWrites = queueWrites.then(() => saveState(key, done));
    selectWorkbookWork(activeId);
  }

  function renderWorkbookWork(work) {
    const row = work.row;
    const list = visibleWorks();
    const index = list.findIndex((item) => item.id === work.id);
    const uploaded = excelQueue.uploaded.has(work.id);
    const [mainTag, ...otherTags] = row.tags;
    const supportingTags = otherTags.join(', ');
    const showField = (label, value, copyLabel, className = 'field-val') => h('div', { className: 'field' },
      h('div', { className: 'field-head' }, h('strong', {}, label), makeCopyBtn(value, copyLabel)),
      h('div', { className }, value));
    const step = (label, adjacent) => h('button', {
      type: 'button', className: 'btn', disabled: !adjacent,
      onclick: () => selectWorkbookWork(adjacent.id),
    }, label);
    const clipboard = [
      `Title: ${row.title}`,
      `Description: ${row.description}`,
      `Main tag: ${mainTag}`,
      ...(supportingTags ? [`Supporting tags: ${supportingTags}`] : []),
      `Image: ${row.imagePath}`,
    ].join('\n');
    els.workView.replaceChildren(
      h('section', { className: 'card' },
        h('div', { className: 'muted' }, `${row.date} · ${row.topic}`),
        h('h2', { className: 'work-title' }, row.title),
        h('span', { className: `pill${uploaded ? ' on' : ''}` }, uploaded ? 'Marked uploaded' : 'Pending'),
        h('div', { className: 'btn-row' },
          step('Previous', list[index - 1]),
          step('Next', list[index + 1]),
          h('button', {
            type: 'button', className: uploaded ? 'btn' : 'btn primary',
            onclick: () => markWorkbookWork(work.id),
          }, uploaded ? 'Mark pending' : 'Mark uploaded & next'))),
      h('section', { className: 'card' },
        h('div', { className: 'btn-row' },
          h('a', { className: 'btn', href: NEW_WORK_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Open Add New Work'),
          makeCopyBtn(clipboard, 'Copy all details')),
        showField('PNG path', row.imagePath, 'Copy path', 'path'),
        showField('Title', row.title, 'Copy title'),
        showField('Main tag', mainTag, 'Copy main tag'),
        supportingTags ? showField('Supporting tags', supportingTags, 'Copy supporting tags') : null,
        showField('Description', row.description, 'Copy description')),
      h('p', { className: 'muted' }, 'Mark the listing uploaded after Redbubble confirms publication.')
    );
    els.footerMeta.textContent = `${excelQueue.name} · Excel row ${row.rowNumber}`;
  }

  async function renderSelected() {
    const seq = ++renderSeq;
    const w = works.find((item) => item.id === activeId);
    if (!w) {
      els.workView.textContent = '';
      return;
    }
    if (excelQueue) {
      renderWorkbookWork(w);
      return;
    }

    const listing = w.listing;
    const qa = w.qa || {};
    const stateKey = `rbcomp:${w.folderName}:${slug(listing.title)}`;
    const stateObj = await loadState(stateKey);
    if (seq !== renderSeq) return;
    els.workView.textContent = '';
    const settings = listing.settings || {};
    const tags = listing.tags || [];
    const groups = listing.groups || [];
    const onGroups = groups.filter((g) => g.target === 'on');
    const optGroups = groups.filter((g) => g.target === 'optional');
    const offGroups = groups.filter((g) => g.target === 'off');
    const screening = listing.screening || qa.screening || null;
    const tpl = listing.resolvedTemplate || qa.resolvedTemplate || null;
    const mainImgInfo = Array.isArray(qa.images) ? qa.images[0] : null;
    const stickerSizes = Array.isArray(qa.stickerSizes) ? qa.stickerSizes : [];
    const productChecks = Array.isArray(qa.productChecks) ? qa.productChecks : [];

    // Header + preview card
    const headerCard = h('section', { className: 'card' },
      h('div', { className: 'muted' }, w.folderName),
      h('h2', { className: 'work-title' }, listing.title || 'Untitled'),
      h('div', { className: 'muted' },
        `${tags.length}/15 tags · ${onGroups.length} group(s) on` +
        (optGroups.length ? ` · ${optGroups.length} optional` : '') +
        (w.recordedHit ? ` · Recorded #${w.recordedHit.workId}` : ''))
    );

    if (w.previews.main || w.previews.cut) {
      const img = h('img', {
        className: 'preview-img',
        src: w.previews.main || w.previews.cut,
        alt: 'Artwork preview',
      });
      const tabs = h('div', { className: 'preview-tabs' });
      const addTab = (label, src, cls, active) => {
        const b = h('button', { type: 'button', className: active ? 'active' : '' }, label);
        b.addEventListener('click', () => {
          tabs.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
          b.classList.add('active');
          img.src = src;
          img.className = `preview-img ${cls}`.trim();
        });
        tabs.appendChild(b);
      };
      if (w.previews.main) {
        addTab('Transparent', w.previews.main, '', true);
        addTab('Dark product', w.previews.main, 'dark', false);
      }
      if (w.previews.cut) {
        addTab('Sticker cut', w.previews.cut, 'cut', !w.previews.main);
      }
      if (w.previews.cutBefore) {
        addTab('Before clean', w.previews.cutBefore, 'cut', false);
      }
      headerCard.appendChild(h('div', { className: 'preview-wrap' }, tabs, img));
    }
    els.workView.appendChild(headerCard);

    // Banners
    const addBanner = (cls, title, items) => {
      if (!items || !items.length) return;
      els.workView.appendChild(
        h('div', { className: `banner ${cls}` },
          h('strong', {}, title),
          h('ul', {}, ...items.map((m) => h('li', {}, m))))
      );
    };
    addBanner('err', 'Fix before uploading', qa.errors || []);
    addBanner('warn', 'Check these', qa.warnings || []);
    addBanner('ok', 'Prepared for you', qa.notes || []);

    // Step 1: Start / Copy Template + Upload File
    const step1 = h('section', { className: 'card' },
      h('h3', {}, h('span', { className: 'step-num' }, '1'), 'Start & upload file')
    );
    if (tpl && tpl.copyUrl) {
      const diffParts = [];
      if (tpl.alreadyInTemplate && tpl.alreadyInTemplate.length) diffParts.push(`Already on: ${tpl.alreadyInTemplate.join(', ')}`);
      if (tpl.turnOnExtra && tpl.turnOnExtra.length) diffParts.push(`Turn on: ${tpl.turnOnExtra.join(', ')}`);
      if (tpl.turnOffFromTemplate && tpl.turnOffFromTemplate.length) diffParts.push(`Turn off: ${tpl.turnOffFromTemplate.join(', ')}`);
      step1.appendChild(
        h('div', { className: 'tpl-box' },
          h('div', {}, h('strong', {}, `Fast path: ${tpl.name}`)),
          tpl.notes ? h('div', { className: 'muted' }, tpl.notes) : null,
          diffParts.length ? h('div', { className: 'muted' }, diffParts.join(' · ')) : null,
          h('div', { className: 'btn-row' },
            h('a', { className: 'btn primary', href: tpl.copyUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Copy template'),
            h('a', { className: 'btn', href: NEW_WORK_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Blank work'),
            h('a', { className: 'btn', href: MANAGE_WORKS_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Portfolio')
          )
        )
      );
    } else {
      step1.appendChild(
        h('div', { className: 'btn-row' },
          h('a', { className: 'btn primary', href: NEW_WORK_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Open Add New Work'),
          h('a', { className: 'btn', href: MANAGE_WORKS_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Portfolio')
        )
      );
    }
    if (listing.uploadFile) {
      const uDpi = mainImgInfo && (mainImgInfo.uploadDpi || mainImgInfo.dpi);
      const dpiPart = uDpi && uDpi[0] ? ` · ${uDpi[0]} DPI` : '';
      const meta = mainImgInfo && mainImgInfo.width
        ? `${mainImgInfo.width} × ${mainImgInfo.height} px${dpiPart}` + (mainImgInfo.cleanedFile ? ' · cleaned lossless copy' : '')
        : '';
      step1.appendChild(
        h('div', { className: 'field' },
          h('div', { className: 'field-head' },
            makeCheckbox('upload-main', 'Upload file path', stateKey, stateObj),
            makeCopyBtn(listing.uploadFile, 'Copy path')
          ),
          h('div', { className: 'path' }, listing.uploadFile),
          meta ? h('div', { className: 'muted', style: 'margin-top:3px' }, meta) : null
        )
      );
    }
    step1.appendChild(h('div', { className: 'muted', style: 'margin-top:4px' },
      'Tip: Redbubble has no Drafts — pick Only You (private) first if you want to inspect live mockups before publishing publicly.'));
    els.workView.appendChild(step1);

    // Step 2: Copy Metadata
    const step2 = h('section', { className: 'card' },
      h('h3', {}, h('span', { className: 'step-num' }, '2'), 'Title, tags & description')
    );
    const addCopyField = (key, label, value, extraNode = null) => {
      step2.appendChild(
        h('div', { className: 'field' },
          h('div', { className: 'field-head' },
            makeCheckbox(key, label, stateKey, stateObj),
            makeCopyBtn(value || '', 'Copy')
          ),
          h('div', { className: 'field-val' }, value || ''),
          extraNode
        )
      );
    };
    addCopyField('title', 'Title', listing.title);
    if (tags.length) {
      addCopyField('main-tag', 'Main tag', tags[0]);
      const supporting = tags.slice(1);
      if (supporting.length) {
        const chips = h('div', { className: 'chips' },
          ...supporting.map((t, i) => makeCopyBtn(t, t, 'chip', stateKey, stateObj, `chip:${i}:${t}`))
        );
        addCopyField('supporting-tags', `Supporting tags (${supporting.length})`, supporting.join(', '), chips);
      }
    }
    addCopyField('description', 'Description', listing.description);

    const translations = listing.translations || {};
    const langKeys = Object.keys(translations).filter((k) => translations[k]);
    if (langKeys.length) {
      const det = h('details', {}, h('summary', {}, `Translations (${langKeys.map((k) => k.toUpperCase()).join(', ')})`));
      for (const code of langKeys) {
        const tr = translations[code];
        det.appendChild(h('div', { className: 'subcard' },
          h('div', { className: 'subcard-head' }, LANG_NAMES[code] || code.toUpperCase()),
          tr.title ? h('div', { className: 'field' },
            h('div', { className: 'field-head' }, h('span', { className: 'muted' }, 'Title'), makeCopyBtn(tr.title)),
            h('div', { className: 'field-val' }, tr.title)) : null,
          tr.tags && tr.tags.length ? h('div', { className: 'field' },
            h('div', { className: 'field-head' }, h('span', { className: 'muted' }, `Tags (${tr.tags.length})`), makeCopyBtn(tr.tags.join(', '))),
            h('div', { className: 'field-val' }, tr.tags.join(', '))) : null,
          tr.description ? h('div', { className: 'field' },
            h('div', { className: 'field-head' }, h('span', { className: 'muted' }, 'Description'), makeCopyBtn(tr.description)),
            h('div', { className: 'field-val' }, tr.description)) : null
        ));
      }
      step2.appendChild(det);
    }
    els.workView.appendChild(step2);

    // Trademark & copy screening (aligned with upload-sheet.html)
    const risk = screening ? screening.risk : 'clean';
    const riskCls = { clean: 'on', low: 'opt', medium: 'warn', high: 'err' }[risk] || '';
    const badgeSym = (risk === 'clean' || risk === 'low') ? '✓' : '!';
    const badgeCls = (risk === 'clean' || risk === 'low') ? 'check-ok' : (risk === 'high' ? 'check-err' : 'check-warn');
    const screenCard = h('section', { className: 'card' },
      h('h3', {},
        h('span', { className: `step-num ${badgeCls}` }, badgeSym),
        'Trademark & copy screening',
        h('span', { className: `pill ${riskCls}` }, `screen: ${risk}`)
      )
    );
    if (screening && screening.matches && screening.matches.length) {
      screenCard.appendChild(
        h('ul', { className: 'checklist' },
          ...screening.matches.map((m) => h('li', {},
            h('span', { className: `pill ${m.risk === 'high' ? 'err' : m.risk === 'medium' ? 'warn' : 'opt'}` }, m.risk.toUpperCase()),
            h('span', {}, `${m.term} (${m.category}, ${m.field})`)
          ))
        )
      );
    } else {
      screenCard.appendChild(h('div', { className: 'muted' }, 'No local brand, blacklist, material-claim, or tag-spam hits.'));
    }
    const anchors = [listing.title, ...((screening && screening.anchorTags) || tags.slice(0, 4))].filter(Boolean);
    screenCard.appendChild(
      h('div', { className: 'btn-row' },
        h('a', { className: 'btn', href: (screening && screening.usptoUrl) || USPTO_URL, target: '_blank', rel: 'noopener noreferrer' },
          'Open USPTO Search')
      )
    );
    if (anchors.length) {
      screenCard.appendChild(
        h('div', { className: 'chips' },
          ...anchors.map((p, i) => makeCopyBtn(p, p, 'chip', stateKey, stateObj, `uspto:${i}:${p}`))
        )
      );
    }
    screenCard.appendChild(
      h('ul', { className: 'checklist' },
        makeCheckLi('uspto-done', ['Checked anchor phrases on USPTO'], stateKey, stateObj)
      )
    );
    els.workView.appendChild(screenCard);

    // Step 3: Product Groups
    const step3 = h('section', { className: 'card' },
      h('h3', {}, h('span', { className: 'step-num' }, '3'), 'Product groups')
    );
    for (const g of [...onGroups, ...optGroups]) {
      const gkey = slug(g.name);
      const sub = h('div', { className: 'subcard' },
        h('div', { className: 'subcard-head' },
          h('span', {}, g.name),
          h('span', { className: `pill ${g.target === 'on' ? 'on' : 'opt'}` }, g.target === 'on' ? 'On' : 'Optional')
        )
      );
      for (const row of (g.rows || [])) {
        sub.appendChild(h('div', { style: 'margin-bottom:4px' },
          h('strong', {}, row.product),
          row.status === 'off' ? h('span', { className: 'pill', style: 'margin-left:5px' }, 'Leave off') : null,
          row.instructions ? h('div', { className: 'muted' }, stripBold(row.instructions)) : null
        ));
      }
      const ul = h('ul', { className: 'checklist' });
      ul.appendChild(makeCheckLi(`grp-${gkey}-on`, [g.target === 'on' ? `${g.name} Enabled` : 'Decided optional group'], stateKey, stateObj));
      if (g.uploadImage || g.image) {
        const repPath = g.uploadImage || g.image;
        ul.appendChild(makeCheckLi(`grp-${gkey}-rep`, [
          'Replace image ', makeCopyBtn(repPath, 'Copy path')
        ], stateKey, stateObj));
      }
      ul.appendChild(makeCheckLi(`grp-${gkey}-apply`, ['Edit → preview → Apply changes'], stateKey, stateObj));
      sub.appendChild(ul);
      if (g.name === 'Stickers & Magnets' && stickerSizes.length) {
        const sizesTxt = stickerSizes.map((s) => `${s.name} ${s.ok ? '✓' : '✗'}`).join(', ');
        sub.appendChild(h('div', { className: 'muted', style: 'margin-top:4px' }, `Sticker sizes: ${sizesTxt}`));
      }
      for (const c of productChecks.filter((pc) => pc.group === g.name)) {
        sub.appendChild(h('div', { className: 'muted', style: 'margin-top:2px' },
          h('span', { className: c.ok ? 'ok-mark' : 'warn-mark' }, c.ok ? '✓ ' : '⚠ '),
          `${c.product}: needs ${c.need[0]}×${c.need[1]} px (file is ${c.have[0]}×${c.have[1]} px)`));
      }
      step3.appendChild(sub);
    }
    if (offGroups.length) {
      const detOff = h('details', {},
        h('summary', {}, `Turn these off (${offGroups.length})`),
        h('div', { className: 'off-grid' },
          ...offGroups.map((g) => {
            const cb = h('input', { type: 'checkbox' });
            const key = `off-${slug(g.name)}`;
            cb.checked = !!stateObj[key];
            cb.addEventListener('change', () => { stateObj[key] = cb.checked; saveState(stateKey, stateObj); });
            return h('label', {}, cb, g.name);
          })
        )
      );
      step3.appendChild(detOff);
    }
    els.workView.appendChild(step3);

    // Step 4: Work Settings
    const step4 = h('section', { className: 'card' },
      h('h3', {}, h('span', { className: 'step-num' }, '4'), 'Work settings')
    );
    const sList = h('ul', { className: 'settings-list' });
    const settingRows = [
      ['defaultProduct', 'Default product', settings.defaultProduct || 'Choose in uploader'],
      ['media', 'Media', (settings.media || []).join(', ') || 'Choose in uploader'],
      ['collection', 'Collection', settings.collection || 'Optional'],
      ['visibility', 'Visibility', settings.visibility || 'Anybody (public)'],
      ['matureContent', 'Mature content', settings.matureContent || 'No'],
    ];
    for (const [k, label, val] of settingRows) {
      sList.appendChild(h('li', {}, makeCheckbox(`set-${k}`, label, stateKey, stateObj), h('span', { className: 'pill' }, val)));
    }
    step4.appendChild(sList);
    els.workView.appendChild(step4);

    // Step 5: Review & Save
    const step5 = h('section', { className: 'card' },
      h('h3', {}, h('span', { className: 'step-num' }, '5'), 'Review & save'),
      h('ul', { className: 'checklist' },
        makeCheckLi('final-preview', ['Reviewed previews for enabled products'], stateKey, stateObj),
        makeCheckLi('final-rights', ['Read & ticked rights declaration'], stateKey, stateObj),
        makeCheckLi('final-saved', ['Clicked Save work → saw Design published'], stateKey, stateObj)
      )
    );
    els.workView.appendChild(step5);

    // Step 6: Record Published Work
    const recTemplate = listing.recordTemplate ||
      `python redbubble-kit\\redbubble_kit.py record "${listing.folder || w.folderName}" --work "__WORK__"`;
    const urlInput = h('input', {
      type: 'text',
      className: 'url-input',
      id: 'ext-work-url',
      placeholder: 'https://www.redbubble.com/shop/ap/123456789',
      'aria-label': 'Published Redbubble work URL',
    });
    const cmdPre = h('pre', { className: 'cmd', id: 'ext-record-cmd' });
    let currentCmd = recTemplate.replace('__WORK__', '<work URL or ID>');
    cmdPre.textContent = currentCmd;
    const copyCmdBtn = h('button', { type: 'button', className: 'copy', id: 'ext-copy-cmd' }, 'Copy record command');
    copyCmdBtn.addEventListener('click', async () => {
      const ok = await copyText(currentCmd);
      copyCmdBtn.textContent = ok ? 'Copied' : 'Copy failed';
      copyCmdBtn.classList.toggle('copied', ok);
      copyCmdBtn.classList.toggle('failed', !ok);
      clearTimeout(copyCmdBtn._t);
      copyCmdBtn._t = setTimeout(() => {
        copyCmdBtn.textContent = 'Copy record command';
        copyCmdBtn.classList.remove('copied', 'failed');
      }, 1200);
    });
    urlInput.addEventListener('input', () => {
      const cleaned = urlInput.value.trim().replace(/["`\r\n]/g, '') || '<work URL or ID>';
      currentCmd = recTemplate.replace('__WORK__', cleaned);
      cmdPre.textContent = currentCmd;
    });

    const step6 = h('section', { className: 'card' },
      h('h3', {}, h('span', { className: 'step-num' }, '6'), 'Record published work'),
      h('div', { className: 'muted' }, 'Paste the live Redbubble URL, copy the command, and run it in your terminal.'),
      urlInput,
      cmdPre,
      copyCmdBtn
    );
    els.workView.appendChild(step6);

    els.footerMeta.textContent = `Source: ${listing.source || 'listing.resolved.json'} · kit v${listing.kitVersion || '?'}`;
    els.btnResetChecks.onclick = async () => {
      await saveState(stateKey, {});
      renderSelected();
    };
  }

  // --- event listeners ---
  els.btnLoadFolder.addEventListener('click', () => els.inputFolder.click());
  els.btnLoadJson.addEventListener('click', () => els.inputJson.click());
  els.btnLoadExcel.addEventListener('click', () => els.inputExcel.click());
  els.inputFolder.addEventListener('change', (e) => { loadFiles(e.target.files); e.target.value = ''; });
  els.inputJson.addEventListener('change', (e) => { loadFiles(e.target.files); e.target.value = ''; });
  els.inputExcel.addEventListener('change', (e) => { loadFiles(e.target.files); e.target.value = ''; });
  els.workSelect.addEventListener('change', () => {
    if (excelQueue) {
      selectWorkbookWork(els.workSelect.value);
      return;
    }
    activeId = els.workSelect.value;
    renderSelected();
  });
  els.hideRecorded.addEventListener('change', () => {
    populateSelector();
    renderSelected();
    if (excelQueue) rememberQueue();
  });

  els.dropZone.addEventListener('dragover', (e) => { e.preventDefault(); els.dropZone.classList.add('over'); });
  els.dropZone.addEventListener('dragleave', () => els.dropZone.classList.remove('over'));
  els.dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    els.dropZone.classList.remove('over');
    if (e.dataTransfer && e.dataTransfer.files) loadFiles(e.dataTransfer.files);
  });

  loadState(EXCEL_QUEUE_KEY).then((saved) => {
    if (loadSeq === 0 && Array.isArray(saved.rows) && saved.rows.length) {
      showWorkbook(saved.rows, saved.name, loadSeq, saved);
    }
  });
})();
