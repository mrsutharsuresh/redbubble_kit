// Opens the side panel whenever the user clicks the extension toolbar icon.
// Autofill is triggered explicitly by the user from the side panel on redbubble.com.

if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}
