# POD Studio Android (`com.sutharworks.podstudio`)

Android companion app that stays in sync with the POD Studio Chrome Extension (`../redbubble-kit/chrome-extension/`). It embeds an interactive `WebView` so you can log in and pass human verification / anti-bot challenges directly while running the same autofill, bulk upload, and assistive queue automation.

## How It Stays in Sync with the Chrome Extension

- `app/build.gradle.kts` defines a `syncExtensionAssets` Gradle task (hooked to `preBuild`) that copies:
  - `fillers.js`
  - `xlsx-import.js`
  - `xlsx-export.js`
  from `../redbubble-kit/chrome-extension/` into `app/src/main/assets/extension/`.
- Whenever you update the Chrome extension's fillers or Excel parser/exporter, rebuilding the Android app automatically pulls in the latest scripts.

## Key Features

- **Interactive `WebView` with Persistent Cookies:** Log in manually to Redbubble, TeePublic, Zazzle, Society6, or Threadless, and complete any CAPTCHA / human-verification step directly on screen.
- **Collapsible Studio Controls:** Tap **Controls** in the top bar to collapse the automation panel for full-screen browsing/login, or expand it to preview artwork, step through listings, and run automation.
- **Batch Folder & `.xlsx` Support:** Tap **Folder** to pick a batch directory containing your `.xlsx` listing workbook and PNG artwork files via Android's Storage Access Framework (`OpenDocumentTree`). Tap **Sample** to save a ready-to-fill `.xlsx` template.
- **Autofill & TeePublic Bulk 25:**
  - **Autofill Page** runs `window.PodFillers` directly inside the active `WebView` page.
  - **Bulk 25 (TeePublic)** attaches up to 25 PNGs from your selected folder into TeePublic's multi-file uploader via `onShowFileChooser`.
- **Sequential Assistive Queue:**
  - Supports **Manual Save** and **Auto-Save/Publish** modes.
  - Uses randomized delays (30–38s between save and next load; 55–70s on Redbubble or 8–14s on TeePublic/Zazzle before auto-save/publish) with a live countdown pill.
  - Includes automatic 500-error recovery retries.

## Building & Running

1. Open `pod-studio-android/` in **Android Studio** (JDK 17+ and Android SDK 33; `local.properties` points to `C:\Users\Suresh\AppData\Local\Android\Sdk`).
2. Let Gradle sync (it will run `syncExtensionAssets` before compiling).
3. Run on a physical Android device or emulator (supports Android 8.0+ / Android 12 (API 31–32) / Android 13 (API 33): `minSdk 26`, `targetSdk 33`).
