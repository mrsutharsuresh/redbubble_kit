(() => {
  'use strict';

  const NEW_WORK_URL = 'https://www.redbubble.com/portfolio/images/new';
  const MANAGE_WORKS_URL = 'https://www.redbubble.com/portfolio/manage_works';
  const USPTO_URL = 'https://tmsearch.uspto.gov/';
  const LANG_NAMES = { de: 'Deutsch (DE)', fr: 'Français (FR)', es: 'Español (ES)' };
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
    availableCollections: [...DEFAULT_COLLECTIONS],
    selectedCollections: [],
    media: ['Design & Illustration', 'Digital Art'],
    defaultProduct: 'Optimized (recommended)',
    visibility: 'Anybody (public)',
    matureContent: 'No',
    agreeRights: true,
    templateUrl: NEW_WORK_URL,
  };
  let assistiveQueue = {
    active: false,
    tabId: null,
    phase: 'idle',
    statusText: '',
    isError: false,
  };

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

  // --- autofill helper (runs only when user clicks Autofill page) ---
  async function injectRedbubbleAutofill(data) {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const isVisibleField = (el) => {
      if (!el || el.disabled || el.type === 'hidden') return false;
      const style = window.getComputedStyle(el);
      return style.display !== 'none' && style.visibility !== 'hidden';
    };
    const findByLabelText = (pattern, tagFilter = null) => {
      const labels = [...document.querySelectorAll('label, [class*="label" i]')];
      for (const lbl of labels) {
        const txt = (lbl.textContent || '').trim();
        if (!pattern.test(txt)) continue;
        let target = lbl.htmlFor ? document.getElementById(lbl.htmlFor) : null;
        if (!target) target = lbl.querySelector('input, textarea');
        if (!target && lbl.parentElement) target = lbl.parentElement.querySelector('input, textarea');
        if (target && (!tagFilter || tagFilter(target)) && isVisibleField(target)) return target;
      }
      return null;
    };
    const findField = (selectors, exclude = []) => {
      const candidates = [];
      for (const sel of selectors) {
        for (const el of document.querySelectorAll(sel)) {
          if (!exclude.includes(el) && !candidates.includes(el)) candidates.push(el);
        }
      }
      return candidates.find(isVisibleField) || candidates.find((el) => el && !el.disabled && el.type !== 'hidden') || null;
    };
    const setFieldValue = (el, val) => {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      el.focus();
      if (setter) setter.call(el, val);
      else el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));
    };
    const dispatchEnter = (el) => {
      for (const evtName of ['keydown', 'keypress', 'keyup']) {
        el.dispatchEvent(new KeyboardEvent(evtName, {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          charCode: evtName === 'keypress' ? 13 : 0,
          bubbles: true,
          cancelable: true,
          composed: true,
        }));
      }
    };
    const fillContentEditableAndEnter = async (el, text) => {
      try { window.focus(); } catch (_) { /* ignore */ }
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      el.click();
      el.focus();
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
      let inserted = false;
      try {
        inserted = document.execCommand('insertText', false, text);
      } catch (_) {
        inserted = false;
      }
      if (!inserted) {
        el.textContent = text;
        el.dispatchEvent(new InputEvent('input', {
          bubbles: true,
          cancelable: true,
          inputType: 'insertText',
          data: text,
        }));
      }
      await sleep(100);
      el.focus();
      dispatchEnter(el);
      await sleep(100);
      if (el.textContent.trim()) {
        el.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
        el.dispatchEvent(new Event('blur', { bubbles: true }));
        await sleep(60);
      }
      if (el.textContent.trim()) {
        el.focus();
        try { document.execCommand('insertText', false, ','); } catch (_) { /* ignore */ }
        await sleep(60);
        dispatchEnter(el);
        await sleep(80);
      }
    };
    const clearExistingTagPills = async (el) => {
      const container = el.closest('[class*="TagEditor_pill-container"]') || el.parentElement;
      if (!container) return;
      let safety = 30;
      while (safety-- > 0) {
        const delBtn = container.querySelector('[class*="TagEditor_delete-button"]');
        if (!delBtn) break;
        delBtn.click();
        await sleep(25);
      }
    };
    const fillTagInput = async (el, tagsList) => {
      if (!tagsList.length) return false;
      const joined = tagsList.join(', ');
      if (el.isContentEditable || el.getAttribute('contenteditable') === 'true') {
        await clearExistingTagPills(el);
        await fillContentEditableAndEnter(el, joined);
        return true;
      }
      if (el.tagName === 'TEXTAREA') {
        setFieldValue(el, joined);
        return true;
      }
      setFieldValue(el, joined);
      await sleep(80);
      dispatchEnter(el);
      return true;
    };

    const filled = [];
    const missing = [];

    if (data.imageBase64 && data.imageName) {
      const isVisibleFileInput = (el) => {
        if (!el || el.disabled) return false;
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden') return false;
        return el.getClientRects().length > 0;
      };
      const fileCandidates = [
        document.querySelector('#select-image-base'),
        document.querySelector('#select-image-single'),
        ...document.querySelectorAll('input[type="file"].html5-upload-input'),
        ...document.querySelectorAll('input[type="file"]'),
      ].filter(Boolean);
      const fileInput = fileCandidates.find(isVisibleFileInput) || fileCandidates.find((el) => !el.disabled) || null;
      if (fileInput) {
        const bin = atob(data.imageBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], data.imageName, { type: data.imageType || 'image/png' });
        const dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        const jq = window.jQuery || window.$;
        if (jq) {
          const $fi = jq(fileInput);
          if ($fi.data('blueimp-fileupload') || $fi.data('fileupload')) {
            $fi.fileupload('add', { files: [file] });
          } else {
            fileInput.dispatchEvent(new Event('change', { bubbles: true }));
          }
        } else {
          fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
        filled.push('PNG');
      } else {
        missing.push('PNG input');
      }
    }

    if (data.title) {
      const el = findField([
        '#work_title_en',
        'input[name="work[title_en]"]',
        'input[name="title"]',
        'input[id*="title" i]',
        'input[placeholder*="Title" i]',
        'input[aria-label*="Title" i]',
      ]) || findByLabelText(/\btitle\b/i);
      if (el) { setFieldValue(el, data.title); filled.push('Title'); }
      else missing.push('Title');
    }

    const allTags = Array.isArray(data.tags) ? data.tags.map((t) => String(t || '').trim()).filter(Boolean) : [];
    if (allTags.length) {
      const mainTagEl = findField([
        '#main-tag-en',
        '[id^="main-tag-"][contenteditable="true"]',
        '#work_main_tag_en',
        '#work_main_tag',
        'input[name="work[main_tag_en]"]',
        'input[name="work[main_tag]"]',
        'input[name*="main_tag" i]',
        'input[name*="mainTag" i]',
        'input[id*="main_tag" i]',
        'input[id*="mainTag" i]',
        'input[id*="main-tag" i]',
        'input[placeholder*="main tag" i]',
        'input[aria-label*="main tag" i]',
      ]) || findByLabelText(/\bmain\s*tag\b/i);

      const tagsEl = findField([
        '#supporting-tags-en',
        '[id^="supporting-tags-"][contenteditable="true"]',
        '#work_tag_field_en',
        'textarea[name="work[tag_field_en]"]',
        'input[name="work[tag_field_en]"]',
        'textarea[name*="supporting_tag" i]',
        'input[name*="supporting_tag" i]',
        'textarea[name*="tag" i]',
        'input[name*="tag" i]',
        'textarea[id*="tag" i]',
        'input[id*="tag" i]',
        'textarea[placeholder*="tag" i]',
        'input[placeholder*="tag" i]',
        'textarea[aria-label*="tag" i]',
        'input[aria-label*="tag" i]',
      ], mainTagEl ? [mainTagEl] : []) || findByLabelText(/\b(supporting\s*tags?|tags?)\b/i, (el) => el !== mainTagEl);

      if (mainTagEl) {
        await fillTagInput(mainTagEl, [allTags[0]]);
        filled.push('Main tag');
      }
      const supporting = mainTagEl ? allTags.slice(1) : allTags;
      if (tagsEl && supporting.length) {
        if (await fillTagInput(tagsEl, supporting)) {
          filled.push(`Tags (${supporting.length})`);
        }
      } else if (!mainTagEl && !tagsEl) {
        missing.push('Main tag / Tags');
      } else if (mainTagEl && supporting.length && !tagsEl) {
        missing.push('Supporting tags');
      }
    }

    if (data.description) {
      const el = findField([
        '#work_description_en',
        'textarea[name="work[description_en]"]',
        'textarea[name="description"]',
        'textarea[id*="description" i]',
        'textarea[placeholder*="Description" i]',
        'textarea[aria-label*="Description" i]',
      ]) || findByLabelText(/\bdescription\b/i);
      if (el) { setFieldValue(el, data.description); filled.push('Description'); }
      else missing.push('Description');
    }

    const bgColor = data.backgroundColor || '#000000';
    let colorFilled = false;
    const globalColorSetting = document.querySelector('.global-background-color-setting');
    const globalColorInput = document.querySelector('input.background-color-global');
    const jqColor = window.jQuery || window.$;
    if (jqColor && globalColorInput && jqColor(globalColorInput).data('spectrum.id') !== undefined) {
      jqColor(globalColorInput).spectrum('set', bgColor);
      jqColor(globalColorInput).trigger('change');
      colorFilled = true;
    } else if (globalColorSetting) {
      const replacer = globalColorSetting.querySelector('.sp-replacer');
      if (replacer) {
        replacer.click();
        const visibleContainer = [...document.querySelectorAll('body > .sp-container')].find((c) => {
          const st = window.getComputedStyle(c);
          return st.display !== 'none' && st.visibility !== 'hidden' && !c.classList.contains('sp-hidden');
        });
        if (visibleContainer) {
          const spInput = visibleContainer.querySelector('input.sp-input');
          const spChoose = visibleContainer.querySelector('button.sp-choose');
          if (spInput) {
            setFieldValue(spInput, bgColor);
            if (spChoose) spChoose.click();
            colorFilled = true;
          }
        }
      }
    }
    if (globalColorInput) {
      setFieldValue(globalColorInput, bgColor);
      colorFilled = true;
    }
    if (!colorFilled) {
      const colorInputs = [
        ...document.querySelectorAll(
          'input[type="color"], input[name*="color" i], input[name*="colour" i], input[id*="color" i], input[id*="colour" i], input[aria-label*="color" i], input[aria-label*="colour" i], input[placeholder*="#"]'
        ),
      ].filter((el) => !el.disabled && el.type !== 'hidden');
      const lblColor = findByLabelText(/\b(background\s*colou?r|default\s*colou?r)\b/i);
      if (lblColor && !colorInputs.includes(lblColor)) colorInputs.push(lblColor);
      for (const cel of colorInputs) {
        if (cel.type === 'color' || cel.type === 'text' || cel.tagName === 'INPUT') {
          setFieldValue(cel, bgColor);
          colorFilled = true;
        }
      }
    }
    if (colorFilled) filled.push(`Colour (${bgColor})`);

    if (data.settings) {
      const setCheckbox = (cb, wantChecked) => {
        if (!cb || cb.disabled) return false;
        if (cb.checked !== wantChecked) {
          cb.click();
          if (cb.checked !== wantChecked) {
            cb.checked = wantChecked;
            cb.dispatchEvent(new Event('change', { bubbles: true }));
          }
          return true;
        }
        return false;
      };
      const labelTextFor = (cb) => {
        if (cb.id) {
          const explicit = document.querySelector(`label[for="${CSS.escape(cb.id)}"]`);
          if (explicit) return explicit.textContent.trim();
        }
        const wrapped = cb.closest('label');
        if (wrapped) return wrapped.textContent.trim();
        return (cb.parentElement ? cb.parentElement.textContent : '').trim();
      };

      const vis = String(data.settings.visibility || 'Anybody (public)').toLowerCase();
      if (vis) {
        const isPrivate = vis.includes('only you') || vis.includes('private');
        let visEl = document.querySelector(
          isPrivate
            ? '#work_hidden_true, input[name="work[hidden]"][value="true"]'
            : '#work_hidden_false, input[name="work[hidden]"][value="false"]'
        );
        if (!visEl) {
          const targetLbl = [...document.querySelectorAll('label')].find((l) =>
            l.textContent.trim().toLowerCase().includes(isPrivate ? 'only you' : 'anybody')
          );
          if (targetLbl) {
            visEl = (targetLbl.htmlFor && document.getElementById(targetLbl.htmlFor))
              || targetLbl.querySelector('input[type="radio"]');
          }
        }
        if (visEl) {
          if (!visEl.checked) visEl.click();
          filled.push(isPrivate ? 'Private' : 'Public');
        }
      }

      const mature = String(data.settings.matureContent || 'No').toLowerCase();
      if (mature) {
        const isMature = mature === 'yes' || mature === 'true';
        let matEl = document.querySelector(
          isMature
            ? '#work_safe_for_work_false, input[name="work[safe_for_work]"][value="false"]'
            : '#work_safe_for_work_true, input[name="work[safe_for_work]"][value="true"]'
        );
        if (!matEl) {
          const radios = [...document.querySelectorAll('input[type="radio"]')].filter((r) => {
            const containerTxt = (r.closest('section, div, fieldset')?.textContent || '').toLowerCase();
            return containerTxt.includes('mature content');
          });
          matEl = radios.find((r) => labelTextFor(r).toLowerCase() === (isMature ? 'yes' : 'no'));
        }
        if (matEl) {
          if (!matEl.checked) matEl.click();
          filled.push(`Mature: ${isMature ? 'Yes' : 'No'}`);
        }
      }

      if (data.settings.defaultProduct) {
        const wantProd = String(data.settings.defaultProduct).trim().toLowerCase();
        const prodSel = document.querySelector('#work_default_product, select[name*="default_product" i], select[id*="default_product" i]')
          || [...document.querySelectorAll('select')].find((s) =>
            (s.closest('div, section')?.textContent || '').toLowerCase().includes('default product')
          );
        if (prodSel) {
          const opt = [...prodSel.options].find((o) => {
            const txt = o.textContent.trim().toLowerCase();
            return txt === wantProd || txt.startsWith(wantProd) || (wantProd === 'optimized (recommended)' && txt.includes('optimized'));
          });
          if (opt && prodSel.value !== opt.value) {
            prodSel.value = opt.value;
            prodSel.dispatchEvent(new Event('change', { bubbles: true }));
            filled.push('Default product');
          }
        }
      }

      if (Array.isArray(data.settings.media) && data.settings.media.length) {
        const wantMedia = new Set(data.settings.media.map((m) => String(m || '').trim().toLowerCase()).filter(Boolean));
        const allMediaNames = new Set([
          'photography', 'design & illustration', 'painting & mixed media', 'drawing', 'digital art',
        ]);
        let mediaCount = 0;
        for (const cb of document.querySelectorAll('input[type="checkbox"]')) {
          const lblTxt = labelTextFor(cb).toLowerCase();
          if (!allMediaNames.has(lblTxt)) continue;
          const shouldCheck = wantMedia.has(lblTxt);
          setCheckbox(cb, shouldCheck);
          if (shouldCheck && cb.checked) mediaCount += 1;
        }
        if (mediaCount) filled.push(`Media (${mediaCount})`);
      }

      const wantCollections = Array.isArray(data.settings.collections)
        ? data.settings.collections.map((c) => String(c || '').trim().toLowerCase()).filter(Boolean)
        : (data.settings.collection ? [String(data.settings.collection).trim().toLowerCase()] : []);
      if (wantCollections.length || data.settings.syncCollections) {
        const wantSet = new Set(wantCollections);
        let colBoxes = [...document.querySelectorAll('input[type="checkbox"][name*="collection" i], input[type="checkbox"][id*="collection" i]')];
        if (!colBoxes.length) {
          const colContainer = [...document.querySelectorAll('section, div, fieldset')].find((el) => {
            const h = el.querySelector('h1, h2, h3, h4, strong, label');
            return h && /^\s*collections\s*$/i.test(h.textContent || '');
          });
          if (colContainer) colBoxes = [...colContainer.querySelectorAll('input[type="checkbox"]')];
        }
        let colCount = 0;
        for (const cb of colBoxes) {
          const lblTxt = labelTextFor(cb).toLowerCase();
          if (!lblTxt) continue;
          const shouldCheck = wantSet.has(lblTxt);
          if (shouldCheck || data.settings.syncCollections) {
            setCheckbox(cb, shouldCheck);
          }
          if (shouldCheck && cb.checked) colCount += 1;
        }
        if (colCount) filled.push(`Collections (${colCount})`);
      }

      if (data.settings.agreeRights !== false) {
        const agreeCb = document.querySelector('input[type="checkbox"][id*="rights" i], input[type="checkbox"][name*="rights" i], input[type="checkbox"][id*="agreement" i]')
          || [...document.querySelectorAll('input[type="checkbox"]')].find((cb) =>
            labelTextFor(cb).toLowerCase().includes('redbubble user agreement')
          );
        if (agreeCb) {
          setCheckbox(agreeCb, true);
          if (agreeCb.checked) filled.push('Agreement');
        }
      }
    }

    return { ok: filled.length > 0, filled, missing };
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

  async function autofillActiveTab(rawPayload) {
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.scripting) {
      return { ok: false, message: 'Autofill requires running inside the Chrome/Edge extension.' };
    }
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab || !tab.id) {
        return { ok: false, message: 'No active browser tab found.' };
      }
      if (!tab.url || !/^https:\/\/(www\.)?redbubble\.com\//i.test(tab.url)) {
        return { ok: false, message: 'Switch to a redbubble.com upload or edit tab first.' };
      }
      const payload = { ...rawPayload };
      const imageFile = payload.imageFile || null;
      delete payload.imageFile;
      if (imageFile) {
        payload.imageBase64 = await bufferToBase64(imageFile);
        payload.imageName = imageFile.name;
        payload.imageType = imageFile.type || 'image/png';
      }
      const results = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: injectRedbubbleAutofill,
        args: [payload],
      });
      const res = results && results[0] && results[0].result;
      if (!res || !res.ok) {
        return { ok: false, message: 'No Redbubble title/tags/description fields found on this page.' };
      }
      const missingNote = res.missing && res.missing.length ? ` (not found: ${res.missing.join(', ')})` : '';
      const folderHint = !imageFile ? ' · use Load Folder to auto-attach PNG' : '';
      return { ok: true, filled: res.filled, message: `Filled: ${res.filled.join(', ')}${missingNote}${folderHint}` };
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

    return h('section', { className: 'card' },
      h('div', { className: 'field-head' },
        h('strong', {}, 'Auto-click settings'),
        h('span', { className: 'muted' }, 'Applied on Autofill page')),
      h('div', { className: 'field' },
        h('div', { className: 'field-head' }, h('span', { className: 'muted' }, 'Media (up to 2)')),
        mediaChipsWrap),
      h('div', { className: 'field' },
        h('div', { className: 'field-head' },
          h('span', { className: 'muted' }, `Collections (${uploadPrefs.selectedCollections.length} selected)`),
          fetchBtn),
        fetchStatus,
        colChipsWrap),
      h('div', { className: 'field' },
        h('div', { className: 'btn-row' },
          makePrefToggle('Public (Anybody)', uploadPrefs.visibility === 'Anybody (public)', (on) => {
            uploadPrefs.visibility = on ? 'Anybody (public)' : 'Only You (private)';
          }),
          makePrefToggle('Mature: No', uploadPrefs.matureContent === 'No', (on) => {
            uploadPrefs.matureContent = on ? 'No' : 'Yes';
          }),
          makePrefToggle('Agree user agreement', uploadPrefs.agreeRights !== false, (on) => {
            uploadPrefs.agreeRights = on;
          })))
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

  function buildWorkbookPayload(work) {
    const row = work.row;
    const displayPath = row.relativePath || row.image;
    const matchedImageFile = loadedImageFiles.get(displayPath) || loadedImageFiles.get(row.image) || null;
    return {
      title: row.title,
      tags: row.tags,
      description: row.description,
      backgroundColor: '#000000',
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
    assistiveQueue = { active: false, tabId: null, phase: 'idle', statusText: msg, isError };
    if (excelQueue && activeId) renderSelected();
  }

  async function startAssistiveQueue() {
    if (!excelQueue || !activeId) return;
    if (typeof chrome === 'undefined' || !chrome.tabs || !chrome.scripting) {
      stopAssistiveQueue('Assistive queue requires running inside the Chrome/Edge extension.', true);
      return;
    }
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !tab.url || !/^https:\/\/(www\.)?redbubble\.com\//i.test(tab.url)) {
      stopAssistiveQueue('Switch to your Redbubble upload or /duplicate tab first.', true);
      return;
    }
    if (/(\/portfolio\/images\/new\b|\/duplicate\b)/i.test(tab.url)) {
      uploadPrefs.templateUrl = tab.url;
      saveState(PREFS_KEY, uploadPrefs);
    }
    const current = works.find((w) => w.id === activeId);
    if (!current) return;
    assistiveQueue = {
      active: true,
      tabId: tab.id,
      phase: 'waiting_save',
      statusText: `Autofilling #${current.number}…`,
      isError: false,
    };
    renderSelected();
    const res = await autofillActiveTab(buildWorkbookPayload(current));
    if (!assistiveQueue.active) return;
    assistiveQueue.statusText = res.ok
      ? `Autofilled #${current.number} (${res.filled.join(', ')}). Review & click Save work.`
      : res.message;
    assistiveQueue.isError = !res.ok;
    renderSelected();
  }

  if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.onUpdated) {
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      if (!assistiveQueue.active || tabId !== assistiveQueue.tabId || !excelQueue) return;
      const url = changeInfo.url || tab?.url || '';
      if (assistiveQueue.phase === 'waiting_save') {
        const isPostSave = /^https:\/\/(www\.)?redbubble\.com\//i.test(url)
          && !/\/portfolio\/images\/new\b/i.test(url)
          && !/\/duplicate\b/i.test(url)
          && /(\/shop\/ap\/\d+|\/portfolio\/images\/\d+\/edit|\/portfolio\/manage_works|\/studio\/)/i.test(url);
        if (!isPostSave) return;
        const justSavedId = activeId;
        if (justSavedId && !excelQueue.uploaded.has(justSavedId)) {
          markWorkbookWork(justSavedId);
        }
        const nextWork = works.find((w) => w.id === activeId && !excelQueue.uploaded.has(w.id));
        if (!nextWork) {
          stopAssistiveQueue('All listings in this queue are marked uploaded!');
          return;
        }
        assistiveQueue.phase = 'waiting_next_load';
        assistiveQueue.statusText = `Saved! Opening template for #${nextWork.number}…`;
        assistiveQueue.isError = false;
        renderSelected();
        const targetUrl = uploadPrefs.templateUrl || NEW_WORK_URL;
        chrome.tabs.update(tabId, { url: targetUrl });
      } else if (assistiveQueue.phase === 'waiting_next_load') {
        const onUploader = /^https:\/\/(www\.)?redbubble\.com\/.*(\/portfolio\/images\/new\b|\/duplicate\b)/i.test(url);
        if (!onUploader || changeInfo.status !== 'complete') return;
        assistiveQueue.phase = 'filling_next';
        const nextWork = works.find((w) => w.id === activeId);
        if (!nextWork) {
          stopAssistiveQueue('Queue finished.');
          return;
        }
        assistiveQueue.statusText = `Page loaded — autofilling #${nextWork.number}…`;
        renderSelected();
        setTimeout(async () => {
          if (!assistiveQueue.active) return;
          const res = await autofillActiveTab(buildWorkbookPayload(nextWork));
          if (!assistiveQueue.active) return;
          assistiveQueue.phase = 'waiting_save';
          assistiveQueue.statusText = res.ok
            ? `Autofilled #${nextWork.number} (${res.filled.join(', ')}). Review & click Save work.`
            : res.message;
          assistiveQueue.isError = !res.ok;
          renderSelected();
        }, 900);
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
    els.workView.replaceChildren(
      h('section', { className: 'card' },
        h('div', { className: 'muted' }, `${row.date} · ${row.topic}`),
        h('h2', { className: 'work-title' }, row.title),
        h('div', { className: 'btn-row' },
          h('span', { className: `pill${uploaded ? ' on' : ''}` }, uploaded ? 'Marked uploaded' : 'Pending'),
          h('span', { className: `pill ${matchedImageFile ? 'on' : 'warn'}` },
            matchedImageFile ? 'PNG ready for auto-attach' : 'Load Folder to preview & auto-attach PNG')),
        h('div', { className: 'btn-row' },
          step('Previous', list[index - 1]),
          step('Next', list[index + 1]),
          h('button', {
            type: 'button', className: uploaded ? 'btn' : 'btn primary',
            onclick: () => markWorkbookWork(work.id),
          }, uploaded ? 'Mark pending' : 'Mark uploaded & next')),
        previewWrap),
      h('section', { className: 'card' },
        h('div', { className: 'btn-row' },
          makeAutofillBtn(() => buildWorkbookPayload(work), autofillStatus),
          h('a', { className: 'btn', href: NEW_WORK_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Open Add New Work'),
          makeCopyBtn(clipboard, 'Copy all details')),
        autofillStatus,
        h('div', { className: 'subcard' },
          h('div', { className: 'subcard-head' },
            h('span', {}, 'Sequential assistive queue'),
            h('span', { className: `pill${assistiveQueue.active ? ' on' : ''}` },
              assistiveQueue.active ? 'Armed' : 'Off')),
          h('div', { className: 'muted', style: 'margin-bottom:6px' },
            'Autofills current item, watches for Save work redirect, marks uploaded, opens next template, and autofills it.'),
          h('div', { className: 'field' },
            h('div', { className: 'field-head' },
              h('span', { className: 'muted' }, 'Next-item template URL (/duplicate or /new)'),
              h('button', {
                type: 'button', className: 'btn small',
                onclick: async () => {
                  if (typeof chrome !== 'undefined' && chrome.tabs) {
                    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
                    if (tab && tab.url && /^https:\/\/(www\.)?redbubble\.com\//i.test(tab.url)) {
                      uploadPrefs.templateUrl = tab.url;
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
                value: uploadPrefs.templateUrl || NEW_WORK_URL,
                placeholder: NEW_WORK_URL,
                'aria-label': 'Next item template URL',
              });
              inp.addEventListener('change', () => {
                uploadPrefs.templateUrl = inp.value.trim() || NEW_WORK_URL;
                saveState(PREFS_KEY, uploadPrefs);
              });
              return inp;
            })()),
          h('div', { className: 'btn-row' },
            assistiveQueue.active
              ? h('button', { type: 'button', className: 'btn', onclick: () => stopAssistiveQueue('Assistive queue stopped.') }, 'Stop queue')
              : h('button', { type: 'button', className: 'btn primary', onclick: () => startAssistiveQueue() }, 'Start assistive queue')),
          assistiveQueue.statusText
            ? h('div', { className: `autofill-status ${assistiveQueue.isError ? 'err' : 'ok'}` }, assistiveQueue.statusText)
            : null),
        showField('PNG path (relative)', displayPath, 'Copy path', 'path'),
        showField('Title', row.title, 'Copy title'),
        showField('Main tag', mainTag, 'Copy main tag'),
        supportingTags ? showField('Supporting tags', supportingTags, 'Copy supporting tags') : null,
        showField('Description', row.description, 'Copy description')),
      buildUploadOptionsCard(autofillStatus),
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

  loadState(PREFS_KEY).then((savedPrefs) => {
    if (savedPrefs && typeof savedPrefs === 'object' && Object.keys(savedPrefs).length) {
      uploadPrefs = { ...uploadPrefs, ...savedPrefs };
      if (activeId) renderSelected();
    }
  });

  loadState(EXCEL_QUEUE_KEY).then((saved) => {
    if (loadSeq === 0 && Array.isArray(saved.rows) && saved.rows.length) {
      showWorkbook(saved.rows, saved.name, loadSeq, saved);
    }
  });
})();
