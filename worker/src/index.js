// Project21 form endpoint (Cloudflare Worker).
// POST /quote: validate again, rate-limit, store a copy in D1, email the
// request to the verified destination address (secret QUOTE_TO_EMAIL).
// POST /contact: the same for a contact-page message (table contact_messages).
// The quote request carries a delivery choice (shipping); requests from the
// previous site version without it are still accepted.
// Confirmation email to the customer: sent with Resend when the secret
// RESEND_API_KEY is set (see worker/SETUP.md). Without it, nothing is sent to
// the customer and everything else works as before. A failed confirmation
// never fails the request; its status is logged.
import { validateCustomer, validateContact, validateShipping, requestId, NOTES_MAX } from '../../assets/js/quote-validate.js';

const ID_RE = /^P21-Q-\d{6}-[A-Z0-9]{4}$/;
const CONTACT_ID_RE = /^P21-C-\d{6}-[A-Z0-9]{4}$/;
const MAX_BODY = 20_000;

function cors(origin, env) {
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim());
  return allowed.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' }
    : null;
}

const json = (body, status, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers } });

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function cleanItems(raw) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 50) return null;
  const items = [];
  for (const i of raw) {
    const qty = Number(i?.qty);
    if (typeof i?.id !== 'string' || typeof i?.sku !== 'string' || typeof i?.name !== 'string') return null;
    if (!Number.isInteger(qty) || qty < 1 || qty > 20) return null;
    items.push({ id: i.id.slice(0, 100), sku: i.sku.slice(0, 100), name: i.name.slice(0, 100), qty });
  }
  return items;
}

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function buildEmail(q) {
  const { id, sentAt, pageUrl } = q.request;
  const c = q.customer;
  const when = new Date(sentAt || Date.now()).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' });
  const ship = q.shipping;
  const shipText = !ship ? '-' : ship.method === 'pickup' ? 'איסוף עצמי' : `משלוח עד הבית: ${ship.street}, ${ship.city} ${ship.zip}`;

  const text = [
    `בקשת הצעת מחיר ${id}`, `נשלחה: ${when}`, '',
    `שם: ${c.name}`, `מייל: ${c.email}`, `טלפון: ${c.phone}`, `משלוח: ${shipText}`, '',
    'פריטים:',
    ...q.items.map((i) => `- ${i.name} | ${i.sku} | כמות ${i.qty}`),
    '', `הערות: ${c.notes || '-'}`, '', `עמוד: ${pageUrl}`,
  ].join('\n');

  const td = 'padding:8px;border-bottom:1px solid #D2CEC5;text-align:right;vertical-align:top';
  const html = `<!doctype html><html lang="he" dir="rtl"><body style="margin:0;padding:24px;background:#F7F5F0;color:#55534F;font-family:Arial,sans-serif;font-size:15px;line-height:1.6">
<div style="max-width:640px;margin:0 auto;background:#F0EDE5;border:1px solid #D2CEC5;padding:24px">
<h1 style="font-size:22px;font-weight:normal;margin:0 0 4px">בקשת הצעת מחיר <span dir="ltr">${esc(id)}</span></h1>
<p style="margin:0 0 20px;color:#6A665F">${esc(when)}</p>
<h2 style="font-size:16px;margin:0 0 6px">פרטי הלקוח</h2>
<p style="margin:0 0 20px">${esc(c.name)}<br>
<a href="mailto:${esc(c.email)}" style="color:#55534F" dir="ltr">${esc(c.email)}</a><br>
<a href="tel:${esc(c.phone)}" style="color:#55534F" dir="ltr">${esc(c.phone)}</a></p>
<h2 style="font-size:16px;margin:0 0 6px">משלוח</h2>
<p style="margin:0 0 20px">${esc(shipText)}</p>
<h2 style="font-size:16px;margin:0 0 6px">פריטים</h2>
<table style="width:100%;border-collapse:collapse;margin:0 0 20px">
<tr><th style="${td}">שם</th><th style="${td}">מק"ט</th><th style="${td}">כמות</th></tr>
${q.items.map((i) => `<tr><td style="${td}" dir="ltr">${esc(i.name)}</td><td style="${td};font-family:monospace" dir="ltr">${esc(i.sku)}</td><td style="${td}">${i.qty}</td></tr>`).join('')}
</table>
<h2 style="font-size:16px;margin:0 0 6px">הערות</h2>
<p style="margin:0 0 20px;white-space:pre-wrap">${esc(c.notes || '-')}</p>
<p style="margin:0;color:#6A665F;font-size:13px" dir="ltr">${esc(pageUrl)}</p>
</div></body></html>`;

  return { subject: `בקשת הצעת מחיר ${id} | ${c.name}`, text, html };
}

function buildContactEmail(m) {
  const { id, sentAt, pageUrl } = m.request;
  const c = m.contact;
  const when = new Date(sentAt || Date.now()).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem' });

  const text = [
    `פנייה מהאתר ${id}`, `נשלחה: ${when}`, '',
    `שם: ${c.name}`, `מייל: ${c.email}`, `טלפון: ${c.phone || '-'}`, `נושא: ${c.subject || '-'}`, '',
    'הודעה:', c.message, '', `עמוד: ${pageUrl}`,
  ].join('\n');

  const html = `<!doctype html><html lang="he" dir="rtl"><body style="margin:0;padding:24px;background:#F7F5F0;color:#55534F;font-family:Arial,sans-serif;font-size:15px;line-height:1.6">
<div style="max-width:640px;margin:0 auto;background:#F0EDE5;border:1px solid #D2CEC5;padding:24px">
<h1 style="font-size:22px;font-weight:normal;margin:0 0 4px">פנייה מהאתר <span dir="ltr">${esc(id)}</span></h1>
<p style="margin:0 0 20px;color:#6A665F">${esc(when)}</p>
<h2 style="font-size:16px;margin:0 0 6px">פרטי הפונה</h2>
<p style="margin:0 0 20px">${esc(c.name)}<br>
<a href="mailto:${esc(c.email)}" style="color:#55534F" dir="ltr">${esc(c.email)}</a>${c.phone ? `<br>
<a href="tel:${esc(c.phone)}" style="color:#55534F" dir="ltr">${esc(c.phone)}</a>` : ''}</p>
<h2 style="font-size:16px;margin:0 0 6px">נושא</h2>
<p style="margin:0 0 20px">${esc(c.subject || '-')}</p>
<h2 style="font-size:16px;margin:0 0 6px">הודעה</h2>
<p style="margin:0 0 20px;white-space:pre-wrap">${esc(c.message)}</p>
<p style="margin:0;color:#6A665F;font-size:13px" dir="ltr">${esc(pageUrl)}</p>
</div></body></html>`;

  return { subject: `פנייה מהאתר ${id} | ${c.subject ? `${c.subject} | ` : ''}${c.name}`, text, html };
}

// ---------- Customer confirmation (Resend) ----------

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || '';

function confirmShell(title, bodyHtml) {
  return `<!doctype html><html lang="he" dir="rtl"><body style="margin:0;padding:24px;background:#F7F5F0;color:#55534F;font-family:Arial,sans-serif;font-size:15px;line-height:1.6">
<div style="max-width:560px;margin:0 auto;background:#F0EDE5;border:1px solid #D2CEC5;padding:24px">
<h1 style="font-size:20px;font-weight:normal;margin:0 0 16px">${title}</h1>
${bodyHtml}
<p style="margin:24px 0 0;color:#6A665F;font-size:13px">Project21 · <a href="https://project21.net" style="color:#55534F">project21.net</a></p>
</div></body></html>`;
}

function buildQuoteConfirmation(q) {
  const { id } = q.request;
  const c = q.customer;
  const hi = firstName(c.name);
  const ship = q.shipping;
  const shipText = !ship ? '' : ship.method === 'pickup' ? 'איסוף עצמי' : `משלוח ל${ship.street}, ${ship.city}`;
  const text = [
    `שלום ${hi},`, '',
    `קיבלנו את בקשת הצעת המחיר שלך (${id}), ונחזור אליך בהקדם עם הצעה.`, '',
    'מה ביקשת:',
    ...q.items.map((i) => `- ${i.name} | כמות ${i.qty}`),
    ...(shipText ? ['', `קבלה: ${shipText}`] : []),
    '', 'אפשר להשיב למייל הזה אם רוצים להוסיף משהו.', '', 'Project21',
  ].join('\n');
  const html = confirmShell(`קיבלנו את הבקשה שלך <span dir="ltr">${esc(id)}</span>`, `
<p style="margin:0 0 16px">שלום ${esc(hi)},<br>קיבלנו את בקשת הצעת המחיר שלך, ונחזור אליך בהקדם עם הצעה.</p>
<ul style="margin:0 0 16px;padding-inline-start:20px">${q.items.map((i) => `<li><span dir="ltr">${esc(i.name)}</span> · כמות ${i.qty}</li>`).join('')}</ul>
${shipText ? `<p style="margin:0 0 16px">קבלה: ${esc(shipText)}</p>` : ''}
<p style="margin:0">אפשר להשיב למייל הזה אם רוצים להוסיף משהו.</p>`);
  return { subject: `קיבלנו את הבקשה שלך ${id} | Project21`, text, html };
}

function buildContactConfirmation(m) {
  const { id } = m.request;
  const c = m.contact;
  const hi = firstName(c.name);
  const text = [
    `שלום ${hi},`, '',
    `קיבלנו את הפנייה שלך (${id}${c.subject ? `, ${c.subject}` : ''}), ונחזור אליך בהקדם.`, '',
    'Project21',
  ].join('\n');
  const html = confirmShell(`קיבלנו את הפנייה שלך <span dir="ltr">${esc(id)}</span>`, `
<p style="margin:0">שלום ${esc(hi)},<br>קיבלנו את הפנייה שלך${c.subject ? ` בנושא ${esc(c.subject)}` : ''}, ונחזור אליך בהקדם.</p>`);
  return { subject: `קיבלנו את הפנייה שלך ${id} | Project21`, text, html };
}

/** Sends with the Resend API. Returns 'sent', 'skipped' (no key) or 'failed'. */
async function sendConfirmation(env, to, mail, tag) {
  if (!env.RESEND_API_KEY) return 'skipped';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: env.CONFIRM_FROM || 'Project21 <info@project21.net>',
        to: [to],
        reply_to: env.CONFIRM_REPLY_TO || 'info@project21.net',
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      }),
    });
    if (!res.ok) {
      console.log('confirmation failed', tag, res.status, (await res.text()).slice(0, 200));
      return 'failed';
    }
    return 'sent';
  } catch (e) {
    console.log('confirmation failed', tag, e.message);
    return 'failed';
  }
}

async function readBody(request, headers) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return { error: json({ ok: false }, 413, headers) };
  try { return { body: JSON.parse(raw) }; } catch { return { error: json({ ok: false }, 400, headers) }; }
}

async function handleContact(request, env, headers) {
  const { body, error } = await readBody(request, headers);
  if (error) return error;

  // Honeypot: pretend success, store and send nothing.
  if (String(body.company ?? '').trim() !== '') return json({ ok: true }, 200, headers);

  const check = validateContact({ ...body.contact, consent: body.contact?.consent === true });
  if (!check.ok) return json({ ok: false, errors: check.errors }, 422, headers);

  const ip = request.headers.get('CF-Connecting-IP') || '';
  const ipHash = await sha256(`p21:${ip}`);
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM contact_messages WHERE ip_hash = ? AND created_at > ?')
    .bind(ipHash, since).first();
  if (n >= Number(env.RATE_LIMIT_PER_HOUR || 5)) return json({ ok: false }, 429, headers);

  let id = CONTACT_ID_RE.test(body.request?.id) ? body.request.id : requestId(new Date(), 'C');
  const sentAt = typeof body.request?.sentAt === 'string' ? body.request.sentAt.slice(0, 40) : null;
  const pageUrl = typeof body.request?.pageUrl === 'string' ? body.request.pageUrl.slice(0, 300) : '';

  // Store first, so a failed email never loses the message.
  const insert = (rid) => env.DB.prepare(
    `INSERT INTO contact_messages (id, created_at, sent_at, name, email, phone, message, page_url, ip_hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(rid, new Date().toISOString(), sentAt, check.value.name, check.value.email, check.value.phone,
    check.value.subject ? `נושא: ${check.value.subject}\n\n${check.value.message}` : check.value.message, pageUrl, ipHash).run();
  try {
    await insert(id);
  } catch {
    id = requestId(new Date(), 'C');
    await insert(id);
  }

  const mail = buildContactEmail({ contact: check.value, request: { id, sentAt, pageUrl } });
  try {
    await env.EMAIL.send({
      to: env.QUOTE_TO_EMAIL,
      from: env.CONTACT_FROM || env.QUOTE_FROM,
      replyTo: check.value.email,
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });
    await env.DB.prepare("UPDATE contact_messages SET email_status = 'sent' WHERE id = ?").bind(id).run();
  } catch (e) {
    await env.DB.prepare("UPDATE contact_messages SET email_status = 'failed', email_error = ? WHERE id = ?")
      .bind(`${e.code || ''} ${e.message || ''}`.slice(0, 300), id).run();
    console.log('contact email failed', id, e.code, e.message);
  }

  await sendConfirmation(env, check.value.email,
    buildContactConfirmation({ contact: check.value, request: { id } }), id);

  return json({ ok: true, id }, 200, headers);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const headers = cors(request.headers.get('Origin') || '', env);

    if (url.pathname !== '/quote' && url.pathname !== '/contact') return new Response('Not found', { status: 404 });
    if (request.method === 'OPTIONS') return new Response(null, { status: headers ? 204 : 403, headers: headers || {} });
    if (request.method !== 'POST') return json({ ok: false }, 405, headers || {});
    if (!headers) return json({ ok: false }, 403);

    if (url.pathname === '/contact') return handleContact(request, env, headers);

    const { body, error } = await readBody(request, headers);
    if (error) return error;

    // Honeypot: pretend success, store and send nothing.
    if (String(body.company ?? '').trim() !== '') return json({ ok: true }, 200, headers);

    const check = validateCustomer({ ...body.customer, consent: body.customer?.consent === true });
    const items = cleanItems(body.items);
    // Delivery choice; requests from the previous site version have none.
    const ship = body.shipping ? validateShipping(body.shipping) : { ok: true, errors: {}, value: null };
    if (!check.ok || !items || !ship.ok) return json({ ok: false, errors: { ...check.errors, ...ship.errors } }, 422, headers);
    check.value.notes = check.value.notes.slice(0, NOTES_MAX);

    // Rate limit per hashed IP.
    const ip = request.headers.get('CF-Connecting-IP') || '';
    const ipHash = await sha256(`p21:${ip}`);
    const since = new Date(Date.now() - 3600_000).toISOString();
    const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM quote_requests WHERE ip_hash = ? AND created_at > ?')
      .bind(ipHash, since).first();
    if (n >= Number(env.RATE_LIMIT_PER_HOUR || 5)) return json({ ok: false }, 429, headers);

    let id = ID_RE.test(body.request?.id) ? body.request.id : requestId();
    const sentAt = typeof body.request?.sentAt === 'string' ? body.request.sentAt.slice(0, 40) : null;
    const pageUrl = typeof body.request?.pageUrl === 'string' ? body.request.pageUrl.slice(0, 300) : '';

    // Store first, so a failed email never loses the request.
    const insert = (rid) => env.DB.prepare(
      `INSERT INTO quote_requests (id, created_at, sent_at, name, email, phone, notes, items_json, page_url, ip_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(rid, new Date().toISOString(), sentAt, check.value.name, check.value.email, check.value.phone,
      check.value.notes, JSON.stringify(ship.value ? { items, shipping: ship.value } : items), pageUrl, ipHash).run();
    try {
      await insert(id);
    } catch {
      id = requestId();
      await insert(id);
    }

    const q = { customer: check.value, items, shipping: ship.value, request: { id, sentAt, pageUrl } };
    const mail = buildEmail(q);
    try {
      await env.EMAIL.send({
        to: env.QUOTE_TO_EMAIL,
        from: env.QUOTE_FROM,
        replyTo: check.value.email,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
      });
      await env.DB.prepare("UPDATE quote_requests SET email_status = 'sent' WHERE id = ?").bind(id).run();
    } catch (e) {
      await env.DB.prepare("UPDATE quote_requests SET email_status = 'failed', email_error = ? WHERE id = ?")
        .bind(`${e.code || ''} ${e.message || ''}`.slice(0, 300), id).run();
      console.log('email failed', id, e.code, e.message);
    }

    // The request is stored either way; the customer gets the confirmation.
    await sendConfirmation(env, check.value.email, buildQuoteConfirmation(q), id);
    return json({ ok: true, id }, 200, headers);
  },
};
