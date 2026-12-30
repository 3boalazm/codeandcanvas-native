// Shared building blocks for the screens: avatars, chips, money, status pills, pager, empty states.
import { h, icon, initials, fmtNum, CURRENCY } from "./dom.js"

/* ───────────── labels (hydrated from the schema so the admin and the API never disagree) ───────────── */

export const labels = { leadStatus: {}, source: {}, track: {}, projectStatus: {} }

export function hydrateLabels(meta) {
  const take = (slug, name, target) => {
    for (const o of meta?.collections?.[slug]?.fields?.find((f) => f.name === name)?.options ?? []) target[o.value] = o.label
  }
  take("leads", "status", labels.leadStatus)
  take("leads", "source", labels.source)
  take("services", "track", labels.track)
  take("projects", "status", labels.projectStatus)
}

export const LEAD_TONE = { new: "warn", qualified: "info", proposal: "teal", won: "ok", lost: "danger" }
export const PROJECT_TONE = { planning: "warn", in_progress: "info", review: "teal", paused: "", delivered: "ok" }

export const STATUS_TONE = {
  published: "ok", active: "ok", delivered: "ok", working: "ok", won: "ok", ready: "info", shortlisted: "info", in_progress: "info", review: "info",
  prospect: "info", draft: "warn", new: "warn", planning: "warn", idea: "", past: "", unsubscribed: "", paused: "bad", rejected: "bad",
}

/* ───────────── small pieces ───────────── */

/** Phone → wa.me link. Knows local Saudi (05…) and Egyptian (01…) mobiles; anything else needs its country code (+ or 00). */
export function waLink(phone) {
  const raw = String(phone ?? "").trim()
  let digits = raw.replace(/[^\d]/g, "")
  if (digits.startsWith("00")) digits = digits.slice(2)
  else if (/^05\d{8}$/.test(digits)) digits = `966${digits.slice(1)}`
  else if (/^01\d{9}$/.test(digits)) digits = `20${digits.slice(1)}`
  else if (!raw.startsWith("+") && !/^(966|20|971|965|974|973|968|962)\d{8,10}$/.test(digits)) return null
  return digits.length >= 9 && digits.length <= 15 && !digits.startsWith("0") ? `https://wa.me/${digits}` : null
}

export function badge(value, label) {
  if (value === null || value === undefined || value === "") return "—"
  const tone = STATUS_TONE[value]
  return h("span", { class: `badge${tone ? ` badge--${tone}` : ""}`, text: label ?? String(value) })
}

/** The schema keeps some labels bilingual («نشط — Active»). Tables and pills only need the Arabic half. */
export const shortLabel = (label) => String(label ?? "").replace(/\s+—\s+[A-Za-z][A-Za-z\s-]*$/, "")

export function optionLabel(field, value) {
  const found = (field?.options ?? []).find((o) => String(o.value) === String(value))?.label
  return found === undefined ? value : shortLabel(found)
}

export function pageHead(title, ...actions) {
  return h("div", { class: "page-head" }, h("h1", { text: title }), ...actions)
}

export const loading = () => h("div", { class: "loading", role: "status" }, "جارٍ التحميل…")

export const errorBox = (error) => h("div", { class: "notice notice--err", role: "alert" }, error instanceof Error ? error.message : String(error))

export function emptyState(text, { ico = "inbox", action = null } = {}) {
  return h("div", { class: "empty" }, icon(ico), h("p", { text }), action)
}

export function avatar(name, { size = "", soft = false } = {}) {
  return h("span", { class: `ava${size ? ` ava--${size}` : ""}${soft ? " ava--soft" : ""}`, "aria-hidden": "true", text: initials(name) })
}

/** chip("جديد", "warn", { dot: true }) */
export function chip(text, tone = "", { dot = false, ico = null, title } = {}) {
  return h("span", { class: `chip${tone ? ` chip--${tone}` : ""}${dot ? " chip--dot" : ""}`, title }, ico ? icon(ico) : null, text)
}

export const leadChip = (status) => chip(labels.leadStatus[status] ?? status, LEAD_TONE[status] ?? "", { dot: true })
export const sourceChip = (source) => chip(labels.source[source] ?? source ?? "—", source === "site" ? "info" : "", { dot: true })

/** Amount with dimmed decimals: 1,234.50 $ */
export function money(value, { unit = true } = {}) {
  const n = Number(value)
  if (!Number.isFinite(n)) return h("span", { class: "amount", text: "—" })
  const fixed = Math.abs(n % 1) < 0.005 ? n.toFixed(0) : n.toFixed(2)
  const [int, dec] = fixed.split(".")
  return h("span", { class: "amount" }, Number(int).toLocaleString("en-US"), dec ? h("span", { class: "dec", text: `.${dec}` }) : null, unit ? h("small", { text: CURRENCY }) : null)
}

/** Glossy product thumbnail: the real picture when there is one, a tinted orb with the first letter otherwise. */
const ORB_TONES = ["cy", "teal", "lime", "amber"]
export function productOrb(name, imageUrl, { small = false } = {}) {
  const cls = `orb${small ? " orb--sm" : ""}`
  if (imageUrl) return h("span", { class: `${cls} orb--img` }, h("img", { src: imageUrl, alt: "", loading: "lazy" }))
  const key = [...String(name ?? "")].reduce((a, c) => a + c.codePointAt(0), 0)
  return h("span", { class: `${cls} orb--${ORB_TONES[key % ORB_TONES.length]}`, "aria-hidden": "true" }, h("b", { text: [...String(name ?? "?").trim()][0]?.toUpperCase() ?? "?" }))
}

/* ───────────── drawer ───────────── */

let activeDrawer = null

/**
 * Side drawer shell (slides in from the inline-end edge, one at a time): scrim, focus trap, Esc, focus goes back to the
 * opener. The caller fills `head`, `body` and `foot`. `isClosed()` lets async work notice that the person has left.
 */
export function openDrawer({ label = "", onClose } = {}) {
  activeDrawer?.close()
  const opener = document.activeElement
  const scrim = h("div", { class: "scrim", onclick: () => close() })
  const head = h("div", { class: "drawer__head" })
  const body = h("div", { class: "drawer__body" }, loading())
  const foot = h("div", { class: "drawer__foot" })
  const drawer = h("aside", { class: "drawer", role: "dialog", "aria-modal": "true", "aria-label": label }, head, body, foot)
  let closed = false

  function close() {
    if (closed) return
    closed = true
    document.removeEventListener("keydown", onKey, true)
    scrim.classList.remove("is-open")
    drawer.classList.remove("is-open")
    document.body.style.removeProperty("overflow")
    setTimeout(() => { scrim.remove(); drawer.remove() }, 340)
    if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    if (activeDrawer?.close === close) activeDrawer = null
    onClose?.()
  }

  function onKey(event) {
    if (document.querySelector(".modal-back")) return   // a dialog on top of the drawer handles its own keys
    if (event.key === "Escape") { event.stopPropagation(); close() }
    else if (event.key === "Tab") {
      const nodes = [...drawer.querySelectorAll("button, [href], input, select, textarea")].filter((n) => !n.disabled && n.offsetParent !== null)
      if (!nodes.length) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
  }

  document.body.append(scrim, drawer)
  document.body.style.overflow = "hidden"
  document.addEventListener("keydown", onKey, true)
  requestAnimationFrame(() => { scrim.classList.add("is-open"); drawer.classList.add("is-open") })
  activeDrawer = { close }
  return { head, body, foot, drawer, close, isClosed: () => closed }
}

/* ───────────── controls ───────────── */

/** Slides a pill-shaped indicator under `btn` (follows the RTL/LTR flow through inset-inline-start). */
export function placeIndicator(root, ind, btn) {
  if (!btn || !btn.offsetWidth) return
  const rtl = getComputedStyle(root).direction === "rtl"
  const r = root.getBoundingClientRect()
  const b = btn.getBoundingClientRect()
  ind.style.width = `${b.width}px`
  ind.style.insetInlineStart = `${rtl ? r.right - b.right : b.left - r.left}px`
}

/** Segmented status filter with a sliding indicator. items: [{ value, label, count }] */
export function statusPills(items, { value = "", onChange, label = "تصفية بالحالة" } = {}) {
  const ind = h("span", { class: "statuspills__ind", "aria-hidden": "true" })
  const buttons = new Map()
  const root = h("div", { class: "statuspills", role: "tablist", "aria-label": label }, ind)
  let current = value
  const place = () => { if (root.isConnected) placeIndicator(root, ind, buttons.get(current)) }
  for (const it of items) {
    const b = h("button", { class: "spill", type: "button", role: "tab", "aria-selected": String(it.value === current), "data-value": it.value,
      onclick: () => { if (current === it.value) return; set(it.value); onChange?.(it.value) } },
    it.label, it.count !== undefined && it.count !== null ? h("em", { text: fmtNum(it.count) }) : null)
    buttons.set(it.value, b)
    root.appendChild(b)
  }
  function set(next) {
    current = next
    for (const [v, b] of buttons) b.setAttribute("aria-selected", String(v === current))
    place()
  }
  const setCounts = (counts) => {
    for (const [v, b] of buttons) {
      const em = b.querySelector("em")
      if (em && counts[v] !== undefined) em.textContent = fmtNum(counts[v])
    }
    place()
  }
  requestAnimationFrame(() => { place(); setTimeout(place, 120) })
  new ResizeObserver(place).observe(root)
  return { el: root, set, setCounts, place }
}

export function searchField({ placeholder = "بحث…", value = "", onInput, label = "بحث" } = {}) {
  const input = h("input", { type: "search", placeholder, "aria-label": label, value, autocomplete: "off" })
  let timer
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(() => onInput?.(input.value.trim()), 250) })
  return { el: h("label", { class: "searchfield" }, icon("search"), input), input }
}

/** Page-number pill. res = { page, pages, total } */
export function pagerPill(res, onPage, noun = "عنصر") {
  const info = h("span", { text: `${fmtNum(res.total)} ${noun}` })
  if (res.pages <= 1) return h("div", { class: "pager" }, info)
  const pages = new Set([1, res.pages, res.page, res.page - 1, res.page + 1])
  const list = [...pages].filter((p) => p >= 1 && p <= res.pages).sort((a, b) => a - b)
  const nodes = []
  list.forEach((p, i) => {
    if (i && p - list[i - 1] > 1) nodes.push(h("span", { class: "muted", text: "…" }))
    nodes.push(h("button", { class: "pager__b", type: "button", "aria-current": p === res.page ? "page" : null, "aria-label": `صفحة ${p}`, onclick: () => onPage(p) }, fmtNum(p)))
  })
  return h("div", { class: "pager" }, info,
    h("div", { class: "pager__pill" },
      h("button", { class: "pager__b", type: "button", disabled: res.page <= 1, "aria-label": "السابق", onclick: () => onPage(res.page - 1) }, icon("chev", "i-flip")),
      nodes,
      h("button", { class: "pager__b", type: "button", disabled: res.page >= res.pages, "aria-label": "التالي", onclick: () => onPage(res.page + 1) }, icon("chev"))))
}
