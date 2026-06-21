# IG Reel Auto-Scroll

A lightweight Chrome extension that automatically advances through Instagram reels and posts one at a time, waiting for each video to finish before moving on - no third-party services, no accounts, no data collection.

![Icon](icon128.png)

---

## Features

- Waits for each reel to finish playing (detects near-end, loop reset, and `ended` event) before advancing
- Works across all Instagram surfaces: home feed, explore, reels tab, saved collections, and individual post/reel pages
- Handles non-video posts in saved collections — auto-advances after a short delay
- Navigates carousels horizontally (clicks the Next button) and feeds vertically (scrolls to the next post)
- Detects page navigation within Instagram and adapts mode automatically
- No Instagram-specific class names or selectors — resilient to Instagram frontend updates
- Runs entirely in the background; popup just toggles it on and off

---

## Installation

This extension is not on the Chrome Web Store. Load it manually in developer mode:

1. Download or clone this repository somewhere permanent - Chrome loads the extension live from this folder, so don't move or delete it after loading.

2. Open Chrome and go to `chrome://extensions`.

3. Enable **Developer mode** with the toggle in the top-right corner.

4. Click **Load unpacked** and select the `ig-extension` folder.

5. The extension icon (Instagram gradient camera) appears in your toolbar. Pin it for easy access.

> **Note:** Chrome may warn you about running a developer extension on startup. This is normal - click "Keep" to dismiss.

---

## Usage

1. Go to [instagram.com](https://www.instagram.com) and open any surface you want to scroll through: home feed, reels tab, explore, a saved collection, or an individual reel/post.

2. Click the extension icon in your toolbar.

3. Click **Start**. The extension immediately begins monitoring the current video and will advance when it ends.

4. Click the icon again and hit **Stop** to end the session at any time.

> You don't need to be on a particular page before starting. The extension picks up whichever video is currently playing and takes it from there.

### Manual advance

The popup includes a **Next** button to skip the current video immediately, without waiting for it to end.

---

## How it works

The content script runs a heartbeat loop every **250ms**. On each tick it:

1. **Finds the active video** — scans all visible `<video>` elements, prefers one that is playing, falls back to the largest visible one by area.

2. **Decides whether to advance** using three signals:
   - `ended` — the video fired its ended event
   - `near-end` — less than **0.7 seconds** remain and at least 1.5 seconds have played
   - `loop-reset` — `currentTime` jumped backwards by more than 1 second after at least 1.5 seconds of play, indicating the reel looped

3. **Advances to the next item** depending on the current context:
   - **Feed / reels tab** — scrolls vertically to the next `<video>` element in document order, or nudges the page if no next video is loaded yet
   - **Modal / saved / post route** — clicks the visible "Next" `aria-label` button to move through the carousel horizontally; falls back to a horizontal scroll or arrow key if no button is found

4. **Handles non-video posts** in saved collections — if no video is active inside a modal or post route, it waits **2.2 seconds** then advances, so photo posts and carousels don't block the queue indefinitely.

5. **Tracks URL changes** — Instagram is a single-page app. The heartbeat detects navigation and resets state so the correct advance strategy is used for each surface.

Advance is debounced: once triggered, it won't fire again for the same video until the next item is fully loaded (1.2 second cooldown).

---

## Message API

The popup communicates with the content script via three message types:

| Message type | Direction | Description |
|---|---|---|
| `IG_AUTO_SCROLL_SET` | popup → content | Enable or disable auto-scroll (`{ enabled: true/false }`) |
| `IG_AUTO_SCROLL_GET` | popup → content | Query current state; returns `{ enabled: bool }` |
| `IG_AUTO_SCROLL_ADVANCE_NOW` | popup → content | Skip the current item immediately |

---

## File structure

```
ig-extension/
├── manifest.json      # Chrome extension manifest v3
├── content.js         # Injected into instagram.com — all scrolling logic lives here
├── popup.html         # Extension popup UI
├── popup.js           # Popup — sends messages to content.js
├── background.js      # Service worker (minimal)
├── icon16.png         # Toolbar icon
├── icon48.png         # Extensions page icon
└── icon128.png        # Large display icon
```

---

## Permissions

| Permission | Why it's needed |
|---|---|
| `activeTab` | Read the current tab to verify it's instagram.com before sending commands |
| `scripting` | Inject the content script into tabs that were open before the extension was installed |
| `storage` | Reserved for future settings persistence (not currently used) |
| `host_permissions: instagram.com` | Allow the content script to run on Instagram pages |

No network requests are made. No data leaves your browser.

---

## Known limitations

- Only works on `www.instagram.com` in a desktop browser, not the mobile site.
- If you switch away from the Instagram tab, the browser may suspend video playback. The heartbeat will wait for the video to resume when you return.
- On very slow connections, the next post may not have loaded by the time the extension tries to scroll to it. It will retry on subsequent heartbeat ticks.
- Instagram's "Next" button is found by `aria-label="Next"`. If Instagram changes this label in a future update, carousel navigation will fall back to a horizontal scroll instead.

---

## Troubleshooting

**Nothing happens after clicking Start**
Make sure the Instagram tab is active and a reel or video post is visible. The extension needs at least one visible `<video>` element to start tracking. Scroll until a reel is playing, then try again.

**It advances too quickly / before the video ends**
This can happen if a reel is very short (under 1.5 seconds). The minimum play time guard prevents immediate loop detection, but extremely short clips may still advance early.

**It gets stuck and stops advancing**
The video may have stalled or paused due to a slow connection. Click the video to resume playback — the heartbeat will pick it up on the next tick.

**Carousel navigation doesn't work on saved posts**
Try opening the saved collection first, then clicking Start. The extension needs to detect the modal context before the first advance.

**The extension disappears after restarting Chrome**
This is expected for unpacked extensions. Go to `chrome://extensions`, re-enable Developer mode, and the extension will reappear — you don't need to load it again.

---

## License

MIT - do whatever you want with it.