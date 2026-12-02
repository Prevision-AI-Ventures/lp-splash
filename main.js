(function () {
  const menu = document.querySelector('.menu-button');
  const nav = document.querySelector('#nav');
  function closeMenu() {
    nav.classList.remove('open');
    menu.setAttribute('aria-expanded', 'false');
    menu.textContent = 'Menu';
  }
  menu.addEventListener('click', function () {
    const open = nav.classList.toggle('open');
    menu.setAttribute('aria-expanded', String(open));
    menu.textContent = open ? 'Close' : 'Menu';
  });
  nav.querySelectorAll('a').forEach(a => a.addEventListener('click', closeMenu));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
  const type = document.querySelector('#review-type');
  document.querySelectorAll('[data-offering]').forEach(a => a.addEventListener('click', function () {
    if (type) type.value = a.dataset.offering;
    const ready = document.querySelector('#email-ready');
    if (ready) ready.hidden = true;
  }));
})();

// Legal request box: posts to the Precision Score endpoint (/request/legal). If the endpoint is
// unreachable or the forms are switched off, it falls back to a prepared email to info@legalprecision.ai.
(function () {
  var panel = document.getElementById('lp-request');
  var form = document.getElementById('inquiry-form');
  if (!panel || !form) return;
  var ENDPOINT = panel.getAttribute('data-endpoint');
  var CONFIG = panel.getAttribute('data-config');
  var errEl = document.getElementById('rq-error');
  var btn = document.getElementById('rq-submit');
  var ready = document.getElementById('email-ready');
  var MAX_FILES = 10, MAX_TOTAL = 20 * 1024 * 1024;
  var EXTS = ['pdf', 'docx', 'doc', 'xlsx', 'pptx', 'csv', 'txt', 'rtf', 'png', 'jpg', 'jpeg'];
  var HOSTS = ['dropbox.com', 'drive.google.com', '1drv.ms', 'box.com'];
  var mode = 'pending'; // 'upload' | 'mail'
  var widget = null;

  function setMode(m) {
    mode = m;
    var mail = m === 'mail';
    form.querySelector('.rq-upload').hidden = mail;
    document.getElementById('rq-mailnote').hidden = !mail;
    btn.textContent = mail ? 'Prepare email' : 'Send request';
  }

  function timeout(ms) { return new Promise(function (_, rej) { setTimeout(function () { rej(new Error('timeout')); }, ms); }); }

  Promise.race([fetch(CONFIG, { credentials: 'omit' }).then(function (r) { return r.json(); }), timeout(6000)])
    .then(function (cfg) {
      if (!cfg || !cfg.enabled) { setMode('mail'); return; }
      setMode('upload');
      if (cfg.turnstile_site_key) {
        var s = document.createElement('script');
        s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
        s.async = true;
        s.onload = function () {
          if (window.turnstile) widget = window.turnstile.render('#rq-turnstile', { sitekey: cfg.turnstile_site_key });
        };
        document.head.appendChild(s);
      }
    })
    .catch(function () { setMode('mail'); });

  function show(msg) { errEl.textContent = msg; errEl.hidden = !msg; if (msg) errEl.scrollIntoView({ block: 'nearest' }); }

  function val(n) { var el = form.elements[n]; return el ? String(el.value || '').trim() : ''; }

  // Referral: ?ref= (the parameter referral.js uses on legalprecision.ai) or ?rep= goes into the hidden
  // referral_source field and prefills "Referred by" when that field is empty.
  (function () {
    var q = new URLSearchParams(window.location.search);
    var code = String(q.get('ref') || q.get('rep') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
    if (!code) return;
    var h = document.getElementById('rq-ref-code'), v = document.getElementById('rq-referred');
    if (h) h.value = code;
    if (v && !v.value) v.value = code;
  })();

  // Court is required only for court-bound services. The server applies the same rule for source=legalprecision.
  var COURT_SERVICES = ['Whole-case review', 'Filing and appellate review', 'Hearing preparation and post-hearing review'];
  var court = document.getElementById('rq-court');
  var courtLabel = document.getElementById('rq-court-label');
  var service = document.getElementById('review-type');
  function syncCourt() {
    if (!court || !service) return;
    var need = COURT_SERVICES.indexOf(service.value) >= 0;
    court.required = need;
    if (need) court.setAttribute('aria-required', 'true'); else court.removeAttribute('aria-required');
    if (courtLabel) courtLabel.textContent = need ? 'Court *' : 'Court (optional)';
  }
  if (service) service.addEventListener('change', syncCourt);
  document.querySelectorAll('[data-offering]').forEach(function (a) { a.addEventListener('click', function () { setTimeout(syncCourt, 0); }); });
  syncCourt();

  function check(withFiles) {
    var req = form.querySelectorAll('[required]');
    for (var i = 0; i < req.length; i++) {
      var f = req[i];
      if (f.type === 'checkbox' && !withFiles) continue;
      var empty = f.type === 'checkbox' ? !f.checked : !String(f.value || '').trim();
      if (empty) {
        f.focus();
        if (f.type === 'checkbox') return 'Please tick the box to confirm you may share these documents.';
        var lab = form.querySelector('label[for="' + f.id + '"]');
        return 'Please fill in: ' + (lab ? lab.textContent.replace(/\s*\*\s*$/, '') : f.name) + '.';
      }
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val('email'))) return 'Please enter a valid email address.';
    if (!withFiles) return '';
    var link = val('link');
    if (link) {
      var ok = false;
      try { var u = new URL(link); var h = u.hostname.toLowerCase();
        ok = u.protocol === 'https:' && HOSTS.some(function (d) { return h === d || h.slice(-(d.length + 1)) === '.' + d; }); } catch (e) { ok = false; }
      if (!ok) return 'The file link must be an https link on dropbox.com, drive.google.com, 1drv.ms or box.com.';
    }
    var files = form.elements.attachments.files || [];
    if (files.length > MAX_FILES) return 'Too many files. You can attach up to 10 files.';
    var total = 0;
    for (var j = 0; j < files.length; j++) {
      total += files[j].size;
      if (EXTS.indexOf((files[j].name.split('.').pop() || '').toLowerCase()) < 0)
        return 'One of the files is a type we cannot accept. Allowed types: pdf, docx, doc, xlsx, pptx, csv, txt, rtf, png or jpg.';
    }
    if (total > MAX_TOTAL) return 'The files are too large together. The limit is 20 MB in total. For larger case files, share a Dropbox or Drive link.';
    return '';
  }

  function subject() {
    var clean = function (v, d) { v = (v || '').replace(/\|/g, '/').trim(); return v || d; };
    return 'LegalPrecision inquiry | ' + clean(val('review_service'), 'none') + ' | ' + clean(val('court'), 'none') +
      ' | Due ' + (val('deadline') || 'none') + ((val('referred_by') || val('referral_source')) ? ' | Ref' : '');
  }

  function prepareMail() {
    var counsel = form.elements.counsel;
    var body = 'Hello,\n\nReview service: ' + val('review_service') + '\nMy role: ' + val('role') +
      '\nName: ' + val('name') + '\nEmail: ' + val('email') + '\nPhone: ' + val('phone') +
      '\nRepresented by counsel: ' + (counsel.options[counsel.selectedIndex] || {}).text +
      '\nLaw firm: ' + val('law_firm') + '\nCourt: ' + (val('court') || 'none') + '\nCause or case number: ' + val('case_number') +
      '\nFiling type: ' + val('filing_type') + '\nDeadline: ' + (val('deadline') || 'none') +
      '\n\nWhat I want you to do:\n' + val('request') +
      ((val('referred_by') || val('referral_source')) ? '\n\nReferral\nReferred by: ' + val('referred_by') +
        '\nReferral code from link: ' + val('referral_source') : '') + '\n\nI have attached my documents. I have not included sealed material.';
    document.getElementById('email-link').href = 'mailto:info@legalprecision.ai?subject=' + encodeURIComponent(subject()) +
      '&body=' + encodeURIComponent(body);
    ready.hidden = false;
    ready.scrollIntoView({ block: 'nearest' });
  }

  form.addEventListener('change', function () { ready.hidden = true; });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var problem = check(mode === 'upload');
    if (problem) { show(problem); return; }
    show('');
    if (mode !== 'upload') { prepareMail(); return; }
    btn.disabled = true; btn.textContent = 'Sending...';
    fetch(ENDPOINT, { method: 'POST', body: new FormData(form), credentials: 'omit' })
      .then(function (r) { return r.json().catch(function () { return { ok: false }; }).then(function (j) { return { r: r, j: j }; }); })
      .then(function (x) {
        if (x.j && x.j.ok) { form.hidden = true; document.getElementById('rq-done').hidden = false; return; }
        if (x.r.status === 404 || x.r.status === 502 || x.r.status === 503) { setMode('mail'); }
        show((x.j && x.j.error) || 'We could not send your request just now. Please try again or email us.');
        if (window.turnstile && widget !== null) window.turnstile.reset(widget);
      })
      .catch(function () {
        setMode('mail');
        show('We could not reach the upload service. Use Prepare email to send your request from your email app.');
      })
      .then(function () { btn.disabled = false; btn.textContent = mode === 'mail' ? 'Prepare email' : 'Send request'; });
  });
})();

// AI in the Courts newsletter signup: prepares an email to us; nothing is stored on this site
(function () {
  var form = document.getElementById('newsletter-form');
  if (!form) return;
  var status = document.getElementById('signup-status');
  var consentText = document.getElementById('signup-consent-text').textContent.trim();
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    status.className = 'signup-status';
    var email = form.elements.email.value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      status.textContent = 'Please enter a valid email address.'; status.className = 'signup-status error'; form.elements.email.focus(); return;
    }
    if (!form.elements.consent.checked) {
      status.textContent = 'Please tick the box so we can email you.'; status.className = 'signup-status error'; form.elements.consent.focus(); return;
    }
    var body = 'Please add me to AI in the Courts.\n\nEmail: ' + email + '\n\nConsent: ' + consentText + '\n(Consent version aiic-v1-2026-11-21, legalprecision.ai)';
    location.href = 'mailto:info@legalprecision.ai?cc=precision-ai-ventures@proton.me&subject=' + encodeURIComponent('Sign me up: AI in the Courts') + '&body=' + encodeURIComponent(body);
    status.innerHTML = 'Your sign-up email is ready in your email app. Send it to finish. No email app? Write to <a href="mailto:info@legalprecision.ai?subject=Sign%20me%20up%3A%20AI%20in%20the%20Courts">info@legalprecision.ai</a> with the subject &ldquo;Sign me up&rdquo;.';
  });
})();
