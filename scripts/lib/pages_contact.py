# -*- coding: utf-8 -*-
"""/contact/ — live copy of codeandcanvas.net/contact/ + the #book section that
every "Book an Appointment" button on the live site pointed at (it never existed).

Integration points (see README › Integration points):
  · form[data-form="contact" data-integration="contact"] data-endpoint="" → set a JSON POST URL to deliver
    messages server-side; empty = WhatsApp / e-mail hand-off with pre-filled text.
  · #book  data-booking-url="" → set a Calendly / Cal.com / TidyCal URL and the
    "Book a Free Strategy Call" button opens it; empty = WhatsApp + form.
"""
from catalog import SERVICES
from h import esc, icon, crumbs, closing, btn, page, sec_head, facts

INQUIRY_GROUPS = [
    ('Brand & Creative', 'الهوية والإبداع', ['MA-01', 'MA-02', 'MA-03', 'MA-04', 'MA-05', 'MA-06', 'MA-07', 'MA-08', 'MA-09', 'MA-10']),
    ('Technology & EA', 'التقنية والعمارة المؤسسية', ['AB-01', 'AB-02', 'AB-03', 'AB-04', 'AB-05', 'AB-06']),
    ('Combined', 'متكاملة', ['CC-01', 'CC-02']),
    ('Healthcare', 'الرعاية الصحية', ['HC-01', 'HC-02', 'HC-03', 'HC-04', 'HC-05']),
]


def build():
    groups = ''
    for g_en, g_ar, codes in INQUIRY_GROUPS:
        opts = ''.join(f'<option value="{c} · {esc(SERVICES[c]["title"])}" data-ar="{c} · {esc(SERVICES[c]["title_ar"])}{" ⭐" if SERVICES[c].get("star") else ""}">{c} · {esc(SERVICES[c]["title"])}{" ⭐" if SERVICES[c].get("star") else ""}</option>' for c in codes)
        groups += f'<optgroup label="{esc(g_en)}" data-ar-label="{esc(g_ar)}">{opts}</optgroup>'

    body = f'''
      <!-- ░░ Hero ░░ -->
      <section class="phero container phero--left" aria-labelledby="page-title">
        {crumbs([('Home', 'الرئيسية', '/'), ('Contact', 'تواصل معنا', None)])}
        <span class="eyebrow" data-reveal><span class="eyebrow__dot" aria-hidden="true"></span><span data-ar="تواصل معنا">Get in touch</span></span>
        <h1 class="phero__title" id="page-title" data-reveal style="--d:.08s"><span data-ar="أخبرنا بالمشكلة.">Tell us the problem.</span><br /><span class="grad-text" data-ar="وسنوجّهك إلى الخطوة الأولى.">We point you to the first step.</span></h1>
        <p class="hero__lead" data-reveal style="--d:.16s" data-ar-html="لا نطلب عرضًا تقديميًا ولا مواصفات جاهزة. &lt;strong&gt;رسالة واحدة تصف ما تريد تغييره كافية&lt;/strong&gt; — ونرد خلال يوم عمل واحد بقناة واضحة: مكالمة، سعر، أو «لسنا الخيار المناسب».">No deck and no finished specification required. <strong>One message describing what you want to change is enough</strong> — we reply within one business day with a clear next step: a call, a price, or an honest “we are not the right fit”.</p>
        <div class="hero__ctas" data-reveal style="--d:.24s">{btn('Message us on WhatsApp', 'راسلنا على واتساب', 'https://wa.me/966539478399', 'primary', 'chat')}{btn('Jump to the form', 'اذهب إلى النموذج', '#message', 'glass', 'arrowDown')}</div>
      </section>

      <!-- ░░ What happens next ░░ -->
      <section class="section container section--tight" aria-label="What happens after you send" data-ar-label="ما يحدث بعد الإرسال">
        <div class="grid grid--3 grid--top" data-reveal>
          <article class="panel tier"><span class="tier__code">01</span><h3 data-ar="نقرأ الرسالة كاملة">We read the whole message</h3><p data-ar="قبل أي رد — نحدد هل القرار تقني أم علامة أم صحي، ومن المؤسس الذي يقوده.">Before any reply — we place the decision: technology, brand or healthcare, and which founder leads it.</p></article>
          <article class="panel tier" data-reveal style="--d:.06s"><span class="tier__code">02</span><h3 data-ar="نرد بخطوة محددة">We reply with one next step</h3><p data-ar="مكالمة 30 دقيقة، أو نطاق وسعر مباشر في البريد إن كانت الخدمة منشورة في الكتالوج.">A 30-minute call, or a scope and price straight by e-mail when the service is already published in the catalogue.</p></article>
          <article class="panel tier" data-reveal style="--d:.12s"><span class="tier__code">03</span><h3 data-ar="إن لم نكن مناسبين نقولها">If we are the wrong fit, we say so</h3><p data-ar="ونوجّهك إلى نوع الجهة التي تحل مشكلتك — لا نُبقي المحادثة مفتوحة بلا سبب.">And we point you to the kind of provider that does solve it — we do not keep a conversation open for its own sake.</p></article>
        </div>
      </section>

      <!-- ░░ Where your message actually goes ░░ -->
      <section class="section container section--tight" id="pipeline" aria-labelledby="pipeline-title">
        <div class="panel panel--deep" data-reveal>
          <p class="kicker"><span data-ar="استقبال فعلي للعملاء">A REAL LEAD PIPELINE</span></p>
          <h2 id="pipeline-title" style="font-size:clamp(22px,2.4vw,30px);margin:10px 0" data-ar="رسالتك لا تضيع في مسودة.">Your message does not disappear into a draft.</h2>
          <p class="lead" data-ar="تُرسل إلى واجهة برمجية من الطرف الأول تُجري التحقّق والحماية من الرسائل المزعجة وتسجيل الموافقة، ثم تُنشئ سجل عميل في نظام إدارة العلاقات، ثم تُطلق إشعارًا للفريق. تبدأ كل فرصة في مرحلة «جديد» أو «مؤهّل» وتنتقل إلى عرض، أو ربح، أو خسارة.">It goes to a first-party API that validates the fields, applies spam protection and records consent; a CRM lead is created, a notification is sent, and every opportunity moves through New → Qualified → Proposal → Won / Lost.</p>
          <div class="pill-list" style="margin-top:16px"><span class="pill" data-ar="تحقّق">Validation</span><span class="pill" data-ar="حماية من السبام">Spam protection</span><span class="pill" data-ar="موافقة">Consent</span><span class="pill" data-ar="سجل عميل">CRM record</span><span class="pill" data-ar="إشعار">Notification</span><span class="pill" data-ar="مراحل الفرصة">Pipeline stages</span></div>
          <p class="field__hint" style="margin-top:14px" data-ar="إن لم تكن الخدمة متصلة على الاستضافة، يوضّح الموقع أن الرسالة لم تُرسل ويقدّم قنوات يدوية صريحة — ولا يدّعي نجاحًا وهميًا.">If the endpoint is unavailable on a static host, the site says the message was not sent and offers explicit manual channels — it never claims a fake success.</p>
        </div>
      </section>

      <!-- ░░ Form + booking ░░ -->
      <section class="section container section--tight" id="message" aria-labelledby="form-title">
        <div class="grid grid--side">
          <form class="form-card glass form" data-form="contact" data-integration="contact" data-whatsapp="966539478399" data-mail="info@codeandcanvas.net" data-subject="Website inquiry — Code &amp; Canvas" data-endpoint="" novalidate data-reveal>
            <h2 id="form-title" data-ar="أرسل لنا رسالة">Send us a message</h2>
            <p class="lead" data-ar="أخبرنا عن مشروعك أو تحدّيك أو سؤالك — وسنرد عليك بوضوح، لا بعرض مبيعات.">Tell us about your project, challenge, or question — we'll get back to you with clarity, not a sales pitch.</p>
            <input type="text" name="_hp" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px" />
            <div class="form__row">
              <div class="field"><label for="c-first" data-ar-html="الاسم الأول &lt;i&gt;*&lt;/i&gt;">First Name <i>*</i></label><input id="c-first" name="first_name" type="text" required autocomplete="given-name" /><span class="field__err" data-ar="أدخل اسمك الأول.">Please enter your first name.</span></div>
              <div class="field"><label for="c-last" data-ar-html="اسم العائلة &lt;i&gt;*&lt;/i&gt;">Last Name <i>*</i></label><input id="c-last" name="last_name" type="text" required autocomplete="family-name" /><span class="field__err" data-ar="أدخل اسم عائلتك.">Please enter your last name.</span></div>
            </div>
            <div class="form__row">
              <div class="field"><label for="c-email" data-ar-html="البريد الإلكتروني &lt;i&gt;*&lt;/i&gt;">Email Address <i>*</i></label><input id="c-email" name="email" type="email" required autocomplete="email" /><span class="field__err" data-ar="أدخل بريدًا إلكترونيًا صحيحًا.">Please enter a valid email address.</span></div>
              <div class="field"><label for="c-org" data-ar="المؤسسة / الشركة (اختياري)">Organization / Company (optional)</label><input id="c-org" name="organization" type="text" autocomplete="organization" /></div>
            </div>
            <div class="field">
              <label for="c-inquiry" data-ar-html="ما الذي تبحث عنه؟ &lt;i&gt;*&lt;/i&gt;">What are you looking for? <i>*</i></label>
              <select id="c-inquiry" name="inquiry" required>
                <option value="" data-ar="اختر خدمة أو نوع الاستفسار">Select a service or inquiry type</option>
                {groups}
                <option value="General Inquiry / Not Sure Yet" data-ar="استفسار عام / لست متأكدًا بعد">General Inquiry / Not Sure Yet</option>
              </select>
              <span class="field__err" data-ar="اختر نوع الاستفسار.">Please select an inquiry type.</span>
            </div>
            <div class="field"><label for="c-msg" data-ar-html="رسالتك &lt;i&gt;*&lt;/i&gt;">Your Message <i>*</i></label><textarea id="c-msg" name="message" rows="5" required minlength="10"></textarea><span class="field__err" data-ar="اكتب رسالة قصيرة.">Please write a short message.</span></div>
            <div class="check" style="margin-top:6px">
              <label class="book-consent" for="c-consent">
                <input id="c-consent" name="consent" type="checkbox" required />
                <span data-ar-html="أوافق على معالجة بياناتي للرد على هذا الاستفسار وتسجيله في نظام العملاء، وفق &lt;a href=&quot;/privacy-policy/&quot;&gt;سياسة الخصوصية&lt;/a&gt;. يمكنني طلب الحذف عبر info@codeandcanvas.net.">I agree that my details are processed to answer this inquiry and stored as a lead record, as described in the <a href="/privacy-policy/">Privacy Policy</a>. I can request deletion at info@codeandcanvas.net.</span>
              </label>
              <span class="field__err" data-ar="يرجى تأكيد الموافقة للمتابعة.">Please confirm your agreement to continue.</span>
            </div>
            <div class="form__actions">
              <button class="btn btn--primary magnetic" type="submit"><span data-ar="أرسل الرسالة">Send Message</span><i class="flip" data-icon="mail"></i></button>
              <span class="field__hint" data-ar="يُحفظ الطلب كسجل عميل، ويُخطر الفريق، ونرد خلال يوم عمل واحد.">Your inquiry is stored as a lead record, the team is notified, and we reply within one business day.</span>
            </div>
            <div class="form__status" role="status" aria-live="polite"></div>
          </form>

          <aside class="side" id="book" data-booking-url="" data-reveal style="--d:.1s">
            <div class="panel tier">
              <span class="card__icon">{icon('calendar')}</span>
              <h3 data-ar="تفضّل مكالمة مجدولة؟">Prefer a scheduled call?</h3>
              <p data-ar="احجز جلسة استراتيجية مجانية مدتها 30 دقيقة — اختر التخصص والموعد، واحصل على تأكيد ودعوة تقويم. نأتي مستعدين، لا بعرض مبيعات.">Book a free 30-min strategy session — choose a specialty and slot, get a confirmation and a calendar invite. We come prepared, not with a pitch.</p>
              <div class="book-card__actions">
                <a class="btn btn--primary" data-book href="/book/" data-track="cta_click" data-track-id="contact-book"><span data-ar="احجز مكالمة استراتيجية مجانية">Book a Free Strategy Call</span><i class="flip" data-icon="arrowUpRight"></i></a>
                <a class="btn btn--glass" href="/book/"><span data-ar="افتح صفحة الحجز">Open the booking page</span></a>
              </div>
              <ul class="ticks ticks--dense" style="margin-top:18px">
                <li data-ar="30 دقيقة · عن بُعد · بالعربية أو الإنجليزية">30 minutes · remote · Arabic or English</li>
                <li data-ar="نحدد النطاق ونؤكد الملاءمة ونعطيك سعرًا">We define the scope, confirm the fit, and give you a price</li>
                <li data-ar="أو نخبرك بصراحة إن لم نكن الخيار المناسب">— or tell you directly if we’re not the right match</li>
              </ul>
            </div>
            <div class="panel tier" style="margin-top:14px">
              <p class="kicker"><span data-ar="ساعات العمل">Office hours</span></p>
              <ul class="kv">
                <li><span data-ar="السعودية">KSA</span><b class="ltr">Sun – Thu · 9:00 – 17:00 AST</b></li>
                <li><span data-ar="مصر">Egypt</span><b class="ltr">Sun – Thu · 9:00 – 17:00 EET</b></li>
              </ul>
              <p class="field__hint" style="margin-top:10px" data-ar="الرسائل خارج ساعات العمل تُجاب في يوم العمل التالي.">Messages outside office hours are answered the next business day.</p>
            </div>
          </aside>
        </div>
      </section>

      <!-- ░░ Channels ░░ -->
      <section class="section container section--tight section--flush-top" id="channels" aria-label="Contact channels" data-ar-label="قنوات التواصل">
        <div class="contact-grid">
          <article class="panel contact-card" data-reveal>
            <span class="card__icon">{icon('phoneCall')}</span>
            <h3 data-ar="تواصل مباشر">Direct Contact</h3>
            <ul class="kv">
              <li><span data-ar="الهاتف · السعودية">Phone · KSA</span><a class="ltr" href="tel:+966539478399">+966 539 478 399</a></li>
              <li><span data-ar="مصطفى أبو العزم · مصر">Mustafa Aboalazm · Egypt</span><a class="ltr" href="tel:+201092500454">+20 109 250 0454</a></li>
              <li><span data-ar="أحمد بدير · مصر">Ahmed Bedeer · Egypt</span><a class="ltr" href="tel:+201001850509">+20 100 185 0509</a></li>
              <li><span data-ar="البريد الإلكتروني">Email</span><a href="mailto:info@codeandcanvas.net">info@codeandcanvas.net</a></li>
              <li><span data-ar="البريد الإلكتروني">Email</span><a href="mailto:admin@codeandcanvas.net">admin@codeandcanvas.net</a></li>
            </ul>
            <div class="person__links" style="margin-top:auto">
              <a href="https://ahmed-bedeer.vercel.app/" target="_blank" rel="noopener" title="Ahmed's Portfolio">{icon('link')}<span data-ar="أعمال أحمد">Ahmed · Portfolio</span></a>
              <a href="https://aboalazm-os.vercel.app/" target="_blank" rel="noopener" title="Mustafa's Portfolio">{icon('link')}<span data-ar="أعمال مصطفى">Mustafa · Portfolio</span></a>
              <a href="https://linkedin.com/in/ahmed-bedeer" target="_blank" rel="noopener" title="LinkedIn">{icon('linkedin')}<span>LinkedIn</span></a>
              <a href="https://behance.net/aboalazm" target="_blank" rel="noopener" title="Behance">{icon('pen')}<span>Behance</span></a>
            </div>
          </article>
          <article class="panel contact-card" data-reveal style="--d:.08s">
            <span class="card__icon">{icon('pin')}</span>
            <h3 data-ar="مواقعنا">Our Locations</h3>
            <ul class="kv">
              <li><span data-ar="مكتب السعودية">KSA Office</span><b data-ar="المروج، الرياض · الخبر · السعودية">Al Murouj, Riyadh · Al Khobar · KSA</b></li>
              <li><span data-ar="مكتب مصر">Egypt Office</span><b data-ar="٤ عمارات العبور، صلاح سالم، شقة ٥، مكتب بي ١، مصر الجديدة، القاهرة، مصر">4 Obour Buildings, Salah Salem St., Apt 5, Office B1, Heliopolis, Cairo, Egypt</b></li>
            </ul>
            <div class="contact-maps">
              <a href="https://www.google.com/maps/search/?api=1&amp;query=Al+Murouj,+Riyadh,+Saudi+Arabia" target="_blank" rel="noopener"><span data-ar="الرياض على الخريطة">Riyadh on Google Maps</span><i class="flip" data-icon="arrowUpRight"></i></a>
              <a href="https://www.google.com/maps/search/?api=1&amp;query=Al+Khobar,+Saudi+Arabia" target="_blank" rel="noopener"><span data-ar="الخبر على الخريطة">Al Khobar on Google Maps</span><i class="flip" data-icon="arrowUpRight"></i></a>
              <a href="https://www.google.com/maps/search/?api=1&amp;query=Obour+Buildings,+Salah+Salem,+Heliopolis,+Cairo,+Egypt" target="_blank" rel="noopener"><span data-ar="مصر الجديدة على الخريطة">Heliopolis on Google Maps</span><i class="flip" data-icon="arrowUpRight"></i></a>
            </div>
            <figure class="art art--wide art--map" data-slot="contact/map" style="margin-top:auto;aspect-ratio:16/7">
              <img src="/assets/media/art-contact-arc.webp" srcset="/assets/media/art-contact-arc-sm.webp 780w, /assets/media/art-contact-arc.webp 1600w" sizes="(max-width: 720px) 92vw, 420px" width="1600" height="900" loading="lazy" decoding="async" alt="Abstract illustrative arc connecting Riyadh, Al Khobar and Cairo — not a map or a client photo" data-ar-alt="قوس توضيحي تجريدي يربط الرياض والخبر والقاهرة — ليس خريطة ولا صورة عميل" />
              <figcaption><span class="art__cap" data-ar="الرياض · الخبر · القاهرة">RIYADH · AL KHOBAR · CAIRO</span><span class="art__cap2" data-ar="عمل توضيحي · ليس خريطة">ILLUSTRATIVE · NOT A MAP</span></figcaption>
            </figure>
          </article>
          <article class="panel contact-card contact-card--wa" data-reveal style="--d:.16s">
            <span class="card__icon">{icon('chat')}</span>
            <h3 data-ar="أسرع استجابة">Fastest Response</h3>
            <a class="wa-big" href="https://wa.me/966539478399" target="_blank" rel="noopener">
              <strong data-ar="راسلنا على واتساب">Message us on WhatsApp</strong>
              <span data-ar="نرد عادةً خلال ساعات قليلة">Usually replies within a few hours</span>
            </a>
            <p class="kicker" style="margin-top:auto"><span data-ar="تابعنا">Follow Us</span></p>
            <div class="person__links">
              <a href="https://behance.net/aboalazm" target="_blank" rel="noopener" title="Behance">{icon('pen')}<span>Behance</span></a>
              <a href="https://linkedin.com/in/ahmed-bedeer" target="_blank" rel="noopener" title="LinkedIn">{icon('linkedin')}<span>LinkedIn</span></a>
              <a href="https://github.com/ahmedbdeer" target="_blank" rel="noopener" title="GitHub">{icon('github')}<span>GitHub</span></a>
            </div>
          </article>
        </div>
      </section>

'''
    return [page('/contact/', title='Contact — Code & Canvas', title_ar='تواصل معنا — Code & Canvas',
                 desc='Every engagement starts with a conversation. Call, e-mail, or WhatsApp Code & Canvas in KSA (+966 539 478 399) or Egypt (+20 109 250 0454), send a message, or book a free 30-minute strategy call.',
                 desc_ar='كل مشروع يبدأ بمحادثة. اتصل أو راسل Code & Canvas عبر البريد أو واتساب في السعودية (+966 539 478 399) أو مصر (+20 109 250 0454)، أو أرسل رسالة، أو احجز مكالمة استراتيجية مجانية مدتها 30 دقيقة.',
                 nav='contact', body=body)]
