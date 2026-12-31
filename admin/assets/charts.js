// Small SVG/CSS chart builders for the dashboard. No chart library: every function returns a DOM node
// built with createElement(NS)/textContent, so nothing here ever touches innerHTML.
import { h, svg, vars, fmtNum, fmtCompact, fmtDayMonth, fmtWeekday, CURRENCY } from "./dom.js"

const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
let uid = 0
const nextId = (p) => `${p}${++uid}`

/* ───────────── count-up for hero numbers ───────────── */

export function countTo(el, target, { format = fmtNum, from = 0, duration = 700 } = {}) {
  const end = Number(target)
  if (!Number.isFinite(end)) { el.textContent = "—"; return }
  if (reduceMotion() || end === from) { el.textContent = format(end); return }
  const t0 = performance.now()
  const step = (now) => {
    if (!el.isConnected && now - t0 > 50) { el.textContent = format(end); return }
    const p = Math.min(1, (now - t0) / duration)
    el.textContent = format(Math.round(from + (end - from) * (1 - (1 - p) ** 3)))
    if (p < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

/* ───────────── dot-matrix numerals (5×7 bitmap, max 4 digits) ───────────── */

const DIGITS = {
  0: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
}

export function dotNum(n, { height = 35 } = {}) {
  const text = String(Math.max(0, Math.round(Number(n) || 0)))
  if (text.length > 4) return h("span", { class: "hero hero--start", text: fmtNum(n) })
  const chars = [...text]
  const width = chars.length * 6.6 - 1.6
  const root = svg("svg", { viewBox: `0 0 ${width} 7`, width: Math.round((width / 7) * height), height, role: "img", "aria-label": text, preserveAspectRatio: "xMinYMid meet" })
  chars.forEach((ch, di) => {
    DIGITS[ch].forEach((row, y) => {
      [...row].forEach((cell, x) => {
        if (cell === "1") root.appendChild(svg("circle", { cx: (di * 6.6 + x + 0.5).toFixed(2), cy: y + 0.5, r: 0.34 }))
      })
    })
  })
  return h("span", { class: "dots" }, root)
}

/* ───────────── semicircle gauge with ruler ticks + needle ───────────── */

export function gauge(value, { max = 100, caption = "", aria } = {}) {
  const W = 260, H = 156, cx = W / 2, cy = H - 18, r = 100, N = 41
  const pct = Math.max(0, Math.min(1, value / max))
  const id = nextId("gg")
  const root = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": aria ?? `${value} من ${max}` },
    svg("defs", null, svg("linearGradient", { id, x1: 0, y1: 1, x2: 1, y2: 0 },
      svg("stop", { offset: 0, "stop-color": "var(--a1)" }), svg("stop", { offset: 0.55, "stop-color": "var(--a2)" }), svg("stop", { offset: 1, "stop-color": "var(--a3)" }))),
    svg("path", { d: `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`, fill: "none", stroke: "var(--pill)", "stroke-width": 9, "stroke-linecap": "round" }))
  const th = Math.PI * (1 - pct)
  if (pct > 0.002) {
    // the sweep is at most 180°, so it is never the «large» arc; flagging it large past 50% drew it on the wrong circle
    const ex = cx + Math.cos(th) * r, ey = cy - Math.sin(th) * r
    root.appendChild(svg("path", { d: `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${ex.toFixed(2)} ${ey.toFixed(2)}`, fill: "none", stroke: `url(#${id})`, "stroke-width": 9, "stroke-linecap": "round" }))
  }
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), a = Math.PI * (1 - t), major = i % 5 === 0, len = major ? 9 : 5, on = t <= pct + 0.001
    root.appendChild(svg("line", {
      x1: (cx + Math.cos(a) * (r + 12)).toFixed(1), y1: (cy - Math.sin(a) * (r + 12)).toFixed(1),
      x2: (cx + Math.cos(a) * (r + 12 - len)).toFixed(1), y2: (cy - Math.sin(a) * (r + 12 - len)).toFixed(1),
      stroke: on ? `url(#${id})` : "var(--hair-strong)", "stroke-width": major ? 1.7 : 1.1, "stroke-linecap": "round", opacity: on ? 1 : 0.75,
    }))
  }
  // the knob sits on the arc at the current value, so the number in the middle stays clear
  root.appendChild(svg("circle", { cx: (cx + Math.cos(th) * r).toFixed(2), cy: (cy - Math.sin(th) * r).toFixed(2), r: 7.5, fill: "var(--surface-2)", stroke: "var(--ink)", "stroke-width": 2.2 }))
  const num = h("b", { text: "0" })
  const el = h("div", { class: "gauge" }, root, h("div", { class: "gauge__center" }, num, h("span", { text: caption || `من ${max}` })))
  countTo(num, value)
  return el
}

/* ───────────── donut with rounded caps + legend that highlight each other ───────────── */

/** segs: [{ key, value (share, 0‒100), color, label, text? }] → { ring, legend } */
export function donut(segs, { top = "", bottom = "", onPick } = {}) {
  const size = 140, c = size / 2, r = 52, circ = 2 * Math.PI * r, gap = segs.length > 1 ? 18 : 0
  const ring = svg("svg", { viewBox: `0 0 ${size} ${size}`, "aria-hidden": "true" })
  let off = 0
  const marks = segs.map((s) => {
    const len = Math.max(2, circ * (s.value / 100) - gap)
    const m = svg("circle", {
      class: "donut__seg", cx: c, cy: c, r, fill: "none", stroke: s.color, "stroke-width": 13, "stroke-linecap": "round",
      "stroke-dasharray": `${len.toFixed(2)} ${(circ - len).toFixed(2)}`, "stroke-dashoffset": (-off).toFixed(2), "data-seg": s.key,
    }, svg("title", { text: `${s.label} — ${s.text ?? `${Math.round(s.value)}%`}` }))
    off += circ * (s.value / 100)
    return m
  })
  marks.forEach((m) => ring.appendChild(m))
  const host = h("div", { class: "donut" }, ring, h("div", { class: "donut__center" }, h("b", { text: top }), h("span", { text: bottom })))
  const buttons = segs.map((s) => {
    const swatch = h("i")
    swatch.style.background = s.color
    return h("button", { class: "legend__b", type: "button", "data-seg": s.key, onclick: () => onPick?.(s) }, swatch, `${s.label} ${s.text ?? `${Math.round(s.value)}%`}`)
  })
  const legend = h("div", { class: "legend" }, buttons)
  const focus = (key) => {
    marks.forEach((m) => m.classList.toggle("is-dim", Boolean(key) && m.getAttribute("data-seg") !== key))
    buttons.forEach((b) => { b.style.opacity = key && b.dataset.seg !== key ? ".45" : "1" })
  }
  for (const node of [...marks, ...buttons]) {
    const key = node.getAttribute("data-seg")
    node.addEventListener("mouseenter", () => focus(key))
    node.addEventListener("mouseleave", () => focus(null))
    node.addEventListener("focus", () => focus(key))
    node.addEventListener("blur", () => focus(null))
  }
  return { ring: host, legend }
}

/* ───────────── dual-tone bars: this period (aurora) vs the one before (muted) ───────────── */

export function bars({ labels, current, previous, unit = CURRENCY, format = fmtNum, aria }) {
  const max = Math.max(1, ...current, ...previous)
  const pct = (v) => Math.max(v > 0 ? 7 : 5, (v / max) * 100)
  const root = h("div", { class: "bars", role: "img", "aria-label": aria ?? "" })
  labels.forEach((label, i) => {
    const prev = h("span", { class: "bar bar--prev" })
    const cur = h("span", { class: "bar bar--cur" })
    // grow from zero on first paint
    vars(prev, { "--h": "5%" }); vars(cur, { "--h": "5%" })
    requestAnimationFrame(() => requestAnimationFrame(() => { vars(prev, { "--h": `${pct(previous[i]).toFixed(1)}%` }); vars(cur, { "--h": `${pct(current[i]).toFixed(1)}%` }) }))
    root.appendChild(h("div", { class: "bars__col", tabindex: "0", "aria-label": `${label}: ${format(current[i])} ${unit}، الفترة السابقة ${format(previous[i])}` },
      h("span", { class: "bars__tip", text: `${label} · ${format(current[i])} ${unit}` }),
      h("div", { class: "bars__pair" }, prev, cur),
      h("span", { class: "bars__x", text: label })))
  })
  return root
}

/* ───────────── ruler-tick sparkline with a dashed target ───────────── */

export function spark(values, { target, max, w = 230, hgt = 56, targetLabel = "الهدف", aria } = {}) {
  const real = values.filter((v) => v !== null && v !== undefined)
  const top = max ?? Math.max(1, ...real, (target ?? 0) * 1.25)
  const n = values.length, step = w / n
  const root = svg("svg", { class: "spark", viewBox: `0 0 ${w} ${hgt}`, role: "img", "aria-label": aria ?? "" })
  if (target) {
    const ty = hgt - 3 - (target / top) * (hgt - 14)
    root.appendChild(svg("line", { class: "target", x1: 0, y1: ty.toFixed(1), x2: w, y2: ty.toFixed(1) }))
    root.appendChild(svg("text", { class: "label", x: w, y: (ty - 4).toFixed(1), text: targetLabel }))
  }
  values.forEach((v, i) => {
    const has = v !== null && v !== undefined
    const bh = has ? Math.max(3, (v / top) * (hgt - 14)) : 3
    const rect = svg("rect", {
      class: `tick${i >= n - 3 && has ? " tick--hi" : ""}`, x: ((n - 1 - i) * step + step * 0.22).toFixed(1), y: (hgt - 3 - bh).toFixed(1),
      width: (step * 0.46).toFixed(1), height: bh.toFixed(1), rx: 1.6,
    })
    if (!has) rect.setAttribute("opacity", ".25")
    root.appendChild(rect)
  })
  return root
}

/* ───────────── 30-day dotted timeline (dot size = orders, colour = dominant status) ───────────── */

const DOT_STATE = { won: "delivered", proposal: "shipped", new: "pending", qualified: "pending", lost: "cancelled" }

/** days: [{ date, count, status: {new: n, …} }], describe(day) → tooltip text */
export function timeline(days, { describe, labelFor } = {}) {
  const max = Math.max(1, ...days.map((d) => d.count))
  const tip = h("div", { class: "tl__tip", hidden: true })
  const strip = h("div", { class: "tl__strip" })
  const show = (dot, text) => {
    tip.hidden = false
    tip.textContent = text
    tip.style.left = `${Math.max(60, Math.min(dot.offsetLeft + dot.offsetWidth / 2, root.clientWidth - 60))}px`
    tip.style.top = `${dot.offsetTop - 4}px`
  }
  for (const day of days) {
    const entries = Object.entries(day.status ?? {}).sort((a, b) => b[1] - a[1])
    const state = day.count ? DOT_STATE[entries[0]?.[0]] ?? "pending" : "none"
    const size = day.count ? 6 + Math.round((day.count / max) * 12) : 5
    const text = describe ? describe(day) : `${day.date} · ${day.count}`
    const dot = h("button", { class: "tl__dot", type: "button", "data-s": state, "aria-label": text })
    vars(dot, { width: `${size}px`, height: `${size}px` })
    dot.addEventListener("mouseenter", () => show(dot, text))
    dot.addEventListener("focus", () => show(dot, text))
    dot.addEventListener("mouseleave", () => { tip.hidden = true })
    dot.addEventListener("blur", () => { tip.hidden = true })
    strip.appendChild(dot)
  }
  const root = h("div", { class: "tl" }, strip, tip,
    h("div", { class: "tl__labels" }, h("span", { text: labelFor?.(days[0]) ?? "" }), h("span", { text: labelFor?.(days[Math.floor(days.length / 2)]) ?? "" }), h("span", { text: labelFor?.(days[days.length - 1]) ?? "" })))
  return root
}

/* ───────────── micro bars (one bar can be red) ───────────── */

export function micro(values, { max, bad = () => false, hi } = {}) {
  const top = max ?? Math.max(1, ...values)
  const limit = hi ?? top * 0.85
  const root = h("div", { class: "micro", "aria-hidden": "true" })
  values.forEach((v, i) => {
    const bar = h("i", { class: bad(v, i) ? "is-bad" : v >= limit ? "is-hi" : "" })
    vars(bar, { "--h": `${Math.max(8, Math.round((v / top) * 100))}%` })
    root.appendChild(bar)
  })
  return root
}

/* ───────────── severity rows (12 blocks each) ───────────── */

/** rows: [{ label, count, of, tone: danger|warn|ok, note, key }] */
export function severity(rows) {
  const root = h("div", { class: "sev" })
  for (const r of rows) {
    const fill = r.of ? Math.max(r.count ? 1 : 0, Math.round((r.count / r.of) * 12)) : 0
    const blocks = h("div", { class: "sev__blocks" }, Array.from({ length: 12 }, (_, i) => h("i", { class: i < fill ? "is-on" : "" })))
    root.appendChild(h("div", { class: "sev__row", "data-tone": r.tone },
      h("div", { class: "between" },
        h("span", { class: "row" }, h("i", { class: "sev__dot" }), h("b", { class: "sev__lbl", text: r.label })),
        h("span", { class: "num sev__count", text: fmtNum(r.count) })),
      blocks,
      r.note ? h("span", { class: "tiny muted", text: r.note }) : null))
  }
  return root
}

/* ───────────── progress ring (e.g. days left on a deletion request) ───────────── */

export function ring(fraction, { top, bottom, tone = "var(--a2)" } = {}) {
  const c = 2 * Math.PI * 40
  const f = Math.max(0, Math.min(1, fraction))
  return h("div", { class: "ring" },
    svg("svg", { viewBox: "0 0 92 92", "aria-hidden": "true" },
      svg("circle", { cx: 46, cy: 46, r: 40, fill: "none", stroke: "var(--pill)", "stroke-width": 7 }),
      svg("circle", { cx: 46, cy: 46, r: 40, fill: "none", stroke: tone, "stroke-width": 7, "stroke-linecap": "round", "stroke-dasharray": `${(c * f).toFixed(1)} ${c.toFixed(1)}` })),
    h("div", { class: "ring__c" }, h("b", { text: top }), h("span", { text: bottom })))
}

/* ───────────── smooth line charts (monotone cubic, no overshoot) ───────────── */
// The SVG is stretched over its box (preserveAspectRatio="none") with non-scaling strokes, so it fills any width;
// labels, the hover cursor and the tooltip are plain HTML positioned in percent over the same box.

const VBW = 1000, VBH = 100
const isRtl = () => getComputedStyle(document.documentElement).direction === "rtl"

function monotone(xs, ys) {
  const n = xs.length
  if (n < 2) return []
  const dx = [], m = [], t = new Array(n)
  for (let i = 0; i < n - 1; i++) { dx[i] = xs[i + 1] - xs[i]; m[i] = (ys[i + 1] - ys[i]) / dx[i] }
  t[0] = m[0]; t[n - 1] = m[n - 2]
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue }
    const a = t[i] / m[i], b = t[i + 1] / m[i], q = a * a + b * b
    if (q > 9) { const k = 3 / Math.sqrt(q); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i] }
  }
  const out = []
  for (let i = 0; i < n - 1; i++) {
    const k = dx[i] / 3
    out.push([xs[i] + k, ys[i] + t[i] * k, xs[i + 1] - k, ys[i + 1] - t[i + 1] * k, xs[i + 1], ys[i + 1]])
  }
  return out
}

const NICE = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
function niceStep(raw) {
  if (!(raw > 0)) return 1
  const pow = 10 ** Math.floor(Math.log10(raw)), f = raw / pow
  return (NICE.find((n) => f <= n + 1e-9) ?? 10) * pow
}

/** Value range for the y axis. Normal: 0 → a round number above the max. Inverted (rank): the best value sits on top. */
function yRange(all, { invert, integer }) {
  const real = all.filter((v) => v !== null && v !== undefined && Number.isFinite(v))
  if (!real.length) return { lo: 0, hi: 1 }
  const max = Math.max(...real), min = Math.min(...real)
  if (invert) {
    const lo = Math.max(0, Math.floor(min) - 1), hi = Math.max(lo + 3, Math.ceil(max) + 1)
    return { lo, hi }
  }
  if (max <= 0) return { lo: 0, hi: integer ? 3 : 1 }
  let step = niceStep(max / 3)
  if (integer) step = Math.max(1, Math.ceil(step))
  return { lo: 0, hi: step * 3 }
}

/** Builds line + area path data for one series. Gaps (null) split the line into separate runs. */
function seriesPaths(values, { lo, hi, invert, rtl }) {
  const n = values.length
  const lx = (i) => (n === 1 ? VBW / 2 : (i / (n - 1)) * VBW)
  const fx = (x) => (rtl ? VBW - x : x)
  const ly = (v) => {
    const f = (v - lo) / (hi - lo || 1)
    return (invert ? f : 1 - f) * VBH
  }
  const runs = []
  let run = []
  values.forEach((v, i) => {
    if (v === null || v === undefined || !Number.isFinite(v)) { if (run.length) runs.push(run); run = [] } else run.push(i)
  })
  if (run.length) runs.push(run)
  const f2 = (x) => x.toFixed(2)
  let line = "", fill = ""
  for (const r of runs) {
    if (r.length === 1) { line += `M${f2(fx(lx(r[0])))} ${f2(ly(values[r[0]]))}h.01`; continue }
    const xs = r.map(lx), ys = r.map((i) => ly(values[i]))
    let d = `M${f2(fx(xs[0]))} ${f2(ys[0])}`
    for (const [x1, y1, x2, y2, x3, y3] of monotone(xs, ys)) d += `C${f2(fx(x1))} ${f2(y1)} ${f2(fx(x2))} ${f2(y2)} ${f2(fx(x3))} ${f2(y3)}`
    line += d
    fill += `${d}L${f2(fx(xs[xs.length - 1]))} ${VBH}L${f2(fx(xs[0]))} ${VBH}Z`
  }
  return { line, fill, ly, lx }
}

let lcUid = 0

/**
 * lineChart({ dates, current, previous?, prevDates?, format, axis, invert, integer, area, bars, height, label, prevLabel, aria })
 * dates: ["2026-10-01", …] oldest → newest. In RTL the oldest day sits on the right, like the other charts here.
 * bars: "auto" (default) draws one bar per day instead of a curve when the numbers are tiny whole counts (peak ≤ 5), because a
 * smooth line through 0, 1, 0, 3 invents peaks that never happened. The previous period then shows as a tick on each bar.
 */
export function lineChart({ dates, current, previous = null, prevDates = null, format = fmtNum, axis = fmtCompact, invert = false, integer = true, area = true, bars = "auto", height = 220, label = "", prevLabel = "الفترة السابقة", aria } = {}) {
  const n = dates.length
  const rtl = isRtl()
  const range = yRange([...current, ...(previous ?? [])], { invert, integer })
  const finite = [...current, ...(previous ?? [])].filter((v) => v !== null && v !== undefined && Number.isFinite(v))
  const barMode = (bars === "auto" ? integer && !invert && finite.length > 0 && Math.max(...finite) <= 5 && n <= 120 : Boolean(bars)) && !invert
  const cur = seriesPaths(current, { ...range, invert, rtl })
  const prev = previous ? seriesPaths(previous, { ...range, invert, rtl }) : null
  const id = `lc${++lcUid}`
  const pctX = (i) => (n <= 1 ? 50 : (rtl ? 100 - (i / (n - 1)) * 100 : (i / (n - 1)) * 100))
  // bars sit in n equal columns, so the day's x position is the middle of its column
  const colX = (i) => (rtl ? 100 - ((i + 0.5) / n) * 100 : ((i + 0.5) / n) * 100)
  const xAt = barMode ? colX : pctX
  const pctY = (v) => ((cur.ly(v) / VBH) * 100)

  const defs = svg("defs", null,
    svg("linearGradient", { id: `${id}-s`, gradientUnits: "userSpaceOnUse", x1: 0, y1: 0, x2: VBW, y2: 0 },
      svg("stop", { offset: 0, "stop-color": "var(--a1)" }), svg("stop", { offset: 0.55, "stop-color": "var(--a2)" }), svg("stop", { offset: 1, "stop-color": "var(--a3)" })),
    svg("linearGradient", { id: `${id}-a`, x1: 0, y1: 0, x2: 0, y2: 1 },
      svg("stop", { offset: 0, "stop-color": "var(--a2)", "stop-opacity": 0.34 }), svg("stop", { offset: 1, "stop-color": "var(--a2)", "stop-opacity": 0 })))
  const grid = [0, 1, 2, 3].map((k) => svg("line", { class: "lc__g", x1: 0, x2: VBW, y1: (k * VBH) / 3, y2: (k * VBH) / 3 }))
  const sv = svg("svg", { class: "lc__svg", viewBox: `0 0 ${VBW} ${VBH}`, preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false" }, defs, ...grid)
  if (!barMode) {
    if (area && !invert && cur.fill) sv.appendChild(svg("path", { class: "lc__area", d: cur.fill, fill: `url(#${id}-a)` }))
    if (prev?.line) sv.appendChild(svg("path", { class: "lc__prev", d: prev.line }))
    if (cur.line) sv.appendChild(svg("path", { class: "lc__line", d: cur.line, stroke: `url(#${id}-s)` }))
  }

  // bars mode: one column per day (HTML, so the bars keep their proportions while the plot stretches)
  const heightOf = (v) => `${Math.max(0, Math.min(100, ((v - range.lo) / (range.hi - range.lo || 1)) * 100)).toFixed(2)}%`
  const cols = barMode
    ? dates.map((_, i) => {
      const v = current[i], pv = previous ? previous[i] : null
      const col = h("i", { class: "lc__col" })
      if (v !== null && v !== undefined && Number.isFinite(v) && v > 0) col.appendChild(vars(h("b", { class: "lc__bar" }), { "--h": heightOf(v) }))
      if (pv !== null && pv !== undefined && Number.isFinite(pv) && pv > 0) col.appendChild(vars(h("s", { class: "lc__mark" }), { "--p": heightOf(pv) }))
      return col
    })
    : []
  const barsEl = barMode ? h("div", { class: "lc__bars", "aria-hidden": "true" }, cols) : null

  // y axis labels (top → bottom)
  const yLabels = [0, 1, 2, 3].map((k) => {
    const p = (k * 100) / 3
    const value = invert ? range.lo + ((range.hi - range.lo) * p) / 100 : range.hi - ((range.hi - range.lo) * p) / 100
    return h("span", { class: `lc__yl${k === 0 ? " is-top" : k === 3 ? " is-bot" : ""}`, text: axis(value) }, null)
  })
  yLabels.forEach((el, k) => vars(el, { "--y": `${(k * 100) / 3}%` }))

  // x axis labels
  const picks = [...new Set(n <= 1 ? [0] : [0, Math.round((n - 1) / 4), Math.round((n - 1) / 2), Math.round((3 * (n - 1)) / 4), n - 1])]
  const xLabels = picks.map((i) => {
    const x = xAt(i)
    const el = h("span", { class: `lc__xl${x > 97 ? " is-r" : x < 3 ? " is-l" : ""}`, text: fmtDayMonth(dates[i]) })
    vars(el, { "--x": `${x}%` })
    return el
  })

  const cursor = h("div", { class: "lc__cursor", hidden: true })
  const dotCur = h("i", { class: "lc__dot" })
  const dotPrev = h("i", { class: "lc__dot lc__dot--prev" })
  if (!barMode) cursor.append(...(previous ? [dotPrev] : []), dotCur)
  const tip = h("div", { class: "lc__tip", hidden: true })

  const real = current.filter((v) => v !== null && v !== undefined)
  const plot = h("div", { class: "lc__plot", tabindex: "0", role: "img",
    "aria-label": aria ?? (real.length ? `${label}: من ${fmtDayMonth(dates[0])} إلى ${fmtDayMonth(dates[n - 1])}، الأعلى ${format(Math.max(...real))}، الأدنى ${format(Math.min(...real))}` : `${label}: لا توجد بيانات`) },
  sv, barsEl, cursor, tip)

  let on = -1
  function show(i) {
    const x = xAt(i)
    const vc = current[i]
    if (barMode) {
      if (on !== i) { cols[on]?.classList.remove("is-on"); on = i; cols[i]?.classList.add("is-on") }
    } else {
      cursor.hidden = false
      vars(cursor, { "--x": `${x}%` })
      dotCur.hidden = vc === null || vc === undefined
      if (!dotCur.hidden) vars(dotCur, { "--y": `${pctY(vc)}%` })
      const vp0 = previous ? previous[i] : null
      dotPrev.hidden = vp0 === null || vp0 === undefined
      if (!dotPrev.hidden) vars(dotPrev, { "--y": `${pctY(vp0)}%` })
    }
    const vp = previous ? previous[i] : null
    tip.replaceChildren(
      h("b", { class: "lc__td", text: `${fmtWeekday(dates[i])} ${fmtDayMonth(dates[i])}` }),
      h("span", { class: "lc__tr" }, h("i", { class: "legend-dot legend-dot--cur" }), label ? `${label}: ` : "", h("b", { class: "num", text: vc === null || vc === undefined ? "—" : format(vc) })),
      previous ? h("span", { class: "lc__tr lc__tr--prev" }, h("i", { class: "legend-dot legend-dot--prev" }), `${prevLabel}${prevDates?.[i] ? ` · ${fmtDayMonth(prevDates[i])}` : ""}: `, h("b", { class: "num", text: vp === null || vp === undefined ? "—" : format(vp) })) : null)
    tip.hidden = false
    const w = plot.clientWidth, half = tip.offsetWidth / 2
    vars(tip, { left: `${Math.max(half, Math.min(w - half, (x / 100) * w))}px` })
  }
  const hide = () => {
    cursor.hidden = true
    tip.hidden = true
    if (on >= 0) { cols[on]?.classList.remove("is-on"); on = -1 }
  }
  let at = n - 1
  const indexAt = (clientX) => {
    const r = plot.getBoundingClientRect()
    let f = (clientX - r.left) / (r.width || 1)
    if (rtl) f = 1 - f
    return Math.max(0, Math.min(n - 1, barMode ? Math.floor(f * n) : Math.round(f * (n - 1))))
  }
  plot.addEventListener("pointermove", (e) => { at = indexAt(e.clientX); show(at) })
  plot.addEventListener("pointerdown", (e) => { at = indexAt(e.clientX); show(at) })
  plot.addEventListener("pointerleave", () => { if (document.activeElement !== plot) hide() })
  plot.addEventListener("focus", () => show(at))
  plot.addEventListener("blur", hide)
  plot.addEventListener("keydown", (e) => {
    const toward = e.key === "ArrowLeft" ? (rtl ? 1 : -1) : e.key === "ArrowRight" ? (rtl ? -1 : 1) : 0
    if (toward) { e.preventDefault(); at = Math.max(0, Math.min(n - 1, at + toward)); show(at) }
    else if (e.key === "Home") { e.preventDefault(); at = 0; show(at) }
    else if (e.key === "End") { e.preventDefault(); at = n - 1; show(at) }
    else if (e.key === "Escape") hide()
  })

  const root = h("div", { class: `lc${barMode ? " lc--bars" : ""}` }, h("div", { class: "lc__y", "aria-hidden": "true" }, yLabels), plot, h("div", { class: "lc__x", "aria-hidden": "true" }, xLabels))
  vars(root, { "--lc-h": `${height}px` })
  return root
}

/** Tiny trend line for KPI cards: same maths as lineChart, no axes and no hover. */
export function sparkline(values, { invert = false, integer = true, height = 40, label = "" } = {}) {
  const rtl = isRtl()
  const range = yRange(values, { invert, integer })
  const p = seriesPaths(values, { ...range, invert, rtl })
  const id = `lc${++lcUid}`
  const sv = svg("svg", { class: "spk", viewBox: `0 0 ${VBW} ${VBH}`, preserveAspectRatio: "none", role: "img", "aria-label": label, focusable: "false" },
    svg("defs", null,
      svg("linearGradient", { id: `${id}-a`, x1: 0, y1: 0, x2: 0, y2: 1 }, svg("stop", { offset: 0, "stop-color": "var(--a2)", "stop-opacity": 0.3 }), svg("stop", { offset: 1, "stop-color": "var(--a2)", "stop-opacity": 0 })),
      svg("linearGradient", { id: `${id}-s`, gradientUnits: "userSpaceOnUse", x1: 0, y1: 0, x2: VBW, y2: 0 }, svg("stop", { offset: 0, "stop-color": "var(--a1)" }), svg("stop", { offset: 0.55, "stop-color": "var(--a2)" }), svg("stop", { offset: 1, "stop-color": "var(--a3)" }))))
  if (!invert && p.fill) sv.appendChild(svg("path", { d: p.fill, fill: `url(#${id}-a)` }))
  if (p.line) sv.appendChild(svg("path", { class: "spk__line", d: p.line, stroke: `url(#${id}-s)` }))
  const el = h("div", { class: "spk-wrap" }, sv)
  vars(el, { "--spk-h": `${height}px` })
  return el
}
