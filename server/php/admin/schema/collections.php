<?php
declare(strict_types=1);

/**
 * Single source of truth for the studio admin: collections, settings and their fields. The API validates against it
 * and the UI draws its forms, lists and menu from it (GET ?r=meta).
 *
 * Field types: text textarea email number checkbox select date relationship upload richtext array group tabs collapsible.
 * Rules (checked on the server): slug path color url menu_url.
 * Flags: required unique sidebar hidden readonly · on a collection: adminOnly noCreate view.
 */

function cc_f(string $name, string $type = 'text', array $o = []): array
{
    return ['name' => $name, 'type' => $type] + $o;
}

/** @param array<string,string> $pairs value => label */
function cc_opts(array $pairs): array
{
    $out = [];
    foreach ($pairs as $value => $label) {
        $out[] = ['value' => (string) $value, 'label' => $label];
    }
    return $out;
}

const CC_LANGS = ['ar' => 'عربي', 'en' => 'English'];
const CC_TRACKS = ['creative' => 'إبداعي', 'technology' => 'تقني', 'healthcare' => 'رعاية صحية', 'combined' => 'باقات مدمجة'];
const CC_LEAD_STATUS = ['new' => 'جديد', 'qualified' => 'قيد النقاش', 'proposal' => 'عرض سعر', 'won' => 'اتفاق', 'lost' => 'لم يكتمل'];
const CC_LEAD_SOURCE = ['site' => 'الموقع', 'whatsapp' => 'واتساب', 'call' => 'مكالمة', 'referral' => 'ترشيح', 'social' => 'سوشيال', 'email' => 'إيميل', 'other' => 'أخرى'];

$collections = [];

/* ───────────── studio ───────────── */

$collections['leads'] = [
    'label' => ['singular' => 'طلب', 'plural' => 'الطلبات'],
    'group' => 'الاستوديو', 'icon' => 'inbox', 'view' => 'leads', 'adminOnly' => true,
    'titleField' => 'name', 'titleTemplate' => '{code} · {name} · {organization} · {phone} · {email}',
    'columns' => ['name', 'code', 'service', 'source', 'status', 'value'],
    'description' => 'طلبات نموذج التواصل بتوصل هنا لوحدها. سجّل بنفسك أي طلب جه من واتساب أو مكالمة.',
    'fields' => [
        cc_f('code', 'text', ['label' => 'كود الطلب', 'readonly' => true, 'unique' => true, 'hidden' => true]),
        cc_f('siteId', 'text', ['label' => 'مرجع الموقع', 'readonly' => true, 'unique' => true, 'hidden' => true]),
        cc_f('name', 'text', ['label' => 'اسم العميل', 'required' => true, 'max' => 160]),
        cc_f('organization', 'text', ['label' => 'الجهة / الشركة', 'max' => 200]),
        cc_f('phone', 'text', ['label' => 'الموبايل', 'max' => 60, 'ltr' => true]),
        cc_f('email', 'email', ['label' => 'البريد الإلكتروني']),
        cc_f('service', 'relationship', ['label' => 'الخدمة المطلوبة', 'to' => 'services']),
        cc_f('message', 'textarea', ['label' => 'تفاصيل الطلب', 'max' => 4000]),
        cc_f('status', 'select', ['label' => 'المرحلة', 'required' => true, 'default' => 'new', 'readonly' => true, 'hidden' => true, 'options' => cc_opts(CC_LEAD_STATUS)]),
        cc_f('source', 'select', ['label' => 'المصدر', 'required' => true, 'default' => 'whatsapp', 'sidebar' => true, 'options' => cc_opts(CC_LEAD_SOURCE)]),
        cc_f('value', 'number', ['label' => 'القيمة المتوقعة', 'min' => 0, 'max' => 100000000, 'sidebar' => true]),
        cc_f('followUpAt', 'date', ['label' => 'موعد المتابعة', 'dayOnly' => true, 'sidebar' => true]),
        cc_f('internalNote', 'textarea', ['label' => 'ملاحظة داخلية', 'max' => 4000]),
        cc_f('lang', 'select', ['label' => 'لغة العميل', 'default' => 'ar', 'sidebar' => true, 'options' => cc_opts(CC_LANGS)]),
    ],
];

$collections['projects'] = [
    'label' => ['singular' => 'مشروع', 'plural' => 'المشاريع'],
    'group' => 'الاستوديو', 'icon' => 'briefcase', 'adminOnly' => true, 'titleField' => 'title',
    'columns' => ['title', 'client', 'status', 'dueDate', 'value'],
    'description' => 'كل مشروع شغّال أو اتسلّم، بموعد تسليمه وقيمته.',
    'fields' => [
        cc_f('title', 'text', ['label' => 'اسم المشروع', 'required' => true, 'max' => 200]),
        cc_f('client', 'relationship', ['label' => 'العميل', 'to' => 'clients']),
        cc_f('service', 'relationship', ['label' => 'الخدمة', 'to' => 'services']),
        cc_f('brief', 'textarea', ['label' => 'نطاق العمل', 'max' => 8000]),
        cc_f('tasks', 'array', ['label' => 'المهام', 'itemLabel' => 'مهمة', 'maxRows' => 60, 'fields' => [
            cc_f('text', 'text', ['label' => 'المهمة', 'required' => true, 'max' => 300]),
            cc_f('done', 'checkbox', ['label' => 'خلصت']),
        ]]),
        cc_f('notes', 'textarea', ['label' => 'ملاحظات', 'max' => 8000]),
        cc_f('status', 'select', ['label' => 'الحالة', 'required' => true, 'default' => 'planning', 'sidebar' => true, 'options' => cc_opts([
            'planning' => 'تجهيز', 'in_progress' => 'شغّال', 'review' => 'مراجعة العميل', 'paused' => 'متوقف', 'delivered' => 'اتسلّم'])]),
        cc_f('startDate', 'date', ['label' => 'تاريخ البداية', 'dayOnly' => true, 'sidebar' => true]),
        cc_f('dueDate', 'date', ['label' => 'موعد التسليم', 'dayOnly' => true, 'sidebar' => true]),
        cc_f('value', 'number', ['label' => 'قيمة المشروع', 'min' => 0, 'max' => 100000000, 'sidebar' => true]),
        cc_f('paid', 'number', ['label' => 'المدفوع لحد دلوقتي', 'min' => 0, 'max' => 100000000, 'sidebar' => true]),
        cc_f('link', 'text', ['label' => 'رابط المشروع أو الملفات', 'rules' => ['url'], 'ltr' => true, 'sidebar' => true]),
    ],
];

$collections['clients'] = [
    'label' => ['singular' => 'عميل', 'plural' => 'العملاء'],
    'group' => 'الاستوديو', 'icon' => 'idcard', 'adminOnly' => true, 'titleField' => 'name',
    'columns' => ['name', 'contactName', 'phone', 'status', 'updatedAt'],
    'fields' => [
        cc_f('name', 'text', ['label' => 'اسم العميل أو الجهة', 'required' => true, 'max' => 200]),
        cc_f('contactName', 'text', ['label' => 'المسؤول', 'max' => 160]),
        cc_f('phone', 'text', ['label' => 'الموبايل', 'max' => 60, 'ltr' => true]),
        cc_f('email', 'email', ['label' => 'البريد الإلكتروني']),
        cc_f('city', 'text', ['label' => 'المدينة', 'max' => 120]),
        cc_f('sector', 'text', ['label' => 'المجال', 'max' => 120]),
        cc_f('website', 'text', ['label' => 'الموقع', 'rules' => ['url'], 'ltr' => true]),
        cc_f('notes', 'textarea', ['label' => 'ملاحظات', 'max' => 8000]),
        cc_f('logo', 'upload', ['label' => 'اللوجو', 'to' => 'media', 'sidebar' => true]),
        cc_f('status', 'select', ['label' => 'الحالة', 'required' => true, 'default' => 'active', 'sidebar' => true,
            'options' => cc_opts(['active' => 'نشط', 'prospect' => 'محتمل', 'past' => 'سابق'])]),
    ],
];

$collections['services'] = [
    'label' => ['singular' => 'خدمة', 'plural' => 'الخدمات'],
    'group' => 'الاستوديو', 'icon' => 'box', 'titleField' => 'titleArabic', 'titleTemplate' => '{code} · {titleArabic} · {titleEnglish}',
    'columns' => ['titleArabic', 'code', 'track', 'priceText', 'status'],
    'description' => 'نسخة عمل من كتالوج الموقع، بتربط الطلبات والمشاريع بالخدمة. التعديل هنا ما بيغيّرش صفحات الموقع.',
    'fields' => [
        cc_f('titleArabic', 'text', ['label' => 'الاسم بالعربي', 'required' => true, 'max' => 200]),
        cc_f('titleEnglish', 'text', ['label' => 'الاسم بالإنجليزي', 'max' => 200, 'ltr' => true]),
        cc_f('summary', 'textarea', ['label' => 'الوصف', 'max' => 3000]),
        cc_f('image', 'upload', ['label' => 'صورة', 'to' => 'media', 'sidebar' => true]),
        cc_f('code', 'text', ['label' => 'الكود', 'required' => true, 'unique' => true, 'max' => 20, 'ltr' => true, 'sidebar' => true]),
        cc_f('track', 'select', ['label' => 'المسار', 'required' => true, 'default' => 'creative', 'sidebar' => true, 'options' => cc_opts(CC_TRACKS)]),
        cc_f('priceText', 'text', ['label' => 'نطاق السعر', 'max' => 120, 'ltr' => true, 'sidebar' => true]),
        cc_f('duration', 'text', ['label' => 'المدة', 'max' => 120, 'sidebar' => true]),
        cc_f('status', 'select', ['label' => 'الحالة', 'required' => true, 'default' => 'active', 'sidebar' => true,
            'options' => cc_opts(['active' => 'متاحة', 'paused' => 'متوقفة'])]),
    ],
];

/* ───────────── people who wrote to the site ───────────── */

$collections['subscribers'] = [
    'label' => ['singular' => 'مشترك', 'plural' => 'النشرة البريدية'],
    'group' => 'التواصل', 'icon' => 'mail', 'adminOnly' => true, 'titleField' => 'email',
    'columns' => ['email', 'lang', 'status', 'createdAt'],
    'fields' => [
        cc_f('siteId', 'text', ['label' => 'مرجع الموقع', 'readonly' => true, 'unique' => true, 'hidden' => true]),
        cc_f('email', 'email', ['label' => 'البريد الإلكتروني', 'required' => true]),
        cc_f('name', 'text', ['label' => 'الاسم', 'max' => 160]),
        cc_f('lang', 'select', ['label' => 'اللغة', 'default' => 'ar', 'sidebar' => true, 'options' => cc_opts(CC_LANGS)]),
        cc_f('status', 'select', ['label' => 'الحالة', 'required' => true, 'default' => 'active', 'sidebar' => true,
            'options' => cc_opts(['active' => 'مشترك', 'unsubscribed' => 'لغى الاشتراك'])]),
    ],
];

$collections['applications'] = [
    'label' => ['singular' => 'مستقل', 'plural' => 'المستقلون'],
    'group' => 'التواصل', 'icon' => 'users', 'adminOnly' => true, 'titleField' => 'name', 'titleTemplate' => '{name} · {email}',
    'columns' => ['name', 'email', 'phone', 'status', 'createdAt'],
    'description' => 'اللي قدّموا من صفحة الوظائف للعمل مع الاستوديو.',
    'fields' => [
        cc_f('siteId', 'text', ['label' => 'مرجع الموقع', 'readonly' => true, 'unique' => true, 'hidden' => true]),
        cc_f('name', 'text', ['label' => 'الاسم', 'required' => true, 'max' => 160]),
        cc_f('email', 'email', ['label' => 'البريد الإلكتروني']),
        cc_f('phone', 'text', ['label' => 'الموبايل', 'max' => 60, 'ltr' => true]),
        cc_f('message', 'textarea', ['label' => 'الرسالة', 'max' => 4000]),
        cc_f('details', 'textarea', ['label' => 'بيانات النموذج', 'max' => 14000]),
        cc_f('internalNote', 'textarea', ['label' => 'ملاحظة داخلية', 'max' => 4000]),
        cc_f('status', 'select', ['label' => 'الحالة', 'required' => true, 'default' => 'new', 'sidebar' => true,
            'options' => cc_opts(['new' => 'جديد', 'shortlisted' => 'مرشّح', 'working' => 'شغّال معانا', 'rejected' => 'غير مناسب'])]),
    ],
];

/* ───────────── content ───────────── */

$collections['posts'] = [
    'label' => ['singular' => 'محتوى', 'plural' => 'خطة المحتوى'],
    'group' => 'المحتوى', 'icon' => 'pen', 'titleField' => 'title',
    'columns' => ['title', 'channel', 'status', 'publishAt'],
    'description' => 'أفكار ومسودات بوستات ومقالات الاستوديو بمواعيدها. النشر نفسه بيتم من المنصة.',
    'fields' => [
        cc_f('title', 'text', ['label' => 'العنوان', 'required' => true, 'max' => 200]),
        cc_f('copy', 'richtext', ['label' => 'النص']),
        cc_f('image', 'upload', ['label' => 'الصورة', 'to' => 'media']),
        cc_f('status', 'select', ['label' => 'الحالة', 'required' => true, 'default' => 'idea', 'sidebar' => true,
            'options' => cc_opts(['idea' => 'فكرة', 'draft' => 'مسودة', 'ready' => 'جاهز', 'published' => 'منشور'])]),
        cc_f('channel', 'select', ['label' => 'المنصة', 'required' => true, 'default' => 'instagram', 'sidebar' => true,
            'options' => cc_opts(['instagram' => 'Instagram', 'linkedin' => 'LinkedIn', 'x' => 'X', 'facebook' => 'Facebook', 'tiktok' => 'TikTok', 'blog' => 'مقال الموقع', 'newsletter' => 'النشرة'])]),
        cc_f('publishAt', 'date', ['label' => 'موعد النشر', 'dayOnly' => true, 'sidebar' => true]),
        cc_f('link', 'text', ['label' => 'رابط المنشور', 'rules' => ['url'], 'ltr' => true, 'sidebar' => true]),
    ],
];

$collections['media'] = [
    'label' => ['singular' => 'ملف', 'plural' => 'الوسائط'],
    'group' => 'المحتوى', 'icon' => 'image', 'titleField' => 'alt', 'view' => 'media',
    'columns' => ['alt', 'mime', 'size'],
    'description' => 'صور وملفات خاصة بالفريق. ما بتظهرش لزوار الموقع.',
    'fields' => [
        cc_f('alt', 'text', ['label' => 'الوصف', 'required' => true, 'max' => 500]),
        cc_f('path', 'text', ['label' => 'المسار', 'readonly' => true]),
        cc_f('filename', 'text', ['label' => 'اسم الملف', 'readonly' => true]),
        cc_f('mime', 'text', ['label' => 'النوع', 'readonly' => true]),
        cc_f('size', 'number', ['label' => 'الحجم', 'readonly' => true]),
        cc_f('width', 'number', ['label' => 'العرض', 'readonly' => true]),
        cc_f('height', 'number', ['label' => 'الارتفاع', 'readonly' => true]),
    ],
];

$collections['users'] = [
    'label' => ['singular' => 'مستخدم', 'plural' => 'المستخدمون'],
    'group' => 'الإدارة', 'icon' => 'users', 'titleField' => 'email', 'view' => 'users', 'special' => true,
    'columns' => ['email', 'name', 'role'],
    'description' => 'حسابات فريق لوحة التحكم.',
    'fields' => [],
];

/* ───────────── settings ───────────── */

$globals = [];

$globals['studio-settings'] = [
    'label' => 'إعدادات الاستوديو', 'group' => 'الإعدادات', 'icon' => 'sliders', 'adminOnly' => true,
    'description' => 'الأهداف اللي لوحة المتابعة بتقيس عليها.',
    'fields' => [
        cc_f('currency', 'select', ['label' => 'العملة', 'required' => true, 'default' => 'usd',
            'options' => cc_opts(['usd' => 'دولار ($)', 'sar' => 'ريال سعودي (ر.س)', 'egp' => 'جنيه مصري (ج.م)']),
            'description' => 'بتغيّر الرمز المعروض بس، مش بتحوّل الأرقام المسجّلة.']),
        cc_f('monthlyGoal', 'number', ['label' => 'هدف الاتفاقات في 4 أسابيع', 'min' => 0, 'max' => 100000000]),
        cc_f('replyTargetHours', 'number', ['label' => 'هدف سرعة الرد (ساعات)', 'integer' => true, 'min' => 1, 'max' => 72, 'default' => 4]),
    ],
];

return ['collections' => $collections, 'globals' => $globals];
