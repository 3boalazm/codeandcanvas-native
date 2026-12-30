// Two-factor sign-in (TOTP): the code step of the sign-in form, and the «التحقق بخطوتين» dialog where an account
// switches it on (QR code + first code), sees its recovery codes once, makes new ones, or switches it off.
// Server side: server/php/admin/lib/TwoFactor.php. The QR code is drawn here, in the browser — the secret is never sent
// to an image service.
import { h, svg, icon, toast, modal } from "./dom.js"
import { api } from "./api.js"
import qrcode from "./vendor/qrcode.js"

const firstError = (e) => Object.values(e?.errors ?? {})[0] ?? e?.message ?? "حدث خطأ."
const field = (id, label, input, hint) => h("div", { class: "field" }, h("label", { for: id }, label), input, hint ? h("p", { class: "field__hint", text: hint }) : null)

/** The six-digit input: numeric keypad on phones, and the browser/OS offers the code from the authenticator. */
export function codeInput(id, { recovery = false } = {}) {
  return h("input", {
    id, type: "text", class: "ltr twofa__code", autocomplete: "one-time-code", inputmode: recovery ? "text" : "numeric",
    maxlength: recovery ? 20 : 12, spellcheck: "false", autocapitalize: "characters", required: true,
    placeholder: recovery ? "XXXX-XXXX-XXXX" : "000000",
  })
}

/** QR code as inline SVG built from module coordinates (no innerHTML, no data: image). */
export function qrSvg(text, { size = 208, quiet = 4 } = {}) {
  const qr = qrcode(0, "M")
  qr.addData(text)
  qr.make()
  const n = qr.getModuleCount()
  let d = ""
  for (let row = 0; row < n; row++) {
    for (let col = 0; col < n; col++) if (qr.isDark(row, col)) d += `M${col + quiet} ${row + quiet}h1v1h-1z`
  }
  const total = n + quiet * 2
  // Always dark on white, whatever the admin theme: scanners need the contrast.
  return svg("svg", { viewBox: `0 0 ${total} ${total}`, width: size, height: size, role: "img", "aria-label": "رمز QR لإضافة الحساب إلى تطبيق المصادقة", class: "twofa__qr", "shape-rendering": "crispEdges" },
    svg("rect", { width: total, height: total, fill: "#fff" }),
    svg("path", { d, fill: "#000" }))
}

/** «ABCD EFGH …» — easier to type by hand than 32 characters in a row. */
const grouped = (secret) => String(secret).replace(/(.{4})/g, "$1 ").trim()

function recoveryPanel(codes) {
  const text = codes.join("\n")
  return h("div", { class: "twofa__recovery" },
    h("p", { class: "notice notice--warn", text: "احفظ رموز الاسترداد دي دلوقتي — مش هتظهر تاني. كل رمز بيدخّلك مرة واحدة لو الموبايل ضاع أو اتغيّر." }),
    h("ol", { class: "twofa__codes ltr" }, codes.map((c) => h("li", { text: c }))),
    h("div", { class: "toolbar" },
      h("button", { class: "btn", type: "button", onclick: async () => {
        try { await navigator.clipboard.writeText(text); toast("تم النسخ.") } catch { toast("تعذّر النسخ. انسخها يدويًا.", "err") }
      } }, "نسخ"),
      h("button", { class: "btn", type: "button", onclick: () => {
        const url = URL.createObjectURL(new Blob([`Code & Canvas — admin recovery codes\n\n${text}\n`], { type: "text/plain" }))
        const a = h("a", { href: url, download: "cc-admin-recovery-codes.txt" })
        document.body.append(a); a.click(); a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      } }, "تنزيل كملف")))
}

/**
 * The enrolment steps, as one node. Used inside the dialog and, when config 'require_2fa' is on, as the whole screen
 * of an account that has not enrolled yet. onDone() runs after the person confirms they saved the recovery codes.
 */
export function enrolPanel({ onDone, onCancel = null } = {}) {
  const host = h("div", { class: "twofa" }, h("div", { class: "loading", role: "status" }, "جارٍ التحضير…"))

  async function start() {
    let setup
    try { setup = await api.twofaSetup() } catch (e) {
      host.replaceChildren(h("div", { class: "notice notice--err", role: "alert", text: e.message }))
      return
    }
    const code = codeInput("tf-enrol-code")
    const err = h("p", { class: "field__err", role: "alert", hidden: true })
    const submit = h("button", { class: "btn btn--primary", type: "submit" }, "تفعيل")
    const form = h("form", { novalidate: true, onsubmit: async (event) => {
      event.preventDefault()
      err.hidden = true
      submit.disabled = true
      try {
        const res = await api.twofaEnable(code.value)
        const saved = h("input", { id: "tf-saved", type: "checkbox" })
        const finish = h("button", { class: "btn btn--primary", type: "button", disabled: true, onclick: () => onDone?.() }, "تم")
        saved.addEventListener("change", () => { finish.disabled = !saved.checked })
        host.replaceChildren(
          h("p", { class: "notice notice--ok", text: "تم تفعيل التحقق بخطوتين على حسابك." }),
          recoveryPanel(res.recoveryCodes),
          h("label", { class: "twofa__ack", for: "tf-saved" }, saved, " حفظت رموز الاسترداد في مكان آمن"),
          h("div", { class: "toolbar" }, finish))
      } catch (e) {
        err.textContent = e.code === "twofa_setup_expired" ? e.message : firstError(e)
        err.hidden = false
        code.value = ""
        code.focus()
        if (e.code === "twofa_setup_expired") start()
      } finally {
        submit.disabled = false
      }
    } },
    field("tf-enrol-code", "الرمز الظاهر في التطبيق (6 أرقام)", code),
    err,
    h("div", { class: "toolbar" }, submit, onCancel ? h("button", { class: "btn", type: "button", onclick: onCancel }, "إلغاء") : null))

    host.replaceChildren(
      h("ol", { class: "twofa__steps" },
        h("li", { text: "افتح تطبيق مصادقة على موبايلك: Google Authenticator أو Microsoft Authenticator أو Authy أو 1Password." }),
        h("li", { text: "امسح رمز الـ QR ده من التطبيق (إضافة حساب ← مسح رمز)." }),
        h("li", { text: "اكتب الرمز المكوّن من 6 أرقام اللي ظهر في التطبيق." })),
      h("div", { class: "twofa__qrbox" }, qrSvg(setup.uri)),
      h("details", { class: "twofa__manual" },
        h("summary", { text: "مش قادر تمسح الرمز؟ اكتب المفتاح يدويًا" }),
        h("p", { class: "field__hint", text: `الحساب: ${setup.account} — النوع: حسب الوقت (TOTP)` }),
        h("code", { class: "twofa__secret ltr", text: grouped(setup.secret) })),
      form)
    code.focus()
  }

  start()
  return host
}

/** «التحقق بخطوتين» from the user menu. */
export function twoFactorDialog(app) {
  const m = modal({ title: "التحقق بخطوتين", small: true })
  const close = h("button", { class: "btn", type: "button", onclick: () => m.close() }, "إغلاق")

  async function show() {
    m.body.replaceChildren(h("div", { class: "loading", role: "status" }, "جارٍ التحميل…"))
    m.foot.replaceChildren(close)
    let status
    try { status = await api.twofaStatus() } catch (e) {
      m.body.replaceChildren(h("div", { class: "notice notice--err", role: "alert", text: e.message }))
      return
    }
    app.twoFactor = status
    if (!status.enabled) return showOff()
    showOn(status)
  }

  function showOff() {
    m.body.replaceChildren(
      h("p", { text: "بعد التفعيل، تسجيل الدخول هيطلب كلمة المرور ومعاها رمز من تطبيق المصادقة على موبايلك. حتى لو كلمة المرور اتسرّبت، محدش يقدر يدخل من غير الموبايل." }),
      h("p", { class: "field__hint", text: "التطبيق بيشتغل من غير إنترنت ومن غير رسائل SMS." }))
    m.foot.replaceChildren(
      h("button", { class: "btn btn--primary", type: "button", onclick: () => {
        m.foot.replaceChildren()
        m.body.replaceChildren(enrolPanel({ onDone: () => { toast("التحقق بخطوتين مفعّل."); show() }, onCancel: show }))
      } }, "تفعيل التحقق بخطوتين"),
      close)
  }

  function showOn(status) {
    const low = status.recoveryLeft <= 3
    m.body.replaceChildren(
      h("p", { class: "notice notice--ok", text: "التحقق بخطوتين مفعّل على حسابك." }),
      h("p", { class: low ? "notice notice--warn" : "field__hint", text: `رموز الاسترداد المتبقية: ${status.recoveryLeft} من 10.${low ? " اعمل رموز جديدة قبل ما تخلص." : ""}` }))
    m.foot.replaceChildren(
      h("button", { class: "btn", type: "button", onclick: () => confirmStep("recovery") }, "رموز استرداد جديدة"),
      h("button", { class: "btn btn--danger", type: "button", disabled: status.required, title: status.required ? "التحقق بخطوتين إلزامي على هذه اللوحة." : null,
        onclick: () => confirmStep("disable") }, "إيقاف"),
      close)
  }

  /** Both sensitive actions ask for the password and a current code again. */
  function confirmStep(action) {
    const disable = action === "disable"
    const password = h("input", { id: "tf-pass", type: "password", class: "ltr", autocomplete: "current-password", required: true })
    const code = codeInput("tf-code", { recovery: true })
    code.placeholder = "000000"
    const err = h("p", { class: "field__err", role: "alert", hidden: true })
    const submit = h("button", { class: `btn ${disable ? "btn--danger" : "btn--primary"}`, type: "submit", form: "tf-confirm" }, disable ? "إيقاف التحقق بخطوتين" : "إنشاء رموز جديدة")
    const form = h("form", { id: "tf-confirm", novalidate: true, onsubmit: async (event) => {
      event.preventDefault()
      err.hidden = true
      submit.disabled = true
      try {
        if (disable) {
          await api.twofaDisable(password.value, code.value)
          toast("تم إيقاف التحقق بخطوتين.")
          show()
        } else {
          const res = await api.twofaRecovery(password.value, code.value)
          m.body.replaceChildren(recoveryPanel(res.recoveryCodes), h("p", { class: "field__hint", text: "الرموز القديمة اتلغت." }))
          m.foot.replaceChildren(h("button", { class: "btn btn--primary", type: "button", onclick: show }, "تم"))
        }
      } catch (e) {
        err.textContent = firstError(e)
        err.hidden = false
        code.value = ""
      } finally {
        submit.disabled = false
      }
    } },
    h("p", { text: disable
      ? "بعد الإيقاف، كلمة المرور لوحدها هتكفي للدخول. أكّد بكلمة المرور ورمز من التطبيق."
      : "الرموز الحالية هتتلغي وهيظهر مكانها 10 رموز جديدة. أكّد بكلمة المرور ورمز من التطبيق." }),
    field("tf-pass", "كلمة المرور", password),
    field("tf-code", "رمز التطبيق (أو رمز استرداد)", code),
    err)
    m.body.replaceChildren(form)
    m.foot.replaceChildren(submit, h("button", { class: "btn", type: "button", onclick: show }, "رجوع"))
    password.focus()
  }

  show()
  return m
}
