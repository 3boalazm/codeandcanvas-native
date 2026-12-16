"""Public product catalogue and the shorter homepage listing."""
from h import btn, crumbs, page, t

PRODUCTS = [
    ('ohda', 'Ohda', 'عُهدة', 'In development', 'تحت التطوير',
     'An encrypted family file for Egyptians working in the Gulf.',
     'ملف عائلي مشفّر للمصريين العاملين في الخليج.',
     'ohda-hero.webp', 'https://ohda-ui-update.vercel.app'),
    ('rifq', 'Rifq', 'رفق', 'In development', 'تحت التطوير',
     'A private space for tracking habits and finding support.',
     'مساحة خاصة لمتابعة العادات والوصول إلى الدعم.',
     'rifq.webp', 'https://rifq-ui.vercel.app'),
    ('istirdad', 'Istirdad', 'استرداد', 'In development', 'تحت التطوير',
     'A claims workbench for Saudi clinics to review denials and follow up on reimbursement.',
     'منصة للعيادات السعودية لمراجعة المطالبات المرفوضة ومتابعة تحصيل المستحقات.',
     'ist-dash.webp', '/profile/#case-istirdad'),
    ('nile-pharma-erp', 'Nile Pharma ERP', 'نايل فارما ERP', 'In operation', 'قيد التشغيل',
     'An internal system for stock, sales, invoicing and collections.',
     'نظام داخلي لإدارة المخزون والمبيعات والفواتير والتحصيل.',
     'erp-dash.webp', '/profile/#case-erp'),
    ('hlos', 'HLOS', 'هالوس', 'Available to customers', 'متاح للعملاء',
     'A healthcare IT learning platform with readiness assessments and personalised study plans.',
     'منصة تعلّم لتقنية المعلومات الصحية تضم تقييمات للجاهزية وخطط دراسة فردية.',
     'hlos-learner.webp', 'https://hlos.codeandcanvas.net'),
    ('nile-pharma-food', 'Nile Pharma Food', 'نايل فارما فود', 'In use by the client', 'يعمل لدى العميل',
     'A storefront and administration system for a distributor of supplements and medical devices.',
     'متجر ونظام إدارة لموزّع مكملات غذائية وأجهزة طبية.',
     'npf-home.webp', 'https://nilepharmafood.com'),
    ('zad', 'Zad', 'زاد', 'Available to customers', 'متاح للعملاء',
     'An offline worship companion with prayer times, Qur’an plans and daily adhkar.',
     'رفيق عبادة يعمل دون اتصال ويجمع مواقيت الصلاة وخطط قراءة القرآن والأذكار اليومية.',
     '', '/work/zad/'),
]


def cards(full=False):
    items = []
    for slug, name, ar, status, status_ar, desc, desc_ar, image, link in PRODUCTS:
        if not full and slug not in ("ohda", "rifq", "istirdad"):
            continue
        title = t(name, ar)
        if not full:
            title = f'<a href="/products/#{slug}">{title}</a>'
        picture = (f'<img src="/assets/media/profile/{image}" alt="" loading="lazy" style="width:100%;height:auto" />'
                   if full and image else '')
        action = (btn('View product', 'عرض المنتج', link, 'glass') if full else '')
        items.append(f'<article class="card tile" id="{slug if full else "featured-" + slug}">'
                     f'{picture}<h3>{title}</h3>{t(status, status_ar, "p", "kicker")}'
                     f'{t(desc, desc_ar, "p")}{action}</article>')
    return '<div class="grid grid--3">' + '\n'.join(items) + '</div>'


def home_section():
    return (f'<section class="section container" aria-labelledby="our-products">'
            f'<h2 id="our-products" data-ar="منتجاتنا">Our products</h2>{cards()}'
            f'<p>{btn("Full product catalogue", "كتالوج المنتجات الكامل", "/products/", "glass")}</p></section>')


def build():
    desc = 'Explore the studio’s software products and their current stages of development.'
    ar = 'تعرّف على منتجات الاستوديو البرمجية ومرحلة تطوير كل منتج.'
    body = (f'<section class="phero container phero--left">'
            f'{crumbs([("Home", "الرئيسية", "/"), ("Products", "منتجاتنا", None)])}'
            f'<h1 class="phero__title" data-ar="منتجاتنا">Our products</h1>{t(desc, ar, "p", "hero__lead")}</section>'
            f'<section class="section container">{cards(full=True)}</section>')
    return [page('/products/', title='Products — Code & Canvas', title_ar='منتجاتنا — Code & Canvas',
                 desc=desc, desc_ar=ar, nav='products', body=body)]
