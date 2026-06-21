/* background.js — service worker */
/* Relay messages between popup and content script */
chrome.runtime.onInstalled.addListener(() => {
  console.log('IG Auto-Scroll installed.');
});
