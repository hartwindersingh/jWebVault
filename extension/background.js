'use strict';

// Minimal SingleFile-compatible resource relay for jWebVault.
// Keeps the capture pipeline local; requests are made by the extension service worker.
const CHUNK_SIZE = 8 * 1024 * 1024;
let nextRuleId = 1000;

async function sendChunked(tabId, requestId, result) {
  const data = result.array || [];
  if (!data.length) {
    await chrome.tabs.sendMessage(tabId, {
      method: 'singlefile.fetchResponse', requestId,
      headers: result.headers || [], status: result.status || 0,
      error: result.error || 'Empty resource response', array: []
    });
    return;
  }
  const count = Math.ceil(data.length / CHUNK_SIZE);
  for (let index = 0; index < count; index++) {
    const truncated = count > 1;
    await chrome.tabs.sendMessage(tabId, {
      method: 'singlefile.fetchResponse',
      requestId,
      headers: result.headers || [],
      status: result.status || 200,
      truncated,
      finished: index === count - 1,
      array: data.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE)
    });
  }
}

async function fetchWithOptionalReferer(url, options, referer) {
  const init = { ...options, cache: options.cache || 'no-store' };
  delete init.referrer;
  let response = await fetch(url, init);

  // The optional referer retry mirrors the user-controlled behavior in SingleFile.
  // jWebVault does not alter Referer headers automatically.
  if (referer && [401, 403, 404].includes(response.status)) {
    const id = nextRuleId++;
    try {
      await chrome.declarativeNetRequest.updateSessionRules({
        addRules: [{
          id,
          priority: 1,
          action: {
            type: 'modifyHeaders',
            requestHeaders: [{ header: 'Referer', operation: 'set', value: referer }]
          },
          condition: {
            urlFilter: url,
            resourceTypes: ['xmlhttprequest']
          }
        }]
      });
      response = await fetch(url, init);
    } finally {
      await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [id] });
    }
  }
  return response;
}

async function relayFetch(message, sender) {
  const tabId = sender.tab && sender.tab.id;
  if (!Number.isInteger(tabId)) throw new Error('No source tab is available');
  try {
    const response = await fetchWithOptionalReferer(
      message.url,
      { cache: message.cache || 'no-store', headers: message.headers },
      message.referrer
    );
    const array = Array.from(new Uint8Array(await response.arrayBuffer()));
    await sendChunked(tabId, message.requestId, {
      status: response.status,
      headers: [...response.headers],
      array
    });
    return { ok: true };
  } catch (error) {
    await sendChunked(tabId, message.requestId, { error: error.message, array: [] });
    return { ok: false, error: error.message };
  }
}

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.method === 'singlefile.fetch') {
    return relayFetch(message, sender);
  }
  return undefined;
});
