(() => {
  'use strict';

  // Each filler function is passed directly to chrome.scripting.executeScript({ func }),
  // so every filler must be 100% self-contained (no outer closure references).

  async function fillRedbubble(data) {
    const fillerStartMs = Date.now();
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const isVisibleField = (el) => {
      if (!el || el.disabled || el.type === 'hidden') return false;
      const st = window.getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden';
    };
    const findByLabelText = (pattern, tagFilter = null) => {
      for (const lbl of document.querySelectorAll('label, [class*="label" i]')) {
        if (!pattern.test((lbl.textContent || '').trim())) continue;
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
          key: 'Enter', code: 'Enter', keyCode: 13, which: 13,
          charCode: evtName === 'keypress' ? 13 : 0,
          bubbles: true, cancelable: true, composed: true,
        }));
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
    const fillContentEditableAndEnter = async (el, text) => {
      if (!el || (!el.isContentEditable && el.getAttribute('contenteditable') !== 'true')) return;
      try { window.focus(); } catch (_) { /* ignore */ }
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      el.click();
      el.focus();
      const sel = window.getSelection();
      if (!sel) return;
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);
      let inserted = false;
      try { inserted = document.execCommand('insertText', false, text); } catch (_) { inserted = false; }
      if (!inserted) {
        el.textContent = text;
        el.dispatchEvent(new InputEvent('input', {
          bubbles: true, cancelable: true, inputType: 'insertText', data: text,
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
    const labelTextFor = (cb) => {
      if (cb.id) {
        const explicit = document.querySelector(`label[for="${CSS.escape(cb.id)}"]`);
        if (explicit) return explicit.textContent.trim();
      }
      const wrapped = cb.closest('label');
      if (wrapped) return wrapped.textContent.trim();
      return (cb.parentElement ? cb.parentElement.textContent : '').trim();
    };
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

    const filled = [];
    const missing = [];
    let attachedFileInput = null;
    let blueimpUploadActive = false;
    const safeStep = async (name, fn) => {
      try {
        await fn();
      } catch (_) {
        missing.push(`${name} (DOM changed)`);
      }
    };

    if (data.imageBase64 && data.imageName) {
      await safeStep('PNG', async () => {
        const isVisibleFile = (el) => {
          if (!el || el.disabled) return false;
          const st = window.getComputedStyle(el);
          return st.display !== 'none' && st.visibility !== 'hidden' && el.getClientRects().length > 0;
        };
        const fileCandidates = [
          document.querySelector('#select-image-base'),
          document.querySelector('#select-image-single'),
          ...document.querySelectorAll('input[type="file"].html5-upload-input'),
          ...document.querySelectorAll('input[type="file"]'),
        ].filter(Boolean);
        const fileInput = fileCandidates.find(isVisibleFile) || fileCandidates.find((el) => !el.disabled) || null;
        if (fileInput) {
          const bin = atob(data.imageBase64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const file = new File([bytes], data.imageName, { type: data.imageType || 'image/png' });
          const dt = new DataTransfer();
          dt.items.add(file);
          fileInput.files = dt.files;
          const jq = window.jQuery || window.$;
          attachedFileInput = fileInput;
          if (jq && (jq(fileInput).data('blueimp-fileupload') || jq(fileInput).data('fileupload'))) {
            blueimpUploadActive = true;
            jq(fileInput).one('fileuploadalways', () => {
              blueimpUploadActive = false;
            });
            jq(fileInput).fileupload('add', { files: [file] });
          } else {
            fileInput.dispatchEvent(new Event('change', { bubbles: true }));
          }
          filled.push('PNG');
        } else {
          missing.push('PNG input');
        }
      });
    }

    if (data.title) {
      await safeStep('Title', async () => {
        const el = findField(['#work_title_en', 'input[name="work[title_en]"]']) || findByLabelText(/\btitle\b/i);
        if (el) { setFieldValue(el, data.title); filled.push('Title'); }
        else missing.push('Title');
      });
    }

    const allTags = Array.isArray(data.tags) ? data.tags.map((t) => String(t || '').trim()).filter(Boolean) : [];
    if (allTags.length) {
      await safeStep('Tags', async () => {
        const mainTagEl = findField(['#main-tag-en', '[id^="main-tag-"][contenteditable="true"]']);
        const tagsEl = findField(['#supporting-tags-en', '[id^="supporting-tags-"][contenteditable="true"]', '#work_tag_field_en'], mainTagEl ? [mainTagEl] : []);
        if (mainTagEl) {
          await clearExistingTagPills(mainTagEl);
          await fillContentEditableAndEnter(mainTagEl, allTags[0]);
          filled.push('Main tag');
        }
        const supporting = mainTagEl ? allTags.slice(1) : allTags;
        if (tagsEl && supporting.length) {
          if (tagsEl.isContentEditable || tagsEl.getAttribute('contenteditable') === 'true') {
            await clearExistingTagPills(tagsEl);
            await fillContentEditableAndEnter(tagsEl, supporting.join(', '));
          } else {
            setFieldValue(tagsEl, supporting.join(', '));
          }
          filled.push(`Tags (${supporting.length})`);
        } else if (!mainTagEl && !tagsEl) {
          missing.push('Main tag / Tags');
        }
      });
    }

    if (data.description) {
      await safeStep('Description', async () => {
        const el = findField(['#work_description_en', 'textarea[name="work[description_en]"]']) || findByLabelText(/\bdescription\b/i);
        if (el) { setFieldValue(el, data.description); filled.push('Description'); }
        else missing.push('Description');
      });
    }

    // Optional localized Redbubble fields (de, fr, es only; artwork languages like zh stay in default fields)
    const REDBUBBLE_LOCALES = ['de', 'fr', 'es'];
    const localeList = [];
    if (Array.isArray(data.translations)) {
      for (const tr of data.translations) {
        const lang = String(tr?.language || '').trim().toLowerCase();
        if (REDBUBBLE_LOCALES.includes(lang)) localeList.push({ lang, ...tr });
      }
    } else if (data.translations && typeof data.translations === 'object') {
      for (const lang of REDBUBBLE_LOCALES) {
        if (data.translations[lang]) localeList.push({ lang, ...data.translations[lang] });
      }
    }
    if (localeList.length) {
      const filledLocales = [];
      try {
        for (const tr of localeList) {
          const { lang } = tr;
          const tabLabel = document.querySelector(`label[for="language-tab-${lang}"], [data-tab-locale="${lang}"]`);
          const tabRadio = document.querySelector(`#language-tab-${lang}`);
          if (!tabLabel && !tabRadio) continue;

          if (tabLabel) tabLabel.click();
          else if (tabRadio && !tabRadio.checked) tabRadio.click();
          await sleep(100);

          const translateToggle = document.querySelector(`#work_artist_translate_${lang}, input[data-translate-toggle="${lang}"]`);
          if (translateToggle && !translateToggle.checked) {
            const toggleLbl = document.querySelector(`label[for="work_artist_translate_${lang}"]`);
            if (toggleLbl) toggleLbl.click();
            else setCheckbox(translateToggle, true);
            await sleep(120);
          }

          let anyLocaleField = false;
          const titleEl = document.querySelector(`#work_title_${lang}, input[name="work[title_${lang}]"]`);
          if (tr.title && titleEl && !titleEl.disabled) {
            setFieldValue(titleEl, tr.title);
            anyLocaleField = true;
          }

          const trTags = Array.isArray(tr.tags)
            ? tr.tags.map((t) => String(t || '').trim()).filter(Boolean)
            : String(tr.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
          if (trTags.length) {
            const trMainTagEl = document.querySelector(`#main-tag-${lang}`);
            const trTagsEl = document.querySelector(`#supporting-tags-${lang}`);
            if (trMainTagEl && trMainTagEl.getAttribute('contenteditable') === 'true') {
              await clearExistingTagPills(trMainTagEl);
              await fillContentEditableAndEnter(trMainTagEl, trTags[0]);
              anyLocaleField = true;
            }
            const trSupporting = trMainTagEl ? trTags.slice(1) : trTags;
            if (trTagsEl && trSupporting.length && trTagsEl.getAttribute('contenteditable') === 'true') {
              await clearExistingTagPills(trTagsEl);
              await fillContentEditableAndEnter(trTagsEl, trSupporting.join(', '));
              anyLocaleField = true;
            }
          }

          const descEl = document.querySelector(`#work_description_${lang}, textarea[name="work[description_${lang}]"]`);
          if (tr.description && descEl && !descEl.disabled) {
            setFieldValue(descEl, tr.description);
            anyLocaleField = true;
          }
          if (anyLocaleField) filledLocales.push(lang.toUpperCase());
        }
        const enTab = document.querySelector('label[for="language-tab-en"], #language-tab-en');
        if (enTab) {
          enTab.click();
          await sleep(80);
        }
      } catch (_) {
        missing.push('Translations partial');
      }
      if (filledLocales.length) {
        filled.push(`Translations (${filledLocales.join(', ')})`);
      }
    }

    const bgColor = data.backgroundColor || '#000000';
    const globalColorInput = document.querySelector('input.background-color-global');
    const globalColorSetting = document.querySelector('.global-background-color-setting');
    const jqColor = window.jQuery || window.$;
    let colorFilled = false;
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
    if (colorFilled) filled.push(`Colour (${bgColor})`);

    if (data.settings) {
      const vis = String(data.settings.visibility || 'Anybody (public)').toLowerCase();
      const isPrivate = vis.includes('only you') || vis.includes('private');
      const visEl = document.querySelector(isPrivate
        ? '#work_hidden_true, input[name="work[hidden]"][value="true"]'
        : '#work_hidden_false, input[name="work[hidden]"][value="false"]');
      if (visEl) {
        if (!visEl.checked) visEl.click();
        filled.push(isPrivate ? 'Private' : 'Public');
      }

      const mature = String(data.settings.matureContent || 'No').toLowerCase();
      const isMature = mature === 'yes' || mature === 'true';
      const matEl = document.querySelector(isMature
        ? '#work_safe_for_work_false, input[name="work[safe_for_work]"][value="false"]'
        : '#work_safe_for_work_true, input[name="work[safe_for_work]"][value="true"]');
      if (matEl) {
        if (!matEl.checked) matEl.click();
        filled.push(`Mature: ${isMature ? 'Yes' : 'No'}`);
      }

      if (data.settings.defaultProduct) {
        const wantProd = String(data.settings.defaultProduct).trim().toLowerCase();
        const prodSel = document.querySelector('#work_default_product, select[name*="default_product" i]');
        if (prodSel) {
          const opt = [...prodSel.options].find((o) => {
            const txt = o.textContent.trim().toLowerCase();
            return txt === wantProd || txt.startsWith(wantProd) || (wantProd.includes('optimized') && txt.includes('optimized'));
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
        const allMediaNames = new Set(['photography', 'design & illustration', 'painting & mixed media', 'drawing', 'digital art']);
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
        : [];
      if (wantCollections.length || data.settings.syncCollections) {
        const wantSet = new Set(wantCollections);
        let colBoxes = [...document.querySelectorAll('input[type="checkbox"][name*="collection" i], input[type="checkbox"][id*="collection" i]')];
        if (!colBoxes.length) {
          const colContainer = [...document.querySelectorAll('section, div, fieldset')].find((el) => {
            const hd = el.querySelector('h1, h2, h3, h4, strong, label');
            return hd && /^\s*collections\s*$/i.test(hd.textContent || '');
          });
          if (colContainer) colBoxes = [...colContainer.querySelectorAll('input[type="checkbox"]')];
        }
        let colCount = 0;
        for (const cb of colBoxes) {
          const lblTxt = labelTextFor(cb).toLowerCase();
          if (!lblTxt) continue;
          const shouldCheck = wantSet.has(lblTxt);
          if (shouldCheck || data.settings.syncCollections) setCheckbox(cb, shouldCheck);
          if (shouldCheck && cb.checked) colCount += 1;
        }
        if (colCount) filled.push(`Collections (${colCount})`);
      }

      if (data.settings.agreeRights !== false) {
        const agreeCb = document.querySelector('input[type="checkbox"][id*="rights" i], input[type="checkbox"][name*="rights" i], input[type="checkbox"][id*="agreement" i]')
          || [...document.querySelectorAll('input[type="checkbox"]')].find((cb) => labelTextFor(cb).toLowerCase().includes('redbubble user agreement'));
        if (agreeCb) {
          setCheckbox(agreeCb, true);
          if (agreeCb.checked) filled.push('Agreement');
        }
      }
    }

    if (data.autoSave) {
      const findSaveBtn = () => {
        const direct = document.querySelector('#submit-work, input[type="submit"][value*="Save work" i]');
        if (direct && !direct.disabled) return direct;
        return [...document.querySelectorAll('button, input[type="submit"]')].find((b) => {
          if (b.disabled) return false;
          const txt = (b.value || b.textContent || '').trim().toLowerCase();
          return txt === 'save work' || txt === 'publish' || txt === 'save';
        }) || null;
      };
      const isBusyOrGenerating = () => {
        if (blueimpUploadActive) return true;
        const jq = window.jQuery || window.$;
        if (jq && attachedFileInput) {
          try {
            const activeCount = jq(attachedFileInput).fileupload('active');
            if (typeof activeCount === 'number' && activeCount > 0) return true;
          } catch (_) { /* ignore */ }
        }
        const uploadRoot = attachedFileInput?.closest('.single-upload, .image-box, .add-work-image, .upload-button-wrapper, form') || document;
        const busyEl = [...document.querySelectorAll(
          '.upload-progress, .js-upload-progress, [role="progressbar"], .uploading, [aria-busy="true"], .preview-loading, [class*="preview" i][class*="loading" i]'
        ), ...uploadRoot.querySelectorAll(
          '.progress, .progress-bar, [class*="progress" i], [class*="loading" i], [class*="spinner" i]'
        )].find((el) => {
          const st = window.getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          return st.display !== 'none' && st.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
        });
        if (busyEl) return true;
        const statusEls = document.querySelectorAll(
          '.upload-progress, .js-upload-status, .image-box, .add-work-image, .alert, .flash, [class*="upload-status" i]'
        );
        const txt = [...statusEls].map((el) => el.innerText || '').join(' ').toLowerCase();
        return /\b([1-9]?\d)%\b|uploading\s*\.\.\.|uploading\s+image|generating\s+preview|preview\s+(is\s+)?still\s+loading|processing\s+your\s+image/.test(txt);
      };
      const waitUntilUploadFinished = async (maxPolls = 240) => {
        let idleStreak = 0;
        for (let i = 0; i < maxPolls; i++) {
          await sleep(500);
          if (!isBusyOrGenerating() && findSaveBtn()) {
            idleStreak += 1;
            if (idleStreak >= 3) return true;
          } else {
            idleStreak = 0;
          }
        }
        return false;
      };
      const ready = await waitUntilUploadFinished(360);
      let saveBtn = ready ? findSaveBtn() : null;
      if (saveBtn) {
        const targetDelay = Number(data.autoSaveDelayMs) || 0;
        try { window.PodStudioBridge?.onUploadReady(targetDelay); } catch (_) { /* ignore */ }
        if (targetDelay > 0) await sleep(targetDelay);
        for (let attempt = 0; attempt < 4; attempt++) {
          const settled = await waitUntilUploadFinished(120);
          if (!settled) {
            missing.push('Image upload still in progress');
            break;
          }
          saveBtn = findSaveBtn() || saveBtn;
          if (!saveBtn) break;
          saveBtn.click();
          await sleep(6000);
          // If still on the same form (e.g., "preview still loading" error), wait and retry click
          if (!findSaveBtn()) break;
        }
        if (!missing.includes('Image upload still in progress')) {
          filled.push('Auto-saved');
        }
      } else {
        try { window.PodStudioBridge?.onUploadFailed('Image upload or preview timed out'); } catch (_) { /* ignore */ }
        missing.push('Save skipped: image upload or preview still in progress');
      }
    }

    return { ok: filled.length > 0, filled, missing };
  }

  async function fillTeePublic(data) {
    const fillerStartMs = Date.now();
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const isVisible = (el) => {
      if (!el || el.disabled || el.type === 'hidden') return false;
      const st = window.getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden';
    };
    const findField = (selectors, exclude = []) => {
      const list = [];
      for (const s of selectors) {
        for (const el of document.querySelectorAll(s)) {
          if (!exclude.includes(el) && !list.includes(el)) list.push(el);
        }
      }
      return list.find(isVisible) || list.find((el) => el && !el.disabled && el.type !== 'hidden') || null;
    };
    const setVal = (el, val) => {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      el.focus();
      if (setter) setter.call(el, val);
      else el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));
    };

    const filled = [];
    const missing = [];

    if (!data.skipImageUpload && data.imageBase64 && data.imageName) {
      const bulkEditorActive = !isVisible(document.querySelector('#bulk_uploader .jsBulkUploaderDropzone'))
        && isVisible(document.querySelector('#product-editor'))
        && !!document.querySelector('a[href*="change"], button, img');
      const fileInput = !bulkEditorActive ? findField([
        'input[type="file"].m-uploader__dropzone-input.jsUploaderFileInput',
        'input[type="file"].jsUploaderFileInput',
        '#design_file',
        'input[name="design[file]"]',
        'input[type="file"][accept*="image"]',
        'input[type="file"]',
      ]) : null;
      if (fileInput) {
        const bin = atob(data.imageBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], data.imageName, { type: data.imageType || 'image/png' });
        const dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        filled.push('PNG');
        // On /designs/*/edit or /new, #product-editor stays hidden until upload finishes.
        const editor = document.querySelector('#product-editor');
        if (editor) {
          for (let i = 0; i < 60; i++) {
            const st = window.getComputedStyle(editor);
            if (st.display !== 'none' && st.visibility !== 'hidden') break;
            await sleep(500);
          }
        }
      } else if (!bulkEditorActive) {
        missing.push('PNG input');
      }
    }

    if (data.title) {
      const el = findField([
        '#design_design_title',
        'input[name="design[design_title]"]',
        '#design_title',
        'input[name="design[title]"]',
        'input[name*="title" i]',
      ]);
      if (el) { setVal(el, data.title); filled.push('Title'); }
      else missing.push('Title');
    }

    const tags = Array.isArray(data.tags) ? data.tags.map((t) => String(t || '').trim()).filter(Boolean) : [];
    if (tags.length) {
      const mainEl = findField([
        '#design_primary_tag',
        'input[name="design[primary_tag]"]',
        '#design_main_tag',
        'input[name*="primary_tag" i]',
        'input[name*="main_tag" i]',
      ]);
      if (mainEl) { setVal(mainEl, tags[0]); filled.push('Main tag'); }

      const taggleInput = findField(['#secondary_tags input.taggle_input', 'input.taggle_input']);
      const supporting = mainEl ? tags.slice(1) : tags;
      if (taggleInput && supporting.length) {
        let safety = 30;
        while (safety-- > 0) {
          const closeBtn = document.querySelector('#secondary_tags ul.taggle_list li.taggle a.close, #secondary_tags ul.taggle_list li button');
          if (!closeBtn) break;
          closeBtn.click();
          await sleep(20);
        }
        const valSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        const setNoBlur = (el, v) => {
          el.focus();
          if (valSetter) valSetter.call(el, v);
          else el.value = v;
          el.dispatchEvent(new Event('input', { bubbles: true }));
        };
        const fireKey = (el, key, code, keyCode) => {
          for (const evtName of ['keydown', 'keypress', 'keyup']) {
            el.dispatchEvent(new KeyboardEvent(evtName, {
              key, code, keyCode, which: keyCode,
              charCode: evtName === 'keypress' ? keyCode : 0,
              bubbles: true, cancelable: true, composed: true,
            }));
          }
        };
        for (const tag of supporting) {
          setNoBlur(taggleInput, tag);
          await sleep(40);
          fireKey(taggleInput, 'Enter', 'Enter', 13);
          await sleep(40);
          if (taggleInput.value.trim()) {
            fireKey(taggleInput, ',', 'Comma', 188);
            await sleep(40);
          }
          if (taggleInput.value.trim()) {
            taggleInput.dispatchEvent(new Event('blur', { bubbles: true }));
            await sleep(30);
          }
        }
        filled.push(`Tags (${supporting.length})`);
      } else {
        const suppEl = findField([
          '#design_tag_list',
          'input[name="design[tag_list]"]',
          'textarea[name="design[tag_list]"]',
          'input[name*="tag_list" i]',
        ], mainEl ? [mainEl] : []);
        if (suppEl && supporting.length) {
          setVal(suppEl, supporting.join(', '));
          await sleep(60);
          suppEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
          filled.push(`Tags (${supporting.length})`);
        } else if (!mainEl && !taggleInput && !suppEl) {
          missing.push('Tags');
        }
      }
    }

    if (data.description) {
      const el = findField([
        '#design_design_description',
        'textarea[name="design[design_description]"]',
        '#design_description',
        'textarea[name="design[description]"]',
        'textarea[name*="description" i]',
      ]);
      if (el) { setVal(el, data.description); filled.push('Description'); }
      else missing.push('Description');
    }

    const bgColor = data.backgroundColor || '#000000';
    const bgInputs = [...document.querySelectorAll('div[class*="color-selector"] input[type="text"][name*="bg_color"], input[type="text"][name*="bg_color"]')];
    if (bgInputs.length) {
      for (const bi of bgInputs) setVal(bi, bgColor);
      filled.push(`BG Colour (${bgColor} ×${bgInputs.length})`);
    } else {
      const colorEl = findField(['input[type="color"]', 'input[name*="color" i]', 'input[id*="color" i]', 'input[placeholder*="#"]']);
      if (colorEl) { setVal(colorEl, bgColor); filled.push(`Colour (${bgColor})`); }
    }

    // 12 Apparel Default Colour ddSlick dropdowns (div.dd-container[id^="primary_color_"])
    const ddContainers = [...document.querySelectorAll('div.dd-container[id^="primary_color_"], div.dd-container')];
    if (ddContainers.length) {
      let ddChanged = 0;
      for (const dd of ddContainers) {
        const toggle = dd.querySelector('.dd-select, a.dd-selected');
        if (!toggle) continue;
        const options = [...dd.querySelectorAll('ul.dd-options a.dd-option')].filter((a) => !!a.querySelector('img.dd-option-image'));
        if (!options.length) continue;
        const pick = options.find((a) => {
          const txt = (a.querySelector('label.dd-option-text')?.textContent || a.textContent || '').trim().toLowerCase();
          const imgSrc = (a.querySelector('img.dd-option-image')?.getAttribute('src') || '').toLowerCase();
          return txt === 'black' || imgSrc.includes('black');
        }) || options.find((a) => {
          const txt = (a.querySelector('label.dd-option-text')?.textContent || a.textContent || '').trim().toLowerCase();
          return txt === 'navy' || txt.includes('navy');
        }) || options[0];
        if (pick) {
          toggle.click();
          await sleep(15);
          pick.click();
          ddChanged += 1;
        }
      }
      if (ddChanged) filled.push(`Apparel Defaults (${ddChanged})`);
    }

    if (data.settings) {
      const isMature = String(data.settings.matureContent || 'No').toLowerCase() === 'yes';
      const matRadio = document.querySelector(isMature
        ? '#design_content_flag_true, input[name="design[content_flag]"][value="true"], input[name="is_mature"][value="y"]'
        : '#design_content_flag_false, input[name="design[content_flag]"][value="false"], input[name="is_mature"][value="n"]');
      const matCb = document.querySelector('#design_adult_content, input[name="design[adult_content]"], input[type="checkbox"][id*="mature" i]');
      if (matRadio) {
        if (!matRadio.checked) matRadio.click();
        filled.push(`Mature: ${isMature ? 'Yes' : 'No'}`);
      } else if (matCb) {
        if (matCb.checked !== isMature) matCb.click();
        filled.push(`Mature: ${isMature ? 'Yes' : 'No'}`);
      }

      if (data.settings.agreeRights !== false) {
        const agreeCb = document.querySelector('#terms, input[name="terms"][type="checkbox"]')
          || [...document.querySelectorAll('input[type="checkbox"]')].find((cb) => {
            const t = (cb.closest('label')?.textContent || cb.parentElement?.textContent || '').toLowerCase();
            return t.includes('teepublic') || t.includes('terms') || t.includes('confirm');
          });
        if (agreeCb && !agreeCb.checked) { agreeCb.click(); filled.push('Terms'); }
      }
    }

    if (data.autoSave) {
      const findSaveBtn = () => {
        const isVis = (el) => {
          if (!el || el.disabled) return false;
          const st = window.getComputedStyle(el);
          return st.display !== 'none' && st.visibility !== 'hidden' && el.getClientRects().length > 0;
        };
        const candidates = [...document.querySelectorAll('button, input[type="submit"], input[type="button"], a.btn, a[role="button"]')]
          .filter((b) => {
            if (!isVis(b)) return false;
            const txt = (b.value || b.textContent || '').trim().toLowerCase();
            if (!txt || txt.includes('save for later') || txt.includes('previous')) return false;
            return /^(next design|publish all|publish|save work|save)\b/.test(txt);
          });
        const priority = [/^next design\b/, /^publish all\b/, /^publish\b/, /^save work\b/, /^save\b/];
        for (const rx of priority) {
          const match = candidates.find((b) => rx.test((b.value || b.textContent || '').trim().toLowerCase()));
          if (match) return match;
        }
        const pub = document.querySelector('button[name="commit"][value="publish"]');
        return (pub && isVis(pub)) ? pub : null;
      };
      let saveBtn = null;
      for (let i = 0; i < 60; i++) {
        await sleep(500);
        saveBtn = findSaveBtn();
        if (saveBtn) break;
      }
      if (saveBtn) {
        const targetDelay = Number(data.autoSaveDelayMs) || 0;
        try { window.PodStudioBridge?.onUploadReady(targetDelay); } catch (_) { /* ignore */ }
        if (targetDelay > 0) await sleep(targetDelay);
        saveBtn = findSaveBtn() || saveBtn;
        const label = (saveBtn.value || saveBtn.textContent || '').trim();
        saveBtn.click();
        filled.push(`Auto-clicked: ${label || 'Publish'}`);
      } else {
        missing.push('Next Design / Publish all button not ready');
      }
    }

    return { ok: filled.length > 0, filled, missing };
  }

  async function fillGenericPod(data) {
    const fillerStartMs = Date.now();
    const maxTags = Number(data.maxTags) > 0 ? Number(data.maxTags) : 15;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const isVisible = (el) => {
      if (!el || el.disabled || el.type === 'hidden') return false;
      const st = window.getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden';
    };
    const findByLabelText = (pattern, exclude = []) => {
      for (const lbl of document.querySelectorAll('label')) {
        if (!pattern.test((lbl.textContent || '').trim())) continue;
        let t = lbl.htmlFor ? document.getElementById(lbl.htmlFor) : null;
        if (!t) t = lbl.querySelector('input, textarea');
        if (!t && lbl.parentElement) t = lbl.parentElement.querySelector('input, textarea');
        if (t && !exclude.includes(t) && isVisible(t)) return t;
      }
      return null;
    };
    const findField = (selectors, exclude = []) => {
      const list = [];
      for (const s of selectors) {
        for (const el of document.querySelectorAll(s)) {
          if (!exclude.includes(el) && !list.includes(el)) list.push(el);
        }
      }
      return list.find(isVisible) || list.find((el) => el && !el.disabled && el.type !== 'hidden') || null;
    };
    const setVal = (el, val) => {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      el.focus();
      if (setter) setter.call(el, val);
      else el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));
    };

    const filled = [];
    const missing = [];

    if (data.imageBase64 && data.imageName) {
      const fileInput = findField(['input[type="file"][accept*="image"]', 'input[type="file"]']);
      if (fileInput) {
        const bin = atob(data.imageBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], data.imageName, { type: data.imageType || 'image/png' });
        const dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        filled.push('PNG');
      } else {
        missing.push('PNG input');
      }
    }

    if (data.title) {
      const el = findField(['input[name*="title" i]', 'input[id*="title" i]', 'input[placeholder*="title" i]', 'input[aria-label*="title" i]'])
        || findByLabelText(/\btitle\b/i);
      if (el) { setVal(el, data.title); filled.push('Title'); }
      else missing.push('Title');
    }

    const tags = Array.isArray(data.tags) ? data.tags.map((t) => String(t || '').trim()).filter(Boolean).slice(0, maxTags) : [];
    if (tags.length) {
      const el = findField(['textarea[name*="tag" i]', 'input[name*="tag" i]', 'input[id*="tag" i]', 'input[placeholder*="tag" i]', 'input[placeholder*="keyword" i]'])
        || findByLabelText(/\b(tags?|keywords?)\b/i);
      if (el) {
        setVal(el, tags[0]);
        await sleep(50);
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        await sleep(50);
        if (el.value === '' && tags.length > 1) {
          for (let i = 1; i < tags.length; i++) {
            setVal(el, tags[i]);
            await sleep(40);
            el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
            await sleep(40);
          }
        } else {
          setVal(el, tags.join(', '));
          await sleep(60);
          el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        }
        filled.push(`Tags (${tags.length})`);
      } else {
        missing.push('Tags');
      }
    }

    if (data.description) {
      const el = findField(['textarea[name*="description" i]', 'textarea[id*="description" i]', 'textarea[placeholder*="description" i]', 'textarea[placeholder*="describe" i]', 'textarea[aria-label*="description" i]'])
        || findByLabelText(/\bdescription\b/i);
      if (el) { setVal(el, data.description); filled.push('Description'); }
      else missing.push('Description');
    }

    const bgColor = data.backgroundColor || '#000000';
    const colorEl = findField(['input[type="color"]', 'input[name*="color" i]', 'input[id*="color" i]', 'input[placeholder*="#"]']);
    if (colorEl) { setVal(colorEl, bgColor); filled.push(`Colour (${bgColor})`); }

    if (data.settings) {
      const isMature = String(data.settings.matureContent || 'No').toLowerCase() === 'yes';
      const matEl = document.querySelector(`input[type="radio"][name*="mature" i][value="${isMature ? 'true' : 'false'}"]`)
        || document.querySelector('input[type="checkbox"][name*="mature" i], input[type="checkbox"][id*="mature" i]');
      if (matEl) {
        if (matEl.type === 'radio' && !matEl.checked) matEl.click();
        else if (matEl.type === 'checkbox' && matEl.checked !== isMature) matEl.click();
        filled.push(`Mature: ${isMature ? 'Yes' : 'No'}`);
      }
    }

    if (data.autoSave) {
      const findSaveBtn = () => [...document.querySelectorAll('button[type="submit"], input[type="submit"], button')].find((b) => {
        if (b.disabled) return false;
        const txt = (b.value || b.textContent || '').trim().toLowerCase();
        return /^(save|publish|submit|create)\b/.test(txt);
      }) || null;
      let saveBtn = null;
      for (let i = 0; i < 60; i++) {
        await sleep(500);
        saveBtn = findSaveBtn();
        if (saveBtn) break;
      }
      if (saveBtn) {
        const targetDelay = Number(data.autoSaveDelayMs) || 0;
        const remaining = targetDelay - (Date.now() - fillerStartMs);
        if (remaining > 0) await sleep(remaining);
        saveBtn = findSaveBtn() || saveBtn;
        saveBtn.click();
        filled.push('Auto-saved');
      } else {
        missing.push('Save button not ready');
      }
    }

    return { ok: filled.length > 0, filled, missing };
  }

  function attachTeePublicBulkFile(data) {
    const fileInput = document.querySelector('input[type="file"].jsBulkFileInput')
      || document.querySelector('#bulk_uploader input[type="file"]')
      || document.querySelector('input[type="file"][multiple]');
    if (!fileInput || fileInput.disabled) {
      return { ok: false, error: 'Bulk file input (.jsBulkFileInput) not found on this page.' };
    }
    const bin = atob(data.imageBase64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const file = new File([bytes], data.imageName, { type: data.imageType || 'image/png' });
    const dt = new DataTransfer();
    dt.items.add(file);
    fileInput.files = dt.files;
    const jq = window.jQuery || window.$;
    if (jq && (jq(fileInput).data('blueimp-fileupload') || jq(fileInput).data('fileupload'))) {
      jq(fileInput).fileupload('add', { files: [file] });
    } else {
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    }
    return { ok: true };
  }

  async function fillZazzle(data) {
    const fillerStartMs = Date.now();
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const isVisible = (el) => {
      if (!el || el.disabled || el.type === 'hidden') return false;
      const st = window.getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden';
    };
    const findByLabelText = (pattern, tag = 'input, textarea, select') => {
      for (const lbl of document.querySelectorAll('label')) {
        if (!pattern.test((lbl.textContent || '').trim())) continue;
        let t = lbl.htmlFor ? document.getElementById(lbl.htmlFor) : null;
        if (!t) t = lbl.querySelector(tag);
        if (!t && lbl.parentElement) t = lbl.parentElement.querySelector(tag);
        if (t && isVisible(t)) return t;
      }
      return null;
    };
    const findField = (selectors) => {
      const list = [];
      for (const s of selectors) {
        for (const el of document.querySelectorAll(s)) {
          if (!list.includes(el)) list.push(el);
        }
      }
      return list.find(isVisible) || list.find((el) => el && !el.disabled && el.type !== 'hidden') || null;
    };
    const setVal = (el, val) => {
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      el.focus();
      if (setter) setter.call(el, val);
      else el.value = val;
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      el.dispatchEvent(new Event('blur', { bubbles: true }));
    };
    const selectOption = (sel, wantText) => {
      if (!sel || sel.tagName !== 'SELECT' || !wantText) return false;
      const target = String(wantText).trim().toLowerCase();
      const leaf = target.split('>').pop().trim();
      const opt = [...sel.options].find((o) => o.textContent.trim().toLowerCase() === target)
        || [...sel.options].find((o) => o.textContent.trim().toLowerCase() === leaf)
        || [...sel.options].find((o) => o.textContent.trim().toLowerCase().includes(leaf));
      if (opt && sel.value !== opt.value) {
        sel.value = opt.value;
        sel.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }
      return !!opt;
    };

    const filled = [];
    const missing = [];
    const zCfg = data.zazzle || {};

    if (data.imageBase64 && data.imageName) {
      const fileInput = findField(['input[type="file"][accept*="image"]', 'input[type="file"]']);
      if (fileInput) {
        const bin = atob(data.imageBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const file = new File([bytes], data.imageName, { type: data.imageType || 'image/png' });
        const dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        filled.push('PNG');
      }
    }

    if (data.title) {
      let titleText = String(data.title).trim();
      if (zCfg.appendProductToTitle && zCfg.productType && zCfg.productType !== 'From Sheet') {
        const prodWord = zCfg.productType.split('/')[0].trim();
        if (prodWord && !titleText.toLowerCase().includes(prodWord.toLowerCase())) {
          titleText = `${titleText} ${prodWord}`.slice(0, 100);
        }
      }
      const el = findField(['#title', 'input[name="title"]', 'input[name*="title" i]', 'input[id*="title" i]', 'input[placeholder*="title" i]'])
        || findByLabelText(/\btitle\b/i, 'input');
      if (el) { setVal(el, titleText); filled.push('Title'); }
      else missing.push('Title');
    }

    const tags = Array.isArray(data.tags) ? data.tags.map((t) => String(t || '').trim()).filter(Boolean).slice(0, 10) : [];
    if (tags.length) {
      const el = findField(['#tags', 'textarea[name*="tag" i]', 'input[name*="tag" i]', 'input[id*="tag" i]', 'input[placeholder*="tag" i]'])
        || findByLabelText(/\b(tags?|keywords?)\b/i, 'input, textarea');
      if (el) {
        setVal(el, tags[0]);
        await sleep(50);
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        await sleep(50);
        if (el.value === '' && tags.length > 1) {
          for (let i = 1; i < tags.length; i++) {
            setVal(el, tags[i]);
            await sleep(40);
            el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
            await sleep(40);
          }
        } else {
          setVal(el, tags.join(', '));
          await sleep(60);
          el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        }
        filled.push(`Tags (${tags.length})`);
      } else {
        missing.push('Tags');
      }
    }

    if (data.description) {
      const el = findField(['#description', 'textarea[name="description"]', 'textarea[name*="description" i]', 'textarea[id*="description" i]', 'textarea[placeholder*="description" i]'])
        || findByLabelText(/\bdescription\b/i, 'textarea');
      if (el) { setVal(el, data.description); filled.push('Description'); }
      else missing.push('Description');
    }

    if (zCfg.department) {
      const deptEl = findField(['select[name*="department" i]', 'select[id*="department" i]', 'input[name*="department" i]'])
        || findByLabelText(/\bdepartment\b/i, 'select, input');
      if (deptEl) {
        if (deptEl.tagName === 'SELECT' && selectOption(deptEl, zCfg.department)) filled.push('Department');
        else if (deptEl.tagName === 'INPUT') { setVal(deptEl, zCfg.department); filled.push('Department'); }
      }
    }

    const recTarget = zCfg.recipient || 'Anyone';
    const recEl = findField(['select[name*="recipient" i]', 'select[id*="recipient" i]'])
      || findByLabelText(/\brecipient\b/i, 'select');
    if (recEl && selectOption(recEl, recTarget)) filled.push(`Recipient (${recTarget})`);

    if (zCfg.storeCategory) {
      const scEl = findField(['select[name*="store" i][name*="categor" i]', 'input[name*="store" i][name*="categor" i]'])
        || findByLabelText(/\bstore\s*categor/i, 'select, input');
      if (scEl) {
        if (scEl.tagName === 'SELECT' && selectOption(scEl, zCfg.storeCategory)) filled.push('Store Category');
        else if (scEl.tagName === 'INPUT') { setVal(scEl, zCfg.storeCategory); filled.push('Store Category'); }
      }
    }

    if (zCfg.royalty !== undefined && zCfg.royalty !== '') {
      const royEl = findField(['input[name*="royalty" i]', 'input[id*="royalty" i]'])
        || findByLabelText(/\broyalty\b/i, 'input');
      if (royEl) { setVal(royEl, String(zCfg.royalty)); filled.push(`Royalty (${zCfg.royalty}%)`); }
    }

    const gRadio = document.querySelector('input[type="radio"][name*="rat" i][value="G"], input[type="radio"][value="G"]');
    if (gRadio && !gRadio.checked) { gRadio.click(); filled.push('Rated G'); }

    if (data.settings && data.settings.agreeRights !== false) {
      const agreeCb = document.querySelector('input[type="checkbox"][name*="agree" i], input[type="checkbox"][id*="agree" i], input[type="checkbox"][name*="rights" i]')
        || [...document.querySelectorAll('input[type="checkbox"]')].find((cb) => {
          const t = (cb.closest('label')?.textContent || cb.parentElement?.textContent || '').toLowerCase();
          return t.includes('agree') || t.includes('right to sell') || t.includes('zazzle');
        });
      if (agreeCb && !agreeCb.checked) { agreeCb.click(); filled.push('Agreement'); }
    }

    if (data.autoSave) {
      const findSaveBtn = () => [...document.querySelectorAll('button[type="submit"], input[type="submit"], button')].find((b) => {
        if (b.disabled) return false;
        const txt = (b.value || b.textContent || '').trim().toLowerCase();
        return /^(post it|sell it|publish|save|done)\b/.test(txt);
      }) || null;
      let saveBtn = null;
      for (let i = 0; i < 60; i++) {
        await sleep(500);
        saveBtn = findSaveBtn();
        if (saveBtn) break;
      }
      if (saveBtn) {
        const remaining = (Number(data.autoSaveDelayMs) || 0) - (Date.now() - fillerStartMs);
        if (remaining > 0) await sleep(remaining);
        saveBtn = findSaveBtn() || saveBtn;
        saveBtn.click();
        filled.push('Auto-posted');
      } else {
        missing.push('Post button not ready');
      }
    }

    return { ok: filled.length > 0, filled, missing };
  }

  window.PodFillers = Object.freeze({
    redbubble: fillRedbubble,
    teepublic: fillTeePublic,
    teepublicBulkAttach: attachTeePublicBulkFile,
    zazzle: fillZazzle,
    society6: fillGenericPod,
    threadless: fillGenericPod,
  });
})();
