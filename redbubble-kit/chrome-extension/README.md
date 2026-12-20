# POD Studio — Chrome / Edge Side Panel Extension

A Manifest V3 side panel for daily Excel listing queues and individual artwork prepared by `redbubble-kit`. Supports **Redbubble**, **TeePublic**, **Zazzle**, **Society6**, **Threadless**, **Amazon Merch**, **Printful**, and **Printify** with per-platform upload progress, one-click **Autofill page**, and **Sequential assistive queue**, while leaving final publishing to you.

## Permissions
- `manifest.json` requests `["sidePanel", "storage", "tabs", "scripting"]` and `host_permissions` for `redbubble.com`, `teepublic.com`, `zazzle.com`, `society6.com`, `threadless.com`, `merch.amazon.com`, `printful.com`, and `printify.com` so **Autofill page** and **Sequential assistive queue** can populate form fields on your active POD tab when clicked.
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
3. Click **Open Add New Work** (or your `/duplicate` template tab), choose **Upload new work** on Redbubble, and click **Autofill page** — when you loaded the batch via **Load Folder**, the side panel shows a **Transparent / Dark product** preview at the top, attaches the PNG into `#select-image-base` / `#select-image-single`, fills Title, Main tag, Supporting tags, Description, `#000000` background colour, and auto-clicks Media, selected Collections (**Fetch collections**), Public visibility, Mature: No, and User Agreement.
4. If the listing has **Localized listing text**, use its **Copy** buttons to paste German, French, or Spanish text into the matching language section Redbubble shows. Chinese and other artwork-language entries are displayed for reference and copying; their bilingual listing text goes in the main **Listings** fields, which **Autofill page** uses.
5. For multi-item runs, click **Start assistive queue** (optionally click **Use current tab** to lock in your `/duplicate` template URL): after you review mockups and click **Save work**, the extension watches for the post-save redirect, marks the item uploaded, opens the template for the next pending item, and autofills it automatically. Click **Stop queue** anytime to pause.

The workbook is read locally. The optional **Translations** sheet has headers `Image file (relative)`, `Language`, `Title`, `Description`, and `Tags` in cells `A4:E4` (matching a **Listings** PNG filename, with a two- or three-letter language code). Older single-sheet Excel batches still load directly. The current queue, selected row, and upload marks are retained in the browser and are separate from the published-work ledger.

## Prepared individual artwork

1. Run `python redbubble-kit\redbubble_kit.py prepare --all` in the Redbubble workspace. Then click **Load Folder** and choose the workspace, `ArtWorks\`, or a single prepared artwork folder.
   - Loading the workspace root automatically loads `redbubble-uploads.json` plus every prepared `ArtWorks\<slug>\upload-kit\listing.resolved.json`, `qa-report.json`, and preview image (showing today's count out of 30 and hiding already-recorded works by default).
2. Pick a ready design from the dropdown.
3. Click **Copy template** (fast path) or **Open Add New Work**, upload your PNG, then click **Autofill page** in Step 2 (or use the 1-click **Copy** buttons and clickable tag chips) while reviewing in the main tab.
   - Clicked tag chips stay highlighted in green so you never paste a tag twice.
   - All checkboxes persist per artwork in `chrome.storage.local`.
4. After **Design published**, paste the work URL into Step 6, click **Copy record command**, and run it in your terminal.
