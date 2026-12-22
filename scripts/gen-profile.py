#!/usr/bin/env python3
"""Builds /profile/index.html — the bilingual Code & Canvas company profile & showcase.

Hand-maintained source: edit the content below, then run
    python3 scripts/gen-profile.py && node scripts/version-assets.mjs
(version-assets stamps the ?v= hashes the publish gate requires.)
The output is a single static page. Both languages live in the markup
(<span class="l-en"> / <span class="l-ar">); assets/js/profile.js flips
html[lang] and html[dir] from ?lang=ar|en, so Arabic is a real RTL layout,
not a translation overlay.

Honesty rules for case studies (from the studio's own principles):
  * no invented metrics, clients or results;
  * every case carries its real status (live, pilot, in build, internal…);
  * "To measure" names the number a product will be judged by, not a claim.
"""
from html import escape
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "profile" / "index.html"

# Product screens captured from the live builds (copied from the owner's
# portfolio repo 3boalazm/aboalazm-os, public/showcase/ui-ux-portfolio/img/).
SHOT = "/assets/media/profile/"
# Studio artwork already in the repository (always captioned as illustrative).
ART = "/assets/media/"
IMG = {
    "cover": ART + "studio-atmosphere.webp",
    "riyadh": ART + "location-ksa.webp",
    "cairo": ART + "location-eg.webp",
    "brand": ART + "brand-system.webp",
    "digital": ART + "digital-product.webp",
    "tech": ART + "hero-system.webp",
    "care": ART + "art-story-healthcare.webp",
}
ILLU = ("Illustrative artwork", "عمل فني توضيحي")


def t(en, ar, tag="span", cls=""):
    """Paired bilingual text. Content is trusted (authored here) and may hold inline HTML."""
    c = f" {cls}" if cls else ""
    return (f'<{tag} class="l-en{c}" lang="en">{en}</{tag}>'
            f'<{tag} class="l-ar{c}" lang="ar" dir="rtl">{ar}</{tag}>')


def ul(items, cls="list"):
    return f'<ul class="{cls}">' + "".join(f"<li>{t(e, a)}</li>" for e, a in items) + "</ul>"


# --------------------------------------------------------------------------
# Chapters (rail + keyboard navigation)
# --------------------------------------------------------------------------
CHAPTERS = [
    ("cover", "Cover", "الغلاف"),
    ("about", "Studio", "الاستوديو"),
    ("philosophy", "Philosophy", "الفلسفة"),
    ("capabilities", "Capabilities", "القدرات"),
    ("integrated", "Integrated", "المشاريع المتكاملة"),
    ("approach", "Approach", "المنهجية"),
    ("model", "Engagement", "نموذج العمل"),
    ("principles", "Principles", "المبادئ"),
    ("clients", "Who we serve", "لمن نعمل"),
    ("founders", "Founders", "المؤسسون"),
    ("work", "Selected work", "أعمال مختارة"),
    ("brands", "Brand worlds", "عوالم العلامات"),
    ("index", "All work", "كل الأعمال"),
    ("why", "Why us", "لماذا نحن"),
    ("commitment", "Commitment", "التزامنا"),
    ("contact", "Contact", "تواصل"),
]

# --------------------------------------------------------------------------
# Capabilities (profile sections 03–07)
# --------------------------------------------------------------------------
CAPS = [
    {
        "id": "brand", "n": "01", "acc": "violet", "img": IMG["brand"],
        "name": ("Brand Systems", "أنظمة العلامات التجارية"),
        "head": ("From brand identity to a complete visual language.", "من هوية العلامة إلى لغة بصرية متكاملة."),
        "lead": ("A brand is defined by the way an organization communicates, presents itself and is recognized across every interaction, not by its logo alone. We combine strategic thinking, visual exploration and system-based design to create identities that are distinctive, functional and adaptable.",
                 "العلامة لا يعرّفها الشعار وحده، بل طريقة المؤسسة في التواصل والظهور وكيف يتعرّف عليها جمهورها في كل تفاعل. نجمع التفكير الاستراتيجي والاستكشاف البصري والتصميم القائم على الأنظمة لنبني هويات مميّزة وعملية وقابلة للتطور."),
        "groups": [
            (("Strategy & positioning", "الاستراتيجية والتموضع"), [
                ("Brand discovery and strategic direction", "اكتشاف العلامة والتوجه الاستراتيجي"),
                ("Positioning and value proposition", "التموضع وعرض القيمة"),
                ("Personality, attributes and messaging", "الشخصية والسمات وتوجّه الرسائل"),
                ("Brand architecture and hierarchy", "معمارية العلامة وتسلسلها")]),
            (("Visual identity", "الهوية البصرية"), [
                ("Logo and symbol development", "تطوير الشعار والرمز"),
                ("Typography, color and graphic language", "أنظمة الخط واللون واللغة الجرافيكية"),
                ("Arabic and English identity systems", "هويات عربية وإنجليزية متكاملة"),
                ("Guidelines and governance", "أدلة الهوية وحوكمتها")]),
            (("Packaging & print", "التغليف والطباعة"), [
                ("Packaging systems and artwork", "أنظمة التغليف وتصميماتها"),
                ("Labels and product information", "الملصقات ومعلومات المنتج"),
                ("Dielines, bleed and print-ready files", "القوالب والهوامش وملفات جاهزة للطباعة"),
                ("Supplier handover documentation", "توثيق التسليم للموردين")]),
            (("Creative direction", "الإدارة الإبداعية"), [
                ("Corporate and commercial presentations", "العروض التقديمية المؤسسية والتجارية"),
                ("Social media visual systems", "أنظمة بصرية للسوشيال ميديا"),
                ("Campaign creative direction", "الإدارة الإبداعية للحملات"),
                ("Editorial and publication design", "تصميم المطبوعات والمحتوى التحريري")]),
        ],
    },
    {
        "id": "digital", "n": "02", "acc": "teal", "img": IMG["digital"],
        "name": ("Digital Products & Platforms", "المنتجات والمنصات الرقمية"),
        "head": ("Digital experiences designed around real needs.", "تجارب رقمية مصمّمة حول احتياجات حقيقية."),
        "lead": ("Digital products should make business interactions easier, not add another layer of complexity. From public websites to internal platforms and dashboards, we design for the real operating environment: users, data, permissions, business rules and what comes next.",
                 "المنتج الرقمي يجب أن يسهّل التعامل مع العمل، لا أن يضيف طبقة تعقيد جديدة. من المواقع العامة إلى المنصات الداخلية ولوحات المتابعة، نصمّم لبيئة التشغيل الحقيقية: المستخدمين والبيانات والصلاحيات وقواعد العمل وما سيأتي لاحقًا."),
        "groups": [
            (("Websites", "المواقع الإلكترونية"), [
                ("Corporate, service and content platforms", "مواقع مؤسسية وخدمية ومنصات محتوى"),
                ("Bilingual Arabic / English builds", "مواقع ثنائية اللغة عربي / إنجليزي"),
                ("E-commerce and product catalogues", "متاجر إلكترونية وكتالوجات منتجات"),
                ("CMS, SEO, performance and accessibility", "إدارة المحتوى وأساسيات SEO والأداء وإتاحة الوصول")]),
            (("Product design & UX", "تصميم المنتج وتجربة المستخدم"), [
                ("Discovery and requirements", "الاكتشاف وتحديد المتطلبات"),
                ("Journeys and information architecture", "رحلات المستخدم وهيكلة المعلومات"),
                ("Interface design and prototypes", "تصميم الواجهات والنماذج التفاعلية"),
                ("Design systems and component libraries", "أنظمة التصميم ومكتبات المكوّنات")]),
            (("Business platforms & SaaS", "منصات الأعمال وSaaS"), [
                ("Custom web applications and portals", "تطبيقات ويب وبوابات مخصّصة"),
                ("Workflow-driven, role-based products", "منتجات قائمة على سير العمل والأدوار"),
                ("Data-driven product experiences", "تجارب منتجات قائمة على البيانات"),
                ("Modular platform architecture", "معمارية منصات قابلة للتوسع")]),
            (("Internal tools & dashboards", "الأدوات الداخلية ولوحات المتابعة"), [
                ("Management and KPI dashboards", "لوحات الإدارة ومؤشرات الأداء"),
                ("Sales, inventory and operations interfaces", "واجهات المبيعات والمخزون والعمليات"),
                ("CRM and workflow tools", "أدوات CRM وسير العمل"),
                ("Decision-support interfaces", "واجهات دعم القرار")]),
        ],
    },
    {
        "id": "tech", "n": "03", "acc": "pink", "img": IMG["tech"],
        "name": ("Technology & Automation", "التقنية والأتمتة"),
        "head": ("The infrastructure behind better operations.", "البنية التي تقف خلف تشغيل أفضل."),
        "lead": ("As businesses grow, systems fragment: duplicated data, manual work, applications that do not talk to each other. We use architecture, custom software, integration and responsible automation to make processes more connected, reliable and manageable, never technology for its own sake.",
                 "مع نمو الأعمال تتشتّت الأنظمة: بيانات مكرّرة، وعمل يدوي، وتطبيقات لا تتحدث مع بعضها. نستخدم المعمارية والبرمجيات المخصّصة والتكامل والأتمتة المسؤولة لنجعل العمليات أكثر ترابطًا وموثوقية وسهولة في الإدارة، لا تقنية لمجرد التقنية."),
        "groups": [
            (("Software engineering", "هندسة البرمجيات"), [
                ("Backend, APIs and database architecture", "الخلفية والـ APIs ومعمارية قواعد البيانات"),
                ("Role-based access and permissions", "الصلاحيات والتحكم بالوصول حسب الدور"),
                ("Business logic implementation", "تنفيذ منطق العمل"),
                ("Maintainability and extensibility", "قابلية الصيانة والتوسع")]),
            (("System integration", "تكامل الأنظمة"), [
                ("API-based connectivity", "الربط عبر الـ APIs"),
                ("Data synchronization workflows", "مسارات مزامنة البيانات"),
                ("Integration architecture and planning", "تخطيط معمارية التكامل"),
                ("Legacy connectivity assessment", "تقييم الربط مع الأنظمة القديمة")]),
            (("AI workflows & automation", "مسارات الذكاء الاصطناعي والأتمتة"), [
                ("AI-assisted business workflows", "مسارات عمل مدعومة بالذكاء الاصطناعي"),
                ("Document extraction and classification", "استخراج المستندات وتصنيفها"),
                ("Human-in-the-loop review", "مراجعة بشرية ضمن المسار"),
                ("Automation opportunity assessment", "تقييم فرص الأتمتة")]),
            (("Data & decision support", "البيانات ودعم القرار"), [
                ("Information-flow design", "تصميم تدفق المعلومات"),
                ("Operational data consolidation", "توحيد البيانات التشغيلية"),
                ("KPI and performance dashboards", "لوحات مؤشرات الأداء"),
                ("Reporting automation", "أتمتة التقارير")]),
        ],
    },
    {
        "id": "special", "n": "04", "acc": "gold", "img": IMG["care"],
        "name": ("Specialist Solutions", "الحلول المتخصصة"),
        "head": ("Technology decisions for complex organizations.", "قرارات تقنية للمؤسسات المعقّدة."),
        "lead": ("Some challenges need a deep understanding of organizational structure, enterprise systems and industry constraints. Our specialist practice helps stakeholders make informed decisions before committing to major technical investments.",
                 "بعض التحديات تتطلب فهمًا عميقًا للهيكل المؤسسي والأنظمة المؤسسية وقيود القطاع. تساعد ممارستنا المتخصصة أصحاب القرار على اتخاذ قرارات مدروسة قبل الالتزام باستثمارات تقنية كبيرة."),
        "groups": [
            (("Enterprise architecture", "المعمارية المؤسسية"), [
                ("Current- and target-state architecture", "معمارية الوضع الحالي والمستهدف"),
                ("Application landscape assessment", "تقييم منظومة التطبيقات"),
                ("Technology roadmaps", "خرائط الطريق التقنية"),
                ("Architecture governance and decision frameworks", "حوكمة المعمارية وأطر اتخاذ القرار")]),
            (("Healthcare technology", "تقنية الرعاية الصحية"), [
                ("Healthcare technology strategy", "استراتيجية تقنية الرعاية الصحية"),
                ("HIS evaluation and selection advisory", "تقييم أنظمة المعلومات الصحية واستشارات اختيارها"),
                ("Clinical and administrative workflow analysis", "تحليل المسارات السريرية والإدارية"),
                ("Healthcare data and reporting architecture", "معمارية البيانات والتقارير الصحية")]),
            (("Data architecture & analytics", "معمارية البيانات والتحليلات"), [
                ("Data platform strategy", "استراتيجية منصات البيانات"),
                ("Information-flow assessment", "تقييم تدفق المعلومات"),
                ("BI requirements and analytics architecture", "متطلبات ذكاء الأعمال ومعمارية التحليلات"),
                ("Decision-support planning", "تخطيط دعم القرار")]),
            (("What we deliver", "ما نسلّمه"), [
                ("Assessment reports and architecture models", "تقارير التقييم والنماذج المعمارية"),
                ("System evaluation frameworks", "أطر تقييم الأنظمة"),
                ("Business-to-technology alignment matrices", "مصفوفات مواءمة الأعمال والتقنية"),
                ("Implementation roadmaps", "خرائط طريق التنفيذ")]),
        ],
    },
]

# --------------------------------------------------------------------------
# Selected work — featured case studies, written from the repositories
# --------------------------------------------------------------------------
CASES = [
    {
        "id": "istirdad", "acc": "teal",
        "name": ("Istirdad", "استرداد"),
        "kicker": ("Healthcare SaaS · Revenue cycle", "SaaS صحي · دورة الإيرادات"),
        "client": ("Studio product for Saudi outpatient clinics", "منتج من الاستوديو لعيادات العيادات الخارجية في السعودية"),
        "year": "2026",
        "status": ("In development · synthetic demo data", "تحت التطوير · بيانات تجريبية مصطنعة"),
        "disciplines": ["digital", "tech", "special"],
        "url": "https://istirdad.vercel.app",
        "one": ("A denial-resolution workbench that takes a rejected NPHIES claim to the right next action, then to collection backed by evidence.",
                "منصة عمل لمعالجة رفض المطالبات تأخذ المطالبة المرفوضة في نفيس إلى الإجراء الصحيح التالي، ثم إلى تحصيل مثبت بالأدلة."),
        "challenge": ("Small clinics lose money on rejected insurance claims: appeal deadlines lapse (sometimes the denial date is not even known), the wrong action creates duplicate claims, and a report that says “settled” is not proof that the money arrived.",
                      "تخسر العيادات الصغيرة أموالًا في المطالبات المرفوضة: تفوت مواعيد الاعتراض (وأحيانًا لا يُعرف تاريخ الرفض أصلًا)، والإجراء الخاطئ يولّد مطالبات مكرّرة، وكلمة «مسوّاة» في التقرير ليست دليلًا على وصول المبلغ."),
        "approach": ("We positioned it as a guided workbench on top of the clinic’s existing system, replacing nothing. Capabilities switch on by data tier, from classification to verified cash. Every recommendation shows its source, uncertain matches go to a review queue, and nothing is overwritten silently.",
                     "وضعناه كمنصة عمل موجِّهة فوق نظام العيادة الحالي، دون أن يستبدل شيئًا. تُفعَّل القدرات حسب مستوى البيانات المتاحة، من التصنيف حتى النقد المؤكَّد. كل توصية تعرض مصدرها، والمطابقات غير المؤكدة تذهب لقائمة مراجعة، ولا يُستبدَل شيء بصمت."),
        "scope": [("Product strategy & positioning", "استراتيجية المنتج وتموضعه"), ("Information architecture", "هيكلة المعلومات"),
                  ("Bilingual design system", "نظام تصميم ثنائي اللغة"), ("Rules, deadline & finance engines", "محركات القواعد والمواعيد والمالية"),
                  ("Browser-side import & encryption", "استيراد وتشفير داخل المتصفح"), ("Compliance & security documentation", "توثيق الامتثال والأمان")],
        "solution": ("A browser-only, Arabic-first web app with a full English mirror. Imports run in a Web Worker, data stays in an encrypted vault on the device, and the dashboard answers one question: what do I do today? Recovery routes cover technical fixes, information requests, corrected claims, appeals and justified write-offs.",
                     "تطبيق ويب يعمل بالكامل داخل المتصفح، عربي أولًا مع نسخة إنجليزية كاملة. يتم الاستيراد في Web Worker، وتبقى البيانات في خزنة مشفّرة على الجهاز، ولوحة المتابعة تجيب عن سؤال واحد: ماذا أفعل اليوم؟ وتغطي مسارات الاسترداد التصحيح الفني وطلبات المعلومات والمطالبات المصحّحة والاعتراض والشطب المبرَّر."),
        "highlights": [
            ("Cases ranked by deadline first, amount second", "ترتيب الحالات بالموعد أولًا ثم بالمبلغ"),
            ("Unknown dates get their own “needs a check” bucket instead of a guess", "التواريخ المجهولة لها خانة «تحتاج تحقّق» بدل التخمين"),
            ("“Estimated outstanding” until a receipt proves “collected”", "«متبقٍّ تقديري» حتى يثبت الإيصال أنه «محصَّل»"),
            ("No claim data ever leaves the browser; no AI on claim data", "لا تغادر بيانات المطالبات المتصفح أبدًا، ولا ذكاء اصطناعي عليها"),
        ],
        "outcome": ("Working pre-launch build on synthetic data, labelled on every screen. Monorepo with typed packages for import, rules, finance and crypto, plus test suites. No clinic results are claimed yet.",
                    "نسخة عاملة قبل الإطلاق ببيانات مصطنعة موسومة في كل شاشة. مستودع موحّد بحزم مستقلة للاستيراد والقواعد والمالية والتشفير مع حزم اختبارات. لا نزعم أي نتائج لعيادات حتى الآن."),
        "measure": ("Missed deadlines per month · confirmed collections per clinic", "المواعيد الفائتة شهريًا · التحصيلات المؤكدة لكل عيادة"),
        "screens": [
            ("ist-dash.webp", ("Dashboard: what to do today", "لوحة المتابعة: ماذا أفعل اليوم"), ("The only dark tile is “overdue”. A calendar strip of this week’s deadlines, then the most urgent cases.", "الخانة الداكنة الوحيدة هي «متأخر». شريط تقويم لمواعيد الأسبوع ثم أكثر الحالات إلحاحًا.")),
            ("ist-case.webp", ("Case card", "بطاقة الحالة"), ("One recommended next step with one primary button; payer, work and finance status kept separate.", "خطوة تالية واحدة موصى بها بزر رئيسي واحد، مع فصل حالة الدافع وحالة العمل وحالة المالية.")),
            ("ist-dash-en.webp", ("English mirror", "النسخة الإنجليزية"), ("A true LTR mirror: navigation, order and charts flip; codes and figures stay left-to-right.", "انعكاس حقيقي من اليسار لليمين: تنقلب الملاحة والترتيب والرسوم، وتبقى الأكواد والأرقام كما هي.")),
            ("ist-import.webp", ("Import", "الاستيراد"), ("CSV/XLSX mapped on the device, with identifiers masked before anything is stored.", "ربط ملفات CSV/XLSX على الجهاز مع إخفاء المعرّفات قبل تخزين أي شيء.")),
        ],
    },
    {
        "id": "npf", "acc": "violet",
        "name": ("Nile Pharma Food", "نايل فارما فود"),
        "kicker": ("Commerce · Storefront, app & admin", "تجارة إلكترونية · متجر وتطبيق ولوحة إدارة"),
        "client": ("Nile Pharma Food, Egypt", "نايل فارما فود، مصر"),
        "year": "2026",
        "status": ("In use by the client", "يعمل لدى العميل"),
        "disciplines": ["brand", "digital"],
        "url": "https://nilepharmafood.com",
        "one": ("Website, installable app and admin for an Egyptian distributor of food supplements and medical devices, built to inform first and sell second.",
                "موقع وتطبيق قابل للتثبيت ولوحة إدارة لموزّع مصري للمكمّلات الغذائية والأجهزة الطبية، مبني ليُعلِم أولًا ثم يبيع."),
        "challenge": ("Supplement buyers meet bold claims and little information. The brand needed a store people could trust, and a team that could run content, catalogue and orders without a developer for every change.",
                      "يواجه مشترو المكمّلات ادعاءات كبيرة ومعلومات قليلة. كانت العلامة تحتاج متجرًا يثق فيه الناس، وفريقًا يدير المحتوى والكتالوج والطلبات دون مطوّر لكل تعديل."),
        "approach": ("Content-led commerce: health notes carry their source, help starts from the customer’s question (“Ask NPF”), and one admin runs everything. The store shares its back end with the company ERP so orders do not live in two places.",
                     "تجارة يقودها المحتوى: الملاحظات الصحية تحمل مصدرها، والمساعدة تبدأ من سؤال العميل («اسأل NPF»)، ولوحة إدارة واحدة تدير كل شيء. ويشارك المتجر الخلفية مع نظام الـ ERP حتى لا تعيش الطلبات في مكانين."),
        "scope": [("Visual direction", "التوجيه البصري"), ("Storefront UX/UI & build", "تصميم وتطوير المتجر"),
                  ("Installable PWA", "تطبيق PWA قابل للتثبيت"), ("Product pages in 3D", "صفحات منتجات ثلاثية الأبعاد"),
                  ("Admin & catalogue tooling", "لوحة الإدارة وأدوات الكتالوج")],
        "solution": ("A bilingual storefront in light and dark with “Ask NPF”, product pages in 3D, saved items and an installable app, running on shared hosting with a PHP/MySQL admin API and idempotent schema migrations.",
                     "متجر ثنائي اللغة بوضعين فاتح وداكن مع «اسأل NPF» وصفحات منتجات ثلاثية الأبعاد وقائمة محفوظات وتطبيق قابل للتثبيت، يعمل على استضافة مشتركة مع واجهة إدارة PHP/MySQL وترحيلات قاعدة بيانات آمنة للتكرار."),
        "highlights": [
            ("Information before the sale: sourced health notes", "المعلومة قبل البيع: ملاحظات صحية موثّقة المصدر"),
            ("A persistent help bar: search (Ctrl K), Ask NPF, saved items", "شريط مساعدة ثابت: بحث (Ctrl K) واسأل NPF والمحفوظات"),
            ("One admin for content, catalogue and orders", "لوحة إدارة واحدة للمحتوى والكتالوج والطلبات"),
        ],
        "outcome": ("Live at nilepharmafood.com with its admin in daily use. No sales figures are published here.",
                    "يعمل على nilepharmafood.com ولوحة الإدارة مستخدمة يوميًا. لا ننشر هنا أي أرقام مبيعات."),
        "measure": ("Questions asked through “Ask NPF” per product-page visit", "الأسئلة عبر «اسأل NPF» لكل زيارة لصفحة منتج"),
        "screens": [
            ("npf-home.webp", ("Storefront home", "الصفحة الرئيسية للمتجر"), ("A bold Arabic display line in a frosted panel over real photography; help stays one tap away.", "سطر عربي عريض داخل لوح زجاجي فوق تصوير حقيقي، والمساعدة على بُعد نقرة.")),
            ("npf-product.webp", ("Product in 3D", "المنتج ثلاثي الأبعاد"), ("The product page leads with what it is and who it is for.", "صفحة المنتج تبدأ بماهيته ولمن يناسب.")),
            ("npf-ask.webp", ("Ask NPF", "اسأل NPF"), ("Start from your question, not from a product grid.", "ابدأ من سؤالك، لا من شبكة منتجات.")),
            ("npf-admin.webp", ("Admin overview", "نظرة عامة على الإدارة"), ("Content, catalogue and orders in one console.", "المحتوى والكتالوج والطلبات في لوحة واحدة.")),
            ("npf-admin-products.webp", ("Admin products", "منتجات الإدارة"), ("The owner edits the catalogue without a developer.", "المالك يعدّل الكتالوج دون مطوّر.")),
        ],
    },
    {
        "id": "erp", "acc": "pink",
        "name": ("Nile Pharma ERP", "نايل فارما ERP"),
        "kicker": ("Operations · Enterprise resource planning", "العمليات · تخطيط موارد المؤسسة"),
        "client": ("Nile Pharma Food, Egypt", "نايل فارما فود، مصر"),
        "year": "2026",
        "status": ("In operation · internal system", "قيد التشغيل · نظام داخلي"),
        "disciplines": ["digital", "tech"],
        "url": "",
        "one": ("The internal ERP behind Nile Pharma Food: sales, invoicing, collection, stock with batches, field visits, incentives and audit, with a work assistant.",
                "نظام الـ ERP الداخلي خلف نايل فارما فود: المبيعات والفواتير والتحصيل والمخزون بالتشغيلات والزيارات الميدانية والحوافز والتدقيق، مع مساعد عمل."),
        "challenge": ("Sales, collection and stock lived in separate sheets. Field teams had no single place to start the day, pharma stock needed batch and expiry control, and finance needed a ledger it could audit.",
                      "كانت المبيعات والتحصيل والمخزون في جداول منفصلة، ولم يكن لفرق الميدان مكان واحد يبدأون منه يومهم، ومخزون الأدوية يحتاج تحكمًا بالتشغيلة والصلاحية، والمالية تحتاج دفترًا قابلًا للتدقيق."),
        "approach": ("Bounded services, one contract. Each business area is its own service with its own database, events are defined once in an AsyncAPI spec and generated into shared types, so a breaking change fails the build on both sides. The dashboard is an operations centre; the assistant guides by permission and never executes transactions.",
                     "خدمات بحدود واضحة وعقد واحد. كل مجال عمل خدمة مستقلة بقاعدة بياناتها، والأحداث معرّفة مرة واحدة في مواصفة AsyncAPI وتُولَّد منها أنواع مشتركة، فأي تغيير كاسر يُفشل البناء على الطرفين. اللوحة مركز عمليات، والمساعد يرشد حسب الصلاحيات ولا ينفّذ أي معاملة."),
        "scope": [("Product & UX/UI", "المنتج وتجربة وواجهة المستخدم"), ("Next.js dashboard", "لوحة Next.js"),
                  ("9 NestJS services", "9 خدمات NestJS"), ("Event contracts & Kafka bridge", "عقود الأحداث وجسر Kafka"),
                  ("Production runbook", "دليل تشغيل الإنتاج"), ("Database & code review", "مراجعة قواعد البيانات والكود")],
        "solution": ("A pnpm/Turborepo monorepo: IAM, organization, products (batches, serialization), FEFO inventory and consignment, CRM, sales with a saga orchestrator, accounting, an audit-safe incentives ledger and an audit aggregator. Services talk over Redpanda (Kafka) with idempotency and dead-letter handling; Postgres runs per service on Neon; everything deploys as one Compose stack on a VPS.",
                     "مستودع موحّد بـ pnpm وTurborepo: الهوية، والمؤسسة، والمنتجات (تشغيلات وترقيم تسلسلي)، ومخزون FEFO والأمانات، وCRM، والمبيعات بمنسّق saga، والمحاسبة، ودفتر حوافز آمن للتدقيق، ومجمّع تدقيق. تتواصل الخدمات عبر Redpanda (Kafka) مع منع التكرار ومعالجة الرسائل الفاشلة، وPostgres لكل خدمة على Neon، والنشر كحزمة Compose واحدة على خادم VPS."),
        "highlights": [
            ("17 event types generated from one AsyncAPI spec", "17 نوع حدث مولّدة من مواصفة AsyncAPI واحدة"),
            ("FEFO allocation with batch and expiry control", "صرف FEFO مع التحكم بالتشغيلة والصلاحية"),
            ("Receivables aged from invoice date; “order value is not net profit”", "أعمار الذمم من تاريخ الفاتورة؛ «قيمة الطلب ليست صافي الربح»"),
            ("Seed admin blocked from production by a deploy check", "حساب المدير التجريبي ممنوع من الإنتاج بفحص عند النشر"),
        ],
        "outcome": ("Running internally behind sign-in, connected at the back end to the storefront. No business figures are published here.",
                    "يعمل داخليًا خلف تسجيل الدخول، ومربوط من الخلف بالمتجر. لا ننشر هنا أي أرقام تجارية."),
        "measure": ("Time from order to issued invoice · collections recorded the same day", "الزمن من الطلب إلى إصدار الفاتورة · التحصيلات المسجّلة في نفس اليوم"),
        "screens": [
            ("erp-dash.webp", ("Operations centre", "مركز العمليات"), ("Today’s sales first, then six task cards that say what happens next.", "مبيعات اليوم أولًا، ثم ست بطاقات مهام تقول ما سيحدث بعدها.")),
            ("erp-copilot.webp", ("Work assistant", "مساعد العمل"), ("Guides by your permissions and never executes transactions.", "يرشد حسب صلاحياتك ولا ينفّذ أي معاملة.")),
        ],
    },
    {
        "id": "physio", "acc": "gold",
        "name": ("Physio Platform", "منصة العلاج الطبيعي"),
        "kicker": ("Specialist practice · Enterprise architecture", "الممارسة المتخصصة · المعمارية المؤسسية"),
        "client": ("Studio-owned SaaS for rehabilitation centers, Saudi Arabia", "منصة SaaS مملوكة للاستوديو لمراكز التأهيل في السعودية"),
        "year": "2026",
        "status": ("In build · Sprint 1", "قيد البناء · السبرنت الأول"),
        "disciplines": ["special", "tech"],
        "url": "",
        "one": ("A multi-tenant platform for physiotherapy and rehabilitation centers, designed architecture-first: decisions, data model and compliance gates were approved before a single line of product code.",
                "منصة متعددة المستأجرين لمراكز العلاج الطبيعي والتأهيل، صُمّمت بالمعمارية أولًا: اعتُمدت القرارات ونموذج البيانات وبوابات الامتثال قبل كتابة أي سطر من كود المنتج."),
        "challenge": ("Healthcare software in Saudi Arabia has to isolate every tenant’s patient data, enforce permissions per branch and role, keep an audit trail that cannot be edited, and stay ready for interoperability. Getting that wrong later is far more expensive than getting it right first.",
                      "البرمجيات الصحية في السعودية يجب أن تعزل بيانات مرضى كل مستأجر، وتفرض الصلاحيات حسب الفرع والدور، وتحتفظ بسجل تدقيق غير قابل للتعديل، وتبقى جاهزة للتكامل. وتصحيح ذلك لاحقًا أغلى بكثير من بنائه صحيحًا من البداية."),
        "approach": ("We ran it as an enterprise-architecture engagement on ourselves: a written constitution, an architecture baseline reviewed in two independent rounds, recorded decisions (ADRs), a single route-policy registry, and approval gates that block any build task or migration until the baseline and data model are signed off.",
                     "أدرناه كمشروع معمارية مؤسسية على أنفسنا: دستور مكتوب، وخط أساس معماري روجع على جولتين مستقلتين، وقرارات موثّقة (ADRs)، وسجل واحد لسياسات المسارات، وبوابات اعتماد تمنع أي مهمة بناء أو ترحيل قبل اعتماد خط الأساس ونموذج البيانات."),
        "scope": [("Architecture baseline & ADRs", "خط الأساس المعماري والـ ADRs"), ("ERD & data model", "مخطط الكيانات ونموذج البيانات"),
                  ("Compliance gates per PR", "بوابات امتثال لكل طلب دمج"), ("Identity & authorization design", "تصميم الهوية والتفويض"),
                  ("PostgreSQL row-level security", "أمان مستوى الصفوف في PostgreSQL"), ("Delivery governance", "حوكمة التسليم")],
        "solution": ("A locked stack (NestJS, Prisma, PostgreSQL, Keycloak, Redis) in a monorepo with API, platform API, worker and web apps. Tenant isolation is enforced in the database with row-level security and a tenant-scoped transaction wrapper, audit events are append-only, and every PR passes a local CI run, a first review, an independent audit and a final review.",
                     "حزمة تقنية مثبّتة (NestJS وPrisma وPostgreSQL وKeycloak وRedis) في مستودع موحّد يضم الـ API وواجهة المنصة والـ worker وتطبيق الويب. يُفرض عزل المستأجرين داخل قاعدة البيانات بأمان مستوى الصفوف وغلاف معاملات خاص بكل مستأجر، وأحداث التدقيق للإضافة فقط، وكل طلب دمج يمر بتشغيل CI محلي ومراجعة أولى وتدقيق مستقل ومراجعة نهائية."),
        "highlights": [
            ("23 recorded architecture decisions", "23 قرارًا معماريًا موثّقًا"),
            ("Isolation proven by integration tests on real PostgreSQL", "العزل مثبت باختبارات تكامل على PostgreSQL حقيقي"),
            ("No real patient data outside production, none sent to external AI", "لا بيانات مرضى حقيقية خارج الإنتاج، ولا شيء يُرسل لذكاء اصطناعي خارجي"),
            ("Two failed attempts on one problem triggers a written escalation", "محاولتان فاشلتان في مشكلة واحدة تعني تصعيدًا مكتوبًا"),
        ],
        "outcome": ("Baseline and data model approved; Sprint 1 (tenancy, identity, branches) is being delivered task by task with recorded evidence. Not yet in production.",
                    "اعتُمد خط الأساس ونموذج البيانات، والسبرنت الأول (المستأجرون والهوية والفروع) يُسلَّم مهمة بمهمة مع أدلة موثّقة. لم يصل للإنتاج بعد."),
        "measure": ("Cross-tenant leaks found by the isolation suite (target: zero) · time to onboard a new center", "تسريبات بين المستأجرين يكتشفها اختبار العزل (المستهدف: صفر) · زمن تفعيل مركز جديد"),
        "screens": [
            ("local:physio-erd.webp", ("ERD v1.2: tables and relations", "مخطط الكيانات v1.2: الجداول والعلاقات"), ("The data model for feature 001, from the architecture maps kept in the repository.", "نموذج البيانات للميزة 001، من الخرائط المعمارية المحفوظة في المستودع.")),
            ("local:art-arch-stack.webp", ("Layered architecture (illustrative)", "المعمارية الطبقية (صورة توضيحية)"), ("Illustration: request context → permission guard → tenant-scoped data access → append-only audit.", "صورة توضيحية: سياق الطلب ← حارس الصلاحيات ← وصول للبيانات مقيّد بالمستأجر ← تدقيق للإضافة فقط.")),
        ],
    },
    {
        "id": "hlos", "acc": "teal",
        "name": ("HLOS", "HLOS"),
        "kicker": ("Education · Healthcare IT", "تعليم · تقنية المعلومات الصحية"),
        "client": ("Studio platform for health IT professionals, GCC", "منصة من الاستوديو لمحترفي تقنية المعلومات الصحية في الخليج"),
        "year": "2026",
        "status": ("Available to customers", "متاح للعملاء"),
        "disciplines": ["digital", "tech", "special"],
        "url": "https://hlos.codeandcanvas.net",
        "one": ("An Arabic-first, self-hosted learning platform for healthcare IT: readiness assessment, a personal plan, interactive lessons and practice.",
                "منصة تعلّم عربية أولًا ومستضافة ذاتيًا لتقنية المعلومات الصحية: تقييم جاهزية، وخطة شخصية، ودروس تفاعلية، وتدريب."),
        "challenge": ("Arabic-speaking health IT staff prepare for English-language certifications with scattered PDFs and no clear sense of where they stand.",
                      "يستعد العاملون العرب في تقنية المعلومات الصحية لشهادات باللغة الإنجليزية من ملفات PDF متفرقة دون صورة واضحة عن مستواهم."),
        "approach": ("Start from the learner’s level, not from a catalogue. Interface language and lesson language are set separately, and content goes through author → review → subject-expert sign-off before it can be published, so undelivered or unverified lessons never look available.",
                     "ابدأ من مستوى المتعلّم لا من الكتالوج. لغة الواجهة ولغة الدرس تُضبطان كلٌّ على حدة، والمحتوى يمر بالكاتب ثم المراجع ثم اعتماد الخبير قبل النشر، فلا يبدو أي درس غير جاهز أو غير موثّق كأنه متاح."),
        "scope": [("Learner & admin UX", "تجربة المتعلّم والإدارة"), ("Bilingual design system", "نظام تصميم ثنائي اللغة"),
                  ("Block-lesson editor", "محرّر دروس بالكتل"), ("Editorial workflow & roles", "سير التحرير والأدوار"),
                  ("API, database roles & ops", "الـ API وأدوار قاعدة البيانات والتشغيل")],
        "solution": ("Next.js (Arabic RTL) on a NestJS + Fastify API with PostgreSQL roles separated by duty, Redis and private MinIO storage, deployed with Docker Compose. Five roles from super admin to learner, versioned block lessons, and a publish step signed per exact draft revision.",
                     "واجهة Next.js عربية فوق API بـ NestJS وFastify، مع أدوار PostgreSQL مفصولة حسب المهمة وRedis وتخزين MinIO خاص، ونشر بـ Docker Compose. خمسة أدوار من المدير العام إلى المتعلّم، ودروس بالكتل بإصدارات، وخطوة نشر موقّعة لكل نسخة مسودة بعينها."),
        "highlights": [
            ("Two language switches: interface and lesson", "مفتاحا لغة: للواجهة وللدرس"),
            ("Readiness assessment → evidence-based result → plan", "تقييم جاهزية ← نتيجة مبنية على الأدلة ← خطة"),
            ("Least-privilege roles for content work", "أقل صلاحيات لازمة لأدوار المحتوى"),
            ("Illustrations labelled as illustrative", "الصور التوضيحية موسومة بأنها توضيحية"),
        ],
        "outcome": ("Available to customers at hlos.codeandcanvas.net. Journey lessons are held back until sources are verified and an expert signs off; that gate is part of the product, not a delay.",
                    "متاح للعملاء على hlos.codeandcanvas.net. دروس الرحلة محجوبة حتى يتم التحقق من المصادر واعتماد الخبير، وهذه البوابة جزء من المنتج لا تأخير."),
        "measure": ("Assessment completion · lessons completed per active learner", "إكمال التقييم · الدروس المكتملة لكل متعلّم نشط"),
        "screens": [
            ("hlos-learner.webp", ("Learner home", "الصفحة الرئيسية للمتعلّم"), ("One next step: take the readiness assessment.", "خطوة تالية واحدة: خذ تقييم الجاهزية.")),
            ("hlos-course.webp", ("Course map", "خريطة المقرر"), ("The journey is the navigation.", "الرحلة نفسها هي الملاحة.")),
            ("hlos-practice.webp", ("Practice", "التدريب"), ("Practice in the language you study in.", "تدرّب باللغة التي تدرس بها.")),
            ("hlos-admin.webp", ("Admin", "الإدارة"), ("Author, review, sign-off and publish states are always visible.", "حالات الكتابة والمراجعة والاعتماد والنشر ظاهرة دائمًا.")),
        ],
    },
    {
        "id": "ummah", "acc": "gold",
        "name": ("Ummah Academy", "أكاديمية الأمة"),
        "kicker": ("Education · Website & academy portal", "التعليم · موقع وبوابة إدارة الأكاديمية"),
        "client": ("Ummah Academy, online Quran and Arabic school", "أكاديمية الأمة، مدرسة أونلاين للقرآن والعربية"),
        "year": "2026",
        "status": ("Live", "يعمل"),
        "disciplines": ["brand", "digital", "tech"],
        "url": "https://ummahacademy.net",
        "one": ("Live one-to-one Quran, Tajweed, Arabic and Islamic studies with Al-Azhar teachers: a public website for families, and a portal that runs the academy.",
                "حصص فردية مباشرة في القرآن والتجويد والعربية والدراسات الإسلامية مع معلمين أزهريين: موقع عام للأسر، وبوابة تدير الأكاديمية."),
        "challenge": ("Families abroad need to trust a teacher before they pay, and the academy was running requests, students, teachers, sessions and subscriptions in scattered places.",
                      "الأسر في الخارج تحتاج أن تثق في المعلم قبل أن تدفع، والأكاديمية كانت تدير الطلبات والطلاب والمعلمين والحصص والاشتراكات في أماكن متفرقة."),
        "approach": ("Two doors for parents on the website: book two free sessions, or find your level in a three-minute test. Every request from the site lands in one Arabic workspace that runs the academy day to day.",
                     "بابان لولي الأمر في الموقع: احجز حصتين مجانيتين، أو اعرف مستواك في اختبار من ثلاث دقائق. وكل طلب من الموقع يصل إلى مساحة عمل عربية واحدة تدير الأكاديمية يومًا بيوم."),
        "scope": [("Website UX/UI & build", "تصميم وتطوير الموقع"), ("Academy portal", "بوابة إدارة الأكاديمية"),
                  ("Bilingual system, light & dark", "نظام ثنائي اللغة بوضعين فاتح وداكن"), ("Language & currency for families abroad", "اللغة والعملة للأسر في الخارج"),
                  ("Tilawa recitation companion", "رفيق التلاوة «تلاوة»")],
        "solution": ("A bilingual public site in light and dark with language and currency switchers, and portal.ummahacademy.net for requests, families, students, teachers, sessions, subscriptions and follow-ups. Inside it, Tilawa follows a student’s recitation word by word, with the audio kept on the device.",
                     "موقع عام ثنائي اللغة بوضعين فاتح وداكن مع اختيار اللغة والعملة، وبوابة portal.ummahacademy.net للطلبات والأسر والطلاب والمعلمين والحصص والاشتراكات والمتابعات. وبداخلها «تلاوة» تتابع تلاوة الطالب كلمة بكلمة، والصوت يبقى على الجهاز."),
        "highlights": [
            ("Objections answered under the button: no card needed, female teachers available, cancel anytime", "الاعتراضات مُجاب عنها تحت الزر: لا بطاقة مطلوبة، معلمات متاحات، إلغاء في أي وقت"),
            ("“Needs your attention”: new requests, overdue follow-ups, renewals and failed payments, each with its count", "«يحتاج انتباهك»: الطلبات الجديدة والمتابعات المتأخرة والتجديدات والمدفوعات الفاشلة، كلٌّ بعدده"),
            ("Tilawa marks missed, extra or different words as you recite", "«تلاوة» تعلّم الكلمات الفائتة أو الزائدة أو المختلفة أثناء التلاوة"),
        ],
        "outcome": ("Live at ummahacademy.net with the portal in daily use. Names and figures in the portal screen are blurred; no enrolment numbers are claimed.",
                    "يعمل على ummahacademy.net والبوابة مستخدمة يوميًا. الأسماء والأرقام في شاشة البوابة مموّهة، ولا نزعم أرقام تسجيل."),
        "measure": ("Free-session requests that become a paid subscription", "طلبات الحصص المجانية التي تتحول لاشتراك مدفوع"),
        "screens": [
            ("ummah-dark.webp", ("Website · dark", "الموقع · داكن"), ("One promise and two doors: two free sessions, or a three-minute level test.", "وعد واحد وبابان: حصتان مجانيتان، أو اختبار مستوى من ثلاث دقائق.")),
            ("ummah-home.webp", ("Website · light", "الموقع · فاتح"), ("The same page by day, with objections answered under the button.", "الصفحة نفسها نهارًا، والاعتراضات مُجاب عنها تحت الزر.")),
            ("ummah-portal.webp", ("Academy portal", "بوابة الأكاديمية"), ("What needs attention today, and every website request in one place.", "ما يحتاج انتباهك اليوم، وكل طلبات الموقع في مكان واحد.")),
            ("ummah-tilawa.webp", ("Tilawa", "تلاوة"), ("Follows the recitation word by word; audio stays on the device.", "تتابع التلاوة كلمة بكلمة، والصوت يبقى على الجهاز.")),
        ],
    },
    {
        "id": "nasaq", "acc": "violet",
        "name": ("Nasaq PMO", "نسق PMO"),
        "kicker": ("Enterprise · Strategy execution", "مؤسسي · تنفيذ الاستراتيجية"),
        "client": ("Studio product for PMOs and strategy offices", "منتج من الاستوديو لمكاتب إدارة المشاريع والاستراتيجية"),
        "year": "2026",
        "status": ("Pilot", "تجريبي"),
        "disciplines": ["digital", "tech", "special"],
        "url": "https://nasaq-pmo.vercel.app",
        "one": ("Portfolio management and strategy execution that connects goals to projects to impact, with a daily briefing of what needs a decision.",
                "إدارة المحافظ وتنفيذ الاستراتيجية بربط الأهداف بالمشاريع بالأثر، مع موجز يومي لما يحتاج قرارًا."),
        "challenge": ("Strategy offices track goals in one place, projects in another and decisions in email. Leaders cannot see which decisions are blocking delivery, or which projects to fund under a budget cap.",
                      "مكاتب الاستراتيجية تتابع الأهداف في مكان والمشاريع في مكان آخر والقرارات في البريد. لا يرى القادة أي القرارات تعطّل التنفيذ، ولا أي المشاريع تُموَّل تحت سقف الميزانية."),
        "approach": ("Framed on TOGAF ADM and NORA 2.0 with PDPL, NCA-ECC and NDMO in mind. Decision intelligence is built foundation-first: money handled in one place (rounded, never truncated), a missing budget reported as missing rather than read as zero, and frozen snapshots that carry no names or free text.",
                     "مبني على إطار TOGAF ADM ومعيار NORA 2.0 مع مراعاة نظام حماية البيانات الشخصية وضوابط الأمن السيبراني ومكتب إدارة البيانات الوطنية. ذكاء القرار بُني من الأساس: المال يُعالَج في مكان واحد (تقريب لا اقتطاع)، والميزانية الناقصة تُعرض كناقصة لا كصفر، ولقطات مجمّدة لا تحمل أسماء أو نصوصًا حرة."),
        "scope": [("Product & UX design", "تصميم المنتج والتجربة"), ("Next.js + Firebase build", "تطوير Next.js + Firebase"),
                  ("Firestore security rules & tests", "قواعد أمان Firestore واختباراتها"), ("Optimization data foundation", "أساس بيانات التحسين")],
        "solution": ("A Next.js 14 and Firebase app in Arabic RTL with strategy, portfolio and decision views, Firestore rules covered by tests, and a portfolio-optimization foundation that prepares candidate-project runs for an external decision engine.",
                     "تطبيق Next.js 14 وFirebase بالعربية مع شاشات للاستراتيجية والمحافظ والقرارات، وقواعد Firestore مغطاة بالاختبارات، وأساس لتحسين المحافظ يجهّز تشغيلات المشاريع المرشحة لمحرك قرار خارجي."),
        "highlights": [
            ("Daily briefing of what needs you", "موجز يومي لما يحتاجك"),
            ("Eleven readiness codes explain why a run is blocked", "أحد عشر رمز جاهزية تشرح سبب تعطّل التشغيل"),
            ("Money in halalas, rounding rules in one module", "المال بالهللات وقواعد التقريب في وحدة واحدة"),
        ],
        "outcome": ("Pilot live; the optimization foundation is merged with no run-starting page yet, by design, until the approve-and-apply step is specified.",
                    "النسخة التجريبية تعمل، وأساس التحسين مدمج دون صفحة لتشغيله بعد، عمدًا، حتى تُحدَّد خطوة الاعتماد والتطبيق."),
        "measure": ("Decisions closed before their due date", "القرارات المغلقة قبل موعدها"),
        "screens": [
            ("nasaq.webp", ("Dashboard", "لوحة المتابعة"), ("Goals, portfolio and the decisions waiting on you.", "الأهداف والمحفظة والقرارات التي تنتظرك.")),
        ],
    },
    {
        "id": "rawnaq", "acc": "pink",
        "name": ("Rawnaq", "رونق"),
        "kicker": ("Desktop tool · Audio restoration", "أداة سطح مكتب · ترميم صوتي"),
        "client": ("Studio product", "منتج من الاستوديو"),
        "year": "2026",
        "status": ("In development · v0.1", "قيد التطوير · v0.1"),
        "disciplines": ["digital", "tech"],
        "url": "",
        "one": ("Offline restoration of old Quran recitation recordings, entirely on your own machine: no account, no server, no internet after install.",
                "ترميم تسجيلات التلاوات القديمة دون اتصال وعلى جهازك بالكامل: لا حساب ولا خادم ولا إنترنت بعد التثبيت."),
        "challenge": ("Historic recitations live on hissing tapes. Generic speech denoisers treat long held notes and mosque reverb as noise and erase the reciter.",
                      "التلاوات التاريخية محفوظة على أشرطة مليئة بالتشويش. ومزيلات الضوضاء العامة تعامل المدود الطويلة وصدى المسجد كضوضاء فتمحو صوت القارئ."),
        "approach": ("Filter, never generate. Diagnose first, repair with classic DSP, detect the voice independently of the denoiser, then denoise while holding back where a voice was found, and let the user audit by ear what was removed.",
                     "نُرشِّح ولا نُولِّد. التشخيص أولًا، ثم الإصلاح بمعالجة إشارة كلاسيكية، ثم اكتشاف الصوت بشكل مستقل عن مزيل الضوضاء، ثم إزالة الضوضاء مع التراجع حيث وُجد صوت، وترك المستخدم يراجع بأذنه ما أُزيل."),
        "scope": [("Product & interface design", "تصميم المنتج والواجهة"), ("Audio-tool UX", "تجربة أدوات الصوت"),
                  ("Arabic RTL desktop UI", "واجهة سطح مكتب عربية"), ("Rust audio core & Tauri shell", "نواة صوتية بـ Rust وغلاف Tauri")],
        "solution": ("A Tauri 2 desktop app with a Rust core: diagnosis, dropout and click repair, hum removal, a speech network plus pitch detector, DeepFilterNet 3 on the CPU with the model embedded, a quality gate, and 32-bit WAV or 24-bit FLAC export. Each stage is cached, so changing strength is instant.",
                     "تطبيق سطح مكتب بـ Tauri 2 ونواة Rust: تشخيص، وإصلاح الانقطاعات والطقطقات، وإزالة الطنين، وشبكة كلام مع كاشف طبقة، وDeepFilterNet 3 على المعالج بنموذج مدمج، وبوابة جودة، وتصدير WAV ‏32 بت أو FLAC ‏24 بت. كل مرحلة مخزّنة مؤقتًا فيصبح تغيير القوة فوريًا."),
        "highlights": [
            ("Four aligned tracks: original, restored, removed, voice", "أربعة مسارات متوازية: الأصلي والمرمَّم والمُزال والصوت"),
            ("A plain-language gate: “listen before you approve”", "بوابة بلغة واضحة: «استمع قبل أن تعتمد»"),
            ("Benchmark harness that scores other engines too", "منظومة قياس تقيّم المحركات الأخرى أيضًا"),
        ],
        "outcome": ("Working v0.1 on Windows with a benchmark suite in the repository. Not yet released publicly.",
                    "نسخة v0.1 عاملة على ويندوز مع حزمة قياس في المستودع. لم تُطرح للعامة بعد."),
        "measure": ("Sessions exported after the user listened to the removed track", "الجلسات المُصدَّرة بعد استماع المستخدم للمسار المُزال"),
        "screens": [
            ("rn-2-processed.webp", ("Session", "الجلسة"), ("Original, restored, removed and voice on one timeline.", "الأصلي والمرمَّم والمُزال والصوت على خط زمني واحد.")),
            ("rn-p2-denoise.webp", ("Denoise", "إزالة الضوضاء"), ("The pipeline is the navigation.", "مسار المعالجة هو الملاحة.")),
            ("rn-p3-master.webp", ("Master", "الإتقان النهائي"), ("One hero number in a dot-matrix readout.", "رقم رئيسي واحد بعرض نقطي.")),
            ("rn-0-empty.webp", ("First launch", "أول تشغيل"), ("Offline from the first screen.", "دون اتصال من أول شاشة.")),
        ],
    },
]

MORE = [
    {"name": ("Ehteraf Clinic", "احتراف"), "cat": "health", "status": ("Prototype · mock data", "نموذج أولي · بيانات تجريبية"),
     "one": ("Multi-branch physiotherapy clinic platform: executive dashboard, patients, scheduling, finance, inventory and HR in Arabic RTL and English.", "منصة عيادات علاج طبيعي متعددة الفروع: لوحة تنفيذية ومرضى ومواعيد ومالية ومخزون وموارد بشرية بالعربية والإنجليزية."),
     "img": "ehteraf-dash.webp", "url": "https://ehteraf-clinic.vercel.app", "stack": "Next.js · TypeScript · Tailwind"},
    {"name": ("Ohda", "عُهدة"), "cat": "privacy", "status": ("In development", "تحت التطوير"),
     "one": ("An encrypted family file for Egyptians working in the Gulf: if you were suddenly gone, your family would know where to start. Content never leaves the browser.", "ملف عائلي مشفّر للمصريين العاملين في الخليج: لو غبت فجأة، أهلك يعرفوا يبدأوا منين. المحتوى لا يغادر المتصفح."),
     "img": "ohda-hero.webp", "url": "https://ohda-ui-update.vercel.app", "stack": "React · Web Crypto · no accounts"},
    {"name": ("Saydaliyati", "صيدليتي"), "cat": "health", "status": ("Built · in review", "مكتمل البناء · قيد المراجعة"),
     "one": ("Pharmacy SaaS: POS, FEFO batches, goods receipt, customer ledger and a deterministic drug-interaction gate, on a NestJS modular monolith with tenant isolation.", "SaaS للصيدليات: نقطة بيع وتشغيلات FEFO واستلام بضائع ودفتر عملاء وبوابة تداخلات دوائية حتمية، على نواة NestJS معيارية مع عزل المستأجرين."),
     "img": "pharm-dash.webp", "url": "", "stack": "NestJS · Prisma · PostgreSQL RLS · Next.js"},
    {"name": ("Bayan Farm", "بيان المزرعة"), "cat": "ops", "status": ("In use · pilot", "قيد الاستخدام · تجريبي"),
     "one": ("Offline-capable livestock management PWA for goats and sheep, with an Android build, role-based database rules and a demo mode that never touches live data.", "تطبيق ويب تقدّمي لإدارة الماعز والأغنام يعمل دون اتصال، مع نسخة أندرويد وقواعد بيانات حسب الدور ووضع تجريبي لا يلمس البيانات الحية."),
     "img": "farm.webp", "url": "", "stack": "Vanilla JS · Firebase · Capacitor"},
    {"name": ("Mahtool", "محتول"), "cat": "tools", "status": ("Live", "يعمل"),
     "one": ("Speech-to-text studio: upload or record, get clean editable text. Four engines behind one route take over from each other on rate limits or failures; keys never reach the browser.", "استوديو تحويل الكلام إلى نص: ارفع أو سجّل واحصل على نص نظيف قابل للتعديل. أربعة محركات خلف مسار واحد يتسلّم كلٌّ منها من الآخر عند التعثّر، والمفاتيح لا تصل للمتصفح."),
     "img": "mahtool-studio.webp", "url": "", "stack": "Next.js · Deepgram · Gladia · AssemblyAI · Speechmatics"},
    {"name": ("Axiom", "أكسيوم"), "cat": "research", "status": ("Live", "يعمل"),
     "one": ("Bilingual academic platform for a statistician and researcher: publications, research areas linked to evidence, a lab and metrics, every number shown with its source and date.", "منصة أكاديمية ثنائية اللغة لباحث إحصائي: المنشورات ومجالات البحث مربوطة بالأدلة ومختبر ومؤشرات، وكل رقم معروض بمصدره وتاريخه."),
     "img": "ax-hero.webp", "url": "https://ibrahim-taha-axiom.vercel.app", "stack": "Editorial site · EN / AR · dark / light"},
    {"name": ("Craft Egypt", "تراث حي"), "cat": "commerce", "status": ("Live", "يعمل"),
     "one": ("A living archive and store for Egyptian handmade crafts, where every piece carries its maker’s name, region and lead time.", "أرشيف حي ومتجر للحرف اليدوية المصرية، كل قطعة فيه تحمل اسم صانعها ومنطقتها ومدة تنفيذها."),
     "img": "craft-product.webp", "url": "https://craft-egypt.vercel.app", "stack": "Marketplace · 15 crafts · 10 regions"},
    {"name": ("Art Reflection", "آرت ريفلكشن"), "cat": "commerce", "status": ("Demo store · nothing is charged", "متجر تجريبي · لا يتم أي دفع"),
     "one": ("Framed art, ready to hang. A wall studio lets you hang the works on your own wall at real size before you order.", "لوحات مؤطّرة جاهزة للتعليق. استوديو الحائط يتيح لك تعليق الأعمال على حائطك بمقاسها الحقيقي قبل الطلب."),
     "img": "art-studio.webp", "url": "https://art-reflection.vercel.app/ar", "stack": "E-commerce · AR / EN"},
    {"name": ("Rifq", "رفق"), "cat": "wellbeing", "status": ("In development", "تحت التطوير"),
     "one": ("A calm habit-recovery space: help one tap away, locked sections that say why, a quick-hide button and three themes.", "مساحة هادئة للتعافي من العادات: المساعدة على بُعد نقرة، وأقسام مقفلة تقول السبب، وزر إخفاء سريع وثلاثة أوضاع للعرض."),
     "img": "rifq.webp", "url": "https://rifq-ui.vercel.app", "stack": "UI/UX design · virtual data"},
]
# Brand worlds: identity-led storefronts.
BRANDS = [
    {"name": ("Maqloob", "مقلوب"), "img": "maqloob.webp", "url": "https://maqloop.vercel.app", "acc": "teal",
     "one": ("Independent streetwear in numbered drops. Egyptian street-talk headlines, a hand-drawn wordmark, sticker colours on cream.", "ملابس شارع مستقلة في إصدارات مرقّمة. عناوين بلغة الشارع المصري، وشعار مرسوم باليد، وألوان ملصقات على خلفية كريمية."),
     "around": ("Proof: every piece is numbered with a certificate, the founding drop is 25 pieces, and “help me choose” handles sizing.", "الإثبات: كل قطعة مرقّمة بشهادة، والإصدار الأول ٢٥ قطعة، و«ساعدني أختار» يتولى المقاسات.")},
    {"name": ("Cindar", "سندار"), "img": "cindar.webp", "url": "https://cindar-web.vercel.app", "acc": "gold",
     "one": ("Egyptian luxury perfumes, each one a story from “the book of Cindar”. Warm amber and wood, a calligraphic mark, a classical serif for numbers.", "عطور مصرية فاخرة، كل عطر حكاية من «كتاب سندار». كهرماني وخشبي دافئ، وعلامة بالخط العربي، وخط كلاسيكي للأرقام."),
     "around": ("Trying before buying: start with a tester, pick a scent in a one-minute quiz, pay on delivery.", "التجربة قبل الشراء: ابدأ بعيّنة، واختر عطرك في اختبار من دقيقة، وادفع عند الاستلام.")},
    {"name": ("Oltrè Collective", "أولتري"), "img": "oltre.webp", "url": "https://momo-shop.vercel.app", "acc": "pink",
     "one": ("Urban menswear in English. Photo-led, heavy condensed type, one hot orange on near-black: gritty, confident, direct.", "أزياء رجالية حضرية بالإنجليزية. تقودها الصورة، بخط عريض مضغوط ولون برتقالي واحد على شبه أسود: خشن وواثق ومباشر."),
     "around": ("The drop: one seasonal story on the first screen, then the latest pieces, then the community.", "الإصدار: قصة موسمية واحدة في الشاشة الأولى، ثم أحدث القطع، ثم المجتمع.")},
]
# The featured cases also appear in the index.
CAT = {"health": ("Healthcare", "الرعاية الصحية"), "commerce": ("Commerce", "التجارة"), "ops": ("Operations", "العمليات"),
       "tools": ("Tools", "الأدوات"), "privacy": ("Privacy", "الخصوصية"), "edu": ("Education", "التعليم"), "arch": ("Architecture", "المعمارية"),
       "research": ("Research", "البحث"), "wellbeing": ("Wellbeing", "العافية"), "brand": ("Brand worlds", "عوالم العلامات")}
FEATURED_CAT = {"istirdad": "health", "npf": "commerce", "erp": "ops", "physio": "arch", "hlos": "edu", "nasaq": "ops", "rawnaq": "tools", "ummah": "edu"}


def img_src(name):
    if name.startswith("local:"):
        return ("/assets/media/profile/" if name.endswith("physio-erd.webp") else ART) + name[6:]
    return SHOT + name


# --------------------------------------------------------------------------
# Render helpers
# --------------------------------------------------------------------------
def chapter_head(num, eyebrow, title, lead=None):
    h = (f'<header class="ch-head reveal"><p class="eyebrow"><span class="ch-num">{num}</span>{t(*eyebrow)}</p>'
         f'<h2 class="ch-title">{t(*title)}</h2>')
    if lead:
        h += f'<p class="ch-lead">{t(*lead)}</p>'
    return h + "</header>"


def render_caps():
    tabs, panels = [], []
    for i, c in enumerate(CAPS):
        sel = "true" if i == 0 else "false"
        tabs.append(f'<button class="cap-tab" role="tab" id="tab-{c["id"]}" aria-controls="cap-{c["id"]}" aria-selected="{sel}" data-acc="{c["acc"]}" tabindex="{0 if i == 0 else -1}">'
                    f'<span class="cap-n">{c["n"]}</span><span class="cap-name">{t(*c["name"])}</span></button>')
        groups = "".join(f'<div class="cap-group"><h4>{t(*g)}</h4>{ul(items)}</div>' for g, items in c["groups"])
        panels.append(
            f'<div class="cap-panel" role="tabpanel" id="cap-{c["id"]}" aria-labelledby="tab-{c["id"]}" data-acc="{c["acc"]}"{"" if i == 0 else " hidden"}>'
            f'<figure class="cap-media"><img src="{c["img"]}" alt="" loading="lazy" decoding="async"><figcaption>{t(*ILLU)}</figcaption></figure>'
            f'<div class="cap-body"><p class="cap-kicker">{c["n"]} — {t(*c["name"])}</p><h3>{t(*c["head"])}</h3><p class="cap-lead">{t(*c["lead"])}</p>'
            f'<div class="cap-groups">{groups}</div></div></div>')
    return f'<div class="caps reveal"><div class="cap-tabs" role="tablist" aria-label="Capabilities">{"".join(tabs)}</div><div class="cap-panels">{"".join(panels)}</div></div>'


def render_case(i, c):
    n = f"{i + 1:02d}"
    disc = {"brand": ("Brand", "العلامة"), "digital": ("Product", "المنتج"), "tech": ("Technology", "التقنية"), "special": ("Specialist", "متخصص")}
    chips = "".join(f'<span class="chip chip--{d}">{t(*disc[d])}</span>' for d in c["disciplines"])
    link = (f'<a class="case-link" href="{c["url"]}" target="_blank" rel="noopener">{escape(c["url"].replace("https://", ""))} <span aria-hidden="true">↗</span></a>' if c["url"] else "")
    tabs, frames, notes = [], [], []
    for j, (src, label, note) in enumerate(c["screens"]):
        on = j == 0
        tabs.append(f'<button class="scr-tab" type="button" data-i="{j}" aria-pressed="{str(on).lower()}">{t(*label)}</button>')
        frames.append(f'<img class="scr-img{" is-on" if on else ""}" data-i="{j}" src="{img_src(src)}" alt="{escape(label[0])}" data-alt-ar="{escape(label[1])}" loading="lazy" decoding="async">')
        notes.append(f'<p class="scr-note{" is-on" if on else ""}" data-i="{j}"><b>{j + 1:02d}</b> {t(*note)}</p>')
    host = c["url"].replace("https://", "") if c["url"] else c["name"][0].lower() + " · build"
    gallery = (f'<div class="gallery" data-gallery>'
               f'<div class="browser"><div class="browser-bar"><i></i><i></i><i></i><span>{escape(host)}</span>'
               f'<button class="zoom" type="button" aria-label="Enlarge screen" data-zoom>⤢</button></div>'
               f'<div class="browser-view">{"".join(frames)}</div></div>'
               f'<div class="scr-tabs" role="group" aria-label="Screens">{"".join(tabs)}</div>'
               f'<div class="scr-notes" aria-live="polite">{"".join(notes)}</div></div>')
    scope = "".join(f"<li>{t(*s)}</li>" for s in c["scope"])
    hl = "".join(f"<li>{t(*h)}</li>" for h in c["highlights"])
    return f'''
<article class="case" id="case-{c["id"]}" data-acc="{c["acc"]}">
  <div class="case-top reveal">
    <p class="case-index">{t("Case study", "دراسة حالة")} <b>{n}</b><span class="of">/ {len(CASES):02d}</span></p>
    <h3 class="case-name">{t(*c["name"])}</h3>
    <p class="case-one">{t(*c["one"])}</p>
    <dl class="case-meta">
      <div><dt>{t("Client / organization", "العميل / الجهة")}</dt><dd>{t(*c["client"])}</dd></div>
      <div><dt>{t("Industry", "القطاع")}</dt><dd>{t(*c["kicker"])}</dd></div>
      <div><dt>{t("Year", "السنة")}</dt><dd>{c["year"]}</dd></div>
      <div><dt>{t("Status", "الحالة")}</dt><dd><span class="status">{t(*c["status"])}</span></dd></div>
    </dl>
    <div class="case-chips">{chips}{link}</div>
  </div>
  <div class="case-grid">
    <div class="case-story reveal">
      <section><h4>{t("The challenge", "التحدي")}</h4><p>{t(*c["challenge"])}</p></section>
      <section><h4>{t("Our approach", "منهجيتنا")}</h4><p>{t(*c["approach"])}</p></section>
      <section><h4>{t("Scope of work", "نطاق العمل")}</h4><ul class="scope">{scope}</ul></section>
      <section><h4>{t("The solution", "الحل")}</h4><p>{t(*c["solution"])}</p></section>
    </div>
    <div class="case-visual reveal">{gallery}
      <section class="case-hl"><h4>{t("Project highlights", "أبرز ما في المشروع")}</h4><ul class="list">{hl}</ul></section>
      <section class="case-out"><h4>{t("Outcome", "المخرجات")}</h4><p>{t(*c["outcome"])}</p>
        <p class="measure"><span class="lbl">{t("To measure", "سيُقاس بـ")}</span>{t(*c["measure"])}</p></section>
    </div>
  </div>
</article>'''


def render_case_cards():
    out = []
    for i, c in enumerate(CASES):
        img = img_src(c["screens"][0][0])
        out.append(f'''<li class="wcard reveal" data-acc="{c["acc"]}">
  <a href="#case-{c["id"]}" data-open-case="{c["id"]}" class="wcard-link">
    <span class="wcard-img"><img src="{img}" alt="" loading="lazy" decoding="async"></span>
    <span class="wcard-body">
      <span class="wcard-n">{i + 1:02d}</span>
      <span class="wcard-name">{t(*c["name"])}</span>
      <span class="wcard-kicker">{t(*c["kicker"])}</span>
      <span class="wcard-status"><span class="status">{t(*c["status"])}</span></span>
      <span class="wcard-open">{t("Open case study", "افتح دراسة الحالة")} <span class="flip" aria-hidden="true">→</span></span>
    </span>
  </a>
</li>''')
    return '<ul class="wcards">' + "".join(out) + "</ul>"


def render_brands():
    out = []
    for b in BRANDS:
        host = b["url"].replace("https://", "")
        out.append(f'''<li class="bcard reveal" data-acc="{b["acc"]}">
  <div class="bcard-img"><img src="{SHOT + b["img"]}" alt="{escape(b["name"][0])}" loading="lazy" decoding="async"></div>
  <div class="bcard-body"><h3>{t(*b["name"])}</h3><p>{t(*b["one"])}</p>
  <p class="bcard-around"><b>{t("Built around", "مبني حول")}</b> {t(*b["around"])}</p>
  <a class="case-link" href="{b["url"]}" target="_blank" rel="noopener">{escape(host)} <span aria-hidden="true">↗</span></a></div>
</li>''')
    return '<ul class="bcards">' + "".join(out) + "</ul>"


def render_index():
    rows = []
    for c in CASES:
        cat = FEATURED_CAT[c["id"]]
        rows.append((c["name"], cat, c["status"], c["one"], img_src(c["screens"][0][0]), f'#case-{c["id"]}', c["url"], True, ""))
    for m in MORE:
        rows.append((m["name"], m["cat"], m["status"], m["one"], SHOT + m["img"], "", m["url"], False, m["stack"]))
    for b in BRANDS:
        rows.append((b["name"], "brand", ("Live storefront", "متجر يعمل"), b["one"], SHOT + b["img"], "", b["url"], False, ""))
    cats = sorted({r[1] for r in rows}, key=list(CAT).index)
    chips = [f'<button class="filter" type="button" data-f="all" aria-pressed="true">{t("All", "الكل")} <span class="cnt">{len(rows)}</span></button>']
    for k in cats:
        cnt = sum(1 for r in rows if r[1] == k)
        chips.append(f'<button class="filter" type="button" data-f="{k}" aria-pressed="false">{t(*CAT[k])} <span class="cnt">{cnt}</span></button>')
    cards = []
    for name, cat, status, one, img, anchor, url, feat, stack in rows:
        acts = []
        if anchor:
            acts.append(f'<a href="{anchor}" data-open-case="{anchor[6:]}">{t("Open case", "افتح دراسة الحالة")} <span aria-hidden="true">→</span></a>')
        if url:
            acts.append(f'<a href="{url}" target="_blank" rel="noopener">{t("Live", "مباشر")} <span aria-hidden="true">↗</span></a>')
        cards.append(f'''<li class="card reveal" data-cat="{cat}">
  <div class="card-img"><img src="{img}" alt="" loading="lazy" decoding="async"></div>
  <div class="card-body"><p class="card-cat">{t(*CAT[cat])}{" · " + t("Featured", "مميّز") if feat else ""}</p>
  <h3>{t(*name)}</h3><p class="card-status">{t(*status)}</p><p class="card-one">{t(*one)}</p>
  {f'<p class="card-stack">{escape(stack)}</p>' if stack else ""}
  <div class="card-acts">{"".join(acts)}</div></div></li>''')
    return f'<div class="filters reveal" role="group" aria-label="Filter work">{"".join(chips)}</div><ul class="cards">{"".join(cards)}</ul>'


def grid_items(items, cls="tiles", numbered=True):
    out = []
    for i, (h, p) in enumerate(items):
        num = f'<span class="tile-n">{i + 1:02d}</span>' if numbered else ""
        out.append(f'<li class="tile reveal">{num}<h3>{t(*h)}</h3><p>{t(*p)}</p></li>')
    return f'<ul class="{cls}">' + "".join(out) + "</ul>"


PRINCIPLES3 = [
    (("Strategy before execution", "الاستراتيجية قبل التنفيذ"), ("Every project begins with the business, its audience, its constraints and the decision it needs to improve. We define the problem before choosing the solution.", "يبدأ كل مشروع بفهم العمل وجمهوره وقيوده والقرار الذي يحتاج تحسينه. نحدّد المشكلة قبل اختيار الحل.")),
    (("Systems over isolated deliverables", "أنظمة لا مخرجات معزولة"), ("From brand guidelines and reusable components to modular software and operational workflows, our work is structured to extend beyond the first project.", "من أدلة الهوية والمكوّنات القابلة لإعادة الاستخدام إلى البرمجيات المعيارية ومسارات التشغيل، نبني عملنا ليمتد إلى ما بعد المشروع الأول.")),
    (("Business value over complexity", "القيمة قبل التعقيد"), ("More features, pages and deliverables do not automatically create better outcomes. We recommend what the need actually calls for.", "المزيد من الميزات والصفحات والمخرجات لا يصنع نتائج أفضل تلقائيًا. نوصي بما تتطلبه الحاجة فعلًا.")),
]
INTEGRATED = [
    (("Digital launch & venture development", "الإطلاق الرقمي وبناء المشاريع الجديدة"), ("For a new business, product or digital initiative: proposition and audience, brand strategy and identity, website or platform, product experience, implementation, launch assets and handover.", "لمشروع أو منتج أو مبادرة رقمية جديدة: عرض القيمة والجمهور، واستراتيجية العلامة وهويتها، والموقع أو المنصة، وتجربة المنتج، والتنفيذ، ومواد الإطلاق والتسليم.")),
    (("Business platform development", "تطوير منصات الأعمال"), ("Connecting customer-facing experiences with internal operations: workflow assessment, system architecture, platform UX/UI, custom development, integration, dashboards, testing and documentation.", "ربط تجارب العملاء بالعمليات الداخلية: تقييم سير العمل، ومعمارية النظام، وتجربة وواجهة المنصة، والتطوير المخصّص، والتكامل، ولوحات المتابعة، والاختبار والتوثيق.")),
    (("Brand & digital transformation", "تحوّل العلامة والتحوّل الرقمي"), ("For established organizations whose brand, communication and digital infrastructure need to evolve together: assessment, identity, redesign, modernization, automation and a technology roadmap.", "للمؤسسات القائمة التي تحتاج أن تتطور علامتها وتواصلها وبنيتها الرقمية معًا: التقييم، والهوية، وإعادة التصميم، والتحديث، والأتمتة، وخريطة طريق تقنية.")),
]
PHASES = [
    ("01", ("Discover & define", "الاكتشاف والتحديد"), [("Stakeholder discussions", "نقاشات مع أصحاب المصلحة"), ("Business and audience context", "سياق العمل والجمهور"), ("Requirements and constraints", "المتطلبات والقيود"), ("Scope and deliverable alignment", "مواءمة النطاق والمخرجات")],
     ("A shared understanding of the problem, the direction and the boundaries.", "فهم مشترك للمشكلة والاتجاه وحدود المشروع.")),
    ("02", ("Strategize & structure", "الاستراتيجية والهيكلة"), [("Strategic direction and solution definition", "التوجه الاستراتيجي وتعريف الحل"), ("Information and system architecture", "هيكلة المعلومات والنظام"), ("Creative and technical direction", "التوجيه الإبداعي والتقني"), ("Milestone definition", "تحديد المراحل")],
     ("An agreed framework for how the project will be designed, built and delivered.", "إطار متفق عليه لطريقة تصميم المشروع وبنائه وتسليمه.")),
    ("03", ("Design & build", "التصميم والبناء"), [("Concept development", "تطوير المفهوم"), ("Brand and interface design", "تصميم العلامة والواجهات"), ("Prototyping and development", "النماذج الأولية والتطوير"), ("Reviews and iterative refinement", "المراجعات والتحسين المتكرر")],
     ("A working solution aligned with the agreed scope.", "حل عامل متوافق مع النطاق المتفق عليه.")),
    ("04", ("Validate & handover", "التحقق والتسليم"), [("Implementation review", "مراجعة التنفيذ"), ("Functional, responsive and usability checks", "فحوص الوظائف والتجاوب وسهولة الاستخدام"), ("Documentation and asset organization", "التوثيق وتنظيم الأصول"), ("Deployment and handover", "النشر والتسليم")],
     ("A documented, usable deliverable ready to operate or extend.", "مخرَج موثّق وقابل للاستخدام جاهز للتشغيل أو التطوير.")),
]
MODEL = [
    (("Defined scope", "نطاق محدد"), ("An agreed understanding of the work, deliverables, boundaries and requirements.", "فهم متفق عليه للعمل والمخرجات والحدود والمتطلبات.")),
    (("Clear milestones", "مراحل واضحة"), ("Stages that let stakeholders review progress and decide at the right time.", "مراحل تتيح لأصحاب المصلحة مراجعة التقدم واتخاذ القرار في الوقت المناسب.")),
    (("Direct leadership", "قيادة مباشرة"), ("The founder responsible for the discipline leads the engagement.", "يقود المشروع المؤسس المسؤول عن التخصص بنفسه.")),
    (("Integrated collaboration", "تعاون متكامل"), ("Creative and technical work coordinated under one brief.", "العمل الإبداعي والتقني منسّق تحت موجز واحد.")),
    (("Transparent deliverables", "مخرجات شفافة"), ("You receive the agreed outputs, documentation and handover materials.", "تستلم المخرجات والوثائق ومواد التسليم المتفق عليها.")),
    (("Practical continuity", "استمرارية عملية"), ("Post-launch support, maintenance or a scoped next phase, where required.", "دعم بعد الإطلاق أو صيانة أو مرحلة تالية محددة النطاق عند الحاجة.")),
]
PRINCIPLES8 = [
    (("Purposeful design", "تصميم له غاية"), ("Every decision supports a defined user, business or communication objective.", "كل قرار يخدم هدفًا محددًا للمستخدم أو العمل أو التواصل.")),
    (("System thinking", "التفكير المنظومي"), ("Coherent systems, reusable components and clear rules.", "أنظمة متماسكة ومكوّنات قابلة لإعادة الاستخدام وقواعد واضحة.")),
    (("Technical clarity", "الوضوح التقني"), ("Understandable, maintainable, appropriately structured solutions.", "حلول مفهومة وقابلة للصيانة ومبنية بما يناسب بيئتها.")),
    (("Accessibility & usability", "الإتاحة وسهولة الاستخدام"), ("Real users, clear interactions, practical accessibility.", "مستخدمون حقيقيون وتفاعلات واضحة وإتاحة عملية.")),
    (("Multilingual readiness", "الجاهزية متعددة اللغات"), ("Arabic and English as distinct experiences, with real RTL and LTR behavior.", "العربية والإنجليزية كتجربتين مستقلتين بسلوك حقيقي من اليمين لليسار والعكس.")),
    (("Scalable foundations", "أسس قابلة للتوسع"), ("Ready for what comes next, without unnecessary complexity now.", "جاهزة لما بعد، دون تعقيد غير لازم الآن.")),
    (("Responsible technology", "تقنية مسؤولة"), ("AI and automation assessed for reliability, review and human oversight.", "الذكاء الاصطناعي والأتمتة يُقيَّمان من حيث الموثوقية والمراجعة والإشراف البشري.")),
    (("Honest delivery", "تسليم صادق"), ("We separate proposals, completed work, verified outcomes and what still needs validation.", "نفصل بين المقترح والمنجز والنتيجة المؤكدة وما يحتاج تحققًا.")),
]
CLIENTS = [
    (("Founders & startups", "المؤسسون والشركات الناشئة"), ("Defining a position, a brand or a digital product from the ground up.", "بناء تموضع أو علامة أو منتج رقمي من الصفر.")),
    (("Growing businesses & SMEs", "الشركات النامية والمنشآت الصغيرة والمتوسطة"), ("Stronger brand consistency, digital presence and connected operations.", "اتساق أقوى للعلامة وحضور رقمي وعمليات مترابطة.")),
    (("Corporate & enterprise", "الشركات والمؤسسات الكبرى"), ("Technology planning, enterprise architecture and integration.", "التخطيط التقني والمعمارية المؤسسية والتكامل.")),
    (("Healthcare organizations", "مؤسسات الرعاية الصحية"), ("Digital solutions, technology advisory and better workflows.", "حلول رقمية واستشارات تقنية ومسارات عمل أفضل.")),
    (("Product & technology teams", "فرق المنتج والتقنية"), ("A partner across product design and engineering.", "شريك يعمل عبر تصميم المنتج والهندسة.")),
    (("Marketing & commercial teams", "فرق التسويق والمبيعات"), ("Brand systems, packaging and digital experiences.", "أنظمة العلامة والتغليف والتجارب الرقمية.")),
]
WHY = [
    (("Creative & technical leadership in one studio", "قيادة إبداعية وتقنية في استوديو واحد"), ("Brand, product and technology decisions coordinated from the start, not reconciled after.", "قرارات العلامة والمنتج والتقنية تُنسَّق من البداية لا تُرقَّع بعدها.")),
    (("Direct founder involvement", "مشاركة مباشرة من المؤسسين"), ("Direct access to the strategic, creative and technical decision-makers.", "وصول مباشر لصنّاع القرار الاستراتيجي والإبداعي والتقني.")),
    (("Strategy connected to implementation", "استراتيجية مربوطة بالتنفيذ"), ("Recommendations that become deliverables, not shelf documents.", "توصيات تتحول لمخرجات لا لوثائق على الرف.")),
    (("A flexible scope", "نطاق مرن"), ("A focused service, a complete project or a multi-discipline initiative.", "خدمة محددة أو مشروع كامل أو مبادرة متعددة التخصصات.")),
    (("Arabic & English by design", "العربية والإنجليزية بالتصميم"), ("RTL/LTR as part of the architecture, not a translation layer.", "اتجاه الكتابة جزء من المعمارية لا طبقة ترجمة.")),
    (("Business-oriented thinking", "تفكير موجّه للأعمال"), ("We start from the need and define what the project must deliver.", "نبدأ من الحاجة ونحدد ما يجب أن يقدمه المشروع.")),
    (("Structured delivery", "تسليم منظّم"), ("Clear scopes, milestones, documented deliverables and direct ownership.", "نطاقات ومراحل واضحة ومخرجات موثّقة وملكية مباشرة.")),
]
FOUNDERS = [
    {"img": "founder-ahmed.webp", "name": "Ahmed M. Bedeer", "name_ar": "أحمد م. بدير",
     "role": ("Co-founder & Managing Partner · Enterprise Architect · Solution Architect", "شريك مؤسس وشريك إداري · معماري مؤسسي · معماري حلول"),
     "bio": ("Leads technology architecture, enterprise systems, healthcare digital transformation, data and technical advisory, translating organizational complexity into structured decisions and practical implementation frameworks.",
             "يقود معمارية التقنية والأنظمة المؤسسية والتحوّل الرقمي الصحي والبيانات والاستشارات التقنية، ويحوّل تعقيد المؤسسات إلى قرارات منظّمة وأطر تنفيذ عملية."),
     "areas": [("Enterprise Architecture", "المعمارية المؤسسية"), ("Solution Architecture", "معمارية الحلول"), ("Healthcare Technology", "تقنية الرعاية الصحية"), ("Digital Transformation", "التحوّل الرقمي"), ("Data & Cloud Strategy", "استراتيجية البيانات والسحابة"), ("Technology Governance", "حوكمة التقنية")]},
    {"img": "founder-mustafa.webp", "name": "Mustafa Aboalazm", "name_ar": "مصطفى أبو العزم",
     "role": ("Co-founder & Partner · Creative Director · Visual Brand Architect", "شريك مؤسس وشريك · مدير إبداعي · معماري هويات بصرية"),
     "bio": ("Leads brand systems, creative direction, digital product design and website and platform experience, connecting brand strategy and identity with digital experiences that function across real business applications.",
             "يقود أنظمة العلامات والإدارة الإبداعية وتصميم المنتجات الرقمية وتجربة المواقع والمنصات، ويربط استراتيجية العلامة وهويتها بتجارب رقمية تعمل في تطبيقات أعمال حقيقية."),
     "areas": [("Brand Strategy & Identity", "استراتيجية العلامة وهويتها"), ("Visual Systems & Art Direction", "الأنظمة البصرية والتوجيه الفني"), ("Packaging & Creative Applications", "التغليف والتطبيقات الإبداعية"), ("Digital Product Design", "تصميم المنتجات الرقمية"), ("Website & Platform Development", "تطوير المواقع والمنصات"), ("AI Workflows & Automation", "مسارات الذكاء الاصطناعي والأتمتة")]},
]


def render_founders():
    out = []
    for f in FOUNDERS:
        areas = "".join(f"<li>{t(*a)}</li>" for a in f["areas"])
        out.append(f'''<article class="founder reveal">
  <figure><img src="/assets/media/{f["img"]}" alt="{escape(f["name"])}" data-alt-ar="{escape(f["name_ar"])}" loading="lazy" decoding="async"></figure>
  <div><h3>{t(escape(f["name"]), f["name_ar"])}</h3><p class="founder-role">{t(*f["role"])}</p><p>{t(*f["bio"])}</p><ul class="areas">{areas}</ul></div>
</article>''')
    return '<div class="founders">' + "".join(out) + "</div>"


def render_phases():
    tabs, panels = [], []
    for i, (n, name, acts, outcome) in enumerate(PHASES):
        tabs.append(f'<li><button class="phase" type="button" data-i="{i}" aria-pressed="{"true" if i == 0 else "false"}"><span class="phase-num">{n}</span>{t(*name)}</button></li>')
        panels.append(f'<div class="phase-panel{" is-on" if i == 0 else ""}" data-i="{i}"><h3>{t("Phase", "المرحلة")} {n} — {t(*name)}</h3>{ul(acts)}'
                      f'<p class="phase-out"><span class="lbl">{t("Outcome", "المخرَج")}</span>{t(*outcome)}</p></div>')
    return (f'<div class="phases reveal"><ol class="phase-rail">{"".join(tabs)}</ol>'
            f'<div class="phase-track" aria-hidden="true"><i></i></div><div class="phase-panels">{"".join(panels)}</div></div>')


LOGO = (ROOT / "assets/brand/logo-white-horizontal.svg").read_text(encoding="utf-8")
LOGO = LOGO[LOGO.index("<svg"):].replace("<svg", '<svg class="logo-svg" role="img" aria-label="Code &amp; Canvas"', 1)


def page():
    rail = "".join(f'<li><a href="#{cid}" data-ch="{cid}"><span class="rn">{i:02d}</span><span class="rl">{t(en, ar)}</span></a></li>'
                   for i, (cid, en, ar) in enumerate(CHAPTERS))
    cases = "".join(render_case(i, c) for i, c in enumerate(CASES))
    case_view = f'''<div class="case-view" id="case-view" role="dialog" aria-modal="true" aria-labelledby="cv-title">
  <div class="cv-bar">
    <button class="cv-back" type="button" data-cv-close><span aria-hidden="true" class="flip">←</span> {t("All work", "كل الأعمال")}</button>
    <p class="cv-title" id="cv-title">{t("Case study", "دراسة حالة")} <b class="cv-n">01</b> / {len(CASES):02d}</p>
    <div class="cv-nav"><button type="button" data-cv-step="-1" aria-label="Previous case"><span class="flip" aria-hidden="true">←</span></button><button type="button" data-cv-step="1" aria-label="Next case"><span class="flip" aria-hidden="true">→</span></button></div>
  </div>
  <div class="cv-scroll">{cases}</div>
</div>'''
    commit = [("Understand the context.", "افهم السياق."), ("Define the problem.", "حدّد المشكلة."), ("Choose the right direction.", "اختر الاتجاه الصحيح."), ("Build with purpose.", "ابنِ بغاية."), ("Deliver with clarity.", "سلّم بوضوح.")]
    commit_html = "".join(f'<li class="reveal"><span class="mf-num">{i + 1:02d}</span>{t(e, a)}</li>' for i, (e, a) in enumerate(commit))
    return f'''<!doctype html>
<html lang="en" dir="ltr" data-lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Company Profile & Selected Work · Code & Canvas</title>
<meta name="description" content="Code &amp; Canvas company profile: brand systems, digital products, technology &amp; automation and specialist solutions, with selected case studies. Arabic and English.">
<link rel="canonical" href="https://codeandcanvas.net/profile/">
<link rel="alternate" hreflang="en" href="https://codeandcanvas.net/profile/?lang=en">
<link rel="alternate" hreflang="ar" href="https://codeandcanvas.net/profile/?lang=ar">
<meta property="og:title" content="Code &amp; Canvas — Company Profile &amp; Selected Work">
<meta property="og:description" content="Strategy. Design. Technology. We build the brand, the product, and the system around one business outcome.">
<meta property="og:image" content="https://codeandcanvas.net/assets/brand/og-default.png">
<meta property="og:type" content="website">
<meta name="theme-color" content="#07071c">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<script>(function(){{try{{var q=new URLSearchParams(location.search).get('lang');var s=localStorage.getItem('cc-profile-lang');var l=q==='ar'||q==='en'?q:(s||((navigator.language||'').slice(0,2)==='ar'?'ar':'en'));var h=document.documentElement;h.lang=l;h.dir=l==='ar'?'rtl':'ltr';h.dataset.lang=l;h.classList.add('js');}}catch(e){{}}}})();</script>
<link rel="stylesheet" href="/assets/css/fonts.css">
<link rel="stylesheet" href="/assets/css/profile.css">
</head>
<body>
<a class="skip" href="#about">{t("Skip to content", "انتقل إلى المحتوى")}</a>
<div class="progress" aria-hidden="true"><i></i></div>
<header class="topbar">
  <a class="brand" href="/" aria-label="Code &amp; Canvas home">{LOGO}</a>
  <p class="topbar-title">{t("Company Profile &amp; Capabilities", "الملف التعريفي والقدرات")}</p>
  <div class="topbar-acts">
    <a class="btn-ghost btn-work" href="#work">{t("Selected work", "أعمال مختارة")} <span class="btn-count">{len(CASES)}</span></a>
    <button class="btn-ghost" type="button" data-print>{t("Save as PDF", "حفظ PDF")}</button>
    <button class="lang" type="button" data-lang-toggle aria-label="Switch language"><span class="l-en" lang="ar">عربي</span><span class="l-ar" lang="en">English</span></button>
    <a class="btn-primary" href="#contact">{t("Start a project", "ابدأ مشروعًا")}</a>
  </div>
</header>
<nav class="rail" id="rail" aria-label="Chapters"><ol>{rail}</ol></nav>

<main id="main">
<section class="chapter cover" id="cover" data-chapter>
  <div class="cover-bg"><img src="{IMG["cover"]}" alt="" fetchpriority="high"><p class="cover-credit">{t(*ILLU)}</p><div class="grid"></div><div class="glow"></div></div>
  <div class="cover-inner">
    <p class="eyebrow cover-eyebrow">{t("Company profile &amp; capabilities · 2026", "الملف التعريفي والقدرات · 2026")}</p>
    <h1 class="cover-title">{t('Strategy.<br>Design.<br><em>Technology.</em>', 'استراتيجية.<br>تصميم.<br><em>تقنية.</em>')}</h1>
    <p class="cover-lead">{t("We build the brand, the product, and the system around one business outcome.", "نبني العلامة والمنتج والنظام حول نتيجة عمل واحدة.")}</p>
    <ul class="cover-disc">
      <li data-acc="violet">{t("Brand Systems", "أنظمة العلامات")}</li>
      <li data-acc="teal">{t("Digital Products", "المنتجات الرقمية")}</li>
      <li data-acc="pink">{t("Technology &amp; Automation", "التقنية والأتمتة")}</li>
      <li data-acc="gold">{t("Specialist Solutions", "الحلول المتخصصة")}</li>
    </ul>
    <div class="cover-cta">
      <a class="btn-primary btn-lg" href="#work">{t("See selected work", "شاهد أعمالنا المختارة")}</a>
      <a class="btn-ghost btn-lg" href="#about">{t("Read the profile", "اقرأ الملف التعريفي")}</a>
    </div>
    <div class="cover-foot">
      <p>{t("Saudi Arabia · Egypt · Middle East &amp; North Africa", "السعودية · مصر · الشرق الأوسط وشمال أفريقيا")}</p>
      <a class="scroll-cue" href="#about">{t("Use ← → keys, swipe, or the chapter bar", "استخدم الأسهم ← → أو السحب أو شريط الفصول")}</a>
    </div>
  </div>
</section>

<section class="chapter" id="about" data-chapter>
  {chapter_head("01", ("About the studio", "عن الاستوديو"), ("Business development, <em>by design.</em>", "تطوير الأعمال، <em>بالتصميم.</em>"))}
  <div class="about-grid">
    <div class="about-copy reveal">
      <p class="big">{t("Code &amp; Canvas is an independent multidisciplinary studio working at the intersection of business strategy, brand architecture, digital experience and technology.", "كود آند كانفاس استوديو مستقل متعدد التخصصات يعمل عند تقاطع استراتيجية الأعمال ومعمارية العلامة والتجربة الرقمية والتقنية.")}</p>
      <p>{t("We help businesses transform ideas into coherent brands, digital products and operational systems designed to work together. Creative direction and technical engineering sit in the same process, from the first strategic decision through design, development, implementation and handover.", "نساعد الشركات على تحويل الأفكار إلى علامات متماسكة ومنتجات رقمية وأنظمة تشغيل مصمّمة لتعمل معًا. الإدارة الإبداعية والهندسة التقنية في عملية واحدة، من أول قرار استراتيجي حتى التصميم والتطوير والتنفيذ والتسليم.")}</p>
      <p>{t("A brand should be more than a visual identity. A website should be more than a digital brochure. A software platform should be more than a collection of features.", "العلامة أكبر من هوية بصرية. والموقع أكبر من كتيّب رقمي. والمنصة البرمجية أكبر من مجموعة ميزات.")}</p>
      <blockquote>{t("We don’t approach projects as a collection of services. We approach them as opportunities to build something that works better.", "لا نتعامل مع المشاريع كمجموعة خدمات، بل كفرص لبناء شيء يعمل بشكل أفضل.")}</blockquote>
    </div>
    <div class="markets reveal">
      <figure class="market"><img src="{IMG["riyadh"]}" alt="" loading="lazy" decoding="async"><figcaption><b>{t("Saudi Arabia", "السعودية")}</b><span class="phone">+966 53 947 8399</span></figcaption></figure>
      <figure class="market"><img src="{IMG["cairo"]}" alt="" loading="lazy" decoding="async"><figcaption><b>{t("Egypt", "مصر")}</b><span class="phone">+20 109 250 0454</span><span class="phone">+20 100 185 0509</span></figcaption></figure>
      <p class="credit">{t(*ILLU)}</p>
    </div>
  </div>
</section>

<section class="chapter" id="philosophy" data-chapter>
  {chapter_head("02", ("Our philosophy", "فلسفتنا"), ("One business. <em>One connected system.</em>", "عمل واحد. <em>نظام واحد مترابط.</em>"),
                ("Businesses rarely face challenges that belong to a single discipline. A company struggling to communicate its value may need positioning, identity, a better digital experience and a clearer customer journey, all at once.", "نادرًا ما تواجه الشركات تحديًا ينتمي لتخصص واحد. شركة تعاني في إيصال قيمتها قد تحتاج تموضعًا وهوية وتجربة رقمية أفضل ورحلة عميل أوضح، كلها معًا."))}
  {grid_items(PRINCIPLES3, "tiles tiles--3 tiles--big")}
</section>

<section class="chapter" id="capabilities" data-chapter>
  {chapter_head("03", ("Core capabilities", "القدرات الأساسية"), ("Four disciplines. <em>One integrated practice.</em>", "أربعة تخصصات. <em>ممارسة واحدة متكاملة.</em>"),
                ("Engage us for a focused project or a broader initiative. Each capability can operate independently or become part of a combined engagement.", "اعمل معنا في مشروع محدد أو مبادرة أوسع. كل قدرة تعمل منفردة أو ضمن مشروع مشترك."))}
  {render_caps()}
</section>

<section class="chapter" id="integrated" data-chapter>
  {chapter_head("04", ("Integrated engagements", "المشاريع المتكاملة"), ("Where brand, product and technology <em>work together.</em>", "حيث تعمل العلامة والمنتج والتقنية <em>معًا.</em>"),
                ("Every combined engagement is scoped around the client’s actual requirements, not a predefined bundle of services.", "كل مشروع مشترك يُحدَّد نطاقه حسب متطلبات العميل الفعلية، لا حسب باقة خدمات جاهزة."))}
  {grid_items(INTEGRATED, "tiles tiles--3 tiles--glass")}
</section>

<section class="chapter" id="approach" data-chapter>
  {chapter_head("05", ("Our approach", "منهجيتنا"), ("From business context to <em>practical implementation.</em>", "من سياق العمل إلى <em>تنفيذ عملي.</em>"),
                ("Clarity before execution, alignment throughout delivery, and an output that is usable and documented.", "وضوح قبل التنفيذ، ومواءمة طوال التسليم، ومخرَج قابل للاستخدام وموثّق."))}
  {render_phases()}
</section>

<section class="chapter" id="model" data-chapter>
  {chapter_head("06", ("Engagement model", "نموذج العمل"), ("Clear scope. Defined ownership. <em>Structured delivery.</em>", "نطاق واضح. ملكية محددة. <em>تسليم منظّم.</em>"))}
  {grid_items(MODEL, "tiles tiles--3")}
</section>

<section class="chapter" id="principles" data-chapter>
  {chapter_head("07", ("Design &amp; engineering principles", "مبادئ التصميم والهندسة"), ("Built to work. <em>Designed to last.</em>", "مبني ليعمل. <em>مصمَّم ليدوم.</em>"))}
  {grid_items(PRINCIPLES8, "tiles tiles--4 tiles--compact")}
</section>

<section class="chapter" id="clients" data-chapter>
  {chapter_head("08", ("Who we work with", "لمن نعمل"), ("Different challenges. <em>A shared need for better systems.</em>", "تحديات مختلفة. <em>حاجة مشتركة لأنظمة أفضل.</em>"))}
  {grid_items(CLIENTS, "tiles tiles--3 tiles--line", numbered=False)}
</section>

<section class="chapter" id="founders" data-chapter>
  {chapter_head("09", ("Our studio", "الاستوديو"), ("Two practices. <em>One table.</em>", "ممارستان. <em>طاولة واحدة.</em>"),
                ("Enterprise technology architecture and creative brand systems, brought into the same engagement when the project requires it.", "معمارية التقنية المؤسسية وأنظمة العلامات الإبداعية، في المشروع نفسه حين يتطلب ذلك."))}
  {render_founders()}
</section>

<section class="chapter work" id="work" data-chapter>
  {chapter_head("10", ("Selected work", "أعمال مختارة"), ("From strategy <em>to execution.</em>", "من الاستراتيجية <em>إلى التنفيذ.</em>"),
                ("Each case shows why it was needed, how we approached it and what the work demonstrates. Statuses are real: live, pilot, internal or in build. No usage metrics are claimed; each case names the number it will be judged by.", "كل حالة توضح لماذا احتجناها وكيف تناولناها وماذا يثبت العمل. الحالات حقيقية: يعمل، تجريبي، داخلي، أو قيد البناء. لا نزعم أرقام استخدام؛ كل حالة تذكر الرقم الذي ستُقاس به."))}
  {render_case_cards()}
</section>

<section class="chapter" id="brands" data-chapter>
  {chapter_head("11", ("Brand worlds", "عوالم العلامات"), ("Identity first, <em>then the store.</em>", "الهوية أولًا، <em>ثم المتجر.</em>"),
                ("Three storefronts where the brand decides the experience: voice, type, colour and the one idea each store is built around.", "ثلاثة متاجر تقرر فيها العلامة التجربة: النبرة والخط واللون، والفكرة الواحدة التي بُني حولها كل متجر."))}
  {render_brands()}
</section>

<section class="chapter" id="index" data-chapter>
  {chapter_head("12", ("Index", "الفهرس"), ("All the work, <em>in one place.</em>", "كل الأعمال، <em>في مكان واحد.</em>"))}
  {render_index()}
  <p class="note">{t("Product screens captured from the live or demo builds; pre-launch products show their own labelled demo data and business figures are blurred.", "لقطات المنتجات مأخوذة من النسخ الحية أو التجريبية؛ المنتجات قبل الإطلاق تعرض بياناتها التجريبية الموسومة، والأرقام التجارية مموّهة.")}</p>
</section>

<section class="chapter" id="why" data-chapter>
  {chapter_head("13", ("Why Code &amp; Canvas", "لماذا كود آند كانفاس"), ("The advantage of a <em>connected approach.</em>", "ميزة <em>النهج المترابط.</em>"),
                ("Branding, product and technology are often bought as separate projects, which creates fragmented decisions, inconsistent experiences and duplicated effort. We offer a different working model.", "كثيرًا ما تُشترى العلامة والمنتج والتقنية كمشاريع منفصلة، فتتشتت القرارات وتتباين التجارب ويتكرر الجهد. نحن نقدّم نموذج عمل مختلفًا."))}
  {grid_items(WHY, "tiles tiles--4 tiles--compact")}
</section>

<section class="chapter commitment" id="commitment" data-chapter>
  {chapter_head("14", ("Our commitment", "التزامنا"), ("A better solution starts with <em>a better question.</em>", "الحل الأفضل يبدأ <em>بسؤال أفضل.</em>"),
                ("Not every business needs a complete transformation. Sometimes the right answer is a new brand system, a better website, an internal tool or an integration, and sometimes it is helping you understand what you actually need before investing.", "ليست كل الشركات بحاجة لتحوّل كامل. أحيانًا الإجابة الصحيحة علامة جديدة أو موقع أفضل أو أداة داخلية أو تكامل، وأحيانًا هي أن نساعدك على فهم ما تحتاجه فعلًا قبل أن تستثمر."))}
  <ol class="manifesto">{commit_html}</ol>
</section>

<section class="chapter contact" id="contact" data-chapter>
  <div class="contact-inner reveal">
    <p class="eyebrow"><span class="ch-num">15</span>{t("Let’s build what comes next", "لنبنِ ما هو قادم")}</p>
    <h2 class="contact-title">{t("Tell us the problem.<br><em>We’ll define the first step.</em>", "أخبرنا بالمشكلة.<br><em>وسنحدد الخطوة الأولى.</em>")}</h2>
    <p class="ch-lead">{t("Focused projects, long-term collaborations and integrated engagements across brand, product and technology. Our first conversation is about understanding the challenge, evaluating the fit and identifying a practical next step.", "نرحب بالمشاريع المحددة والشراكات الطويلة والمشاريع المتكاملة عبر العلامة والمنتج والتقنية. محادثتنا الأولى لفهم التحدي وتقييم الملاءمة وتحديد خطوة عملية تالية.")}</p>
    <div class="contact-acts">
      <a class="btn-primary btn-lg" href="/book/">{t("Book a 30-minute call", "احجز مكالمة 30 دقيقة")}</a>
      <a class="btn-ghost btn-lg" href="mailto:info@codeandcanvas.net">info@codeandcanvas.net</a>
      <a class="btn-ghost btn-lg" href="mailto:admin@codeandcanvas.net">admin@codeandcanvas.net</a>
    </div>
    <ul class="contact-list">
      <li><span class="lbl">{t("Saudi Arabia", "السعودية")}</span><a href="https://wa.me/966539478399" target="_blank" rel="noopener" dir="ltr">+966 53 947 8399</a></li>
      <li><span class="lbl">{t("Egypt", "مصر")}</span><a href="https://wa.me/201092500454" target="_blank" rel="noopener" dir="ltr">+20 109 250 0454</a><a href="tel:+201001850509" dir="ltr">+20 100 185 0509</a></li>
      <li><span class="lbl">{t("Website", "الموقع")}</span><a href="https://codeandcanvas.net/" dir="ltr">codeandcanvas.net</a></li>
    </ul>
  </div>
  <footer class="foot">
    <span>{t("Code &amp; Canvas · Strategy. Design. Technology.", "كود آند كانفاس · استراتيجية. تصميم. تقنية.")}</span>
    <span>{t("Brand Systems · Digital Products · Technology &amp; Automation · Specialist Solutions", "أنظمة العلامات · المنتجات الرقمية · التقنية والأتمتة · الحلول المتخصصة")}</span>
  </footer>
</section>
</main>

{case_view}
<nav class="deck-nav" aria-label="Pages">
  <button class="dn-btn" type="button" data-step="-1" aria-label="Previous page"><span class="flip" aria-hidden="true">←</span></button>
  <button class="dn-mid" type="button" data-rail-toggle aria-expanded="false" aria-controls="rail"><span class="dn-n">00</span><span class="dn-of">/ {len(CHAPTERS) - 1:02d}</span><span class="dn-label"></span></button>
  <button class="dn-btn dn-next" type="button" data-step="1" aria-label="Next page"><span class="dn-next-label">{t("Next", "التالي")}</span><span class="flip" aria-hidden="true">→</span></button>
</nav>
<dialog class="lightbox" aria-label="Enlarged screen"><button type="button" class="lb-close" aria-label="Close">×</button><img alt=""></dialog>
<script src="/assets/js/profile.js" defer></script>
</body>
</html>
'''


if __name__ == "__main__":
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(page(), encoding="utf-8")
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB)")
