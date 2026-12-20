(() => {
  'use strict';

  const NEW_WORK_URL = 'https://www.redbubble.com/portfolio/images/new';
  const TEEPUBLIC_NEW_URL = 'https://www.teepublic.com/design/quick_create';
  const MANAGE_WORKS_URL = 'https://www.redbubble.com/portfolio/manage_works';
  const USPTO_URL = 'https://tmsearch.uspto.gov/';
  const POD_PLATFORMS = {
    redbubble: {
      label: 'Redbubble',
      uploadUrl: 'https://www.redbubble.com/portfolio/images/new',
      hostRegex: /^https:\/\/(www\.)?redbubble\.com\//i,
      uploaderRegex: /(\/portfolio\/images\/new\b|\/duplicate\b)/i,
      postSaveRegex: /(\/shop\/ap\/\d+|\/portfolio\/images\/\d+\/edit|\/portfolio\/manage_works|\/portfolio\/works|\/studio\/|\/i\/|\/people\/[^/]+\/works)/i,
    },
    teepublic: {
      label: 'TeePublic',
      uploadUrl: 'https://www.teepublic.com/design/quick_create',
      bulkUrl: 'https://www.teepublic.com/designs/bulk_uploader',
      hostRegex: /^https:\/\/(www\.)?teepublic\.com\//i,
      uploaderRegex: /(\/designs\/\d+\/edit\b|\/designs?\/new\b|\/designs\/bulk_uploader\b)/i,
      postSaveRegex: /(\/t-shirt\/|\/designs\/\d+\b(?!\/edit)|\/stores\/|\/user\/|\/account\/)/i,
    },
    zazzle: {
      label: 'Zazzle',
      uploadUrl: 'https://www.zazzle.com/create',
      hostRegex: /^https:\/\/(www\.)?zazzle\.com\//i,
      uploaderRegex: /(\/create\b|\/my\/design)/i,
      postSaveRegex: /(\/pd\/|\/collections\/|\/store\/)/i,
    },
    society6: {
      label: 'Society6',
      uploadUrl: 'https://society6.com/studio',
      hostRegex: /^https:\/\/(www\.)?society6\.com\//i,
      uploaderRegex: /(\/studio\b|\/upload\b)/i,
      postSaveRegex: /(\/product\/|\/a\/artists\/|\/studio\/artworks)/i,
    },
    threadless: {
      label: 'Threadless',
      uploadUrl: 'https://www.threadless.com/artist-shops/dashboard',
      hostRegex: /^https:\/\/(www\.)?threadless\.com\//i,
      uploaderRegex: /(\/artist-shops\/.*(new|upload|product)|\/designs\/new)/i,
      postSaveRegex: /(\/shop\/|\/artist-shops\/dashboard)/i,
    },
    amazon_merch: {
      label: 'Amazon Merch',
      hidden: true,
      uploadUrl: 'https://merch.amazon.com/designs/new',
      hostRegex: /^https:\/\/merch\.amazon\.com\//i,
      uploaderRegex: /(\/designs\/new\b|\/designs\/[^/]+\/edit)/i,
      postSaveRegex: /(\/manage\/designs|\/dashboard)/i,
    },
    printful: {
      label: 'Printful',
      hidden: true,
      uploadUrl: 'https://www.printful.com/dashboard/library',
      hostRegex: /^https:\/\/(www\.)?printful\.com\//i,
      uploaderRegex: /(\/dashboard\/library|\/dashboard\/sync)/i,
      postSaveRegex: /(\/dashboard\/store)/i,
    },
    printify: {
      label: 'Printify',
      hidden: true,
      uploadUrl: 'https://printify.com/app/store/products',
      hostRegex: /^https:\/\/(www\.)?printify\.com\//i,
      uploaderRegex: /(\/app\/editor|\/app\/store\/products)/i,
      postSaveRegex: /(\/app\/store\/products\/\d+)/i,
    },
  };
  const getPlatform = () => POD_PLATFORMS[uploadPrefs.platform] || POD_PLATFORMS.redbubble;
  const isSupportedPodUrl = (url) => Object.values(POD_PLATFORMS).some((p) => p.hostRegex.test(String(url || '')));
  const LANG_NAMES = { de: 'Deutsch (DE)', fr: 'Français (FR)', es: 'Español (ES)' };
  const LANGUAGE_NAMES = new Intl.DisplayNames(['en'], { type: 'language' });
  const DAILY_LIMIT = 30;
  const EXCEL_QUEUE_KEY = 'rbcomp:active-excel:v1';
  const PREFS_KEY = 'rbcomp:upload-prefs:v1';
  const MEDIA_OPTIONS = [
    'Photography',
    'Design & Illustration',
    'Painting & Mixed Media',
    'Drawing',
    'Digital Art',
  ];
  const DEFAULT_COLLECTIONS = [
    'Christmas', 'Crypto', 'Election Time', 'Halloween', 'india',
    'Patterns', 'PizzaLover', 'Tea Time', 'Valentine', 'Wise Quotes',
  ];

  let works = [];
  let ledger = null;
  let activeId = null;
  let objectUrls = [];
  let renderSeq = 0;
  let loadSeq = 0;
  let excelQueue = null;
  let queueWrites = Promise.resolve();
  let loadedImageFiles = new Map();
  let uploadPrefs = {
    platform: 'redbubble',
    availableCollections: [...DEFAULT_COLLECTIONS],
    selectedCollections: [],
    media: ['Design & Illustration', 'Digital Art'],
    defaultProduct: 'Optimized (recommended)',
    visibility: 'Anybody (public)',
    matureContent: 'No',
    agreeRights: true,
    templateUrl: NEW_WORK_URL,
    queueMode: 'assistive',
    tpUploadMode: 'bulk',
    zazzle: {
      productType: 'Mug',
      appendProductToTitle: false,
      department: 'Home & Living > Drinkware > Mugs',
      recipient: 'Anyone',
      storeCategory: '',
      royalty: '10',
    },
  };
  const ZAZZLE_PRODUCT_PRESETS = {
    'From Sheet': '',
    'Sticker': 'Crafts & Party Supplies > Stickers',
    'Mug': 'Home & Living > Drinkware > Mugs',
    'Greeting / Holiday Card': 'Invitations & Stationery > Cards',
    'Poster / Wall Art': 'Home & Living > Home Decor > Posters',
    'Ornament': 'Home & Living > Holiday Decor > Ornaments',
    'Tote Bag': 'Accessories > Bags > Tote Bags',
    'T-Shirt': 'Clothing & Shoes > T-Shirts',
  };
  let assistiveQueue = {
    active: false,
    tabId: null,
    phase: 'idle',
    statusText: '',
    isError: false,
    timerId: null,
    countdownEndMs: 0,
    countdownLabel: '',
  };
  let countdownIntervalId = null;
  const randomDelayMs = (minMs, maxMs) => Math.floor(minMs + Math.random() * (maxMs - minMs + 1));

  function updateCountdownPill() {
    const pill = document.getElementById('rb-queue-timer-pill');
    if (!pill) return;
    if (!assistiveQueue.active || !assistiveQueue.countdownEndMs) {
      pill.hidden = true;
      return;
    }
    const sec = Math.max(0, Math.ceil((assistiveQueue.countdownEndMs - Date.now()) / 1000));
    pill.hidden = false;
    pill.textContent = sec > 0
      ? `${sec}s ${assistiveQueue.countdownLabel}`
      : `Finishing ${assistiveQueue.countdownLabel}…`;
  }

  function setQueueCountdown(ms, label) {
    assistiveQueue.countdownEndMs = ms > 0 ? Date.now() + ms : 0;
    assistiveQueue.countdownLabel = label || '';
    if (countdownIntervalId) {
      clearInterval(countdownIntervalId);
      countdownIntervalId = null;
    }
    if (assistiveQueue.countdownEndMs) {
      countdownIntervalId = setInterval(updateCountdownPill, 500);
    }
    updateCountdownPill();
  }

  const els = {
    quotaBadge: document.getElementById('quota-badge'),
    btnDoneNext: document.getElementById('btn-done-next'),
    btnLoadFolder: document.getElementById('btn-load-folder'),
    btnLoadJson: document.getElementById('btn-load-json'),
    btnLoadExcel: document.getElementById('btn-load-excel'),
    inputFolder: document.getElementById('input-folder'),
    inputJson: document.getElementById('input-json'),
    inputExcel: document.getElementById('input-excel'),
    importStatus: document.getElementById('import-status'),
    queueBar: document.getElementById('queue-bar'),
    progressTrack: document.getElementById('progress-track'),
    progressFill: document.getElementById('progress-fill'),
    queueNote: document.getElementById('queue-note'),
    platformSelect: document.getElementById('platform-select'),
    workSelect: document.getElementById('work-select'),
    hideRecorded: document.getElementById('hide-recorded'),
    hideRecordedLabel: document.getElementById('hide-recorded-label'),
    emptyState: document.getElementById('empty-state'),
    dropZone: document.getElementById('drop-zone'),
    workView: document.getElementById('work-view'),
    execDock: document.getElementById('exec-dock'),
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

  async function bufferToBase64(file) {
    const buf = await file.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const chunkSize = 0x8000;
    const parts = [];
    for (let i = 0; i < bytes.length; i += chunkSize) {
      parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
    }
    return btoa(parts.join(''));
  }

  async function autofillActiveTab(rawPayload, targetTabId = null) {
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.scripting) {
      return { ok: false, message: 'Autofill requires running inside the Chrome/Edge extension.' };
    }
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const isTransientFrameErr = (msg) => /frame.*was removed|no frame with id|cannot access contents|target closed/i.test(String(msg || ''));
    const resolveTab = async () => {
      if (targetTabId) {
        try { return await chrome.tabs.get(targetTabId); } catch (_) { /* fall back */ }
      }
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true });
      return active || null;
    };

    try {
      let tab = await resolveTab();
      if (!tab || !tab.id) {
        return { ok: false, message: 'No active browser tab found.' };
      }
      if (!tab.url || !isSupportedPodUrl(tab.url)) {
        return { ok: false, message: 'Switch to a supported POD tab (Redbubble, TeePublic, Zazzle, Society6, Threadless) first.' };
      }

      const payload = { ...rawPayload };
      const imageFile = payload.imageFile || null;
      delete payload.imageFile;
      if (imageFile) {
        payload.imageBase64 = await bufferToBase64(imageFile);
        payload.imageName = imageFile.name;
        payload.imageType = imageFile.type || 'image/png';
      }

      let lastErr = null;
      for (let attempt = 1; attempt <= 4; attempt++) {
        tab = await resolveTab();
        if (!tab || !tab.id) return { ok: false, message: 'Target tab was closed.' };
        // Wait up to 6s if tab is still navigating/reloading before injecting script
        for (let w = 0; w < 24 && tab.status === 'loading'; w++) {
          await sleep(250);
          tab = await resolveTab();
          if (!tab || !tab.id) return { ok: false, message: 'Target tab was closed.' };
        }
        const detected = Object.entries(POD_PLATFORMS).find(([, cfg]) => cfg.hostRegex.test(tab.url || ''));
        const platKey = detected ? detected[0] : (uploadPrefs.platform || 'redbubble');
        const platLabel = (POD_PLATFORMS[platKey] && POD_PLATFORMS[platKey].label) || 'POD';
        const fillerFunc = (window.PodFillers && window.PodFillers[platKey]) || (window.PodFillers && window.PodFillers.redbubble);
        if (!fillerFunc) {
          return { ok: false, message: `No filler available for ${platLabel}.` };
        }
        const runPayload = { ...payload };
        if (platKey !== 'redbubble') delete runPayload.translations;
        if (platKey === 'zazzle') runPayload.maxTags = 10;
        try {
          const results = await chrome.scripting.executeScript({
            target: { tabId: tab.id },
            world: 'MAIN',
            func: fillerFunc,
            args: [runPayload],
          });
          const res = results && results[0] && results[0].result;
          if (!res || !res.ok) {
            if (attempt < 3) {
              await sleep(1000);
              continue;
            }
            return { ok: false, message: `[${platLabel}] No upload/listing form fields found on this page.` };
          }
          const missingNote = res.missing && res.missing.length ? ` (not found: ${res.missing.join(', ')})` : '';
          const folderHint = !imageFile ? ' · use Load Folder to auto-attach PNG' : '';
          return { ok: true, filled: res.filled, message: `[${platLabel}] Filled: ${res.filled.join(', ')}${missingNote}${folderHint}` };
        } catch (err) {
          lastErr = err;
          if (attempt < 4 && isTransientFrameErr(err?.message)) {
            await sleep(1000 * attempt);
            continue;
          }
          throw err;
        }
      }
      return { ok: false, message: lastErr?.message || 'Autofill failed after retries.' };
    } catch (err) {
      return { ok: false, message: err?.message || 'Autofill failed on this tab.' };
    }
  }

  async function fetchRedbubbleCollections() {
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.scripting) {
      return { ok: false, message: 'Requires running inside the Chrome/Edge extension.' };
    }
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id || !tab.url || !/^https:\/\/(www\.)?redbubble\.com\//i.test(tab.url)) {
        return { ok: false, message: 'Switch to a redbubble.com upload or duplicate tab first.' };
      }
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: () => {
          const labelTextFor = (cb) => {
            if (cb.id) {
              const explicit = document.querySelector(`label[for="${CSS.escape(cb.id)}"]`);
              if (explicit) return explicit.textContent.trim();
            }
            const wrapped = cb.closest('label');
            if (wrapped) return wrapped.textContent.trim();
            return (cb.parentElement ? cb.parentElement.textContent : '').trim();
          };
          let colBoxes = [...document.querySelectorAll('input[type="checkbox"][name*="collection" i], input[type="checkbox"][id*="collection" i]')];
          if (!colBoxes.length) {
            const colContainer = [...document.querySelectorAll('section, div, fieldset')].find((el) => {
              const hd = el.querySelector('h1, h2, h3, h4, strong, label');
              return hd && /^\s*collections\s*$/i.test(hd.textContent || '');
            });
            if (colContainer) colBoxes = [...colContainer.querySelectorAll('input[type="checkbox"]')];
          }
          const collections = [];
          const checked = [];
          const seen = new Set();
          for (const cb of colBoxes) {
            const name = labelTextFor(cb);
            if (!name || seen.has(name.toLowerCase())) continue;
            seen.add(name.toLowerCase());
            collections.push(name);
            if (cb.checked) checked.push(name);
          }
          return { collections, checked };
        },
      });
      const res = results && results[0] && results[0].result;
      if (!res || !res.collections || !res.collections.length) {
        return { ok: false, message: 'No collections found on this Redbubble page.' };
      }
      uploadPrefs.availableCollections = res.collections;
      if (!uploadPrefs.selectedCollections.length && res.checked.length) {
        uploadPrefs.selectedCollections = res.checked;
      }
      await saveState(PREFS_KEY, uploadPrefs);
      return { ok: true, collections: res.collections, message: `Fetched ${res.collections.length} collection(s).` };
    } catch (err) {
      return { ok: false, message: err?.message || 'Could not fetch collections.' };
    }
  }

  function buildUploadOptionsCard(statusEl, onChange) {
    const fetchStatus = h('span', { className: 'muted' });
    const fetchBtn = h('button', { type: 'button', className: 'btn small' }, 'Fetch collections');
    const colChipsWrap = h('div', { className: 'chips' });

    const renderCollectionChips = () => {
      colChipsWrap.textContent = '';
      const selected = new Set(uploadPrefs.selectedCollections.map((c) => c.toLowerCase()));
      for (const name of uploadPrefs.availableCollections) {
        const active = selected.has(name.toLowerCase());
        const chip = h('button', {
          type: 'button',
          className: `chip${active ? ' used' : ''}`,
          onclick: () => {
            const idx = uploadPrefs.selectedCollections.findIndex((c) => c.toLowerCase() === name.toLowerCase());
            if (idx >= 0) uploadPrefs.selectedCollections.splice(idx, 1);
            else uploadPrefs.selectedCollections.push(name);
            saveState(PREFS_KEY, uploadPrefs);
            renderCollectionChips();
            if (onChange) onChange();
          },
        }, name);
        colChipsWrap.appendChild(chip);
      }
    };
    renderCollectionChips();

    fetchBtn.addEventListener('click', async () => {
      fetchBtn.disabled = true;
      fetchBtn.textContent = 'Fetching…';
      const res = await fetchRedbubbleCollections();
      fetchBtn.disabled = false;
      fetchBtn.textContent = 'Fetch collections';
      fetchStatus.textContent = res.message;
      if (res.ok) renderCollectionChips();
    });

    const mediaChipsWrap = h('div', { className: 'chips' });
    const renderMediaChips = () => {
      mediaChipsWrap.textContent = '';
      const selected = new Set(uploadPrefs.media.map((m) => m.toLowerCase()));
      for (const m of MEDIA_OPTIONS) {
        const active = selected.has(m.toLowerCase());
        const chip = h('button', {
          type: 'button',
          className: `chip${active ? ' used' : ''}`,
          onclick: () => {
            const idx = uploadPrefs.media.findIndex((x) => x.toLowerCase() === m.toLowerCase());
            if (idx >= 0) {
              uploadPrefs.media.splice(idx, 1);
            } else {
              if (uploadPrefs.media.length >= 2) uploadPrefs.media.shift();
              uploadPrefs.media.push(m);
            }
            saveState(PREFS_KEY, uploadPrefs);
            renderMediaChips();
            if (onChange) onChange();
          },
        }, m);
        mediaChipsWrap.appendChild(chip);
      }
    };
    renderMediaChips();

    const makePrefToggle = (label, checked, onToggle) => {
      const cb = h('input', { type: 'checkbox' });
      cb.checked = checked;
      cb.addEventListener('change', () => {
        onToggle(cb.checked);
        saveState(PREFS_KEY, uploadPrefs);
        if (onChange) onChange();
      });
      return h('label', { className: 'toggle-inline' }, cb, label);
    };

    const isRedbubble = !uploadPrefs.platform || uploadPrefs.platform === 'redbubble';
    const isZazzle = uploadPrefs.platform === 'zazzle';
    const zCfg = uploadPrefs.zazzle || (uploadPrefs.zazzle = {
      productType: 'Mug', appendProductToTitle: false,
      department: 'Home & Living > Drinkware > Mugs', recipient: 'Anyone', storeCategory: '', royalty: '10',
    });
    const summaryMeta = h('span', { className: 'muted' });
    const updateSummary = () => {
      const platLabel = getPlatform().label;
      if (isRedbubble) {
        const mCount = uploadPrefs.media.length;
        const cCount = uploadPrefs.selectedCollections.length;
        const vis = uploadPrefs.visibility === 'Anybody (public)' ? 'Public' : 'Private';
        summaryMeta.textContent = `${platLabel} · Media (${mCount}) · Collections (${cCount}) · ${vis}`;
      } else if (isZazzle) {
        summaryMeta.textContent = `${platLabel} · ${zCfg.productType || 'From Sheet'} · ${zCfg.royalty || '10'}%`;
      } else {
        summaryMeta.textContent = `${platLabel} · Mature: ${uploadPrefs.matureContent}`;
      }
    };
    updateSummary();

    let zazzleControls = null;
    if (isZazzle) {
      const prodSel = h('select', { className: 'url-input', 'aria-label': 'Zazzle product type' },
        ...Object.keys(ZAZZLE_PRODUCT_PRESETS).map((k) => h('option', { value: k }, k)));
      prodSel.value = zCfg.productType || 'Mug';
      const deptInput = h('input', {
        type: 'text', className: 'url-input',
        value: zCfg.department || '',
        placeholder: 'e.g. Home & Living > Drinkware > Mugs',
        'aria-label': 'Zazzle department',
      });
      prodSel.addEventListener('change', () => {
        zCfg.productType = prodSel.value;
        const presetDept = ZAZZLE_PRODUCT_PRESETS[prodSel.value];
        if (presetDept) {
          zCfg.department = presetDept;
          deptInput.value = presetDept;
        }
        saveState(PREFS_KEY, uploadPrefs);
        updateSummary();
      });
      deptInput.addEventListener('change', () => {
        zCfg.department = deptInput.value.trim();
        saveState(PREFS_KEY, uploadPrefs);
      });
      const recSel = h('select', { className: 'url-input', 'aria-label': 'Zazzle recipient' },
        ...['Anyone', 'Friend', 'Mom', 'Dad', 'Kids', 'Teacher', 'Couple', 'Coworker'].map((r) => h('option', { value: r }, r)));
      recSel.value = zCfg.recipient || 'Anyone';
      recSel.addEventListener('change', () => {
        zCfg.recipient = recSel.value;
        saveState(PREFS_KEY, uploadPrefs);
      });
      const storeCatInput = h('input', {
        type: 'text', className: 'url-input',
        value: zCfg.storeCategory || '',
        placeholder: 'Optional store category (e.g. Christmas)',
        'aria-label': 'Zazzle store category',
      });
      storeCatInput.addEventListener('change', () => {
        zCfg.storeCategory = storeCatInput.value.trim();
        saveState(PREFS_KEY, uploadPrefs);
      });
      const royaltyInput = h('input', {
        type: 'number', className: 'url-input', min: '5', max: '99',
        value: zCfg.royalty || '10',
        'aria-label': 'Zazzle royalty percent',
      });
      royaltyInput.addEventListener('change', () => {
        zCfg.royalty = royaltyInput.value.trim() || '10';
        saveState(PREFS_KEY, uploadPrefs);
        updateSummary();
      });

      zazzleControls = h('div', { className: 'field' },
        h('div', { className: 'field-head' }, h('span', { className: 'muted' }, 'Target product type (single-product mode)')),
        prodSel,
        makePrefToggle('Append product type to title', !!zCfg.appendProductToTitle, (on) => {
          zCfg.appendProductToTitle = on;
        }),
        h('div', { className: 'field-head', style: 'margin-top:6px' }, h('span', { className: 'muted' }, 'Department / Category')),
        deptInput,
        h('div', { className: 'field-head' }, h('span', { className: 'muted' }, 'Recipient')),
        recSel,
        h('div', { className: 'field-head' }, h('span', { className: 'muted' }, 'Store category')),
        storeCatInput,
        h('div', { className: 'field-head' }, h('span', { className: 'muted' }, 'Royalty %')),
        royaltyInput);
    }

    return h('section', { className: 'card card-accordion' },
      h('details', { open: (isRedbubble && !uploadPrefs.selectedCollections.length) || isZazzle },
        h('summary', {}, h('span', {}, 'Auto-click settings'), summaryMeta),
        zazzleControls,
        isRedbubble ? h('div', { className: 'field' },
          h('div', { className: 'field-head' }, h('span', { className: 'muted' }, 'Media (up to 2)')),
          mediaChipsWrap) : null,
        isRedbubble ? h('div', { className: 'field' },
          h('div', { className: 'field-head' },
            h('span', { className: 'muted' }, `Collections (${uploadPrefs.selectedCollections.length} selected)`),
            fetchBtn),
          fetchStatus,
          colChipsWrap) : null,
        h('div', { className: 'field' },
          h('div', { className: 'btn-row' },
            isRedbubble ? makePrefToggle('Public (Anybody)', uploadPrefs.visibility === 'Anybody (public)', (on) => {
              uploadPrefs.visibility = on ? 'Anybody (public)' : 'Only You (private)';
              updateSummary();
            }) : null,
            makePrefToggle('Mature: No', uploadPrefs.matureContent === 'No', (on) => {
              uploadPrefs.matureContent = on ? 'No' : 'Yes';
              updateSummary();
            }),
            makePrefToggle('Agree user agreement', uploadPrefs.agreeRights !== false, (on) => {
              uploadPrefs.agreeRights = on;
            }))))
    );
  }

  function makeAutofillBtn(getPayload, statusEl, onSuccess = null) {
    const btn = h('button', { type: 'button', className: 'btn primary' }, 'Autofill page');
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      btn.textContent = 'Filling…';
      statusEl.hidden = true;
      const res = await autofillActiveTab(getPayload());
      btn.disabled = false;
      btn.textContent = res.ok ? 'Autofilled' : 'Autofill page';
      btn.classList.toggle('copied', res.ok);
      btn.classList.toggle('failed', !res.ok);
      statusEl.textContent = res.message;
      statusEl.className = `autofill-status ${res.ok ? 'ok' : 'err'}`;
      statusEl.hidden = false;
      if (res.ok && typeof onSuccess === 'function') onSuccess(res.filled);
      clearTimeout(btn._t);
      btn._t = setTimeout(() => {
        btn.textContent = 'Autofill page';
        btn.classList.remove('copied', 'failed');
      }, 1800);
    });
    return btn;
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
    const plat = uploadPrefs.platform || 'redbubble';
    const progressKey = plat === 'redbubble'
      ? `rbcomp:excel-done:v1:${JSON.stringify(groups)}`
      : `rbcomp:excel-done:v1:${plat}:${JSON.stringify(groups)}`;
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
    const imgMap = new Map();
    for (const f of files) {
      const rel = (f.webkitRelativePath || f.name).replace(/\\/g, '/');
      byRel.set(rel, f);
      if (/\.(png|jpe?g)$/i.test(f.name)) {
        imgMap.set(rel, f);
        if (!imgMap.has(f.name)) imgMap.set(f.name, f);
      }
    }
    loadedImageFiles = imgMap;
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
        const xlsxRel = (file.webkitRelativePath || file.name).replace(/\\/g, '/');
        const xlsxDir = xlsxRel.includes('/') ? xlsxRel.slice(0, xlsxRel.lastIndexOf('/')) : '';
        const relKeys = [...byRel.keys()];
        for (const row of rows) {
          const sameDir = xlsxDir ? `${xlsxDir}/${row.image}` : row.image;
          const match = byRel.has(sameDir) ? sameDir
            : relKeys.find((rel) => rel === row.image || rel.endsWith(`/${row.image}`));
          row.relativePath = match || row.image;
        }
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
      const resolveRelPath = (absOrRel) => {
        if (!absOrRel) return null;
        const base = String(absOrRel).replace(/\\/g, '/').split('/').pop();
        const inDir = dir ? `${dir}/${base}` : base;
        if (byRel.has(inDir)) return inDir;
        const parentDir = dir.includes('/') ? dir.slice(0, dir.lastIndexOf('/')) : '';
        const inParent = parentDir ? `${parentDir}/${base}` : base;
        if (byRel.has(inParent)) return inParent;
        return [...byRel.keys()].find((r) => r === base || r.endsWith(`/${base}`)) || inDir;
      };
      if (listing.uploadFile) listing.relativeUploadFile = resolveRelPath(listing.uploadFile);
      for (const g of (listing.groups || [])) {
        if (g.uploadImage || g.image) g.relativeImage = resolveRelPath(g.uploadImage || g.image);
      }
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
      els.quotaBadge.textContent = `${getPlatform().label} · ${works.length} listings`;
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
      const pct = works.length ? Math.round((uploaded / works.length) * 100) : 0;
      els.progressTrack.hidden = false;
      els.progressFill.style.width = `${pct}%`;
      els.queueNote.textContent = pending.length
        ? `${uploaded}/${works.length} uploaded (${pct}%) · ${pending.length} remaining`
        : `All ${works.length} listings are marked uploaded.`;
      els.queueNote.hidden = false;
      els.queueNote.classList.add('progress');
      return els.hideRecorded.checked && pending.length ? pending : works;
    }
    els.progressTrack.hidden = true;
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

  let bulkAttachRunId = 0;

  async function attachTeePublicBulk25(statusEl) {
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.scripting) return;
    if (!excelQueue) return;
    const pending = works.filter((w) => !excelQueue.uploaded.has(w.id)).slice(0, 25);
    const items = pending.map((w) => {
      const dp = w.row.relativePath || w.row.image;
      return { work: w, file: loadedImageFiles.get(dp) || loadedImageFiles.get(w.row.image) || null };
    }).filter((x) => x.file);
    if (!items.length) {
      statusEl.textContent = 'No pending PNGs in memory. Click Load Folder first.';
      statusEl.className = 'autofill-status err';
      statusEl.hidden = false;
      return;
    }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !/teepublic\.com\/designs\/bulk_uploader/i.test(tab.url || '')) {
      statusEl.textContent = 'Open https://www.teepublic.com/designs/bulk_uploader first.';
      statusEl.className = 'autofill-status err';
      statusEl.hidden = false;
      return;
    }
    const attachFn = window.PodFillers && window.PodFillers.teepublicBulkAttach;
    if (!attachFn) return;
    const runId = ++bulkAttachRunId;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const getBulkState = async () => {
      try {
        const res = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          world: 'MAIN',
          func: () => {
            const pubIds = (document.querySelector('#public_ids')?.value || '').split(',').map((s) => s.trim()).filter(Boolean).length;
            const tiles = document.querySelectorAll('.jsBulkUploaderImages > *').length;
            const statusTxt = (document.querySelector('.jsBulkUploaderStatus')?.textContent || '').toLowerCase();
            const bodyTxt = (document.querySelector('#bulk_uploader')?.innerText || '').slice(0, 1200).toLowerCase();
            const limitReached = /limit|24\s*hour|daily\s*cap|too\s*many|maximum\s*reached/.test(statusTxt + ' ' + bodyTxt);
            const uploading = /uploading|processing|%\b/.test(statusTxt)
              || !!document.querySelector('.jsBulkUploader .progress:not([style*="display: none"]), .jsBulkUploader .uploading');
            return { pubIds, tiles, uploading, limitReached };
          },
        });
        return (res && res[0] && res[0].result) || { pubIds: 0, tiles: 0, uploading: false, limitReached: false };
      } catch (_) {
        return { pubIds: 0, tiles: 0, uploading: false, limitReached: false };
      }
    };

    let attached = 0;
    for (const item of items) {
      if (runId !== bulkAttachRunId) return;
      attached += 1;
      const before = await getBulkState();
      if (before.limitReached) {
        statusEl.textContent = `Uploaded ${before.pubIds} PNG(s) (TeePublic limit reached) — click Start assistive queue to autofill.`;
        statusEl.className = 'autofill-status ok';
        return;
      }
      statusEl.textContent = `Uploading ${attached}/${items.length}: ${item.file.name}…`;
      statusEl.className = 'autofill-status ok';
      statusEl.hidden = false;
      const b64 = await bufferToBase64(item.file);
      if (runId !== bulkAttachRunId) return;
      const res = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: attachFn,
        args: [{ imageBase64: b64, imageName: item.file.name, imageType: item.file.type || 'image/png' }],
      });
      const out = res && res[0] && res[0].result;
      if (!out || !out.ok) {
        statusEl.textContent = (out && out.error) || `Failed attaching ${item.file.name}.`;
        statusEl.className = 'autofill-status err';
        return;
      }
      // Wait for TeePublic to finish uploading this PNG (stop early if limit reached or cancelled)
      let stoppedByLimit = false;
      for (let poll = 0; poll < 60; poll++) {
        await sleep(500);
        if (runId !== bulkAttachRunId) return;
        const now = await getBulkState();
        if (now.limitReached) {
          stoppedByLimit = true;
          break;
        }
        if (now.pubIds > before.pubIds || (now.tiles > before.tiles && !now.uploading)) {
          break;
        }
      }
      if (stoppedByLimit) {
        const now = await getBulkState();
        statusEl.textContent = `Uploaded ${now.pubIds} PNG(s) (TeePublic limit reached) — click Start assistive queue to autofill.`;
        statusEl.className = 'autofill-status ok';
        return;
      }
      statusEl.textContent = `Uploaded ${attached}/${items.length} — waiting 1s…`;
      await sleep(1000);
    }
    statusEl.textContent = `Uploaded ${attached} PNG(s)! Click GET STARTED or Start assistive queue.`;
    statusEl.className = 'autofill-status ok';
  }

  function buildWorkbookPayload(work, forQueue = false) {
    const row = work.row;
    const displayPath = row.relativePath || row.image;
    const matchedImageFile = loadedImageFiles.get(displayPath) || loadedImageFiles.get(row.image) || null;
    const isAutoSave = !!(forQueue && uploadPrefs.queueMode === 'auto_save');
    const isTpBulk = (uploadPrefs.platform === 'teepublic' && (uploadPrefs.tpUploadMode || 'bulk') === 'bulk');
    return {
      title: row.title,
      tags: row.tags,
      description: row.description,
      translations: Array.isArray(row.translations) && row.translations.length ? row.translations : undefined,
      backgroundColor: '#000000',
      autoSave: isAutoSave,
      autoSaveDelayMs: isAutoSave ? randomDelayMs(isTpBulk ? 8000 : 55000, isTpBulk ? 14000 : 70000) : 0,
      skipImageUpload: isTpBulk && forQueue,
      zazzle: uploadPrefs.zazzle,
      imageFile: matchedImageFile,
      settings: {
        media: uploadPrefs.media,
        collections: uploadPrefs.selectedCollections,
        syncCollections: true,
        defaultProduct: uploadPrefs.defaultProduct,
        visibility: uploadPrefs.visibility,
        matureContent: uploadPrefs.matureContent,
        agreeRights: uploadPrefs.agreeRights,
      },
    };
  }

  function stopAssistiveQueue(msg = '', isError = false) {
    if (assistiveQueue.timerId) {
      clearTimeout(assistiveQueue.timerId);
    }
    if (countdownIntervalId) {
      clearInterval(countdownIntervalId);
      countdownIntervalId = null;
    }
    assistiveQueue = {
      active: false, tabId: null, phase: 'idle',
      statusText: msg, isError, timerId: null,
      countdownEndMs: 0, countdownLabel: '', errorRetries: 0,
    };
    if (excelQueue && activeId) renderSelected();
  }

  async function checkTabServerError(tabId) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: () => {
          const hasForm = !!document.querySelector('#product-editor, #add-new-work, #work_title_en, #design_design_title');
          if (hasForm) return false;
          const title = (document.title || '').toLowerCase();
          const body = (document.body && document.body.innerText ? document.body.innerText.slice(0, 800) : '').toLowerCase();
          const text = `${title}\n${body}`;
          return /\b(500|502|503|504)\b|something went wrong|internal server error|application error|we['’]re sorry/i.test(text);
        },
      });
      return !!(results && results[0] && results[0].result);
    } catch (_) {
      return false;
    }
  }

  function recoverFromServerError(tabId, matched, reason = 'Server 500 error') {
    if (!assistiveQueue.active) return;
    const retries = (assistiveQueue.errorRetries || 0) + 1;
    assistiveQueue.errorRetries = retries;
    if (retries > 3) {
      stopAssistiveQueue(`Stopped after 3 consecutive server errors (${reason}). Retry when site stabilizes.`, true);
      return;
    }
    if (assistiveQueue.timerId) {
      clearTimeout(assistiveQueue.timerId);
      assistiveQueue.timerId = null;
    }
    const waitMs = randomDelayMs(15000, 25000);
    const current = works.find((w) => w.id === activeId);
    const numLabel = current ? `#${current.number}` : 'current item';
    assistiveQueue.phase = 'cooldown_next';
    assistiveQueue.isError = true;
    assistiveQueue.statusText = `${reason} — retrying ${numLabel} (attempt ${retries}/3) in ${Math.round(waitMs / 1000)}s…`;
    setQueueCountdown(waitMs, `to retry (${retries}/3)`);
    renderSelected();
    const targetUrl = (matched && matched.hostRegex.test(uploadPrefs.templateUrl || '') && !/teepublic\.com\/designs\/\d+\/edit/i.test(uploadPrefs.templateUrl || ''))
      ? uploadPrefs.templateUrl
      : (matched ? matched.uploadUrl : getPlatform().uploadUrl);
    assistiveQueue.timerId = setTimeout(() => {
      if (!assistiveQueue.active) return;
      assistiveQueue.timerId = null;
      setQueueCountdown(0, '');
      assistiveQueue.phase = 'waiting_next_load';
      assistiveQueue.isError = false;
      assistiveQueue.statusText = `Retrying ${numLabel} (attempt ${retries}/3)…`;
      renderSelected();
      chrome.tabs.update(tabId, { url: targetUrl });
    }, waitMs);
  }

  async function startAssistiveQueue() {
    if (!excelQueue || !activeId) return;
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.scripting) {
      stopAssistiveQueue('Assistive queue requires running inside the Chrome/Edge extension.', true);
      return;
    }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !tab.url || !isSupportedPodUrl(tab.url)) {
      stopAssistiveQueue(`Switch to your ${getPlatform().label} upload tab first.`, true);
      return;
    }
    const matchedPlat = Object.entries(POD_PLATFORMS).find(([, cfg]) => cfg.hostRegex.test(tab.url));
    if (matchedPlat) {
      const [platKey, cfg] = matchedPlat;
      if (platKey === 'teepublic') {
        uploadPrefs.templateUrl = cfg.uploadUrl;
        saveState(PREFS_KEY, uploadPrefs);
      } else if (cfg.uploaderRegex.test(tab.url)) {
        uploadPrefs.templateUrl = tab.url;
        saveState(PREFS_KEY, uploadPrefs);
      }
    }
    const current = works.find((w) => w.id === activeId);
    if (!current) return;
    if (matchedPlat && matchedPlat[0] === 'teepublic') {
      const isBulkMode = (uploadPrefs.tpUploadMode || 'bulk') === 'bulk';
      if (!isBulkMode && !matchedPlat[1].uploaderRegex.test(tab.url)) {
        assistiveQueue = {
          active: true,
          tabId: tab.id,
          phase: 'waiting_next_load',
          statusText: `Creating new TeePublic design for #${current.number}…`,
          isError: false,
          timerId: null,
        };
        renderSelected();
        chrome.tabs.update(tab.id, { url: matchedPlat[1].uploadUrl });
        return;
      }
      if (isBulkMode && /\/designs\/bulk_uploader\b/i.test(tab.url)) {
        // Cancel any ongoing bulk attach loop and immediately start autofilling uploaded designs
        bulkAttachRunId += 1;
        const check = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          world: 'MAIN',
          func: () => {
            const dz = document.querySelector('#bulk_uploader .jsBulkUploaderDropzone');
            const ed = document.querySelector('#product-editor');
            const dzVis = dz && window.getComputedStyle(dz).display !== 'none';
            const edVis = ed && window.getComputedStyle(ed).display !== 'none';
            const pubIds = (document.querySelector('#public_ids')?.value || '').split(',').map((s) => s.trim()).filter(Boolean).length;
            const tiles = document.querySelectorAll('.jsBulkUploaderImages > *').length;
            const hasUploaded = pubIds > 0 || tiles > 0;
            if (dzVis && !edVis && hasUploaded) {
              const startBtn = document.querySelector('.jsBulkUploaderGetStarted, #bulk_uploader .jsGetStarted')
                || [...document.querySelectorAll('#bulk_uploader button, #bulk_uploader a')].find(
                  (el) => /get\s*started/i.test((el.textContent || '').trim())
                );
              if (startBtn) startBtn.click();
            }
            return { dzVis: !!dzVis, edVis: !!edVis, hasUploaded };
          },
        });
        const st = check && check[0] && check[0].result;
        if (st && st.dzVis && !st.edVis) {
          if (!st.hasUploaded) {
            stopAssistiveQueue('No uploaded PNGs found yet. Attach PNGs or upload at least 1 design first.', true);
            return;
          }
          // Wait briefly for Stage 2 #product-editor to appear after clicking GET STARTED
          for (let w = 0; w < 12; w++) {
            await sleep(500);
            const edRes = await chrome.scripting.executeScript({
              target: { tabId: tab.id },
              world: 'MAIN',
              func: () => {
                const ed = document.querySelector('#product-editor');
                return !!(ed && window.getComputedStyle(ed).display !== 'none');
              },
            });
            if (edRes && edRes[0] && edRes[0].result) break;
          }
        }
      }
    }
    const isAutoSave = uploadPrefs.queueMode === 'auto_save';
    const payload = buildWorkbookPayload(current, true);
    const delaySec = payload.autoSaveDelayMs ? Math.round(payload.autoSaveDelayMs / 1000) : 0;
    assistiveQueue = {
      active: true,
      tabId: tab.id,
      phase: 'waiting_save',
      statusText: `Autofilling #${current.number}${isAutoSave ? ` (Auto-Save in ~${delaySec}s)…` : '…'}`,
      isError: false,
      timerId: null,
      countdownEndMs: 0,
      countdownLabel: '',
    };
    if (isAutoSave && payload.autoSaveDelayMs) {
      setQueueCountdown(payload.autoSaveDelayMs, getPlatform().label === 'TeePublic' ? 'to publish' : 'to save');
    } else {
      setQueueCountdown(0, '');
    }
    renderSelected();
    const res = await autofillActiveTab(payload, tab.id);
    if (!assistiveQueue.active) return;
    setQueueCountdown(0, '');
    assistiveQueue.statusText = res.ok
      ? (isAutoSave
        ? `Autofilled & saved #${current.number} (${res.filled.join(', ')}) — waiting for redirect…`
        : `Autofilled #${current.number} (${res.filled.join(', ')}). Review & click ${getPlatform().label === 'TeePublic' ? 'Publish' : 'Save work'}.`)
      : res.message;
    assistiveQueue.isError = !res.ok;
    renderSelected();
  }

  if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.onUpdated) {
    chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
      if (!assistiveQueue.active || tabId !== assistiveQueue.tabId || !excelQueue) return;
      const url = changeInfo.url || tab?.url || '';
      if (assistiveQueue.phase === 'waiting_save') {
        const matched = Object.values(POD_PLATFORMS).find((p) => p.hostRegex.test(url));
        const isTpBulkStage2Reload = matched && matched.label === 'TeePublic'
          && (uploadPrefs.tpUploadMode || 'bulk') === 'bulk'
          && /\/designs\/bulk_uploader\b/i.test(url)
          && changeInfo.status === 'complete';
        const isPostSave = matched && !matched.uploaderRegex.test(url) && matched.postSaveRegex.test(url);
        if (!isPostSave && !isTpBulkStage2Reload) {
          if (changeInfo.status === 'complete' && matched && !matched.uploaderRegex.test(url)) {
            if (await checkTabServerError(tabId)) {
              recoverFromServerError(tabId, matched, '500 error after save');
            }
          }
          return;
        }
        if (changeInfo.status === 'complete' && await checkTabServerError(tabId)) {
          recoverFromServerError(tabId, matched, '500 error page');
          return;
        }
        assistiveQueue.errorRetries = 0;
        const justSavedId = activeId;
        if (justSavedId && !excelQueue.uploaded.has(justSavedId)) {
          markWorkbookWork(justSavedId);
        }
        const nextWork = works.find((w) => w.id === activeId && !excelQueue.uploaded.has(w.id));
        if (!nextWork) {
          stopAssistiveQueue('All listings in this queue are marked uploaded!');
          return;
        }
        if (isTpBulkStage2Reload) {
          // Bulk Stage 2 already navigated to the next design; autofill it after settle.
          assistiveQueue.phase = 'waiting_next_load';
        } else {
          const gapMs = randomDelayMs(30000, 38000);
          assistiveQueue.phase = 'cooldown_next';
          assistiveQueue.statusText = `Saved! Waiting ${Math.round(gapMs / 1000)}s before loading #${nextWork.number}…`;
          assistiveQueue.isError = false;
          setQueueCountdown(gapMs, 'to load new art');
          renderSelected();
          const targetUrl = (matched && matched.hostRegex.test(uploadPrefs.templateUrl || '') && !/teepublic\.com\/designs\/\d+\/edit/i.test(uploadPrefs.templateUrl || ''))
            ? uploadPrefs.templateUrl
            : (matched ? matched.uploadUrl : getPlatform().uploadUrl);
          assistiveQueue.timerId = setTimeout(() => {
            if (!assistiveQueue.active) return;
            assistiveQueue.timerId = null;
            assistiveQueue.phase = 'waiting_next_load';
            assistiveQueue.statusText = `Opening template for #${nextWork.number}…`;
            renderSelected();
            chrome.tabs.update(tabId, { url: targetUrl });
          }, gapMs);
          return;
        }
      }
      if (assistiveQueue.phase === 'waiting_next_load') {
        const matched = Object.values(POD_PLATFORMS).find((p) => p.hostRegex.test(url));
        const onUploader = matched && matched.uploaderRegex.test(url);
        if (changeInfo.status !== 'complete') return;
        if (!onUploader) {
          if (matched && await checkTabServerError(tabId)) {
            recoverFromServerError(tabId, matched, '500 error loading uploader');
          }
          return;
        }
        assistiveQueue.phase = 'filling_next';
        const nextWork = works.find((w) => w.id === activeId);
        if (!nextWork) {
          stopAssistiveQueue('Queue finished.');
          return;
        }
        const isAutoSave = uploadPrefs.queueMode === 'auto_save';
        const payload = buildWorkbookPayload(nextWork, true);
        const delaySec = payload.autoSaveDelayMs ? Math.round(payload.autoSaveDelayMs / 1000) : 0;
        assistiveQueue.statusText = `Page loaded — autofilling #${nextWork.number}${isAutoSave ? ` (Auto-Save in ~${delaySec}s)…` : '…'}`;
        if (isAutoSave && payload.autoSaveDelayMs) {
          setQueueCountdown(payload.autoSaveDelayMs + 1500, getPlatform().label === 'TeePublic' ? 'to publish' : 'to save');
        } else {
          setQueueCountdown(0, '');
        }
        renderSelected();
        assistiveQueue.timerId = setTimeout(async () => {
          if (!assistiveQueue.active) return;
          assistiveQueue.timerId = null;
          let res = await autofillActiveTab(payload, tabId);
          if (!assistiveQueue.active) return;
          if (!res.ok && /frame|removed|not found/i.test(res.message || '')) {
            if (await checkTabServerError(tabId)) {
              recoverFromServerError(tabId, matched, '500 error on uploader');
              return;
            }
            assistiveQueue.statusText = `Retrying #${nextWork.number} after page settle…`;
            renderSelected();
            await new Promise((r) => setTimeout(r, 2500));
            if (!assistiveQueue.active) return;
            res = await autofillActiveTab(payload, tabId);
            if (!assistiveQueue.active) return;
          }
          setQueueCountdown(0, '');
          if (res.ok) assistiveQueue.errorRetries = 0;
          assistiveQueue.phase = 'waiting_save';
          assistiveQueue.statusText = res.ok
            ? (isAutoSave
              ? `Autofilled & saved #${nextWork.number} (${res.filled.join(', ')}) — waiting for redirect…`
              : `Autofilled #${nextWork.number} (${res.filled.join(', ')}). Review & click ${getPlatform().label === 'TeePublic' ? 'Publish' : 'Save work'}.`)
            : res.message;
          assistiveQueue.isError = !res.ok;
          renderSelected();
        }, 1500);
      }
    });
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
    const renderWorkbookTranslation = ({ language, title, description, tags }) => {
      const platformLanguage = Object.hasOwn(LANG_NAMES, language);
      const name = platformLanguage ? LANG_NAMES[language] : `${LANGUAGE_NAMES.of(language)} (${language.toUpperCase()})`;
      const [trMainTag, ...trOtherTags] = tags || [];
      return h('div', { className: 'subcard' },
        h('div', { className: 'subcard-head' }, name),
        h('p', { className: 'muted' }, platformLanguage
          ? 'Copy to the corresponding language section in Redbubble.'
          : 'Artwork language · included in the default bilingual listing fields.'),
        title ? showField('Title', title, 'Copy title') : null,
        trMainTag ? showField('Main tag', trMainTag, 'Copy main tag') : null,
        trOtherTags.length ? showField('Supporting tags', trOtherTags.join(', '), 'Copy supporting tags') : null,
        description ? showField('Description', description, 'Copy description') : null);
    };
    const translations = row.translations || [];
    const step = (label, adjacent) => h('button', {
      type: 'button', className: 'btn', disabled: !adjacent,
      onclick: () => selectWorkbookWork(adjacent.id),
    }, label);
    const displayPath = row.relativePath || row.image;
    const matchedImageFile = loadedImageFiles.get(displayPath) || loadedImageFiles.get(row.image) || null;
    revokeUrls();
    let previewWrap = null;
    if (matchedImageFile) {
      const prevUrl = URL.createObjectURL(matchedImageFile);
      objectUrls.push(prevUrl);
      const img = h('img', {
        className: 'preview-img',
        src: prevUrl,
        alt: row.title || 'Artwork preview',
      });
      const tabs = h('div', { className: 'preview-tabs' });
      const addTab = (label, cls, active) => {
        const b = h('button', { type: 'button', className: active ? 'active' : '' }, label);
        b.addEventListener('click', () => {
          tabs.querySelectorAll('button').forEach((x) => x.classList.remove('active'));
          b.classList.add('active');
          img.className = `preview-img ${cls}`.trim();
        });
        tabs.appendChild(b);
      };
      addTab('Transparent', '', true);
      addTab('Dark product', 'dark', false);
      previewWrap = h('div', { className: 'preview-wrap' }, tabs, img);
    }
    const clipboard = [
      `Title: ${row.title}`,
      `Description: ${row.description}`,
      `Main tag: ${mainTag}`,
      ...(supportingTags ? [`Supporting tags: ${supportingTags}`] : []),
      `Default colour: #000000`,
      `Image: ${displayPath}`,
    ].join('\n');
    const autofillStatus = h('div', { className: 'autofill-status', hidden: true });
    const autofillBtn = makeAutofillBtn(() => buildWorkbookPayload(work), autofillStatus);
    autofillBtn.appendChild(h('span', { className: 'kbd-hint' }, 'Alt+A'));

    if (els.btnDoneNext) {
      els.btnDoneNext.hidden = false;
      els.btnDoneNext.textContent = '';
      els.btnDoneNext.append(
        uploaded ? 'Pending' : 'Done & next',
        h('span', { className: 'kbd-hint' }, 'Alt+N')
      );
      els.btnDoneNext.onclick = () => markWorkbookWork(work.id);
    }

    const makeQueueModeRadio = (mode, label) => {
      const r = h('input', { type: 'radio', name: 'rb-queue-mode', value: mode });
      r.checked = (uploadPrefs.queueMode || 'assistive') === mode;
      r.addEventListener('change', () => {
        if (!r.checked) return;
        uploadPrefs.queueMode = mode;
        saveState(PREFS_KEY, uploadPrefs);
        renderSelected();
      });
      return h('label', { className: 'toggle-inline' }, r, label);
    };

    const isTeePublic = getPlatform().label === 'TeePublic';
    const isTpBulk = isTeePublic && (uploadPrefs.tpUploadMode || 'bulk') === 'bulk';
    const makeTpModeRadio = (mode, label) => {
      const r = h('input', { type: 'radio', name: 'tp-upload-mode', value: mode });
      r.checked = (uploadPrefs.tpUploadMode || 'bulk') === mode;
      r.addEventListener('change', () => {
        if (!r.checked) return;
        uploadPrefs.tpUploadMode = mode;
        saveState(PREFS_KEY, uploadPrefs);
        renderSelected();
      });
      return h('label', { className: 'toggle-inline' }, r, label);
    };
    const bulkAttachStatus = h('div', { className: 'autofill-status', hidden: true });

    const assistiveCard = h('section', { className: 'card card-accordion' },
      h('details', { open: true },
        h('summary', {},
          h('span', {}, 'Sequential assistive queue'),
          h('span', { className: `pill${assistiveQueue.active ? ' on' : ''}` },
            assistiveQueue.active
              ? (uploadPrefs.queueMode === 'auto_save' ? 'Armed · Auto-Save' : 'Armed · Manual Save')
              : 'Off')),
        isTeePublic ? h('div', { className: 'field', style: 'padding-top:0; border-top:0' },
          h('div', { className: 'btn-row' },
            makeTpModeRadio('bulk', 'Bulk (25 PNGs · Default)'),
            makeTpModeRadio('single', 'One-by-One (Backup)')),
          isTpBulk ? h('div', { className: 'btn-row' },
            h('a', { className: 'btn small', href: POD_PLATFORMS.teepublic.bulkUrl, target: '_blank', rel: 'noopener noreferrer' }, 'Open Bulk Uploader'),
            h('button', { type: 'button', className: 'btn small primary', onclick: () => attachTeePublicBulk25(bulkAttachStatus) }, 'Attach 25 PNGs')) : null,
          bulkAttachStatus) : null,
        h('div', { className: 'btn-row', style: 'margin-bottom:6px' },
          makeQueueModeRadio('assistive', 'Assistive (Manual Save)'),
          makeQueueModeRadio('auto_save', 'Auto-Save / Publish')),
        h('div', { className: 'muted', style: 'margin-bottom:6px' },
          uploadPrefs.queueMode === 'auto_save'
            ? 'Autofills item, waits for PNG upload to complete, clicks Save/Publish, marks uploaded, and opens next template.'
            : 'Autofills current item, watches for your Save click redirect, marks uploaded, opens next template, and autofills it.'),
        h('div', { className: 'field' },
          h('div', { className: 'field-head' },
            h('span', { className: 'muted' }, `Next-item URL (${getPlatform().label})`),
            h('button', {
              type: 'button', className: 'btn small',
              onclick: async () => {
                if (typeof chrome !== 'undefined' && chrome.tabs) {
                  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
                  if (tab && tab.url && isSupportedPodUrl(tab.url)) {
                    uploadPrefs.templateUrl = /teepublic\.com\/designs\/\d+\/edit/i.test(tab.url)
                      ? POD_PLATFORMS.teepublic.uploadUrl
                      : tab.url;
                    saveState(PREFS_KEY, uploadPrefs);
                    renderSelected();
                  }
                }
              },
            }, 'Use current tab')),
          (() => {
            const inp = h('input', {
              type: 'text',
              className: 'url-input',
              value: uploadPrefs.templateUrl || getPlatform().uploadUrl,
              placeholder: getPlatform().uploadUrl,
              'aria-label': 'Next item template URL',
            });
            inp.addEventListener('change', () => {
              uploadPrefs.templateUrl = inp.value.trim() || getPlatform().uploadUrl;
              saveState(PREFS_KEY, uploadPrefs);
            });
            return inp;
          })()),
        h('div', { className: 'btn-row' },
          assistiveQueue.active
            ? h('button', { type: 'button', className: 'btn', onclick: () => stopAssistiveQueue('Assistive queue stopped.') }, 'Stop queue')
            : h('button', { type: 'button', className: 'btn primary', onclick: () => startAssistiveQueue() }, 'Start assistive queue'),
          h('span', { id: 'rb-queue-timer-pill', className: 'pill warn', hidden: true })),
        assistiveQueue.statusText
          ? h('div', { className: `autofill-status ${assistiveQueue.isError ? 'err' : 'ok'}` }, assistiveQueue.statusText)
          : null)
    );
    queueMicrotask(updateCountdownPill);

    const artworkCard = h('section', { className: 'card' },
      h('div', { className: 'muted' }, `${row.date} · ${row.topic}`),
      h('h2', { className: 'work-title' }, row.title),
      h('div', { className: 'btn-row' },
        h('span', { className: `pill${uploaded ? ' on' : ''}` }, uploaded ? 'Uploaded' : 'Pending'),
        h('span', { className: `pill ${matchedImageFile ? 'on' : 'warn'}` },
          matchedImageFile ? 'PNG ready' : 'Load Folder for PNG')),
      previewWrap,
      h('div', { className: 'btn-row' },
        h('a', { className: 'btn small', href: getPlatform().uploadUrl, target: '_blank', rel: 'noopener noreferrer' }, `Open ${getPlatform().label}`),
        makeCopyBtn(clipboard, 'Copy all', 'btn small')),
      autofillStatus,
      showField('PNG path (relative)', displayPath, 'Copy path', 'path'),
      showField('Title', row.title, 'Copy title'),
      showField('Main tag', mainTag, 'Copy main tag'),
      supportingTags ? showField('Supporting tags', supportingTags, 'Copy supporting tags') : null,
      showField('Description', row.description, 'Copy description')
    );

    els.workView.replaceChildren(
      assistiveCard,
      buildUploadOptionsCard(autofillStatus),
      artworkCard,
      ...(getPlatform().label === 'Redbubble' && translations.length ? [h('section', { className: 'card' },
        h('h3', {}, 'Localized listing text'),
        ...translations.map(renderWorkbookTranslation))] : [])
    );
    els.execDock.hidden = false;
    els.execDock.replaceChildren(
      h('div', { className: 'exec-dock-row' },
        h('div', { className: 'exec-dock-nav' },
          step('◀', list[index - 1]),
          step('▶', list[index + 1])),
        h('div', { className: 'exec-dock-actions' },
          autofillBtn))
    );
    window._rbActiveAutofillBtn = autofillBtn;
    window._rbActiveMarkBtn = els.btnDoneNext;
    els.footerMeta.textContent = `${excelQueue.name} · Row ${row.rowNumber}`;
  }

  async function renderSelected() {
    const seq = ++renderSeq;
    const w = works.find((item) => item.id === activeId);
    if (!w) {
      els.workView.textContent = '';
      els.execDock.hidden = true;
      if (els.btnDoneNext) els.btnDoneNext.hidden = true;
      return;
    }
    if (excelQueue) {
      renderWorkbookWork(w);
      return;
    }
    els.execDock.hidden = true;
    if (els.btnDoneNext) els.btnDoneNext.hidden = true;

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
    const uploadDisplayPath = listing.relativeUploadFile || listing.uploadFile;
    if (uploadDisplayPath) {
      const uDpi = mainImgInfo && (mainImgInfo.uploadDpi || mainImgInfo.dpi);
      const dpiPart = uDpi && uDpi[0] ? ` · ${uDpi[0]} DPI` : '';
      const meta = mainImgInfo && mainImgInfo.width
        ? `${mainImgInfo.width} × ${mainImgInfo.height} px${dpiPart}` + (mainImgInfo.cleanedFile ? ' · cleaned lossless copy' : '')
        : '';
      step1.appendChild(
        h('div', { className: 'field' },
          h('div', { className: 'field-head' },
            makeCheckbox('upload-main', 'Upload file path (relative)', stateKey, stateObj),
            makeCopyBtn(uploadDisplayPath, 'Copy path')
          ),
          h('div', { className: 'path' }, uploadDisplayPath),
          meta ? h('div', { className: 'muted', style: 'margin-top:3px' }, meta) : null
        )
      );
    }
    step1.appendChild(h('div', { className: 'muted', style: 'margin-top:4px' },
      'Tip: Redbubble has no Drafts — pick Only You (private) first if you want to inspect live mockups before publishing publicly.'));
    els.workView.appendChild(step1);

    // Step 2: Autofill or Copy Metadata
    const step2Status = h('div', { className: 'autofill-status', hidden: true });
    const step2 = h('section', { className: 'card' },
      h('h3', {}, h('span', { className: 'step-num' }, '2'), 'Title, tags & description'),
      h('div', { className: 'btn-row' },
        makeAutofillBtn(() => ({
          title: listing.title,
          tags,
          description: listing.description,
          translations: listing.translations || undefined,
          backgroundColor: '#000000',
          settings: {
            ...settings,
            media: (settings.media && settings.media.length) ? settings.media : uploadPrefs.media,
            collections: uploadPrefs.selectedCollections.length
              ? uploadPrefs.selectedCollections
              : (settings.collection ? [settings.collection] : []),
            syncCollections: true,
            defaultProduct: settings.defaultProduct || uploadPrefs.defaultProduct,
            visibility: settings.visibility || uploadPrefs.visibility,
            matureContent: settings.matureContent || uploadPrefs.matureContent,
            agreeRights: uploadPrefs.agreeRights,
          },
          imageFile: (uploadDisplayPath && loadedImageFiles.get(uploadDisplayPath)) || null,
        }), step2Status, (filled) => {
          if (filled.includes('PNG')) stateObj['upload-main'] = true;
          if (filled.includes('Title')) stateObj.title = true;
          if (filled.includes('Main tag')) stateObj['main-tag'] = true;
          if (filled.some((f) => f.startsWith('Tags'))) {
            stateObj['main-tag'] = true;
            stateObj['supporting-tags'] = true;
          }
          if (filled.includes('Description')) stateObj.description = true;
          if (filled.includes('Visibility')) stateObj['set-visibility'] = true;
          if (filled.includes('Mature content')) stateObj['set-matureContent'] = true;
          if (filled.some((f) => f.startsWith('Media'))) stateObj['set-media'] = true;
          saveState(stateKey, stateObj);
          step2.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
            const lbl = cb.closest('.field-label')?.textContent;
            if (lbl === 'Title' && stateObj.title) cb.checked = true;
            if (lbl === 'Main tag' && stateObj['main-tag']) cb.checked = true;
            if (lbl && lbl.startsWith('Supporting tags') && stateObj['supporting-tags']) cb.checked = true;
            if (lbl === 'Description' && stateObj.description) cb.checked = true;
          });
        })),
      step2Status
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
        const repPath = g.relativeImage || g.uploadImage || g.image;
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
  const btnSampleEmpty = document.getElementById('btn-sample-excel');
  const btnSampleFooter = document.getElementById('btn-sample-excel-footer');
  if (btnSampleEmpty) btnSampleEmpty.addEventListener('click', () => window.PodXlsxExport && window.PodXlsxExport.downloadSampleWorkbook());
  if (btnSampleFooter) btnSampleFooter.addEventListener('click', () => window.PodXlsxExport && window.PodXlsxExport.downloadSampleWorkbook());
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

  document.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const key = String(e.key || '').toLowerCase();
    if (key === 'a' && window._rbActiveAutofillBtn && !els.execDock.hidden) {
      e.preventDefault();
      window._rbActiveAutofillBtn.click();
    } else if (key === 'n' && window._rbActiveMarkBtn && !els.execDock.hidden) {
      e.preventDefault();
      window._rbActiveMarkBtn.click();
    }
  });

  if (els.platformSelect) {
    for (const [key, cfg] of Object.entries(POD_PLATFORMS)) {
      if (cfg.hidden) continue;
      els.platformSelect.appendChild(h('option', { value: key }, cfg.label));
    }
    if (!POD_PLATFORMS[uploadPrefs.platform] || POD_PLATFORMS[uploadPrefs.platform].hidden) {
      uploadPrefs.platform = 'redbubble';
    }
    els.platformSelect.value = uploadPrefs.platform;
    els.platformSelect.addEventListener('change', async () => {
      const prevPlat = getPlatform();
      const nextKey = els.platformSelect.value;
      uploadPrefs.platform = nextKey;
      const nextPlat = getPlatform();
      if (!uploadPrefs.templateUrl || uploadPrefs.templateUrl === prevPlat.uploadUrl || Object.values(POD_PLATFORMS).some((p) => p.uploadUrl === uploadPrefs.templateUrl)) {
        uploadPrefs.templateUrl = nextPlat.uploadUrl;
      }
      await saveState(PREFS_KEY, uploadPrefs);
      if (excelQueue) {
        await showWorkbook(excelQueue.rows, excelQueue.name, loadSeq, { hideUploaded: els.hideRecorded.checked });
      } else {
        updateQuotaBadge();
        renderSelected();
      }
    });
  }

  loadState(PREFS_KEY).then((savedPrefs) => {
    if (savedPrefs && typeof savedPrefs === 'object' && Object.keys(savedPrefs).length) {
      uploadPrefs = { ...uploadPrefs, ...savedPrefs };
      if (els.platformSelect && POD_PLATFORMS[uploadPrefs.platform] && !POD_PLATFORMS[uploadPrefs.platform].hidden) {
        els.platformSelect.value = uploadPrefs.platform;
      } else if (els.platformSelect) {
        uploadPrefs.platform = 'redbubble';
        els.platformSelect.value = 'redbubble';
      }
      if (activeId) renderSelected();
    }
  });

  loadState(EXCEL_QUEUE_KEY).then((saved) => {
    if (loadSeq === 0 && Array.isArray(saved.rows) && saved.rows.length) {
      showWorkbook(saved.rows, saved.name, loadSeq, saved);
    }
  });
})();
