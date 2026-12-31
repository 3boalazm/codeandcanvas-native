/**
 * Exercises the studio admin (server/admin + server/php/admin) on PHP's built-in server with a throwaway data folder.
 *   node scripts/smoke-admin.mjs          run the checks       (needs php-cli with pdo_sqlite, mbstring, gd, fileinfo)
 *   node scripts/smoke-admin.mjs --demo   fill it with made-up data and keep it running at http://127.0.0.1:8124/admin/
 */
import { spawn } from 'node:child_process';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const DEMO = process.argv.includes('--demo');
const PORT = Number(process.env.PORT || 8124);
const T = mkdtempSync(join(tmpdir(), 'cc-admin-'));
const DATA = join(T, 'cc-data');
const SITE = join(T, 'site');
mkdirSync(join(SITE, 'assets'), { recursive: true });
mkdirSync(DATA, { mode: 0o700 });
cpSync(join(ROOT, 'server/admin'), join(SITE, 'admin'), { recursive: true });
cpSync(join(ROOT, 'server/php/admin'), join(SITE, 'admin-api'), { recursive: true });
for (const d of ['brand', 'fonts']) cpSync(join(ROOT, 'assets', d), join(SITE, 'assets', d), { recursive: true, filter: (s) => !s.includes('Brand Owners') });
writeFileSync(join(T, 'sendmail'), `#!/bin/sh\ncat >> "${T}/mail.txt"\n`);
chmodSync(join(T, 'sendmail'), 0o755);

const php = spawn('php', ['-d', `sendmail_path=${T}/sendmail`, '-d', `error_log=${T}/php.log`, '-S', `127.0.0.1:${PORT}`, '-t', SITE],
  { env: { ...process.env, CC_DATA_DIR: DATA, PHP_CLI_SERVER_WORKERS: '4' }, stdio: 'ignore' });
const stop = () => { php.kill(); rmSync(T, { recursive: true, force: true }); };
process.on('SIGINT', () => { stop(); process.exit(0); });
process.on('SIGTERM', () => { stop(); process.exit(0); });

/** One browser: its own cookie and CSRF token. */
function client() {
  let cookie = '';
  let csrf = '';
  return async function call(route, { body, form, headers = {}, raw = false } = {}) {
    const write = body !== undefined || form;
    const res = await fetch(`http://127.0.0.1:${PORT}/admin-api/index.php?r=${route}`, {
      method: write ? 'POST' : 'GET',
      headers: { ...(cookie && { cookie }), ...(write && { 'x-csrf-token': csrf }), ...(body !== undefined && { 'content-type': 'application/json' }), ...headers },
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
    const set = res.headers.getSetCookie().map((c) => c.split(';')[0]).filter((c) => c.startsWith('cc_admin=')).pop();
    if (set) cookie = set;
    if (raw) return { status: res.status, headers: res.headers, text: await res.text() };
    const json = await res.json().catch(() => null);
    if (json?.csrf) csrf = json.csrf;
    return { status: res.status, json };
  };
}

let failed = 0;
function ok(name, pass, detail) {
  if (!pass) failed++;
  if (!DEMO || !pass) console.log(`${pass ? '✓' : '✗'} ${name}${pass ? '' : ` — ${JSON.stringify(detail)?.slice(0, 400)}`}`);
}
const leadFile = (at) => join(DATA, `leads-${at.toISOString().slice(0, 7)}.jsonl`);
let seq = 0;
function siteLead(o = {}, at = new Date()) {
  const row = { id: `lead-${Date.now()}-${++seq}`, kind: 'contact', createdAt: at.toISOString(), name: 'سارة تجربة', email: `t${seq}@example.com`, phone: '0501234567', organization: 'عيادة تجريبية', inquiry: 'MA-03', message: 'محتاجين موقع', lang: 'ar', page: '/ar/contact/', ...o };
  appendFileSync(leadFile(at), JSON.stringify(row) + '\n');
  return row.id;
}
const PASS = 'Smoke-test-pass-93';

async function boot() {
  for (let i = 0; i < 40; i++) {
    try { await fetch(`http://127.0.0.1:${PORT}/admin/`); return; } catch { await new Promise((r) => setTimeout(r, 150)); }
  }
  throw new Error('php did not start');
}

async function firstAdmin() {
  const admin = client();
  let r = await admin('session');
  ok('new install asks for setup', r.json?.setupRequired === true, r);
  r = await admin('setup', { body: { token: 'WRONG', email: 'admin@example.com', name: 'مدير تجربة', password: PASS } });
  ok('setup is closed without the code', r.status === 403, r);
  r = await admin('setup_request', { body: {} });
  ok('setup code can be requested', r.status === 200 && r.json.sent === true, r);
  const to = readFileSync(join(T, 'mail.txt'), 'utf8').match(/^To: (.*)$/m)?.[1] ?? '';
  ok('the code is mailed to both studio addresses', to.includes('info@codeandcanvas.net') && to.includes('contact@codeandcanvas.net'), to);
  ok('the code never appears in the response', !JSON.stringify(r.json).match(/[A-F0-9]{6}-/), r);
  const token = readFileSync(join(DATA, 'admin/setup-code.txt'), 'utf8').trim();
  r = await admin('setup', { body: { token, email: 'admin@example.com', name: 'مدير تجربة', password: PASS } });
  ok('the code creates the first admin', r.status === 201, r);
  ok('the code file is gone after use', !existsSync(join(DATA, 'admin/setup-code.txt')));
  r = await admin('setup_request', { body: {} });
  ok('setup closes for good', r.status === 409, r);
  await admin('session');
  r = await admin('login', { body: { email: 'admin@example.com', password: PASS } });
  ok('admin signs in', r.status === 200 && r.json.user?.role === 'admin', r);
  return admin;
}

async function checks() {
  const guest = client();
  await guest('session');
  let r = await guest('dashboard');
  ok('dashboard needs an account', r.status === 401, r);
  const admin = await firstAdmin();
  r = await admin('lead_action&id=1', { body: { action: 'reply' }, headers: { 'x-csrf-token': 'nope' } });
  ok('a write without the CSRF token is refused', r.status === 403, r);
  r = await admin('logout', { body: {}, headers: { origin: 'https://evil.example' } });
  ok('a write from another origin is refused', r.status === 403, r);

  const siteId = siteLead({ name: '<img src=x onerror=alert(1)>', message: '=HYPERLINK("http://evil.example")', extra: { budget: '+100' } });
  siteLead({ kind: 'newsletter', email: 'n@example.com' });
  siteLead({ kind: 'career', name: 'مصمم' });
  const old = new Date(); old.setMonth(old.getMonth() - 26);
  siteLead({ name: 'قديم' }, old);
  r = await admin('list&c=leads');
  ok('website lead arrives, expired one does not', r.json?.total === 1, r);
  const lead = r.json.docs[0];
  ok('lead is linked to the service it asked for', lead.service?.code === 'MA-03', lead);
  r = await admin('list&c=subscribers'); ok('newsletter sign-up arrives', r.json?.total === 1, r);
  r = await admin('list&c=applications'); ok('career form arrives', r.json?.total === 1, r);
  r = await admin('list&c=services'); ok('service catalogue is seeded', r.json?.total === 23, r.json?.total);

  r = await admin('leads_csv', { raw: true });
  ok('CSV export neutralises formulas', r.status === 200 && r.text.includes('"\'=HYPERLINK'), r.text);
  const act = (id, body) => admin(`lead_action&id=${id}`, { body });
  r = await act(lead.id, { action: 'reply' }); ok('reply → qualified', r.json?.status === 'qualified', r);
  r = await act(lead.id, { action: 'reply' }); ok('replying twice is refused', r.status === 409, r);
  r = await act(lead.id, { action: 'propose', value: 'abc' }); ok('a non-numeric value is refused', r.status === 422, r);
  r = await act(lead.id, { action: 'propose', value: '1200' }); ok('proposal carries a value', r.json?.status === 'proposal' && r.json.data.value === 1200, r);
  r = await admin(`lead_project&id=${lead.id}`, { body: {} }); ok('no project before the deal', r.status === 409, r);
  r = await act(lead.id, { action: 'win', value: '1500' }); ok('deal is recorded', r.json?.status === 'won' && Boolean(r.json.data.wonAt), r);
  r = await admin(`lead_project&id=${lead.id}`, { body: {} }); ok('won lead becomes a project', r.status === 201 && r.json.projectId > 0, r);
  r = await admin('dashboard');
  ok('dashboard counts the deal', r.json?.insights?.revenue?.month?.total === 1500 && r.json.insights.pipeline.won === 1, r.json?.insights?.revenue?.month);

  r = await admin(`delete&c=leads&id=${lead.id}`, { body: {} }); ok('lead can be erased', r.status === 200, r);
  ok('erasing removes it from the form file too', !readFileSync(leadFile(new Date()), 'utf8').includes(siteId));
  siteLead({ name: 'تاني' });
  r = await admin('list&c=leads'); ok('erased lead does not come back', r.json?.total === 1 && r.json.docs[0].data.name === 'تاني', r);

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  let form = new FormData(); form.append('file', new Blob([png], { type: 'image/png' }), 'dot.png'); form.append('alt', 'نقطة');
  r = await admin('upload', { form }); ok('image uploads', r.status === 201, r);
  const path = r.json?.path ?? r.json?.data?.path;
  form = new FormData(); form.append('file', new Blob(['<?php echo 1;'], { type: 'image/png' }), 'x.png');
  r = await admin('upload', { form }); ok('a script dressed as an image is refused', r.status >= 400 && r.status < 500, r);
  r = await admin(`media_file&p=${encodeURIComponent(path)}`, { raw: true }); ok('uploaded image opens for the team', r.status === 200 && r.headers.get('content-type') === 'image/png', { path, s: r.status });
  r = await guest(`media_file&p=${encodeURIComponent(path)}`); ok('and for nobody else', r.status === 401, r);
  r = await admin('media_file&p=../secret.key'); ok('media path cannot climb out of the folder', r.status === 404 || r.status === 400, r);

  r = await admin('user_save', { body: { email: 'editor@example.com', name: 'محرر', password: PASS, role: 'editor' } }); ok('admin adds an editor', r.status === 201, r);
  const editor = client(); await editor('session'); await editor('login', { body: { email: 'editor@example.com', password: PASS } });
  for (const route of ['list&c=leads', 'list&c=clients', 'leads_csv', 'users']) { r = await editor(route); ok(`editor cannot open ${route}`, r.status === 403 || r.status === 404, r); }
  r = await editor('dashboard'); ok('editor dashboard has no leads or money', r.status === 200 && !r.json.insights.pipeline && !r.json.insights.revenue && !r.json.counts.leads, Object.keys(r.json?.insights ?? {}));
  r = await editor('save&c=posts', { body: { title: 'بوست', status: 'idea' } }); ok('editor writes content', r.status === 201, r);

  const brute = client(); await brute('session');
  let last; for (let i = 0; i < 6; i++) last = await brute('login', { body: { email: 'editor@example.com', password: 'wrong-password' } });
  ok('repeated wrong passwords lock the account', last.status === 423, last);
  ok('a daily database copy exists', readdirSync(join(DATA, 'admin/backups')).length === 1);
  const log = existsSync(join(T, 'php.log')) ? readFileSync(join(T, 'php.log'), 'utf8') : '';
  ok('no PHP warnings or errors', !/CC admin|PHP (Warning|Fatal|Notice|Deprecated)/.test(log), log);
}

/** Made-up studio data, spread over the last two months. */
async function demo() {
  const day = 864e5;
  const names = ['عميل تجريبي أ', 'عميل تجريبي ب', 'عميل تجريبي ج', 'عميل تجريبي د', 'عميل تجريبي هـ', 'عميل تجريبي و', 'عميل تجريبي ز', 'عميل تجريبي ح'];
  const orgs = ['عيادة النموذج', 'مركز المثال', 'شركة العينة', 'متجر التجربة', ''];
  const codes = JSON.parse(readFileSync(join(ROOT, 'server/php/admin/schema/services.json'), 'utf8')).map((s) => s.code);
  const N = 46;
  for (let i = 0; i < N; i++) {
    siteLead({ name: names[i % 8], organization: orgs[i % 5], inquiry: codes[[2, 2, 5, 2, 9, 5, 14, 9][i % 8]], phone: `05012345${10 + i}` }, new Date(Date.now() - (N - i) * 1.15 * day + (i % 5) * 36e5));
  }
  const admin = await firstAdmin();
  const { docs } = (await admin('list&c=leads&sort=created')).json;
  const all = [...docs];
  for (let p = 2; p < 10; p++) { const d = (await admin(`list&c=leads&sort=created&page=${p}`)).json; if (!d.docs.length || d.page !== p) break; all.push(...d.docs); }
  const act = (id, body) => admin(`lead_action&id=${id}`, { body });
  for (const [i, l] of all.entries()) {
    if (i < 5) continue;
    if (i % 6 === 0) { await act(l.id, { action: 'lose', note: 'الميزانية' }); continue; }
    await act(l.id, { action: 'reply' });
    if (i % 5 !== 1) await act(l.id, { action: 'propose', value: 400 + (i * 137) % 2600 });
    if (i % 3 === 2 || i > 26) await act(l.id, { action: 'win' });
  }
  const mk = async (c, body) => (await admin(`save&c=${c}`, { body })).json?.id;
  const iso = (d) => new Date(Date.now() + d * day).toISOString().slice(0, 10);
  for (const [t, s, due] of [['هوية عيادة النموذج', 'in_progress', 2], ['موقع مركز المثال', 'review', 9], ['متجر شركة العينة', 'in_progress', 24], ['حملة إطلاق تجريبية', 'planning', 31], ['دليل خدمات تجريبي', 'delivered', -12]]) {
    await mk('projects', { title: t, status: s, startDate: iso(-20), dueDate: iso(due), value: 1200 });
  }
  for (const [n, src] of [['عميل واتساب', 'whatsapp'], ['عميل ترشيح', 'referral'], ['عميل مكالمة', 'call'], ['عميل سوشيال', 'social'], ['عميل ترشيح 2', 'referral']]) await mk('leads', { name: n, phone: '01001234567', source: src, message: 'طلب تجريبي' });
  for (const [t, s, d] of [['بوست تجريبي أول', 'ready', 1], ['ريل تجريبي', 'draft', 3], ['مقال تجريبي', 'idea', 6]]) await mk('posts', { title: t, status: s, publishAt: iso(d) });
  // Everything above was stamped "now": spread replies and deals over time so the charts have something to draw.
  const fix = spawn('php', ['-r', `$p=new PDO('sqlite:${DATA}/admin/admin.sqlite');foreach($p->query("SELECT id,data,created_at FROM documents WHERE collection='leads'")->fetchAll() as $r){$d=json_decode($r['data'],true);$c=strtotime($r['created_at'].' UTC');if(isset($d['respondedAt']))$d['respondedAt']=gmdate('Y-m-d\\TH:i:s\\Z',$c+3600*(1+$r['id']%7));if(isset($d['wonAt']))$d['wonAt']=gmdate('Y-m-d\\TH:i:s\\Z',min(time(),$c+86400*(1+$r['id']%4)));$p->prepare('UPDATE documents SET data=? WHERE id=?')->execute([json_encode($d,JSON_UNESCAPED_UNICODE),$r['id']]);}`], { stdio: 'inherit' });
  await new Promise((r) => fix.on('close', r));
  await admin('user_save', { body: { email: 'editor@example.com', name: 'محرر تجربة', password: PASS, role: 'editor' } });
  console.log(`http://127.0.0.1:${PORT}/admin/   admin@example.com or editor@example.com / ${PASS}   (Ctrl+C stops it and deletes the data)`);
}

try {
  await boot();
  if (DEMO) await demo();
  else await checks();
} catch (e) { console.error(e); failed++; }
if (!DEMO || failed) {
  if (failed && existsSync(join(T, 'php.log'))) console.log(readFileSync(join(T, 'php.log'), 'utf8').slice(-3000));
  stop();
  if (!DEMO) console.log(failed ? `${failed} check(s) failed` : 'Studio admin: all checks passed');
  process.exit(failed ? 1 : 0);
}
