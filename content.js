(() => {
  if (window.__instagramAutoScrollControllerInstalled) return;
  window.__instagramAutoScrollControllerInstalled = true;

  let isAutoScrolling = false;
  let currentVideo = null;
  let hasAdvancedForCurrentVideo = false;
  let lastVideoTime = 0;
  let lastVideoSrc = '';
  let heartbeatTimer = null;
  let lastUrl = location.href;
  let savedModeActive = false;
  let nonVideoItemStartedAt = 0;
  let lastNonVideoSignature = '';

  const HEARTBEAT_MS = 250;
  const ADVANCE_BEFORE_END_SECONDS = 0.7;
  const LOOP_RESET_SECONDS = 1.2;
  const MIN_TIME_BEFORE_LOOP_DETECTION = 1.5;
  const SAVED_NON_VIDEO_DELAY_MS = 2200;

  function log(...args) {
    console.debug('[ig-auto-scroll]', ...args);
  }

  function isSavedRoute() {
    return location.pathname.includes('/saved');
  }

  function isPostRoute() {
    return location.pathname.startsWith('/p/') || location.pathname.startsWith('/reel/');
  }

  function isPostModalOpen() {
    return Boolean(document.querySelector('div[role="dialog"], [aria-modal="true"]'));
  }

  function isModalPostMode() {
    return savedModeActive || isSavedRoute() || isPostRoute() || isPostModalOpen();
  }

  function isElementVisible(element) {
    const rect = element.getBoundingClientRect();
    return (
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < window.innerHeight &&
      rect.left < window.innerWidth
    );
  }

  function visibleArea(element) {
    const rect = element.getBoundingClientRect();
    const width = Math.max(0, Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0));
    const height = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
    return width * height;
  }

  function getVideos() {
    const root = isModalPostMode() ? getModalRoot() || document : document;
    return Array.from(root.querySelectorAll('video')).filter(isElementVisible);
  }

  function getActiveVideo() {
    const videos = getVideos();

    return (
      videos.find((video) => !video.paused && visibleArea(video) > 2000) ||
      videos.sort((a, b) => visibleArea(b) - visibleArea(a))[0] ||
      null
    );
  }

  function getVerticalPostElement(video) {
    let element = video;

    while (element && element !== document.body) {
      const rect = element.getBoundingClientRect();
      const isPostLike = rect.height >= window.innerHeight * 0.55 && rect.width >= window.innerWidth * 0.35;

      if (isPostLike) {
        return element;
      }

      element = element.parentElement;
    }

    return video;
  }

  function getAllVideosInDocumentOrder() {
    return Array.from(document.querySelectorAll('video'))
      .filter((video) => video.getBoundingClientRect().height > 0)
      .sort((a, b) => {
        const aTop = a.getBoundingClientRect().top + window.scrollY;
        const bTop = b.getBoundingClientRect().top + window.scrollY;
        return aTop - bTop;
      });
  }

  function scrollElementIntoView(element) {
    element.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
      inline: 'center'
    });
  }

  function getModalRoot() {
    return document.querySelector('div[role="dialog"]') || document.querySelector('[aria-modal="true"]');
  }

  function getClickableAncestor(element) {
    return element.closest('button, a, [role="button"], [tabindex]') || element;
  }

  function clickElement(element) {
    const rect = element.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const eventOptions = {
      bubbles: true,
      cancelable: true,
      composed: true,
      clientX: x,
      clientY: y,
      view: window
    };

    element.dispatchEvent(new PointerEvent('pointerdown', eventOptions));
    element.dispatchEvent(new MouseEvent('mousedown', eventOptions));
    element.dispatchEvent(new PointerEvent('pointerup', eventOptions));
    element.dispatchEvent(new MouseEvent('mouseup', eventOptions));
    element.dispatchEvent(new MouseEvent('click', eventOptions));
    element.click();
  }

  function clickVisibleNextButton(options = {}) {
    const preferRightmost = Boolean(options.preferRightmost);
    const root = options.modalOnly ? getModalRoot() || document : document;
    const rawCandidates = Array.from(
      root.querySelectorAll(
        [
          'button[aria-label="Next"]',
          'div[role="button"][aria-label="Next"]',
          '[aria-label="Next"]',
          'svg[aria-label="Next"]',
          'button svg[aria-label="Next"]',
          'div[role="button"] svg[aria-label="Next"]'
        ].join(',')
      )
    );
    const candidates = Array.from(new Set(rawCandidates.map(getClickableAncestor)));

    const visibleButtons = candidates
      .map((candidate) => ({ candidate, rect: candidate.getBoundingClientRect() }))
      .filter(({ rect }) => (
        rect.width > 0 &&
        rect.height > 0 &&
        rect.top >= 0 &&
        rect.left >= 0 &&
        rect.bottom <= window.innerHeight &&
        rect.right <= window.innerWidth &&
        (!preferRightmost || rect.left > window.innerWidth * 0.45)
      ));

    if (preferRightmost) {
      visibleButtons.sort((a, b) => {
        const aCenterDistance = Math.abs((a.rect.top + a.rect.bottom) / 2 - window.innerHeight / 2);
        const bCenterDistance = Math.abs((b.rect.top + b.rect.bottom) / 2 - window.innerHeight / 2);
        return b.rect.right - a.rect.right || aCenterDistance - bCenterDistance;
      });
    }

    const button = visibleButtons[0]?.candidate;

    if (!button) return false;

    clickElement(button);
    return true;
  }

  function dispatchKey(key) {
    const code = key;
    const eventOptions = { key, code, bubbles: true, cancelable: true, composed: true };
    const targets = [document.activeElement, document.body, document, window].filter(Boolean);

    targets.forEach((target) => {
      target.dispatchEvent(new KeyboardEvent('keydown', eventOptions));
      target.dispatchEvent(new KeyboardEvent('keyup', eventOptions));
    });
  }

  function dispatchWheel(deltaY, deltaX = 0) {
    const target = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2) || document.body;
    target.dispatchEvent(
      new WheelEvent('wheel', {
        deltaX,
        deltaY,
        bubbles: true,
        cancelable: true,
        composed: true
      })
    );
  }

  function getScrollableElements(axis) {
    const overflowProperty = axis === 'x' ? 'overflowX' : 'overflowY';
    const scrollSize = axis === 'x' ? 'scrollWidth' : 'scrollHeight';
    const clientSize = axis === 'x' ? 'clientWidth' : 'clientHeight';

    return [document.scrollingElement, ...document.querySelectorAll('main, main *')]
      .filter(Boolean)
      .filter((element) => {
        const style = getComputedStyle(element);
        return (
          element[scrollSize] > element[clientSize] + 80 &&
          ['auto', 'scroll', 'overlay', 'visible'].includes(style[overflowProperty])
        );
      });
  }

  function scrollAnyVerticalContainer() {
    const amount = Math.max(window.innerHeight * 0.9, 650);
    let didScroll = false;

    getScrollableElements('y').forEach((element) => {
      const before = element.scrollTop;
      element.scrollBy({ top: amount, behavior: 'smooth' });
      didScroll = didScroll || element.scrollTop !== before;
    });

    window.scrollBy({ top: amount, behavior: 'smooth' });
    dispatchWheel(amount);
    dispatchKey('ArrowDown');
    return didScroll;
  }

  function scrollToNextVerticalVideo() {
    const videos = getAllVideosInDocumentOrder();
    const active = currentVideo || getActiveVideo();

    if (active && videos.length > 1) {
      const activeIndex = videos.indexOf(active);
      const nextVideo = videos[activeIndex + 1];

      if (nextVideo) {
        scrollElementIntoView(getVerticalPostElement(nextVideo));
        return true;
      }
    }

    if (clickVisibleNextButton()) return true;

    return scrollAnyVerticalContainer();
  }

  function scrollHorizontalCarousel() {
    if (clickVisibleNextButton({ preferRightmost: true, modalOnly: true })) return true;
    if (clickVisibleNextButton({ preferRightmost: true })) return true;

    const amount = Math.max(window.innerWidth * 0.85, 650);
    const horizontalScroller = getScrollableElements('x')[0];

    if (horizontalScroller) {
      horizontalScroller.scrollBy({ left: amount, behavior: 'smooth' });
      return true;
    }

    dispatchWheel(0, amount);
    dispatchKey('ArrowRight');
    return false;
  }

  function advance(reason) {
    if (!isAutoScrolling || hasAdvancedForCurrentVideo) return;

    hasAdvancedForCurrentVideo = true;
    log('advance', reason, location.pathname);

    if (isModalPostMode()) {
      scrollHorizontalCarousel();
    } else {
      scrollToNextVerticalVideo();
    }

    window.setTimeout(() => {
      currentVideo = null;
      hasAdvancedForCurrentVideo = false;
      bindToActiveVideo();
    }, 1200);
  }

  function shouldAdvanceFromVideo(video) {
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return false;

    const currentTime = video.currentTime || 0;
    const timeLeft = video.duration - currentTime;
    const looped =
      lastVideoTime >= MIN_TIME_BEFORE_LOOP_DETECTION &&
      currentTime <= LOOP_RESET_SECONDS &&
      lastVideoTime > currentTime + 1;

    lastVideoTime = currentTime;

    if (video.ended) {
      advance('ended');
      return true;
    }

    if (looped) {
      advance('loop-detected');
      return true;
    }

    if (timeLeft <= ADVANCE_BEFORE_END_SECONDS && currentTime > MIN_TIME_BEFORE_LOOP_DETECTION) {
      advance('near-end');
      return true;
    }

    return false;
  }

  function bindToActiveVideo() {
    const activeVideo = getActiveVideo();

    if (!activeVideo) {
      currentVideo = null;
      return;
    }

    const activeSrc = activeVideo.currentSrc || activeVideo.src || '';
    if (currentVideo !== activeVideo || lastVideoSrc !== activeSrc) {
      currentVideo = activeVideo;
      lastVideoSrc = activeSrc;
      lastVideoTime = activeVideo.currentTime || 0;
      hasAdvancedForCurrentVideo = false;
      nonVideoItemStartedAt = 0;
      lastNonVideoSignature = '';
      log('bound video', {
        duration: activeVideo.duration,
        currentTime: activeVideo.currentTime,
        src: activeSrc.slice(0, 80)
      });
    }
  }

  function getSavedNonVideoSignature() {
    const dialog = document.querySelector('div[role="dialog"]') || document.querySelector('main');
    if (!dialog) return location.href;

    const visibleMedia = Array.from(dialog.querySelectorAll('img, video'))
      .filter(isElementVisible)
      .sort((a, b) => visibleArea(b) - visibleArea(a));
    const primaryMedia = visibleMedia[0];

    if (!primaryMedia) return location.href;

    return [
      location.href,
      primaryMedia.currentSrc || primaryMedia.src || primaryMedia.getAttribute('alt') || '',
      Math.round(visibleArea(primaryMedia))
    ].join('|');
  }

  function shouldAdvanceSavedNonVideo() {
    if (!isModalPostMode() || currentVideo) return false;
    if (!isPostModalOpen() && !isPostRoute()) return false;

    const signature = getSavedNonVideoSignature();
    if (signature !== lastNonVideoSignature) {
      lastNonVideoSignature = signature;
      nonVideoItemStartedAt = Date.now();
      hasAdvancedForCurrentVideo = false;
      log('saved non-video item', signature.slice(0, 120));
      return false;
    }

    if (Date.now() - nonVideoItemStartedAt < SAVED_NON_VIDEO_DELAY_MS) return false;

    advance('saved-non-video');
    return true;
  }

  function heartbeat() {
    if (!isAutoScrolling) return;

    if (location.href !== lastUrl) {
      lastUrl = location.href;
      if (isSavedRoute() || isPostRoute() || isPostModalOpen()) savedModeActive = true;
      currentVideo = null;
      hasAdvancedForCurrentVideo = false;
      nonVideoItemStartedAt = 0;
      lastNonVideoSignature = '';
    }

    bindToActiveVideo();
    if (!shouldAdvanceFromVideo(currentVideo)) {
      shouldAdvanceSavedNonVideo();
    }
  }

  function setAutoScroll(enabled) {
    isAutoScrolling = enabled;
    log(enabled ? 'enabled' : 'disabled');

    window.clearInterval(heartbeatTimer);
    heartbeatTimer = null;

    if (enabled) {
      savedModeActive = isSavedRoute() || isPostRoute() || isPostModalOpen();
      bindToActiveVideo();
      heartbeatTimer = window.setInterval(heartbeat, HEARTBEAT_MS);
      heartbeat();
      return;
    }

    currentVideo = null;
    hasAdvancedForCurrentVideo = false;
    lastVideoTime = 0;
    lastVideoSrc = '';
    savedModeActive = false;
    nonVideoItemStartedAt = 0;
    lastNonVideoSignature = '';
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'IG_AUTO_SCROLL_SET') {
      setAutoScroll(Boolean(message.enabled));
      sendResponse({ enabled: isAutoScrolling });
      return true;
    }

    if (message?.type === 'IG_AUTO_SCROLL_GET') {
      sendResponse({ enabled: isAutoScrolling });
      return true;
    }

    if (message?.type === 'IG_AUTO_SCROLL_ADVANCE_NOW') {
      advance('manual');
      sendResponse({ enabled: isAutoScrolling });
      return true;
    }

    return false;
  });
})();
