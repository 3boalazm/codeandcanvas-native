// Schema-driven form renderer. The schema comes from the API (?r=meta), so adding a field in
// server/php/admin/schema/collections.php is the only change needed to get a new input in the UI.
import { h, icon, modal, toast, fmtBytes } from "./dom.js"
import { api, uploadUrl } from "./api.js"
import { richTextControl } from "./richtext.js"
import { shortLabel } from "./ui.js"

const join = (base, name) => (base ? `${base}.${name}` : name)
const isFlat = (f) => f.type === "collapsible" || f.type === "tabs"
const LTR_RULES = new Set(["slug", "path", "url", "menu_url", "color", "registry_code", "registry_code_optional"])
const wantsLtr = (f) => f.type === "email" || (f.rules ?? []).some((r) => LTR_RULES.has(r)) || ["sku", "code", "slug", "url", "path", "phone", "titleEnglish", "priceText"].includes(f.name)

let uid = 0
const nextId = () => `f${++uid}`

/* ───────────── media picker (shared by upload fields and the media view) ───────────── */

export function isImage(mime) {
  return typeof mime === "string" && mime.startsWith("image/")
}

export function mediaThumb(item, className = "") {
  if (item?.path && isImage(item.mime)) return h("img", { class: className, src: uploadUrl(item.path), alt: item.title ?? "", loading: "lazy" })
  return h("div", { class: `media-file ${className}` }, (item?.mime ?? "").split("/")[1]?.toUpperCase() || "FILE")
}

export function pickMedia() {
  return new Promise((resolve) => {
    let picked = null
    const m = modal({ title: "اختيار ملف من الوسائط", onClose: () => resolve(picked) })
    const grid = h("div", { class: "media-grid" })
    const status = h("p", { class: "field__hint", text: "جارٍ التحميل…" })
    const input = h("input", { type: "file", accept: "image/jpeg,image/png,image/webp,image/gif,application/pdf", hidden: true })

    const render = async () => {
      try {
        const items = await api.options("media")
        grid.replaceChildren()
        status.textContent = items.length ? "" : "لا توجد ملفات بعد — ارفع أول ملف."
        for (const item of items) {
          grid.appendChild(h("button", { class: "media-item", type: "button", onclick: () => { picked = item; m.close() } },
            mediaThumb(item), h("span", { text: item.title || "(بدون وصف)" })))
        }
      } catch (e) {
        status.textContent = e.message
      }
    }
    input.addEventListener("change", async () => {
      const file = input.files?.[0]
      if (!file) return
      try {
        const alt = file.name.replace(/\.[^.]+$/, "").slice(0, 200) || "ملف"
        const created = await api.upload(file, alt)
        picked = { id: created.id, title: created.data.alt, path: created.data.path, mime: created.data.mime }
        m.close()
      } catch (e) {
        toast(e.message, "err")
      }
    })
    m.body.append(
      h("div", { class: "toolbar" },
        h("button", { class: "btn btn--primary", type: "button", onclick: () => input.click() }, icon("upload"), "رفع ملف جديد"), input),
      status, grid)
    render()
  })
}

/* ───────────── single field ───────────── */

function labelFor(field, forId) {
  return h("label", { for: forId }, field.label ?? field.name,
    field.required ? h("span", { class: "field__req", "aria-hidden": "true" }, "*") : null,
    field.internal ? h("span", { class: "tag" }, "داخلي — لا يُنشر") : null,
    field.readonly ? h("span", { class: "tag" }, "للقراءة فقط") : null)
}

function wrap(field, inner, { id, label = true, check = false } = {}) {
  const err = h("p", { class: "field__err", role: "alert", hidden: true })
  const hint = field.description ? h("p", { class: "field__hint", id: `${id}-hint`, text: field.description }) : null
  const root = h("div", { class: `field${check ? " field--check" : ""}` }, label ? labelFor(field, id) : null, inner, hint, err)
  return {
    root,
    showError(message) {
      root.classList.toggle("field--error", Boolean(message))
      err.hidden = !message
      err.textContent = message ?? ""
      const control = root.querySelector("input, select, textarea, [contenteditable]")
      if (control) control.setAttribute("aria-invalid", message ? "true" : "false")
    },
  }
}

function makeField(field, ctx, initial) {
  const type = field.type
  const id = nextId()
  const disabled = Boolean(field.readonly)
  const change = () => ctx.onDirty?.()
  const attach = (control, w, extra = {}) => ({ el: w.root, name: field.name, field, ...control, ...extra, showError: w.showError })

  if (type === "text" || type === "email" || type === "number" || type === "date") {
    const attrs = { id, class: wantsLtr(field) ? "ltr" : "", disabled, oninput: change, onchange: change }
    let input
    if (type === "number") {
      input = h("input", { ...attrs, type: "number", step: field.integer ? "1" : "any", min: field.min, max: field.max, inputmode: "decimal" })
    } else if (type === "date") {
      input = h("input", { ...attrs, type: field.dayOnly ? "date" : "datetime-local" })
    } else {
      input = h("input", { ...attrs, type: type === "email" ? "email" : "text", maxlength: field.max ?? 500, autocomplete: "off" })
    }
    const toInput = (v) => {
      if (v === null || v === undefined) return ""
      if (type === "date") return field.dayOnly ? String(v).slice(0, 10) : String(v).slice(0, 16)
      return String(v)
    }
    input.value = toInput(type === "date" && initial == null && field.default === "now" && ctx.creating ? new Date().toISOString() : initial)
    const w = wrap(field, input, { id })
    if (type === "date" && !field.dayOnly) w.root.insertBefore(h("p", { class: "field__hint", text: "بالتوقيت العالمي (UTC)." }), w.root.querySelector(".field__err"))
    return attach({
      get: () => {
        const v = input.value.trim()
        if (v === "") return null
        if (type === "number") return Number(v)
        if (type === "date" && !field.dayOnly) return v.length === 16 ? `${v}:00Z` : `${v}Z`
        return v
      },
      set: (v) => { input.value = toInput(v) },
    }, w)
  }

  if (type === "textarea") {
    const area = h("textarea", { id, disabled, rows: "4", maxlength: field.max ?? 20000, oninput: change })
    area.value = initial ?? ""
    return attach({ get: () => (area.value.trim() === "" ? null : area.value), set: (v) => { area.value = v ?? "" } }, wrap(field, area, { id }))
  }

  if (type === "select") {
    const select = h("select", { id, disabled, onchange: change })
    if (!field.required) select.appendChild(h("option", { value: "" }, "—"))
    for (const o of field.options ?? []) select.appendChild(h("option", { value: o.value }, shortLabel(o.label)))
    select.value = initial ?? field.default ?? ""
    if (select.value !== String(initial ?? field.default ?? "") && select.options.length) select.selectedIndex = 0
    return attach({ get: () => (select.value === "" ? null : select.value), set: (v) => { select.value = v ?? "" } }, wrap(field, select, { id }))
  }

  if (type === "checkbox") {
    const box = h("input", { id, type: "checkbox", disabled, onchange: change })
    box.checked = Boolean(initial)
    const w = wrap(field, null, { id, label: false, check: true })
    w.root.insertBefore(h("label", { for: id }, box, field.label ?? field.name), w.root.firstChild)
    return attach({ get: () => box.checked, set: (v) => { box.checked = Boolean(v) } }, w)
  }

  if (type === "relationship") {
    const select = h("select", { id, disabled, onchange: change }, h("option", { value: "" }, "جارٍ التحميل…"))
    let current = initial ?? null
    const fill = (items) => {
      select.replaceChildren(h("option", { value: "" }, "— اختر —"))
      for (const it of items) select.appendChild(h("option", { value: String(it.id) }, it.title || `#${it.id}`))
      select.value = current === null ? "" : String(current)
    }
    ctx.options(field.to).then(fill).catch(() => select.replaceChildren(h("option", { value: "" }, "تعذّر التحميل")))
    return attach({
      get: () => (select.value === "" ? null : Number(select.value)),
      set: (v) => { current = v ?? null; select.value = current === null ? "" : String(current) },
    }, wrap(field, select, { id }))
  }

  if (type === "upload") {
    let mediaId = initial ?? null
    const preview = h("div", { class: "upload-field" })
    const pickBtn = h("button", { class: "btn", type: "button", disabled, onclick: async () => {
      const item = await pickMedia()
      if (item) { mediaId = item.id; ctx.rememberMedia(item); draw(); change() }
    } }, "اختيار / رفع")
    const clearBtn = h("button", { class: "btn btn--link", type: "button", disabled, onclick: () => { mediaId = null; draw(); change() } }, "إزالة")
    const draw = async () => {
      preview.replaceChildren()
      if (mediaId !== null) {
        const item = await ctx.mediaById(mediaId)
        preview.append(item ? mediaThumb(item) : h("span", { class: "tag" }, `ملف #${mediaId}`), h("span", { text: item?.title ?? "" }), clearBtn)
      }
      preview.append(pickBtn)
    }
    draw()
    return attach({ get: () => mediaId, set: (v) => { mediaId = v ?? null; draw() } }, wrap(field, preview, { id, label: true }))
  }

  if (type === "richtext") {
    const rt = richTextControl({ value: initial ?? "", disabled, onChange: change })
    const w = wrap(field, rt.el, { id })
    w.root.querySelector("label")?.removeAttribute("for")
    return attach({ get: () => (rt.get() === "" ? null : rt.get()), set: (v) => rt.set(v ?? "") }, w)
  }

  if (type === "group") {
    const inner = makeContainer(field.fields, ctx, initial ?? {})
    const legend = h("legend", { text: field.label ?? field.name })
    const set = h("fieldset", { class: "group" }, legend, inner.el)
    if (field.description) set.insertBefore(h("p", { class: "field__hint", text: field.description }), inner.el)
    return { el: set, name: field.name, field, get: () => inner.get(), set: (v) => inner.set(v ?? {}), showError() {}, container: inner, kind: "group" }
  }

  if (type === "collapsible") {
    const inner = makeContainer(field.fields, ctx, initial ?? {})
    const details = h("details", { class: "collapse", open: field.open ? true : null },
      h("summary", { text: field.label ?? field.name }), h("div", { class: "collapse__body" }, inner.el))
    return { el: details, name: field.name, field, get: () => inner.get(), set: (v) => inner.set(v ?? {}), showError() {}, container: inner, kind: "flat", details }
  }

  if (type === "tabs") {
    const bar = h("div", { class: "tabs", role: "tablist" })
    const panels = []
    const inners = []
    const select = (index) => {
      panels.forEach((p, i) => { p.hidden = i !== index })
      ;[...bar.children].forEach((b, i) => b.setAttribute("aria-selected", String(i === index)))
    }
    field.tabs.forEach((tab, i) => {
      const inner = makeContainer(tab.fields, ctx, (initial ?? {})[tab.name] ?? {})
      inners.push({ tab, inner })
      panels.push(h("div", { role: "tabpanel", hidden: i !== 0 }, inner.el))
      bar.appendChild(h("button", { type: "button", role: "tab", "aria-selected": String(i === 0), onclick: () => select(i) }, tab.label ?? tab.name))
    })
    const root = h("div", null, bar, panels)
    return {
      el: root, name: field.name, field, kind: "tabs", inners, select,
      get: () => Object.fromEntries(inners.map(({ tab, inner }) => [tab.name, inner.get()])),
      set: (v) => inners.forEach(({ tab, inner }) => inner.set((v ?? {})[tab.name] ?? {})),
      showError() {},
    }
  }

  if (type === "array") {
    const rowsEl = h("div")
    const rows = []
    const empty = h("p", { class: "array__empty", text: "لا توجد عناصر." })
    const noun = field.itemLabel ?? "عنصر"
    const sync = () => {
      empty.hidden = rows.length > 0
      rows.forEach((r, i) => { r.title.textContent = `${noun} ${i + 1}`; r.up.disabled = i === 0; r.down.disabled = i === rows.length - 1 })
    }
    const addRow = (data, { dirty = true } = {}) => {
      const inner = makeContainer(field.fields, ctx, data ?? {})
      const title = h("span")
      const up = h("button", { class: "btn btn--small", type: "button", "aria-label": "أعلى", onclick: () => move(row, -1) }, icon("up"))
      const down = h("button", { class: "btn btn--small", type: "button", "aria-label": "أسفل", onclick: () => move(row, 1) }, icon("down"))
      const del = h("button", { class: "btn btn--small btn--danger", type: "button", "aria-label": "حذف", onclick: () => { rows.splice(rows.indexOf(row), 1); el.remove(); sync(); change() } }, icon("x"))
      const el = h("div", { class: "array__row" }, h("div", { class: "array__row-head" }, title, h("div", { class: "array__row-actions" }, up, down, del)), inner.el)
      const row = { el, inner, title, up, down }
      rows.push(row)
      rowsEl.appendChild(el)
      sync()
      if (dirty) change()
      return row
    }
    const move = (row, delta) => {
      const i = rows.indexOf(row)
      const j = i + delta
      if (j < 0 || j >= rows.length) return
      rows.splice(i, 1)
      rows.splice(j, 0, row)
      rowsEl.replaceChildren(...rows.map((r) => r.el))
      sync()
      change()
    }
    for (const item of initial ?? []) addRow(item, { dirty: false })
    if (!rows.length && field.required) addRow({}, { dirty: false })
    const add = h("button", { class: "btn", type: "button", disabled, onclick: () => addRow({}) }, icon("plus"), `إضافة ${noun}`)
    const w = wrap(field, h("div", null, empty, rowsEl, add), { id, label: false })
    w.root.insertBefore(h("div", { class: "field__label" }, field.label ?? field.name, field.required ? h("span", { class: "field__req" }, "*") : null), w.root.firstChild)
    sync()
    return attach({
      get: () => rows.map((r) => r.inner.get()),
      set: (v) => { rows.splice(0).forEach((r) => r.el.remove()); (v ?? []).forEach((d) => addRow(d, { dirty: false })); sync() },
    }, w, { kind: "array", rows })
  }

  return { el: h("p", { class: "field__hint", text: `نوع الحقل غير مدعوم: ${type}` }), name: field.name, field, get: () => undefined, set() {}, showError() {} }
}

/* ───────────── container: an ordered list of fields producing one object ───────────── */

export function makeContainer(fields, ctx, data = {}) {
  const controls = []
  const el = h("div")
  for (const field of fields) {
    if (field.hidden) continue
    const flat = isFlat(field)
    const control = makeField(field, ctx, flat ? data : data[field.name])
    control.flat = flat
    controls.push(control)
    el.appendChild(control.el)
  }

  const api_ = {
    el,
    controls,
    get() {
      const out = {}
      for (const c of controls) {
        if (c.field.readonly) continue
        const v = c.get()
        if (c.flat) Object.assign(out, v)
        else if (v !== undefined) out[c.name] = v
      }
      return out
    },
    set(next) {
      for (const c of controls) c.set(c.flat ? next : next?.[c.name])
    },
    /** errors: { "a.b.0.c": "message" }; base: dotted prefix of this container. */
    setErrors(errors, base = "") {
      let first = null
      for (const c of controls) {
        const path = join(base, c.name)
        if (c.kind === "tabs") {
          c.inners.forEach(({ tab, inner }, i) => {
            const hit = inner.setErrors(errors, join(base, tab.name))
            if (hit && !first) { first = hit; c.select(i) }
          })
        } else if (c.flat) {
          const hit = c.container.setErrors(errors, base)
          if (hit && !first) { first = hit; if (c.details) c.details.open = true }
        } else if (c.kind === "group") {
          const hit = c.container.setErrors(errors, path)
          if (hit && !first) first = hit
        } else if (c.kind === "array") {
          c.showError(errors[path])
          if (errors[path] && !first) first = c.el
          c.rows.forEach((row, i) => {
            const hit = row.inner.setErrors(errors, `${path}.${i}`)
            if (hit && !first) first = hit
          })
        } else {
          c.showError(errors[path])
          if (errors[path] && !first) first = c.el
        }
      }
      return first
    },
  }
  return api_
}

/** Split top-level fields into the main column and the sidebar (fields flagged `sidebar`). */
export function splitFields(fields) {
  return {
    main: fields.filter((f) => !f.sidebar),
    side: fields.filter((f) => f.sidebar),
  }
}

/** Shared per-session helpers handed to every control. */
export function createContext({ onDirty } = {}) {
  const optionCache = new Map()
  const mediaCache = new Map()
  return {
    onDirty,
    options(collection) {
      if (!optionCache.has(collection)) {
        optionCache.set(collection, api.options(collection).catch((e) => { optionCache.delete(collection); throw e }))
      }
      return optionCache.get(collection)
    },
    rememberMedia(item) { mediaCache.set(item.id, item) },
    async mediaById(id) {
      if (mediaCache.has(id)) return mediaCache.get(id)
      try {
        const items = await this.options("media")
        for (const it of items) mediaCache.set(it.id, it)
      } catch { /* leave empty */ }
      return mediaCache.get(id) ?? null
    },
  }
}

export { fmtBytes }
