// Shell + router. Hash routing (#/c/projects/12) so the whole admin is plain static files under /admin/.
import { h, icon, mount, toast, fmtNum, setCurrency } from "./dom.js"
import { api, ApiError, setUnauthorizedHandler } from "./api.js"
import { loginView, collectionEditView, globalEditView, mediaView, usersView, genericListView } from "./views.js"
import { dashboardView } from "./dashboard.js"
import { googleView } from "./google.js"
import { leadsListView } from "./leads.js"
import { openPalette } from "./palette.js"
import { hydrateLabels, placeIndicator, avatar } from "./ui.js"
import { twoFactorDialog, enrolPanel } from "./twofa.js"

const rootEl = document.getElementById("root")
const html = document.documentElement

/* ───────────── per-browser preferences (theme, accent, collapsed rail) ───────────── */

const pref = {
  get(key) { try { return localStorage.getItem(`cc-admin-${key}`) } catch { return null } },
  set(key, value) { try { localStorage.setItem(`cc-admin-${key}`, value) } catch { /* private window: keep it for this tab only */ } },
}
const ACCENTS = [["nile", "نيل"], ["canvas", "كانفاس"], ["amber", "عنبر"], ["emerald", "زمرد"]]

function applyTheme(theme) {
  html.dataset.theme = theme === "dark" ? "dark" : "light"
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#050f1b" : "#e7eaed")
}
function applyAccent(accent) {
  if (accent && accent !== "nile") html.dataset.accent = accent
  else delete html.dataset.accent
}
const currentTheme = () => (html.dataset.theme === "dark" ? "dark" : "light")

/* ───────────── app object shared with every view ───────────── */

const app = {
  user: null,
  meta: null,
  setupRequired: false,
  guard: null,
  onLeave: null,
  snapshot: null,
  snapshotAt: 0,
  go: (hash) => { location.hash = hash },
  replace(hash) { history.replaceState(null, "", hash); current = hash },
  refresh: () => render(),
  twoFactor: null,
  /** Resolves to "code" when the account has two-factor on: the form then asks for the code and calls login2fa(). */
  async login(email, password) {
    const res = await api.login(email, password)
    if (res.twoFactorRequired) return "code"
    app.user = res.user
    await boot(true)
    return "ok"
  },
  async login2fa(code) {
    const res = await api.login2fa(code)
    app.user = res.user
    await boot(true)
  },
  /** Latest dashboard payload; feeds the sidebar counts, the bell and the card under the menu. */
  setSnapshot(payload) {
    app.snapshot = payload
    app.snapshotAt = Date.now()
    paintCounts()
  },
  async reloadSnapshot(force = false) {
    if (!app.user || (!force && Date.now() - app.snapshotAt < 20000)) return app.snapshot
    try { app.setSnapshot(await api.dashboard()) } catch { /* counts are decoration; the screen itself reports real errors */ }
    return app.snapshot
  },
}

let current = location.hash || "#/"
let renderToken = 0
const shell = {}   // DOM handles created in buildShell()

setUnauthorizedHandler(() => {
  if (!app.user) return
  app.user = null
  showAuth("انتهت الجلسة. سجّل الدخول مرة أخرى.")
})

function showAuth(message, { setup = false, codeStep = false } = {}) {
  app.guard = null
  const view = loginView(app, { setup, codeStep })
  if (message) view.querySelector("form").prepend(h("p", { class: "notice notice--warn", text: message }))
  if (!setup && app.setupRequired) view.querySelector(".auth__box").append(h("p", { class: "field__hint" }, h("a", { href: "#/setup", text: "أول مرة؟ أنشئ حساب المدير" })))
  if (setup) view.querySelector(".auth__box").append(h("p", { class: "field__hint" }, h("a", { href: "#/login", text: "رجوع لتسجيل الدخول" })))
  mount(rootEl, backdrop(), view)
  document.title = "تسجيل الدخول — Code & Canvas"
}

const backdrop = () => h("div", { class: "backdrop", "aria-hidden": "true" }, h("span"))

function showEnrolRequired() {
  app.guard = null
  mount(rootEl, backdrop(), h("div", { class: "auth" }, h("div", { class: "auth__box auth__box--wide" },
    h("div", { class: "auth__logo" },
      h("span", { class: "brand__mark", "aria-hidden": "true" }, h("span", { class: "brand__glyph" })),
      "Code & Canvas", h("small", { text: "تفعيل التحقق بخطوتين" })),
    h("p", { class: "notice notice--warn", text: "التحقق بخطوتين إلزامي على لوحة التحكم. فعّله على حسابك عشان تكمل." }),
    enrolPanel({ onDone: () => boot(true) }),
    h("p", { class: "field__hint" }, h("button", { class: "linklike", type: "button", onclick: logout }, "تسجيل الخروج")))))
  document.title = "التحقق بخطوتين — Code & Canvas"
}

/* ───────────── navigation model ───────────── */

const SECTION_LABEL = { store: "الاستوديو", content: "المحتوى", system: "النظام" }
const GROUP_SECTION = { "الاستوديو": "store", "التواصل": "store", "المحتوى": "content", "الإعدادات": "system", "الإدارة": "system" }
const GROUP_ORDER = ["الاستوديو", "التواصل", "المحتوى", "الإعدادات", "الإدارة"]
const ITEM_ORDER = {
  "الاستوديو": ["leads", "projects", "clients", "services"],
  "التواصل": ["applications", "subscribers"],
  "المحتوى": ["posts", "media"],
}
const COUNT_KEY = { leads: "leads", applications: "applications" }

function navModel() {
  const byGroup = new Map()
  const add = (group, item) => { if (!byGroup.has(group)) byGroup.set(group, []); byGroup.get(group).push(item) }
  for (const [slug, c] of Object.entries(app.meta.collections)) {
    if (slug === "users" && app.user.role !== "admin") continue
    add(c.group, { id: slug, hash: slug === "users" ? "#/users" : `#/c/${slug}`, label: c.label.plural, ico: c.icon })
  }
  for (const [key, g] of Object.entries(app.meta.globals)) add(g.group, { id: key, hash: `#/g/${key}`, label: g.label, ico: g.icon })
  const sections = { store: [], content: [], system: [] }
  const groups = [...new Set([...GROUP_ORDER, ...byGroup.keys()])]
  for (const group of groups) {
    const list = byGroup.get(group)
    if (!list?.length) continue
    const hints = ITEM_ORDER[group] ?? []
    list.sort((a, b) => (hints.indexOf(a.id) === -1 ? 99 : hints.indexOf(a.id)) - (hints.indexOf(b.id) === -1 ? 99 : hints.indexOf(b.id)))
    const section = GROUP_SECTION[group] ?? "content"
    const title = section === "system" ? "النظام" : group
    const existing = sections[section].find((g) => g.title === title)
    if (existing) existing.items.push(...list); else sections[section].push({ title, items: [...list] })
  }
  const overview = { id: "home", hash: "#/", label: "نظرة عامة", ico: "grid" }
  for (const s of ["store", "content"]) sections[s][0]?.items.unshift({ ...overview, dup: s === "content" })
  // Google (Search Console, Analytics, PageSpeed) is admin-only and sits first in the system group
  if (app.user.role === "admin") {
    const google = { id: "google", hash: "#/google", label: "جوجل", ico: "chart" }
    if (sections.system[0]) sections.system[0].items.unshift(google); else sections.system.push({ title: "النظام", items: [google] })
  }
  return sections
}

function matchRoute(hash) {
  const [path, qs = ""] = hash.split("?")
  const query = Object.fromEntries(new URLSearchParams(qs))
  const parts = path.replace(/^#\/?/, "").split("/").filter(Boolean)
  const [a, b, c] = parts
  if (!a) return { name: "dashboard", query }
  if (a === "store") return { name: "store", query }
  if (a === "users") return { name: "users", query }
  if (a === "media") return { name: "media", query }
  if (a === "google") return { name: "google", query }
  if (a === "g" && b) return { name: "global", key: b, query }
  if (a === "c" && b) {
    if (b === "media") return { name: "media", query }
    if (b === "users") return { name: "users", query }
    if (!c) return { name: "list", slug: b, query }
    return { name: "edit", slug: b, id: c === "new" ? null : Number(c), query }
  }
  return { name: "notfound", query }
}

/** What the top bar and the sidebar need to know about the current route. */
function routeInfo(route) {
  const cols = app.meta.collections
  switch (route.name) {
    case "dashboard": return { key: "#/", crumbs: [{ text: "نظرة عامة" }], title: "لوحة التحكم" }
    case "list": return { key: `#/c/${route.slug}`, crumbs: [{ text: cols[route.slug]?.label.plural ?? "" }], title: cols[route.slug]?.label.plural ?? "" }
    case "edit": {
      const c = cols[route.slug]
      const last = route.id === null ? "جديد" : c?.view === "leads" ? "تفاصيل الطلب" : "تعديل"
      return { key: `#/c/${route.slug}`, crumbs: [{ text: c?.label.plural ?? "", href: `#/c/${route.slug}` }, { text: last }], title: c?.label.singular ?? "" }
    }
    case "global": return { key: `#/g/${route.key}`, crumbs: [{ text: app.meta.globals[route.key]?.label ?? "" }], title: app.meta.globals[route.key]?.label ?? "" }
    case "media": return { key: "#/c/media", crumbs: [{ text: "الوسائط" }], title: "الوسائط" }
    case "users": return { key: "#/users", crumbs: [{ text: "المستخدمون" }], title: "المستخدمون" }
    case "google": return { key: "#/google", crumbs: [{ text: "جوجل" }], title: "جوجل" }
    default: return { key: "", crumbs: [{ text: "غير موجودة" }], title: "غير موجودة" }
  }
}

/* ───────────── shell ───────────── */

const iconBtn = (name, label, props = {}) => h("button", { class: "icon-btn", type: "button", "aria-label": label, title: label, ...props }, icon(name))

function buildSidebar(model) {
  const tabs = {}
  const ind = h("span", { class: "sectabs__ind", "aria-hidden": "true" })
  const tabsEl = h("div", { class: "sectabs", role: "tablist", "aria-label": "أقسام اللوحة" }, ind)
  for (const section of ["store", "content"]) {
    tabs[section] = h("button", { class: "sectabs__b", type: "button", role: "tab", "data-sect": section, onclick: () => setSection(section, true) }, SECTION_LABEL[section])
    tabsEl.appendChild(tabs[section])
  }
  shell.tabs = tabs
  shell.tabsEl = tabsEl
  shell.tabsInd = ind

  shell.countNodes = new Map()
  const nav = h("nav", { class: "nav", id: "nav", "aria-label": "القائمة الرئيسية" })
  for (const section of ["store", "content", "system"]) {
    model[section].forEach((group, gi) => {
      nav.appendChild(h("div", { class: "nav__group", "data-section": section },
        h("div", { class: "nav__label", text: group.title }),
        group.items.map((item) => {
          const count = COUNT_KEY[item.id] ? h("span", { class: "count", hidden: true }) : null
          if (count) shell.countNodes.set(COUNT_KEY[item.id], count)
          return h("a", { class: "nav__item", href: item.hash, "data-hash": item.hash, "data-dup": item.dup ? "true" : null, title: item.label },
            icon(item.ico), h("span", { text: item.label }), count)
        })))
    })
  }
  shell.nav = nav

  shell.pubTitle = h("strong")
  shell.pubText = h("p")
  shell.pubBtn = h("a", { class: "btn btn--primary", href: "#/" })
  const pubCard = h("div", { class: "pub-card" }, h("span", { class: "pub-card__orbit", "aria-hidden": "true" }),
    h("div", { class: "pub-card__txt" }, shell.pubTitle, shell.pubText), shell.pubBtn)

  const sidebar = h("aside", { class: "sidebar panel", id: "sidebar", "aria-label": "التنقّل الرئيسي" },
    h("a", { class: "brand", href: "#/", "aria-label": "Code & Canvas — لوحة التحكم" },
      h("span", { class: "brand__mark", "aria-hidden": "true" }, h("span", { class: "brand__glyph" })),
      h("span", { class: "brand__text" }, h("strong", { text: "Code & Canvas" }), h("span", { text: "لوحة التحكم" })),
      h("button", { class: "icon-btn icon-btn--sm sidebar__close", type: "button", "aria-label": "إغلاق القائمة", onclick: (e) => { e.preventDefault(); toggleMobile(false) } }, icon("x"))),
    tabsEl, nav, pubCard)
  sidebar.addEventListener("click", (e) => { if (e.target.closest("a.nav__item, a.brand")) toggleMobile(false) })
  shell.sidebar = sidebar
  return sidebar
}

function buildTopbar() {
  shell.crumb = h("nav", { class: "crumb", "aria-label": "مسار التنقل" })
  shell.menuBtn = iconBtn("menu", "القائمة", { class: "icon-btn menu-toggle", id: "menuBtn", "aria-expanded": "false", "aria-controls": "sidebar", onclick: () => toggleMobile() })
  shell.railBtn = iconBtn("panel", "طيّ القائمة الجانبية", { class: "icon-btn hide-sm", id: "railBtn", "aria-pressed": "false", onclick: toggleRail })
  shell.railBtn.firstChild.classList.add("i-flip")
  const search = h("button", { class: "searchbtn", type: "button", "aria-label": "بحث سريع", onclick: () => openSearch() },
    icon("search"), h("span", { text: "بحث سريع" }), h("kbd", { text: navigator.platform?.includes("Mac") ? "⌘K" : "Ctrl K" }))
  shell.themeBtn = iconBtn("moon", "تبديل المظهر", { class: "icon-btn hide-sm", onclick: () => setTheme(currentTheme() === "dark" ? "light" : "dark") })
  shell.bellBtn = iconBtn("bell", "التنبيهات", { "aria-haspopup": "menu", onclick: (e) => openMenu(e.currentTarget, bellMenu) })
  shell.bellDot = h("i", { class: "dot-live", hidden: true })
  shell.bellBtn.appendChild(shell.bellDot)
  const name = app.user.name || app.user.email
  shell.userBtn = h("button", { class: "userchip", type: "button", "aria-haspopup": "menu", "aria-label": `حساب ${name}`, onclick: (e) => openMenu(e.currentTarget, userMenu) },
    h("span", { class: "userchip__t hide-sm" }, h("b", { text: name }), h("span", { text: app.user.role === "admin" ? "مدير" : "محرر" })), avatar(name))
  const [newHash, newLabel] = app.user.role === "admin" ? ["#/c/leads/new", "طلب جديد"] : ["#/c/posts/new", "محتوى جديد"]
  shell.pubTop = h("a", { class: "btn btn--primary", id: "pubTop", href: newHash }, icon("plus"), h("span", { text: newLabel }))
  return h("header", { class: "topbar" }, shell.menuBtn, shell.railBtn, shell.crumb, h("div", { class: "spacer" }),
    h("div", { class: "topbar__side" }, search,
      h("a", { class: "icon-btn hide-sm", href: "/", target: "_blank", rel: "noopener", "aria-label": "عرض الموقع", title: "عرض الموقع" }, icon("external")),
      shell.themeBtn, shell.bellBtn, shell.userBtn, shell.pubTop))
}

function buildMobNav() {
  const admin = app.user.role === "admin"
  const spec = admin
    ? [["#/", "grid", "الرئيسية"], ["#/c/leads", "inbox", "الطلبات"], ["#/c/projects", "briefcase", "المشاريع"], ["#/c/clients", "idcard", "العملاء"]]
    : [["#/", "grid", "الرئيسية"], ["#/c/posts", "pen", "المحتوى"], ["#/c/services", "box", "الخدمات"], ["#/c/media", "image", "الوسائط"]]
  return h("nav", { class: "mobnav", "aria-label": "تنقّل سريع" },
    spec.map(([hash, ico, label]) => h("a", { href: hash, "data-hash": hash }, icon(ico), h("span", { text: label }))),
    h("a", { href: "#menu", onclick: (e) => { e.preventDefault(); toggleMobile(true) } }, icon("menu"), h("span", { text: "المزيد" })))
}

function buildShell() {
  const model = navModel()
  shell.model = model
  const sidebar = buildSidebar(model)
  const topbar = buildTopbar()
  shell.main = h("main", { class: "views", id: "main", tabindex: "-1" })
  shell.app = h("div", { class: "app", id: "app", "data-section": "store", "data-rail": "false" },
    sidebar, h("div", { class: "canvas panel" }, topbar, shell.main))
  shell.scrim = h("div", { class: "mobscrim", onclick: () => toggleMobile(false) })
  mount(rootEl, backdrop(), h("a", { class: "skip", href: "#main", onclick: (e) => { e.preventDefault(); shell.main.focus() } }, "تخطَّ إلى المحتوى"),
    shell.app, buildMobNav(), shell.scrim)

  applyTheme(currentTheme())
  syncThemeIcon()
  const start = pref.get("section") ?? (app.user.role === "admin" ? "store" : "content")
  setSection(start === "content" ? "content" : "store", false)
  applyRail()
  paintCounts()
  requestAnimationFrame(() => placeTabs())
  document.fonts?.ready?.then(placeTabs)
}

/* ───────────── sidebar behaviours ───────────── */

function placeTabs() {
  if (!shell.tabsEl?.isConnected) return
  placeIndicator(shell.tabsEl, shell.tabsInd, shell.tabs[shell.app.dataset.section])
}

function setSection(section, remember) {
  shell.app.dataset.section = section
  for (const [key, btn] of Object.entries(shell.tabs)) btn.setAttribute("aria-selected", String(key === section))
  if (remember) pref.set("section", section)
  placeTabs()
}

const mqRail = window.matchMedia("(max-width: 1240px)")
const mqMobile = window.matchMedia("(max-width: 900px)")
function applyRail() {
  if (!shell.app) return
  const auto = mqRail.matches && !mqMobile.matches
  const manual = pref.get("rail") === "1"
  shell.app.dataset.rail = String(!mqMobile.matches && (auto || manual))
  shell.railBtn?.setAttribute("aria-pressed", String(manual))
  requestAnimationFrame(placeTabs)
}
function toggleRail() {
  pref.set("rail", pref.get("rail") === "1" ? "0" : "1")
  applyRail()
}
mqRail.addEventListener?.("change", applyRail)
mqMobile.addEventListener?.("change", () => { toggleMobile(false); applyRail() })

function toggleMobile(force) {
  if (!shell.sidebar?.isConnected) return
  const open = force ?? !shell.sidebar.classList.contains("is-open")
  shell.sidebar.classList.toggle("is-open", open)
  shell.scrim.classList.toggle("is-open", open)
  shell.menuBtn.setAttribute("aria-expanded", String(open))
  if (open) requestAnimationFrame(placeTabs)
}

function paintCounts() {
  if (!shell.countNodes) return
  const c = app.snapshot?.counts ?? {}
  const n = { leads: c.leads?.status?.new ?? 0, applications: c.applications?.status?.new ?? 0 }
  for (const [key, node] of shell.countNodes) {
    node.textContent = fmtNum(n[key])
    node.hidden = !n[key]
    node.classList.toggle("count--hot", key === "leads")
  }
  shell.bellDot.hidden = bellItems().length === 0
  paintCard()
}

/* ───────────── the card under the menu: leads nobody answered yet (admins), content that is ready (editors) ───────────── */

function paintCard() {
  if (!shell.pubBtn) return
  const admin = app.user.role === "admin"
  const s = app.snapshot
  const n = admin ? s?.counts?.leads?.status?.new ?? 0 : s?.insights?.content?.ready ?? 0
  const [title, text, label, hash] = admin
    ? n ? [n === 1 ? "طلب مستني رد" : n === 2 ? "طلبين مستنيين رد" : `${fmtNum(n)} ${n <= 10 ? "طلبات مستنية" : "طلب مستني"} رد`, "الرد السريع بيفرق في الاتفاق.", "شوف الطلبات", "#/c/leads?status=new"]
      : ["كل الطلبات اترد عليها", "أي طلب جديد من الموقع هيظهر هنا.", "كل الطلبات", "#/c/leads"]
    : n ? [`${fmtNum(n)} محتوى جاهز للنشر`, "انشره من المنصة وسجّل الرابط.", "خطة المحتوى", "#/c/posts"]
      : ["مفيش محتوى مستني النشر", "جهّز اللي عليه الدور في الخطة.", "خطة المحتوى", "#/c/posts"]
  shell.pubTitle.textContent = title
  shell.pubText.textContent = text
  shell.pubBtn.setAttribute("href", hash)
  shell.pubBtn.replaceChildren(icon(admin ? "inbox" : "pen"), h("span", { text: label }))
  shell.pubBtn.classList.toggle("btn--glass", !n)
  shell.pubBtn.classList.toggle("btn--primary", Boolean(n))
}

/* ───────────── top bar: crumbs, menus, theme ───────────── */

function paintCrumb(info, section) {
  const parts = []
  const sectionName = SECTION_LABEL[section]
  if (sectionName && info.key !== "#/") parts.push(h("span", { text: sectionName }), icon("chev"))
  info.crumbs.forEach((c, i) => {
    if (i) parts.push(icon("chev"))
    const last = i === info.crumbs.length - 1
    parts.push(c.href ? h("a", { class: "link-quiet", href: c.href, text: c.text }) : last ? h("b", { text: c.text, "aria-current": "page" }) : h("span", { text: c.text }))
  })
  shell.crumb.replaceChildren(...parts)
}

function syncThemeIcon() {
  const dark = currentTheme() === "dark"
  shell.themeBtn?.replaceChildren(icon(dark ? "sun" : "moon"))
  shell.themeBtn?.setAttribute("aria-label", dark ? "المظهر الفاتح" : "المظهر الداكن")
}
function setTheme(theme) {
  applyTheme(theme)
  pref.set("theme", theme)
  syncThemeIcon()
}
function setAccent(accent) {
  applyAccent(accent)
  pref.set("accent", accent)
}

let openedMenu = null
function closeMenu() {
  if (!openedMenu) return
  openedMenu.node.remove()
  openedMenu.anchor.setAttribute("aria-expanded", "false")
  document.removeEventListener("mousedown", onMenuOutside, true)
  openedMenu = null
}
function onMenuOutside(e) {
  if (openedMenu && !openedMenu.node.contains(e.target) && !openedMenu.anchor.contains(e.target)) closeMenu()
}
function openMenu(anchor, build) {
  const same = openedMenu?.anchor === anchor
  closeMenu()
  if (same) return
  const node = build()
  node.setAttribute("role", "menu")
  anchor.setAttribute("aria-expanded", "true")
  anchor.closest(".topbar").appendChild(node)
  openedMenu = { node, anchor }
  document.addEventListener("mousedown", onMenuOutside, true)
  node.addEventListener("click", (e) => { if (e.target.closest("[data-close]")) closeMenu() })
  node.querySelector("button, a")?.focus()
}

function bellItems() {
  const s = app.snapshot
  if (!s) return []
  const c = s.counts ?? {}
  const out = []
  const add = (n, ico, text, hash) => { if (n) out.push({ ico, text, n, hash }) }
  if (app.user.role === "admin") {
    add(c.leads?.status?.new ?? 0, "inbox", "طلبات مستنية رد", "#/c/leads?status=new")
    add(s.insights?.needsAction?.due ?? 0, "clock", "متابعات وصل ميعادها", "#/")
    add(s.insights?.deadlines?.critical?.length ?? 0, "alert", "مشاريع تسليمها قرّب", "#/c/projects")
    add(c.applications?.status?.new ?? 0, "users", "مستقلين قدّموا جديد", "#/c/applications")
  }
  add(s.insights?.content?.late ?? 0, "pen", "محتوى عدّى ميعاده", "#/c/posts")
  return out
}

function bellMenu() {
  const items = bellItems()
  return h("div", { class: "menu" }, h("div", { class: "menu__head", text: "التنبيهات" }),
    items.length
      ? items.map((i) => h("a", { class: "menu__item", href: i.hash, "data-close": true }, icon(i.ico), i.text, h("span", { class: "count", text: fmtNum(i.n) })))
      : h("div", { class: "menu__empty", text: "مفيش حاجة محتاجة انتباهك دلوقتي." }))
}

function userMenu() {
  const name = app.user.name || app.user.email
  const dark = currentTheme() === "dark"
  const accent = html.dataset.accent ?? "nile"
  return h("div", { class: "menu" },
    h("div", { class: "menu__head", text: app.user.email }),
    h("div", { class: "menu__row" }, avatar(name, { size: "sm" }), h("span", { class: "stack" }, h("b", { text: name }), h("span", { class: "tiny muted", text: app.user.role === "admin" ? "مدير" : "محرر" }))),
    h("div", { class: "menu__sep" }),
    h("button", { class: "menu__item", type: "button", role: "menuitemcheckbox", "aria-checked": String(dark), onclick: () => { setTheme(dark ? "light" : "dark"); closeMenu() } }, icon(dark ? "sun" : "moon"), dark ? "المظهر الفاتح" : "المظهر الداكن"),
    h("div", { class: "menu__head", text: "لون الواجهة" }),
    ACCENTS.map(([key, label]) => h("button", { class: "menu__item", type: "button", role: "menuitemradio", "aria-checked": String(accent === key),
      onclick: () => { setAccent(key); closeMenu() } }, h("i", { class: `swatch swatch--${key}` }), label)),
    h("div", { class: "menu__sep" }),
    h("button", { class: "menu__item", type: "button", onclick: () => { closeMenu(); twoFactorDialog(app) } }, icon("shield"), "التحقق بخطوتين"),
    h("a", { class: "menu__item", href: "/", target: "_blank", rel: "noopener", "data-close": true }, icon("external"), "عرض الموقع"),
    h("button", { class: "menu__item", type: "button", onclick: logout }, icon("out"), "تسجيل الخروج"))
}

async function logout() {
  closeMenu()
  if (app.guard && !app.guard(logout)) return
  try { await api.logout() } catch { /* session already gone */ }
  app.user = null
  app.snapshot = null
  history.replaceState(null, "", "#/login")
  await boot()
}

function openSearch() {
  const items = []
  for (const section of ["store", "content", "system"]) {
    for (const g of shell.model[section]) for (const i of g.items) if (!i.dup) items.push({ label: i.label, hint: SECTION_LABEL[section], ico: i.ico, hash: i.hash })
  }
  const actions = [
    ...(app.user.role === "admin" ? [
      { label: "طلب جديد", ico: "plus", run: () => app.go("#/c/leads/new") },
      { label: "مشروع جديد", ico: "plus", run: () => app.go("#/c/projects/new") },
    ] : []),
    { label: "محتوى جديد", ico: "plus", run: () => app.go("#/c/posts/new") },
    { label: currentTheme() === "dark" ? "التبديل للمظهر الفاتح" : "التبديل للمظهر الداكن", ico: currentTheme() === "dark" ? "sun" : "moon", run: () => setTheme(currentTheme() === "dark" ? "light" : "dark") },
    { label: "عرض الموقع", ico: "external", run: () => window.open("/", "_blank", "noopener") },
    ...(app.user.role === "admin" ? [
      { label: "تصدير الطلبات CSV", ico: "download", run: () => { location.href = api.leadsCsvUrl() } },
    ] : []),
  ]
  openPalette(app, { items, actions })
}

document.addEventListener("keydown", (e) => {
  if (!app.user || !shell.app?.isConnected) return
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch() }
  else if (e.key === "Escape") { closeMenu(); if (shell.sidebar?.classList.contains("is-open")) toggleMobile(false) }
})

/* ───────────── router ───────────── */

function sectionOfKey(key) {
  if (key === "#/") return null
  for (const section of ["store", "content", "system"]) {
    if (shell.model[section].some((g) => g.items.some((i) => !i.dup && i.hash === key))) return section
  }
  return null
}

async function render() {
  if (!app.user) return
  const token = ++renderToken
  app.onLeave?.()
  app.onLeave = null
  app.guard = null
  closeMenu()
  const route = matchRoute(current)
  if (route.name === "store") { app.replace("#/"); return render() }

  const info = routeInfo(route)
  const section = sectionOfKey(info.key)
  if (section === "store" || section === "content") setSection(section, false)
  paintCrumb(info, section ?? shell.app.dataset.section)
  for (const a of shell.app.parentNode.querySelectorAll("a[data-hash]")) {
    if (a.dataset.hash === info.key) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current")
  }
  mount(shell.main, h("div", { class: "loading", role: "status" }, "جارٍ التحميل…"))
  try {
    let view
    switch (route.name) {
      case "dashboard": view = await dashboardView(app); break
      case "list": view = route.slug === "leads" && app.meta.collections.leads ? leadsListView(app, route.query) : genericListView(app, route.slug); break
      case "edit": view = await collectionEditView(app, route.slug, Number.isFinite(route.id) ? route.id : null); break
      case "global": view = globalEditView(app, route.key); break
      case "media": view = mediaView(app); break
      case "users": view = app.user.role === "admin" ? usersView(app) : h("div", { class: "notice notice--err", text: "هذه الصفحة للمدير فقط." }); break
            case "google": view = app.user.role === "admin" ? await googleView(app, route.query) : h("div", { class: "notice notice--err", text: "هذه الصفحة للمدير فقط." }); break
      default: view = h("div", { class: "notice notice--err", text: "الصفحة غير موجودة." })
    }
    if (token !== renderToken) return
    view.classList?.add("view-in")
    mount(shell.main, view)
    shell.main.scrollTo?.(0, 0)
    window.scrollTo(0, 0)
    document.title = `${info.title} — Code & Canvas`
    if (route.name !== "dashboard") app.reloadSnapshot()
  } catch (e) {
    if (token !== renderToken) return
    if (e instanceof ApiError && e.status === 401) return
    mount(shell.main, h("div", { class: "notice notice--err", role: "alert" }, e.message))
  }
}

window.addEventListener("hashchange", () => {
  const next = location.hash || "#/"
  if (next === current) return
  // A view with unsaved edits answers false, asks in a dialog, and calls the callback only if the person agrees to leave.
  if (app.user && app.guard && !app.guard(() => { location.hash = next })) {
    history.replaceState(null, "", current)
    return
  }
  current = next
  if (!app.user) return boot()
  render()
})

async function boot(afterLogin = false) {
  try {
    const session = await api.session()
    app.setupRequired = session.setupRequired
    app.user = session.user
    app.twoFactor = session.twoFactor ?? null
    app.twoFactorPending = Boolean(session.twoFactorPending)
  } catch (e) {
    mount(rootEl, backdrop(), h("div", { class: "auth" }, h("div", { class: "auth__box" },
      h("div", { class: "notice notice--err", role: "alert" }, e.message))))
    return
  }
  current = location.hash || "#/"
  if (!app.user) {
    if (current === "#/setup" && app.setupRequired) showAuth(null, { setup: true })
    else showAuth(null, { codeStep: app.twoFactorPending })   // reloaded between password and code: ask for the code only
    return
  }
  if (app.twoFactor?.required && !app.twoFactor.enabled) {
    // config 'require_2fa': nothing else is reachable until this account enrols
    showEnrolRequired()
    return
  }
  try {
    app.meta = await api.meta()
  } catch (e) {
    mount(rootEl, backdrop(), h("div", { class: "auth" }, h("div", { class: "auth__box" }, h("div", { class: "notice notice--err", text: e.message }))))
    return
  }
  hydrateLabels(app.meta)
  setCurrency(app.meta.currency)
  if (afterLogin || current === "#/login" || current === "#/setup") { current = "#/"; history.replaceState(null, "", "#/") }
  buildShell()
  render()
}

applyAccent(pref.get("accent"))
boot()
