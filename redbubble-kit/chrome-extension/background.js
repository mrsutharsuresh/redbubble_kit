// Opens the side panel whenever the user clicks the extension toolbar icon.
// This extension intentionally requests zero host_permissions or content scripts
// and never accesses, reads, fills, or automates redbubble.com.

if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}
