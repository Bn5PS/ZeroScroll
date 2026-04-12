/**
 * ZeroScroll - Main Content Script
 *
 * Platform-agnostic router that coordinates platform-specific implementations.
 * Manages sidebar injection, message detection, DOM observation, and user interactions.
 * Minimal version: User prompts only.
 */

// Global State
let messages = [];
let sidebarInjected = false;
let currentUrl = window.location.href;
let observer = null;
let isResetting = false;
let activeSidebarMessageId = null;
let activeSidebarElement = null;
let scrollSpyObserver = null;
let kimiScrollContainer = null;
const highlightCleanupMap = new WeakMap();

// Platform instance
let currentPlatform = null;
const KIMI_SCROLL_SELECTORS = [
  '.chat-content-container',
  '.chat-detail-content',
  '.chat-detail-main',
  '.chat-page.chat',
  '.layout-content-main',
  '.layout-content',
  '.chat-layout',
  '.chat-layout-main',
  '.n-scrollbar-container',
  '.n-scrollbar-content',
  '.scrollbar-container',
  '.scrollbar-content',
  '.virtual-list',
  '.virtual-list-container',
  '.virtual-scroll',
  '[class*="scroll-area"]',
  '[class*="scrollbar"]',
  '[class*="chat-content"]'
];
const KIMI_SCROLL_SELECTOR_STRING = KIMI_SCROLL_SELECTORS.join(', ');

function clearDeepSeekInterval() {
  if (window.hopperDeepSeekInterval) {
    clearInterval(window.hopperDeepSeekInterval);
    window.hopperDeepSeekInterval = null;
  }
}

/**
 * Detects the active AI platform and returns its implementation.
 */
function detectPlatform() {
  try {
    if (!window.HopperPlatform) {
      console.error('ZeroScroll: Platform APIs not loaded');
      return null;
    }

    const platforms = ['chatgpt', 'claude', 'gemini', 'kimi', 'deepseek', 'grok', 'qwen', 'perplexity'];

    for (const platformName of platforms) {
      const platform = window.HopperPlatform[platformName];
      if (platform && platform.isActive && platform.isActive()) {
        return platform;
      }
    }

    return null;
  } catch (error) {
    console.error('ZeroScroll: Error detecting platform:', error);
    return null;
  }
}

/**
 * Initializes the extension for the detected platform.
 */
function init() {
  try {
    currentPlatform = detectPlatform();
    kimiScrollContainer = null;

    if (!currentPlatform) {
      return;
    }

    if (currentPlatform.name !== 'DeepSeek') {
      clearDeepSeekInterval();
    }

    if (currentPlatform.name !== 'Qwen' && window.hopperQwenInterval) {
      clearInterval(window.hopperQwenInterval);
      window.hopperQwenInterval = null;
    }

    injectSidebar();
    setupNavigationObserver();

    const isKimi = currentPlatform.name === 'Kimi';
    const initialDelay = isKimi ? 5000 : 0;
    let attemptCount = 0;
    const maxAttempts = isKimi ? 15 : 10;
    const detectionInterval = currentPlatform.getStreamingWaitTime ?
      Math.max(500, currentPlatform.getStreamingWaitTime() / 4) : 500;

    const tryDetect = () => {
      try {
        attemptCount++;

        if (isKimi && attemptCount <= 3) {
          const chatContainer = document.querySelector('.chat-content-container, [class*="chat-content-container"], .chat-detail-main, [class*="chat-detail-main"]');
          if (!chatContainer) {
            if (attemptCount < maxAttempts) {
              setTimeout(tryDetect, 2000);
            }
            return;
          }
        }

        const beforeCount = messages.length;
        detectMessages();
        const afterCount = messages.length;

        if (afterCount > beforeCount) {
          observeDOM();
          if (attemptCount < maxAttempts) {
            const nextInterval = currentPlatform.getStreamingWaitTime ?
              Math.max(detectionInterval, currentPlatform.getStreamingWaitTime() / 2) : detectionInterval;
            setTimeout(tryDetect, nextInterval);
          }
        } else if (afterCount === 0 && attemptCount < maxAttempts) {
          const retryInterval = isKimi ? Math.max(detectionInterval * 3, 1500) : detectionInterval;
          setTimeout(tryDetect, retryInterval);
        } else if (afterCount > 0) {
          observeDOM();
        } else if (afterCount === 0 && attemptCount >= maxAttempts) {
          observeDOM();
        }
      } catch (error) {
        console.error('ZeroScroll: Error in detection attempt:', error);
      }
    };

    setTimeout(() => {
      tryDetect();
      setTimeout(tryDetect, detectionInterval);
      setTimeout(tryDetect, detectionInterval * 2);
    }, initialDelay);
  } catch (error) {
    console.error('ZeroScroll: Fatal error in init:', error);
  }
}

/**
 * Sets up navigation detection for SPA support.
 */
function setupNavigationObserver() {
  try {
    const originalPushState = history.pushState;
    const originalReplaceState = history.replaceState;

    history.pushState = function (...args) {
      originalPushState.apply(history, args);
      checkUrlChange();
    };

    history.replaceState = function (...args) {
      originalReplaceState.apply(history, args);
      checkUrlChange();
    };

    window.addEventListener('popstate', checkUrlChange);
    setInterval(checkUrlChange, 1000);
  } catch (error) {
    console.error('ZeroScroll: Error setting up navigation observer:', error);
  }
}

/**
 * Monitors URL changes and triggers extension reset.
 */
function checkUrlChange() {
  try {
    if (!currentPlatform) return;

    const newUrl = window.location.href;
    const normalizeUrl = currentPlatform.normalizeUrl || ((url) => {
      try {
        const u = new URL(url);
        return u.pathname + (u.search || '');
      } catch {
        return url.split('#')[0].replace(/\/$/, '');
      }
    });

    const currentNormalized = normalizeUrl(currentUrl);
    const newNormalized = normalizeUrl(newUrl);

    if (currentNormalized !== newNormalized && !isResetting) {
      isResetting = true;
      if (currentPlatform?.name === 'Kimi') {
        kimiScrollContainer = null;
      }
      messages = [];
      teardownScrollSpy();
      currentUrl = newUrl;
      if (observer) {
        observer.disconnect();
        observer = null;
      }
      if (observerTimeout) {
        clearTimeout(observerTimeout);
        observerTimeout = null;
      }
      updateUI();
      setTimeout(() => {
        detectMessages();
        observeDOM();
        isResetting = false;
      }, 1000);
    }
  } catch (error) {
    console.error('ZeroScroll: Error checking URL change:', error);
  }
}

/**
 * Injects the minimal sidebar into the page.
 */
function injectSidebar() {
  if (sidebarInjected) return;

  const container = document.createElement('div');
  container.id = 'hopper-root';
  container.innerHTML = `
    <div id="hopper-pill" class="hopper-pill hopper-hidden" title="Toggle Sidebar">
      <div class="hopper-pill-content">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="M15 18l-6-6 6-6"/>
        </svg>
        <div class="hopper-pill-badge">
          <span class="hopper-badge">0</span>
        </div>
      </div>
    </div>
   
    <div id="hopper-sidebar" class="hopper-sidebar">
       <div class="hopper-resize-handle-x"></div>
       <div class="hopper-resize-handle-corner" title="Drag to Resize">
         <svg width="8" height="8" viewBox="0 0 10 10" style="position:absolute; bottom:3px; left:3px; opacity:0.4; stroke:#E8864A; stroke-width:1;">
           <line x1="0" y1="10" x2="10" y2="0" />
           <line x1="4" y1="10" x2="10" y2="4" />
         </svg>
       </div>
       <div class="hopper-header">
        <span class="hopper-header-count">0 Prompts</span>
        <button id="hopper-close" class="hopper-close-btn" title="Close">
          <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>
        </button>
       </div>
      
      <div id="hopper-messages" class="hopper-messages">
        <div class="hopper-empty">No prompts yet</div>
      </div>
    </div>
  `;

  document.body.appendChild(container);
  sidebarInjected = true;

  document.getElementById('hopper-pill').addEventListener('click', toggleSidebar);
  document.getElementById('hopper-close').addEventListener('click', toggleSidebar);

  // Load saved sidebar dimensions
  chrome.storage.local.get(['sidebarWidth', 'sidebarHeight'], (result) => {
    const sidebar = document.getElementById('hopper-sidebar');
    if (sidebar) {
      if (result.sidebarWidth) sidebar.style.width = `${result.sidebarWidth}px`;
      if (result.sidebarHeight) sidebar.style.height = `${result.sidebarHeight}px`;
    }
  });

  // Initialize sidebar resizing
  const sidebar = document.getElementById('hopper-sidebar');
  const resizeHandleX = document.querySelector('.hopper-resize-handle-x');
  const resizeHandleCorner = document.querySelector('.hopper-resize-handle-corner');
  
  if (sidebar) {
    let isResizing = false;
    let resizeMode = ''; // 'x' or 'corner'
    let startX = 0;
    let startY = 0;
    let startWidth = 0;
    let startHeight = 0;
    let activePointerId = null;

    const startResize = (e, mode) => {
      isResizing = true;
      resizeMode = mode;
      startX = e.clientX;
      startY = e.clientY;
      startWidth = sidebar.offsetWidth;
      startHeight = sidebar.offsetHeight;
      
      document.body.style.cursor = mode === 'x' ? 'ew-resize' : 'nesw-resize';
      document.body.style.userSelect = 'none';
      sidebar.style.transition = 'none';
      
      if (mode === 'x') resizeHandleX?.classList.add('active');
    };

    const updateResize = (e) => {
      if (!isResizing) return;
      
      // Horizontal resize (left edge pulled left increases width)
      if (resizeMode === 'x' || resizeMode === 'corner') {
        const diffX = startX - e.clientX;
        const newWidth = Math.max(100, Math.min(600, startWidth + diffX));
        sidebar.style.width = `${newWidth}px`;
      }
      
      // Vertical resize (bottom pulled down increases height)
      if (resizeMode === 'corner') {
        const diffY = e.clientY - startY;
        const newHeight = Math.max(200, Math.min(window.innerHeight - 100, startHeight + diffY));
        sidebar.style.height = `${newHeight}px`;
      }
    };

    const stopResize = () => {
      if (!isResizing) return;
      isResizing = false;
      activePointerId = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      sidebar.style.transition = '';
      resizeHandleX?.classList.remove('active');
      
      chrome.storage.local.set({ 
        sidebarWidth: sidebar.offsetWidth,
        sidebarHeight: sidebar.offsetHeight
      });
    };

    const handlePointerDown = (e, mode) => {
      activePointerId = e.pointerId;
      startResize(e, mode);
      if (e.target && e.target.setPointerCapture) {
        try { e.target.setPointerCapture(activePointerId); } catch (_) {}
      }
      e.preventDefault();
      e.stopPropagation();
    };

    const handlePointerMove = (e) => {
      if (!isResizing || (activePointerId !== null && e.pointerId !== activePointerId)) return;
      updateResize(e);
      e.preventDefault();
      e.stopPropagation();
    };

    const handlePointerUp = (e) => {
      if (activePointerId !== null && e.pointerId !== activePointerId) return;
      if (e.target && e.target.releasePointerCapture) {
        try { e.target.releasePointerCapture(activePointerId || e.pointerId); } catch (_) {}
      }
      stopResize();
      e.preventDefault();
      e.stopPropagation();
    };

    if (resizeHandleX) resizeHandleX.addEventListener('pointerdown', (e) => handlePointerDown(e, 'x'));
    if (resizeHandleCorner) resizeHandleCorner.addEventListener('pointerdown', (e) => handlePointerDown(e, 'corner'));
    
    window.addEventListener('pointermove', handlePointerMove, { passive: false });
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    
    // Prevent text selection artifacts on handles
    [resizeHandleX, resizeHandleCorner].forEach(el => {
      if (!el) return;
      el.addEventListener('selectstart', e => e.preventDefault());
      el.addEventListener('dragstart', e => e.preventDefault());
    });
  }

  const messagesContainer = document.getElementById('hopper-messages');
  if (messagesContainer) {
    messagesContainer.addEventListener('click', (e) => {
      e.stopPropagation();
      const messageCard = e.target.closest('.hopper-message');
      if (messageCard && messageCard.dataset.id) {
        scrollToMessage(messageCard.dataset.id);
      }
    });
  }

  updateUI();
}

/**
 * Detects messages on page.
 */
function detectMessages() {
  try {
    if (!currentPlatform || !currentPlatform.detectMessages) {
      return;
    }

    const newMessages = currentPlatform.detectMessages();

    if (newMessages.length > 0) {
      const existingIds = new Set(messages.map(m => m.id));
      let uniqueNewMessages = newMessages.filter(m => !existingIds.has(m.id));

      if (currentPlatform && currentPlatform.name === 'DeepSeek' && uniqueNewMessages.length > 0) {
        const maxExistingOrder = messages.length > 0
          ? Math.max(...messages.map(m => m.order !== undefined ? m.order : -1))
          : -1;
        uniqueNewMessages.forEach((msg, index) => {
          msg.order = maxExistingOrder + 1 + index;
        });
      }

      uniqueNewMessages = uniqueNewMessages.filter(newMsg => {
        for (const existingMsg of messages) {
          if (existingMsg.role !== newMsg.role) continue;
          if (existingMsg.order !== undefined && newMsg.order !== undefined) {
            if (existingMsg.order === newMsg.order) {
              if (existingMsg.element && newMsg.element && existingMsg.element === newMsg.element) {
                return false;
              }
              const existingContent = (existingMsg.fullContent || existingMsg.content || '').trim().toLowerCase();
              const newContent = (newMsg.fullContent || newMsg.content || '').trim().toLowerCase();
              if (existingContent && newContent && existingContent === newContent) {
                return false;
              }
            }
          }
          if (existingMsg.element && newMsg.element && existingMsg.element === newMsg.element) {
            return false;
          }
          const existingContent = (existingMsg.fullContent || existingMsg.content || '').trim().toLowerCase();
          const newContent = (newMsg.fullContent || newMsg.content || '').trim().toLowerCase();
          if (!existingContent || !newContent) continue;
          if (existingContent === newContent ||
            (existingContent.length > 10 && newContent.length > 10 &&
              Math.abs(existingContent.length - newContent.length) < 5 &&
              existingContent.substring(0, Math.min(50, existingContent.length)) === newContent.substring(0, Math.min(50, newContent.length)))) {
            if (existingMsg.element && newMsg.element) {
              try {
                let distance = 0;
                let current = newMsg.element;
                while (current && current !== existingMsg.element && distance < 5) {
                  current = current.parentElement;
                  distance++;
                }
                if (distance < 3 && current === existingMsg.element) {
                  return false;
                }
              } catch (e) {}
            }
          }
        }
        return true;
      });

      if (uniqueNewMessages.length > 0) {
        messages = [...messages, ...uniqueNewMessages];
        messages.sort((a, b) => {
          if (a.order !== undefined && b.order !== undefined) return a.order - b.order;
          if (a.order !== undefined) return -1;
          if (b.order !== undefined) return 1;
          if (a.element && b.element) {
            try {
              const position = a.element.compareDocumentPosition(b.element);
              if (position & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
              if (position & Node.DOCUMENT_POSITION_PRECEDING) return 1;
            } catch (e) {}
            const posA = a.element.offsetTop || 0;
            const posB = b.element.offsetTop || 0;
            if (posA !== posB) return posA - posB;
          }
          return (a.timestamp || 0) - (b.timestamp || 0);
        });
        setupScrollSpy();
        updateUI();
      }
    }
  } catch (error) {
    console.error(`ZeroScroll: Error detecting messages on ${currentPlatform?.name || 'unknown'}:`, error);
  }
}

/**
 * Observes DOM changes.
 */
let observerTimeout;
let streamingTimeout;
function observeDOM() {
  try {
    if (!currentPlatform) return;
    if (observer) observer.disconnect();

    let container = currentPlatform.getContainer ? currentPlatform.getContainer() : document.querySelector('main');
    if (!container) container = document.body;

    const debounceTime = currentPlatform.getDebounceTime ? currentPlatform.getDebounceTime() : 300;
    const shouldWatchAttributes = currentPlatform && ['DeepSeek', 'Gemini', 'Qwen'].includes(currentPlatform.name);

    observer = new MutationObserver((mutations) => {
      clearTimeout(observerTimeout);
      if (currentPlatform) {
        const addedNodes = mutations.reduce((sum, m) => sum + m.addedNodes.length, 0);
        const removedNodes = mutations.reduce((sum, m) => sum + m.removedNodes.length, 0);
        const hasRelevantChanges = addedNodes > 0 || removedNodes > 0 ||
          mutations.some(m => m.type === 'attributes' && (m.attributeName === 'class' || m.attributeName === 'style'));

        if (hasRelevantChanges) {
          if (currentPlatform.name === 'DeepSeek') {
            const hasMessageNodes = mutations.some(m => {
              return Array.from(m.addedNodes).some(node => {
                if (node.nodeType === Node.ELEMENT_NODE) {
                  const el = node;
                  return el.classList && (
                    el.classList.contains('ds-message') ||
                    el.classList.toString().includes('ds-message') ||
                    el.querySelector('.ds-message, .fbb737a4, .ds-markdown')
                  );
                }
                return false;
              });
            });
            if (hasMessageNodes) {
              clearTimeout(observerTimeout);
              observerTimeout = setTimeout(() => { detectMessages(); }, 200);
              return;
            }
          }

          if (currentPlatform.name === 'Qwen') {
            const hasQwenMessages = mutations.some(m => {
              const hasAdded = Array.from(m.addedNodes).some(node => {
                if (node.nodeType === Node.ELEMENT_NODE) {
                  const el = node;
                  return el.classList.contains('qwen-chat-message') ||
                    el.classList.contains('qwen-chat-message-user') ||
                    el.classList.contains('qwen-chat-message-assistant') ||
                    (el.id && el.id.startsWith('qwen-chat-message-')) ||
                    // Legacy selectors
                    (el.id && el.id.startsWith('message-')) ||
                    el.classList.contains('user-message') ||
                    el.classList.contains('response-meesage-container') ||
                    el.classList.contains('response-message-container') ||
                    el.querySelector('div.qwen-chat-message, div[id^="qwen-chat-message-"], .chat-user-message-container-wrapper, .message-hoc-container, div[id^="message-"], .user-message, .response-meesage-container, .response-message-container, .markdown-content-container') !== null;
                }
                return false;
              });
              if (m.type === 'attributes' && m.target) {
                if (m.target.classList && (m.target.classList.contains('qwen-chat-message') || m.target.classList.contains('qwen-chat-message-user') || m.target.classList.contains('qwen-chat-message-assistant'))) return true;
                if (m.target.id && (m.target.id.startsWith('qwen-chat-message-') || m.target.id.startsWith('message-'))) return true;
                if (m.target.closest && m.target.closest('div.qwen-chat-message, div[id^="qwen-chat-message-"], div[id^="message-"]')) return true;
              }
              if (m.type === 'childList' && m.target) {
                if (m.target.classList && (m.target.classList.contains('qwen-chat-message') || m.target.classList.contains('qwen-chat-message-user') || m.target.classList.contains('qwen-chat-message-assistant'))) return true;
                if (m.target.id && (m.target.id.startsWith('qwen-chat-message-') || m.target.id.startsWith('message-'))) return true;
                if (m.target.closest && m.target.closest('div.qwen-chat-message, div[id^="qwen-chat-message-"], div[id^="message-"]')) return true;
              }
              return hasAdded;
            });
            if (hasQwenMessages) {
              clearTimeout(observerTimeout);
              observerTimeout = setTimeout(() => {
                detectMessages();
                setTimeout(() => { detectMessages(); }, 800);
              }, 200);
              return;
            }
          }
        }
      }

      if (streamingTimeout) clearTimeout(streamingTimeout);
      observerTimeout = setTimeout(() => {
        const hasExistingMessages = messages.length > 0;
        const isStreaming = !hasExistingMessages && currentPlatform.isStreaming ? currentPlatform.isStreaming() : false;

        if (isStreaming) {
          const streamingWaitTime = currentPlatform.getStreamingWaitTime ? currentPlatform.getStreamingWaitTime() : 2000;
          streamingTimeout = setTimeout(() => {
            const stillStreaming = currentPlatform.isStreaming ? currentPlatform.isStreaming() : false;
            if (!stillStreaming) {
              detectMessages();
            } else {
              streamingTimeout = setTimeout(() => { detectMessages(); }, streamingWaitTime);
            }
          }, streamingWaitTime);
        } else {
          const beforeCount = messages.length;
          detectMessages();
          const afterCount = messages.length;

          if (!hasExistingMessages && afterCount > beforeCount && currentPlatform.getStreamingWaitTime) {
            streamingTimeout = setTimeout(() => { detectMessages(); }, currentPlatform.getStreamingWaitTime());
          }
          if (currentPlatform.name === 'Qwen') {
            const qwenWaitTime = currentPlatform.getStreamingWaitTime ? currentPlatform.getStreamingWaitTime() : 1500;
            if (afterCount > beforeCount || hasExistingMessages) {
              setTimeout(() => { detectMessages(); }, qwenWaitTime);
            }
          }
        }
      }, debounceTime);
    });

    const observerOptions = { childList: true, subtree: true };
    if (shouldWatchAttributes) {
      observerOptions.attributes = true;
      observerOptions.attributeFilter = ['class', 'style'];
    }
    observer.observe(container, observerOptions);

    if (currentPlatform && currentPlatform.name === 'DeepSeek') {
      clearDeepSeekInterval();
      window.hopperDeepSeekInterval = setInterval(() => { detectMessages(); }, 1500);
    } else {
      clearDeepSeekInterval();
    }

    if (currentPlatform && currentPlatform.name === 'Qwen') {
      if (window.hopperQwenInterval) clearInterval(window.hopperQwenInterval);
      window.hopperQwenInterval = setInterval(() => { detectMessages(); }, 1200);
    }
  } catch (error) {
    console.error(`ZeroScroll: Error setting up DOM observer`, error);
  }
}

/**
 * Toggles visibility of sidebar.
 */
function toggleSidebar() {
  const sidebar = document.getElementById('hopper-sidebar');
  const pill = document.getElementById('hopper-pill');
  if (!sidebar || !pill) return;

  const isHidden = sidebar.classList.contains('hopper-hidden');
  if (isHidden) {
    sidebar.classList.remove('hopper-hidden');
    pill.classList.add('hopper-hidden');
  } else {
    sidebar.classList.add('hopper-hidden');
    setTimeout(() => { pill.classList.remove('hopper-hidden'); }, 100);
  }
}

/**
 * Scrolls to message.
 */
function scrollToMessage(id) {
  const msg = messages.find(m => m.id === id);
  if (!msg) return;

  highlightSidebarMessage(id);
  const target = ensureMessageElement(msg, id);
  if (!target || !target.isConnected) return;

  const { container } = resolveScrollContainer(target);
  if (currentPlatform?.name === 'Perplexity') {
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } else {
    smoothScrollToTarget(target, container);
  }
  animateMessageHighlight(target);
}

function ensureMessageElement(msg, id) {
  if (msg.element && msg.element.isConnected) return msg.element;
  let candidate = null;
  const platformName = currentPlatform?.name;
  const searchText = (msg.fullContent || msg.content || '').trim().toLowerCase();

  if (platformName === 'Kimi' && searchText) {
    const firstWords = searchText.split(/\\s+/).slice(0, 5).join(' ');
    for (const item of document.querySelectorAll('.chat-content-item')) {
      const text = item.textContent.trim().toLowerCase();
      if (text.startsWith(firstWords) || text.includes(` ${firstWords}`) || text.includes(searchText.substring(0, 50))) {
        candidate = item; break;
      }
    }
    if (!candidate) {
      for (const block of document.querySelectorAll(msg.role === 'assistant' ? '.paragraph, .markdown-container' : '.user-content')) {
        const text = block.textContent.trim().toLowerCase();
        if (text.startsWith(firstWords) || text.includes(` ${firstWords}`)) {
          const wrapper = block.closest('.chat-content-item');
          if (wrapper) { candidate = wrapper; break; }
        }
      }
    }
  } else {
    if (msg.originalId) candidate = document.getElementById(msg.originalId);
    if (!candidate) candidate = document.querySelector(`[data-id="${id}"]`) || document.querySelector(`[id*="${id}"]`);
  }
  if (candidate) msg.element = candidate;
  return candidate;
}

function resolveScrollContainer(target) {
  const platformName = currentPlatform?.name;
  let container = null;
  if (platformName === 'Kimi') {
    container = getKimiScrollContainer(target);
    gentlyNudgeKimiContainer(container);
  } else if (platformName === 'Grok') {
    container = document.querySelector('[data-testid="drop-container"] main') || document.querySelector('[data-testid="drop-container"]');
  } else if (platformName === 'ChatGPT') {
    container = document.querySelector('.flex-1.flex.flex-col') || document.querySelector('[class*="overflow"]');
  } else if (platformName === 'DeepSeek') {
    container = document.querySelector('.ds-scroll-area') || document.querySelector('[class*="ds-scroll-area"]') || document.querySelector('[class*="_0f72b0b"]');
  } else if (platformName === 'Perplexity') {
    container = document.querySelector('.scrollable-container') || document.querySelector('main') || document.querySelector('[class*="scroll"]');
  } else {
    container = document.querySelector('main') || document.querySelector('[class*="scroll"]');
  }

  const ancestor = findScrollableAncestor(target);
  if (ancestor && ancestor !== document.body) {
    if (!(platformName === 'Grok' && container && container.getAttribute('data-testid') === 'drop-container') && platformName !== 'Perplexity') {
      container = ancestor;
    }
  }
  const fallback = document.scrollingElement || document.documentElement;
  const hasScrollSpace = container && (container.scrollHeight - container.clientHeight > 10);
  return { container: hasScrollSpace ? container : fallback };
}

function findScrollableAncestor(node) {
  let parent = node ? node.parentElement : null;
  let depth = 0;
  const isKimi = currentPlatform?.name === 'Kimi';
  while (parent && depth < 15) {
    const style = window.getComputedStyle(parent);
    const overflowY = style.overflowY || style.overflow || '';
    const hasOverflow = /(auto|scroll|overlay)/i.test(overflowY);
    const scrollRoom = parent.scrollHeight - parent.clientHeight > 50;
    if ((hasOverflow && scrollRoom) || (isKimi && scrollRoom)) return parent;
    parent = parent.parentElement;
    depth++;
  }
  return null;
}

function getKimiScrollContainer(target) {
  const fallback = document.scrollingElement || document.documentElement;
  if (kimiScrollContainer && isScrollableCandidate(kimiScrollContainer)) return kimiScrollContainer;
  const candidates = new Set();
  if (target && target.isConnected) {
    let ancestor = target;
    let depth = 0;
    while (ancestor && depth < 20) {
      candidates.add(ancestor);
      if (KIMI_SCROLL_SELECTOR_STRING) {
        const matched = ancestor.closest(KIMI_SCROLL_SELECTOR_STRING);
        if (matched) candidates.add(matched);
      }
      ancestor = ancestor.parentElement;
      depth++;
    }
  }
  if (KIMI_SCROLL_SELECTOR_STRING) {
    document.querySelectorAll(KIMI_SCROLL_SELECTOR_STRING).forEach((el) => candidates.add(el));
  }
  let best = null;
  let bestDelta = 0;
  for (const candidate of candidates) {
    if (!candidate || !candidate.isConnected) continue;
    const delta = candidate.scrollHeight - candidate.clientHeight;
    if (isScrollableCandidate(candidate) && delta >= bestDelta) { best = candidate; bestDelta = delta; }
  }
  if (best) { kimiScrollContainer = best; return best; }
  kimiScrollContainer = fallback;
  return fallback;
}

function isScrollableCandidate(el, minDelta = 80) {
  if (!el || !el.isConnected) return false;
  const delta = el.scrollHeight - el.clientHeight;
  if (delta > minDelta) return true;
  const style = window.getComputedStyle(el);
  const overflowY = style.overflowY || style.overflow || '';
  return /auto|scroll|overlay/i.test(overflowY) && delta > 10;
}

function gentlyNudgeKimiContainer(container) {
  if (!container || container === document.documentElement || container === document.body) return;
  const original = container.scrollTop;
  container.scrollTop = original + 1;
  container.scrollTop = original;
}

function smoothScrollToTarget(target, container, attempt = 0) {
  const maxAttempts = 2;
  const containerHeight = container.clientHeight || window.innerHeight;
  const currentScrollTop = container === document.documentElement
    ? (window.pageYOffset || document.documentElement.scrollTop)
    : container.scrollTop;
  const desired = computeTargetScrollTop(target, container, containerHeight);
  const start = currentScrollTop;
  const delta = desired - start;
  const absDelta = Math.abs(delta);
  if (absDelta < 1) return;

  const baseDuration = 320;
  const dynamicPart = Math.min(absDelta * 0.4, 580);
  const duration = attempt === 0 ? (baseDuration + dynamicPart) : 300;
  const startTime = performance.now();
  const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4);

  const step = (now) => {
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const eased = easeOutQuart(progress);
    const next = start + delta * eased;
    if (container === document.documentElement) window.scrollTo(0, next);
    else container.scrollTop = next;

    if (progress < 1) requestAnimationFrame(step);
    else if (attempt < maxAttempts && !isTargetCentered(target)) {
      requestAnimationFrame(() => smoothScrollToTarget(target, container, attempt + 1));
    }
  };
  requestAnimationFrame(step);
}

function computeTargetScrollTop(target, container, containerHeight) {
  const currentScrollTop = container === document.documentElement
    ? (window.pageYOffset || document.documentElement.scrollTop)
    : container.scrollTop;
  const targetRect = target.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  let elementTopInContent;
  if (target.offsetParent && container.contains(target.offsetParent)) {
    let offsetTop = target.offsetTop;
    let parent = target.offsetParent;
    while (parent && parent !== container && parent !== document.body) {
      offsetTop += parent.offsetTop;
      parent = parent.offsetParent;
    }
    elementTopInContent = offsetTop;
  } else {
    elementTopInContent = targetRect.top - containerRect.top + currentScrollTop;
  }
  const desiredCenterOffset = Math.max(0, elementTopInContent - (containerHeight * 0.15));
  const maxScroll = Math.max(0, container.scrollHeight - containerHeight);
  return Math.max(0, Math.min(desiredCenterOffset, maxScroll));
}

function isTargetCentered(target) {
  const rect = target.getBoundingClientRect();
  const viewportCenter = window.innerHeight / 2;
  const distance = Math.abs((rect.top + Math.min(rect.height, 140) / 2) - viewportCenter);
  return distance < 90;
}

function animateMessageHighlight(target) {
  if (!target) return;
  const existing = highlightCleanupMap.get(target);
  if (existing) {
    clearTimeout(existing.fadeTimeout);
    clearTimeout(existing.resetTimeout);
    existing.restore();
    highlightCleanupMap.delete(target);
  }

  const accentBg = 'rgba(232, 134, 74, 0.2)';
  const accentShadow = 'rgba(232, 134, 74, 0.3)';
  const accentOutline = 'rgba(232, 134, 74, 0.8)';

  const original = {
    backgroundColor: target.style.backgroundColor,
    boxShadow: target.style.boxShadow,
    borderRadius: target.style.borderRadius,
    outline: target.style.outline,
    outlineOffset: target.style.outlineOffset,
    transition: target.style.transition,
    willChange: target.style.willChange
  };

  const applyHighlight = () => {
    target.style.willChange = 'background-color, box-shadow, border-radius, outline';
    target.style.transition = 'background-color 0.35s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.35s cubic-bezier(0.16, 1, 0.3, 1), outline 0.35s cubic-bezier(0.16, 1, 0.3, 1)';
    target.style.backgroundColor = accentBg;
    target.style.boxShadow = `0 0 28px ${accentShadow}`;
    target.style.borderRadius = original.borderRadius || '16px';
    target.style.outline = `2px solid ${accentOutline}`;
    target.style.outlineOffset = '3px';
  };

  const fadeOut = () => {
    if (!target || !target.isConnected) return;
    target.style.transition = 'background-color 0.8s cubic-bezier(0.33, 1, 0.68, 1), box-shadow 0.8s cubic-bezier(0.33, 1, 0.68, 1), outline 0.8s cubic-bezier(0.33, 1, 0.68, 1)';
    target.style.backgroundColor = original.backgroundColor || '';
    target.style.boxShadow = original.boxShadow || '';
    target.style.outline = original.outline || '';
    target.style.outlineOffset = original.outlineOffset || '';
  };

  const resetHighlight = () => {
    if (!target || !target.isConnected) return;
    target.style.backgroundColor = original.backgroundColor || '';
    target.style.boxShadow = original.boxShadow || '';
    target.style.borderRadius = original.borderRadius || '';
    target.style.outline = original.outline || '';
    target.style.outlineOffset = original.outlineOffset || '';
    target.style.transition = original.transition || '';
    target.style.willChange = original.willChange || '';
    highlightCleanupMap.delete(target);
  };

  applyHighlight();
  const fadeTimeout = setTimeout(fadeOut, 600);
  const resetTimeout = setTimeout(resetHighlight, 1700);
  highlightCleanupMap.set(target, { fadeTimeout, resetTimeout, restore: resetHighlight });
}



/**
 * Re-renders the message list (user prompts only).
 */
function updateUI() {
  const badge = document.querySelector('#hopper-pill .hopper-badge');
  const countText = document.querySelector('.hopper-header-count');
  const messagesContainer = document.getElementById('hopper-messages');

  // Filter to USER messages only
  const userMessages = messages.filter(m => m.role === 'user');

  if (badge) {
    badge.textContent = userMessages.length;
    badge.style.display = userMessages.length > 0 ? 'flex' : 'none';
  }
  
  if (countText) {
    countText.textContent = `${userMessages.length} Prompts`;
  }

  if (userMessages.length === 0) {
    if (messagesContainer) {
      messagesContainer.innerHTML = '<div class="hopper-empty">No prompts yet</div>';
    }
    return;
  }

  const escapeHtml = (text) => {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  };

  if (messagesContainer) {
    messagesContainer.innerHTML = userMessages.map((msg, index) => {
      const content = escapeHtml(msg.content);
      return `
      <div class="hopper-message" data-id="${msg.id}">
        <div class="hopper-prompt-dot">${index + 1}</div>
        <div class="hopper-message-content">${content}</div>
      </div>
      `;
    }).join('');
  }

  highlightSidebarMessage(activeSidebarMessageId, { force: true });
}

function setupScrollSpy() { return; }

function teardownScrollSpy() {
  if (scrollSpyObserver) {
    scrollSpyObserver.disconnect();
    scrollSpyObserver = null;
  }
  highlightSidebarMessage(null, { force: true });
  activeSidebarMessageId = null;
}

function highlightSidebarMessage(id, options = {}) {
  const { force = false } = options;
  if (!force && id === activeSidebarMessageId) return;

  if (activeSidebarElement) {
    activeSidebarElement.classList.remove('hopper-message-active');
  }

  activeSidebarMessageId = id || null;
  activeSidebarElement = null;

  if (!id) return;
  const element = document.querySelector(`.hopper-message[data-id="${id}"]`);
  if (element) {
    element.classList.add('hopper-message-active');
    activeSidebarElement = element;
  }
}

// Start
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
