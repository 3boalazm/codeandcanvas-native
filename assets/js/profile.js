/* Code & Canvas — company profile interactions (/profile/).
   Language toggle (?lang=ar|en, real RTL), chapter rail scrollspy, keyboard
   chapter navigation, capability tabs, approach stepper, case galleries,
   lightbox, work filter, reveal-on-scroll, print. No dependencies. */
(() => {
  const html = document.documentElement;
  html.classList.add('js');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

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
    if (push) {
      const u = new URL(location.href); u.searchParams.set('lang', lang);
      history.replaceState(null, '', u);
    }
  };
  setLang(html.lang === 'ar' ? 'ar' : 'en', false);
  $('[data-lang-toggle]')?.addEventListener('click', () => {
    const y = scrollY / Math.max(1, document.body.scrollHeight);
    setLang(html.lang === 'ar' ? 'en' : 'ar', true);
    requestAnimationFrame(() => scrollTo({ top: y * document.body.scrollHeight, behavior: 'instant' }));
  });

  /* ---------- reveal ---------- */
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); }
  }), { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  $$('.reveal, .manifesto li').forEach((el) => io.observe(el));

  /* ---------- chapters: scrollspy, progress, keyboard ---------- */
  const chapters = $$('[data-chapter]');
  const links = new Map($$('.rail a').map((a) => [a.dataset.ch, a]));
  const hudN = $('.hud-n');
  const bar = $('.progress');
  let current = 0;
  const spy = new IntersectionObserver((es) => {
    es.forEach((e) => {
      if (!e.isIntersecting) return;
      current = chapters.indexOf(e.target);
      links.forEach((a) => a.classList.remove('is-on'));
      const a = links.get(e.target.id);
      if (a) { a.classList.add('is-on'); a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
      if (hudN) hudN.textContent = String(current).padStart(2, '0');
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  chapters.forEach((c) => spy.observe(c));
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    bar?.style.setProperty('--p', max > 0 ? (scrollY / max).toFixed(4) : 0);
  };
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  const go = (i) => {
    const c = chapters[Math.max(0, Math.min(chapters.length - 1, i))];
    c?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  };
  addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (/input|textarea|select/i.test(e.target.tagName) || e.target.closest?.('[role="tablist"], .phase-rail, .scr-tabs, dialog')) return;
    const rtl = html.dir === 'rtl';
    const k = e.key;
    let d = 0;
    if (k === 'j' || k === 'J' || k === 'PageDown') d = 1;
    if (k === 'k' || k === 'K' || k === 'PageUp') d = -1;
    if (k === 'ArrowRight') d = rtl ? -1 : 1;
    if (k === 'ArrowLeft') d = rtl ? 1 : -1;
    if (!d) return;
    e.preventDefault(); go(current + d);
  });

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
      const rtl = html.dir === 'rtl';
      const map = { ArrowDown: 1, ArrowUp: -1, ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 };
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
    const show = (i) => {
      btns.forEach((b) => b.setAttribute('aria-pressed', b.dataset.i === i));
      $$('.scr-img, .scr-note', g).forEach((x) => x.classList.toggle('is-on', x.dataset.i === i));
    };
    btns.forEach((b) => b.addEventListener('click', () => show(b.dataset.i)));
    if (btns.length < 2) $('.scr-tabs', g)?.setAttribute('hidden', '');
  });

  /* ---------- lightbox ---------- */
  const lb = $('.lightbox');
  const open = (img) => {
    if (!lb?.showModal) return;
    const big = $('img', lb); big.src = img.currentSrc || img.src; big.alt = img.alt;
    lb.showModal();
  };
  $$('[data-gallery]').forEach((g) => {
    const cur = () => $('.scr-img.is-on', g);
    $('.browser-view', g)?.addEventListener('click', () => open(cur()));
    $('[data-zoom]', g)?.addEventListener('click', () => open(cur()));
  });
  lb?.addEventListener('click', (e) => { if (e.target === lb || e.target.closest('.lb-close')) lb.close(); });

  /* ---------- index filter ---------- */
  const filters = $$('.filter');
  filters.forEach((f) => f.addEventListener('click', () => {
    const k = f.dataset.f;
    filters.forEach((x) => x.setAttribute('aria-pressed', x === f));
    $$('.card').forEach((c) => { c.hidden = k !== 'all' && c.dataset.cat !== k; if (!c.hidden) c.classList.add('in'); });
  }));

  /* ---------- broken screenshot fallback ---------- */
  $$('.scr-img, .card-img img').forEach((img) => img.addEventListener('error', () => {
    img.closest('.card-img, .browser-view')?.classList.add('is-missing');
    img.style.visibility = 'hidden';
  }, { once: true }));

  /* ---------- print ---------- */
  $('[data-print]')?.addEventListener('click', () => {
    $$('.reveal, .manifesto li').forEach((el) => el.classList.add('in'));
    $$('img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; });
    setTimeout(() => print(), 400);
  });
})();
