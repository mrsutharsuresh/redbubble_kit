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

    if (data.imageBase64 && data.imageName) {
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
        if (jq && (jq(fileInput).data('blueimp-fileupload') || jq(fileInput).data('fileupload'))) {
          jq(fileInput).fileupload('add', { files: [file] });
        } else {
          fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        }
        filled.push('PNG');
      } else {
        missing.push('PNG input');
      }
    }

    if (data.title) {
      const el = findField(['#work_title_en', 'input[name="work[title_en]"]']) || findByLabelText(/\btitle\b/i);
      if (el) { setFieldValue(el, data.title); filled.push('Title'); }
      else missing.push('Title');
    }

    const allTags = Array.isArray(data.tags) ? data.tags.map((t) => String(t || '').trim()).filter(Boolean) : [];
    if (allTags.length) {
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
    }

    if (data.description) {
      const el = findField(['#work_description_en', 'textarea[name="work[description_en]"]']) || findByLabelText(/\bdescription\b/i);
      if (el) { setFieldValue(el, data.description); filled.push('Description'); }
      else missing.push('Description');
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
      const isUploading = () => !!document.querySelector('.upload-progress:not([style*="display: none"]), .uploading, [aria-busy="true"]');
      let saveBtn = null;
      for (let i = 0; i < 90; i++) {
        await sleep(500);
        if (!isUploading()) {
          saveBtn = findSaveBtn();
          if (saveBtn) break;
        }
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
    const labelTextFor = (cb) => {
      if (cb.id) {
        const l = document.querySelector(`label[for="${CSS.escape(cb.id)}"]`);
        if (l) return l.textContent.trim();
      }
      const w = cb.closest('label');
      return (w ? w.textContent : (cb.parentElement ? cb.parentElement.textContent : '')).trim();
    };

    const filled = [];
    const missing = [];

    if (data.imageBase64 && data.imageName) {
      const fileInput = findField(['#design_file', 'input[name="design[file]"]', 'input[type="file"][accept*="image"]', 'input[type="file"]']);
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
      const el = findField(['#design_title', 'input[name="design[title]"]', 'input[name*="title" i]', 'input[placeholder*="Title" i]']);
      if (el) { setVal(el, data.title); filled.push('Title'); }
      else missing.push('Title');
    }

    const tags = Array.isArray(data.tags) ? data.tags.map((t) => String(t || '').trim()).filter(Boolean) : [];
    if (tags.length) {
      const mainEl = findField(['#design_primary_tag', '#design_main_tag', 'input[name="design[primary_tag]"]', 'input[name*="main_tag" i]', 'input[name*="primary_tag" i]']);
      if (mainEl) { setVal(mainEl, tags[0]); filled.push('Main tag'); }
      const suppEl = findField(['#design_tag_list', 'input[name="design[tag_list]"]', 'textarea[name="design[tag_list]"]', 'input[name*="tag_list" i]', 'textarea[name*="tag" i]', 'input[name*="tag" i]'], mainEl ? [mainEl] : []);
      const supporting = mainEl ? tags.slice(1) : tags;
      if (suppEl && supporting.length) {
        setVal(suppEl, supporting.join(', '));
        await sleep(60);
        suppEl.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true }));
        filled.push(`Tags (${supporting.length})`);
      } else if (!mainEl && !suppEl) {
        missing.push('Tags');
      }
    }

    if (data.description) {
      const el = findField(['#design_description', 'textarea[name="design[description]"]', 'textarea[name*="description" i]', 'textarea[placeholder*="Description" i]']);
      if (el) { setVal(el, data.description); filled.push('Description'); }
      else missing.push('Description');
    }

    const bgColor = data.backgroundColor || '#000000';
    const colorEl = findField(['input[type="color"]', 'input[name*="color" i]', 'input[id*="color" i]', 'input[placeholder*="#"]']);
    if (colorEl) { setVal(colorEl, bgColor); filled.push(`Colour (${bgColor})`); }

    if (data.settings) {
      const isMature = String(data.settings.matureContent || 'No').toLowerCase() === 'yes';
      const matRadio = document.querySelector(`input[name="is_mature"][value="${isMature ? 'y' : 'n'}"]`)
        || document.querySelector(`input[name*="mature" i][type="radio"][value="${isMature ? 'true' : 'false'}"]`);
      const matCb = document.querySelector('#design_adult_content, input[name="design[adult_content]"], input[type="checkbox"][id*="mature" i], input[type="checkbox"][name*="mature" i]');
      if (matRadio) {
        if (!matRadio.checked) matRadio.click();
        filled.push(`Mature: ${isMature ? 'Yes' : 'No'}`);
      } else if (matCb) {
        if (matCb.checked !== isMature) matCb.click();
        filled.push(`Mature: ${isMature ? 'Yes' : 'No'}`);
      }
      const ddSelects = [...document.querySelectorAll('div.dd-select')];
      if (ddSelects.length) {
        let ddChanged = 0;
        for (const dd of ddSelects) {
          const wrap = dd.parentElement;
          const options = wrap ? [...wrap.querySelectorAll('ul.dd-options li a.dd-option')] : [];
          const blackOpt = options.find((a) => /\bblack\b/i.test(a.textContent || ''));
          if (blackOpt) {
            dd.click();
            blackOpt.click();
            ddChanged += 1;
          }
        }
        if (ddChanged) filled.push(`TeePublic Black (${ddChanged})`);
      }
      if (data.settings.agreeRights !== false) {
        const agreeCb = [...document.querySelectorAll('input[type="checkbox"]')].find((cb) => {
          const t = labelTextFor(cb).toLowerCase();
          return t.includes('teepublic') || t.includes('terms') || t.includes('confirm');
        });
        if (agreeCb && !agreeCb.checked) { agreeCb.click(); filled.push('Agreement'); }
      }
    }

    if (data.autoSave) {
      const findSaveBtn = () => [...document.querySelectorAll('button[type="submit"], input[type="submit"], button')].find((b) => {
        if (b.disabled) return false;
        const txt = (b.value || b.textContent || '').trim().toLowerCase();
        return txt === 'publish' || txt === 'save' || txt === 'save work' || txt === 'create';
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

  window.PodFillers = Object.freeze({
    redbubble: fillRedbubble,
    teepublic: fillTeePublic,
    zazzle: fillGenericPod,
    society6: fillGenericPod,
    threadless: fillGenericPod,
  });
})();
