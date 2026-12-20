package com.sutharworks.podstudio

import android.annotation.SuppressLint
import android.content.Intent
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Base64
import android.view.View
import android.view.WindowManager
import android.webkit.*
import android.widget.AdapterView
import android.widget.ArrayAdapter
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.documentfile.provider.DocumentFile
import com.sutharworks.podstudio.databinding.ActivityMainBinding
import org.json.JSONArray
import org.json.JSONObject
import kotlin.random.Random

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var xlsxBridge: XlsxBridge
    private val mainHandler = Handler(Looper.getMainLooper())

    private var currentPlatform: PodPlatform = PodPlatform.REDBUBBLE
    private var items: List<ListingItem> = emptyList()
    private val uploadedIds = mutableSetOf<String>()
    private var currentIndex: Int = 0
    private val imageUris = mutableMapOf<String, Uri>()

    private var fileChooserCallback: ValueCallback<Array<Uri>>? = null
    private var pendingSampleBytes: ByteArray? = null

    // Sequential Assistive Queue state (mirrors sidepanel.js)
    private var queueActive = false
    private var queuePhase = "idle" // idle, waiting_save, cooldown_next, waiting_next_load
    private var errorRetries = 0
    private var bulkAttachRunId = 0
    private var countdownEndMs = 0L
    private var countdownLabel = ""
    private var pendingQueueRunnable: Runnable? = null
    private var saveWatchdogRunnable: Runnable? = null

    private val countdownRunnable = object : Runnable {
        override fun run() {
            updateTimerPill()
            if (queueActive && countdownEndMs > 0L) {
                mainHandler.postDelayed(this, 500)
            }
        }
    }

    private val pickFolderLauncher = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { treeUri ->
        if (treeUri != null) loadFolderUri(treeUri)
    }

    private val createSampleLauncher = registerForActivityResult(
        ActivityResultContracts.CreateDocument("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
    ) { uri ->
        val bytes = pendingSampleBytes ?: return@registerForActivityResult
        if (uri != null) {
            contentResolver.openOutputStream(uri)?.use { it.write(bytes) }
            showStatus("Saved sample Excel workbook.", isError = false)
        }
        pendingSampleBytes = null
    }

    private val webFileChooserLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { res ->
        val results = WebChromeClient.FileChooserParams.parseResult(res.resultCode, res.data)
        fileChooserCallback?.onReceiveValue(results)
        fileChooserCallback = null
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)
        xlsxBridge = XlsxBridge(this)

        setupWebView()
        setupControls()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (binding.webView.canGoBack()) {
                    binding.webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })
        binding.webView.loadUrl(currentPlatform.uploadUrl)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(true)
        cm.setAcceptThirdPartyCookies(binding.webView, true)

        binding.webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            useWideViewPort = true
            loadWithOverviewMode = true
            // Desktop/mobile Chrome UA without '; wv' so POD uploaders and human verification render cleanly
            userAgentString = "Mozilla/5.0 (Linux; Android ${Build.VERSION.RELEASE}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
        }

        binding.webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?
            ): Boolean {
                fileChooserCallback?.onReceiveValue(null)
                fileChooserCallback = filePathCallback
                val fallbackIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/*"
                }
                val intent = fileChooserParams?.createIntent() ?: fallbackIntent
                try {
                    webFileChooserLauncher.launch(intent)
                } catch (_: Exception) {
                    webFileChooserLauncher.launch(fallbackIntent)
                }
                return true
            }
        }

        binding.webView.addJavascriptInterface(object {
            @JavascriptInterface
            fun onUploadReady(delayMs: Long) {
                mainHandler.post {
                    if (!queueActive || !binding.chkAutoSave.isChecked) return@post
                    val label = if (currentPlatform == PodPlatform.TEEPUBLIC) "to publish" else "to save"
                    val effectiveDelay = if (delayMs > 0L) delayMs else 1000L
                    setCountdown(effectiveDelay, label)
                    scheduleSaveWatchdog(effectiveDelay + 25_000L)
                    showStatus("[${currentPlatform.label}] Image uploaded — saving in ${effectiveDelay / 1000}s…", isError = false)
                }
            }

            @JavascriptInterface
            fun onUploadFailed(reason: String) {
                mainHandler.post {
                    setCountdown(0, "")
                    showStatus("[${currentPlatform.label}] $reason", isError = true)
                }
            }
        }, "PodStudioBridge")

        binding.webView.webViewClient = object : WebViewClient() {
            override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
                super.doUpdateVisitedHistory(view, url, isReload)
                if (!url.isNullOrBlank()) {
                    handleWebViewNavigation(url)
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (!url.isNullOrBlank()) {
                    handleWebViewNavigation(url)
                }
            }
        }
    }

    private fun setupControls() {
        val platforms = PodPlatform.values()
        val adapter = ArrayAdapter(this, android.R.layout.simple_spinner_item, platforms.map { it.label })
        adapter.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item)
        binding.spinnerPlatform.adapter = adapter
        binding.spinnerPlatform.onItemSelectedListener = object : AdapterView.OnItemSelectedListener {
            override fun onItemSelected(parent: AdapterView<*>?, view: View?, pos: Int, id: Long) {
                val selected = platforms[pos]
                if (selected != currentPlatform) {
                    currentPlatform = selected
                    stopQueue("Switched to ${selected.label}.")
                    loadProgressForPlatform()
                    loadTemplateUrlForPlatform()
                    binding.btnBulk25.visibility = if (selected == PodPlatform.TEEPUBLIC) View.VISIBLE else View.GONE
                    binding.webView.loadUrl(effectiveUploadUrl(selected))
                    renderCurrentItem()
                }
            }

            override fun onNothingSelected(parent: AdapterView<*>?) {}
        }

        binding.btnLoadFolder.setOnClickListener { pickFolderLauncher.launch(null) }
        binding.btnSampleXlsx.setOnClickListener {
            xlsxBridge.buildSampleXlsx { bytes, err ->
                if (bytes != null) {
                    pendingSampleBytes = bytes
                    createSampleLauncher.launch("pod-studio-sample-listings.xlsx")
                } else {
                    showStatus(err ?: "Could not create sample Excel", isError = true)
                }
            }
        }
        binding.btnTogglePanel.setOnClickListener {
            binding.studioPanel.visibility =
                if (binding.studioPanel.visibility == View.VISIBLE) View.GONE else View.VISIBLE
        }
        binding.btnPrev.setOnClickListener { stepItem(-1) }
        binding.btnNext.setOnClickListener { stepItem(1) }
        binding.btnDoneNext.setOnClickListener { markCurrentUploadedAndAdvance() }
        binding.btnAutofill.setOnClickListener {
            val item = currentItem() ?: return@setOnClickListener
            runAutofill(item, forQueue = false) {}
        }
        binding.btnBulk25.setOnClickListener { attachTeePublicBulk25() }
        binding.btnQueueToggle.setOnClickListener {
            if (queueActive) stopQueue("Queue stopped.") else startQueue()
        }
        binding.btnUseCurrentUrl.setOnClickListener {
            val url = binding.webView.url?.trim().orEmpty()
            if (url.isNotBlank()) {
                binding.edtTemplateUrl.setText(url)
                saveTemplateUrlForPlatform(url)
                showStatus("Saved template URL for ${currentPlatform.label}.", isError = false)
            }
        }
        binding.btnOpenTemplateUrl.setOnClickListener {
            val url = binding.edtTemplateUrl.text?.toString()?.trim().orEmpty()
            saveTemplateUrlForPlatform(url)
            binding.webView.loadUrl(effectiveUploadUrl(currentPlatform))
        }
        loadTemplateUrlForPlatform()
    }

    private fun loadFolderUri(treeUri: Uri) {
        val root = DocumentFile.fromTreeUri(this, treeUri) ?: return
        val files = root.listFiles()
        val xlsx = files.firstOrNull { it.name?.endsWith(".xlsx", ignoreCase = true) == true && !(it.name ?: "").startsWith("~$") }
        if (xlsx == null) {
            showStatus("No .xlsx workbook found in selected folder.", isError = true)
            return
        }
        imageUris.clear()
        files.filter { val n = it.name?.lowercase() ?: ""; n.endsWith(".png") || n.endsWith(".jpg") || n.endsWith(".jpeg") }
            .forEach { f -> f.name?.let { imageUris[it.lowercase()] = f.uri } }

        val bytes = contentResolver.openInputStream(xlsx.uri)?.use { it.readBytes() }
        if (bytes == null) {
            showStatus("Could not read ${xlsx.name}", isError = true)
            return
        }
        showStatus("Parsing ${xlsx.name}…", isError = false)
        xlsxBridge.parseXlsx(bytes) { parsed, err ->
            if (parsed == null) {
                showStatus(err ?: "Workbook parse error", isError = true)
                return@parseXlsx
            }
            parsed.forEach { it.imageUri = imageUris[it.imageName.lowercase()] }
            items = parsed
            currentIndex = 0
            loadProgressForPlatform()
            jumpToFirstPending()
            renderCurrentItem()
            showStatus("Loaded ${items.size} listings (${imageUris.size} images).", isError = false)
        }
    }

    private fun templatePrefsKey(platform: PodPlatform = currentPlatform): String = "template_url_${platform.key}"

    private fun loadTemplateUrlForPlatform() {
        val saved = getSharedPreferences("pod_studio", MODE_PRIVATE)
            .getString(templatePrefsKey(), "") ?: ""
        binding.edtTemplateUrl.setText(saved)
    }

    private fun saveTemplateUrlForPlatform(url: String) {
        getSharedPreferences("pod_studio", MODE_PRIVATE)
            .edit()
            .putString(templatePrefsKey(), url.trim())
            .apply()
    }

    private fun effectiveUploadUrl(platform: PodPlatform): String {
        val saved = if (platform == currentPlatform) {
            binding.edtTemplateUrl.text?.toString()?.trim().orEmpty()
        } else {
            getSharedPreferences("pod_studio", MODE_PRIVATE)
                .getString(templatePrefsKey(platform), "")?.trim().orEmpty()
        }
        return saved.ifBlank { platform.bulkUrl ?: platform.uploadUrl }
    }

    private fun prefsKey(): String = "done_${currentPlatform.key}"
    private fun currentIdPrefsKey(): String = "current_id_${currentPlatform.key}"

    private fun loadProgressForPlatform() {
        val prefs = getSharedPreferences("pod_studio", MODE_PRIVATE)
        uploadedIds.clear()
        uploadedIds.addAll(prefs.getStringSet(prefsKey(), emptySet()) ?: emptySet())
    }

    private fun saveProgressForPlatform() {
        getSharedPreferences("pod_studio", MODE_PRIVATE)
            .edit()
            .putStringSet(prefsKey(), uploadedIds.toSet())
            .putString(currentIdPrefsKey(), currentItem()?.id ?: "")
            .apply()
    }

    private fun saveCurrentPosition() {
        getSharedPreferences("pod_studio", MODE_PRIVATE)
            .edit()
            .putString(currentIdPrefsKey(), currentItem()?.id ?: "")
            .apply()
    }

    private fun currentItem(): ListingItem? = items.getOrNull(currentIndex)

    private fun stepItem(delta: Int) {
        if (items.isEmpty()) return
        currentIndex = (currentIndex + delta).coerceIn(0, items.lastIndex)
        saveCurrentPosition()
        renderCurrentItem()
    }

    private fun jumpToFirstPending() {
        val savedId = getSharedPreferences("pod_studio", MODE_PRIVATE).getString(currentIdPrefsKey(), "")
        if (!savedId.isNullOrBlank()) {
            val savedIdx = items.indexOfFirst { it.id == savedId && !uploadedIds.contains(it.id) }
            if (savedIdx >= 0) {
                currentIndex = savedIdx
                return
            }
        }
        val idx = items.indexOfFirst { !uploadedIds.contains(it.id) }
        if (idx >= 0) currentIndex = idx
        saveCurrentPosition()
    }

    private fun findNextPendingIndex(startFrom: Int = currentIndex + 1): Int {
        if (items.isEmpty()) return -1
        for (i in startFrom until items.size) {
            if (!uploadedIds.contains(items[i].id)) return i
        }
        for (i in 0 until startFrom.coerceAtMost(items.size)) {
            if (!uploadedIds.contains(items[i].id)) return i
        }
        return -1
    }

    private fun markCurrentUploadedAndAdvance() {
        val cur = currentItem() ?: return
        uploadedIds.add(cur.id)
        val next = findNextPendingIndex(currentIndex + 1)
        if (next >= 0) currentIndex = next
        saveProgressForPlatform()
        renderCurrentItem()
    }

    private fun renderCurrentItem() {
        val cur = currentItem()
        if (cur == null) {
            binding.txtProgress.text = "Load a batch folder (.xlsx + PNGs)"
            binding.txtTitle.text = "No listing loaded"
            binding.txtTranslations.visibility = View.GONE
            binding.imgPreview.setImageDrawable(null)
            return
        }
        val doneCount = items.count { uploadedIds.contains(it.id) }
        val status = if (uploadedIds.contains(cur.id)) "Uploaded" else "Pending"
        binding.txtProgress.text = "${currentPlatform.label} · ${cur.number}/${items.size} ($doneCount done) · $status"
        binding.txtTitle.text = cur.title
        if (currentPlatform.supportsTranslations && cur.translations.isNotEmpty()) {
            val langs = cur.translations.joinToString(", ") { it.language.uppercase() }
            binding.txtTranslations.text = "Translations: $langs"
            binding.txtTranslations.visibility = View.VISIBLE
        } else {
            binding.txtTranslations.visibility = View.GONE
        }
        val uri = cur.imageUri
        if (uri != null) {
            try {
                contentResolver.openInputStream(uri)?.use { stream ->
                    val opts = BitmapFactory.Options().apply { inSampleSize = 8 }
                    binding.imgPreview.setImageBitmap(BitmapFactory.decodeStream(stream, null, opts))
                }
            } catch (_: Exception) {
                binding.imgPreview.setImageDrawable(null)
            }
        } else {
            binding.imgPreview.setImageDrawable(null)
        }
    }

    private fun buildPayloadJson(item: ListingItem, forQueue: Boolean): JSONObject {
        val isAutoSave = forQueue && binding.chkAutoSave.isChecked
        val isTpBulk = currentPlatform == PodPlatform.TEEPUBLIC &&
            (binding.webView.url?.contains("bulk_uploader", ignoreCase = true) == true)
        val autoSaveDelayMs = if (isAutoSave) {
            if (isTpBulk) Random.nextLong(8_000, 14_001) else Random.nextLong(55_000, 70_001)
        } else 0L

        val payload = JSONObject().apply {
            put("title", item.title)
            put("description", item.description)
            put("tags", JSONArray(item.tags))
            put("backgroundColor", "#000000")
            put("autoSave", isAutoSave)
            put("autoSaveDelayMs", autoSaveDelayMs)
            put("skipImageUpload", isTpBulk && forQueue)
            put("settings", JSONObject().apply {
                put("visibility", "Anybody (public)")
                put("matureContent", "No")
                put("agreeRights", true)
                put("media", JSONArray(listOf("Design & Illustration", "Digital Art")))
                put("defaultProduct", "Optimized (recommended)")
            })
        }

        if (!(isTpBulk && forQueue) && item.imageUri != null) {
            val bytes = contentResolver.openInputStream(item.imageUri!!)?.use { it.readBytes() }
            if (bytes != null) {
                payload.put("imageBase64", Base64.encodeToString(bytes, Base64.NO_WRAP))
                payload.put("imageName", item.imageName)
                payload.put("imageType", "image/png")
            }
        }
        return payload
    }

    private fun runAutofill(item: ListingItem, forQueue: Boolean, onDone: (Boolean) -> Unit) {
        val fillersJs = assets.open("extension/fillers.js").bufferedReader().use { it.readText() }
        val payload = buildPayloadJson(item, forQueue)
        val detected = PodPlatform.fromUrl(binding.webView.url) ?: currentPlatform
        if (detected == PodPlatform.ZAZZLE) payload.put("maxTags", 10)
        if (detected.supportsTranslations && item.translations.isNotEmpty()) {
            val trArr = JSONArray()
            for (tr in item.translations) {
                trArr.put(JSONObject().apply {
                    put("language", tr.language)
                    put("title", tr.title)
                    put("description", tr.description)
                    put("tags", JSONArray(tr.tags))
                })
            }
            payload.put("translations", trArr)
        }

        val script = """
            (async () => {
              try {
                if (!window.PodFillers) { $fillersJs }
                const fn = window.PodFillers['${detected.key}'] || window.PodFillers.redbubble;
                const res = await fn($payload);
                return JSON.stringify(res || { ok: false });
              } catch (e) {
                return JSON.stringify({ ok: false, error: e && e.message ? e.message : String(e) });
              }
            })();
        """.trimIndent()

        showStatus("[${detected.label}] Autofilling #${item.number}…", isError = false)
        binding.webView.evaluateJavascript(script) { raw ->
            // evaluateJavascript returns a JSON-encoded string or "null" for async promises;
            // keep UI responsive and trigger callback
            val ok = raw != "null"
            if (ok) {
                showStatus("[${detected.label}] Injected #${item.number}.", isError = false)
            }
            onDone(true)
        }
    }

    private fun attachTeePublicBulk25() {
        val pending = items.filter { !uploadedIds.contains(it.id) && it.imageUri != null }.take(25)
        if (pending.isEmpty()) {
            showStatus("No pending PNGs loaded. Select Folder first.", isError = true)
            return
        }
        val runId = ++bulkAttachRunId
        val fillersJs = assets.open("extension/fillers.js").bufferedReader().use { it.readText() }
        fun attachAt(idx: Int) {
            if (runId != bulkAttachRunId) return
            if (idx >= pending.size) {
                showStatus("Uploaded ${pending.size} PNGs! Tap Start Queue to autofill.", isError = false)
                return
            }
            val item = pending[idx]
            val bytes = contentResolver.openInputStream(item.imageUri!!)?.use { it.readBytes() }
            if (bytes == null) {
                attachAt(idx + 1)
                return
            }
            val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
            val arg = JSONObject().apply {
                put("imageBase64", b64)
                put("imageName", item.imageName)
                put("imageType", "image/png")
            }
            val js = """
                (() => {
                  if (!window.PodFillers) { $fillersJs }
                  const statusTxt = (document.querySelector('.jsBulkUploaderStatus')?.textContent || '').toLowerCase();
                  const bodyTxt = (document.querySelector('#bulk_uploader')?.innerText || '').slice(0, 1200).toLowerCase();
                  const limitReached = /limit|24\s*hour|daily\s*cap|too\s*many|maximum\s*reached/.test(statusTxt + ' ' + bodyTxt);
                  if (limitReached) {
                    const pubIds = (document.querySelector('#public_ids')?.value || '').split(',').map(s => s.trim()).filter(Boolean).length;
                    return JSON.stringify({ ok: false, limitReached: true, pubIds });
                  }
                  return JSON.stringify(window.PodFillers.teepublicBulkAttach($arg));
                })();
            """.trimIndent()
            showStatus("Uploading ${idx + 1}/${pending.size}: ${item.imageName}…", isError = false)
            binding.webView.evaluateJavascript(js) { raw ->
                if (runId != bulkAttachRunId) return@evaluateJavascript
                if (raw != null && raw.contains("limitReached")) {
                    showStatus("TeePublic limit reached — tap Start Queue to autofill uploaded designs.", isError = false)
                    return@evaluateJavascript
                }
                // Wait 2.5s + 1s settle per PNG on mobile WebView
                mainHandler.postDelayed({ attachAt(idx + 1) }, 3500)
            }
        }
        attachAt(0)
    }

    private fun startQueue() {
        val cur = currentItem()
        if (cur == null) {
            Toast.makeText(this, "Load a folder first", Toast.LENGTH_SHORT).show()
            return
        }
        // Stop any ongoing bulk attach loop so queue starts immediately on already-uploaded designs
        bulkAttachRunId += 1
        queueActive = true
        queuePhase = "waiting_save"
        errorRetries = 0
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        binding.btnQueueToggle.text = "Stop Queue"
        binding.btnQueueToggle.setIconResource(R.drawable.ic_stop)
        val isAutoSave = binding.chkAutoSave.isChecked

        val isTpBulk = currentPlatform == PodPlatform.TEEPUBLIC &&
            (binding.webView.url?.contains("/designs/bulk_uploader", ignoreCase = true) == true)
        if (isTpBulk) {
            val checkAndStartJs = """
                (() => {
                  const dz = document.querySelector('#bulk_uploader .jsBulkUploaderDropzone');
                  const ed = document.querySelector('#product-editor');
                  const dzVis = dz && window.getComputedStyle(dz).display !== 'none';
                  const edVis = ed && window.getComputedStyle(ed).display !== 'none';
                  const pubIds = (document.querySelector('#public_ids')?.value || '').split(',').map(s => s.trim()).filter(Boolean).length;
                  const tiles = document.querySelectorAll('.jsBulkUploaderImages > *').length;
                  const hasUploaded = pubIds > 0 || tiles > 0;
                  if (dzVis && !edVis && hasUploaded) {
                    const startBtn = document.querySelector('.jsBulkUploaderGetStarted, #bulk_uploader .jsGetStarted')
                      || [...document.querySelectorAll('#bulk_uploader button, #bulk_uploader a')].find(el => /get\s*started/i.test((el.textContent || '').trim()));
                    if (startBtn) { startBtn.click(); return 'clicked_start'; }
                  }
                  if (dzVis && !edVis && !hasUploaded) return 'no_uploads';
                  return 'ready';
                })();
            """.trimIndent()
            binding.webView.evaluateJavascript(checkAndStartJs) { raw ->
                if (!queueActive) return@evaluateJavascript
                if (raw?.contains("no_uploads") == true) {
                    stopQueue("Upload at least 1 PNG first, then tap Start Queue.", isError = true)
                    return@evaluateJavascript
                }
                val delayBeforeFill = if (raw?.contains("clicked_start") == true) 1500L else 0L
                if (isAutoSave) {
                    setCountdown((if (isTpBulk) 11_000L else 60_000L) + delayBeforeFill, "to publish")
                }
                mainHandler.postDelayed({
                    if (queueActive) runAutofill(cur, forQueue = true) {}
                }, delayBeforeFill)
            }
            return
        }

        if (isAutoSave) {
            binding.txtTimerPill.visibility = View.VISIBLE
            binding.txtTimerPill.text = "Uploading PNG…"
        }
        saveCurrentPosition()
        runAutofill(cur, forQueue = true) {}
    }

    private fun scheduleSaveWatchdog(delayMs: Long, attempt: Int = 1) {
        saveWatchdogRunnable?.let { mainHandler.removeCallbacks(it) }
        if (!queueActive || !binding.chkAutoSave.isChecked || attempt > 4) return
        val r = Runnable {
            if (!queueActive || queuePhase != "waiting_save") return@Runnable
            val currentUrl = binding.webView.url
            val matched = PodPlatform.fromUrl(currentUrl)
            if (matched != null && !currentUrl.isNullOrBlank() && !matched.uploaderRegex.containsMatchIn(currentUrl)) {
                handleWebViewNavigation(currentUrl)
                return@Runnable
            }
            val js = """
                (() => {
                  const busyEl = [...document.querySelectorAll(
                    '.upload-progress, .js-upload-progress, [role="progressbar"], .uploading, [aria-busy="true"], .preview-loading, [class*="preview" i][class*="loading" i]'
                  )].find((el) => {
                    const st = window.getComputedStyle(el);
                    const rect = el.getBoundingClientRect();
                    return st.display !== 'none' && st.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
                  });
                  if (busyEl) return 'busy';
                  const statusEls = document.querySelectorAll(
                    '.upload-progress, .js-upload-status, .image-box, .add-work-image, .alert, .flash, [class*="upload-status" i]'
                  );
                  const txt = [...statusEls].map((el) => el.innerText || '').join(' ').toLowerCase();
                  if (/\b([1-9]?\d)%\b|uploading\s*\.\.\.|uploading\s+image|generating\s+preview|preview\s+(is\s+)?still\s+loading|processing\s+your\s+image/.test(txt)) return 'busy';
                  const btn = document.querySelector('#submit-work, input[type="submit"][value*="Save work" i], button[name="commit"][value="publish"]');
                  if (btn && !btn.disabled) { btn.click(); return 'retried_click'; }
                  return 'no_btn';
                })();
            """.trimIndent()
            binding.webView.evaluateJavascript(js) { raw ->
                if (!queueActive || queuePhase != "waiting_save") return@evaluateJavascript
                if (raw?.contains("retried_click") == true) {
                    showStatus("Preview ready — retried Save click ($attempt/4)…", isError = false)
                }
                scheduleSaveWatchdog(12_000L, attempt + 1)
            }
        }
        saveWatchdogRunnable = r
        mainHandler.postDelayed(r, delayMs)
    }

    private fun stopQueue(msg: String, isError: Boolean = false) {
        queueActive = false
        queuePhase = "idle"
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        pendingQueueRunnable?.let { mainHandler.removeCallbacks(it) }
        pendingQueueRunnable = null
        saveWatchdogRunnable?.let { mainHandler.removeCallbacks(it) }
        saveWatchdogRunnable = null
        setCountdown(0, "")
        binding.btnQueueToggle.text = "Start Queue"
        binding.btnQueueToggle.setIconResource(R.drawable.ic_play_arrow)
        if (msg.isNotBlank()) showStatus(msg, isError)
    }

    private fun handleWebViewNavigation(url: String) {
        if (!queueActive) return
        val matched = PodPlatform.fromUrl(url) ?: return

        if (queuePhase == "waiting_save" || queuePhase == "filling_next") {
            val isTpBulkStage2Reload = matched == PodPlatform.TEEPUBLIC &&
                url.contains("/designs/bulk_uploader", ignoreCase = true)
            val isAuthOrChallenge = Regex("""(/login|/sign_in|/auth|/challenge)""", RegexOption.IGNORE_CASE).containsMatchIn(url)
            val isPostSave = !isAuthOrChallenge && !matched.uploaderRegex.containsMatchIn(url) &&
                (matched.postSaveRegex.containsMatchIn(url) || matched == PodPlatform.REDBUBBLE)
            if (!isPostSave && !isTpBulkStage2Reload) {
                checkServerError { errType ->
                    when (errType) {
                        "404" -> {
                            // Post-save redirect returned 404 (e.g. CDN propagation delay) after leaving uploader: treat as saved and advance
                            if (!matched.uploaderRegex.containsMatchIn(url)) {
                                advanceAfterSave(matched, "Saved (redirect 404 ignored) — ")
                            } else {
                                recoverFrom500(matched)
                            }
                        }
                        "500" -> recoverFrom500(matched)
                    }
                }
                return
            }
            advanceAfterSave(matched, "Saved! ")
        } else if (queuePhase == "waiting_next_load") {
            if (!matched.uploaderRegex.containsMatchIn(url)) {
                checkServerError { errType ->
                    when (errType) {
                        "404" -> {
                            // Template/duplicate URL 404'd — fall back to platform's default uploadUrl
                            saveTemplateUrlForPlatform("")
                            binding.edtTemplateUrl.setText("")
                            recoverFrom500(matched)
                        }
                        "500" -> recoverFrom500(matched)
                    }
                }
                return
            }
            val nextItem = currentItem() ?: return
            queuePhase = "filling_next"
            val r = Runnable {
                if (!queueActive) return@Runnable
                queuePhase = "waiting_save"
                if (binding.chkAutoSave.isChecked) {
                    binding.txtTimerPill.visibility = View.VISIBLE
                    binding.txtTimerPill.text = "Uploading PNG…"
                }
                runAutofill(nextItem, forQueue = true) {}
            }
            pendingQueueRunnable = r
            mainHandler.postDelayed(r, 1500)
        }
    }

    private fun advanceAfterSave(matched: PodPlatform, prefix: String) {
        errorRetries = 0
        saveWatchdogRunnable?.let { mainHandler.removeCallbacks(it) }
        saveWatchdogRunnable = null
        setCountdown(0, "")
        currentItem()?.let { uploadedIds.add(it.id) }
        val nextIdx = findNextPendingIndex(currentIndex + 1)
        if (nextIdx < 0) {
            saveProgressForPlatform()
            stopQueue("All ${items.size} listings uploaded!")
            return
        }
        currentIndex = nextIdx
        saveProgressForPlatform()
        renderCurrentItem()
        val isTpBulk = matched == PodPlatform.TEEPUBLIC &&
            (binding.webView.url?.contains("/designs/bulk_uploader", ignoreCase = true) == true)
        if (isTpBulk) {
            queuePhase = "filling_next"
            val r = Runnable {
                if (!queueActive) return@Runnable
                queuePhase = "waiting_save"
                if (binding.chkAutoSave.isChecked) {
                    setCountdown(11_000, "to publish")
                }
                runAutofill(items[nextIdx], forQueue = true) {}
            }
            pendingQueueRunnable = r
            mainHandler.postDelayed(r, 1500)
            return
        }
        val gapMs = Random.nextLong(30_000, 38_001)
        queuePhase = "cooldown_next"
        setCountdown(gapMs, "to load new art")
        showStatus("${prefix}Waiting ${gapMs / 1000}s before loading #${items[nextIdx].number}…", isError = false)
        val r = Runnable {
            if (!queueActive) return@Runnable
            queuePhase = "waiting_next_load"
            setCountdown(0, "")
            binding.webView.loadUrl(effectiveUploadUrl(matched))
        }
        pendingQueueRunnable = r
        mainHandler.postDelayed(r, gapMs)
    }

    private fun checkServerError(cb: (String) -> Unit) {
        val js = """
            (() => {
              const hasForm = !!document.querySelector('#product-editor, #add-new-work, #work_title_en, #design_design_title');
              if (hasForm) return 'false';
              const t = (document.title + ' ' + (document.body ? document.body.innerText.slice(0, 600) : '')).toLowerCase();
              if (/\b404\b|page not found|we couldn't find|not found/.test(t)) return '404';
              if (/\b(500|502|503|504)\b|something went wrong|internal server error|application error/.test(t)) return '500';
              return 'false';
            })();
        """.trimIndent()
        binding.webView.evaluateJavascript(js) { raw ->
            val v = when {
                raw?.contains("404") == true -> "404"
                raw?.contains("500") == true -> "500"
                else -> "false"
            }
            cb(v)
        }
    }

    private fun recoverFrom500(matched: PodPlatform) {
        if (!queueActive) return
        errorRetries += 1
        if (errorRetries > 3) {
            stopQueue("Stopped after 3 consecutive 500 errors.", isError = true)
            return
        }
        val waitMs = Random.nextLong(15_000, 25_001)
        queuePhase = "cooldown_next"
        setCountdown(waitMs, "to retry ($errorRetries/3)")
        showStatus("500 error — retrying in ${waitMs / 1000}s ($errorRetries/3)…", isError = true)
        val r = Runnable {
            if (!queueActive) return@Runnable
            queuePhase = "waiting_next_load"
            setCountdown(0, "")
            binding.webView.loadUrl(effectiveUploadUrl(matched))
        }
        pendingQueueRunnable = r
        mainHandler.postDelayed(r, waitMs)
    }

    private fun setCountdown(ms: Long, label: String) {
        mainHandler.removeCallbacks(countdownRunnable)
        if (ms > 0L) {
            countdownEndMs = System.currentTimeMillis() + ms
            countdownLabel = label
            mainHandler.post(countdownRunnable)
        } else {
            countdownEndMs = 0L
            countdownLabel = ""
            updateTimerPill()
        }
    }

    private fun updateTimerPill() {
        if (!queueActive || countdownEndMs <= 0L) {
            binding.txtTimerPill.visibility = View.GONE
            return
        }
        val sec = ((countdownEndMs - System.currentTimeMillis() + 999) / 1000).coerceAtLeast(0)
        binding.txtTimerPill.visibility = View.VISIBLE
        binding.txtTimerPill.text = if (sec > 0) "${sec}s $countdownLabel" else "Finishing…"
    }

    private fun showStatus(msg: String, isError: Boolean) {
        binding.txtStatus.visibility = View.VISIBLE
        binding.txtStatus.text = msg
        binding.txtStatus.setTextColor(if (isError) 0xFFB42318.toInt() else 0xFF1A7F37.toInt())
    }

    override fun onDestroy() {
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        super.onDestroy()
    }

    override fun onBackPressed() {
        if (binding.webView.canGoBack()) binding.webView.goBack() else super.onBackPressed()
    }
}
