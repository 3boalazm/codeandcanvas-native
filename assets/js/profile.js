/* Code & Canvas — company profile interactions (/profile/).
   A paged deck: one chapter per page, prev/next bar, chapter rail, keys and
   swipe, deep links (#chapter, #case-<id>). Case studies open in a reader
   only when clicked. Also: language toggle (?lang=ar|en, real RTL),
   capability tabs, approach stepper, galleries, lightbox, work filter, print.
   Without JS the page is a normal scrolling document. No dependencies. */
(() => {
  const html = document.documentElement;
  html.classList.add('js');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const isRTL = () => html.dir === 'rtl';
  const isAR = () => html.lang === 'ar';

  /* ---------- language ---------- */
  const setAlts = (lang) => $$('[data-alt-ar]').forEach((el) => {
    if (!el.dataset.altEn) el.dataset.altEn = el.alt;
    el.alt = lang === 'ar' ? el.dataset.altAr : el.dataset.altEn;
  });
  const setLang = (lang, push) => {
    html.lang = lang; html.dir = lang === 'ar' ? 'rtl' : 'ltr'; html.dataset.lang = lang;
    document.title = lang === 'ar' ? 'الملف التعريفي والأعمال المختارة · كود آند كانفاس' : 'Company Profile & Selected Work · Code & Canvas';
    setAlts(lang);
    try { localStorage.setItem('cc-profile-lang', lang); } catch (e) { /* private mode */ }
    if (push) { const u = new URL(location.href); u.searchParams.set('lang', lang); history.replaceState(history.state, '', u); }
    updateNav();
  };

  /* ---------- deck ---------- */
  const chapters = $$('[data-chapter]');
  const ids = chapters.map((c) => c.id);
  const links = new Map($$('.rail a').map((a) => [a.dataset.ch, a]));
  const rail = $('#rail');
  const bar = $('.progress');
  const prevBtn = $('.deck-nav [data-step="-1"]');
  const nextBtn = $('.deck-nav [data-step="1"]');
  const label = (id) => { const a = links.get(id); return a ? $(isAR() ? '.rl .l-ar' : '.rl .l-en', a)?.textContent || '' : ''; };
  let current = -1;

  function reveal(slide) {
    $$('.reveal, .manifesto li', slide).forEach((el, i) => { el.style.setProperty('--i', Math.min(i, 8)); el.classList.add('in'); });
  }
  function updateNav() {
    if (current < 0) return;
    $('.dn-n').textContent = String(current).padStart(2, '0');
    $('.dn-label').textContent = label(ids[current]);
    prevBtn.disabled = current === 0;
    nextBtn.disabled = current === chapters.length - 1;
    const nl = $('.dn-next-label');
    if (nl) nl.innerHTML = current < chapters.length - 1
      ? `<span class="l-en" lang="en">Next · ${label(ids[current + 1]).replace(/</g, '')}</span><span class="l-ar" lang="ar">التالي · ${label(ids[current + 1]).replace(/</g, '')}</span>`
      : '';
    bar?.style.setProperty('--p', (current / (chapters.length - 1)).toFixed(4));
  }
  function show(i, { focus = false, hash = true } = {}) {
    i = Math.max(0, Math.min(chapters.length - 1, i));
    if (i === current) return;
    chapters.forEach((c, j) => {
      c.classList.toggle('is-active', j === i);
      c.classList.toggle('is-past', j < i);
      c.setAttribute('aria-hidden', j === i ? 'false' : 'true');
      c.inert = j !== i;
      if (j === i) c.tabIndex = 0; else c.removeAttribute('tabindex');
    });
    current = i;
    const slide = chapters[i];
    slide.scrollTop = 0;
    reveal(slide);
    links.forEach((a) => { a.classList.remove('is-on'); a.removeAttribute('aria-current'); });
    const a = links.get(ids[i]);
    if (a) { a.classList.add('is-on'); a.setAttribute('aria-current', 'page'); a.scrollIntoView({ block: 'nearest' }); }
    updateNav();
    if (hash) history.replaceState(history.state, '', '#' + ids[i]);
    if (focus) { const h = $('h1, h2', slide); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
    closeRail();
  }
  const step = (d) => show(current + d, { focus: false });
  prevBtn?.addEventListener('click', () => step(-1));
  nextBtn?.addEventListener('click', () => step(1));

  /* mobile chapter sheet */
  const toggle = $('[data-rail-toggle]');
  function closeRail() { rail?.classList.remove('is-open'); toggle?.setAttribute('aria-expanded', 'false'); }
  toggle?.addEventListener('click', () => {
    if (!matchMedia('(max-width: 760px)').matches) return;
    const open = !rail.classList.contains('is-open');
    rail.classList.toggle('is-open', open); toggle.setAttribute('aria-expanded', open);
  });

  /* ---------- case reader ---------- */
  const view = $('#case-view');
  const cases = $$('.cv-scroll .case');
  const caseIds = cases.map((c) => c.id.replace(/^case-/, ''));
  let caseIdx = -1;
  let opener = null;
  function openCase(id, { push = true } = {}) {
    const i = caseIds.indexOf(id);
    if (i < 0 || !view) return;
    if (!view.classList.contains('is-open')) opener = document.activeElement;
    caseIdx = i;
    cases.forEach((c, j) => c.classList.toggle('is-on', j === i));
    $('.cv-n', view).textContent = String(i + 1).padStart(2, '0');
    $('.cv-scroll', view).scrollTop = 0;
    view.classList.add('is-open');
    view.setAttribute('aria-hidden', 'false');
    $('main').inert = true;
    const url = '#case-' + id;
    if (push && location.hash !== url) history.pushState({ case: id }, '', url);
    else history.replaceState({ case: id }, '', url);
    $('.cv-back', view).focus({ preventScroll: true });
  }
  function closeCase({ fromPop = false } = {}) {
    if (!view?.classList.contains('is-open')) return;
    view.classList.remove('is-open');
    view.setAttribute('aria-hidden', 'true');
    $('main').inert = false;
    if (!fromPop) {
      if (history.state && history.state.case) history.back();
      else { history.replaceState(null, '', '#' + ids[current]); }
    }
    (opener && document.contains(opener) ? opener : $('#work h2'))?.focus?.({ preventScroll: true });
  }
  if (view) {
    view.setAttribute('aria-hidden', 'true');
    $('.cv-scroll', view).tabIndex = 0;
    $('[data-cv-close]', view).addEventListener('click', () => closeCase());
    $$('[data-cv-step]', view).forEach((b) => b.addEventListener('click', () => {
      const n = (caseIdx + Number(b.dataset.cvStep) + cases.length) % cases.length;
      openCase(caseIds[n], { push: false });
    }));
  }

  /* ---------- routing ---------- */
  function route(hash, { push = false } = {}) {
    const h = decodeURIComponent((hash || '').replace(/^#/, ''));
    if (h.startsWith('case-')) {
      if (current < 0) show(ids.indexOf('work'), { hash: false });
      openCase(h.slice(5), { push });
      return true;
    }
    if (view?.classList.contains('is-open')) closeCase({ fromPop: true });
    const i = ids.indexOf(h);
    if (i >= 0) { show(i, { focus: current >= 0 }); return true; }
    return false;
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const h = a.getAttribute('href');
    if (h === '#') return;
    if (route(h, { push: true })) e.preventDefault();
  });
  addEventListener('popstate', () => { if (!route(location.hash)) closeCase({ fromPop: true }); });

  /* ---------- keyboard + swipe ---------- */
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (/input|textarea|select/i.test(t.tagName) || t.closest?.('[role="tablist"], .phase-rail, .scr-tabs, .filters')) return;
    if ($('.lightbox')?.open) return;
    const k = e.key;
    let d = 0;
    if (k === 'ArrowRight') d = isRTL() ? -1 : 1;
    if (k === 'ArrowLeft') d = isRTL() ? 1 : -1;
    if (view?.classList.contains('is-open')) {
      if (k === 'Escape') { e.preventDefault(); closeCase(); return; }
      if (d) { e.preventDefault(); openCase(caseIds[(caseIdx + d + cases.length) % cases.length], { push: false }); }
      return;
    }
    if (k === 'Escape') closeRail();
    if (k === 'PageDown' || k === 'j' || k === 'J') d = 1;
    if (k === 'PageUp' || k === 'k' || k === 'K') d = -1;
    if (k === 'Home' && !t.closest('.chapter')) { e.preventDefault(); show(0); return; }
    if (!d) return;
    e.preventDefault(); step(d);
  });
  let tx = 0, ty = 0, tt = 0;
  addEventListener('touchstart', (e) => { const p = e.touches[0]; tx = p.clientX; ty = p.clientY; tt = Date.now(); }, { passive: true });
  addEventListener('touchend', (e) => {
    const p = e.changedTouches[0]; const dx = p.clientX - tx; const dy = p.clientY - ty;
    if (Date.now() - tt > 700 || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    if (e.target.closest('.scr-tabs, .filters, .cap-tabs, .lightbox, .rail')) return;
    const d = (dx < 0 ? 1 : -1) * (isRTL() ? -1 : 1);
    if (view?.classList.contains('is-open')) openCase(caseIds[(caseIdx + d + cases.length) % cases.length], { push: false });
    else step(d);
  }, { passive: true });

  /* ---------- language toggle ---------- */
  $('[data-lang-toggle]')?.addEventListener('click', () => setLang(isAR() ? 'en' : 'ar', true));

  /* ---------- capability tabs (WAI-ARIA tabs) ---------- */
  const tabs = $$('.cap-tab');
  const select = (t, focus) => {
    tabs.forEach((x) => {
      const on = x === t;
      x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1;
      $('#' + x.getAttribute('aria-controls')).hidden = !on;
    });
    if (focus) t.focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => select(t));
    t.addEventListener('keydown', (e) => {
      const map = { ArrowDown: 1, ArrowUp: -1, ArrowRight: isRTL() ? -1 : 1, ArrowLeft: isRTL() ? 1 : -1 };
      if (e.key in map) { e.preventDefault(); select(tabs[(i + map[e.key] + tabs.length) % tabs.length], true); }
      if (e.key === 'Home') { e.preventDefault(); select(tabs[0], true); }
      if (e.key === 'End') { e.preventDefault(); select(tabs[tabs.length - 1], true); }
    });
  });

  /* ---------- approach stepper ---------- */
  const phases = $$('.phase');
  const track = $('.phase-track');
  phases.forEach((p) => p.addEventListener('click', () => {
    const i = p.dataset.i;
    phases.forEach((x) => x.setAttribute('aria-pressed', x === p));
    $$('.phase-panel').forEach((x) => x.classList.toggle('is-on', x.dataset.i === i));
    track?.style.setProperty('--step', i);
  }));

  /* ---------- case galleries ---------- */
  $$('[data-gallery]').forEach((g) => {
    const btns = $$('.scr-tab', g);
    const showScr = (i) => {
      btns.forEach((b) => b.setAttribute('aria-pressed', b.dataset.i === i));
      $$('.scr-img, .scr-note', g).forEach((x) => x.classList.toggle('is-on', x.dataset.i === i));
    };
    btns.forEach((b) => b.addEventListener('click', () => showScr(b.dataset.i)));
    if (btns.length < 2) $('.scr-tabs', g)?.setAttribute('hidden', '');
  });

  /* ---------- lightbox ---------- */
  const lb = $('.lightbox');
  const openLb = (img) => {
    if (!lb?.showModal || !img) return;
    const big = $('img', lb); big.src = img.currentSrc || img.src; big.alt = img.alt;
    lb.showModal();
  };
  $$('[data-gallery]').forEach((g) => {
    const cur = () => $('.scr-img.is-on', g);
    $('.browser-view', g)?.addEventListener('click', () => openLb(cur()));
    $('[data-zoom]', g)?.addEventListener('click', () => openLb(cur()));
  });
  lb?.addEventListener('click', (e) => { if (e.target === lb || e.target.closest('.lb-close')) lb.close(); });

  /* ---------- index filter ---------- */
  const filters = $$('.filter');
  filters.forEach((f) => f.addEventListener('click', () => {
    const k = f.dataset.f;
    filters.forEach((x) => x.setAttribute('aria-pressed', x === f));
    $$('.card').forEach((c) => { c.hidden = k !== 'all' && c.dataset.cat !== k; });
  }));

  /* ---------- broken screenshot fallback ---------- */
  $$('.scr-img, .card-img img, .wcard-img img').forEach((img) => img.addEventListener('error', () => {
    img.closest('.card-img, .browser-view, .wcard-img')?.classList.add('is-missing');
    img.style.visibility = 'hidden';
  }, { once: true }));

  /* ---------- print: every page and every case ---------- */
  const beforePrint = () => {
    $$('.reveal, .manifesto li').forEach((el) => el.classList.add('in'));
    $$('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; });
    chapters.forEach((c) => { c.inert = false; });
  };
  addEventListener('beforeprint', beforePrint);
  addEventListener('afterprint', () => chapters.forEach((c, j) => { c.inert = j !== current; }));
  $('[data-print]')?.addEventListener('click', () => { beforePrint(); setTimeout(() => print(), 500); });

  /* ---------- boot ---------- */
  setAlts(isAR() ? 'ar' : 'en');
  if (!route(location.hash)) show(0, { hash: false });
  updateNav();
})();
