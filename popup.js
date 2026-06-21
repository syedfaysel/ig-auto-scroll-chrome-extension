const toggleBtn = document.getElementById('toggleBtn');
const nextBtn = document.getElementById('nextBtn');
const statusText = document.getElementById('statusText');

let enabled = false;

function setUi(nextEnabled, message) {
  enabled = nextEnabled;
  toggleBtn.textContent = enabled ? 'Stop' : 'Start';
  toggleBtn.classList.toggle('is-active', enabled);
  statusText.textContent = message || (enabled ? 'Auto-scroll is on.' : 'Auto-scroll is off.');
}

async function getActiveInstagramTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !/^https:\/\/(www\.)?instagram\.com\//.test(tab.url || '')) {
    throw new Error('Open Instagram first.');
  }
  return tab;
}

async function sendToContentScript(type, payload = {}) {
  const tab = await getActiveInstagramTab();

  try {
    return await chrome.tabs.sendMessage(tab.id, { type, ...payload });
  } catch (error) {
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js']
    });
    return chrome.tabs.sendMessage(tab.id, { type, ...payload });
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const response = await sendToContentScript('IG_AUTO_SCROLL_GET');
    setUi(Boolean(response?.enabled));
  } catch (error) {
    toggleBtn.disabled = true;
    nextBtn.disabled = true;
    setUi(false, error.message || 'Refresh Instagram and try again.');
  }
});

toggleBtn.addEventListener('click', async () => {
  toggleBtn.disabled = true;

  try {
    const response = await sendToContentScript('IG_AUTO_SCROLL_SET', { enabled: !enabled });
    setUi(Boolean(response?.enabled));
  } catch (error) {
    setUi(false, error.message || 'Refresh Instagram and try again.');
  } finally {
    toggleBtn.disabled = false;
  }
});

nextBtn.addEventListener('click', async () => {
  nextBtn.disabled = true;

  try {
    await sendToContentScript('IG_AUTO_SCROLL_ADVANCE_NOW');
    setUi(enabled, 'Tried to move to the next item.');
  } catch (error) {
    setUi(enabled, error.message || 'Refresh Instagram and try again.');
  } finally {
    nextBtn.disabled = false;
  }
});
