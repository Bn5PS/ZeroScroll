/**
 * Background Service Worker
 *
 * Manages persistent storage coordination for the ZeroScroll extension.
 * Handles message passing between content scripts and chrome.storage API.
 */

chrome.runtime.onInstalled.addListener(() => {
  console.log('ZeroScroll installed');
});

/**
 * Message Handler
 *
 * Processes requests from content scripts for storage operations.
 * Supported message types:
 * - SAVE_MESSAGES: Persist detected messages to storage
 * - GET_MESSAGES: Retrieve stored messages
 */
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === 'SAVE_MESSAGES') {
    chrome.storage.local.set({ messages: request.messages }, () => {
      sendResponse({ success: true });
    });
    return true;
  }

  if (request.type === 'GET_MESSAGES') {
    chrome.storage.local.get(['messages'], (result) => {
      sendResponse({ messages: result.messages || [] });
    });
    return true;
  }
});

