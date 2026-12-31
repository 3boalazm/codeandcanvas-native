// Leads: the list (rows as soft cards), the quick-view drawer and the full detail page.
// A lead never changes stage by editing a field. Every step goes through ?r=lead_action, so the server can check the
// transition and stamp the history and dates the dashboard measures. The three screens share one set of actions.
import { h, icon, mount, toast, modal, confirmDialog, fmtDate, fmtRel, fmtNum, fmtMoney, fmtDay, CURRENCY } from "./dom.js"
import { api } from "./api.js"
import { labels, chip, leadChip, sourceChip, avatar, money, productOrb, statusPills, searchField, pagerPill, pageHead, loading, errorBox, emptyState, waLink, openDrawer } from "./ui.js"

const ACTION_LABELS = {
  created: "وصل الطلب", reply: "تم الرد على العميل", propose: "اتبعت عرض السعر", win: "تم الاتفاق", lose: "الطلب لم يكتمل",
  reopen: "إعادة فتح الطلب", update: "تعديل بيانات الطلب", project: "اتفتح مشروع للطلب",
}
const OPEN = ["new", "qualified", "proposal"]

function stateOf(doc) {
  const d = doc.data ?? {}
  const st = doc.status ?? d.status ?? "new"
  return { d, st, open: OPEN.includes(st) }
}

/** Small prompt dialog (amount, reason…). Resolves with the trimmed text, or null when dismissed. */
function ask({ title, label, hint, multiline = false, number = false, confirmLabel = "حفظ", danger = false, value = "", maxlength = 60 }) {
  return new Promise((resolve) => {
    let settled = false
    const done = (v) => { if (!settled) { settled = true; resolve(v) } }
    const m = modal({ title, small: true, onClose: () => done(null) })
    const id = `ask-${Math.random().toString(36).slice(2, 8)}`
    const input = multiline ? h("textarea", { rows: 3, maxlength, id }, value)
      : h("input", { type: number ? "number" : "text", min: number ? 0 : null, step: number ? "any" : null, inputmode: number ? "decimal" : null, maxlength: number ? null : maxlength, id, value })
    const submit = () => {
      if (!input.checkValidity()) { input.reportValidity(); return }
      done(input.value.trim())
      m.close()
    }
    if (!multiline) input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); submit() } })
    m.body.append(h("div", { class: "field" }, h("label", { for: id, text: label }), input, hint ? h("p", { class: "field__hint", text: hint }) : null))
    m.foot.append(
      h("button", { class: `btn ${danger ? "btn--danger" : "btn--primary"}`, type: "button", onclick: submit }, confirmLabel),
      h("button", { class: "btn", type: "button", onclick: () => m.close() }, "رجوع"))
  })
}

/**
 * Every action the current stage allows. `prepare()` collects whatever the action needs and resolves with the request
 * body, or null when the person backs out.
 */
function actionsFor(doc) {
  const { d, st, open } = stateOf(doc)
  const out = []
  if (st === "new") out.push({ key: "reply", label: "تم الرد", ico: "check", ok: "اتسجّل الرد.", prepare: async () => ({ action: "reply" }) })
  if (st === "new" || st === "qualified") {
    out.push({
      key: "propose", label: "بعتّ عرض سعر", ico: "file", ok: "اتسجّل عرض السعر.",
      prepare: async () => {
        const value = await ask({ title: "تسجيل عرض السعر", label: `قيمة العرض (${CURRENCY})`, number: true, value: d.value ?? "", confirmLabel: "تسجيل العرض" })
        return value === null ? null : { action: "propose", value }
      },
    })
  }
  if (open) {
    out.push({
      key: "win", label: "تم الاتفاق", ico: "star", ok: "مبروك! الاتفاق اتسجّل.",
      prepare: async () => {
        const value = await ask({ title: "تسجيل الاتفاق", label: `قيمة الاتفاق (${CURRENCY})`, hint: "بتدخل في «الاتفاقات» على لوحة المتابعة بتاريخ النهارده.", number: true, value: d.value ?? "", confirmLabel: "تم الاتفاق" })
        return value === null ? null : { action: "win", value }
      },
    })
    out.push({
      key: "lose", label: "لم يكتمل", ico: "x", kind: "danger", ok: "الطلب اتقفل.",
      prepare: async () => {
        const note = await ask({ title: "الطلب لم يكتمل", label: "السبب (اختياري)", multiline: true, maxlength: 500, confirmLabel: "قفل الطلب", danger: true })
        return note === null ? null : { action: "lose", note }
      },
    })
  }
  if (st === "won") {
    out.push(d.project
      ? { key: "project", label: "فتح المشروع", ico: "briefcase", go: `#/c/projects/${d.project}` }
      : { key: "project", label: "افتح مشروع للطلب", ico: "briefcase", project: true })
  }
  if (!open) {
    out.push({
      key: "reopen", label: "إعادة فتح الطلب", ico: "refresh", ok: "الطلب رجع لقيد النقاش.",
      prepare: async () => ((await confirmDialog(st === "won" ? "إعادة فتح الطلب؟ الاتفاق هيتشال من أرقام اللوحة." : "إعادة فتح الطلب؟", { confirmLabel: "إعادة فتح" })) ? { action: "reopen" } : null),
    })
  }
  return out
}

const LEAD_BUTTON = { new: "reply", qualified: "propose", proposal: "win", won: "project", lost: "reopen" }

/** Collects what the action needs, sends it, tells the person what happened. Resolves with the updated lead, or null. */
async function perform(spec, id) {
  try {
    if (spec.go) { location.hash = spec.go; return null }
    if (spec.project) {
      const { projectId } = await api.leadProject(id)
      toast("اتفتح المشروع واتسجّل العميل.")
      location.hash = `#/c/projects/${projectId}`
      return null
    }
    const body = await spec.prepare()
    if (!body) return null
    const next = await api.leadAction(id, body)
    toast(spec.ok ?? "تم.")
    return next
  } catch (e) {
    toast(e.message, "err")
    return null
  }
}

/** One-click «تم الرد» used by the dashboard feed. */
export async function quickReply(app, id) {
  const next = await perform({ ok: "اتسجّل الرد.", prepare: async () => ({ action: "reply" }) }, id)
  if (next) app.reloadSnapshot(true)
  return Boolean(next)
}

/* ───────────── shared blocks ───────────── */

function stepper(s) {
  if (s.st === "lost") return h("div", { class: "callout callout--bad" }, "الطلب لم يكتمل", s.d.lostReason ? ` — ${s.d.lostReason}` : "")
  const steps = ["وصل الطلب", "نقاش", "عرض سعر", "اتفاق"]
  const at = { new: 1, qualified: 2, proposal: 3, won: 4 }[s.st] ?? 1
  return h("div", { class: "stepper", role: "img", "aria-label": `مرحلة الطلب: ${steps[at - 1]}` },
    steps.map((label, i) => {
      const n = i + 1
      const done = s.st === "won" ? true : n < at
      const active = s.st !== "won" && n === at
      return h("div", { class: `step${done ? " is-done" : ""}${active ? " is-active" : ""}` },
        h("span", { class: "step__dot" }, done ? icon("check") : fmtNum(n)), h("span", { class: "step__l", text: label }))
    }))
}

function serviceBlock(doc) {
  const s = doc.service
  const asked = doc.data.inquiry
  if (!s) return h("p", { class: "tiny muted", text: asked || "العميل ما حددش خدمة." })
  return h("div", { class: "card-soft lineitems" }, h("div", { class: "lineitem" },
    productOrb(s.name, null, { small: true }),
    h("span", { class: "lineitem__n" }, h("a", { href: `#/c/services/${s.id}`, text: s.name }), h("span", { class: "lineitem__q", text: s.code })),
    s.price ? h("span", { class: "lineitem__p" }, h("span", { class: "tiny muted ltr", text: s.price })) : null))
}

function contactButtons(d) {
  const phone = String(d.phone ?? "").trim()
  const wa = waLink(phone)
  return h("div", { class: "row row--wrap customer__acts" },
    phone ? h("a", { class: "btn btn--glass btn--sm", href: `tel:${phone}` }, icon("phone"), "اتصال") : null,
    wa ? h("a", { class: "btn btn--glass btn--sm", href: wa, target: "_blank", rel: "noopener" }, icon("chat"), "واتساب") : null,
    d.email ? h("a", { class: "btn btn--glass btn--sm", href: `mailto:${d.email}` }, icon("mail"), "إيميل") : null)
}

function customerBlock(d) {
  return h("div", { class: "card-soft customer" },
    h("div", { class: "row" }, avatar(d.name, { size: "lg", soft: true }),
      h("span", { class: "stack customer__who" },
        h("b", { text: d.name ?? "—" }),
        d.organization ? h("span", { class: "tiny muted", text: d.organization }) : null,
        d.phone ? h("span", { class: "tiny mono ltr", text: d.phone }) : null,
        d.email ? h("span", { class: "tiny mono ltr", text: d.email }) : null)),
    contactButtons(d))
}

const messageBlock = (d) => [
  d.message ? h("p", { class: "lead-message", dir: "auto", text: d.message }) : h("p", { class: "tiny muted", text: "مفيش رسالة مكتوبة." }),
  d.extra ? h("p", { class: "tiny muted lead-message", dir: "auto", text: d.extra }) : null,
]

const kv = (pairs) => h("dl", { class: "kv" }, pairs.filter(Boolean).flatMap(([k, v]) => [h("dt", { text: k }), h("dd", null, v)]))

const actionButton = (spec, run, { primary = false, block = false } = {}) =>
  h("button", {
    class: `btn${primary ? " btn--primary" : spec.kind === "danger" ? " btn--danger" : " btn--glass"}${block ? " btn--block" : ""}`,
    type: "button", onclick: () => run(spec),
  }, spec.ico ? icon(spec.ico) : null, spec.label)

/** Follow-up date, expected value and the private note, saved together. */
function followForm(doc, run) {
  const d = doc.data
  const id = (k) => `l-${k}-${doc.id}`
  const date = h("input", { type: "date", id: id("date"), value: d.followUpAt ?? "" })
  const value = h("input", { type: "number", id: id("value"), min: 0, step: "any", inputmode: "decimal", value: d.value ?? "" })
  const note = h("textarea", { id: id("note"), rows: 4, maxlength: 4000 }, d.internalNote ?? "")
  return h("form", { novalidate: true, onsubmit: (event) => {
    event.preventDefault()
    run({ ok: "تم حفظ البيانات.", prepare: async () => ({ action: "update", followUpAt: date.value, value: value.value, internalNote: note.value }) })
  } },
  h("div", { class: "field" }, h("label", { for: id("date"), text: "موعد المتابعة" }), date),
  h("div", { class: "field" }, h("label", { for: id("value"), text: `القيمة المتوقعة (${CURRENCY})` }), value),
  h("div", { class: "field" }, h("label", { for: id("note"), text: "ملاحظة داخلية (لا يراها العميل)" }), note),
  h("button", { class: "btn btn--primary btn--sm", type: "submit" }, "حفظ"))
}

/* ───────────── quick view (drawer) ───────────── */

export function openLeadDrawer(app, id, { onChange } = {}) {
  const shell = openDrawer({ label: "تفاصيل الطلب" })
  const { head, body, foot, drawer, close } = shell
  let doc = null
  let busy = false

  async function run(spec) {
    if (busy) return
    busy = true
    drawer.setAttribute("aria-busy", "true")
    const leaving = spec.go || spec.project
    const next = await perform(spec, id)
    busy = false
    drawer.removeAttribute("aria-busy")
    if (leaving && location.hash.startsWith("#/c/projects/")) { close(); app.reloadSnapshot(true); return }
    if (!next || shell.isClosed()) return
    doc = next
    paint()
    onChange?.()
    app.reloadSnapshot(true)
  }

  function paint() {
    const s = stateOf(doc)
    const d = s.d
    const specs = actionsFor(doc)
    head.replaceChildren(
      h("div", { class: "between" },
        h("h2", { class: "ltr", text: d.code ?? `#${id}` }),
        h("div", { class: "row" },
          h("a", { class: "icon-btn icon-btn--sm", href: `#/c/leads/${id}`, title: "فتح صفحة الطلب كاملة", "aria-label": "فتح صفحة الطلب كاملة", onclick: close }, icon("expand", "i-flip")),
          h("button", { class: "icon-btn icon-btn--sm", type: "button", "aria-label": "إغلاق", onclick: close }, icon("x")))),
      h("div", { class: "row row--wrap drawer__chips" }, leadChip(s.st), sourceChip(d.source), d.value ? chip(fmtMoney(d.value), "outline") : null, chip(`وصل ${fmtRel(doc.createdAt)}`, "outline", { title: fmtDate(doc.createdAt) })))
    const part = (title, ...nodes) => h("div", null, h("div", { class: "subhead", text: title }), ...nodes)
    mount(body,
      part("مرحلة الطلب", stepper(s)),
      part("العميل", customerBlock(d)),
      part("الخدمة", serviceBlock(doc)),
      part("الرسالة", h("div", { class: "card-soft" }, messageBlock(d))),
      part("المتابعة", h("div", { class: "card-soft" }, followForm(doc, run))))
    foot.replaceChildren(...specs.map((spec) => actionButton(spec, run, { primary: spec.key === LEAD_BUTTON[s.st] })))
    foot.querySelector(".btn--primary")?.classList.add("drawer__main")
  }

  api.doc("leads", id).then((loaded) => {
    if (shell.isClosed()) return
    doc = loaded
    paint()
    head.querySelector("button")?.focus()
  }).catch((e) => {
    if (shell.isClosed()) return
    body.replaceChildren(errorBox(e))
    head.replaceChildren(h("div", { class: "between" }, h("h2", { text: "الطلب" }), h("button", { class: "icon-btn icon-btn--sm", type: "button", "aria-label": "إغلاق", onclick: close }, icon("x"))))
  })
  return { close }
}

/* ───────────── list ───────────── */

const STATUS_ORDER = ["", "new", "qualified", "proposal", "won", "lost"]

function leadRow(doc, open) {
  const d = doc.data
  return h("button", { class: "orow", type: "button", onclick: () => open(doc.id), "aria-label": `فتح طلب ${d.name ?? doc.id}` },
    h("div", { class: "cust" }, avatar(d.name, { size: "sm", soft: true }),
      h("span", { class: "cust__t" }, h("span", { class: "cust__n", text: d.name ?? "—" }), h("span", { class: "cust__g", text: d.organization || d.email || d.phone || "" }))),
    h("div", { class: "c-code" }, h("span", { class: "code", text: d.code ?? `#${doc.id}` })),
    h("div", { class: "c-prod" }, h("span", { class: "row" },
      doc.service ? productOrb(doc.service.name, null, { small: true }) : null,
      h("span", { class: "tiny muted lead-service", text: doc.service?.name || d.inquiry || "غير محددة", title: doc.service?.name || d.inquiry }))),
    h("div", { class: "c-pay" }, sourceChip(d.source)),
    h("div", { class: "c-status" }, leadChip(doc.status)),
    h("div", { class: "c-amount" }, d.value ? money(d.value) : h("span", { class: "tiny muted", text: fmtRel(doc.createdAt) })),
    h("div", { class: "c-go orow__go" }, icon("chev")))
}

export function leadsListView(app, query = {}) {
  const state = { status: STATUS_ORDER.includes(String(query.status ?? "")) ? String(query.status ?? "") : "", q: String(query.q ?? ""), page: 1 }
  let token = 0

  const counts = () => app.snapshot?.counts?.leads ?? { total: app.snapshot ? 0 : undefined, status: {} }
  const countFor = (v) => (v ? counts().status?.[v] ?? 0 : counts().total)
  const pills = statusPills(STATUS_ORDER.map((v) => ({ value: v, label: v ? labels.leadStatus[v] : "الكل", count: countFor(v) })), {
    value: state.status, label: "تصفية الطلبات بالمرحلة",
    onChange: (v) => { state.status = v; state.page = 1; sync(); load() },
  })
  const search = searchField({
    placeholder: "ابحث بالاسم أو الجهة أو الموبايل أو الكود…", value: state.q, label: "البحث في الطلبات",
    onInput: (v) => { state.q = v; state.page = 1; sync(); load() },
  })
  const list = h("div", { class: "orders__list", "aria-label": "قائمة الطلبات" }, loading())
  const pager = h("div", { class: "orders__pager" })
  const sub = h("p", { class: "orders__sub" })

  function sync() {
    const qs = new URLSearchParams()
    if (state.status) qs.set("status", state.status)
    if (state.q) qs.set("q", state.q)
    const text = qs.toString()
    app.replace(`#/c/leads${text ? `?${text}` : ""}`)
  }

  function paintCounts() {
    const c = counts()
    pills.setCounts(Object.fromEntries(STATUS_ORDER.map((v) => [v, countFor(v) ?? 0])))
    const fresh = c.status?.new ?? 0
    sub.textContent = c.total === undefined ? "" : `${fmtNum(c.total)} طلب إجمالًا${fresh ? ` · ${fmtNum(fresh)} جديد بانتظار الرد` : ""}`
  }

  const open = (id) => openLeadDrawer(app, id, { onChange: () => { load(); app.reloadSnapshot(true).then(paintCounts) } })

  async function load() {
    const mine = ++token
    list.classList.add("is-loading")
    try {
      const res = await api.list("leads", { page: state.page, q: state.q, status: state.status, sort: "created" })
      if (mine !== token) return
      state.page = res.page
      list.replaceChildren(...(res.docs.length
        ? res.docs.map((doc) => leadRow(doc, open))
        : [emptyState(state.q || state.status ? "مفيش طلبات بتطابق الفلتر ده." : "لسه مفيش طلبات. أي حد يبعت من نموذج الموقع هيظهر هنا لوحده.", { ico: "inbox" })]))
      pager.replaceChildren(res.total ? pagerPill(res, (p) => { state.page = p; load(); list.scrollIntoView({ block: "start", behavior: "smooth" }) }, "طلب") : "")
    } catch (e) {
      if (mine === token) list.replaceChildren(errorBox(e))
    } finally {
      if (mine === token) list.classList.remove("is-loading")
    }
  }

  const root = h("div", { class: "orders" },
    h("div", { class: "screenhead" },
      h("div", null, h("h1", { text: "الطلبات" }), sub),
      h("div", { class: "toolbar" },
        h("a", { class: "btn btn--glass btn--sm", href: "#/c/leads/new" }, icon("plus"), "طلب جديد"),
        h("a", { class: "btn btn--glass btn--sm", href: api.leadsCsvUrl() }, icon("download"), "تصدير CSV"))),
    h("div", { class: "tile orders__filters" }, pills.el, h("div", { class: "toolbar" }, search.el)),
    h("div", { class: "tablebox tile" },
      h("div", { class: "thead", "aria-hidden": "true" }, ["العميل", "كود الطلب", "الخدمة", "المصدر", "المرحلة", "القيمة", ""].map((t) => h("span", { text: t }))),
      list),
    pager)

  paintCounts()
  app.reloadSnapshot().then(paintCounts)
  load()
  return root
}

/* ───────────── full page ───────────── */

export async function leadDetailView(app, id) {
  const root = h("div", { class: "order-page" })
  let doc = await api.doc("leads", id)
  let services = null
  let busy = false

  async function run(spec) {
    if (busy) return
    busy = true
    const next = await perform(spec, id)
    busy = false
    if (spec.project) app.reloadSnapshot(true)
    if (!next) return
    doc = next
    draw()
    app.reloadSnapshot(true)
  }

  /** Fixes a typo in the contact details or links the lead to a service. */
  async function editContact() {
    const d = doc.data
    try { services ??= await api.options("services") } catch (e) { toast(e.message, "err"); return }
    const m = modal({ title: "تعديل بيانات الطلب", small: true })
    const input = (key, label, type = "text", cls = "") => {
      const el = h("input", { id: `le-${key}`, type, class: cls, value: d[key] ?? "", autocomplete: "off" })
      m.body.append(h("div", { class: "field" }, h("label", { for: `le-${key}`, text: label }), el))
      return el
    }
    const name = input("name", "الاسم")
    const organization = input("organization", "الجهة / الشركة")
    const phone = input("phone", "الموبايل", "tel", "ltr")
    const email = input("email", "البريد الإلكتروني", "email", "ltr")
    const service = h("select", { id: "le-service" }, h("option", { value: "", text: "غير محددة" }), services.map((s) => h("option", { value: s.id, text: s.title, selected: s.id === d.service })))
    const err = h("p", { class: "field__err", role: "alert", hidden: true })
    m.body.append(h("div", { class: "field" }, h("label", { for: "le-service", text: "الخدمة" }), service), err)
    m.foot.append(h("button", { class: "btn btn--primary", type: "button", onclick: async () => {
      try {
        doc = await api.leadAction(id, { action: "update", name: name.value, organization: organization.value, phone: phone.value, email: email.value, service: service.value })
        m.close(); toast("تم الحفظ."); draw(); app.reloadSnapshot(true)
      } catch (e) { err.textContent = Object.values(e.errors ?? {})[0] ?? e.message; err.hidden = false }
    } }, "حفظ"), h("button", { class: "btn", type: "button", onclick: () => m.close() }, "إلغاء"))
  }

  async function remove() {
    if (!(await confirmDialog(`حذف طلب ${doc.data.name ?? doc.data.code} نهائيًا؟ بيتحذف كمان من سجل نموذج الموقع، ولا يمكن التراجع.`, { confirmLabel: "حذف", danger: true }))) return
    try { await api.remove("leads", id); toast("تم الحذف."); app.reloadSnapshot(true); app.go("#/c/leads") } catch (e) { toast(e.message, "err") }
  }

  function draw() {
    const s = stateOf(doc)
    const d = s.d
    const card = (title, ...body) => h("section", { class: "card" }, h("div", { class: "card__head", text: title }), h("div", { class: "card__body" }, ...body))
    const history = h("ol", { class: "timeline" }, (d.history ?? []).slice().reverse().map((e) => h("li", null,
      h("b", { text: ACTION_LABELS[e.action] ?? e.action }),
      h("span", { class: "muted", text: ` — ${fmtDate(e.at)}${e.by ? ` — ${e.by === "site" ? "من الموقع" : e.by}` : ""}` }),
      e.note ? h("p", { text: e.note }) : null)))

    mount(root,
      pageHead(`طلب ${d.name ?? d.code}`,
        h("a", { class: "btn btn--glass btn--sm no-print", href: "#/c/leads" }, "كل الطلبات"),
        h("button", { class: "btn btn--glass btn--sm no-print", type: "button", onclick: () => window.print() }, icon("file"), "طباعة")),
      h("div", { class: "order-badges" }, leadChip(s.st), sourceChip(d.source), h("span", { class: "tiny muted ltr", text: d.code }), h("span", { class: "tiny muted", text: `وصل ${fmtDate(doc.createdAt)}` })),
      h("div", { class: "edit-grid" },
        h("div", null,
          card("مرحلة الطلب", stepper(s)),
          card("الرسالة", messageBlock(d)),
          card("الخدمة", serviceBlock(doc)),
          card("بيانات العميل", customerBlock(d), h("p", { class: "no-print" }, h("button", { class: "btn btn--glass btn--sm", type: "button", onclick: editContact }, icon("pen"), "تعديل البيانات"))),
          card("سجل الطلب", history)),
        h("aside", { class: "edit-side" },
          card("الإجراءات", h("div", { class: "actions" }, actionsFor(doc).map((spec) => actionButton(spec, run, { block: true, primary: spec.key === LEAD_BUTTON[s.st] })))),
          card("المتابعة", followForm(doc, run)),
          card("بيانات الطلب", kv([
            ["القيمة", d.value ? fmtMoney(d.value) : "—"],
            d.respondedAt ? ["أول رد", fmtDate(d.respondedAt)] : null,
            d.wonAt ? ["تاريخ الاتفاق", fmtDay(d.wonAt)] : null,
            d.lang ? ["لغة العميل", d.lang === "en" ? "English" : "عربي"] : null,
            d.page ? ["الصفحة", h("span", { class: "ltr", text: d.page })] : null,
          ])),
          h("button", { class: "btn btn--danger btn--sm no-print", type: "button", onclick: remove }, icon("trash"), "حذف الطلب"))))
  }

  draw()
  return root
}
