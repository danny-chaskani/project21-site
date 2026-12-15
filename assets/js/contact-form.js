// Contact form. Validates on submit, sends through submitContact(), and on
// success shows a thank-you note in place of the form.
// Nothing typed here is stored in the browser or put in a URL.
import { validateContact, requestId } from './quote-validate.js';
import { submitContact } from './quote-api.js';

const form = document.getElementById('contact-form');
const submit = document.getElementById('c-submit');
const failed = document.getElementById('c-failed');
const sent = document.getElementById('c-sent');

const fields = {
  name: document.getElementById('c-name'),
  email: document.getElementById('c-email'),
  phone: document.getElementById('c-phone'),
  subject: document.getElementById('c-subject'),
  message: document.getElementById('c-message'),
  consent: document.getElementById('c-consent'),
};
const order = ['name', 'phone', 'email', 'subject', 'message', 'consent'];

function showError(key, message) {
  const input = fields[key];
  const err = document.getElementById(`${input.id}-err`);
  if (message) {
    // Phone examples stay one LTR run, never split or reordered.
    const text = document.createElement('span');
    text.append(...message.split(/(\d{3}-\d{7})/).map((part, i) => (i % 2
      ? Object.assign(document.createElement('span'), { className: 'ltr nowrap', textContent: part })
      : part)));
    err.replaceChildren(text);
    input.setAttribute('aria-invalid', 'true');
  } else {
    err.replaceChildren();
    input.removeAttribute('aria-invalid');
  }
}

for (const key of order) {
  fields[key].addEventListener(key === 'consent' || key === 'subject' ? 'change' : 'input', () => showError(key, ''));
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  failed.hidden = true;

  // Honeypot filled: a bot. Do not send anything.
  if (form.elements.company.value.trim() !== '') return;

  const check = validateContact({
    name: fields.name.value,
    email: fields.email.value,
    phone: fields.phone.value,
    subject: fields.subject.value,
    requireSubject: true,
    message: fields.message.value,
    consent: fields.consent.checked,
  });
  for (const key of order) showError(key, check.errors[key] || '');
  if (!check.ok) {
    fields[order.find((k) => check.errors[k])].focus();
    return;
  }

  const payload = {
    contact: { ...check.value, consent: true },
    company: form.elements.company.value,
    request: { id: requestId(new Date(), 'C'), sentAt: new Date().toISOString(), pageUrl: location.href },
  };

  submit.disabled = true;
  let result = { ok: false };
  try {
    result = await submitContact(payload);
  } catch {
    result = { ok: false };
  }
  submit.disabled = false;

  if (result.ok !== true) {
    // Everything typed stays as it is.
    failed.hidden = false;
    return;
  }

  document.getElementById('c-sent-id').textContent = result.id || payload.request.id;
  form.reset();
  form.hidden = true;
  sent.hidden = false;
  sent.focus();
});
