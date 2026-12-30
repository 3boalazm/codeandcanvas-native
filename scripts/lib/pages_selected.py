# -*- coding: utf-8 -*-
"""/work/<slug>/ — the studio's featured cases, plus the /work/ selected grid.

Copy comes from data_selected_work.CASES (shared with /profile/), so the two
surfaces cannot drift apart. Unlike the older case pages these show REAL
product screens; each page names the project's status and what is not claimed.
"""
import os

from h import ROOT, SITE, ORG_ID, esc, crumbs, closing, btn, page, sec_head
from data_selected_work import CASES

CSS = '    <link rel="stylesheet" href="/assets/css/case-study.css" />\n'
SHOTS = '/assets/media/profile/'

# case id → public slug. nile-pharma-food and ummah-academy keep the URLs they
# already had, so nothing indexed breaks.
SLUGS = {
    'npf': 'nile-pharma-food', 'erp': 'nile-pharma-erp', 'ummah': 'ummah-academy',
    'hlos': 'hlos', 'istirdad': 'istirdad', 'nasaq': 'nasaq-pmo',
    'physio': 'physio-platform', 'rawnaq': 'rawnaq',
}
# Order: work running for a client first, then the studio's own products.
ORDER = ['npf', 'erp', 'ummah', 'hlos', 'istirdad', 'nasaq', 'physio', 'rawnaq']
_BY_ID = {c['id']: c for c in CASES}
SELECTED = [dict(_BY_ID[i], slug=SLUGS[i]) for i in ORDER]
assert len(SELECTED) == len(CASES), 'every case in data_selected_work needs a slug and a place in ORDER'

# case id → the service page a reader with a similar problem should open next.
SERVICE = {
    'npf': ('/services/website-design-development/', 'Website design & development', 'تصميم وتطوير المواقع'),
    'erp': ('/services/ai-workflow-automation/', 'AI workflow automation', 'أتمتة مسارات العمل'),
    'ummah': ('/services/website-design-development/', 'Website design & development', 'تصميم وتطوير المواقع'),
    'hlos': ('/services/product-design-ux/', 'Product design & UX', 'تصميم المنتجات وتجربة المستخدم'),
    'istirdad': ('/services/healthcare-digital-solutions/', 'Healthcare digital solutions', 'الحلول الرقمية الصحية'),
    'nasaq': ('/services/product-design-ux/', 'Product design & UX', 'تصميم المنتجات وتجربة المستخدم'),
    'physio': ('/services/healthcare-digital-solutions/', 'Healthcare digital solutions', 'الحلول الرقمية الصحية'),
    'rawnaq': ('/services/product-design-ux/', 'Product design & UX', 'تصميم المنتجات وتجربة المستخدم'),
}


def _t(pair, tag='span', cls=''):
    c = f' class="{cls}"' if cls else ''
    return f'<{tag}{c} data-ar="{esc(pair[1])}">{esc(pair[0])}</{tag}>'


def shot_img(name, alt, alt_ar, *, sizes, eager=False):
    """Real product screen: phones get the 780px variant."""
    if name.startswith('local:'):
        name = name[6:]
    base = ('/assets/media/' if name.startswith('art-') and name != 'art-studio.webp' else SHOTS) + name[:-5]
    load = 'loading="eager" fetchpriority="high"' if eager else 'loading="lazy"'
    return (f'<img src="{base}.webp" srcset="{base}-sm.webp 780w, {base}.webp 1560w" sizes="{sizes}" '
            f'alt="{esc(alt)}" data-ar-alt="{esc(alt_ar)}" width="1560" height="780" {load} decoding="async" />')


def _panel(label, text, delay=''):
    style = f' style="--d:{delay}"' if delay else ''
    return f'<article class="cs-panel" data-reveal{style}>{_t(label, "h3", "cs-panel__label")}{_t(text, "p")}</article>'


def _case_page(i, c):
    nxt = SELECTED[(i + 1) % len(SELECTED)]
    name, name_ar = c['name']
    path = f'/work/{c["slug"]}/'
    first, *rest = c['screens']
    alt = f'{name}: {first[1][0]}'
    alt_ar = f'{name_ar}: {first[1][1]}'

    visit = ''
    if c['url']:
        visit = btn('Open the product', 'افتح المنتج', c['url'], 'glass', 'arrowUpRight')
    facts = ''.join(f'<li>{_t(l)}{_t(v, "b")}</li>' for l, v in [
        (('Client', 'العميل'), c['client']),
        (('Status', 'الحالة'), c['status']),
        (('Year', 'السنة'), (c['year'], c['year'])),
    ])
    gallery = ''.join(f'''
          <figure class="cs-shot" data-reveal>
            <div class="cs-shot__frame">{shot_img(src, f"{name}: {label[0]}", f"{name_ar}: {label[1]}", sizes="(max-width: 860px) 92vw, 620px")}</div>
            <figcaption>{_t(label, "b")}{_t(note)}</figcaption>
          </figure>''' for src, label, note in rest)
    gallery_html = f'''
      <section class="section container section--flush-top" id="screens" aria-labelledby="screens-title">
        {sec_head('03', 'THE PRODUCT', 'المنتج', '<span id="screens-title" data-ar="من داخل المنتج.">Inside the product.</span>', '', '')}
        <div class="cs-shots">{gallery}
        </div>
      </section>''' if rest else ''
    n_result = '04' if rest else '03'
    service_url, service_en, service_ar = SERVICE[c['id']]

    body = f'''
      <section class="phero container phero--left phero--tight cs-hero" aria-labelledby="page-title">
        {crumbs([('Home', 'الرئيسية', '/'), ('Work', 'أعمالنا', '/work/'), (name, name_ar, None)])}
        <span class="eyebrow" data-reveal><span class="eyebrow__dot" aria-hidden="true"></span>{_t(c['kicker'])}</span>
        <h1 class="phero__title" id="page-title" data-reveal style="--d:.08s" data-ar="{esc(name_ar)}">{esc(name)}</h1>
        <p class="hero__lead" data-reveal style="--d:.16s" data-ar="{esc(c['one'][1])}">{esc(c['one'][0])}</p>
        <ul class="cs-meta" data-reveal style="--d:.22s">{facts}</ul>
        <div class="hero__ctas" data-reveal style="--d:.28s">{btn('Discuss a similar project', 'ناقش مشروعًا مشابهًا', '/contact/?inquiry=custom#message', 'primary', 'chat')}{visit}</div>
      </section>

      <section class="section container section--tight" aria-label="Product screen" data-ar-label="شاشة المنتج">
        <figure class="cs-shot cs-shot--lead" data-reveal>
          <div class="cs-shot__frame">{shot_img(first[0], alt, alt_ar, sizes="(max-width: 1240px) 94vw, 1200px", eager=True)}</div>
          <figcaption>{_t(first[1], "b")}{_t(first[2])}</figcaption>
        </figure>
      </section>

      <section class="section container section--flush-top" id="problem" aria-labelledby="problem-title">
        {sec_head('01', 'THE PROBLEM', 'المشكلة', '<span id="problem-title" data-ar="ما الذي كان يجب أن يتغيّر.">What had to change.</span>', '', '')}
        <div class="cs-verify-grid">
          {_panel(('Challenge', 'التحدي'), c['challenge'])}
          {_panel(('Approach', 'المنهج'), c['approach'], '.06s')}
        </div>
      </section>

      <section class="section container section--flush-top" id="build" aria-labelledby="build-title">
        {sec_head('02', 'WHAT WE BUILT', 'ما بنيناه', '<span id="build-title" data-ar="الحل، ونطاق العمل.">The solution, and our scope.</span>', '', '')}
        <div class="cs-build-grid">
          <article class="cs-panel" data-reveal>{_t(('Solution', 'الحل'), 'h3', 'cs-panel__label')}{_t(c['solution'], 'p')}
            <ol class="cs-list cs-list--spaced">{''.join(_t(h, 'li') for h in c['highlights'])}</ol></article>
          <aside class="cs-panel" data-reveal style="--d:.08s">{_t(('Our scope', 'نطاق عملنا'), 'h3', 'cs-panel__label')}<ul class="cs-stack">{''.join(_t(s, 'li') for s in c['scope'])}</ul></aside>
        </div>
      </section>
      {gallery_html}

      <section class="section container section--flush-top" id="result" aria-labelledby="result-title">
        {sec_head(n_result, 'WHERE IT STANDS', 'أين وصل', '<span id="result-title" data-ar="الحالة كما هي اليوم.">The status, as it is today.</span>', '', '')}
        <div class="cs-verify-grid">
          {_panel(('Outcome', 'النتيجة'), c['outcome'])}
          {_panel(('What it should be judged by', 'بماذا يُقاس'), c['measure'], '.06s')}
        </div>
        <div class="cs-evidence-foot">
          <a href="{service_url}"><span data-ar="الخدمة المرتبطة: {esc(service_ar)} ←">Related service: {esc(service_en)} →</span></a>
          <a href="/work/{nxt['slug']}/" data-track="case_study_view" data-track-id="{nxt['slug']}"><span data-ar="المشروع التالي: {esc(nxt['name'][1])} ←">Next project: {esc(nxt['name'][0])} →</span></a>
          <a href="/work/"><span data-ar="كل الأعمال ←">All work →</span></a>
        </div>
      </section>

      {closing('NEXT STEP', 'الخطوة التالية',
               '<span data-ar="عندك مشكلة شبيهة؟">Have a similar problem?</span> <span class="grad-text" data-ar="لنحدّد أول خطوة.">Let’s name the first step.</span>',
               'Describe it in one message, or book a 30-minute call. We reply with a scope, a price, or an honest “not the right fit”.',
               'اوصفها في رسالة واحدة، أو احجز مكالمة 30 دقيقة. نرد بنطاق أو سعر أو «لسنا الخيار المناسب» بصراحة.',
               [btn('Send a message', 'أرسل رسالة', '/contact/?inquiry=custom#message', 'primary', 'mail'),
                btn('Book a 30-min call', 'احجز مكالمة 30 دقيقة', '/book/', 'glass', 'calendar')])}
'''
    ld = [{
        '@type': 'CreativeWork', '@id': SITE + path + '#work', 'name': name, 'alternateName': name_ar,
        'description': c['one'][0], 'url': SITE + path, 'dateCreated': c['year'], 'creator': {'@id': ORG_ID},
        'image': SITE + SHOTS + first[0].removeprefix('local:'), 'about': [s[0] for s in c['scope']],
        **({'sameAs': c['url']} if c['url'] else {}),
    }]
    return page(path, title=f'{name} case study: {c["kicker"][0].split(" · ")[-1]} · Code & Canvas',
                title_ar=f'دراسة حالة {name_ar}: {c["kicker"][1].split(" · ")[-1]} · Code & Canvas',
                desc=c['one'][0], desc_ar=c['one'][1], nav='work', body=body, body_class='case-study-page',
                extra_head=CSS, ld=ld, og_image=f'/assets/brand/og/case-{c["slug"]}.png', view_track='case_study_view')


def selected_card(c, sizes='(max-width: 720px) 92vw, 600px'):
    src, label, _ = c['screens'][0]
    return f'''
          <a class="cs-index-card" href="/work/{c['slug']}/" data-track="case_study_view" data-track-id="{c['slug']}">
            <div class="cs-index-card__art cs-index-card__art--shot">{shot_img(src, f"{c['name'][0]}: {label[0]}", f"{c['name'][1]}: {label[1]}", sizes=sizes)}</div>
            <div class="cs-index-card__body">
              <div class="cs-index-card__meta">{_t(c['status'], 'span', 'cs-status')}{_t(c['kicker'])}</div>
              {_t(c['name'], 'h3')}
              {_t(c['one'], 'p')}
              <span class="cs-index-card__cta" data-ar="اقرأ دراسة الحالة ←">Read the case study →</span>
            </div>
          </a>'''


def selected_section():
    return f'''
      <section class="section container section--flush-top" id="selected" aria-labelledby="selected-title">
        {sec_head('01', 'SELECTED WORK', 'أعمال مختارة',
                  '<span id="selected-title" data-ar="ثمانية منتجات من الداخل.">Eight products, from the inside.</span>',
                  'Client work first, then products the studio owns. Every image is a real screen, and every card shows the current status.',
                  'أعمال العملاء أولًا، ثم المنتجات التي يملكها الاستوديو. كل صورة شاشة حقيقية، وكل بطاقة تعرض الحالة الحالية.')}
        <div class="cs-selected-grid">{''.join(selected_card(c) for c in SELECTED)}
        </div>
        <p class="live-media-note" data-ar="المنتجات قبل الإطلاق تعرض بيانات تجريبية، والأرقام التجارية مموّهة.">Pre-launch products show demo data, and business figures are blurred.</p>
      </section>'''


def home_cards(n=6):
    """The homepage strip, written between markers in the hand-kept index.html."""
    cards = []
    for i, c in enumerate(SELECTED[:n]):
        src, label, _ = c['screens'][0]
        img = shot_img(src, f"{c['name'][0]}: {label[0]}", f"{c['name'][1]}: {label[1]}",
                       sizes='(max-width: 720px) 84vw, (max-width: 1024px) 46vw, 380px')
        cards.append(f'''
          <a class="work-card panel" href="/work/{c['slug']}/" data-reveal style="--d:{(i % 3) * .06:.2f}s" data-track="case_study_view" data-track-id="{c['slug']}">
            <div class="work-card__art work-card__art--shot">{img}</div>
            <div class="work-card__body">{_t(c['kicker'], 'span', 'work-card__meta')}{_t(c['name'], 'h3')}{_t(c['one'], 'p')}<span class="work-card__foot">{_t(c['status'])}<b data-ar="افتح ↗">Open ↗</b></span></div>
          </a>''')
    return ''.join(cards)


def sync_home():
    path = os.path.join(ROOT, 'index.html')
    with open(path, encoding='utf-8') as f:
        doc = f.read()
    start, end = '<!-- work:selected (generated by scripts/lib/pages_selected.py) -->', '<!-- /work:selected -->'
    head, rest = doc.split(start)
    _, tail = rest.split(end)
    with open(path, 'w', encoding='utf-8') as f:
        f.write(head + start + home_cards() + '\n          ' + end + tail)


def build():
    sync_home()
    return [_case_page(i, c) for i, c in enumerate(SELECTED)]
