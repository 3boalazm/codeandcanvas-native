// Ctrl/⌘+K quick switcher: jump to any screen, run an action, or find a lead / project / service by typing.
import { h, icon, fmtMoney } from "./dom.js"
import { api } from "./api.js"

const SEARCH = [
  { slug: "leads", adminOnly: true, ico: "inbox", hint: (d) => d.data.code ?? "طلب", label: (d) => d.data.name || `#${d.id}`, side: (d) => (d.data.value ? fmtMoney(d.data.value) : "") },
  { slug: "projects", adminOnly: true, ico: "briefcase", hint: () => "مشروع", label: (d) => d.title, side: (d) => (d.data.value ? fmtMoney(d.data.value) : "") },
  { slug: "clients", adminOnly: true, ico: "idcard", hint: () => "عميل", label: (d) => d.title, side: () => "" },
  { slug: "services", ico: "box", hint: (d) => d.data.code ?? "خدمة", label: (d) => d.data.titleArabic || d.title, side: () => "" },
  { slug: "posts", ico: "pen", hint: () => "محتوى", label: (d) => d.title, side: () => "" },
]

/** items: [{ label, hint, ico, hash }]   actions: [{ label, hint, ico, run }] */
export function openPalette(app, { items, actions }) {
  if (document.querySelector(".palette")) return
  const previouslyFocused = document.activeElement
  const input = h("input", { type: "text", placeholder: "اكتب للبحث: اسم عميل، كود طلب، مشروع، خدمة…", "aria-label": "بحث سريع", autocomplete: "off", role: "combobox", "aria-expanded": "true", "aria-controls": "palette-list" })
  const list = h("div", { class: "palette__list", id: "palette-list", role: "listbox" })
  const box = h("div", { class: "palette__box", role: "dialog", "aria-modal": "true", "aria-label": "بحث سريع" },
    h("div", { class: "palette__in" }, icon("search"), input, h("kbd", { text: "Esc" })), list,
    h("div", { class: "palette__foot" }, h("span", { text: "↑ ↓ للتنقل" }), h("span", { text: "↵ للفتح" }), h("span", { text: "Esc للإغلاق" })))
  const back = h("div", { class: "palette" }, box)

  let rows = []   // [{ node, run }]
  let active = 0
  let token = 0

  const close = () => {
    document.removeEventListener("keydown", onKey, true)
    back.remove()
    if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus()
  }
  const go = (row) => { close(); row.run() }
  const setActive = (i) => {
    if (!rows.length) return
    active = (i + rows.length) % rows.length
    rows.forEach((r, n) => {
      r.node.classList.toggle("is-active", n === active)
      r.node.setAttribute("aria-selected", String(n === active))
    })
    rows[active].node.scrollIntoView({ block: "nearest" })
  }
  const section = (title) => h("div", { class: "palette__sub", text: title })
  const entry = (spec) => {
    const node = h("button", { class: "palette__item", type: "button", role: "option", onclick: () => go(row) },
      icon(spec.ico ?? "file"), h("span", { text: spec.label }), spec.hint ? h("small", { text: spec.hint }) : null)
    const row = { node, run: spec.run ?? (() => { location.hash = spec.hash }) }
    node.addEventListener("mousemove", () => { const i = rows.indexOf(row); if (i !== active) setActive(i) })
    rows.push(row)
    return node
  }

  const draw = (groups) => {
    rows = []
    list.replaceChildren()
    for (const g of groups) {
      if (!g.entries.length) continue
      list.appendChild(section(g.title))
      for (const e of g.entries) list.appendChild(entry(e))
    }
    if (!rows.length) list.appendChild(h("div", { class: "palette__empty", text: "مفيش نتائج. جرّب كلمة تانية." }))
    setActive(0)
  }

  const match = (q, text) => String(text ?? "").toLowerCase().includes(q)

  async function update() {
    const q = input.value.trim().toLowerCase()
    const mine = ++token
    const local = [
      { title: "الانتقال", entries: items.filter((i) => !q || match(q, i.label)).slice(0, q ? 8 : 9) },
      { title: "إجراءات", entries: actions.filter((a) => !q || match(q, a.label)) },
    ]
    draw(local)
    if (q.length < 2) return
    const wanted = SEARCH.filter((s) => (!s.adminOnly || app.user.role === "admin") && app.meta.collections[s.slug])
    const results = await Promise.allSettled(wanted.map((s) => api.list(s.slug, { q: input.value.trim() })))
    if (mine !== token) return
    const found = []
    results.forEach((r, i) => {
      if (r.status !== "fulfilled" || !r.value.docs.length) return
      const s = wanted[i]
      found.push({
        title: app.meta.collections[s.slug].label.plural,
        entries: r.value.docs.slice(0, 4).map((d) => ({ label: s.label(d), hint: [s.hint(d), s.side(d)].filter(Boolean).join(" · "), ico: s.ico, hash: `#/c/${s.slug}/${d.id}` })),
      })
    })
    if (found.length) draw([...found, ...local])
  }

  function onKey(event) {
    if (event.key === "Escape") { event.stopPropagation(); close() }
    else if (event.key === "ArrowDown") { event.preventDefault(); setActive(active + 1) }
    else if (event.key === "ArrowUp") { event.preventDefault(); setActive(active - 1) }
    else if (event.key === "Enter" && rows[active]) { event.preventDefault(); go(rows[active]) }
    else if (event.key === "Tab") { event.preventDefault() }
  }

  let timer
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(update, 180) })
  back.addEventListener("mousedown", (e) => { if (e.target === back) close() })
  document.addEventListener("keydown", onKey, true)
  document.body.appendChild(back)
  update()
  input.focus()
}
