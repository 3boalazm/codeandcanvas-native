// Screens. Each view function receives the shared `app` object and returns a DOM node (or a promise of one).
// The dashboard lives in dashboard.js and the lead screens in leads.js; everything schema-driven is here.
import { h, icon, mount, toast, modal, confirmDialog, fmtDate, fmtDay, fmtNum, fmtMoney, fmtBytes, fmtRel, setCurrency } from "./dom.js"
import { api, ApiError, uploadUrl } from "./api.js"
import { makeContainer, splitFields, createContext, mediaThumb, isImage } from "./fields.js"
import { leadDetailView } from "./leads.js"
import { codeInput } from "./twofa.js"
import { badge, optionLabel, shortLabel, pageHead, loading, errorBox, emptyState, avatar, chip, searchField, statusPills, pagerPill } from "./ui.js"

const MONEY = new Set(["value", "paid", "monthlyGoal"])
const fieldMap = (cfg) => Object.fromEntries((cfg.fields ?? []).map((f) => [f.name, f]))

function renderCell(col, doc, cfg, relations) {
  if (col === "updatedAt" || col === "createdAt") return fmtDate(doc[col])
  const field = fieldMap(cfg)[col]
  const value = col === "status" ? (doc.status ?? doc.data.status) : doc.data[col]
  if (value === null || value === undefined || value === "") return "—"
  if (!field) return String(value)
  switch (field.type) {
    case "select": return col === "status" ? badge(value, optionLabel(field, value)) : optionLabel(field, value)
    case "relationship": return relations?.[field.to]?.[String(value)] ?? `#${value}`
    case "number": return col === "size" ? fmtBytes(value) : MONEY.has(col) ? fmtMoney(value) : fmtNum(value)
    case "date": return field.dayOnly ? fmtDay(value) : fmtDate(value)
    case "checkbox": return value ? "✓" : "—"
    case "upload": return "✓"
    default: if (field.ltr) return h("bdi", { dir: "ltr", text: String(value) })
      return String(value).length > 90 ? `${String(value).slice(0, 90)}…` : String(value)
  }
}

/* ───────────── auth ───────────── */

export function loginView(app, { setup = false, codeStep = false } = {}) {
  if (codeStep && !setup) return authShell("لوحة التحكم", codeForm(app))
  const error = h("p", { class: "field__err", role: "alert", hidden: true })
  const email = h("input", { id: "lg-email", type: "email", class: "ltr", autocomplete: "username", required: true })
  const password = h("input", { id: "lg-pass", type: "password", class: "ltr", autocomplete: setup ? "new-password" : "current-password", required: true })
  const token = setup ? h("input", { id: "lg-token", type: "password", class: "ltr", autocomplete: "off", required: true }) : null
  const name = setup ? h("input", { id: "lg-name", type: "text", autocomplete: "name" }) : null
  const submit = h("button", { class: "btn btn--primary", type: "submit" }, setup ? "إنشاء حساب المدير" : "تسجيل الدخول")
  const field = (id, label, input, hint) => h("div", { class: "field" }, h("label", { for: id }, label), input, hint ? h("p", { class: "field__hint", text: hint }) : null)

  const form = h("form", { novalidate: true, onsubmit: async (event) => {
    event.preventDefault()
    error.hidden = true
    submit.disabled = true
    try {
      if (setup) {
        await api.setup({ token: token.value, email: email.value.trim(), name: name.value.trim(), password: password.value })
        toast("تم إنشاء المدير. سجّل الدخول الآن.")
        app.go("#/login")
        return
      }
      if (await app.login(email.value.trim(), password.value) === "code") {
        form.replaceWith(codeForm(app))   // the password was right and the account has two-factor on
        return
      }
    } catch (e) {
      error.textContent = e instanceof ApiError && e.errors && Object.values(e.errors)[0] ? Object.values(e.errors)[0] : e.message
      error.hidden = false
      if (!setup) password.value = ""
    } finally {
      submit.disabled = false
    }
  } },
  setup ? setupRequest() : null,
  setup ? field("lg-token", "كود الإعداد", token) : null,
  setup ? field("lg-name", "الاسم", name) : null,
  field("lg-email", "البريد الإلكتروني", email),
  field("lg-pass", "كلمة المرور", password, setup ? "12 حرفًا على الأقل." : null),
  error, submit)

  return authShell(setup ? "إعداد أول مدير" : "لوحة التحكم", form)
}

/** The first account needs a code that only reaches the studio inbox and the server's private folder. */
function setupRequest() {
  const note = h("p", { class: "field__hint", role: "status", text: "أول خطوة: اطلب كود الإعداد. هيوصل على إيميل الاستوديو." })
  const btn = h("button", { class: "btn btn--glass btn--block", type: "button", onclick: async () => {
    btn.disabled = true
    try {
      const { sent } = await api.requestSetup()
      note.replaceChildren(sent ? "الكود اتبعت على info@codeandcanvas.net و contact@codeandcanvas.net، وصالح ساعة. لو ما وصلش هتلاقيه في hPanel، File Manager، الملف " : "الإيميل ما اتبعتش. هتلاقي الكود في hPanel، File Manager، الملف ",
        h("code", { class: "ltr", text: "cc-data/admin/setup-code.txt" }))
    } catch (e) { note.textContent = e.message } finally { btn.disabled = false }
  } }, icon("mail"), "ابعتلي كود الإعداد")
  return h("div", { class: "field" }, btn, note)
}

const authShell = (subtitle, form) => h("div", { class: "auth" }, h("div", { class: "auth__box" },
  h("div", { class: "auth__logo" },
    h("span", { class: "brand__mark", "aria-hidden": "true" }, h("span", { class: "brand__glyph" })),
    "Code & Canvas", h("small", { text: subtitle })),
  form))

/** Second step of the sign-in: the six-digit app code, or one of the recovery codes. */
function codeForm(app) {
  let recovery = false
  const error = h("p", { class: "field__err", role: "alert", hidden: true })
  const label = h("label", { for: "lg-code" })
  const hint = h("p", { class: "field__hint" })
  const holder = h("div", { class: "field" })
  const submit = h("button", { class: "btn btn--primary", type: "submit" }, "تأكيد")
  const swap = h("button", { class: "linklike", type: "button" })
  let code
  const paint = () => {
    code = codeInput("lg-code", { recovery })
    label.textContent = recovery ? "رمز الاسترداد" : "رمز التحقق"
    hint.textContent = recovery ? "واحد من الرموز العشرة اللي حفظتها وقت التفعيل. كل رمز بيشتغل مرة واحدة." : "افتح تطبيق المصادقة على موبايلك واكتب الرمز المكوّن من 6 أرقام."
    swap.textContent = recovery ? "استخدم رمز التطبيق" : "الموبايل مش معاك؟ استخدم رمز استرداد"
    holder.replaceChildren(label, code, hint)
    queueMicrotask(() => code.focus())
  }
  swap.addEventListener("click", () => { recovery = !recovery; error.hidden = true; paint() })
  paint()
  const back = async () => {
    try { await api.logout() } catch { /* nothing to sign out of */ }
    history.replaceState(null, "", "#/login")
    location.reload()
  }
  return h("form", { novalidate: true, onsubmit: async (event) => {
    event.preventDefault()
    error.hidden = true
    submit.disabled = true
    try {
      await app.login2fa(code.value)
    } catch (e) {
      error.textContent = e.message
      error.hidden = false
      code.value = ""
      code.focus()
      // locked, or the five-minute window after the password ran out: the password step has to be done again
      if (e.code === "locked" || e.code === "twofa_expired") { submit.disabled = true; swap.hidden = true; code.disabled = true; return }
    } finally {
      if (!code.disabled) submit.disabled = false
    }
  } },
  holder, error, submit,
  h("p", { class: "field__hint" }, swap),
  h("p", { class: "field__hint" }, h("button", { class: "linklike", type: "button", onclick: back }, "رجوع لتسجيل الدخول")))
}

/* ───────────── list (any schema-driven collection) ───────────── */

export function genericListView(app, slug) {
  const cfg = app.meta.collections[slug]
  if (!cfg) return h("div", { class: "notice notice--err", text: "قسم غير معروف." })
  const statusField = (cfg.fields ?? []).find((f) => f.name === "status" && f.type === "select")
  const state = { page: 1, q: "", status: "" }
  const body = h("div", { class: "list-body" })
  const counts = app.snapshot?.counts?.[slug]
  let token = 0

  const reload = (resetPage = true) => { if (resetPage) state.page = 1; load() }
  const search = searchField({ placeholder: `بحث في ${cfg.label.plural}…`, label: `بحث في ${cfg.label.plural}`, onInput: (v) => { state.q = v; reload() } })

  let filter = null
  if (statusField && statusField.options.length <= 5) {
    const items = [{ value: "", label: "الكل", count: counts?.total }, ...statusField.options.map((o) => ({ value: o.value, label: shortLabel(o.label), count: counts?.status?.[o.value] ?? 0 }))]
    filter = statusPills(items, { value: "", label: "تصفية بالحالة", onChange: (v) => { state.status = v; reload() } }).el
  } else if (statusField) {
    filter = h("select", { "aria-label": "تصفية بالحالة", onchange: (e) => { state.status = e.target.value; reload() } },
      h("option", { value: "" }, "كل الحالات"), statusField.options.map((o) => h("option", { value: o.value }, shortLabel(o.label))))
  }

  async function load() {
    const mine = ++token
    body.classList.add("is-loading")
    if (!body.firstChild) body.replaceChildren(loading())
    try {
      const res = await api.list(slug, { page: state.page, q: state.q, status: state.status })
      if (mine !== token) return
      state.page = res.page
      body.replaceChildren(table(res), res.total ? pagerPill(res, (p) => { state.page = p; load() }, "عنصر") : "")
    } catch (e) {
      if (mine === token) body.replaceChildren(errorBox(e))
    } finally {
      if (mine === token) body.classList.remove("is-loading")
    }
  }

  function table(res) {
    if (!res.docs.length) {
      const filtered = state.q || state.status
      return emptyState(filtered ? "مفيش نتايج بتطابق البحث." : `لسه مفيش ${cfg.label.plural}.`, {
        ico: cfg.icon ?? "file",
        action: !filtered && !cfg.noCreate ? h("a", { class: "btn btn--primary btn--sm", href: `#/c/${slug}/new` }, icon("plus"), `إضافة ${cfg.label.singular}`) : null,
      })
    }
    const cols = cfg.columns
    const labelOf = (col) => (col === "updatedAt" ? "آخر تعديل" : col === "createdAt" ? "تاريخ الإنشاء" : fieldMap(cfg)[col]?.label ?? col)
    return h("div", { class: "table-wrap" }, h("table", { class: "tbl" },
      h("thead", null, h("tr", null, cols.map((c) => h("th", { scope: "col", text: labelOf(c).replace(/\s*\(.*\)$/, "") })))),
      h("tbody", null, res.docs.map((doc) => h("tr", null, cols.map((col, i) => {
        const content = renderCell(col, doc, cfg, res.relations)
        if (i !== 0) return h("td", { class: typeof content === "string" && /^[\d.,\s]+/.test(content) ? "num" : "", "data-label": labelOf(col).replace(/\s*\(.*\)$/, "") }, content)
        return h("td", null, h("div", { class: "cell-main" },
          h("a", { class: "row-title", href: `#/c/${slug}/${doc.id}` }, content === "—" ? `#${doc.id}` : content),
          h("div", { class: "row-actions" },
            h("a", { href: `#/c/${slug}/${doc.id}`, text: "تعديل" }),
            h("button", { class: "danger", type: "button", onclick: () => removeDoc(doc) }, "حذف"))))
      }))))))
  }

  async function removeDoc(doc) {
    if (!(await confirmDialog(`حذف «${doc.title || `#${doc.id}`}» نهائيًا؟ لا يمكن التراجع.`, { confirmLabel: "حذف", danger: true }))) return
    try {
      await api.remove(slug, doc.id)
      toast("تم الحذف.")
      load()
      app.reloadSnapshot(true)
    } catch (e) { toast(e.message, "err") }
  }

  load()
  return h("div", { class: "list-view" },
    h("div", { class: "screenhead" },
      h("div", null, h("h1", { text: cfg.label.plural }), cfg.description ? h("p", { text: cfg.description }) : null),
      cfg.noCreate ? null : h("div", { class: "toolbar" }, h("a", { class: "btn btn--primary", href: `#/c/${slug}/new` }, icon("plus"), `إضافة ${cfg.label.singular}`))),
    h("div", { class: "tile list-view__filters" }, filter, h("div", { class: "toolbar" }, search.el)),
    body)
}

/* ───────────── edit (collections and globals) ───────────── */

function previewUrl(template, when, status, data) {
  if (!template) return null
  if (when?.status && when.status !== status) return null
  const url = template.replace(/\{(\w+)\}/g, (_, key) => encodeURIComponent(data?.[key] ?? ""))
  return /\{|\/\//.test(url.replace(/^\//, "")) || url.includes("%7B") ? null : url
}

function editorView(app, { kind, slug, cfg, id }) {
  const creating = kind === "collection" && id === null
  const root = h("div", { class: "editor" }, loading())
  let dirty = false
  let docId = id
  let form
  let sideForm
  let paintSave = () => {}

  // Leaving with unsaved edits asks first. The router hands us what to do if the answer is yes.
  app.guard = (proceed) => {
    if (!dirty) return true
    confirmDialog("عندك تعديلات لم تُحفظ. تغادر الصفحة؟", { confirmLabel: "اترك الصفحة", danger: true }).then((ok) => {
      if (!ok) return
      dirty = false
      app.guard = null
      proceed?.()
    })
    return false
  }
  const markDirty = () => { if (!dirty) { dirty = true; paintSave() } }
  const beforeUnload = (event) => { if (dirty) { event.preventDefault(); event.returnValue = "" } }
  window.addEventListener("beforeunload", beforeUnload)
  app.onLeave = () => window.removeEventListener("beforeunload", beforeUnload)

  const title = kind === "global" ? cfg.label : creating ? `إضافة ${cfg.label.singular}` : `تعديل ${cfg.label.singular}`
  ;(async () => {
    let doc = { data: {}, status: null }
    try {
      if (kind === "global") doc = await api.getGlobal(slug)
      else if (!creating) doc = await api.doc(slug, id)
    } catch (e) {
      mount(root, pageHead(typeof title === "string" ? title : ""), errorBox(e))
      return
    }
    const ctx = createContext({ onDirty: markDirty })
    ctx.creating = creating
    const { main, side } = splitFields(cfg.fields)
    const data = doc.data ?? {}
    form = makeContainer(main, ctx, data)
    sideForm = makeContainer(side, ctx, data)

    const saveBtn = h("button", { class: "btn btn--primary btn--block", type: "submit" }, icon("check"), creating ? "حفظ" : kind === "global" ? "حفظ التغييرات" : "تحديث")
    const savebar = h("div", { class: "savebar", role: "status", "data-dirty": "false" }, h("i"), h("span"))
    const meta = h("dl", { class: "kv" })
    const preview = h("span")
    const delBtn = !creating && kind === "collection" ? h("button", { class: "btn btn--danger btn--sm", type: "button", onclick: onDelete }, icon("trash"), "حذف") : null
    let savedAt = null
    paintSave = () => {
      savebar.dataset.dirty = String(dirty)
      savebar.lastChild.textContent = dirty ? "فيه تعديلات لم تُحفظ" : savedAt ? `اتحفظ ${fmtRel(savedAt)}` : creating ? "لم يُحفظ بعد" : "كل التعديلات محفوظة"
    }
    const redraw = (d) => {
      meta.replaceChildren(
        ...(d.createdAt ? [h("dt", { text: "أُنشئ" }), h("dd", { text: fmtDate(d.createdAt) })] : []),
        ...(d.updatedAt ? [h("dt", { text: "آخر تعديل" }), h("dd", { text: fmtDate(d.updatedAt) })] : []))
      const status = d.status ?? d.data?.status
      const url = previewUrl(cfg.preview, cfg.previewWhen, status, d.data)
      preview.replaceChildren(url ? h("a", { class: "btn btn--glass btn--sm", href: url, target: "_blank", rel: "noopener" }, icon("external"), "عرض في الموقع") : "")
    }
    redraw(doc)
    paintSave()

    async function onDelete() {
      if (!(await confirmDialog(`حذف «${doc.title || form.get()[cfg.titleField] || `#${docId}`}» نهائيًا؟`, { confirmLabel: "حذف", danger: true }))) return
      try {
        await api.remove(slug, docId)
        dirty = false
        toast("تم الحذف.")
        app.reloadSnapshot(true)
        app.go(`#/c/${slug}`)
      } catch (e) { toast(e.message, "err") }
    }

    const notice = h("div", { role: "alert" })
    const el = h("form", { novalidate: true, onsubmit: async (event) => {
      event.preventDefault()
      saveBtn.disabled = true
      notice.replaceChildren()
      form.setErrors({})
      sideForm.setErrors({})
      const payload = { ...form.get(), ...sideForm.get() }
      try {
        const saved = kind === "global" ? await api.saveGlobal(slug, payload) : await api.save(slug, docId, payload)
        doc = saved
        dirty = false
        savedAt = new Date().toISOString()
        redraw(saved)
        paintSave()
        toast("تم الحفظ.")
        if (slug === "studio-settings") setCurrency(saved.data?.currency)
        if (kind === "collection") app.reloadSnapshot(true)
        if (kind === "collection" && creating && saved.id) {
          docId = saved.id
          app.replace(`#/c/${slug}/${saved.id}`)
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 422) {
          const errors = e.errors ?? {}
          const first = form.setErrors(errors) ?? sideForm.setErrors(errors)
          sideForm.setErrors(errors)
          notice.replaceChildren(h("div", { class: "notice notice--err" }, e.message || "راجع الحقول المحددة بالأحمر."))
          first?.querySelector?.("input, select, textarea, [contenteditable]")?.focus?.()
          first?.scrollIntoView?.({ block: "center" })
        } else {
          toast(e.message, "err")
        }
      } finally {
        saveBtn.disabled = false
      }
    } },
    notice,
    h("div", { class: "edit-grid" },
      h("div", null, form.el),
      h("aside", { class: "edit-side" },
        h("section", { class: "card savecard" }, h("div", { class: "card__head", text: "الحفظ" }),
          h("div", { class: "card__body" }, savebar,
            h("div", { class: "toolbar" }, saveBtn, preview, delBtn),
            sideForm.el, meta)))))
    mount(root, pageHead(typeof title === "string" ? title : cfg.label.singular ?? "",
      kind === "collection" ? h("a", { class: "btn btn--glass btn--sm", href: `#/c/${slug}` }, `كل ${cfg.label.plural}`) : null),
    cfg.description ? h("p", { class: "page-desc", text: cfg.description }) : null, el)
  })()
  return root
}

export const collectionEditView = (app, slug, id) => {
  const cfg = app.meta.collections[slug]
  if (cfg?.view === "leads" && id !== null) return leadDetailView(app, id)
  return cfg ? editorView(app, { kind: "collection", slug, cfg, id }) : h("div", { class: "notice notice--err", text: "قسم غير معروف." })
}

export const globalEditView = (app, key) => {
  const cfg = app.meta.globals[key]
  if (!cfg) return h("div", { class: "notice notice--err", text: "إعداد غير معروف." })
  return editorView(app, { kind: "global", slug: key, cfg: { ...cfg, label: cfg.label }, id: null })
}

/* ───────────── media ───────────── */

export function mediaView(app) {
  const cfg = app.meta.collections.media
  const state = { page: 1, q: "" }
  let token = 0
  const grid = h("div", { class: "media-grid" })
  const holder = h("div")
  const input = h("input", { type: "file", multiple: true, accept: "image/jpeg,image/png,image/webp,image/gif,application/pdf", hidden: true })
  const zone = h("div", { class: "dropzone" },
    icon("upload"),
    h("p", null, "اسحب الملفات هنا أو ", h("button", { class: "btn btn--glass btn--sm", type: "button", onclick: () => input.click() }, "اختر ملفات")),
    h("p", { class: "field__hint", text: "JPG / PNG / WebP / GIF / PDF — حتى 8 م.ب للملف." }), input)
  const search = searchField({ placeholder: "بحث بالوصف…", label: "بحث في الوسائط", onInput: (v) => { state.q = v; state.page = 1; load() } })

  async function upload(files) {
    for (const file of files) {
      try {
        await api.upload(file, file.name.replace(/\.[^.]+$/, "").slice(0, 200) || "ملف")
        toast(`تم رفع ${file.name}`)
      } catch (e) {
        toast(`${file.name}: ${e.message}`, "err")
      }
    }
    state.page = 1
    load()
  }
  input.addEventListener("change", () => { upload([...input.files]); input.value = "" })
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("dropzone--over") })
  zone.addEventListener("dragleave", () => zone.classList.remove("dropzone--over"))
  zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("dropzone--over"); upload([...e.dataTransfer.files]) })

  async function load() {
    const mine = ++token
    if (!holder.firstChild) holder.replaceChildren(loading())
    try {
      const res = await api.list("media", { page: state.page, q: state.q })
      if (mine !== token) return
      state.page = res.page
      grid.replaceChildren(...res.docs.map((doc) => h("button", { class: "media-item", type: "button", onclick: () => details(doc) },
        mediaThumb({ path: doc.data.path, mime: doc.data.mime, title: doc.data.alt }), h("span", { text: doc.data.alt || doc.data.filename }))))
      holder.replaceChildren(res.docs.length ? grid : emptyState("لسه مفيش ملفات.", { ico: "image" }),
        res.total ? pagerPill(res, (p) => { state.page = p; load() }, "ملف") : "")
    } catch (e) { if (mine === token) holder.replaceChildren(errorBox(e)) }
  }

  function details(doc) {
    const m = modal({ title: "تفاصيل الملف" })
    const alt = h("input", { id: "md-alt", type: "text", value: doc.data.alt ?? "", maxlength: "300" })
    const err = h("p", { class: "field__err", role: "alert", hidden: true })
    const url = uploadUrl(doc.data.path)
    m.body.append(
      h("div", { class: "upload-field" }, isImage(doc.data.mime) ? h("img", { src: url, alt: doc.data.alt ?? "", class: "thumb thumb--lg", loading: "lazy" }) : null),
      h("dl", { class: "kv" },
        h("dt", { text: "الرابط" }), h("dd", null, h("a", { class: "ltr", href: url, target: "_blank", rel: "noopener", text: url })),
        h("dt", { text: "النوع" }), h("dd", { class: "ltr", text: doc.data.mime }),
        h("dt", { text: "الحجم" }), h("dd", { text: fmtBytes(doc.data.size) }),
        h("dt", { text: "الأبعاد" }), h("dd", { class: "ltr", text: doc.data.width ? `${doc.data.width}×${doc.data.height}` : "—" })),
      h("div", { class: "field" }, h("label", { for: "md-alt" }, "النص البديل (Alt)"), alt, err))
    m.foot.append(
      h("button", { class: "btn btn--primary", type: "button", onclick: async () => {
        try { await api.save("media", doc.id, { alt: alt.value }); toast("تم الحفظ."); m.close(); load() } catch (e) { err.textContent = e.errors?.alt ?? e.message; err.hidden = false }
      } }, "حفظ"),
      h("button", { class: "btn btn--danger", type: "button", onclick: async () => {
        if (!(await confirmDialog("حذف الملف نهائيًا؟ أي خدمة أو محتوى بيستخدمه هيفقد الصورة.", { confirmLabel: "حذف", danger: true }))) return
        try { await api.remove("media", doc.id); toast("تم الحذف."); m.close(); load() } catch (e) { toast(e.message, "err") }
      } }, "حذف"))
  }

  load()
  return h("div", { class: "media-view" },
    h("div", { class: "screenhead" }, h("div", null, h("h1", { text: cfg.label.plural }), cfg.description ? h("p", { text: cfg.description }) : null)),
    zone, h("div", { class: "tile list-view__filters" }, h("div", { class: "toolbar" }, search.el)), holder)
}

/* ───────────── users ───────────── */

export function usersView(app) {
  const holder = h("div")
  const ROLES = [["admin", "مدير"], ["editor", "محرر"]]

  async function load() {
    if (!holder.firstChild) holder.replaceChildren(loading())
    try {
      const users = await api.users()
      holder.replaceChildren(h("div", { class: "table-wrap" }, h("table", { class: "tbl" },
        h("thead", null, h("tr", null, ["المستخدم", "الصلاحية", "التحقق بخطوتين", "آخر دخول", ""].map((t) => h("th", { text: t })))),
        h("tbody", null, users.map((u) => h("tr", null,
          h("td", null, h("div", { class: "cust" }, avatar(u.name || u.email, { soft: true }),
            h("span", { class: "cust__t" }, h("span", { class: "cust__n", text: u.name || "—" }), h("span", { class: "cust__g ltr", text: u.email })))),
          h("td", { "data-label": "الصلاحية" }, chip(ROLES.find((r) => r[0] === u.role)?.[1] ?? u.role, u.role === "admin" ? "info" : "", { dot: true })),
          h("td", { "data-label": "التحقق بخطوتين" }, u.twoFactor ? chip("مفعّل", "ok", { dot: true }) : chip("غير مفعّل", "warn", { dot: true })),
          h("td", { "data-label": "آخر دخول", text: u.lastLoginAt ? fmtDate(u.lastLoginAt) : "—" }),
          h("td", null, h("div", { class: "row-actions" },
            h("button", { type: "button", onclick: () => edit(u) }, "تعديل"),
            u.twoFactor && u.id !== app.user.id ? h("button", { type: "button", onclick: () => resetTwofa(u) }, "تصفير التحقق") : null,
            u.id !== app.user.id ? h("button", { class: "danger", type: "button", onclick: () => remove(u) }, "حذف") : null))))))))
    } catch (e) { holder.replaceChildren(errorBox(e)) }
  }

  function edit(user) {
    const m = modal({ title: user ? "تعديل مستخدم" : "مستخدم جديد", small: true })
    const email = h("input", { id: "u-email", type: "email", class: "ltr", value: user?.email ?? "", autocomplete: "off" })
    const name = h("input", { id: "u-name", type: "text", value: user?.name ?? "" })
    const role = h("select", { id: "u-role" }, ROLES.map(([v, l]) => h("option", { value: v }, l)))
    role.value = user?.role ?? "editor"
    const pass = h("input", { id: "u-pass", type: "password", class: "ltr", autocomplete: "new-password" })
    const err = h("p", { class: "field__err", role: "alert", hidden: true })
    const f = (id, label, input, hint) => h("div", { class: "field" }, h("label", { for: id }, label), input, hint ? h("p", { class: "field__hint", text: hint }) : null)
    m.body.append(f("u-email", "البريد الإلكتروني", email), f("u-name", "الاسم", name), f("u-role", "الصلاحية", role),
      f("u-pass", "كلمة المرور", pass, user ? "اتركها فارغة لعدم التغيير. 12 حرفًا على الأقل." : "12 حرفًا على الأقل."), err)
    m.foot.append(h("button", { class: "btn btn--primary", type: "button", onclick: async () => {
      const body = { email: email.value.trim(), name: name.value.trim(), role: role.value }
      if (pass.value) body.password = pass.value
      try { await api.saveUser(user?.id ?? 0, body); toast("تم الحفظ."); m.close(); load() } catch (e) {
        err.textContent = Object.values(e.errors ?? {})[0] ?? e.message
        err.hidden = false
      }
    } }, "حفظ"), h("button", { class: "btn", type: "button", onclick: () => m.close() }, "إلغاء"))
  }

  // lost phone and no recovery codes left: the colleague signs in with the password and enrols again
  async function resetTwofa(user) {
    if (!(await confirmDialog(`تصفير التحقق بخطوتين للمستخدم ${user.email}؟ هيدخل بكلمة المرور فقط لحد ما يفعّله تاني.`, { confirmLabel: "تصفير", danger: true }))) return
    try { await api.resetUserTwofa(user.id); toast("تم التصفير."); load() } catch (e) { toast(e.message, "err") }
  }

  async function remove(user) {
    if (!(await confirmDialog(`حذف المستخدم ${user.email}؟`, { confirmLabel: "حذف", danger: true }))) return
    try { await api.removeUser(user.id); toast("تم الحذف."); load() } catch (e) { toast(e.message, "err") }
  }

  load()
  return h("div", { class: "users-view" },
    h("div", { class: "screenhead" },
      h("div", null, h("h1", { text: "المستخدمون" }), h("p", { text: "المدير يدير كل شيء. المحرر يشوف المحتوى والخدمات بس، من غير الطلبات أو العملاء أو المستخدمين." })),
      h("div", { class: "toolbar" }, h("button", { class: "btn btn--primary", type: "button", onclick: () => edit(null) }, icon("plus"), "مستخدم جديد"))),
    holder)
}
