// Tiny DOM helpers. Everything is built with createElement/textContent — never innerHTML with data —
// so a malicious title or message can't inject markup into the admin.

const SVG_NS = "http://www.w3.org/2000/svg"

/** svg("path", { d: "…" }, ...children) — same idea as h(), in the SVG namespace. */
export function svg(tag, attrs, ...children) {
  const el = document.createElementNS(SVG_NS, tag)
  for (const [key, value] of Object.entries(attrs ?? {})) {
    if (value === undefined || value === null || value === false) continue
    if (key === "text") el.textContent = value
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value)
    else el.setAttribute(key, String(value))
  }
  append(el, children)
  return el
}

/* ───────────── icons (24×24, 1.7 stroke, drawn from shape lists) ───────────── */

const P = (d) => ["path", { d }]
const C = (cx, cy, r) => ["circle", { cx, cy, r }]
const R = (x, y, width, height, rx) => ["rect", { x, y, width, height, rx }]

const ICONS = {
  grid: [R(3, 3, 7, 7, 2), R(14, 3, 7, 7, 2), R(3, 14, 7, 7, 2), R(14, 14, 7, 7, 2)],
  gauge: [P("M4 15a8 8 0 1 1 16 0"), P("m12 15 4-5"), C(12, 15, 1.2)],
  box: [P("m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3Z"), P("m4 7.5 8 4.5 8-4.5M12 12v9")],
  tag: [P("M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0l-7.2-7.2A2 2 0 0 1 2.8 12V5a2 2 0 0 1 2-2h7a2 2 0 0 1 1.4.6l7.4 7.4a2 2 0 0 1 0 2.4Z"), C(7.5, 7.5, 1.2)],
  cart: [P("M3 4h2l2.4 10.3a2 2 0 0 0 2 1.7h7.9a2 2 0 0 0 2-1.6L21 8H6"), C(9.5, 20, 1.4), C(18, 20, 1.4)],
  star: [P("m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.6l6.2-.9Z")],
  shield: [P("M12 3 5 6v6c0 4.4 3 7.7 7 9 4-1.3 7-4.6 7-9V6l-7-3Z"), P("m9 12 2 2 4-4")],
  sliders: [P("M4 6h10M18 6h2M4 12h4M12 12h8M4 18h8M16 18h4"), C(16, 6, 2), C(10, 12, 2), C(14, 18, 2)],
  file: [P("M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Z"), P("M14 3v5h5M9 13h6M9 17h4")],
  pen: [P("M4 20h4L18.5 9.5a2.1 2.1 0 0 0-3-3L5 17v3Z"), P("m14.5 6.5 3 3")],
  image: [R(3, 4, 18, 16, 3), C(8.5, 9.5, 1.5), P("m4 17 4.5-4.5a2 2 0 0 1 2.8 0L20 20")],
  briefcase: [R(3, 7, 18, 13, 3), P("M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 12h18")],
  list: [P("M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01")],
  house: [P("m4 10 8-7 8 7v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-9Z"), P("M9 21v-7h6v7")],
  paint: [P("M12 3a9 9 0 1 0 0 18c1.7 0 2.5-1.2 2-2.5-.6-1.5.4-3 2-3H18a3 3 0 0 0 3-3c0-5-4-9.5-9-9.5Z"), C(7.5, 11, 1.2), C(10, 7.5, 1.2), C(15, 7.5, 1.2)],
  inbox: [P("M4 13h4l1.5 2.5h5L16 13h4"), P("M5.5 5h13l2.5 8v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4l2.5-8Z")],
  mail: [R(3, 5, 18, 14, 3), P("m4 7 8 6 8-6")],
  heart: [P("M12 20s-7-4.4-7-9.4A4 4 0 0 1 12 8a4 4 0 0 1 7 2.6c0 5-7 9.4-7 9.4Z")],
  trash: [P("M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M10 11v6M14 11v6")],
  settings: [C(12, 12, 3), P("M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.4-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 4a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.4l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 11a2 2 0 1 1 0 4Z")],
  users: [C(9, 8, 3.5), P("M2.5 20a6.5 6.5 0 0 1 13 0M16 5.2a3.5 3.5 0 0 1 0 6.6M18 20a6 6 0 0 0-1.6-4")],
  user: [C(12, 8, 3.5), P("M5 20a7 7 0 0 1 14 0")],
  store: [P("M4 9.5 5.6 4h12.8L20 9.5"), P("M4 9.5a2.6 2.6 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.6 2.6 0 0 0 5.3 0"), P("M5.5 12.5V20h13v-7.5M10 20v-4.5h4V20")],
  search: [C(11, 11, 7), P("m20 20-3.5-3.5")],
  bell: [P("M18 9a6 6 0 1 0-12 0c0 5-2 6-2 6h16s-2-1-2-6"), P("M10.3 20a2 2 0 0 0 3.4 0")],
  moon: [P("M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z")],
  sun: [C(12, 12, 4), P("M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4")],
  menu: [P("M4 7h16M4 12h16M4 17h11")],
  x: [P("M6 6l12 12M18 6 6 18")],
  plus: [P("M12 5v14M5 12h14")],
  download: [P("M12 4v10M8 11l4 4 4-4M5 19h14")],
  upload: [P("M12 16V6M8 9l4-4 4 4M5 19h14")],
  filter: [P("M4 5h16l-6.5 7.5V20l-3-2v-5.5L4 5Z")],
  external: [P("M14 4h6v6M20 4l-8 8"), P("M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4")],
  expand: [P("M9 4H4v5M15 20h5v-5M4 4l6 6M20 20l-6-6")],
  check: [P("m5 12.5 4.5 4.5L19 7")],
  chev: [P("m14 6-6 6 6 6")],
  up: [P("m6 15 6-6 6 6")],
  down: [P("m6 9 6 6 6-6")],
  phone: [P("M6.5 3.5h2l1.5 4-2 1.5a11 11 0 0 0 5 5l1.5-2 4 1.5v2a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2Z")],
  chat: [P("M20.5 12a8.5 8.5 0 0 1-12.3 7.6L3.5 21l1.4-4.7A8.5 8.5 0 1 1 20.5 12Z"), P("M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01")],
  out: [P("M15 8V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h7a2 2 0 0 0 2-2v-3"), P("M20 12H9M17 9l3 3-3 3")],
  panel: [R(3, 4, 18, 16, 3), P("M9 4v16")],
  sparkle: [P("M12 3.5 13.8 9l5.5 1.8-5.5 1.8L12 18l-1.8-5.4L4.7 10.8 10.2 9 12 3.5Z"), P("M18 16.5l.8 2.5 2.5.8-2.5.8L18 23l-.8-2.4-2.5-.8 2.5-.8L18 16.5Z")],
  truck: [P("M3 6h10v9H3zM13 9h4l3 3v3h-7"), C(7, 18, 1.6), C(17, 18, 1.6)],
  wallet: [P("M4 7a2 2 0 0 1 2-2h11v3"), R(4, 7, 16, 12, 3), P("M15.5 13h.01")],
  arrowUp: [P("M7 17 17 7M9 7h8v8")],
  refresh: [P("M20 11a8 8 0 1 0-2 6.3"), P("M20 5v6h-6")],
  more: [C(6, 12, 1.2), C(12, 12, 1.2), C(18, 12, 1.2)],
  eye: [P("M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"), C(12, 12, 3)],
  clock: [C(12, 12, 9), P("M12 7v5l3 2")],
  alert: [P("M12 3 2.5 20h19L12 3Z"), P("M12 10v4M12 17.5h.01")],
  copy: [R(8, 8, 12, 12, 3), P("M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2")],
  logo: [P("M6 19V5l12 14V5")],
  chart: [P("M4 4v15a1 1 0 0 0 1 1h15"), P("m8 14 3.5-4 3 2.5L20 7")],
  bolt: [P("M13 3 5 13.5h6L10 21l8-10.5h-6L13 3Z")],
  globe: [C(12, 12, 9), P("M3 12h18"), P("M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3Z")],
  link: [P("M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"), P("M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1")],
  pin: [P("M12 21s7-6.1 7-11a7 7 0 1 0-14 0c0 4.9 7 11 7 11Z"), C(12, 10, 2.6)],
  idcard: [R(3, 5, 18, 14, 3), C(9, 11, 2), P("M6 16.5a3.2 3.2 0 0 1 6 0M14.5 10H18M14.5 13.5H17")],
}
// names used by the schema (server/php/admin/schema/collections.php) that map onto the set above
const ALIASES = { package: "box", tags: "tag", logout: "out" }

export function icon(name, className = "") {
  const shapes = ICONS[ALIASES[name] ?? name] ?? ICONS.file
  const el = svg("svg", { viewBox: "0 0 24 24", class: className ? `ic ${className}` : "ic", "aria-hidden": "true", focusable: "false" })
  for (const [tag, attrs] of shapes) el.appendChild(svg(tag, attrs))
  return el
}

/* ───────────── elements ───────────── */

/**
 * h("div", { class: "x", onclick: fn, "data-a": 1 }, child, [children], "text")
 * Props: class, text, on* handlers, boolean attrs, everything else → setAttribute.
 */
export function h(tag, props, ...children) {
  const el = document.createElement(tag)
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue
    if (key === "class") el.className = value
    else if (key === "text") el.textContent = value
    else if (key.startsWith("on") && typeof value === "function") el.addEventListener(key.slice(2).toLowerCase(), value)
    else if (value === true) el.setAttribute(key, "")
    else el.setAttribute(key, String(value))
  }
  append(el, children)
  return el
}

function append(el, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue
    if (Array.isArray(child)) append(el, child)
    else if (child instanceof Node) el.appendChild(child)
    else el.appendChild(document.createTextNode(String(child)))
  }
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild)
  return el
}

export function mount(el, ...children) {
  clear(el)
  append(el, children)
}

/** Sets CSS custom properties through the CSSOM (works under any style-src policy). */
export function vars(el, map) {
  for (const [k, v] of Object.entries(map)) el.style.setProperty(k, String(v))
  return el
}

/* ───────────── feedback ───────────── */

let toastHost
export function toast(message, kind = "ok") {
  if (!toastHost) {
    toastHost = h("div", { class: "toasts", role: "status", "aria-live": "polite" })
    document.body.appendChild(toastHost)
  }
  const el = h("div", { class: `toast toast--${kind}` }, message)
  toastHost.appendChild(el)
  setTimeout(() => el.remove(), kind === "err" ? 7000 : 3500)
}

/** Generic modal. Returns { close, body, foot }. Esc and backdrop click close it. */
export function modal({ title, small = false, onClose } = {}) {
  const previouslyFocused = document.activeElement
  const body = h("div", { class: "modal__body" })
  const foot = h("div", { class: "modal__foot" })
  const closeBtn = h("button", { class: "icon-btn icon-btn--sm", type: "button", "aria-label": "إغلاق" }, icon("x"))
  const box = h("div", { class: `modal${small ? " modal--sm" : ""}`, role: "dialog", "aria-modal": "true", "aria-label": title ?? "" },
    h("div", { class: "modal__head" }, h("span", { text: title ?? "" }), closeBtn), body, foot)
  const back = h("div", { class: "modal-back" }, box)
  const close = () => {
    document.removeEventListener("keydown", onKey, true)
    back.remove()
    if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus()
    onClose?.()
  }
  const onKey = (event) => {
    if (event.key === "Escape") {
      event.stopPropagation()
      close()
    } else if (event.key === "Tab") {
      const focusable = [...box.querySelectorAll("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])")].filter((n) => !n.disabled && n.offsetParent !== null)
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
  }
  closeBtn.addEventListener("click", close)
  back.addEventListener("mousedown", (event) => { if (event.target === back) close() })
  document.addEventListener("keydown", onKey, true)
  document.body.appendChild(back)
  queueMicrotask(() => (box.querySelector("input, select, textarea, button.btn--primary") ?? closeBtn).focus())
  return { close, body, foot, box }
}

/** Promise-based confirm dialog (replaces window.confirm, which is blocked in some embeds). */
export function confirmDialog(message, { confirmLabel = "تأكيد", danger = false } = {}) {
  return new Promise((resolve) => {
    let settled = false
    const done = (value) => { if (!settled) { settled = true; resolve(value) } }
    const m = modal({ title: "تأكيد", small: true, onClose: () => done(false) })
    m.body.appendChild(h("p", { text: message }))
    m.foot.append(
      h("button", { class: `btn ${danger ? "btn--danger" : "btn--primary"}`, type: "button", onclick: () => { done(true); m.close() } }, confirmLabel),
      h("button", { class: "btn", type: "button", onclick: () => m.close() }, "إلغاء")
    )
  })
}

/* ───────────── formatting: Western digits everywhere, Cairo time ───────────── */

const TZ = "Africa/Cairo"
const dateTime = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: TZ, year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
const dateOnly = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: TZ, year: "numeric", month: "long", day: "numeric" })
const dayMonth = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "UTC", day: "numeric", month: "short" })
const weekday = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: "UTC", weekday: "short" })
const weekdayLong = new Intl.DateTimeFormat("ar-EG-u-nu-latn", { timeZone: TZ, weekday: "long", year: "numeric", month: "long", day: "numeric" })
const nf = new Intl.NumberFormat("en-US")
const nf2 = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })

const toDate = (v) => {
  const d = v instanceof Date ? v : new Date(v)
  return Number.isNaN(d.getTime()) ? null : d
}

export const fmtDate = (iso) => {
  if (!iso) return "—"
  const d = toDate(iso)
  return d ? dateTime.format(d) : String(iso)
}
export const fmtDay = (iso) => {
  if (!iso) return "—"
  const d = toDate(iso)
  return d ? dateOnly.format(d) : String(iso)
}
export const fmtLongDay = (d = new Date()) => weekdayLong.format(d)
/** "2026-10-31" (a date, no time) → «31 أكتوبر» / «الجمعة» */
export const fmtDayMonth = (ymd) => dayMonth.format(new Date(`${ymd}T00:00:00Z`))
export const fmtWeekday = (ymd) => weekday.format(new Date(`${ymd}T00:00:00Z`))
/** Keeps «+12%», «−3» or «#4» in left-to-right order inside an Arabic sentence (bidi isolate). */
export const ltr = (text) => `\u2066${text}\u2069`
export const fmtNum = (n) => (n === null || n === undefined || n === "" ? "—" : nf.format(Number(n)))
/** Symbol shown next to amounts; «إعدادات الاستوديو» picks it (display only, nothing is converted). */
export let CURRENCY = "$"
export const setCurrency = (code) => { CURRENCY = { usd: "$", sar: "ر.س", egp: "ج.م" }[code] ?? "$" }
export const fmtMoney = (n) => (n === null || n === undefined || n === "" ? "—" : `${nf2.format(Number(n))} ${CURRENCY}`)
/** Compact amounts for tight spaces: 12,400 → «12.4K» */
export const fmtCompact = (n) => {
  const v = Number(n)
  if (!Number.isFinite(v)) return "—"
  if (Math.abs(v) >= 1e6) return `${nf2.format(Math.round(v / 1e5) / 10)}M`
  if (Math.abs(v) >= 1e4) return `${nf2.format(Math.round(v / 100) / 10)}K`
  return nf.format(Math.round(v))
}
export const fmtBytes = (n) => {
  if (!n) return "—"
  return n < 1024 * 1024 ? `${nf.format(Math.max(1, Math.round(n / 1024)))} ك.ب` : `${(n / 1048576).toFixed(1)} م.ب`
}

/** «منذ 5 دقائق» / «امبارح» — coarse on purpose, the exact time is one hover away. */
export function fmtRel(iso, now = Date.now()) {
  const d = toDate(iso)
  if (!d) return "—"
  const s = Math.max(0, Math.round((now - d.getTime()) / 1000))
  if (s < 60) return "دلوقتي"
  const m = Math.round(s / 60)
  if (m < 60) return m === 1 ? "من دقيقة" : m === 2 ? "من دقيقتين" : `من ${nf.format(m)} ${m <= 10 ? "دقائق" : "دقيقة"}`
  const hr = Math.round(m / 60)
  if (hr < 24) return hr === 1 ? "من ساعة" : hr === 2 ? "من ساعتين" : `من ${nf.format(hr)} ${hr <= 10 ? "ساعات" : "ساعة"}`
  const dd = Math.round(hr / 24)
  if (dd === 1) return "امبارح"
  if (dd < 30) return dd === 2 ? "من يومين" : `من ${nf.format(dd)} ${dd <= 10 ? "أيام" : "يوم"}`
  return dateOnly.format(d)
}

/** Two-letter avatar text from a name: «محمد علي» → «مع», «Sara Mahmoud» → «SM». */
export function initials(name) {
  const words = String(name ?? "").trim().split(/\s+/).filter(Boolean)
  if (!words.length) return "؟"
  const take = (w) => Array.from(w)[0] ?? ""
  return (words.length === 1 ? Array.from(words[0]).slice(0, 2).join("") : take(words[0]) + take(words[1])).toUpperCase()
}
