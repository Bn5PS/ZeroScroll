/**
 * Gemini Platform Strategy
 *
 * Implements the HopperPlatform interface for Google Gemini.
 * Handles custom elements (user-query-content, response-container) and streaming states.
 * Uses stable IDs and element normalization to maintain message consistency across DOM updates.
 */
(function () {
  'use strict';

  // Export platform API
  window.HopperPlatform = window.HopperPlatform || {};

  const USER_ROOT_SELECTORS = [
    'user-query-content',
    'user-query',
    '.user-query-bubble-with-background',
    '.user-query-container',
    '[class*="user-query-bubble"]',
    '[class*="UserQuery"]',
    '[data-turn-role="user"]',
    '[message-type="USER"]'
  ];

  const ASSISTANT_ROOT_SELECTORS = [
    'model-response',
    'response-container',
    'div.response-container',
    '[class*="model-response"]',
    '[data-turn-role="model"]',
    '[message-type="MODEL"]'
  ];

  window.HopperPlatform.gemini = {
    name: 'Gemini',
    hostnames: ['gemini.google.com'],

    /**
     * Determines if the current environment is the Gemini platform.
     * @returns {boolean} True if the hostname matches Gemini domains.
     */
    isActive: function () {
      return this.hostnames.includes(window.location.hostname);
    },

    /**
     * Scans the DOM to identify and parse chat messages.
     *
     * @returns {Array} Array of normalized message objects.
     */
    detectMessages: function () {
      try {
        const container = document.querySelector('main') ||
          document.querySelector('[class*="conversation-container"]') ||
          document.querySelector('[class*="chat-app"]') ||
          document.querySelector('[class*="chat"]') ||
          document.querySelector('[class*="conversation"]') ||
          document.querySelector('response-container')?.parentElement ||
          document.body;

        if (!container) {
          return [];
        }

        const newMessages = [];
        const seen = new Set();
        const emittedTurnSignatures = new Set();
        let order = 0;

        const isStreaming = (element, role) => {
          if (!element) return false;
          const busyEl = element.closest('[aria-busy="true"]') || element.querySelector('[aria-busy="true"]');
          if (busyEl) return true;
          const ariaLive = element.getAttribute('aria-live');
          if (ariaLive && ariaLive.toLowerCase() === 'polite' && element.getAttribute('aria-busy') === 'true') {
            return true;
          }
          if (role === 'assistant') {
            const text = element.textContent?.trim().toLowerCase() || '';
            if (text.length <= 80 && (text.includes('thinking') || text.includes('preparing'))) {
              return true;
            }
          }
          return false;
        };

        const getStableId = (el, role, fallbackHash) => {
          if (!el) return `msg-gemini-${role}-${fallbackHash}`;
          const existing = el.getAttribute('data-hopper-id');
          if (existing) return existing;

          const domId = el.getAttribute('data-message-id') || el.getAttribute('id') || el.getAttribute('data-node-id');
          const newId = domId ? `msg-gemini-${role}-${domId}` : `msg-gemini-${role}-${fallbackHash}`;
          el.setAttribute('data-hopper-id', newId);
          return newId;
        };

        const normalizeNode = (node) => {
          if (!node) return null;
          const userSel = '.user-query-container, user-query-content, user-query, [class*="user-query-bubble"], [class*="UserQuery"], [data-turn-role="user"], [message-type="USER"]';
          const userWrapper = node.closest(userSel);
          if (userWrapper) return userWrapper;

          const asstSel = 'model-response, response-container, div.response-container, [class*="model-response"], [data-turn-role="model"], [message-type="MODEL"]';
          const responseWrapper = node.closest(asstSel);
          if (responseWrapper) return responseWrapper;

          return node;
        };

        const isHidden = (el) => {
          if (!el) return true;
          if (el.hasAttribute('hidden')) return true;
          const ariaHidden = el.getAttribute('aria-hidden');
          if (ariaHidden && ariaHidden.toLowerCase() === 'true') return true;
          const style = window.getComputedStyle ? window.getComputedStyle(el) : null;
          if (style && (style.display === 'none' || style.visibility === 'hidden')) return true;
          return false;
        };

        const isUserRoot = (el) => {
          if (!el || !el.matches) return false;
          return el.matches(
            'user-query-content, user-query, .user-query-container, .user-query-bubble-with-background, [class*="user-query-bubble"], [class*="UserQuery"], [data-turn-role="user"], [message-type="USER"]'
          );
        };

        const stripUserPrefix = (text) => {
          if (!text) return '';
          return text
            .replace(/^\s*you\s+said\s*[:,-]?\s*/i, '')
            .replace(/^\s*you\s+said[’']?s?\s*[:,-]?\s*/i, '')
            .trim();
        };

        const extractUserText = (el) => {
          const userInnerSelectors = [
            '.query-text',
            '.query-content',
            '[class*="query-text"]',
            '[class*="query-content"]',
            'rich-text',
            '[class*="rich-text"]',
            'user-query-content',
            '.markdown-main-panel',
            '.markdown'
          ];
          for (let i = 0; i < userInnerSelectors.length; i++) {
            const inner = el.querySelector(userInnerSelectors[i]);
            if (inner && inner.textContent && inner.textContent.trim().length > 0) {
              return stripUserPrefix(inner.textContent.trim());
            }
          }
          return '';
        };

        const extractAssistantText = (el) => {
          const textEl = el.querySelector('.markdown, .markdown-main-panel') ||
            el.querySelector('[class*="text"]') ||
            el.querySelector('[class*="content"]') ||
            el.querySelector('p') ||
            el.querySelector('div[role="text"]') ||
            el;

          if (textEl) {
            const clone = textEl.cloneNode(true);
            clone.querySelectorAll('button, svg, cite-chip, inline-copy-host, response-actions-bar').forEach((n) => n.remove());
            return (clone.textContent || '').trim();
          }
          return '';
        };

        const handleNode = (node, roleHint) => {
          if (!node) return;
          const el = normalizeNode(node);
          if (!el || seen.has(el)) return;
          if (isHidden(el)) return;

          let role = roleHint || 'assistant';

          if (isUserRoot(el)) {
            role = 'user';
          }

          if (el.matches('response-container, div.response-container, model-response, [class*="model-response"], [data-turn-role="model"], [message-type="MODEL"]')) {
            role = 'assistant';
          }

          if (el.querySelector('[class*="user"]') ||
            el.querySelector('[class*="User"]') ||
            el.getAttribute('data-role') === 'user' ||
            el.getAttribute('data-message-role') === 'user' ||
            el.getAttribute('data-turn-role') === 'user' ||
            el.getAttribute('message-type') === 'USER' ||
            el.classList.toString().toLowerCase().includes('user-query')) {
            role = 'user';
          }

          if (el.querySelector('[class*="model"]') ||
            el.querySelector('[class*="assistant"]') ||
            el.querySelector('[class*="Assistant"]') ||
            el.getAttribute('data-role') === 'assistant' ||
            el.getAttribute('data-message-role') === 'model' ||
            el.getAttribute('data-turn-role') === 'model' ||
            el.getAttribute('message-type') === 'MODEL' ||
            el.classList.toString().toLowerCase().includes('model-response')) {
            role = 'assistant';
          }

          let content = role === 'user' ? extractUserText(el) : extractAssistantText(el);

          if (!content || content.length < 1) {
            const clone = el.cloneNode(true);
            clone.querySelectorAll('button, svg, cite-chip, inline-copy-host, response-actions-bar').forEach((n) => n.remove());
            content = (clone.textContent || '').replace(/\s+/g, ' ').trim();
          } else {
            content = content.replace(/\s+/g, ' ').trim();
          }

          if (role === 'user') {
            content = stripUserPrefix(content);
          }

          if (role === 'assistant' && isStreaming(el, role)) {
            return;
          }

          if (!content || content.length < 1) {
            return;
          }

          // Extra in-platform guard: Gemini DOM can surface multiple matching
          // nodes for the same logical turn across wrapper variants.
          const domFingerprint = el.getAttribute('data-message-id') ||
            el.getAttribute('id') ||
            el.getAttribute('data-node-id') ||
            '';
          const contentFingerprint = content.toLowerCase().substring(0, 180);
          const turnSignature = `${role}|${domFingerprint}|${contentFingerprint}`;
          if (emittedTurnSignatures.has(turnSignature)) {
            return;
          }
          emittedTurnSignatures.add(turnSignature);

          const contentHash = content.substring(0, 80).replace(/\s/g, '').substring(0, 30) || `${Date.now()}`;
          const id = getStableId(el, role, `${order}-${contentHash}`);

          seen.add(el);

          newMessages.push({
            id,
            role: role,
            content: content.substring(0, 200),
            fullContent: content,
            element: el,
            timestamp: Date.now(),
            order: order++
          });
        };

        const collectBySelectors = (selectors) => {
          const list = [];
          selectors.forEach((sel) => {
            try {
              container.querySelectorAll(sel).forEach((n) => list.push(n));
            } catch (e) {
              /* invalid selector in older engines */
            }
          });
          return list;
        };

        let userBlocks = collectBySelectors(USER_ROOT_SELECTORS);

        if (userBlocks.length === 0) {
          userBlocks = Array.from(container.querySelectorAll('.user-query-container.user-query-bubble'));
        }

        let assistantBlocks = collectBySelectors(ASSISTANT_ROOT_SELECTORS);

        const messageElements = [...userBlocks, ...assistantBlocks];

        messageElements.sort((a, b) => {
          if (a === b) return 0;
          return (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) ? -1 : 1;
        });

        messageElements.forEach((el) => {
          const hint = isUserRoot(el) ? 'user' : 'assistant';
          handleNode(el, hint);
        });

        return newMessages;
      } catch (error) {
        console.error('ZeroScroll [Gemini]: Error detecting messages:', error);
        return [];
      }
    },

    /**
     * Returns the main scrollable container for the chat interface.
     */
    getContainer: function () {
      return document.querySelector('main') ||
        document.querySelector('[class*="conversation-container"]') ||
        document.querySelector('[class*="chat-app"]') ||
        document.querySelector('[class*="chat"]') ||
        document.querySelector('[class*="conversation"]') ||
        document.querySelector('response-container')?.parentElement ||
        document.body;
    },

    /**
     * Returns the CSS selectors used to identify message elements.
     */
    getMessageSelector: function () {
      return USER_ROOT_SELECTORS.concat(ASSISTANT_ROOT_SELECTORS).join(', ') +
        ', [data-message-id], [class*="message"], [class*="Message"], .query-content';
    },

    /**
     * Normalizes the current URL to detect conversation context switches.
     */
    normalizeUrl: function (url) {
      try {
        const u = new URL(url);
        return u.pathname + (u.search || '');
      } catch {
        return url.split('#')[0].replace(/\/$/, '');
      }
    }
  };
})();
