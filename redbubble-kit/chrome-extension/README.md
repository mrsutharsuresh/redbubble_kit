# Redbubble Studio Companion — Chrome / Edge Side Panel Extension

A Manifest V3 side panel for daily Excel listing queues and individual artwork prepared by `redbubble-kit`. Supports one-click **Autofill page** on an open Redbubble upload/edit tab as well as manual copy controls, while leaving file selection and final publishing to you.

## Permissions
- `manifest.json` requests `["sidePanel", "storage", "tabs", "scripting"]` and `host_permissions` for `https://www.redbubble.com/*` so **Autofill page** can populate form fields on your active Redbubble tab when clicked.
- Autofill never clicks **Save work** or submits the form automatically; you review mockups and publish yourself.

## Install or reload in Chrome or Edge

1. Open `chrome://extensions` in Chrome or `edge://extensions` in Edge.
2. If the companion is installed, click **Reload** on its card. For a first install, enable **Developer mode**, click **Load unpacked**, and select this folder.
   ```text
   d:\Code\Redbubble\redbubble-kit\chrome-extension
   ```
3. Click the **Redbubble Studio Companion** toolbar icon to open the side panel.

## Daily Excel queue

1. Click **Load Excel** and select `DailyBatches/YYYY-MM-DD/redbubble-listings-YYYY-MM-DD.xlsx`. You can also choose a dated batch folder with **Load Folder**.
2. Select a listing in the dropdown, or use **Previous** and **Next**. The panel shows the date, topic, PNG path, and copy controls for the title and description. The first tag in the workbook's **Tags** cell becomes the **Main tag**. The remaining tags appear under **Supporting tags** with their own copy button.
3. Click **Open Add New Work**, choose **Upload new work** on Redbubble, and click **Autofill page** — when you loaded the batch via **Load Folder**, **Autofill page** automatically attaches the PNG into `#select-image-single` and fills Title, Main tag, Supporting tags, Description, and default colour `#000000` (if you used **Load Excel** alone, use **Copy path** to select the PNG in the file picker). All manual **Copy** buttons remain available as fallback.
4. After Redbubble confirms publication, click **Mark uploaded & next**. The panel advances to the next pending row. To undo, turn off **Hide uploaded**, select that row, and click **Mark pending**.

The workbook is read locally. The current queue, selected row, and upload marks are retained in the browser. Upload marks are based on your confirmation and are separate from the published-work ledger.

## Prepared individual artwork

1. Run `python redbubble-kit\redbubble_kit.py prepare --all` in the Redbubble workspace. Then click **Load Folder** and choose the workspace, `ArtWorks\`, or a single prepared artwork folder.
   - Loading the workspace root automatically loads `redbubble-uploads.json` plus every prepared `ArtWorks\<slug>\upload-kit\listing.resolved.json`, `qa-report.json`, and preview image (showing today's count out of 30 and hiding already-recorded works by default).
2. Pick a ready design from the dropdown.
3. Click **Copy template** (fast path) or **Open Add New Work**, upload your PNG, then click **Autofill page** in Step 2 (or use the 1-click **Copy** buttons and clickable tag chips) while reviewing in the main tab.
   - Clicked tag chips stay highlighted in green so you never paste a tag twice.
   - All checkboxes persist per artwork in `chrome.storage.local`.
4. After **Design published**, paste the work URL into Step 6, click **Copy record command**, and run it in your terminal.
