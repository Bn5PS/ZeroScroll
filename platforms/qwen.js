/**
 * Qwen Platform Strategy
 *
 * Implements the HopperPlatform interface for Alibaba Cloud's Qwen.
 * Updated for Qwen's new DOM structure using qwen-chat-message-* classes and IDs.
 * Uses cascading selector strategies for content extraction.
 */
(function () {
  'use strict';

  window.HopperPlatform = window.HopperPlatform || {};

  window.HopperPlatform.qwen = {
    name: 'Qwen',
    hostnames: ['chat.qwen.ai', 'qwen.ai'],

    /**
     * Determines if the current environment is the Qwen platform.
     * @returns {boolean} True if the hostname includes Qwen domains.
     */
    isActive: function () {
      return this.hostnames.some(host => window.location.hostname.includes(host));
    },

    /**
     * Scans the DOM to identify and parse chat messages.
     *
     * Strategy (updated for new Qwen DOM):
     * 1. Collects all message elements via class "qwen-chat-message".
     * 2. Classifies role using class signatures:
     *    - "qwen-chat-message-user" for user messages
     *    - "qwen-chat-message-assistant" for assistant messages
     * 3. Extracts user content from nested containers:
     *    chat-user-message-container-wrapper > ... > p.user-message-content
     * 4. Sorts messages by DOM position to ensure chronological order.
     *
     * @returns {Array} Array of normalized message objects.
     */
    detectMessages: function () {
      try {
        const messages = [];
        let order = 0;
        const seen = new Set();

        // Primary strategy: New Qwen DOM with qwen-chat-message class
        let allMessages = document.querySelectorAll('div.qwen-chat-message');

        // Fallback: Try legacy selectors if new ones find nothing
        if (allMessages.length === 0) {
          allMessages = document.querySelectorAll('div[id^="message-"]');
        }

        // Additional fallback: Try ID-based selectors for new format
        if (allMessages.length === 0) {
          allMessages = document.querySelectorAll(
            'div[id^="qwen-chat-message-user-"], div[id^="qwen-chat-message-assistant-"]'
          );
        }

        allMessages.forEach((msgEl, idx) => {
          try {
            // Generate a unique key from id or index
            const msgId = msgEl.id || `qwen-msg-${idx}`;
            if (seen.has(msgId)) {
              return;
            }

            // Role Classification: Check new class-based structure first
            const isUserMessage =
              msgEl.classList.contains('qwen-chat-message-user') ||
              msgEl.classList.contains('user-message') ||
              (msgEl.id && msgEl.id.startsWith('qwen-chat-message-user-'));

            const isAssistantMessage =
              msgEl.classList.contains('qwen-chat-message-assistant') ||
              msgEl.classList.contains('response-meesage-container') ||
              msgEl.classList.contains('response-message-container') ||
              (msgEl.id && msgEl.id.startsWith('qwen-chat-message-assistant-'));

            // If it's a generic qwen-chat-message without specific role class,
            // try to infer from children
            if (!isUserMessage && !isAssistantMessage) {
              const hasUserContent = msgEl.querySelector(
                '.chat-user-message-container-wrapper, .chat-user-message, .user-message-content'
              );
              const hasAssistantContent = msgEl.querySelector(
                '.message-hoc-container, .response-message-body, .markdown-content-container'
              );
              if (!hasUserContent && !hasAssistantContent) {
                return;
              }
              // If we still can't determine, skip
              if (!hasUserContent && !hasAssistantContent) return;
            }

            seen.add(msgId);

            let role, content;

            if (isUserMessage || msgEl.querySelector('.chat-user-message-container-wrapper, .chat-user-message')) {
              role = 'user';

              // New DOM: p.user-message-content inside nested chat-user-message containers
              let contentEl = msgEl.querySelector(
                'p.user-message-content.whitespace-pre-wrap'
              );
              if (!contentEl) {
                contentEl = msgEl.querySelector('p.user-message-content');
              }
              if (!contentEl) {
                contentEl = msgEl.querySelector('[class*="user-message-content"]');
              }
              // Try the chunked-text-renderer-root container
              if (!contentEl) {
                contentEl = msgEl.querySelector('.chunked-text-renderer-root p');
              }
              // Try chat-user-message div
              if (!contentEl) {
                const chatUserMsg = msgEl.querySelector('.chat-user-message');
                if (chatUserMsg) {
                  const clone = chatUserMsg.cloneNode(true);
                  clone.querySelectorAll(
                    'button, svg, .message-footer, [class*="button"], [class*="footer"], [class*="action"]'
                  ).forEach(el => el.remove());
                  content = clone.textContent.trim();
                }
              }
              // Legacy: user-message-text-content
              if (!contentEl && !content) {
                const textContainer = msgEl.querySelector('.user-message-text-content');
                if (textContainer) {
                  const clone = textContainer.cloneNode(true);
                  clone.querySelectorAll(
                    'button, svg, .message-footer, [class*="button"], [class*="footer"]'
                  ).forEach(el => el.remove());
                  content = clone.textContent.trim();
                }
              }
              // Last resort fallback
              if (!contentEl && !content) {
                const clone = msgEl.cloneNode(true);
                clone.querySelectorAll(
                  'button, svg, .message-footer, [class*="button"], [class*="footer"], [class*="action"], .message-hoc-container'
                ).forEach(el => el.remove());
                content = clone.textContent.trim();
              }

              if (contentEl && !content) {
                content = contentEl.textContent.trim();
              }
            } else {
              role = 'assistant';
              // Assistant Content Extraction
              let contentContainer = msgEl.querySelector(
                '.message-hoc-container'
              );
              if (!contentContainer) {
                contentContainer = msgEl.querySelector(
                  '#response-content-container.markdown-content-container'
                );
              }
              if (!contentContainer) {
                contentContainer = msgEl.querySelector(
                  '.markdown-content-container.markdown-prose'
                );
              }
              if (!contentContainer) {
                contentContainer = msgEl.querySelector(
                  '.text-response-render-container'
                );
              }
              if (!contentContainer) {
                contentContainer = msgEl.querySelector(
                  '.markdown-content-container'
                );
              }
              if (!contentContainer) {
                contentContainer = msgEl.querySelector('.response-message-body');
              }

              if (contentContainer) {
                const clone = contentContainer.cloneNode(true);
                clone.querySelectorAll(
                  'button, svg, .message-footer, [class*="button"], [class*="footer"], [class*="action"]'
                ).forEach(el => el.remove());
                content = clone.textContent.trim();
              } else {
                // Last resort: Extract from entire message element
                const clone = msgEl.cloneNode(true);
                clone.querySelectorAll(
                  'button, svg, .message-footer, [class*="button"], [class*="footer"], [class*="action"]'
                ).forEach(el => el.remove());
                content = clone.textContent.trim();
              }
            }

            if (!content || content.length < 1) {
              return;
            }

            const contentHash = content.substring(0, 50).replace(/\s/g, '').substring(0, 20);
            const id = `msg-qwen-${role}-${order}-${contentHash}`;

            messages.push({
              id,
              role,
              content: content.substring(0, 200),
              fullContent: content,
              element: msgEl,
              timestamp: Date.now(),
              order: order++
            });
          } catch (err) {
            console.error('ZeroScroll [Qwen]: Error processing message:', err);
          }
        });

        // Chronological Sorting: Sort by DOM position
        messages.sort((a, b) => {
          const aPos = a.element.compareDocumentPosition(b.element);
          return aPos & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
        });

        // Reassign order based on sorted position
        messages.forEach((msg, idx) => {
          msg.order = idx;
        });

        return messages;
      } catch (error) {
        console.error('ZeroScroll [Qwen]: Error detecting messages:', error);
        return [];
      }
    },

    /**
     * Returns the main scrollable container for the chat interface.
     */
    getContainer: function () {
      return document.querySelector('.chat-layout-input-container')?.parentElement ||
        document.querySelector('.chat-messages-container') ||
        document.querySelector('[class*="chat-messages"]') ||
        document.querySelector('main') ||
        document.body;
    },

    /**
     * Returns the CSS selectors used to identify message elements.
     */
    getMessageSelector: function () {
      return [
        'div.qwen-chat-message-user',
        'div.qwen-chat-message-assistant',
        'div.qwen-chat-message',
        'div[id^="qwen-chat-message-user-"]',
        'div[id^="qwen-chat-message-assistant-"]',
        // Legacy selectors as fallback
        'div.user-message[id^="message-"]',
        'div[id^="message-"][class*="response-meesage-container"]'
      ].join(', ');
    },

    /**
     * Checks if the platform is currently in a streaming state.
     * Monitors for loading or streaming indicators.
     *
     * @returns {boolean} True if active streaming is detected.
     */
    isStreaming: function () {
      try {
        // Check new structure: assistant messages with loading indicators
        const assistantMessages = document.querySelectorAll(
          'div.qwen-chat-message-assistant, div[id^="qwen-chat-message-assistant-"]'
        );
        for (const msg of assistantMessages) {
          const hasLoading = msg.querySelector(
            '[class*="loading"], [class*="streaming"], [aria-busy="true"], .page-loading'
          );
          if (hasLoading) {
            return true;
          }
        }

        // Legacy check
        const legacyAssistant = document.querySelectorAll(
          'div[id^="message-"][class*="response-meesage-container"]'
        );
        for (const msg of legacyAssistant) {
          const hasLoading = msg.querySelector(
            '[class*="loading"], [class*="streaming"], [aria-busy="true"]'
          );
          if (hasLoading) {
            return true;
          }
        }

        // Check global loading indicator
        const pageLoading = document.querySelector('.page-loading.page-loading-absolute');
        if (pageLoading && pageLoading.getAttribute('aria-hidden') !== 'true') {
          return true;
        }

        return false;
      } catch (error) {
        return false;
      }
    },

    /**
     * Returns the debounce time for DOM observation (400ms).
     */
    getDebounceTime: function () {
      return 400;
    },

    /**
     * Returns the wait time after initial detection (1500ms).
     */
    getStreamingWaitTime: function () {
      return 1500;
    },

    /**
     * Normalizes the current URL to detect conversation context switches.
     * Extracts conversation ID from path pattern /c/{id}.
     */
    normalizeUrl: function (url) {
      try {
        const u = new URL(url);
        const pathMatch = u.pathname.match(/\/c\/([^\/]+)/);
        if (pathMatch) {
          return `/c/${pathMatch[1]}`;
        }
        return u.pathname + (u.search || '');
      } catch {
        return url.split('#')[0].replace(/\/$/, '');
      }
    }
  };
})();
