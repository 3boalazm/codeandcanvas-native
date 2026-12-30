// API client. Same-origin only; the CSRF token comes from ?r=session and is re-sent on every write.

const ENDPOINT = new URL("../admin-api/index.php", location.href).pathname

export class ApiError extends Error {
  constructor(status, code, message, errors = {}, extra = {}) {
    super(message)
    this.status = status
    this.code = code
    this.errors = errors
    this.extra = extra   // anything else the server attached to the error (e.g. activationUrl for a disabled Google API)
  }
}

let csrf = ""
let onUnauthorized = () => {}

export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn }
/** Uploads sit outside the public folder; the API streams them to signed-in users only. */
export const uploadUrl = (path) => `${ENDPOINT}?r=media_file&p=${encodeURIComponent(String(path))}`

/**
 * Re-read the CSRF token of the session the browser's cookie points to right now. Never throws.
 * When the server starts a fresh session (2 h idle limit, session cleanup, another tab signing out) the token we
 * hold belongs to the old one, so every write — the sign-in form included — would be refused with bad_csrf.
 */
async function refreshCsrf() {
  try {
    const data = await request("session")
    if (typeof data?.csrf === "string" && data.csrf) csrf = data.csrf
    return true
  } catch {
    return false
  }
}

async function request(route, opts = {}, retried = false) {
  const { method = "GET", query = {}, body, form } = opts
  const qs = new URLSearchParams({ r: route })
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== "") qs.set(k, String(v))
  const headers = {}
  if (method !== "GET") headers["x-csrf-token"] = csrf
  let payload
  if (form) payload = form
  else if (body !== undefined) {
    headers["content-type"] = "application/json"
    payload = JSON.stringify(body)
  }
  let res
  try {
    res = await fetch(`${ENDPOINT}?${qs}`, { method, headers, body: payload, credentials: "same-origin" })
  } catch {
    throw new ApiError(0, "network", "تعذّر الاتصال بالخادم. تحقق من الإنترنت وحاول مرة أخرى.")
  }
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { /* non-JSON (e.g. PHP fatal page) */ }
  if (!res.ok) {
    const err = json?.error ?? {}
    const error = new ApiError(res.status, err.code ?? "http_" + res.status, err.message ?? `خطأ غير متوقع (${res.status}).`, err.errors ?? {}, err)
    // The server refuses a stale token before it does anything, so sending the request once more with the new one is safe.
    if (res.status === 403 && error.code === "bad_csrf" && !retried && await refreshCsrf()) return request(route, opts, true)
    if (res.status === 401 && route !== "login" && route !== "login_2fa" && route !== "session") {
      await refreshCsrf()   // the sign-in form that appears next must start with a token that matches the new session
      onUnauthorized()
    }
    throw error
  }
  if (json === null) throw new ApiError(res.status, "bad_response", "استجابة غير صالحة من الخادم. تأكد أن PHP 8.1+ شغّال.")
  return json
}

export const api = {
  async session() {
    const data = await request("session")
    csrf = data.csrf
    return data
  },
  async login(email, password) {
    const data = await request("login", { method: "POST", body: { email, password } })
    csrf = data.csrf
    return data
  },
  // second step of a sign-in when the account has two-factor on (lib/TwoFactor.php)
  async login2fa(code) {
    const data = await request("login_2fa", { method: "POST", body: { code } })
    csrf = data.csrf
    return data
  },
  twofaStatus: () => request("twofa_status"),
  twofaSetup: () => request("twofa_setup", { method: "POST", body: {} }),
  twofaEnable: (code) => request("twofa_enable", { method: "POST", body: { code } }),
  twofaDisable: (password, code) => request("twofa_disable", { method: "POST", body: { password, code } }),
  twofaRecovery: (password, code) => request("twofa_recovery", { method: "POST", body: { password, code } }),
  resetUserTwofa: (id) => request("user_2fa_reset", { method: "POST", query: { id }, body: {} }),
  logout: () => request("logout", { method: "POST" }),
  requestSetup: () => request("setup_request", { method: "POST", body: {} }),
  setup: (body) => request("setup", { method: "POST", body }),
  meta: () => request("meta"),
  dashboard: () => request("dashboard"),
  list: (c, query) => request("list", { query: { c, ...query } }),
  options: (c) => request("options", { query: { c } }).then((r) => r.options),
  doc: (c, id) => request("doc", { query: { c, id } }),
  save: (c, id, body) => request("save", { method: "POST", query: { c, id }, body }),
  remove: (c, id) => request("delete", { method: "POST", query: { c, id } }),
  getGlobal: (k) => request("global", { query: { k } }),
  saveGlobal: (k, body) => request("global_save", { method: "POST", query: { k }, body }),
  upload(file, alt) {
    const form = new FormData()
    form.append("file", file)
    if (alt) form.append("alt", alt)
    return request("upload", { method: "POST", form })
  },
  leadAction: (id, body) => request("lead_action", { method: "POST", query: { id }, body }),
  leadProject: (id) => request("lead_project", { method: "POST", query: { id }, body: {} }),
  leadsCsvUrl: () => `${ENDPOINT}?r=leads_csv`,
  googleStatus: () => request("google_status"),
  googleConnect: () => request("google_connect", { method: "POST", body: {} }),
  googleDisconnect: () => request("google_disconnect", { method: "POST", body: {} }),
  googleProperties: (refresh = false) => request("google_properties", { query: { refresh: refresh ? 1 : "" } }),
  googleSelect: (body) => request("google_select", { method: "POST", body }),
  googleReport: (section, { days, strategy, refresh } = {}) => request("google_report", { query: { section, days, strategy, refresh: refresh ? 1 : "" } }),
  users: () => request("users").then((r) => r.users),
  saveUser: (id, body) => request("user_save", { method: "POST", query: { id }, body }),
  removeUser: (id) => request("user_delete", { method: "POST", query: { id } }),
}
