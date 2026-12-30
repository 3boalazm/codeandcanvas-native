// Dashboard: the bento board. Admins get the studio (leads, deals, projects, health); editors get the content side.
// Every number comes from ?r=dashboard (counts + insights). The browser only formats and compares them.
import { h, icon, mount, modal, toast, vars, ltr, fmtNum, fmtMoney, fmtRel, fmtDate, fmtLongDay, fmtDayMonth, fmtWeekday, CURRENCY } from "./dom.js"
import { api, uploadUrl } from "./api.js"
import { countTo, dotNum, gauge, donut, bars, spark, timeline, micro, severity, ring } from "./charts.js"
import { chip, sourceChip, labels, PROJECT_TONE, avatar, productOrb, statusPills, badge, optionLabel, emptyState, waLink } from "./ui.js"
import { openLeadDrawer, quickReply } from "./leads.js"
import { googleTile } from "./google.js"

const POLL_MS = 60_000

/* ───────────── entry ───────────── */

export async function dashboardView(app) {
  const first = await api.dashboard()
  app.setSnapshot(first)
  const ui = { range: "week" }   // survives re-paints so a refresh never flips the chart back
  const root = h("div", { class: "dashboard" })
  let signature = sig(first)
  let lastNew = first.counts?.leads?.status?.new ?? 0

  const paint = (data) => {
    const ctx = { app, data, ins: data.insights ?? {}, ui, refresh }
    mount(root, app.user.role === "admin" ? storeBoard(ctx) : contentBoard(ctx))
  }

  async function refresh(force = false) {
    try {
      const next = await api.dashboard()
      app.setSnapshot(next)
      const fresh = next.counts?.leads?.status?.new ?? 0
      if (app.user.role === "admin" && fresh > lastNew) toast(fresh - lastNew === 1 ? "وصل طلب جديد." : `وصل ${fmtNum(fresh - lastNew)} طلبات جديدة.`)
      lastNew = fresh
      const next_sig = sig(next)
      if (force || next_sig !== signature) {
        signature = next_sig
        paint(next)
      } else {
        refreshTimes(root)
      }
    } catch { /* keep what is on screen; the next tick tries again */ }
  }

  paint(first)
  const timer = setInterval(() => {
    if (!root.isConnected) { clearInterval(timer); return }
    if (document.visibilityState === "visible") refresh()
  }, POLL_MS)
  app.onLeave = () => clearInterval(timer)
  return root
}

/** Two payloads are "the same" when nothing but the generation time differs. */
const sig = (p) => JSON.stringify([p.counts, { ...(p.insights ?? {}), generatedAt: 0 }, p.recent])

function storeBoard(c) {
  return h("div", { class: "bento" },
    welcomeTile(c), inboxTile(c, "w5"),
    pipelineTile(c), healthTile(c),
    revenueTile(c), replyTile(c),
    feedTile(c), deadlinesTile(c, "w4"),
    topTile(c), sourcesTile(c),
    timelineTile(c),
    googleTile(c.app, c.data.google),
    checklistTile(c), registryTile(c, "w5"),
    activityTile(c))
}

function contentBoard(c) {
  return h("div", { class: "bento" }, welcomeTile(c), planTile(c), recentTile(c), nextTile(c))
}

/* ───────────── small helpers ───────────── */

const firstName = (full, email) => String(full ?? "").trim().split(/\s+/)[0] || String(email ?? "").split("@")[0] || ""

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Cairo", hour: "numeric", hourCycle: "h23" }).formatToParts(new Date()).find((p) => p.type === "hour")?.value ?? 12)
  return hour < 12 ? "صباح الخير" : hour < 18 ? "أهلًا" : "مساء الخير"
}

/** «طلب واحد» / «طلبين» / «5 طلبات» / «14 طلب» */
function leadsText(n) {
  if (n === 1) return "طلب واحد"
  if (n === 2) return "طلبين"
  return `${fmtNum(n)} ${n >= 3 && n <= 10 ? "طلبات" : "طلب"}`
}
const dealsText = (n) => (n === 1 ? "اتفاق واحد" : n === 2 ? "اتفاقين" : `${fmtNum(n)} ${n >= 3 && n <= 10 ? "اتفاقات" : "اتفاق"}`)

/** Relative time that refreshTimes() keeps honest between polls. */
const stamp = (iso, cls = "tiny muted") => h("span", { class: cls, "data-ts": iso, title: fmtDate(iso), text: fmtRel(iso) })
function refreshTimes(root) {
  for (const node of root.querySelectorAll("[data-ts]")) node.textContent = fmtRel(node.dataset.ts)
}

/** 8,420 → «8,» + dimmed «420». */
function heroAmount(value, { cls = "", unit = CURRENCY } = {}) {
  const text = fmtNum(Math.round(Number(value) || 0))
  const cut = text.lastIndexOf(",")
  return h("span", { class: `hero ${cls}`.trim() },
    cut > 0 ? [text.slice(0, cut + 1), h("span", { class: "dec", text: text.slice(cut + 1) })] : text,
    unit ? h("span", { class: "unit", text: unit }) : null)
}

const expandLink = (href, label) => h("a", { class: "tile__expand", href, "aria-label": label, title: label }, icon("expand", "i-flip"))
const expandButton = (label, onclick) => h("button", { class: "tile__expand", type: "button", "aria-label": label, title: label, onclick }, icon("expand", "i-flip"))

function tile(cls, label, expandEl, ...children) {
  return h("section", { class: `tile ${cls}`, "aria-label": label }, expandEl, ...children)
}

/** Title on the start side, whatever else belongs in the header on the other; leaves room for the corner button. */
function head(title, { extra = null, side = [] } = {}) {
  return h("div", { class: "tile__head" },
    h("div", { class: "tile__title" }, h("b", { text: title }), extra),
    side.length ? h("div", { class: "tile__side" }, ...side) : null)
}

const quiet = (text, cls = "") => h("p", { class: `tiny muted tile__note ${cls}`.trim(), text })

/* ───────────── A · welcome (+ the content variant for editors) ───────────── */

function welcomeTile(c) {
  const { app, ins, data } = c
  const admin = app.user.role === "admin"
  const plan = ins.content ?? { ready: 0, late: 0 }
  const name = firstName(app.user.name, app.user.email)
  const waiting = ins.pipeline?.new ?? 0

  const stateChip = admin
    ? waiting > 0 ? chip(`${leadsText(waiting)} ${waiting === 1 ? "مستني" : "مستنية"} رد`, "warn", { dot: true }) : chip("كل الطلبات اترد عليها", "ok", { dot: true })
    : plan.late > 0 ? chip(`${fmtNum(plan.late)} محتوى عدّى ميعاده`, "warn", { dot: true }) : chip("الخطة ماشية في ميعادها", "ok", { dot: true })
  const last = admin ? ins.lastLead : null

  const side = admin
    ? wonBlock(ins)
    : h("div", { class: "stack welcome__sales" },
      h("span", { class: "upcase", text: "جاهز للنشر" }),
      dotNum(plan.ready, { height: 30 }),
      h("span", { class: "tiny muted", text: "من خطة المحتوى" }))

  const actions = admin
    ? [
      h("a", { class: "btn btn--primary btn--sm", href: "#/c/projects/new" }, icon("plus"), "مشروع جديد"),
      h("a", { class: "btn btn--glass btn--sm", href: "#/c/leads?status=new" }, icon("inbox"), "الطلبات الجديدة"),
      h("a", { class: "btn btn--glass btn--sm", href: api.leadsCsvUrl() }, icon("download"), "تصدير الطلبات"),
    ]
    : [
      h("a", { class: "btn btn--primary btn--sm", href: "#/c/posts/new" }, icon("plus"), "محتوى جديد"),
      h("a", { class: "btn btn--glass btn--sm", href: "#/c/media" }, icon("image"), "رفع وسائط"),
      h("a", { class: "btn btn--glass btn--sm", href: "/", target: "_blank", rel: "noopener" }, icon("external"), "عرض الموقع"),
    ]

  let stats
  if (admin) {
    const month = ins.revenue?.month
    const pipe = ins.pipeline
    const closed = pipe ? pipe.won + pipe.lost : 0
    stats = [
      ["متوسط الاتفاق · 28 يوم", month && month.deals > 0 ? `${fmtNum(Math.round(month.total / month.deals))} ${CURRENCY}` : "—"],
      ["طلبات آخر 7 أيام", ins.revenue?.week ? fmtNum(ins.revenue.week.leads) : "—"],
      ["نسبة الاتفاق", closed > 0 ? `${Math.round((pipe.won / closed) * 100)}%` : "—"],
      ["قيمة العروض المفتوحة", pipe?.openValue > 0 ? `${fmtNum(Math.round(pipe.openValue))} ${CURRENCY}` : "—"],
    ]
  } else {
    const cols = app.meta.collections
    stats = ["posts", "services", "media"].filter((slug) => cols[slug]).map((slug) => [cols[slug].label.plural, fmtNum(data.counts?.[slug]?.total ?? 0)])
  }

  return tile("w7 welcome", "ترحيب", null,
    h("div", { class: "between welcome__top" },
      h("div", { class: "stack welcome__who" },
        h("p", { class: "tiny muted", text: fmtLongDay() }),
        h("h1", { class: "display welcome__hi" }, `${greeting()} يا `, h("span", { class: "welcome__name", text: name })),
        h("div", { class: "row row--wrap" }, stateChip, last ? h("span", { class: "tiny muted" }, "آخر طلب ", stamp(last.at, "tiny"), ` · ${labels.source[last.source] ?? ""}`) : null)),
      side),
    h("div", { class: "row row--wrap welcome__actions" }, actions),
    h("div", { class: "welcome__stats" }, stats.map(([label, value]) => h("div", { class: "stack" }, h("span", { class: "upcase", text: label }), h("b", { class: "num", text: value })))))
}

function wonBlock(ins) {
  const month = ins.revenue?.month ?? { total: 0, deals: 0, prevTotal: 0 }
  const goal = ins.goal
  return h("div", { class: "stack welcome__sales" },
    h("span", { class: "upcase", text: "اتفاقات آخر 28 يوم" }),
    heroAmount(month.total, { cls: "hero--md" }),
    month.deals > 0 ? chip(dealsText(month.deals), "ok", { ico: "check" }) : chip("لسه مفيش اتفاقات"),
    h("span", { class: "tiny muted", text: goal > 0 ? `${Math.round((month.total / goal) * 100)}% من هدف ${fmtMoney(goal)}` : `الـ28 يوم اللي قبلها: ${fmtMoney(Math.round(month.prevTotal))}` }))
}

/* ───────────── K · latest leads + the nearest delivery date ───────────── */

const daysText = (n) => (n === 1 ? "يوم واحد" : n === 2 ? "يومين" : `${fmtNum(n)} ${n >= 3 && n <= 10 ? "أيام" : "يوم"}`)
const leftText = (left) => (left < 0 ? `متأخر ${daysText(-left)}` : left === 0 ? "التسليم النهارده" : left === 1 ? "التسليم بكرة" : `متبقي ${daysText(left)}`)

function inboxTile(c, cls) {
  const { ins } = c
  const inbox = ins.inbox ?? { unread: 0, latest: [] }
  const due = ins.deadlines?.nearest

  const messages = inbox.latest.length
    ? h("div", { class: "msgs" }, inbox.latest.map((m) => h("a", { class: "msg", href: `#/c/leads/${m.id}` },
      avatar(m.name, { size: "sm", soft: true }),
      h("span", { class: "stack" },
        h("span", { class: "msg__t", text: m.name || "طلب" }),
        m.subject ? h("span", { class: "msg__s", text: m.subject }) : null),
      h("span", { class: "row" }, m.unread ? h("i", { class: "msg__dot", "aria-hidden": "true" }) : null, stamp(m.createdAt)))))
    : quiet("مفيش طلبات لسه. أي حد يبعت من نموذج الموقع هيظهر هنا.")

  let deadline
  if (due) {
    const tone = due.left <= 3 ? "var(--danger)" : due.left <= 14 ? "var(--warn)" : "var(--a2)"
    deadline = h("div", { class: "row erasure" },
      ring(Math.max(0, due.left) / due.window, { top: fmtNum(Math.abs(due.left)), bottom: due.left < 0 ? "تأخّر" : "يوم", tone }),
      h("div", { class: "stack erasure__txt" },
        h("span", { class: "upcase", text: "أقرب تسليم" }),
        h("b", { class: "erasure__who", text: due.title }),
        h("span", { class: "tiny muted", text: `${fmtDayMonth(due.date)} · ${leftText(due.left)}` }),
        h("a", { class: "link-accent", href: `#/c/projects/${due.id}` }, "فتح المشروع")))
  } else {
    deadline = h("div", { class: "row" }, chip("مفيش مشروع عليه موعد تسليم", "ok", { ico: "check" }))
  }

  return tile(`${cls} inbox`, "آخر الطلبات", expandLink("#/c/leads", "فتح الطلبات"),
    head("آخر الطلبات", { extra: inbox.unread > 0 ? chip(`${fmtNum(inbox.unread)} جديدة`, "info") : null, side: [h("a", { class: "link-quiet", href: "#/c/leads" }, "الكل")] }),
    messages, h("div", { class: "divider" }), deadline)
}

/* ───────────── B · lead pipeline ───────────── */

function pipelineTile(c) {
  const p = c.ins.pipeline
  if (!p) return tile("w7", "خط سير الطلبات", null, head("خط سير الطلبات"), quiet("بيانات الطلبات غير متاحة دلوقتي."))
  const closed = p.won + p.lost
  const success = closed > 0 ? Math.round((p.won / closed) * 100) : null

  const cell = (n, label, tag, href) => h("a", { class: "pipe__cell", href }, dotNum(n), h("span", { class: "pipe__label", text: label }), h("span", { class: "pipe__tags" }, tag))
  const cells = [
    cell(p.new, "جديدة · بانتظار الرد", p.newToday > 0 ? h("span", { class: "tag-lime", text: `${fmtNum(p.newToday)} النهارده` }) : p.new > 0 ? chip("محتاجة رد", "warn") : chip("تمام", "ok"), "#/c/leads?status=new"),
    cell(p.qualified, "قيد النقاش", p.qualified > 0 ? chip("ابعت العرض", "warn") : chip("—"), "#/c/leads?status=qualified"),
    cell(p.proposal, "عرض سعر اتبعت", chip("عند العميل", "info"), "#/c/leads?status=proposal"),
    cell(p.won30, "اتفاقات آخر 30 يوم", success === null ? chip("—") : chip(`${success}% نجاح`, "ok"), "#/c/leads?status=won"),
  ]

  const share = (n) => (p.total > 0 ? (n / p.total) * 100 : 0)
  const segs = [
    ["solid", "اتفاق", p.won],
    ["aurora", "مفتوح", p.new + p.qualified],
    ["hatch", "عرض سعر", p.proposal],
    ["outline", "لم يكتمل", p.lost],
  ].filter(([, , n]) => n > 0)
  const bar = segs.length
    ? h("div", { class: "seg", role: "img", "aria-label": `توزيع حالات كل الطلبات: ${segs.map(([, label, n]) => `${label} ${Math.round(share(n))}%`).join("، ")}` },
      segs.map(([kind, label, n]) => {
        const el = h("span", { class: `seg__a seg__a--${kind}`, title: `${label}: ${fmtNum(n)}`, text: `${label} ${Math.round(share(n))}%` })
        vars(el, { "--w": Math.max(0.8, share(n) / 10).toFixed(2) })
        return el
      }))
    : null

  return tile("w7", "خط سير الطلبات", expandLink("#/c/leads", "فتح كل الطلبات"),
    head("خط سير الطلبات", { side: [chip(`${fmtNum(p.total)} طلب إجمالًا`, "outline")] }),
    h("div", { class: "pipe" }, cells),
    bar ?? quiet("أول طلب هيظهر هنا أول ما يوصل."))
}

/* ───────────── D1 · studio health ───────────── */

const CHECK_ICON = { ok: "check", warn: "alert", bad: "alert" }
const CHECK_TONE = { ok: "ok", warn: "warn", bad: "danger" }

function healthTile(c) {
  const hl = c.ins.health
  if (!hl) return tile("w5 tile--aurora", "صحة الاستوديو", null, head("صحة الاستوديو"), quiet("تعذّر حساب صحة الاستوديو دلوقتي."))
  const [tone, text] = hl.score >= 85 ? ["ok", "ماشي كويس"] : hl.score >= 60 ? ["warn", "محتاج انتباه"] : ["danger", "محتاج تدخّل"]
  const chips = hl.checks.map((k) => h("a", { class: `chip chip--${CHECK_TONE[k.tone]}`, href: k.href ?? "#/", title: k.detail }, icon(CHECK_ICON[k.tone]), k.label))
  return tile("w5 tile--aurora", "صحة الاستوديو", expandButton("تفاصيل صحة الاستوديو", () => openHealth(hl)),
    head("صحة الاستوديو", { side: [chip(text, tone, { dot: true })] }),
    gauge(hl.score, { caption: "من 100", aria: `صحة الاستوديو ${hl.score} من 100` }),
    h("div", { class: "row row--wrap health__chips" }, chips))
}

function openHealth(hl) {
  const m = modal({ title: "صحة الاستوديو", small: true })
  m.body.append(h("div", { class: "hlist" }, hl.checks.map((k) => h("a", { class: "hrow", href: k.href ?? "#/", onclick: () => m.close() },
    h("span", { class: `hrow__ico hrow__ico--${CHECK_TONE[k.tone]}` }, icon(CHECK_ICON[k.tone])),
    h("span", { class: "stack" }, h("b", { text: k.label }), h("span", { class: "tiny muted", text: k.detail })),
    icon("chev")))))
  m.body.append(h("p", { class: "tiny muted tile__note", text: "الدرجة = 4 فحوصات × 25 نقطة (سليم 25 · يحتاج انتباه 15 · مشكلة 0)." }))
}

/* ───────────── C · won deals (this period vs the one before) ───────────── */

function revenueTile(c) {
  const { ins, ui } = c
  const rev = ins.revenue
  if (!rev) return tile("w8", "الاتفاقات", null, head("الاتفاقات"), quiet("بيانات الاتفاقات غير متاحة دلوقتي."))

  const totalNode = h("b", { class: "num" })
  const dealsNode = h("b", { class: "num" })
  const chartHost = h("div")
  const trendHost = h("span")
  const legendCur = h("span", { class: "row tiny muted" })
  const legendPrev = h("span", { class: "row tiny muted" })

  function draw(range) {
    const r = rev[range]
    const week = range === "week"
    chartHost.replaceChildren(bars({
      labels: r.dates.map((d) => (week ? fmtWeekday(d) : fmtDayMonth(d))),
      current: r.current, previous: r.previous,
      aria: week ? "قيمة اتفاقات آخر 7 أيام مقابل الـ7 أيام اللي قبلها" : "قيمة اتفاقات آخر 4 أسابيع مقابل الـ4 أسابيع اللي قبلها (كل عمود أسبوع يبدأ من التاريخ المكتوب)",
    }))
    totalNode.textContent = fmtNum(Math.round(r.total))
    dealsNode.textContent = fmtNum(r.deals)
    legendCur.replaceChildren(h("i", { class: "legend-dot legend-dot--cur" }), week ? "آخر 7 أيام" : "آخر 4 أسابيع")
    legendPrev.replaceChildren(h("i", { class: "legend-dot legend-dot--prev" }), week ? "الـ7 أيام اللي قبلها" : "الـ4 أسابيع اللي قبلها")
    const pct = r.prevTotal > 0 ? Math.round(((r.total - r.prevTotal) / r.prevTotal) * 100) : null
    trendHost.replaceChildren(pct === null
      ? chip("مفيش فترة سابقة للمقارنة", "outline")
      : chip(ltr(`${pct >= 0 ? "+" : "−"}${fmtNum(Math.abs(pct))}%`), pct >= 0 ? "ok" : "warn", { ico: pct >= 0 ? "arrowUp" : "down", title: `${fmtMoney(Math.round(r.prevTotal))} في الفترة السابقة` }))
  }

  const pills = statusPills([{ value: "week", label: "أسبوعي" }, { value: "month", label: "شهري" }], {
    value: ui.range, label: "مدى الاتفاقات", onChange: (v) => { ui.range = v; draw(v) },
  })
  draw(ui.range)

  return tile("w8", "الاتفاقات", expandLink("#/c/leads?status=won", "فتح الاتفاقات"),
    head("الاتفاقات", { side: [
      h("span", { class: "chip chip--outline" }, "الإجمالي ", totalNode, ` ${CURRENCY}`),
      h("span", { class: "chip chip--outline" }, "عدد الاتفاقات ", dealsNode),
      pills.el,
    ] }),
    chartHost,
    h("div", { class: "between rev__foot" }, h("div", { class: "row rev__legend" }, legendCur, legendPrev), trendHost),
    h("p", { class: "tiny muted tile__note", text: "القيمة اللي اتسجلت يوم ما الطلب اتحوّل لاتفاق." }))
}

/* ───────────── D2 · how fast we answer ───────────── */

function replyTile(c) {
  const cf = c.ins.reply
  if (!cf) return tile("w4", "وقت أول رد", null, head("متوسط وقت أول رد"), quiet("بيانات الرد غير متاحة دلوقتي."))
  const avg = cf.avgHours
  const target = cf.targetHours ?? 4
  let value
  if (avg === null || avg === undefined) value = h("div", { class: "hero" }, "—")
  else if (avg < 1) value = h("div", { class: "hero" }, fmtNum(Math.max(1, Math.round(avg * 60))), h("span", { class: "unit", text: "دقيقة" }))
  else {
    const [i, d] = avg.toFixed(1).split(".")
    value = h("div", { class: "hero" }, i, d !== "0" ? h("span", { class: "dec", text: `.${d}` }) : null, h("span", { class: "unit", text: "ساعة" }))
  }
  const hasSeries = (cf.series ?? []).some((v) => v !== null)
  const verdict = avg === null || avg === undefined ? chip("مفيش بيانات كفاية", "outline") : avg <= target ? chip("ضمن الهدف", "ok", { dot: true }) : chip("أبطأ من الهدف", "warn", { dot: true })
  return tile("w4", "وقت أول رد", expandLink("#/c/leads?status=new", "فتح الطلبات الجديدة"),
    head("متوسط وقت أول رد"),
    value,
    h("p", { class: "tiny muted confirm__goal", text: `الهدف خلال ${target === 1 ? "ساعة" : target === 2 ? "ساعتين" : `${fmtNum(target)} ${target <= 10 ? "ساعات" : "ساعة"}`}${cf.sample ? ` · من ${leadsText(cf.sample)} آخر 30 يوم` : ""}` }),
    hasSeries ? spark(cf.series, { target, targetLabel: `${fmtNum(target)}س`, aria: "متوسط ساعات الرد لكل يوم في آخر 14 يوم" }) : quiet("هيظهر الرسم هنا بعد ما ترد على أول طلبات."),
    h("div", { class: "between confirm__foot" }, h("span", { class: "tiny muted", text: "آخر 14 يوم" }), verdict))
}

/* ───────────── E · leads waiting for us ───────────── */

const NEXT_STEP = {
  reply: { text: "محتاج رد", tone: "warn" },
  follow: { text: "ميعاد المتابعة", tone: "info" },
  schedule: { text: "حدد متابعة", tone: "teal" },
}

function feedTile(c) {
  const { app, ins, refresh } = c
  const na = ins.needsAction
  if (!na) return tile("w8", "طلبات محتاجة إجراء", null, head("طلبات محتاجة إجراء"), quiet("بيانات الطلبات غير متاحة دلوقتي."))
  const shown = na.items.slice(0, 5)

  const rows = shown.map((o) => {
    const open = () => openLeadDrawer(app, o.id, { onChange: () => refresh(true) })
    const wa = waLink(o.phone)
    const next = NEXT_STEP[o.next]
    const primary = o.next === "reply"
      ? h("button", { class: "icon-btn icon-btn--sm icon-btn--glass", type: "button", title: "تم الرد", "aria-label": `تم الرد على ${o.name}`, onclick: async () => { if (await quickReply(app, o.id)) refresh(true) } }, icon("check"))
      : h("button", { class: "icon-btn icon-btn--sm icon-btn--glass", type: "button", title: next.text, "aria-label": `${next.text} — ${o.name}`, onclick: open }, icon("clock"))
    return h("div", { class: "feed__row" },
      avatar(o.name || o.code, { size: "sm" }),
      h("div", { class: "stack" },
        h("button", { class: "feed__name feed__open", type: "button", onclick: open, "aria-label": `فتح طلب ${o.name}` }, o.organization ? `${o.name} · ${o.organization}` : o.name || o.code),
        h("span", { class: "feed__meta" },
          h("span", { class: "code", text: o.code }), o.value ? h("span", { class: "num", text: fmtMoney(o.value) }) : null, o.service ? h("span", { text: `· ${o.service}` }) : null,
          chip(next.text, next.tone))),
      h("span", { class: "feed__pay" }, sourceChip(o.source)),
      h("div", { class: "row feed__end" }, stamp(o.createdAt, "tiny muted feed__time"),
        h("span", { class: "feed__acts" }, primary,
          o.phone ? h("a", { class: "icon-btn icon-btn--sm icon-btn--glass", href: `tel:${o.phone}`, title: "اتصال", "aria-label": `اتصال بـ${o.name}` }, icon("phone"))
            : o.email ? h("a", { class: "icon-btn icon-btn--sm icon-btn--glass", href: `mailto:${o.email}`, title: "إيميل", "aria-label": `إيميل لـ${o.name}` }, icon("mail")) : null,
          wa ? h("a", { class: "icon-btn icon-btn--sm icon-btn--glass", href: wa, target: "_blank", rel: "noopener", title: "واتساب", "aria-label": `واتساب ${o.name}` }, icon("chat")) : null)))
  })

  return tile("w8", "طلبات محتاجة إجراء", expandLink("#/c/leads?status=new", "فتح الطلبات"),
    head("طلبات محتاجة إجراء", { extra: chip("لايف", "live"), side: [
      na.total > 0 ? chip(leadsText(na.total), "outline") : null,
      h("a", { class: "link-quiet", href: "#/c/leads" }, "كل الطلبات"),
    ].filter(Boolean) }),
    rows.length
      ? h("div", { class: "feed" }, rows)
      : emptyState("مفيش طلبات محتاجة إجراء دلوقتي. كله متعامل معاه.", { ico: "check" }),
    na.total > shown.length ? h("a", { class: "link-accent feed__more", href: "#/c/leads" }, `${ltr(`+${fmtNum(na.total - shown.length)}`)} طلب كمان`) : null)
}

/* ───────────── F · where leads come from ───────────── */

const SOURCE_COLOR = { site: "var(--a1)", whatsapp: "var(--a2)", referral: "var(--a3)", social: "var(--warn)", call: "var(--faint)" }

function sourcesTile(c) {
  const { ins } = c
  const list = ins.sources ?? []
  const count = list.reduce((a, p) => a + p.count, 0)
  if (!count) return tile("w4", "مصادر الطلبات", expandLink("#/c/leads", "فتح الطلبات"), head("مصادر الطلبات"), quiet("هتشوف هنا العملاء بيوصلولك منين مع أول طلبات."))
  const segs = list.map((p) => ({ key: p.source, value: (p.count / count) * 100, color: SOURCE_COLOR[p.source] ?? "var(--muted)", label: labels.source[p.source] ?? p.source, text: `${Math.round((p.count / count) * 100)}%` }))
  const d = donut(segs, { top: fmtNum(count), bottom: count >= 3 && count <= 10 ? "طلبات" : "طلب" })
  const marks = [...d.ring.querySelectorAll(".donut__seg")]
  const focus = (key) => marks.forEach((m) => m.classList.toggle("is-dim", Boolean(key) && m.getAttribute("data-seg") !== key))
  const rows = list.map((p, i) => {
    const swatch = h("i", { class: "pay__sw", "aria-hidden": "true" })
    vars(swatch, { "--c": segs[i].color })
    const row = h("div", { class: "pay__row", "data-seg": p.source },
      swatch, h("span", { class: "pay__n", text: segs[i].label }), h("span", { class: "tiny muted num", text: leadsText(p.count) }), h("b", { class: "num", text: segs[i].text }))
    row.addEventListener("mouseenter", () => focus(p.source))
    row.addEventListener("mouseleave", () => focus(null))
    return row
  })
  const prev = ins.revenue?.month?.prevLeads ?? 0
  return tile("w4", "مصادر الطلبات", expandLink("#/c/leads", "فتح الطلبات"),
    head("مصادر الطلبات", { side: [chip("آخر 28 يوم", "outline")] }),
    h("div", { class: "row pay__top" },
      d.ring,
      h("div", { class: "stack" }, h("span", { class: "upcase", text: "إجمالي آخر 28 يوم" }), heroAmount(count, { cls: "hero--sm", unit: "" }), h("span", { class: "tiny muted", text: `قبلها ${leadsText(prev)}` }))),
    h("div", { class: "pay__rows" }, rows))
}

/* ───────────── G · most requested services ───────────── */

function topTile(c) {
  const { ins, data } = c
  const top = ins.topServices ?? []
  const most = Math.max(1, ...top.map((p) => p.count))
  const cards = top.map((p, i) => {
    const bar = h("div", { class: "stockbar" }, h("i"))
    vars(bar, { "--p": `${Math.max(4, Math.round((p.count / most) * 100))}%` })
    return h("a", { class: "pcard", href: `#/c/services/${p.id}` },
      h("div", { class: "pcard__top" }, productOrb(p.name, p.image ? uploadUrl(p.image) : null), h("span", { class: "pcard__flags" }, i === 0 ? h("span", { class: "tag-lime", text: "الأكثر طلبًا" }) : chip(`#${fmtNum(i + 1)}`, "outline"))),
      h("div", null, h("div", { class: "pcard__name", text: p.name }), p.nameEn ? h("div", { class: "tiny muted ltr", text: p.nameEn }) : null),
      h("div", { class: "between" }, h("span", { class: "tiny ltr", text: p.price }), h("span", { class: "tiny muted", text: leadsText(p.count) })),
      bar)
  })
  const active = data.counts?.services?.status?.active ?? 0
  return tile("w8", "الأكثر طلبًا", expandLink("#/c/services", "فتح الخدمات"),
    head("الأكثر طلبًا", { extra: h("span", { class: "tiny", text: "آخر 28 يوم" }), side: [h("a", { class: "link-quiet", href: "#/c/services" }, "كل الخدمات")] }),
    cards.length ? h("div", { class: "pcards" }, cards) : emptyState("لسه مفيش طلبات متحدد لها خدمة في آخر 28 يوم.", { ico: "box" }),
    h("div", { class: "between tile__foot" }, h("span", { class: "tiny muted", text: `${fmtNum(active)} خدمة متاحة` })))
}

/* ───────────── H · delivery dates ───────────── */

function deadlinesTile(c, cls) {
  const st = c.ins.deadlines
  const link = () => expandLink("#/c/projects", "فتح المشاريع")
  if (!st || st.total === 0) return tile(cls, "مواعيد التسليم", link(), head("مواعيد التسليم"), quiet("مفيش مشاريع شغّالة بموعد تسليم. اكتب الموعد في صفحة المشروع وهيظهر هنا."))
  const nearest = [...st.critical, ...st.low].slice(0, 4)
  return tile(cls, "مواعيد التسليم", link(),
    head("مواعيد التسليم"),
    severity([
      { label: "عاجل · 3 أيام أو أقل", count: st.critical.length, of: st.total, tone: "danger" },
      { label: "قريب · خلال أسبوعين", count: st.low.length, of: st.total, tone: "warn" },
      { label: "لسه بدري", count: st.ok, of: st.total, tone: "ok" },
    ]),
    nearest.length ? h("div", { class: "divider" }) : null,
    nearest.length
      ? h("div", { class: "stocklinks" }, nearest.map((p) => h("a", { class: "stocklinks__row", href: `#/c/projects/${p.id}` },
        h("span", { class: "stocklinks__t", text: p.title }), h("b", { class: `num stocklinks__n${p.left <= 3 ? " is-bad" : ""}`, text: p.left < 0 ? `متأخر ${fmtNum(-p.left)}` : fmtNum(p.left), title: leftText(p.left) }))))
      : h("p", { class: "tiny muted tile__note", text: "مفيش تسليم قريب." }),
    nearest.length ? h("p", { class: "tiny muted tile__note", text: "الرقم = الأيام المتبقية على التسليم." }) : null)
}

/* ───────────── I · 30 days of leads ───────────── */

function timelineTile(c) {
  const { ins } = c
  const days = ins.days
  if (!days || !days.length) return tile("w12", "نشاط الطلبات", null, head("نشاط الطلبات — 30 يوم"), quiet("بيانات الطلبات غير متاحة دلوقتي."))
  const tr = ins.trend ?? { pct: null, current: 0, previous: 0 }
  const verdict = tr.pct === null ? "مفيش فترة سابقة للمقارنة"
    : tr.pct >= 5 ? `الطلبات بتزيد ${ltr(`+${fmtNum(tr.pct)}%`)}`
      : tr.pct <= -5 ? `الطلبات بتقل ${ltr(`−${fmtNum(Math.abs(tr.pct))}%`)}`
        : "الطلبات ثابتة تقريبًا"
  const dotTone = tr.pct !== null && tr.pct <= -5 ? "tl__pill--down" : ""
  const describe = (d) => {
    const parts = Object.entries(d.status ?? {}).filter(([, n]) => n > 0).map(([s, n]) => `${fmtNum(n)} ${({ ...labels.leadStatus })[s] ?? s}`)
    return `${fmtDayMonth(d.date)} · ${d.count ? leadsText(d.count) : "مفيش طلبات"}${parts.length ? ` (${parts.join("، ")})` : ""}`
  }
  const key = (cls, text) => h("span", { class: "row tiny muted" }, h("i", { class: `legend-dot ${cls}` }), text)
  return tile("w12", "نشاط الطلبات خلال 30 يوم", expandLink("#/c/leads", "فتح الطلبات"),
    head("نشاط الطلبات — 30 يوم", { extra: h("span", { class: "tiny", text: "حجم النقطة = عدد الطلبات" }), side: [
      h("span", { class: `tl__pill ${dotTone}`.trim(), title: `آخر 15 يوم: ${leadsText(tr.current)} · الـ15 اللي قبلهم: ${leadsText(tr.previous)}` }, h("i"), verdict),
    ] }),
    timeline(days, { describe, labelFor: (d) => fmtDayMonth(d.date) }),
    h("div", { class: "row row--wrap tl__key" }, key("legend-dot--ok", "اتفاق"), key("legend-dot--info", "عرض سعر"), key("legend-dot--warn", "مفتوح"), key("legend-dot--danger", "لم يكتمل")))
}

/* ───────────── J · what is left before the studio desk is fully set up ───────────── */

function checklistTile(c) {
  const list = c.ins.checklist ?? []
  if (!list.length) return tile("w7 tile--invert", "قائمة التشغيل", null, head("قائمة التشغيل"), quiet("القائمة غير متاحة دلوقتي."))
  const done = list.filter((i) => i.done).length
  const pct = Math.round((done / list.length) * 100)
  const left = list.length - done
  const pctNode = h("span", { text: "0" })
  countTo(pctNode, pct)
  const bar = h("div", { class: "progress", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": pct, "aria-label": "تقدم قائمة التشغيل" }, h("i"))
  vars(bar, { "--p": "0%" })
  requestAnimationFrame(() => requestAnimationFrame(() => vars(bar, { "--p": `${pct}%` })))
  const item = (it) => {
    const mark = h("span", { class: "ci__mark" }, icon("check"))
    return it.href && !it.done ? h("a", { class: "ci", href: it.href }, mark, it.label) : h("div", { class: `ci${it.done ? " done" : ""}` }, mark, it.label)
  }
  return tile("w7 tile--invert", "قائمة التشغيل", expandLink("#/g/studio-settings", "فتح إعدادات الاستوديو"),
    head("قائمة التشغيل", { side: [h("span", { class: "tiny invert-muted", text: `${fmtNum(done)} من ${fmtNum(list.length)} خلصوا` })] }),
    h("div", { class: "between checklist__top" },
      h("span", { class: "hero hero--md" }, pctNode, h("span", { class: "dec", text: "%" })),
      h("span", { class: "tiny invert-muted", text: left === 0 ? "كل الخطوات خلصت." : left === 1 ? "باقي خطوة واحدة" : left === 2 ? "باقي خطوتين" : `باقي ${fmtNum(left)} ${left <= 10 ? "خطوات" : "خطوة"}` })),
    bar,
    h("div", { class: "checklist" }, list.map(item)))
}

/* ───────────── L · projects ───────────── */

function registryTile(c, cls) {
  const a = c.ins.registry ?? { total: 0, active: 0, weeks: [], latest: [] }
  const weeks = (a.weeks ?? []).map((w) => w.count)
  const late = (c.ins.deadlines?.critical ?? []).filter((p) => p.left < 0).length
  const link = expandLink("#/c/projects", "فتح المشاريع")
  if (!a.total) {
    return tile(cls, "المشاريع", link, head("المشاريع"), quiet("مفيش مشاريع مسجّلة لسه."), h("a", { class: "link-accent", href: "#/c/projects/new" }, "إضافة أول مشروع"))
  }
  const status = late > 0 ? chip(`${fmtNum(late)} متأخر`, "danger", { dot: true }) : a.paused > 0 ? chip(`${fmtNum(a.paused)} متوقف`, "warn", { dot: true }) : chip("كله تمام", "ok", { dot: true })
  return tile(cls, "المشاريع", link,
    head("المشاريع", { side: [status] }),
    h("div", { class: "row auth__top" }, h("span", { class: "hero hero--md" }, fmtNum(a.total)),
      h("span", { class: "stack tiny muted" }, h("span", { text: "مشروع مسجّل" }), h("span", { text: `${fmtNum(a.active)} شغّال · ${fmtNum(a.delivered)} اتسلّم` }))),
    micro(weeks, { max: Math.max(1, ...weeks) }),
    h("div", { class: "between auth__foot" }, h("span", { class: "tiny muted", text: "المشاريع المضافة في كل أسبوع · آخر 12 أسبوع" }), h("a", { class: "link-accent", href: "#/c/projects" }, "الكل")),
    h("div", { class: "divider" }),
    h("div", { class: "stack auth__list" }, a.latest.map((r) => h("a", { class: "between auth__row", href: `#/c/projects/${r.id}` },
      h("span", { class: "row" }, productOrb(r.title, null, { small: true }), h("span", { class: "tiny", text: r.title })),
      chip(labels.projectStatus[r.status] ?? r.status, PROJECT_TONE[r.status] ?? "")))))
}

/* ───────────── M · what the team did lately ───────────── */

const ACTIVITY = {
  login: "سجّل الدخول", "save-user": "حفظ بيانات مستخدم", "delete-user": "حذف مستخدم", "export-leads": "صدّر الطلبات",
  "lead-reply": "سجّل الرد على طلب", "lead-propose": "بعت عرض سعر", "lead-win": "سجّل اتفاق", "lead-lose": "قفل طلب لم يكتمل",
  "lead-reopen": "أعاد فتح طلب", "lead-update": "عدّل بيانات طلب", google_connect: "ربط جوجل", google_disconnect: "فصل ربط جوجل",
  login_password_ok: "كتب كلمة المرور وبانتظار الرمز", login_failed: "محاولة دخول بكلمة مرور خطأ", login_failed_unknown: "محاولة دخول بإيميل غير مسجّل",
  login_blocked: "محاولة دخول وقت القفل", login_2fa_failed: "رمز تحقق خطأ", account_locked: "الحساب اتقفل مؤقتًا",
  twofa_enabled: "فعّل التحقق بخطوتين", twofa_disabled: "وقف التحقق بخطوتين", twofa_reset: "صفّر التحقق بخطوتين لمستخدم",
  twofa_recovery_used: "دخل برمز استرداد", twofa_recovery_regenerated: "عمل رموز استرداد جديدة", twofa_reauth_failed: "تأكيد هوية خطأ",
}

function describeActivity(app, a) {
  const col = a.collection ? app.meta.collections[a.collection] : null
  let text = ACTIVITY[a.action]
  if (!text) {
    const noun = col?.label.singular ?? app.meta.globals[a.collection]?.label ?? a.collection ?? ""
    text = a.action === "create" ? `أضاف ${noun}` : a.action === "update" ? `عدّل ${noun}` : a.action === "delete" ? `حذف ${noun}` : a.action === "update-global" ? `عدّل ${noun}` : a.action
  }
  const href = a.docId && col && !col.special && a.action !== "delete" ? `#/c/${a.collection}/${a.docId}` : null
  return { who: a.user || "النظام", text, href }
}

function activityTile(c) {
  const { app, ins } = c
  const list = ins.activity ?? []
  const recent = list.filter((a) => Date.now() - Date.parse(a.at) < 864e5).length
  const nodes = []
  list.slice(0, 3).forEach((a, i) => {
    const d = describeActivity(app, a)
    if (i) nodes.push(h("span", { class: "act__link", "aria-hidden": "true" }))
    nodes.push(h("div", { class: "act__node" }, avatar(d.who, { size: "sm", soft: i > 0 }),
      h("span", { class: "act__t" }, h("b", { text: d.who }), h("span", null, `${d.text} · `, stamp(a.at, "")))))
  })
  return tile("w12", "آخر نشاط", null,
    head("آخر نشاط", { side: [h("button", { class: "btn btn--primary btn--sm", type: "button", onclick: () => openActivity(app, list) }, "عرض السجل", icon("chev"))] }),
    list.length
      ? h("div", { class: "act" }, h("div", { class: "act__track" }, nodes), chip(`${list.length >= 30 && recent >= 30 ? ltr("+30") : fmtNum(recent)} إجراء آخر 24 ساعة`, "outline"))
      : quiet("مفيش نشاط مسجّل لسه."))
}

function openActivity(app, list) {
  const m = modal({ title: "سجل النشاط" })
  m.box.classList.add("modal--wide")
  m.body.append(list.length
    ? h("div", { class: "alog" }, list.map((a) => {
      const d = describeActivity(app, a)
      return h(d.href ? "a" : "div", { class: "alog__row", href: d.href, onclick: d.href ? () => m.close() : null },
        avatar(d.who, { size: "sm" }),
        h("span", { class: "stack" }, h("b", { text: d.who }), h("span", { class: "tiny muted", text: d.text })),
        h("span", { class: "tiny muted", title: fmtDate(a.at), text: fmtRel(a.at) }))
    }))
    : h("p", { class: "tiny muted", text: "مفيش نشاط مسجّل." }))
  m.body.append(h("p", { class: "tiny muted tile__note", text: "آخر 30 إجراء. السجل الكامل محفوظ في قاعدة البيانات." }))
}

/* ───────────── content board (editors) ───────────── */

function planTile(c) {
  const plan = c.ins.content ?? { ready: 0, late: 0 }
  const [tone, title, text] = plan.late > 0 ? ["warn", `${fmtNum(plan.late)} محتوى عدّى ميعاده`, "انشره أو غيّر ميعاده في الخطة."]
    : plan.ready > 0 ? ["ok", `${fmtNum(plan.ready)} محتوى جاهز للنشر`, "انشره من المنصة وسجّل الرابط."]
      : ["ok", "الخطة ماشية في ميعادها", "جهّز اللي عليه الدور."]
  return tile("w5 tile--aurora", "حالة الخطة", null,
    head("حالة الخطة", { side: [chip(tone === "ok" ? "تمام" : "محتاجة انتباه", tone, { dot: true })] }),
    h("div", { class: "stack publish__body" }, h("b", { class: "publish__t", text: title }), h("span", { class: "tiny muted", text }),
      h("a", { class: "btn btn--primary", href: "#/c/posts" }, icon("pen"), "خطة المحتوى")))
}

function nextTile(c) {
  const next = c.ins.content?.next ?? []
  const field = c.app.meta.collections.posts?.fields.find((f) => f.name === "status")
  return tile("w5", "اللي عليه الدور", expandLink("#/c/posts", "فتح خطة المحتوى"), head("اللي عليه الدور"),
    next.length
      ? h("div", { class: "msgs" }, next.map((p) => h("a", { class: "msg", href: `#/c/posts/${p.id}` }, avatar(p.title, { size: "sm", soft: true }),
        h("span", { class: "stack" }, h("span", { class: "msg__t", text: p.title }), h("span", { class: "msg__s", text: fmtDayMonth(p.date) })), badge(p.status, optionLabel(field, p.status)))))
      : quiet("مفيش محتوى بميعاد جاي. حدد «موعد النشر» وهيظهر هنا."))
}

function recentTile(c) {
  const { app, data } = c
  const recent = data.recent ?? []
  return tile("w7", "آخر التعديلات", null,
    head("آخر التعديلات"),
    recent.length
      ? h("div", { class: "msgs recent" }, recent.map((r) => {
        const col = app.meta.collections[r.collection]
        const statusField = col?.fields.find((f) => f.name === "status")
        return h("a", { class: "msg", href: `#/c/${r.collection}/${r.id}` },
          avatar(r.title, { size: "sm", soft: true }),
          h("span", { class: "stack" }, h("span", { class: "msg__t", text: r.title || "بدون عنوان" }), h("span", { class: "msg__s", text: col?.label.singular ?? r.collection })),
          h("span", { class: "row" }, r.status ? badge(r.status, optionLabel(statusField, r.status)) : null, stamp(r.updatedAt)))
      }))
      : quiet("لسه مفيش تعديلات."))
}
