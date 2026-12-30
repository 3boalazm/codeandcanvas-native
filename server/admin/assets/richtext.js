// Minimal rich-text editor (contenteditable). The server re-sanitises on save, but we also clean
// anything we load or paste with the same allow-list, so the editor never renders active content.
import { h } from "./dom.js"

const ALLOWED = new Set(["P", "BR", "STRONG", "B", "EM", "I", "U", "H2", "H3", "H4", "UL", "OL", "LI", "A", "BLOCKQUOTE", "HR", "SUP", "SUB"])
const SAFE_HREF = /^(https?:|mailto:|tel:|\/|#)/i

export function cleanHtml(html) {
  const doc = new DOMParser().parseFromString(`<body>${html ?? ""}</body>`, "text/html") // inert: scripts never run
  const out = document.createElement("div")
  const walk = (src, dst) => {
    for (const node of [...src.childNodes]) {
      if (node.nodeType === Node.TEXT_NODE) {
        dst.appendChild(document.createTextNode(node.textContent))
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        const tag = node.tagName
        if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "TEMPLATE", "NOSCRIPT"].includes(tag)) continue
        if (!ALLOWED.has(tag)) { walk(node, dst); continue } // unwrap unknown tags, keep their text
        const el = document.createElement(tag)
        if (tag === "A") {
          const href = node.getAttribute("href") ?? ""
          if (SAFE_HREF.test(href.trim())) {
            el.setAttribute("href", href.trim())
            if (/^https?:/i.test(href.trim())) el.setAttribute("rel", "noopener noreferrer")
          }
        }
        walk(node, el)
        dst.appendChild(el)
      }
    }
  }
  walk(doc.body, out)
  return out.innerHTML
}

const BUTTONS = [
  ["B", "عريض", () => exec("bold")],
  ["I", "مائل", () => exec("italic")],
  ["U", "تحته خط", () => exec("underline")],
  ["H2", "عنوان كبير", () => exec("formatBlock", "H2")],
  ["H3", "عنوان فرعي", () => exec("formatBlock", "H3")],
  ["¶", "فقرة", () => exec("formatBlock", "P")],
  ["• قائمة", "قائمة نقطية", () => exec("insertUnorderedList")],
  ["1. قائمة", "قائمة مرقمة", () => exec("insertOrderedList")],
  ["❝", "اقتباس", () => exec("formatBlock", "BLOCKQUOTE")],
]

function exec(command, value) {
  document.execCommand(command, false, value)
}

export function richTextControl({ value = "", disabled = false, onChange }) {
  const area = h("div", { class: "rt__area", contenteditable: disabled ? "false" : "true", role: "textbox", "aria-multiline": "true", "data-placeholder": "اكتب هنا…" })
  area.innerHTML = cleanHtml(value)
  const emit = () => onChange?.()

  const bar = h("div", { class: "rt__bar", role: "toolbar" })
  for (const [label, title, run] of BUTTONS) {
    bar.appendChild(h("button", {
      type: "button", title, "aria-label": title, disabled,
      onmousedown: (e) => e.preventDefault(), // keep the selection inside the editor
      onclick: () => { area.focus(); run(); emit() },
    }, label))
  }
  bar.appendChild(h("button", {
    type: "button", title: "إضافة رابط", "aria-label": "إضافة رابط", disabled,
    onmousedown: (e) => e.preventDefault(),
    onclick: () => {
      const url = window.prompt("الرابط (https://… أو /مسار)")
      if (!url) return
      if (!SAFE_HREF.test(url.trim())) return window.alert("الرابط لازم يبدأ بـ https:// أو mailto: أو / ")
      area.focus()
      exec("createLink", url.trim())
      emit()
    },
  }, "رابط"))
  bar.appendChild(h("button", {
    type: "button", title: "إزالة التنسيق", "aria-label": "إزالة التنسيق", disabled,
    onmousedown: (e) => e.preventDefault(),
    onclick: () => { area.focus(); exec("removeFormat"); exec("unlink"); emit() },
  }, "مسح"))

  area.addEventListener("input", emit)
  area.addEventListener("paste", (event) => {
    event.preventDefault()
    const html = event.clipboardData?.getData("text/html")
    const text = event.clipboardData?.getData("text/plain") ?? ""
    if (html) exec("insertHTML", cleanHtml(html))
    else exec("insertText", text)
    emit()
  })
  area.addEventListener("drop", (event) => event.preventDefault())

  return {
    el: h("div", { class: "rt" }, bar, area),
    get: () => {
      const cleaned = cleanHtml(area.innerHTML)
      return area.textContent.trim() === "" && !cleaned.includes("<hr") ? "" : cleaned
    },
    set: (v) => { area.innerHTML = cleanHtml(v) },
    focus: () => area.focus(),
  }
}
