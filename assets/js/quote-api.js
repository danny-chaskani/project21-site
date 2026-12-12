// The single connection point for sending a quote request or a contact message.
// Live site: POST to the Worker at api.project21.net, which emails the
// request and stores a copy. The destination address lives only there.
// Local preview: logs the payload and reports success; nothing is sent.

import { isLocalPreview } from './products.js';

const API = 'https://api.project21.net';

/** @returns {Promise<{ok: boolean, id?: string}>} */
export const submitQuote = (payload) => post('/quote', payload);

/** @returns {Promise<{ok: boolean, id?: string}>} */
export const submitContact = (payload) => post('/contact', payload);

async function post(path, payload) {
  if (isLocalPreview) {
    // Local-only test hook to exercise the failure path.
    if (window.__p21FailNextQuote) {
      window.__p21FailNextQuote = false;
      return { ok: false };
    }
    console.info(`[${path}] local preview, nothing was sent`, payload);
    return { ok: true };
  }

  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return { ok: false };
  const data = await res.json().catch(() => ({}));
  return { ok: data.ok === true, id: typeof data.id === 'string' ? data.id : undefined };
}
