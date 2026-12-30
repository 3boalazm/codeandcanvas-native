// Google page (Search Console + Analytics + PageSpeed), read-only, like Site Kit inside WordPress.
// Every number comes from ?r=google_report (the server talks to Google and caches); the browser only formats them.
// Layout: a sticky toolbar (range, refresh, ⋯ menu), a strip of things that need attention, the Search Console overview
// and four tabs. Each report loads, fails and retries on its own, so one disabled API never blanks the page.
import { h, icon, mount, toast, vars, ltr, fmtNum, fmtRel, fmtDate, fmtDay, fmtDayMonth, confirmDialog, modal } from "./dom.js"
import { api } from "./api.js"
import { lineChart, sparkline, ring } from "./charts.js"
import { chip, pageHead, statusPills, avatar } from "./ui.js"

/* ───────────── small helpers ───────────── */

const tile = (cls, label, ...children) => h("section", { class: `tile ${cls}`, "aria-label": label }, ...children)
const head = (title, { extra = null, side = [] } = {}) => h("div", { class: "tile__head" },
  h("div", { class: "tile__title" }, h("b", { text: title }), extra), side.length ? h("div", { class: "tile__side" }, ...side) : null)
const quiet = (text, cls = "") => h("p", { class: `tiny muted tile__note ${cls}`.trim(), text })
/** An English menu path («Credentials › Create credentials»): one left-to-right run, so the chevrons never point backwards inside Arabic text. */
const trail = (...parts) => ltr(parts.join(" › "))
const extBtn = (href, label, cls = "btn btn--glass btn--sm") => h("a", { class: cls, href, target: "_blank", rel: "noopener noreferrer" }, icon("external"), label)
const emptyBlock = (ico, title, text, ...actions) => h("div", { class: "gx-empty" }, icon(ico),
  h("div", { class: "stack" }, h("b", { text: title }), text ? h("span", { class: "tiny muted", text }) : null), ...actions)
const block = (title, content, side = null) => h("div", { class: "gx-block" },
  side ? h("div", { class: "between" }, h("h3", { class: "subhead", text: title }), side) : h("h3", { class: "subhead", text: title }), content)

const pct = (x, d = 1) => `${(Number(x) * 100).toFixed(d)}%`
const dec1 = (x) => Number(x).toFixed(1)
const dur = (sec) => {
  const s = Math.max(0, Math.round(Number(sec) || 0))
  return s >= 60 ? `${fmtNum(Math.floor(s / 60))}:${String(s % 60).padStart(2, "0")} د` : `${fmtNum(s)} ث`
}
const idNum = (propertyId) => String(propertyId ?? "").replace(/^properties\//, "")
const secs = (ms) => `${(Number(ms) / 1000).toFixed(1)} ث`

/* ───────────── changes against the previous period (and why a tiny sample gets no percentage) ───────────── */

const UNITS = { clicks: ["نقرة", "نقرات"], impressions: ["ظهور", "ظهور"], users: ["مستخدم", "مستخدمين"], sessions: ["جلسة", "جلسات"], views: ["مشاهدة", "مشاهدات"] }
/** Below these totals a percentage says nothing: 8 clicks → 2 clicks is «−75%», but it is six clicks. */
const SMALL = { clicks: 30, impressions: 100, users: 30, sessions: 30, views: 60 }
/** Arabic counts take the plural noun from 2 to 10 and the singular from 11 up: «3 نقرات» but «12 نقرة». */
const noun = (n, [one, few]) => (n >= 2 && n <= 10 ? few : one)
const SMALL_TITLE = "عينة صغيرة: الأرقام قليلة فالنسبة المئوية بتضلل، فبنعرض الفرق الفعلي عن الفترة السابقة."

/** The real difference, in the metric's own unit and without a good/bad colour. */
function smallDelta(diff, { unit, rate, secs: isSecs }) {
  const size = Math.abs(diff)
  const flat = rate ? size < 0.0005 : size < (unit || isSecs ? 0.5 : 0.05)
  if (flat) return chip(ltr("0"), "outline", { title: SMALL_TITLE })
  const sign = diff > 0 ? "+" : "−"
  let text
  if (unit) { const n = Math.round(size); text = `${ltr(`${sign}${fmtNum(n)}`)} ${noun(n, UNITS[unit])}` }
  else if (rate) text = `${ltr(`${sign}${(size * 100).toFixed(1)}`)} نقطة`
  else if (isSecs) text = `${ltr(`${sign}${fmtNum(Math.round(size))}`)} ث`
  else text = ltr(`${sign}${dec1(size)}`)
  return chip(text, "outline", { ico: diff > 0 ? "arrowUp" : "down", title: SMALL_TITLE })
}

/** «+12%» chip against the previous period; `lowerBetter` flips the colour (rank, bounce); `small` swaps the percentage for the real difference. */
function delta(cur, prev, { lowerBetter = false, abs = false, small = false, unit = null, rate = false, secs: isSecs = false } = {}) {
  if (prev === null || prev === undefined) return chip("بدون مقارنة", "outline")
  if (small) return smallDelta(Number(cur) - Number(prev), { unit, rate, secs: isSecs })
  if (!abs && Number(prev) === 0) return chip("بدون مقارنة", "outline")
  const diff = abs ? Number(cur) - Number(prev) : ((Number(cur) - Number(prev)) / Number(prev)) * 100
  const flat = abs ? Math.abs(diff) < 0.05 : Math.round(diff) === 0
  if (flat) return chip(ltr("0"), "outline", { title: "ثابت تقريبًا مقارنة بالفترة السابقة" })
  const good = lowerBetter ? diff < 0 : diff > 0
  const text = abs ? dec1(Math.abs(diff)) : `${fmtNum(Math.abs(Math.round(diff)))}%`
  return chip(ltr(`${diff > 0 ? "+" : "−"}${text}`), good ? "ok" : "warn", { ico: diff > 0 ? "arrowUp" : "down", title: "مقارنة بالفترة السابقة بنفس الطول" })
}

/**
 * The change chip for one metric, and whether the numbers behind it are too small for a percentage
 * (`unit` = its own total, `basis` = the total a rate comes from, `per` = what an average is taken over).
 */
function metricChange(m, t, p) {
  // a rate is only as solid as the weakest count behind it: CTR = clicks / impressions, so 2 clicks on 400 impressions is still small
  const bases = [].concat(m.unit ?? m.basis ?? [])
  const small = bases.some((b) => Math.max(Number(t[b]) || 0, Number(p?.[b]) || 0) < SMALL[b])
  // an average over nothing is not zero, it does not exist (no impressions → no position, no sessions → no engagement), so there is nothing to compare
  if (m.per && !(Number(t[m.per]) > 0 && Number(p?.[m.per]) > 0)) return { small, node: chip("بدون مقارنة", "outline") }
  return { small, node: delta(t[m.key], p?.[m.key], { lowerBetter: m.lowerBetter, abs: m.abs, small, unit: m.unit, rate: m.rate, secs: m.secs }) }
}
/** The number a metric card shows: «—» for an average over nothing (a position of 0.0 would read as the best rank), the formatted value otherwise. */
const metricValue = (m, t) => (m.per && !(Number(t[m.per]) > 0) ? "—" : m.fmt(t[m.key]))

/* ───────────── names: countries, devices, channels, pages ───────────── */

// ISO 3166-1 alpha-3 → alpha-2 (Search Console reports countries as alpha-3); XKK is Kosovo, which Google uses and ISO does not list
const ISO3 = "ABW:AW,AFG:AF,AGO:AO,AIA:AI,ALA:AX,ALB:AL,AND:AD,ARE:AE,ARG:AR,ARM:AM,ASM:AS,ATA:AQ,ATF:TF,ATG:AG,AUS:AU,AUT:AT,AZE:AZ,BDI:BI,BEL:BE,BEN:BJ,BES:BQ,BFA:BF,BGD:BD,BGR:BG,BHR:BH,BHS:BS,BIH:BA,BLM:BL,BLR:BY,BLZ:BZ,BMU:BM,BOL:BO,BRA:BR,BRB:BB,BRN:BN,BTN:BT,BVT:BV,BWA:BW,CAF:CF,CAN:CA,CCK:CC,CHE:CH,CHL:CL,CHN:CN,CIV:CI,CMR:CM,COD:CD,COG:CG,COK:CK,COL:CO,COM:KM,CPV:CV,CRI:CR,CUB:CU,CUW:CW,CXR:CX,CYM:KY,CYP:CY,CZE:CZ,DEU:DE,DJI:DJ,DMA:DM,DNK:DK,DOM:DO,DZA:DZ,ECU:EC,EGY:EG,ERI:ER,ESH:EH,ESP:ES,EST:EE,ETH:ET,FIN:FI,FJI:FJ,FLK:FK,FRA:FR,FRO:FO,FSM:FM,GAB:GA,GBR:GB,GEO:GE,GGY:GG,GHA:GH,GIB:GI,GIN:GN,GLP:GP,GMB:GM,GNB:GW,GNQ:GQ,GRC:GR,GRD:GD,GRL:GL,GTM:GT,GUF:GF,GUM:GU,GUY:GY,HKG:HK,HMD:HM,HND:HN,HRV:HR,HTI:HT,HUN:HU,IDN:ID,IMN:IM,IND:IN,IOT:IO,IRL:IE,IRN:IR,IRQ:IQ,ISL:IS,ISR:IL,ITA:IT,JAM:JM,JEY:JE,JOR:JO,JPN:JP,KAZ:KZ,KEN:KE,KGZ:KG,KHM:KH,KIR:KI,KNA:KN,KOR:KR,KWT:KW,LAO:LA,LBN:LB,LBR:LR,LBY:LY,LCA:LC,LIE:LI,LKA:LK,LSO:LS,LTU:LT,LUX:LU,LVA:LV,MAC:MO,MAF:MF,MAR:MA,MCO:MC,MDA:MD,MDG:MG,MDV:MV,MEX:MX,MHL:MH,MKD:MK,MLI:ML,MLT:MT,MMR:MM,MNE:ME,MNG:MN,MNP:MP,MOZ:MZ,MRT:MR,MSR:MS,MTQ:MQ,MUS:MU,MWI:MW,MYS:MY,MYT:YT,NAM:NA,NCL:NC,NER:NE,NFK:NF,NGA:NG,NIC:NI,NIU:NU,NLD:NL,NOR:NO,NPL:NP,NRU:NR,NZL:NZ,OMN:OM,PAK:PK,PAN:PA,PCN:PN,PER:PE,PHL:PH,PLW:PW,PNG:PG,POL:PL,PRI:PR,PRK:KP,PRT:PT,PRY:PY,PSE:PS,PYF:PF,QAT:QA,REU:RE,ROU:RO,RUS:RU,RWA:RW,SAU:SA,SDN:SD,SEN:SN,SGP:SG,SGS:GS,SHN:SH,SJM:SJ,SLB:SB,SLE:SL,SLV:SV,SMR:SM,SOM:SO,SPM:PM,SRB:RS,SSD:SS,STP:ST,SUR:SR,SVK:SK,SVN:SI,SWE:SE,SWZ:SZ,SXM:SX,SYC:SC,SYR:SY,TCA:TC,TCD:TD,TGO:TG,THA:TH,TJK:TJ,TKL:TK,TKM:TM,TLS:TL,TON:TO,TTO:TT,TUN:TN,TUR:TR,TUV:TV,TWN:TW,TZA:TZ,UGA:UG,UKR:UA,UMI:UM,URY:UY,USA:US,UZB:UZ,VAT:VA,VCT:VC,VEN:VE,VGB:VG,VIR:VI,VNM:VN,VUT:VU,WLF:WF,WSM:WS,YEM:YE,ZAF:ZA,ZMB:ZM,ZWE:ZW,XKK:XK"
const A3 = Object.fromEntries(ISO3.split(",").map((pair) => pair.split(":")))
const COUNTRY_SHORT = { SA: "السعودية", AE: "الإمارات", GB: "بريطانيا", US: "أمريكا", PS: "فلسطين", DZ: "الجزائر" }
let regionNames
function countryName(code) {
  const raw = String(code ?? "").trim().toUpperCase()
  if (!raw || raw === "ZZZ" || raw === "ZZ") return "غير معروف"
  const a2 = A3[raw] ?? (raw.length === 2 ? raw : null)
  if (!a2) return raw
  if (COUNTRY_SHORT[a2]) return COUNTRY_SHORT[a2]
  try {
    regionNames ??= new Intl.DisplayNames(["ar"], { type: "region" })
    const name = regionNames.of(a2)
    return name && name !== a2 ? name : a2
  } catch { return a2 }
}
const DEVICE = { mobile: "موبايل", desktop: "كمبيوتر", tablet: "تابلت" }
const deviceName = (k) => DEVICE[String(k).toLowerCase()] ?? k
const CHANNEL = {
  "Organic Search": "بحث مجاني", Direct: "مباشر", Referral: "إحالة من مواقع", "Organic Social": "سوشيال مجاني", "Paid Search": "بحث مدفوع", "Paid Social": "سوشيال مدفوع",
  Email: "بريد إلكتروني", Display: "إعلانات عرض", Unassigned: "غير محدد", "Organic Shopping": "تسوّق مجاني", "Organic Video": "فيديو مجاني", "Cross-network": "حملات متعددة الشبكات", Affiliates: "شركاء", SMS: "رسائل SMS",
}
const channelName = (k) => CHANNEL[k] ?? k

/** Page URL → «/ar/products» for display; the full address stays in the tooltip and the link. */
function shortPath(url) {
  try { const u = new URL(url); return `${u.pathname}${u.search}` || "/" } catch { return String(url) }
}
const safeHttp = (url) => /^https?:\/\//i.test(String(url)) ? String(url) : null
const safeConsole = (url) => /^https:\/\/console\.(developers|cloud)\.google\.com\//.test(String(url ?? "")) ? String(url) : null

/** Search Console lists http/https, www/non-www and trailing-slash twins as separate pages; the site owner sees one page. */
function mergePages(rows) {
  const by = new Map()
  const hostImpressions = new Map()
  for (const r of rows) {
    let host = "", path = String(r.key)
    try {
      const u = new URL(r.key)
      host = u.hostname.replace(/^www\./i, "").toLowerCase()
      path = (u.pathname.replace(/\/+$/, "") || "/") + u.search
      try { path = decodeURI(path) } catch { /* keep the encoded form */ }
    } catch { /* not a URL: keep the raw text */ }
    const id = `${host}${path}`
    let m = by.get(id)
    if (!m) { m = { host, path, key: r.key, best: -1, clicks: 0, impressions: 0, weighted: 0, urls: [] }; by.set(id, m) }
    m.clicks += r.clicks
    m.impressions += r.impressions
    m.weighted += r.position * r.impressions
    m.urls.push(r.key)
    if (r.impressions > m.best) { m.best = r.impressions; m.key = r.key } // link to the twin Google shows most
    hostImpressions.set(host, (hostImpressions.get(host) ?? 0) + r.impressions)
  }
  const main = [...hostImpressions.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ""
  return [...by.values()].map((m) => ({
    key: m.key, urls: m.urls, label: m.host && m.host !== main ? `${m.host}${m.path}` : m.path,
    clicks: m.clicks, impressions: m.impressions, ctr: m.impressions ? m.clicks / m.impressions : 0, position: m.impressions ? m.weighted / m.impressions : 0,
  }))
}

/* ───────────── what the redirect back from Google tells us ───────────── */

const RETURN_MSG = {
  session: "الجلسة انتهت أثناء الربط. سجّل الدخول واربط تاني.",
  state: "طلب الربط انتهت صلاحيته أو اتكرر. اضغط «اربط حساب جوجل» وجرّب تاني.",
  denied: "رفضت الصلاحيات في شاشة جوجل، فما اتربط حاجة.",
  google: "جوجل رجّع خطأ أثناء الربط. جرّب تاني.",
  exchange: "تعذّر إتمام الربط مع جوجل. راجع Client ID وClient secret وعنوان الـRedirect URI.",
  client: "بيانات الـOAuth في config.php غير صحيحة (Client ID أو Client secret).",
  unreachable: "الاستضافة مش قادرة توصل لجوجل دلوقتي. جرّب بعد شوية.",
  norefresh: "جوجل ما رجّعش إذن دائم. شيل صلاحية التطبيق من myaccount.google.com/permissions واربط تاني.",
  scope: "ما وافقتش على أي صلاحية قراءة، فمفيش بيانات تتعرض.",
  server: "حصل خطأ في الخادم أثناء الربط.",
}

/* ───────────── loading / error states ───────────── */

const skeleton = (rows = 3) => h("div", { class: "gx-skel", "aria-hidden": "true" }, Array.from({ length: rows }, () => h("i")))
const busy = (text) => h("div", { class: "gx-busy", role: "status" }, h("span", { class: "gx-spin", "aria-hidden": "true" }), text)

const ERR_TITLE = {
  google_api_disabled: "الخدمة مش مفعّلة في Google Cloud",
  google_forbidden: "الحساب المربوط ما عندوش صلاحية",
  google_quota: "جوجل وقّف الطلبات مؤقتًا",
  google_unreachable: "تعذّر الوصول لجوجل",
  google_reconnect: "لازم تربط الحساب تاني",
  google_not_found: "جوجل مش لاقي المورد ده",
  google_api: "جوجل رجّع خطأ",
  google_bad_request: "جوجل رفض الطلب",
  google_scope: "الصلاحية دي ناقصة",
}
/** The {code, message, activationUrl} blobs the properties call returns, shaped like a thrown ApiError. */
const asErr = (x) => ({ code: x.code, message: x.message, extra: { activationUrl: x.activationUrl } })

function errorPanel(e, { retry, reconnect } = {}) {
  const code = e?.code ?? ""
  const activation = safeConsole(e?.extra?.activationUrl)
  const actions = []
  if (activation) actions.push(extBtn(activation, "تفعيل الخدمة", "btn btn--primary btn--sm"))
  const needsLink = code === "google_reconnect" || code === "google_scope"
  if (needsLink && reconnect) actions.push(h("button", { class: "btn btn--primary btn--sm", type: "button", onclick: reconnect }, icon("link"), "إعادة الربط"))
  if (retry && !needsLink) actions.push(h("button", { class: "btn btn--glass btn--sm", type: "button", onclick: retry }, icon("refresh"), activation ? "جرّب تاني بعد التفعيل" : "إعادة المحاولة"))
  return h("div", { class: "gx-err", role: "alert" },
    icon("alert"),
    h("div", { class: "stack" }, h("b", { text: ERR_TITLE[code] ?? "تعذّر تحميل البيانات" }), h("span", { class: "tiny muted", text: e?.message ?? "حصل خطأ غير متوقع." })),
    actions.length ? h("div", { class: "row row--wrap gx-err__acts" }, actions) : null)
}

const stalePill = (r) => (r?.stale ? chip("بيانات قديمة", "warn", { ico: "clock", title: `${r.staleReason ?? "جوجل مش متاح دلوقتي"} — آخر تحديث ${fmtDate(r.fetchedAt)}` }) : null)
const updatedNote = (r, extra = "") => quiet(`${r?.fetchedAt ? `آخر تحديث ${fmtRel(r.fetchedAt)}${r.cached ? " (من الكاش)" : ""}` : ""}${extra ? ` · ${extra}` : ""}`)
const withStale = (node, r) => { const s = stalePill(r); if (s) node.prepend(h("div", { class: "row" }, s)); return node }

/* ───────────── tables and bars ───────────── */

const PREVIEW_ROWS = 5, EXPANDED_ROWS = 50
const SEARCH_COLS = [
  { key: "clicks", label: "نقرات", fmt: fmtNum },
  { key: "impressions", label: "ظهور", fmt: fmtNum },
  { key: "ctr", label: "CTR", fmt: (v) => pct(v, 1) },
  { key: "position", label: "الترتيب", fmt: (v) => dec1(v), asc: true },
]

/**
 * A sortable «name | numbers» table that shows the top few rows and expands on demand.
 * Sorting and expansion live in ui.tables[id], so they survive a repaint (range change, refresh).
 */
function dataTable(id, rows, { name, cols = SEARCH_COLS, link = false, ltrNames = false, ui, sort = { key: "impressions", dir: "desc" }, empty = "مفيش بيانات في الفترة دي." }) {
  if (!rows.length) return quiet(empty)
  const st = (ui.tables[id] ??= { ...sort, all: false })
  const host = h("div", { class: "gx-table" })
  const draw = (refocus = null) => {
    const sign = st.dir === "asc" ? 1 : -1
    const sorted = [...rows].sort((a, b) => sign * (a[st.key] - b[st.key]) || (b.impressions ?? 0) - (a.impressions ?? 0) || (b.clicks ?? 0) - (a.clicks ?? 0))
    const shown = sorted.slice(0, st.all ? EXPANDED_ROWS : PREVIEW_ROWS)
    const grid = vars(h("div", { class: "gx-rows", role: "table", "aria-label": name }), { "--n": cols.length })
    grid.appendChild(h("div", { class: "gx-rows__row gx-rows__row--head", role: "row" },
      h("span", { role: "columnheader", text: name }),
      cols.map((c) => h("span", { class: `gx-c gx-c--${c.key}`, role: "columnheader", "aria-sort": st.key === c.key ? (st.dir === "asc" ? "ascending" : "descending") : "none" },
        h("button", { class: `gx-sort${st.key === c.key ? " is-on" : ""}`, type: "button", "data-key": c.key, title: `ترتيب حسب ${c.label}`, onclick: () => {
          if (st.key === c.key) st.dir = st.dir === "asc" ? "desc" : "asc"
          else { st.key = c.key; st.dir = c.asc ? "asc" : "desc" }
          draw(c.key)
        } }, c.label, st.key === c.key ? icon(st.dir === "asc" ? "up" : "down") : null)))))
    for (const r of shown) {
      const href = link ? safeHttp(r.key) : null
      const label = r.label ?? r.key
      const tip = (r.urls ?? [r.key]).join("\n")
      const nameNode = href
        ? h("a", { class: "gx-rows__name ltr", href, target: "_blank", rel: "noopener noreferrer", title: tip, text: label })
        : h("span", { class: `gx-rows__name${ltrNames ? " ltr" : ""}`, title: tip, text: label })
      grid.appendChild(h("div", { class: "gx-rows__row", role: "row" }, nameNode, cols.map((c) => h("b", { class: `num gx-c gx-c--${c.key}`, role: "cell", text: c.fmt(r[c.key], r) }))))
    }
    const more = rows.length > PREVIEW_ROWS
      ? h("button", { class: "btn btn--glass btn--sm gx-table__more", type: "button", "aria-expanded": String(st.all), onclick: () => { st.all = !st.all; draw() } }, st.all ? "عرض أقل" : `عرض الكل (${fmtNum(Math.min(rows.length, EXPANDED_ROWS))})`)
      : null
    host.replaceChildren(grid, ...(more ? [more] : []))
    if (refocus) host.querySelector(`.gx-sort[data-key="${refocus}"]`)?.focus()
  }
  draw()
  return host
}

/** Horizontal share bars: items = [{ label, value }]. Zero rows are left out; the top few show, the rest on demand. */
function shareBars(id, items, { fmt = fmtNum, total, ui, limit = PREVIEW_ROWS } = {}) {
  const real = items.filter((i) => i.value > 0).sort((a, b) => b.value - a.value)
  const sum = total ?? real.reduce((a, i) => a + i.value, 0)
  if (!real.length || !sum) return quiet("مفيش بيانات في الفترة دي.")
  const st = (ui.tables[id] ??= { all: false })
  const host = h("div", { class: "gx-share" })
  const draw = () => {
    const shown = st.all ? real : real.slice(0, limit)
    const list = h("div", { class: "gx-bars" }, shown.map((i) => {
      const bar = h("i")
      vars(bar, { "--w": `${Math.max(2, (i.value / sum) * 100).toFixed(1)}%` })
      const share = i.value / sum
      return h("div", { class: "gx-bars__row" },
        h("span", { class: "gx-bars__l", title: i.label, text: i.label }),
        h("span", { class: "gx-bars__t", "aria-hidden": "true" }, bar),
        h("b", { class: "num", text: fmt(i.value) }),
        h("span", { class: "tiny muted num gx-bars__p", text: share < 0.005 ? "<1%" : `${Math.round(share * 100)}%` }))
    }))
    const more = real.length > limit
      ? h("button", { class: "btn btn--glass btn--sm gx-table__more", type: "button", "aria-expanded": String(st.all), onclick: () => { st.all = !st.all; draw() } }, st.all ? "عرض أقل" : `عرض الكل (${fmtNum(real.length)})`)
      : null
    host.replaceChildren(list, ...(more ? [more] : []))
  }
  draw()
  return host
}

/** A metric button: label, number and change. Clicking it switches the chart below. */
function kpi({ label, value, change = null, small = false, active = false, onPick = null }) {
  const body = [h("span", { class: "gx-kpi__l", text: label }), h("b", { class: "gx-kpi__v num", text: value }), change ?? h("span"),
    small ? h("span", { class: "gx-kpi__s", title: SMALL_TITLE, text: "عينة صغيرة" }) : null]
  return onPick
    ? h("button", { class: "gx-kpi", type: "button", "aria-pressed": String(active), onclick: onPick }, body)
    : h("div", { class: "gx-kpi gx-kpi--static" }, body)
}

const legend = (...items) => h("div", { class: "row row--wrap gx-legend" }, items.map(([cls, text]) => h("span", { class: "row tiny muted" }, h("i", { class: `legend-dot legend-dot--${cls}` }), text)))
const smallNote = () => h("p", { class: "gx-small tiny muted" }, icon("sliders"), "الأرقام لسه صغيرة، فبنعرض الفرق الفعلي بدل النسبة المئوية (النسبة على عينة صغيرة بتضلل).")

/* ───────────── Search Console ───────────── */

const SEARCH_METRICS = [
  { key: "clicks", label: "إجمالي النقرات", fmt: fmtNum, unit: "clicks" },
  { key: "impressions", label: "مرات الظهور", fmt: fmtNum, unit: "impressions" },
  { key: "ctr", label: "نسبة النقر (CTR)", fmt: (v) => pct(v, 1), integer: false, rate: true, basis: ["clicks", "impressions"], per: "impressions" },
  { key: "position", label: "متوسط الترتيب", fmt: (v) => dec1(v), integer: false, invert: true, lowerBetter: true, abs: true, basis: "impressions", per: "impressions" },
]

/** Search Console recorded nothing in this period. */
const noActivity = (r) => !r.totals.clicks && !r.totals.impressions
/** …and nothing in the period before it either: a brand-new property, or the wrong site. (A fall to zero after earlier traffic is not «empty»: those numbers are real and stay on screen.) */
const searchEmpty = (r) => noActivity(r) && !r.prev?.clicks && !r.prev?.impressions

/** One calm explanation, with the two things worth trying, instead of four zeros and an empty chart. */
function noSearchData(r, ctx) {
  const site = String(r.site ?? "")
  const isDomain = site.startsWith("sc-domain:")
  const days = r.range?.days ?? ctx.days
  const lines = [
    `جوجل ما سجّلش أي ظهور أو نقرات لـ${ltr(isDomain ? site.slice(10) : site || "الموقع")} في آخر ${fmtNum(days)} يوم ولا في الفترة اللي قبلها.`,
    "لو الموقع اتضاف أو اتأكّد في Search Console قريب، الأرقام بتبدأ تظهر بعد يوم أو اتنين.",
    ...(site && !isDomain ? ["الـproperty من نوع «بادئة العنوان» بتغطي عنوان واحد بس (https أو www بالظبط). لو الموقع بيفتح على أكتر من عنوان، property من نوع «النطاق» (Domain) بتغطيهم كلهم."] : []),
  ]
  return h("div", { class: "gx-empty gx-empty--search" }, icon("search"),
    h("div", { class: "stack" }, h("b", { text: "لسه مفيش بيانات بحث للموقع ده" }), lines.map((text) => h("span", { class: "tiny muted", text }))),
    h("div", { class: "row row--wrap gx-empty__acts" },
      days < 90 ? h("button", { class: "btn btn--glass btn--sm", type: "button", "data-act": "longer", onclick: () => ctx.setDays(90) }, icon("clock"), "جرّب 90 يوم") : null,
      h("button", { class: "btn btn--glass btn--sm", type: "button", "data-act": "site", onclick: () => ctx.openSettings("site") }, icon("sliders"), "تغيير الموقع")))
}

/** The four headline numbers plus the chart. Clicking a number switches the chart to it. With nothing recorded at all it is one explanation instead. */
function renderOverview(r, ctx) {
  const ui = ctx.ui
  if (searchEmpty(r)) return h("div", { class: "gx-sec" }, noSearchData(r, ctx), updatedNote(r, "بيانات Search Console بتتأخر يومين تقريبًا."))
  const t = r.totals, p = r.prev
  const chartHost = h("div", { class: "gx-chart" })
  const kpiHost = h("div", { class: "gx-kpis", role: "group", "aria-label": "اختار المقياس اللي يظهر في الرسم" })
  const draw = () => {
    const m = SEARCH_METRICS.find((x) => x.key === ui.searchMetric) ?? SEARCH_METRICS[0]
    const dates = r.daily.map((d) => d.d)
    const series = (rows) => rows.map((d) => (m.key === "position" ? (d.impressions > 0 ? d.position : null) : d[m.key]))
    chartHost.replaceChildren(lineChart({
      dates, current: series(r.daily), previous: series(r.prevDaily), prevDates: r.prevDaily.map((d) => d.d),
      format: m.fmt, axis: m.key === "ctr" ? (v) => pct(v, 1) : m.key === "position" ? (v) => dec1(v) : undefined,
      invert: Boolean(m.invert), integer: m.integer !== false, area: !m.invert, label: m.label, prevLabel: "الفترة السابقة",
    }))
    kpiHost.replaceChildren(...SEARCH_METRICS.map((x) => {
      const c = metricChange(x, t, p)
      return kpi({ label: x.label, value: metricValue(x, t), change: c.node, small: c.small, active: x.key === m.key, onPick: () => { ui.searchMetric = x.key; draw() } })
    }))
  }
  draw()
  const anySmall = SEARCH_METRICS.some((x) => metricChange(x, t, p).small)
  return h("div", { class: "gx-sec" },
    kpiHost, chartHost,
    legend(["cur", `${fmtDayMonth(r.range.start)} – ${fmtDayMonth(r.range.end)}`], ["prev", `الفترة السابقة ${fmtDayMonth(r.range.prevStart)} – ${fmtDayMonth(r.range.prevEnd)}`]),
    anySmall ? smallNote() : null,
    updatedNote(r, "بيانات Search Console بتتأخر يومين تقريبًا."))
}

/** The tabs under an empty period: one line, not two blocks that each say «no data». */
const nothingYet = () => h("div", { class: "gx-sec" }, quiet("مفيش بيانات بحث في الفترة دي. الجداول هتتعبّى أول ما جوجل يسجّل ظهور للموقع."))

function searchPanel(r, ui) {
  if (noActivity(r)) return nothingYet()
  const queries = r.queries.map((q) => ({ ...q, label: q.key }))
  return h("div", { class: "gx-two" },
    block("أكتر كلمات بحث ظهرت لموقعك", dataTable("queries", queries, { name: "الكلمة", ui })),
    block("أكتر صفحات ظاهرة في البحث", dataTable("pages", mergePages(r.pages), { name: "الصفحة", link: true, ui })))
}

function audiencePanel(r, ui) {
  if (noActivity(r)) return nothingYet()
  const sumOf = (rows, key) => rows.reduce((a, x) => a + x[key], 0)
  // with only a handful of clicks every share would be 0%, so the bars fall back to impressions
  const key = sumOf(r.countries, "clicks") >= 10 && sumOf(r.devices, "clicks") >= 10 ? "clicks" : "impressions"
  const pick = (rows, name) => rows.map((x) => ({ label: name(x.key), value: x[key] }))
  return h("div", { class: "gx-sec" },
    key === "impressions" ? h("p", { class: "gx-small tiny muted" }, icon("eye"), "النسب محسوبة على مرات الظهور لأن النقرات لسه قليلة.") : null,
    h("div", { class: "gx-two" },
      block("الدول", shareBars("countries", pick(r.countries, countryName), { total: sumOf(r.countries, key), ui })),
      block("الأجهزة", shareBars("devices", pick(r.devices, deviceName), { total: sumOf(r.devices, key), ui }))))
}

/* ───────────── Sitemaps ───────────── */

const STALE_DAYS = 60
const monthYear = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "Africa/Cairo", month: "long", year: "numeric" })
const sitemapName = (s) => shortPath(s.path).replace(/^\//, "") || s.path

/** What is wrong with a sitemap, in short phrases (empty when nothing is). */
function sitemapIssue(s) {
  const parts = []
  let tone = null
  const raise = (t) => { if (tone === null || (t === "danger") || (t === "warn" && tone === "info")) tone = t }
  if (s.errors > 0) { parts.push(s.errors === 1 ? "فيه خطأ" : `فيه ${fmtNum(s.errors)} ${noun(s.errors, ["خطأ", "أخطاء"])}`); raise("danger") }
  if (s.warnings > 0) { parts.push(s.warnings === 1 ? "فيه تحذير" : `فيه ${fmtNum(s.warnings)} ${noun(s.warnings, ["تحذير", "تحذيرات"])}`); raise("warn") }
  if (!s.lastDownloaded) { parts.push("لم يقرأه جوجل بعد"); raise("warn") }
  else if ((Date.now() - new Date(s.lastDownloaded).getTime()) / 86400000 > STALE_DAYS) { parts.push(`آخر قراءة ${monthYear.format(new Date(s.lastDownloaded))}`); raise("warn") }
  if (s.pending) { parts.push("قيد المعالجة"); raise("info") }
  return parts.length ? { tone, parts } : null
}

function sitemapBlock(st, site) {
  const link = extBtn(`https://search.google.com/search-console/sitemaps?resource_id=${encodeURIComponent(site)}`, "إدارة الـSitemaps")
  let body
  if (st.s === "err") body = quiet("تعذّر قراءة حالة الـSitemaps دلوقتي.")
  else if (!st.data) body = skeleton(2)
  else {
    const list = st.data.sitemaps ?? []
    body = list.length
      ? h("div", { class: "gx-sm" }, list.map((s) => {
        const issue = sitemapIssue(s)
        return h("div", { class: "gx-sm__row" },
          h("span", { class: "gx-sm__p ltr", title: s.path, text: sitemapName(s) }),
          h("span", { class: "tiny muted", text: s.submitted ? `${fmtNum(s.submitted)} رابط` : "" }),
          h("span", { class: "tiny muted", title: s.lastDownloaded ? fmtDate(s.lastDownloaded) : "", text: s.lastDownloaded ? `آخر قراءة: ${fmtDay(s.lastDownloaded)}` : "لم يُقرأ بعد" }),
          issue ? chip(issue.parts[0], issue.tone, { dot: true }) : chip("سليم", "ok", { dot: true }))
      }))
      : h("div", { class: "row row--wrap" }, chip("مفيش Sitemap مُرسل لجوجل", "warn", { dot: true }), h("span", { class: "tiny muted", text: "ابعت sitemap.xml من Search Console عشان جوجل يكتشف الصفحات أسرع." }))
  }
  return block("خرائط الموقع (Sitemaps)", body, link)
}

/* ───────────── Analytics ───────────── */

const GA_METRICS = [
  { key: "users", label: "المستخدمون", fmt: fmtNum, pick: true, unit: "users" },
  { key: "sessions", label: "الجلسات", fmt: fmtNum, pick: true, unit: "sessions" },
  { key: "views", label: "مشاهدات الصفحات", fmt: fmtNum, pick: true, unit: "views" },
  { key: "engagementRate", label: "معدل التفاعل", fmt: (v) => pct(v, 0), rate: true, basis: "sessions", per: "sessions" },
  { key: "avgSeconds", label: "متوسط مدة الجلسة", fmt: dur, secs: true, basis: "sessions", per: "sessions" },
]
const analyticsEmpty = (r) => !r.totals.users && !r.totals.sessions && !r.daily.length

function renderAnalytics(r, ctx) {
  const ui = ctx.ui
  const t = r.totals, p = r.prev
  if (analyticsEmpty(r)) {
    const ids = ctx.props?.properties?.find((x) => x.id === r.property)?.measurementIds ?? []
    return h("div", { class: "gx-sec" },
      h("div", { class: "gx-empty" }, icon("chart"),
        h("div", { class: "stack" },
          h("b", { text: "لسه مفيش زيارات متسجّلة في الـproperty دي" }),
          h("span", { class: "tiny muted", text: "Analytics بياخد لحد ~24 ساعة بعد أول زيارة لحد ما الأرقام تظهر هنا. لو عدّى أكتر من كده، اتأكد إن الـMeasurement ID ده هو نفسه اللي في كود التتبع على الموقع." }),
          ids.length ? h("span", { class: "row row--wrap tiny" }, "Measurement ID: ", ...ids.map((id) => h("span", { class: "code", text: id }))) : null)),
      updatedNote(r))
  }
  const chartHost = h("div", { class: "gx-chart" })
  const kpiHost = h("div", { class: "gx-kpis gx-kpis--5", role: "group", "aria-label": "اختار المقياس اللي يظهر في الرسم" })
  const draw = () => {
    const m = GA_METRICS.find((x) => x.key === ui.gaMetric && x.pick) ?? GA_METRICS[0]
    chartHost.replaceChildren(lineChart({ dates: r.daily.map((d) => d.d), current: r.daily.map((d) => d[m.key]), format: m.fmt, label: m.label, height: 200 }))
    kpiHost.replaceChildren(...GA_METRICS.map((x) => {
      const c = metricChange(x, t, p)
      return kpi({ label: x.label, value: metricValue(x, t), change: c.node, small: c.small, active: x.pick && x.key === m.key, onPick: x.pick ? () => { ui.gaMetric = x.key; draw() } : null })
    }))
  }
  draw()
  const pages = block("أكتر صفحات اتشافت", dataTable("ga-pages", r.pages.map((x) => ({ ...x, label: x.key })), {
    name: "الصفحة", ltrNames: true, ui, sort: { key: "value", dir: "desc" },
    cols: [{ key: "value", label: "مشاهدات", fmt: fmtNum }, { key: "users", label: "مستخدمين", fmt: fmtNum }],
  }))
  const sources = block("مصادر الزيارات", shareBars("ga-channels", r.channels.map((c) => ({ label: channelName(c.key), value: c.value })), { ui }))
  const devices = block("الأجهزة", shareBars("ga-devices", r.devices.map((c) => ({ label: deviceName(c.key), value: c.value })), { ui }))
  return h("div", { class: "gx-sec" }, kpiHost, chartHost,
    legend(["cur", `آخر ${fmtNum(r.range.days)} يوم (من أمس)`]),
    GA_METRICS.some((x) => metricChange(x, t, p).small) ? smallNote() : null,
    h("div", { class: "gx-two" }, pages, h("div", { class: "gx-col" }, sources, devices)), updatedNote(r))
}

/* ───────────── PageSpeed ───────────── */

const scoreTone = (s) => (s === null || s === undefined ? "var(--faint)" : s >= 90 ? "var(--ok)" : s >= 50 ? "var(--warn)" : "var(--danger)")
const CAT_TONE = { FAST: ["ok", "سريع"], AVERAGE: ["warn", "متوسط"], SLOW: ["danger", "بطيء"] }
const LCP = { good: 2500, poor: 4000, max: 6000 }

/** Largest Contentful Paint on a good / needs-work / poor scale, with a pin where this page sits. Real-user data wins over the lab test. */
function lcpIndicator(r) {
  const field = r.field?.lcp
  const ms = field ? field.p75 : r.lab?.lcp
  if (ms === null || ms === undefined || !Number.isFinite(Number(ms))) return null
  const tone = ms <= LCP.good ? "ok" : ms <= LCP.poor ? "warn" : "danger"
  const pin = vars(h("em", { class: "gx-lcp__pin" }), { "--x": `${Math.min(100, (ms / LCP.max) * 100).toFixed(1)}%` })
  return h("div", { class: "gx-lcp" },
    h("div", { class: "between" },
      h("div", { class: "stack" }, h("span", { class: "gx-lcp__l", title: "أكبر عنصر ظاهر (Largest Contentful Paint)" }, h("b", { class: "ltr", text: "LCP" }), " · أكبر عنصر ظاهر"), h("span", { class: "tiny muted", text: field ? "من مستخدمين حقيقيين (النسبة 75)" : "من اختبار معملي" })),
      h("div", { class: "row" }, h("b", { class: "gx-lcp__v num", text: secs(ms) }), chip(tone === "ok" ? "ممتاز" : tone === "warn" ? "محتاج تحسين" : "بطيء", tone, { dot: true }))),
    h("div", { class: "gx-lcp__bar", role: "img", "aria-label": `LCP ${secs(ms)}: الحد الجيد 2.5 ث والحد الضعيف 4 ث` },
      h("i", { class: "is-ok" }), h("i", { class: "is-warn" }), h("i", { class: "is-danger" }), pin),
    h("div", { class: "gx-lcp__ticks tiny muted num" }, h("span", { text: "0" }), h("span", { text: "2.5 ث" }), h("span", { text: "4 ث" }), h("span", { text: `${ltr("6+")} ث` })))
}

function renderSpeed(r) {
  const labels = [["performance", "الأداء"], ["accessibility", "إتاحة الوصول"], ["bestPractices", "أفضل الممارسات"], ["seo", "SEO"]]
  const rings = h("div", { class: "gx-rings" }, labels.map(([k, label]) => {
    const s = r.scores[k]
    return h("div", { class: "gx-ring" }, ring((s ?? 0) / 100, { top: s === null ? "—" : fmtNum(s), bottom: "من 100", tone: scoreTone(s) }), h("b", { text: label }))
  }))

  const vital = (name, key, fmt, labelLong) => {
    const f = r.field?.[key]
    const [tone, text] = CAT_TONE[f?.category] ?? ["", "—"]
    return h("div", { class: "gx-vital" },
      h("span", { class: "gx-vital__l", title: labelLong, text: name }),
      h("b", { class: "num gx-vital__v", text: f ? fmt(f.p75) : "—" }),
      f ? chip(text, tone, { dot: true }) : h("span", { class: "tiny muted", text: "بدون بيانات" }))
  }
  const hasField = Object.keys(r.field ?? {}).length > 0
  const labRow = (name, v, fmt) => h("div", { class: "gx-lab__row" }, h("span", { text: name }), h("b", { class: "num", text: v === null || v === undefined ? "—" : fmt(v) }))

  const top = (r.issues ?? []).slice(0, 3)
  const report = extBtn(`https://pagespeed.web.dev/analysis?url=${encodeURIComponent(r.url)}&form_factor=${r.strategy === "desktop" ? "desktop" : "mobile"}`, "التقرير الكامل")
  const recs = block("أهم التوصيات لتحسين السرعة", top.length
    ? h("div", { class: "gx-lab" }, top.map((i) => h("div", { class: "gx-lab__row" }, h("span", { text: i.title }), i.savingsMs >= 100 ? chip(`وفّر ~${secs(i.savingsMs)}`, "info") : null)))
    : quiet((r.scores.performance ?? 0) >= 90 ? "مفيش توصيات كبيرة — الصفحة سريعة." : "جوجل ما رجّعش توصيات محددة للصفحة دي. افتح التقرير الكامل للتفاصيل."), report)

  return h("div", { class: "gx-sec" },
    rings,
    h("div", { class: "gx-two" }, lcpIndicator(r) ?? h("div"), recs),
    h("div", { class: "gx-two" },
      block("تجربة المستخدمين الحقيقيين (آخر 28 يوم · النسبة 75)", hasField
        ? h("div", { class: "gx-vitals" }, vital("LCP", "lcp", (v) => secs(v), "أكبر عنصر ظاهر (Largest Contentful Paint)"), vital("INP", "inp", (v) => `${fmtNum(Math.round(v))} م.ث`, "زمن الاستجابة للتفاعل (Interaction to Next Paint)"), vital("CLS", "cls", (v) => String(v), "ثبات التخطيط (Cumulative Layout Shift)"))
        : quiet("مفيش بيانات مستخدمين حقيقيين كفاية (عدد الزيارات لسه قليل). الأرقام اللي جنبها من اختبار معملي.")),
      block("اختبار معملي (Lighthouse)", h("div", { class: "gx-lab" },
        labRow("أول ظهور للمحتوى (FCP)", r.lab.fcp, secs), labRow("أكبر عنصر (LCP)", r.lab.lcp, secs), labRow("زمن الحجب (TBT)", r.lab.tbt, (v) => `${fmtNum(Math.round(v))} م.ث`),
        labRow("ثبات التخطيط (CLS)", r.lab.cls, (v) => String(Math.round(v * 1000) / 1000)), labRow("مؤشر السرعة", r.lab.si, secs)))),
    updatedNote({ ...r, fetchedAt: r.analysedAt ?? r.fetchedAt, cached: false }, `الصفحة: ${shortPath(r.url)}`))
}

/* ───────────── alerts: what needs attention, most serious first ───────────── */

const TONE_RANK = { danger: 0, warn: 1, info: 2 }

function computeAlerts(ctx) {
  const sel = ctx.status.selection ?? {}
  const st = ctx.state
  const list = []
  const add = (a) => list.push(a)
  const toTech = { label: "التفاصيل", tab: "technical" }
  const errText = (e) => ERR_TITLE[e?.code] ?? "تعذّر تحميل البيانات"
  const propsKnown = Boolean(ctx.props || ctx.propsError)
  let checking = false

  // Search Console
  if (!sel.gscSite) {
    if (propsKnown) add({ id: "gsc-pick", tone: "warn", ico: "search", text: "لسه ما اخترتش موقع Search Console", go: { label: "اختار", settings: "site" } })
  } else {
    if (st.search.s === "err") add({ id: "gsc-err", tone: "danger", ico: "alert", text: `بيانات البحث: ${errText(st.search.err)}`, go: { label: "التفاصيل", tab: "search" } })
    else if (st.search.data?.stale) add({ id: "gsc-stale", tone: "warn", ico: "clock", text: "بيانات البحث قديمة: جوجل مش متاح دلوقتي", go: { label: "التفاصيل", tab: "search" } })
    // sitemaps
    const sm = st.sitemaps
    if (sm.s === "loading" || sm.s === "idle") checking = true
    else if (sm.s === "err") add({ id: "sm-err", tone: "info", ico: "alert", text: "تعذّر قراءة حالة الـSitemaps دلوقتي", go: toTech })
    else {
      const maps = sm.data?.sitemaps ?? []
      if (!maps.length) add({ id: "sm-none", tone: "warn", ico: "alert", text: "مفيش Sitemap مُرسل لجوجل", go: toTech })
      const bad = maps.map((s) => ({ s, issue: sitemapIssue(s) })).filter((x) => x.issue)
      if (bad.length > 2) add({ id: "sm-many", tone: bad.some((x) => x.issue.tone === "danger") ? "danger" : "warn", ico: "alert", text: `${fmtNum(bad.length)} من ${fmtNum(maps.length)} خرائط موقع فيها مشاكل`, go: toTech })
      else for (const { s, issue } of bad) add({ id: `sm-${s.path}`, tone: issue.tone, ico: "alert", text: `${ltr(sitemapName(s))} ${issue.parts.join(" · ")}`, go: toTech })
    }
  }

  // PageSpeed (mobile is the one that counts)
  const sp = st["speed:mobile"]
  if (sp.s === "loading" || sp.s === "idle") checking = true
  else if (sp.s === "err") add({ id: "psi-err", tone: "info", ico: "bolt", text: "تعذّر قياس سرعة الموبايل", go: toTech })
  else {
    const score = sp.data?.scores?.performance
    if (score !== null && score !== undefined && score < 90) add({ id: "psi-low", tone: score < 50 ? "danger" : "warn", ico: "bolt", text: `أداء الموبايل ${fmtNum(score)} من 100`, go: toTech })
  }

  // Analytics
  if (!sel.gaProperty) {
    if (propsKnown) add({ id: "ga-none", tone: "info", ico: "chart", text: "Analytics مش مربوط", go: { label: "اربط property", settings: "prop" } })
  } else if (st.analytics.s === "err") add({ id: "ga-err", tone: "warn", ico: "alert", text: `Analytics: ${errText(st.analytics.err)}`, go: { label: "التفاصيل", tab: "traffic" } })
  else if (st.analytics.s === "ok" && st.analytics.data && analyticsEmpty(st.analytics.data)) add({ id: "ga-empty", tone: "info", ico: "chart", text: "Analytics متوصل بس لسه مفيش زيارات متسجّلة", go: { label: "التفاصيل", tab: "traffic" } })

  list.sort((a, b) => TONE_RANK[a.tone] - TONE_RANK[b.tone])
  return { list, checking }
}

/* ───────────── sections that explain themselves when nothing is chosen ───────────── */

function pickSiteNode(ctx) {
  const p = ctx.props
  if (p?.gscError) return errorPanel(asErr(p.gscError), { retry: () => ctx.loadProps(true), reconnect: ctx.reconnect })
  if (ctx.propsError) return errorPanel(ctx.propsError, { retry: () => ctx.loadProps(true), reconnect: ctx.reconnect })
  if (!p) return skeleton(2)
  if (!p.sites?.length) {
    return emptyBlock("search", "مفيش مواقع في حساب Search Console ده", "ضيف موقعك في Search Console وأكّد ملكيته، وبعدين ارجع هنا.",
      extBtn("https://search.google.com/search-console/welcome", "إضافة موقع"))
  }
  return emptyBlock("sliders", "اختار موقعك من Search Console", "اختار الموقع من إعدادات الربط.",
    h("button", { class: "btn btn--glass btn--sm", type: "button", onclick: () => ctx.openSettings("site") }, "اختار دلوقتي"))
}

function connectAnalyticsNode(ctx) {
  const p = ctx.props
  if (p?.gaError) return errorPanel(asErr(p.gaError), { retry: () => ctx.loadProps(true), reconnect: ctx.reconnect })
  if (ctx.propsError) return errorPanel(ctx.propsError, { retry: () => ctx.loadProps(true), reconnect: ctx.reconnect })
  if (!p) return skeleton(2)
  const create = extBtn("https://analytics.google.com/analytics/web/#/provision/create", "إنشاء Property")
  const host = ctx.status.siteHost || "الموقع"
  if (!p.properties?.length) {
    return emptyBlock("chart", "مفيش Property في حساب Analytics ده", "لسه ما اتعملش Google Analytics 4 لموقعك. اعمل property جديدة، وبعدين ركّب كود التتبع على الموقع.", create)
  }
  const match = p.properties.find((x) => x.match)
  if (match) {
    return emptyBlock("chart", `لقينا property لموقعك: ${match.name}`, "اختارها عشان تظهر الزيارات هنا.",
      h("button", { class: "btn btn--primary btn--sm", type: "button", onclick: () => ctx.openSettings("prop") }, "اختار الـproperty"))
  }
  return emptyBlock("chart", "Analytics مش مربوط بالموقع",
    `في حسابك ${fmtNum(p.properties.length)} ${noun(p.properties.length, ["property", "properties"])} بس ولا واحدة منهم لـ${host}. اعمل property جديدة للموقع، أو اختار واحدة موجودة لو هي بتاعتك.`,
    create, h("button", { class: "btn btn--glass btn--sm", type: "button", onclick: () => ctx.openSettings("prop") }, "اختار property موجودة"))
}

/* ───────────── first-time setup + connect ───────────── */

const copyBtn = (value, text = "نسخ", input = null) => h("button", { class: "btn btn--glass btn--sm", type: "button", onclick: async () => {
  try { await navigator.clipboard.writeText(value); toast("اتنسخ.") } catch { input?.select?.(); toast("حدّد النص وانسخه يدويًا.", "err") }
} }, icon("copy"), text)

function copyField(value, label) {
  const input = h("input", { type: "text", readonly: true, value, dir: "ltr", "aria-label": label, onfocus: (e) => e.target.select() })
  return h("div", { class: "gx-copy" }, input, copyBtn(value, "نسخ", input))
}

function setupBody(status) {
  const snippet = "<?php\nreturn [\n'google' => [\n    'client_id'     => 'xxxxxxxxxx.apps.googleusercontent.com',\n    'client_secret' => 'YOUR_CLIENT_SECRET',\n],\n'site_url' => 'https://" + (status.siteHost || "codeandcanvas.net") + "',\n];"
  const cloud = "https://console.cloud.google.com"
  const apis = [["Google Search Console API", "searchconsole.googleapis.com"], ["Google Analytics Data API", "analyticsdata.googleapis.com"], ["Google Analytics Admin API", "analyticsadmin.googleapis.com"], ["PageSpeed Insights API", "pagespeedonline.googleapis.com"]]
  const steps = [
    ["أنشئ مشروع في Google Cloud", [h("p", { text: "لو عندك مشروع جاهز استخدمه. الخدمات المستخدمة هنا مجانية." }), extBtn(`${cloud}/projectcreate`, "فتح Google Cloud")]],
    ["فعّل 4 خدمات (APIs)", [h("p", { text: "دوس على كل واحدة واضغط Enable:" }), h("div", { class: "gx-links" }, apis.map(([name, id]) => extBtn(`${cloud}/apis/library/${id}`, name)))]],
    ["اضبط شاشة الموافقة (OAuth consent screen)", [h("p", { text: `اختار ${ltr("External")}، واكتب اسم التطبيق (مثلًا ${ltr("CC Admin")}) وبريدك. في الآخر اضغط «${ltr("Publish app")}» — لو سيبته ${ltr("Testing")} جوجل بيفصل الربط كل 7 أيام.` }), extBtn(`${cloud}/apis/credentials/consent`, "شاشة الموافقة")]],
    ["اعمل OAuth client ID", [h("p", {}, `من ${trail("Credentials", "Create credentials", "OAuth client ID")} — اختار النوع `, h("b", { text: ltr("Web application") }), ". وفي ", h("b", { text: ltr("Authorized redirect URIs") }), " حط العنوان ده بالظبط:"), copyField(status.redirectUri, "Redirect URI"), extBtn(`${cloud}/apis/credentials`, "Credentials")]],
    ["حط البيانات في config.php على السيرفر", [h("p", {}, `من ${trail("Hostinger", "File Manager")} افتح `, h("span", { class: "code", text: "cc-data/admin/config.php" }), ` (اعمله لو مش موجود، جنب ${ltr("public_html")} مش جواه) وحط فيه ده (الـsecret ما بيتحطش في الداشبورد ولا في ${ltr("GitHub")}):`), h("pre", { class: "gx-code ltr", text: snippet }), h("div", { class: "row" }, copyBtn(snippet, "نسخ الكود")), h("p", { class: "tiny muted", text: "بعد الحفظ حدّث الصفحة دي." })]],
  ]
  const checks = status.checks ?? {}
  const warns = [
    !checks.curl ? `إضافة cURL مش مفعّلة في PHP على الاستضافة (${trail("hPanel", "PHP Configuration", "Extensions")}).` : null,
    !checks.openssl ? "إضافة OpenSSL مش متاحة (لازم لتشفير بيانات الربط)." : null,
    !checks.https ? "اللوحة لازم تتفتح على HTTPS عشان جوجل يقبل الربط." : null,
  ].filter(Boolean)
  return h("div", { class: "gx-setup" },
    h("div", { class: "card" },
      h("div", { class: "card__head" }, h("span", { text: "إعداد ربط جوجل (مرة واحدة)" })),
      h("div", { class: "card__body" },
        h("p", { class: "page-desc", text: "عشان تشوف بيانات البحث والزيارات والسرعة جوا اللوحة محتاج تعمل «تطبيق» صغير في حسابك عند جوجل. الخطوات دي بتاخد ~10 دقايق، ومرة واحدة بس." }),
        warns.length ? h("div", { class: "notice notice--warn", role: "alert" }, warns.map((w) => h("div", { text: w }))) : null,
        h("ol", { class: "gx-steps" }, steps.map(([title, content]) => h("li", null, h("div", { class: "gx-steps__b" }, h("b", { text: title }), ...content)))))),
    h("div", { class: "notice" }, "الربط للقراءة فقط: اللوحة مش بتعدّل أي حاجة في Search Console أو Analytics."))
}

function connectBody(ctx) {
  const { status } = ctx
  let working = false
  const btn = h("button", { class: "btn btn--primary", type: "button", onclick: async () => {
    if (working) return
    working = true
    btn.disabled = true
    btn.replaceChildren(icon("refresh"), "جارٍ التحويل لجوجل…")
    try {
      const { url } = await api.googleConnect()
      location.assign(url)
    } catch (e) {
      toast(e.message, "err")
      working = false
      btn.disabled = false
      btn.replaceChildren(icon("link"), status.needsReconnect ? "إعادة الربط" : "اربط حساب جوجل")
    }
  } }, icon("link"), status.needsReconnect ? "إعادة الربط" : "اربط حساب جوجل")
  const feature = (ico, title, text) => h("div", { class: "gx-feature" }, h("span", { class: "gx-feature__i" }, icon(ico)), h("div", { class: "stack" }, h("b", { text: title }), h("span", { class: "tiny muted", text })))
  return h("div", { class: "gx-connect" },
    h("div", { class: "card gx-hero" },
      h("div", { class: "card__body" },
        status.needsReconnect ? h("div", { class: "notice notice--warn", role: "alert" }, "ربط حساب جوجل انتهى أو اتسحب الإذن. اربطه تاني وهترجع كل بياناتك زي ما هي.") : null,
        h("h2", { class: "gx-hero__t", text: status.needsReconnect ? "أعد ربط حساب جوجل" : "اربط حساب جوجل" }),
        h("p", { class: "page-desc", text: "هتشوف في مكان واحد: ظهور موقعك في بحث جوجل، عدد الزيارات ومصادرها، وسرعة الموقع — من غير ما تفتح أي أداة تانية." }),
        h("div", { class: "gx-features" },
          feature("search", "Search Console", "كلمات البحث، النقرات، الترتيب، حالة الـSitemap"),
          feature("chart", "Google Analytics 4", "المستخدمون، الجلسات، مصادر الزيارات، أكتر الصفحات"),
          feature("bolt", "PageSpeed Insights", "درجات الأداء وسرعة الصفحة على الموبايل والكمبيوتر")),
        h("div", { class: "row row--wrap" }, btn),
        h("p", { class: "tiny muted tile__note", text: `هتظهرلك شاشة ${ltr("Google hasn’t verified this app")} لأن التطبيق بتاعك إنت — دوس ${ltr("Advanced")} وبعدها ${ltr("Go to (unsafe)")} وكمّل. الربط للقراءة فقط وتقدر تفصله في أي وقت من هنا.` }))))
}

/* ───────────── the page ───────────── */

const TABS = [
  { value: "search", label: "البحث" },
  { value: "audience", label: "الجمهور" },
  { value: "traffic", label: "الزيارات" },
  { value: "technical", label: "الصحة التقنية", count: 0 },
]
// which loaded reports a tab shows (a change in one of them repaints the open tab)
const TAB_KEYS = { search: ["search"], audience: ["search"], traffic: ["analytics"], technical: ["sitemaps", "speed:mobile", "speed:desktop"] }
const blank = () => ({ s: "idle", data: null, err: null, token: 0 })

/** Account, Search Console site and Analytics property pickers, in a dialog: they change once, not every visit. */
function openSettings(ctx, focus, { onSave }) {
  const m = modal({ title: "إعدادات الربط" })
  m.box.classList.add("modal--wide")
  const siteSel = h("select", { id: "gx-site", disabled: true }, h("option", { value: "", text: "جارٍ التحميل…" }))
  const propSel = h("select", { id: "gx-prop", disabled: true }, h("option", { value: "", text: "جارٍ التحميل…" }))
  const siteHint = h("p", { class: "field__hint" })
  const propHint = h("p", { class: "field__hint" })
  const help = h("div", { class: "gx-set__help" })

  const fill = () => {
    const props = ctx.props
    const sel = ctx.status.selection ?? {}
    if (!props) {
      const text = ctx.propsError ? "تعذّر التحميل" : "جارٍ التحميل…"
      siteSel.replaceChildren(h("option", { value: "", text }))
      propSel.replaceChildren(h("option", { value: "", text }))
      siteHint.replaceChildren(ctx.propsError?.message ?? "")
      return
    }
    const sites = props.sites ?? [], list = props.properties ?? []
    const siteLabel = (s) => (s.siteUrl.startsWith("sc-domain:") ? `دومين: ${ltr(s.siteUrl.slice(10))}` : ltr(s.siteUrl))
    siteSel.replaceChildren(h("option", { value: "", text: sites.length ? "— اختار الموقع —" : "مفيش مواقع" }),
      ...sites.map((s) => h("option", { value: s.siteUrl, selected: s.siteUrl === sel.gscSite, text: `${s.match ? "✓ " : ""}${siteLabel(s)}` })))
    if (sel.gscSite && !sites.some((s) => s.siteUrl === sel.gscSite)) siteSel.appendChild(h("option", { value: sel.gscSite, selected: true, text: `${siteLabel({ siteUrl: sel.gscSite })} (غير متاح)` }))
    propSel.replaceChildren(h("option", { value: "", text: list.length ? "— اختار الـproperty —" : "مفيش properties" }),
      ...list.map((p) => h("option", { value: p.id, selected: p.id === sel.gaProperty, text: `${p.match ? "✓ " : ""}${p.name} · ${ltr(idNum(p.id))}` })))
    siteSel.disabled = !sites.length
    propSel.disabled = !list.length
    const site = sites.find((s) => s.siteUrl === sel.gscSite)
    siteHint.replaceChildren(props.gscError ? (props.gscError.code === "google_scope" ? "الصلاحية ناقصة — أعد الربط." : props.gscError.message)
      : sites.length && !sel.gscSite ? "اختار الموقع عشان تظهر بيانات البحث."
        : site && !site.match ? "تنبيه: الموقع ده مختلف عن دومين اللوحة."
          : site?.siteUrl.startsWith("sc-domain:") ? "Domain property: بيشمل كل الروابط الفرعية (www وhttps)." : "")
    const chosen = list.find((p) => p.id === sel.gaProperty)
    propHint.replaceChildren(props.gaError ? (props.gaError.code === "google_scope" ? "الصلاحية ناقصة — أعد الربط." : props.gaError.message)
      : list.length && !sel.gaProperty ? "اختار الـproperty عشان تظهر بيانات الزيارات."
        : chosen && !chosen.match ? "تنبيه: الـproperty دي مش مربوطة بدومين اللوحة."
          : chosen?.measurementIds?.length ? `معرّف القياس: ${ltr(chosen.measurementIds.join(", "))}` : "")
    // no property belongs to this domain: say so, and where to make one
    help.replaceChildren()
    if (!props.gaError && !sel.gaProperty && list.length && !list.some((p) => p.match)) {
      help.append(h("div", { class: "notice" },
        `ولا property من الـ${fmtNum(list.length)} اللي في حسابك بتاعة ${ltr(ctx.status.siteHost || "الموقع ده")}. لو لسه معملتش واحدة، اعملها وبعدين ركّب كود التتبع.`,
        h("div", { class: "row row--wrap gx-set__acts" }, extBtn("https://analytics.google.com/analytics/web/#/provision/create", "إنشاء Property"))))
    }
  }

  const save = async (body, which) => {
    try {
      ctx.status = await api.googleSelect(body)
      toast("اتحفظ الاختيار.")
      await ctx.loadProps()
      fill()
      onSave(which)
    } catch (e) { toast(e.message, "err"); await ctx.loadProps(); fill() }
  }
  siteSel.addEventListener("change", () => save({ gscSite: siteSel.value }, "search"))
  propSel.addEventListener("change", () => save({ gaProperty: propSel.value }, "analytics"))

  const who = ctx.status.account?.email || "حساب جوجل"
  const granted = [ctx.status.scopes?.gsc ? "Search Console" : null, ctx.status.scopes?.ga ? "Analytics" : null].filter(Boolean)
  const since = ctx.status.account?.connectedAt ? `اتربط ${fmtRel(ctx.status.account.connectedAt)}` : "متصل"
  const by = ctx.status.account?.connectedBy ? ` · بواسطة ${ctx.status.account.connectedBy}` : ""
  m.body.append(
    h("div", { class: "gx-acct" },
      avatar(who, { soft: true }),
      h("div", { class: "stack" },
        h("b", { class: "ltr gx-acct__mail", text: who }),
        h("span", { class: "tiny muted", text: since + by }),
        h("span", { class: "row row--wrap" }, granted.map((g) => chip(g, "ok", { ico: "check" })), granted.length < 2 ? chip("صلاحية ناقصة — أعد الربط", "warn", { ico: "alert" }) : null, chip("قراءة فقط", "outline", { ico: "shield", title: "اللوحة بتقرأ البيانات بس ومش بتعدّل أي حاجة عند جوجل" })))),
    h("div", { class: "gx-set" },
      h("div", { class: "field" }, h("label", { for: "gx-site", text: "موقع Search Console" }), siteSel, siteHint),
      h("div", { class: "field" }, h("label", { for: "gx-prop", text: "Google Analytics property" }), propSel, propHint),
      help))
  m.foot.append(h("button", { class: "btn btn--primary", type: "button", onclick: m.close }, "تم"))
  fill()
  if (!ctx.props) ctx.propsReady.then(fill)
  if (focus === "prop") queueMicrotask(() => propSel.focus())
  return m
}

/** A small popover menu under a button (Escape, outside click and Arrow keys work; the page's own menus live in the top bar). */
function popMenu(label, ico, build, cleanups) {
  const btn = h("button", { class: "icon-btn gx-more__btn", type: "button", "aria-haspopup": "menu", "aria-expanded": "false", "aria-label": label, title: label }, icon(ico))
  const wrap = h("div", { class: "gx-more" }, btn)
  let menu = null
  const close = (refocus = false) => {
    if (!menu) return
    menu.remove(); menu = null
    btn.setAttribute("aria-expanded", "false")
    document.removeEventListener("pointerdown", onOutside, true)
    document.removeEventListener("keydown", onKey, true)
    if (refocus) btn.focus()
  }
  const onOutside = (e) => { if (!wrap.contains(e.target)) close() }
  const onKey = (e) => {
    if (e.key === "Escape") { e.stopPropagation(); close(true); return }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return
    e.preventDefault()
    const items = [...menu.querySelectorAll(".menu__item")]
    const at = items.indexOf(document.activeElement)
    items[(at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus()
  }
  btn.addEventListener("click", () => {
    if (menu) return close(true)
    menu = h("div", { class: "menu gx-menu", role: "menu" }, build(() => close()))
    wrap.appendChild(menu)
    btn.setAttribute("aria-expanded", "true")
    document.addEventListener("pointerdown", onOutside, true)
    document.addEventListener("keydown", onKey, true)
    menu.querySelector(".menu__item")?.focus()
  })
  cleanups.push(() => close())
  return wrap
}

export async function googleView(app, query = {}) {
  const status = await api.googleStatus()
  const root = h("div", { class: "gx" })
  const ctx = {
    app, root, status, days: 28, props: null, propsError: null, propsReady: Promise.resolve(), reconnect: null, markReconnect: null, loadProps: null, openSettings: null, setDays: null,
    ui: { strategy: "mobile", searchMetric: "clicks", gaMetric: "users", tab: "search", tables: {} },
    state: { search: blank(), sitemaps: blank(), analytics: blank(), "speed:mobile": blank(), "speed:desktop": blank() },
    pending: 0, cleanups: [], left: false,
  }

  const flash = query.error ? { kind: "err", text: RETURN_MSG[query.error] ?? RETURN_MSG.google }
    : query.partial ? { kind: "warn", text: "اتربط الحساب، بس صلاحية ناقصة (Search Console أو Analytics). اربط تاني وفعّل كل الخانات في شاشة جوجل." }
      : null
  if (query.connected) toast("اتربط حساب جوجل.")
  if (query.connected || query.error || query.partial) app.replace("#/google")
  const flashNode = flash ? h("div", { class: `notice notice--${flash.kind === "err" ? "err" : "warn"}`, role: "alert", text: flash.text }) : null

  const startConnect = async () => {
    try { const { url } = await api.googleConnect(); location.assign(url) } catch (e) { toast(e.message, "err") }
  }
  ctx.reconnect = startConnect

  if (!status.configured) {
    mount(root, pageHead("جوجل"), flashNode, setupBody(status))
    return root
  }
  if (!status.connected || status.needsReconnect) {
    mount(root, pageHead("جوجل"), flashNode, connectBody(ctx))
    return root
  }
  ctx.markReconnect = () => { ctx.status = { ...ctx.status, needsReconnect: true }; mount(root, pageHead("جوجل"), connectBody(ctx)) }
  app.onLeave = () => { ctx.left = true; for (const fn of ctx.cleanups.splice(0)) { try { fn() } catch { /* already gone */ } } }

  const sel = () => ctx.status.selection ?? {}
  const siteName = (site) => (site.startsWith("sc-domain:") ? site.slice(10) : site)

  /* ── hosts for the parts of the page ── */
  const noteEl = h("span", { class: "gx-refresh__note tiny muted", "aria-live": "off" })
  // the label is its own span so a phone can keep just the icon (one compact row) without losing the accessible name
  const refreshBtn = h("button", { class: "btn btn--glass gx-refresh__btn", type: "button", title: "تحديث البيانات من جوجل", "aria-label": "تحديث البيانات", onclick: () => refreshAll() }, icon("refresh"), h("span", { class: "gx-refresh__txt", text: "تحديث" }))
  const rangePills = statusPills([{ value: 7, label: "7 أيام" }, { value: 28, label: "28 يوم" }, { value: 90, label: "90 يوم" }], {
    value: ctx.days, label: "مدى التقارير", onChange: (v) => ctx.setDays(v),
  })
  // the pills call this on a click; an empty report calls it for «جرّب 90 يوم», so the pills have to follow
  ctx.setDays = (v) => { ctx.days = v; rangePills.set(v); fetchKey("search"); fetchKey("analytics") }
  const more = popMenu("المزيد", "more", (close) => {
    const link = (ico, text, href) => h("a", { class: "menu__item", role: "menuitem", href, target: "_blank", rel: "noopener noreferrer", onclick: () => close() }, icon(ico), text)
    const gscHref = sel().gscSite ? `https://search.google.com/search-console?resource_id=${encodeURIComponent(sel().gscSite)}` : "https://search.google.com/search-console"
    const gaHref = sel().gaProperty ? `https://analytics.google.com/analytics/web/#/p${idNum(sel().gaProperty)}/reports/intelligenthome` : "https://analytics.google.com/"
    return [
      h("button", { class: "menu__item", type: "button", role: "menuitem", onclick: () => { close(); ctx.openSettings() } }, icon("sliders"), "الحساب والمواقع…"),
      link("search", "فتح Search Console", gscHref),
      link("chart", "فتح Analytics", gaHref),
      h("div", { class: "menu__sep", role: "separator" }),
      h("button", { class: "menu__item menu__item--danger", type: "button", role: "menuitem", onclick: async () => {
        close()
        if (!(await confirmDialog("فصل حساب جوجل؟ هيتحذف الربط من الموقع وبنلغي الإذن عند جوجل. تقدر تربط تاني في أي وقت.", { confirmLabel: "فصل الحساب", danger: true }))) return
        try { await api.googleDisconnect(); toast("اتفصل حساب جوجل."); app.refresh() } catch (e) { toast(e.message, "err") }
      } }, icon("out"), "فصل الحساب"),
    ]
  }, ctx.cleanups)
  const sentinel = h("div", { class: "gx-sentinel", "aria-hidden": "true" })
  const bar = h("div", { class: "gx-bar" },
    h("h1", { text: "جوجل" }),
    h("div", { class: "gx-bar__tools" }, rangePills.el, h("div", { class: "gx-refresh" }, refreshBtn, noteEl), more))
  const ctxLine = h("div", { class: "gx-ctx" })
  const alertsHost = h("div", { class: "gx-alerts", role: "region", "aria-label": "تنبيهات", "aria-live": "polite" })
  const overviewBody = h("div", { class: "gx-body" })
  const overview = tile("gx-overview", "بحث جوجل",
    head("بحث جوجل", { extra: chip("Search Console", "outline"), side: [h("span", { class: "gx-overview__link" })] }), overviewBody)
  const panel = h("div", { class: "gx-panel", role: "tabpanel", tabindex: "-1" })
  const tabs = statusPills(TABS, { value: ctx.ui.tab, label: "أقسام التقرير", onChange: (v) => goTab(v) })
  const main = tile("gx-main", "التقارير", h("div", { class: "gx-tabbar" }, tabs.el), panel)

  /* ── painting: every painter reads ctx.state and replaces its own host ── */
  const paintContext = () => {
    const who = ctx.status.account?.email || "حساب جوجل"
    const site = sel().gscSite
    const prop = ctx.props?.properties?.find((p) => p.id === sel().gaProperty)
    const propLabel = sel().gaProperty ? (prop?.name ?? ltr(idNum(sel().gaProperty))) : null
    ctxLine.replaceChildren(
      h("span", { class: "gx-ctx__who" }, avatar(who, { size: "sm", soft: true }), h("span", { class: "gx-ctx__mail ltr", text: who })),
      h("span", { class: "gx-ctx__item" }, icon("search"), h("span", { class: "muted", text: "Search Console" }),
        site ? h("b", { class: "ltr", text: siteName(site) }) : chip("لسه ما اتحددش", "warn")),
      h("span", { class: "gx-ctx__item" }, icon("chart"), h("span", { class: "muted", text: "Analytics" }),
        sel().gaProperty ? h("b", { text: propLabel }) : chip("مش مربوط", "outline")),
      h("button", { class: "btn btn--glass btn--sm gx-ctx__edit", type: "button", onclick: () => ctx.openSettings() }, icon("sliders"), "تغيير"))
    const link = overview.querySelector(".gx-overview__link")
    link?.replaceChildren(h("a", { class: "link-quiet", href: site ? `https://search.google.com/search-console?resource_id=${encodeURIComponent(site)}` : "https://search.google.com/search-console", target: "_blank", rel: "noopener noreferrer" }, "فتح في Search Console"))
  }

  const paintNote = () => {
    const stamps = ["search", "analytics"].map((k) => ctx.state[k].data?.fetchedAt).filter(Boolean).map((t) => new Date(t).getTime()).filter(Number.isFinite)
    const oldest = stamps.length ? Math.min(...stamps) : null
    noteEl.textContent = oldest ? `آخر تحديث ${fmtRel(new Date(oldest).toISOString())}` : ""
    refreshBtn.disabled = ctx.pending > 0
    refreshBtn.classList.toggle("is-busy", ctx.pending > 0)
  }

  const goTo = (go) => { if (go.settings) ctx.openSettings(go.settings); else if (go.tab) goTab(go.tab, { scroll: true }) }
  const paintAlerts = () => {
    const { list, checking } = computeAlerts(ctx)
    const nodes = list.map((a) => h("button", { class: `gx-alert gx-alert--${a.tone}`, type: "button", onclick: () => goTo(a.go) },
      icon(a.ico), h("span", { class: "gx-alert__t", text: a.text }),
      a.go ? h("span", { class: "gx-alert__go" }, a.go.label ?? "التفاصيل", icon("chev")) : null))
    if (checking) nodes.push(h("span", { class: "gx-alert gx-alert--busy" }, h("span", { class: "gx-spin", "aria-hidden": "true" }), "بنفحص الـSitemaps وسرعة الموبايل…"))
    else if (!list.length) nodes.push(h("span", { class: "gx-alert gx-alert--ok" }, icon("check"), "مفيش تنبيهات — كل حاجة سليمة"))
    alertsHost.replaceChildren(...nodes)
    const tech = list.filter((a) => a.go?.tab === "technical").length
    const em = tabs.el.querySelector('[data-value="technical"] em')
    if (em) { em.hidden = tech === 0; em.classList.toggle("is-warn", tech > 0) }
    tabs.setCounts({ technical: tech })
  }

  const paintOverview = () => {
    const st = ctx.state.search
    let body
    if (!sel().gscSite) body = pickSiteNode(ctx)
    else if (st.s === "err") body = errorPanel(st.err, { retry: () => fetchKey("search"), reconnect: ctx.reconnect })
    else if (!st.data) body = skeleton(4)
    else body = withStale(renderOverview(st.data, ctx), st.data)
    overviewBody.replaceChildren(body)
  }

  const needSearch = (st, render) => {
    if (!sel().gscSite) return pickSiteNode(ctx)
    if (st.s === "err") return h("div", { class: "gx-sec" }, errorPanel(st.err, { retry: () => fetchKey("search"), reconnect: ctx.reconnect }))
    if (!st.data) return skeleton(3)
    return render(st.data)
  }

  const speedBlock = () => {
    const key = `speed:${ctx.ui.strategy}`
    const st = ctx.state[key]
    const pills = statusPills([{ value: "mobile", label: "موبايل" }, { value: "desktop", label: "كمبيوتر" }], {
      value: ctx.ui.strategy, label: "نوع الجهاز", onChange: (v) => { ctx.ui.strategy = v; if (ctx.state[`speed:${v}`].s === "idle") fetchKey(`speed:${v}`); paintTab() },
    })
    const again = h("button", { class: "btn btn--glass btn--sm", type: "button", disabled: st.s === "loading", onclick: () => fetchKey(key, { force: true }) }, icon("refresh"), "تحليل جديد")
    let body
    if (st.s === "loading" || st.s === "idle") body = busy("بنحلل سرعة الصفحة عند جوجل… ممكن ياخد لحد دقيقة.")
    else if (st.s === "err") body = errorPanel(st.err, { retry: () => fetchKey(key, { force: true }), reconnect: ctx.reconnect })
    else body = withStale(renderSpeed(st.data), st.data)
    return block("سرعة الموقع (PageSpeed Insights)", body, h("div", { class: "row row--wrap gx-speed__tools" }, pills.el, again))
  }

  const panelFor = (tab) => {
    const st = ctx.state
    if (tab === "search") return needSearch(st.search, (r) => searchPanel(r, ctx.ui))
    if (tab === "audience") return needSearch(st.search, (r) => audiencePanel(r, ctx.ui))
    if (tab === "traffic") {
      if (!sel().gaProperty) return connectAnalyticsNode(ctx)
      const a = st.analytics
      if (a.s === "err") return h("div", { class: "gx-sec" }, errorPanel(a.err, { retry: () => fetchKey("analytics"), reconnect: ctx.reconnect }))
      return a.data ? withStale(renderAnalytics(a.data, ctx), a.data) : skeleton(4)
    }
    return h("div", { class: "gx-sec gx-tech" }, sel().gscSite ? sitemapBlock(st.sitemaps, sel().gscSite) : null, speedBlock())
  }
  const paintTab = () => {
    panel.setAttribute("aria-label", TABS.find((t) => t.value === ctx.ui.tab)?.label ?? "")
    panel.replaceChildren(panelFor(ctx.ui.tab))
  }
  function goTab(tab, { scroll = false } = {}) {
    ctx.ui.tab = tab
    tabs.set(tab)
    paintTab()
    if (scroll) main.scrollIntoView?.({ behavior: "smooth", block: "start" })
  }

  const repaint = (key) => {
    if (ctx.left) return
    if (key === "search") paintOverview()
    if (TAB_KEYS[ctx.ui.tab].includes(key)) paintTab()
    paintAlerts()
    paintNote()
  }

  /* ── loading ── */
  const LOADERS = {
    search: (force) => api.googleReport("search", { days: ctx.days, refresh: force }),
    sitemaps: (force) => api.googleReport("sitemaps", { refresh: force }),
    analytics: (force) => api.googleReport("analytics", { days: ctx.days, refresh: force }),
    "speed:mobile": (force) => api.googleReport("speed", { strategy: "mobile", refresh: force }),
    "speed:desktop": (force) => api.googleReport("speed", { strategy: "desktop", refresh: force }),
  }
  const needs = { search: "gscSite", sitemaps: "gscSite", analytics: "gaProperty" }
  /**
   * Loads one report. `keep` leaves the old numbers on screen while a refresh runs (they are swapped when it finishes);
   * without it the report is cleared first (new range, new site). A newer call for the same report wins.
   */
  function fetchKey(key, { force = false, keep = false } = {}) {
    const slot = ctx.state[key]
    const mine = ++slot.token
    if (needs[key] && !sel()[needs[key]]) { slot.s = "idle"; slot.data = null; slot.err = null; repaint(key); return Promise.resolve() }
    const quick = !key.startsWith("speed:")
    if (quick) ctx.pending++
    const hadData = keep && Boolean(slot.data)
    if (!hadData) slot.data = null
    slot.s = "loading"; slot.err = null
    if (hadData) paintNote(); else repaint(key)
    return LOADERS[key](force).then(
      (data) => { if (mine === slot.token) { slot.data = data; slot.s = "ok" } },
      (e) => {
        if (mine !== slot.token) return
        if (hadData) { slot.s = "ok"; toast(e.message, "err") } // a failed refresh keeps the numbers that were already on screen
        else { slot.s = "err"; slot.err = e; slot.data = null }
      },
    ).finally(() => {
      if (quick) ctx.pending--
      if (mine === slot.token || !quick) repaint(key); else paintNote()
    })
  }
  const reloadSite = () => { fetchKey("search"); fetchKey("sitemaps") }
  const refreshAll = () => {
    fetchKey("search", { force: true, keep: true })
    fetchKey("sitemaps", { force: true, keep: true })
    fetchKey("analytics", { force: true, keep: true })
    ctx.loadProps(true) // PageSpeed is never part of a refresh: it is slow and rate-limited, so it has its own «تحليل جديد» button
  }

  ctx.loadProps = (force = false) => (ctx.propsReady = (async () => {
    try { ctx.props = await api.googleProperties(force); ctx.propsError = null } catch (e) {
      ctx.props = null; ctx.propsError = e
      if (e.code === "google_reconnect") ctx.markReconnect?.()
    }
    if (ctx.left) return
    paintContext(); paintAlerts()
    if (!sel().gscSite) paintOverview()
    if (ctx.ui.tab === "traffic" || !sel().gscSite) paintTab()
  })())

  ctx.openSettings = (focus = null) => openSettings(ctx, focus, {
    onSave: (which) => {
      paintContext()
      if (which === "search") reloadSite(); else fetchKey("analytics")
      paintAlerts(); paintOverview()
    },
  })

  /* ── start ── */
  mount(root, flashNode, sentinel, bar, ctxLine, alertsHost, overview, main)
  paintContext(); paintAlerts(); paintOverview(); paintTab(); paintNote()
  ctx.loadProps()
  fetchKey("search"); fetchKey("sitemaps"); fetchKey("analytics")
  fetchKey("speed:mobile") // last: it is the slow one, and its result only feeds the alert strip and the technical tab

  // the toolbar gets a hairline and a shadow once the page has scrolled under it; «آخر تحديث» ticks on
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(([entry]) => bar.classList.toggle("is-stuck", !entry.isIntersecting))
    io.observe(sentinel)
    ctx.cleanups.push(() => io.disconnect())
  }
  const timer = setInterval(() => { if (root.isConnected) paintNote() }, 30_000)
  ctx.cleanups.push(() => clearInterval(timer))
  return root
}

/* ───────────── dashboard tile ───────────── */

const tileCache = { at: 0, search: null, analytics: null }
const TILE_TTL = 5 * 60_000

function miniCell({ label, value, change, values, href }) {
  return h("a", { class: "gx-mini__cell", href: href ?? "#/google" },
    h("span", { class: "upcase", text: label }),
    h("div", { class: "between" }, h("b", { class: "gx-mini__v num", text: value }), change),
    values?.length ? sparkline(values, { height: 38, label }) : null)
}

/** Dashboard tile: a connect prompt until Google is linked, then four numbers with trend lines. g = dashboard.google flags. */
export function googleTile(app, g) {
  if (!g?.visible) return null
  const expand = h("a", { class: "tile__expand", href: "#/google", "aria-label": "فتح صفحة جوجل", title: "فتح صفحة جوجل" }, icon("expand", "i-flip"))
  if (!g.configured || !g.connected || g.needsReconnect) {
    const [title, text, label] = !g.configured
      ? ["شوف زيارات الموقع وظهوره في جوجل هنا", "اربط Search Console وAnalytics وPageSpeed بحسابك — إعداد مرة واحدة ~10 دقايق، والربط للقراءة فقط.", "ابدأ الإعداد"]
      : g.needsReconnect
        ? ["ربط جوجل محتاج يتجدّد", "الإذن انتهى أو اتسحب. اربط الحساب تاني وبياناتك ترجع زي ما هي.", "إعادة الربط"]
        : ["شوف زيارات الموقع وظهوره في جوجل هنا", "حساب جوجل جاهز للربط. دوسة واحدة وتظهر الأرقام هنا.", "اربط حساب جوجل"]
    return tile("w12 gx-cta", "جوجل", expand,
      h("div", { class: "gx-cta__row" },
        h("span", { class: "gx-cta__i" }, icon("chart")),
        h("div", { class: "stack gx-cta__t" }, h("b", { text: title }), h("span", { class: "tiny muted", text })),
        h("a", { class: "btn btn--primary btn--sm", href: "#/google" }, icon("link"), label)))
  }

  const grid = h("div", { class: "gx-mini__grid" }, skeleton(2))
  const el = tile("w12 gx-mini", "جوجل", expand, head("جوجل — آخر 28 يوم", { extra: chip("قراءة فقط", "outline"), side: [h("a", { class: "link-quiet", href: "#/google" }, "التفاصيل")] }), grid)
  const metric = (list, key) => list.find((x) => x.key === key)

  const paint = (search, analytics) => {
    const cells = []
    if (search) {
      const t = search.totals, p = search.prev
      const none = searchEmpty(search) // nothing yet: say so, the way Analytics does below, instead of two zeros and a flat line
      cells.push(miniCell({ label: "نقرات من بحث جوجل", value: none ? "—" : fmtNum(t.clicks), change: none ? chip("لسه بدون بيانات", "outline") : metricChange(metric(SEARCH_METRICS, "clicks"), t, p).node, values: none ? [] : search.daily.map((d) => d.clicks) }))
      cells.push(miniCell({ label: "مرات الظهور في البحث", value: none ? "—" : fmtNum(t.impressions), change: none ? h("span") : metricChange(metric(SEARCH_METRICS, "impressions"), t, p).node, values: none ? [] : search.daily.map((d) => d.impressions) }))
    }
    if (analytics) {
      const t = analytics.totals, p = analytics.prev
      const empty = !t.users && !t.sessions
      cells.push(miniCell({ label: "زوّار الموقع", value: empty ? "—" : fmtNum(t.users), change: empty ? chip("لسه بدون بيانات", "outline") : metricChange(metric(GA_METRICS, "users"), t, p).node, values: empty ? [] : analytics.daily.map((d) => d.users) }))
      cells.push(miniCell({ label: "الجلسات", value: empty ? "—" : fmtNum(t.sessions), change: empty ? h("span") : metricChange(metric(GA_METRICS, "sessions"), t, p).node, values: empty ? [] : analytics.daily.map((d) => d.sessions) }))
    }
    if (!cells.length) {
      grid.replaceChildren(h("p", { class: "tiny muted tile__note", text: "تعذّر تحميل بيانات جوجل دلوقتي. افتح صفحة جوجل لمعرفة السبب." }))
      return
    }
    // only one of the two is chosen: say what is missing under the numbers that are there, instead of leaving empty slots
    if (search && !g.ga) cells.push(h("p", { class: "tiny muted tile__note" }, "Analytics مش مربوط — ", h("a", { class: "link-accent", href: "#/google", text: "اربط property" }), " عشان تشوف الزيارات هنا."))
    if (analytics && !g.gsc) cells.push(h("p", { class: "tiny muted tile__note" }, "موقع Search Console لسه ما اتحددش — ", h("a", { class: "link-accent", href: "#/google", text: "اختار موقعك" }), " عشان تشوف بيانات البحث هنا."))
    grid.replaceChildren(...cells)
  }

  const fresh = Date.now() - tileCache.at < TILE_TTL
  if (fresh && (tileCache.search || tileCache.analytics)) paint(tileCache.search, tileCache.analytics)
  else {
    grid.replaceChildren(skeleton(2))
    Promise.all([
      g.gsc ? api.googleReport("search", { days: 28 }).catch(() => null) : null,
      g.ga ? api.googleReport("analytics", { days: 28 }).catch(() => null) : null,
    ]).then(([search, analytics]) => {
      tileCache.at = Date.now(); tileCache.search = search; tileCache.analytics = analytics
      if (!g.gsc && !g.ga) grid.replaceChildren(h("p", { class: "tiny muted tile__note" }, "اختار موقع Search Console وAnalytics property من ", h("a", { class: "link-accent", href: "#/google", text: "صفحة جوجل" }), "."))
      else paint(search, analytics)
    })
  }
  return el
}
