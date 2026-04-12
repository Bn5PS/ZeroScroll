/**
 * Perplexity Platform Strategy
 *
 * Implements the HopperPlatform interface for Perplexity AI.
 * User queries use a distinctive "group/query" Tailwind class.
 * Answers follow each query in the thread flow.
 * Uses semantic/structural selectors for resilience against class-name churn.
 */
(function () {
  'use strict';

  window.HopperPlatform = window.HopperPlatform || {};

  window.HopperPlatform.perplexity = {
    name: 'Perplexity',
    hostnames: ['www.perplexity.ai', 'perplexity.ai'],

    /**
     * Determines if the current environment is the Perplexity platform.
     * @returns {boolean}
     */
    isActive: function () {
      return this.hostnames.some(host => window.location.hostname === host ||
        window.location.hostname.endsWith('.' + host));
    },

    /**
     * Scans the DOM to identify and parse chat messages.
     *
     * Strategy:
     * 1. User queries: Target div elements with class containing "group/query".
     *    These wrap user prompt text in Perplexity's thread view.
     * 2. Assistant answers: Identified structurally – the sibling/following
     *    content blocks after each query, using prose/markdown containers.
     * 3. Falls back to structural traversal if primary selectors miss.
     *
     * @returns {Array} Array of normalized message objects.
     */
    detectMessages: function () {
      try {
        const messages = [];
        let order = 0;
        const seen = new Set();

        // ─── USER QUERIES ───────────────────────────────────
        // Primary: The "group/query" class is a Tailwind group modifier
        // used by Perplexity to wrap the user's prompt bubble.
        const queryEls = document.querySelectorAll([
          'h1[class*="group/query"]',
          'div[class*="group/query"]',                       // Primary: Tailwind group
          'div[class*="query-text"]',                        // Fallback
          '[data-testid*="query"]',                          // data-testid if present
          '[data-testid*="user-message"]'                    // alt data-testid
        ].join(', '));

        queryEls.forEach((el) => {
          try {
            // Deduplicate by element reference
            if (seen.has(el)) return;

            // Extract text content, cleaning out buttons/icons
            const clone = el.cloneNode(true);
            clone.querySelectorAll(
              'button, svg, [class*="icon"], [class*="action"], [class*="toolbar"], [class*="copy"], [class*="share"]'
            ).forEach(child => child.remove());
            const content = clone.textContent.trim();

            if (!content || content.length < 1) return;
            seen.add(el);

            const contentHash = content.substring(0, 50).replace(/\s/g, '').substring(0, 20);
            const id = `msg-perplexity-user-${order}-${contentHash}`;

            messages.push({
              id,
              role: 'user',
              content: content.substring(0, 200),
              fullContent: content,
              element: el,
              timestamp: Date.now(),
              order: order++
            });
          } catch (err) {
            console.error('ZeroScroll [Perplexity]: Error processing query:', err);
          }
        });

        // ─── ASSISTANT ANSWERS ──────────────────────────────
        // Perplexity renders answers in prose/markdown containers
        // following the query in the DOM flow.
        const answerEls = document.querySelectorAll([
          '[class*="prose"]',                                // Markdown prose block
          '[class*="markdown"]',                             // Markdown container
          '[data-testid*="answer"]',                         // data-testid if present
          '[data-testid*="response"]'                        // alt data-testid
        ].join(', '));

        answerEls.forEach((el) => {
          try {
            if (seen.has(el)) return;

            // Skip elements that are nested inside another already-captured answer
            let dominated = false;
            for (const captured of seen) {
              if (captured !== el && captured.contains && captured.contains(el)) {
                dominated = true;
                break;
              }
            }
            if (dominated) return;

            // Also skip if this is inside a query element
            const isInsideQuery = el.closest('[class*="group/query"]');
            if (isInsideQuery) return;

            const clone = el.cloneNode(true);
            clone.querySelectorAll(
              'button, svg, [class*="icon"], [class*="action"], [class*="toolbar"], [class*="copy"], [class*="share"], [class*="citation"]'
            ).forEach(child => child.remove());
            const content = clone.textContent.trim();

            if (!content || content.length < 10) return;
            seen.add(el);

            const contentHash = content.substring(0, 50).replace(/\s/g, '').substring(0, 20);
            const id = `msg-perplexity-assistant-${order}-${contentHash}`;

            messages.push({
              id,
              role: 'assistant',
              content: content.substring(0, 200),
              fullContent: content,
              element: el,
              timestamp: Date.now(),
              order: order++
            });
          } catch (err) {
            console.error('ZeroScroll [Perplexity]: Error processing answer:', err);
          }
        });

        // ─── CHRONOLOGICAL SORTING ──────────────────────────
        messages.sort((a, b) => {
          if (a.element && b.element) {
            const pos = a.element.compareDocumentPosition(b.element);
            if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1;
            if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1;
          }
          return a.order - b.order;
        });

        messages.forEach((msg, idx) => {
          msg.order = idx;
        });

        return messages;
      } catch (error) {
        console.error('ZeroScroll [Perplexity]: Error detecting messages:', error);
        return [];
      }
    },

    /**
     * Returns the main scrollable container for Perplexity's thread view.
     */
    getContainer: function () {
      // Perplexity uses a main element or a scrollable div inside it
      return document.querySelector('main') ||
        document.querySelector('[class*="thread"]') ||
        document.querySelector('[class*="scroll"]') ||
        document.body;
    },

    /**
     * Returns CSS selectors used to identify message elements.
     */
    getMessageSelector: function () {
      return [
        'h1[class*="group/query"]',
        'div[class*="group/query"]',
        '[class*="prose"]',
        '[data-testid*="query"]',
        '[data-testid*="answer"]'
      ].join(', ');
    },

    /**
     * Checks if the platform is currently streaming a response.
     * Looks for loading spinners, skeleton elements, or streaming indicators.
     *
     * @returns {boolean}
     */
    isStreaming: function () {
      try {
        const indicators = document.querySelectorAll([
          '[class*="loading"]',
          '[class*="streaming"]',
          '[class*="skeleton"]',
          '[class*="animate-pulse"]',
          '[class*="animate-spin"]',
          '[aria-busy="true"]',
          '[class*="typing"]'
        ].join(', '));

        for (const el of indicators) {
          // Make sure the indicator is actually visible
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            return true;
          }
        }
        return false;
      } catch (error) {
        return false;
      }
    },

    /**
     * Returns the debounce time for DOM observation.
     */
    getDebounceTime: function () {
      return 400;
    },

    /**
     * Returns wait time after streaming detection.
     */
    getStreamingWaitTime: function () {
      return 2000;
    },

    /**
     * Normalizes the URL for conversation change detection.
     * Perplexity uses /search/{id} or /thread/{id} patterns.
     */
    normalizeUrl: function (url) {
      try {
        const u = new URL(url);
        // Match /search/{id} or /thread/{id} patterns
        const pathMatch = u.pathname.match(/\/(search|thread)\/([^\/]+)/);
        if (pathMatch) {
          return `/${pathMatch[1]}/${pathMatch[2]}`;
        }
        return u.pathname + (u.search || '');
      } catch {
        return url.split('#')[0].replace(/\/$/, '');
      }
    }
  };
})();
