/**
 * ChatGPT Platform Strategy
 *
 * Implements the HopperPlatform interface for OpenAI's ChatGPT.
 * Encapsulates all platform-specific DOM selectors and parsing logic.
 * Execution is isolated to prevent side effects on other platforms.
 */
(function () {
  'use strict';

  // Export platform API
  window.HopperPlatform = window.HopperPlatform || {};

  function getTranscriptRoot() {
    return document.querySelector('#thread') ||
      document.querySelector('main') ||
      document.body;
  }

  /**
   * Pull visible message text from a message node (handles newer ChatGPT DOM).
   */
  function extractMessageContent(el) {
    if (!el) return '';

    const tryText = (node) => (node && node.textContent ? node.textContent.trim() : '');

    const selectors = [
      '[data-message-content]',
      '.prose',
      '.whitespace-pre-wrap',
      '.markdown',
      '.text-base',
      '[class*="message"]'
    ];

    for (let i = 0; i < selectors.length; i++) {
      const found = el.querySelector(selectors[i]);
      const t = tryText(found);
      if (t.length > 0) return t;
    }

    const clone = el.cloneNode(true);
    clone.querySelectorAll('button, svg, [role="toolbar"], [data-testid="copy-turn-action-button"]').forEach((n) => n.remove());
    const fallback = tryText(clone);
    if (fallback.length > 0) return fallback;

    return tryText(el);
  }

  function collectMessageElements(root) {
    let nodes = Array.from(root.querySelectorAll('[data-message-author-role]'));

    if (nodes.length === 0 && document.querySelector('#thread')) {
      const articles = document.querySelectorAll('#thread article');
      const fromArticles = [];
      articles.forEach((art) => {
        const inner = art.querySelector('[data-message-author-role]');
        if (inner) {
          fromArticles.push(inner);
        } else {
          const role = art.getAttribute('data-message-author-role');
          if (role) fromArticles.push(art);
        }
      });
      if (fromArticles.length > 0) {
        nodes = fromArticles;
      }
    }

    if (nodes.length === 0) {
      nodes = Array.from(document.querySelectorAll('[data-message-author-role]'));
    }

    return nodes;
  }

  window.HopperPlatform.chatgpt = {
    name: 'ChatGPT',
    hostnames: ['chat.openai.com', 'chatgpt.com'],

    /**
     * Determines if the current environment is the ChatGPT platform.
     * @returns {boolean} True if the hostname matches ChatGPT domains.
     */
    isActive: function () {
      return this.hostnames.includes(window.location.hostname);
    },

    /**
     * Scans the DOM to identify and parse chat messages.
     *
     * Strategies:
     * 1. Locates the transcript root (#thread, main, or body).
     * 2. Iterates through nodes with 'data-message-author-role' (with article fallback).
     * 3. Extracts text via [data-message-content], .prose, legacy classes, then safe clone fallback.
     *
     * @returns {Array} Array of normalized message objects.
     */
    detectMessages: function () {
      try {
        const root = getTranscriptRoot();
        if (!root) {
          return [];
        }

        const messageElements = collectMessageElements(root);
        const newMessages = [];

        messageElements.forEach((el, index) => {
          const roleAttr = el.getAttribute('data-message-author-role');
          if (!roleAttr) return;

          const role = roleAttr;

          let content = extractMessageContent(el);
          content = content.replace(/\s+/g, ' ').trim();

          if (!content || content.length < 1) {
            return;
          }

          const contentHash = content.substring(0, 50).replace(/\s/g, '').substring(0, 20);
          const id = `msg-chatgpt-${role}-${index}-${contentHash}`;

          newMessages.push({
            id,
            role: role,
            content: content.substring(0, 200),
            fullContent: content,
            element: el,
            timestamp: Date.now()
          });
        });

        return newMessages;
      } catch (error) {
        console.error('ZeroScroll [ChatGPT]: Error detecting messages:', error);
        return [];
      }
    },

    /**
     * Returns the main scrollable container for the chat interface.
     */
    getContainer: function () {
      const thread = document.querySelector('#thread');
      if (thread && thread.isConnected) {
        return thread;
      }
      return document.querySelector('main') || document.body;
    },

    /**
     * Returns the CSS selector used to identify individual message elements.
     */
    getMessageSelector: function () {
      return '#thread [data-message-author-role], main [data-message-author-role], [data-message-author-role]';
    },

    /**
     * Normalizes the current URL to detect conversation context switches.
     *
     * @param {string} url - The raw URL to normalize.
     * @returns {string} The normalized path and search query.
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
