// /check/ page: free online check form (FormSubmit AJAX), video sound toggle, sticky mobile bar.
(() => {
  'use strict';
  const track = (name, params) => window.therlyTrack?.(name, params);

  // Where the visit came from (?utm_source=facebook&utm_campaign=koala etc.).
  const qs = new URLSearchParams(location.search);
  let ref = '';
  try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch (_) {}
  const guess = /facebook|fb\./.test(ref) ? 'facebook' : /instagram/.test(ref) ? 'instagram' : ref;
  const source = qs.get('utm_source') || guess || 'direct';
  const sourceText = [source, qs.get('utm_medium'), qs.get('utm_campaign')].filter(Boolean).join(' / ');

  // Video: starts muted (browsers require it); one tap turns sound on and restarts it.
  const video = document.getElementById('koala');
  const snd = document.getElementById('snd');
  if (video && snd) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { video.removeAttribute('autoplay'); video.pause(); }
    snd.addEventListener('click', () => {
      const on = video.muted;
      video.muted = !on;
      if (on) { video.currentTime = 0; video.play().catch(() => {}); }
      snd.setAttribute('aria-pressed', String(on));
      snd.querySelector('span').textContent = on ? 'Sound on' : 'Tap for sound';
      if (on) track('check_video_sound', {source});
    });
  }

  // Sticky bar (phones): hide it while the form is on screen.
  const bar = document.getElementById('bar');
  const formSec = document.getElementById('form');
  if (bar && formSec && 'IntersectionObserver' in window) {
    new IntersectionObserver(([e]) => bar.classList.toggle('is-hidden', e.isIntersecting), {threshold: 0.15}).observe(formSec);
  }

  const form = document.getElementById('check-form');
  if (!form) return;
  const card = document.getElementById('check-card');
  const done = document.getElementById('check-done');
  const status = form.querySelector('.status');
  const submit = form.querySelector('[type=submit]');
  const label = submit.querySelector('.lbl');
  const endpoint = 'https://formsubmit.co/ajax/hello@therly.com.au';
  const openedAt = Date.now();
  form.elements.Source.value = sourceText;

  const required = [...form.querySelectorAll('[required]')];
  const email = form.elements.email;
  const checked = [...required, email];

  const errorEl = input => input.closest('.f, .consent')?.querySelector('.err');
  function validate(input) {
    let ok;
    if (input.type === 'checkbox') ok = input.checked;
    else if (!input.required && !input.value.trim()) ok = true; // optional and empty
    else ok = !!input.value.trim() && input.validity.valid;
    input.setAttribute('aria-invalid', String(!ok));
    const e = errorEl(input);
    if (e) e.textContent = ok ? '' : input.dataset.msg;
    return ok;
  }
  checked.forEach(input => {
    input.addEventListener(input.type === 'checkbox' ? 'change' : 'input', () => {
      if (input.getAttribute('aria-invalid') === 'true') validate(input);
    });
    if (input.type !== 'checkbox') input.addEventListener('blur', () => { if (input.value) validate(input); });
  });

  let started = false;
  form.addEventListener('focusin', () => {
    if (started) return;
    started = true;
    track('check_form_start', {source});
  });

  function setSending(on) {
    submit.disabled = on;
    submit.classList.toggle('is-sending', on);
    label.textContent = on ? 'Sending…' : 'Get my free check';
  }
  function fail(reason) {
    setSending(false);
    status.className = 'status is-error';
    status.innerHTML = 'Sorry, that didn’t go through. Please try again, or call or text <a href="tel:+61449938730">0449 938 730</a>.';
    track('check_submit_error', {reason, source});
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    status.textContent = ''; status.className = 'status';

    const results = checked.map(validate);
    if (results.includes(false)) {
      const bad = checked[results.indexOf(false)];
      bad.focus({preventScroll: true});
      bad.closest('.f, .consent').scrollIntoView({behavior: 'smooth', block: 'center'});
      return;
    }
    // Spam guards: honeypot filled, or a form completed faster than a human can.
    if (form.elements._honey.value || Date.now() - openedAt < 2500) {
      card.classList.add('is-done');
      return;
    }

    const body = {};
    for (const [key, value] of new FormData(form)) {
      if (key === '_next') continue;
      body[key] = body[key] ? body[key] + ', ' + value : value;
    }
    if (body.email) body._replyto = body.email;
    // Put the sales answer in the email subject so it's visible at a glance.
    if (body['Sales right now']) body._subject = 'New FREE CHECK (' + body['Sales right now'] + ') — Therly Studio';

    // FormSubmit can take a long time to answer (88 s seen on 2026-12-22). Send it as a
    // plain form post (no CORS preflight) with keepalive, so it still goes through if the
    // visitor leaves, and show the thank-you after a few seconds instead of an error.
    const params = new URLSearchParams();
    // FormSubmit turns spaces in field names into "_"; a non-breaking space keeps "Full name" readable.
    for (const [key, value] of Object.entries(body)) params.append(key.replace(/ /g, '\u00a0'), value);
    const lead = {source, offer: 'free_check', sales: body['Sales right now'] || ''};
    let settled = false;
    const showDone = () => {
      if (settled) return;
      settled = true;
      card.classList.add('is-done');
      done.focus({preventScroll: true});
      card.scrollIntoView({behavior: 'smooth', block: 'start'});
      track('generate_lead', lead);
    };
    const failOnce = reason => {
      if (settled) return track('check_submit_error', {reason: 'late_' + reason, source});
      settled = true;
      clearTimeout(soft);
      fail(reason);
    };

    setSending(true);
    const soft = setTimeout(showDone, 8000);
    try {
      const send = () => fetch(endpoint, {method: 'POST', headers: {Accept: 'application/json'}, body: params, keepalive: true});
      let res = await send();
      if (res.status >= 500) res = await send(); // FormSubmit sometimes fails once; try again
      const json = await res.json().catch(() => ({}));
      if (!res.ok || String(json.success) !== 'true') return failOnce(json.message || 'http_' + res.status);
      clearTimeout(soft);
      showDone();
    } catch (err) {
      failOnce('network');
    }
  });
})();
