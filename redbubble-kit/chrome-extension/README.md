# Redbubble Studio Companion — Chrome / Edge Side Panel Extension

A Manifest V3 side panel for daily Excel listing queues and individual artwork prepared by `redbubble-kit`. The Excel view opens each listing with its copy controls and tracks progress locally.

## Why It's Safe for Your Redbubble Account
- **Zero `redbubble.com` permissions:** `manifest.json` requests only `["sidePanel", "storage"]`.
- **No content scripts, no DOM injection, no scraping, no autofill, no automated clicking.**
- You stay 100% in control inside Redbubble's own uploader, honoring Redbubble's [Community and Content Guidelines](https://help.redbubble.com/hc/en-us/articles/202270929-Community-and-Content-Guidelines).

## Install or reload in Chrome or Edge

1. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
2. If the companion is installed, click **Reload** on its card. For a first install, enable **Developer mode**, click **Load unpacked**, and select this folder.
   ```text
   C:\Suresh\Software\Labs_Apks\Redbubble\redbubble-kit\chrome-extension
   ```
3. Click the **Redbubble Studio Companion** toolbar icon to open the side panel.

## Daily Excel queue

1. Click **Load Excel** and select `DailyBatches/YYYY-MM-DD/redbubble-listings-YYYY-MM-DD.xlsx`. You can also choose a dated batch folder with **Load Folder**.
2. Select a listing in the dropdown, or use **Previous** and **Next**. The panel shows the date, topic, PNG path, and copy controls for the title and description. The first tag in the workbook's **Tags** cell becomes the **Main tag**. The remaining tags appear under **Supporting tags** with their own copy button.
3. Click **Open Add New Work**, choose **Upload new work** on Redbubble, then use **Copy path** and paste the path into your file picker. Copy each listing field and paste it into the corresponding Redbubble field. **Copy all details** copies one labeled block for your notes.
4. After Redbubble confirms publication, click **Mark uploaded & next**. The panel advances to the next pending row. To undo, turn off **Hide uploaded**, select that row, and click **Mark pending**.

The workbook is read locally. The current queue, selected row, and upload marks are retained in the browser. Upload marks are based on your confirmation and are separate from the published-work ledger.

## Prepared individual artwork

1. Run `python redbubble-kit\redbubble_kit.py prepare --all` in the Redbubble workspace. Then click **Load Folder** and choose the workspace, `ArtWorks\`, or a single prepared artwork folder.
   - Loading the workspace root automatically loads `redbubble-uploads.json` plus every prepared `ArtWorks\<slug>\upload-kit\listing.resolved.json`, `qa-report.json`, and preview image (showing today's count out of 30 and hiding already-recorded works by default).
2. Pick a ready design from the dropdown.
3. Click **Copy template** (fast path) or **Open Add New Work**, then use the 1-click **Copy** buttons and clickable tag chips while uploading by hand in the main tab.
   - Clicked tag chips stay highlighted in green so you never paste a tag twice.
   - All checkboxes persist per artwork in `chrome.storage.local`.
4. After **Design published**, paste the work URL into Step 6, click **Copy record command**, and run it in your terminal.
