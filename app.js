(function () {
'use strict';
const CFG = window.APP_CONFIG;
const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'asset-survey-auth' },
});

// ---------- กติกา User Name / Password ----------
// User Name = ชื่อภาษาอังกฤษ + "." + 2 ตัวอักษรแรกของนามสกุล เช่น Atiwat.su
const USER_RE = /^[A-Za-z][A-Za-z'-]*(?: [A-Za-z'-]+)*\.[A-Za-z]{2}$/;
const EMP_RE = /^[A-Za-z0-9]{4,10}$/;
// 6–16 ตัว ต้องมีพิมพ์เล็ก พิมพ์ใหญ่ และตัวเลข
const PASS_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d]{6,16}$/;
const PASS_MSG = 'Password ต้องยาว 6–16 ตัว มีตัวพิมพ์เล็ก ตัวพิมพ์ใหญ่ และตัวเลข';
const cleanUser = s => String(s || '').trim().replace(/\s+/g, ' ');
const cleanEmp = s => String(s || '').trim().toUpperCase();
const emailFor = (emp, user) => `${emp}.${user}@${CFG.emailDomain}`.toLowerCase();
const passChecks = p => ({ len: p.length >= 6 && p.length <= 16, lower: /[a-z]/.test(p), upper: /[A-Z]/.test(p),
  digit: /\d/.test(p), only: p.length > 0 && /^[A-Za-z\d]+$/.test(p) });
const RULES_HTML = `<ul class="rules" id="pwRules">
  <li data-r="len">6–16 ตัว</li><li data-r="lower">มีตัวพิมพ์เล็ก (a–z)</li><li data-r="upper">มีตัวพิมพ์ใหญ่ (A–Z)</li>
  <li data-r="digit">มีตัวเลข (0–9)</li><li data-r="only">ใช้เฉพาะตัวอักษรภาษาอังกฤษและตัวเลข</li></ul>`;
function bindRules(input, root = document) {
  const upd = () => { const r = passChecks(input.value); root.querySelectorAll('#pwRules li').forEach(li => li.classList.toggle('ok', r[li.dataset.r])); };
  input.addEventListener('input', upd);
}

// ---------- ข้อความ / รูปแบบ ----------
const RESULT = {
  found_ok: { label: 'พบ ใช้งานได้', tone: 'p-ok', ic: '✓', color: 'var(--ok)' },
  found_damaged: { label: 'พบ ชำรุด', tone: 'p-warn', ic: '!', color: 'var(--warn)' },
  not_found: { label: 'ไม่พบ', tone: 'p-crit', ic: '✕', color: 'var(--crit)' },
  other: { label: 'อื่นๆ', tone: 'p-sky', ic: '…', color: 'var(--sky)' },
};
const CLASS_NAME = {
  Z101:'ที่ดิน', Z111:'ส่วนปรับปรุงที่ดิน', Z131:'ส่วนปรับปรุงสิทธิการเช่า', Z201:'อาคาร', Z202:'อาคารและสิ่งปลูกสร้าง',
  Z211:'ส่วนปรับปรุงอาคาร', Z222:'ส่วนปรับปรุงอาคารสำนักงาน', Z232:'อาคาร/ส่วนปรับปรุงหน่วยงาน', Z241:'โกดัง ลาน ท่าเทียบเรือ',
  Z251:'ส่วนปรับปรุงท่าเทียบเรือ', Z261:'งานระบบและส่วนปรับปรุง', Z262:'ระบบไฟฟ้า ประปา สื่อสาร', Z301:'เครื่องจักร',
  Z311:'เครื่องมือและอุปกรณ์', Z321:'ตู้คอนเทนเนอร์และถังบรรจุ', Z331:'เรือ', Z341:'ส่วนปรับปรุงเรือ',
  Z401:'รถบรรทุก รถหัวลาก หางพ่วง', Z411:'ส่วนปรับปรุงรถบรรทุก', Z421:'ยานพาหนะ', Z422:'รถยนต์และยานพาหนะอื่น',
  Z501:'เฟอร์นิเจอร์', Z502:'เฟอร์นิเจอร์และเครื่องตกแต่ง', Z511:'เครื่องใช้สำนักงาน', Z512:'เครื่องใช้ไฟฟ้าและอุปกรณ์สำนักงาน',
  Z521:'คอมพิวเตอร์และอุปกรณ์ต่อพ่วง', Z522:'อุปกรณ์เครือข่ายและคอมพิวเตอร์', Z801:'ลิขสิทธิ์ซอฟต์แวร์', Z802:'โปรแกรมคอมพิวเตอร์',
  Z910:'งานระหว่างก่อสร้าง', Z990:'สินทรัพย์มูลค่าต่ำ',
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const fmtN = n => Number(n || 0).toLocaleString('en-US');
const fmtD = iso => iso ? `${iso.slice(8,10)}/${iso.slice(5,7)}/${iso.slice(0,4)}` : '–';
const fmtDT = ts => { if (!ts) return '–'; const d = new Date(ts);
  return d.toLocaleString('th-TH', { day:'2-digit', month:'short', year:'numeric', hour:'2-digit', minute:'2-digit' }); };
const resultPill = r => r ? `<span class="pill ${RESULT[r].tone}">${RESULT[r].label}</span>` : `<span class="pill p-idle">ยังไม่สำรวจ</span>`;
const $ = (s, el = document) => el.querySelector(s);
const app = $('#app');

let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2600); }
async function copyText(text, ok) {
  try { await navigator.clipboard.writeText(text); toast(ok); }
  catch { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    let done = false; try { done = document.execCommand('copy'); } catch {} ta.remove(); toast(done ? ok : 'คัดลอกไม่สำเร็จ'); }
}
const errText = e => (e && (e.message || e.error_description || e.error)) || String(e);

// ---------- state ----------
const S = { me: null, tab: 'search', q: '', company: '', filter: 'all', rows: [], total: 0, page: 0, loading: false,
  companies: [], stats: null, surveyScope: 'mine', jobs: null, jobId: null, jobFilter: 'open', jobsSeg: 'jobs',
  dashDim: 'company', dashCo: '', printMode: 'all' };
try { S.company = localStorage.getItem('asset-survey.company') || ''; S.jobId = +localStorage.getItem('asset-survey.job') || null; } catch {}

// ---------- auth ----------
async function boot() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return renderAuth('login');
  const ok = await loadMe();
  if (!ok) return renderAuth('login');
  renderShell();
}
async function loadMe() {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return false;
  const { data: p, error } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (error || !p) { await sb.auth.signOut(); return false; }
  if (!p.active) { await sb.auth.signOut(); throw new Error('บัญชีนี้ถูกปิดสิทธิ์การใช้งาน กรุณาติดต่อผู้ดูแลระบบ'); }
  S.me = p; return true;
}

const GUIDE_HTML = `<details class="card guide" id="guide">
  <summary><b>วิธีสร้างบัญชีและขอสิทธิ์ใช้งาน</b></summary>
  <ol>
    <li><b>ขอสิทธิ์ก่อนสร้างบัญชี</b> แจ้งผู้ดูแลระบบ (Admin) ฝ่ายบัญชีทรัพย์สิน พร้อมชื่อ–นามสกุล รหัสพนักงาน และบริษัท
      Admin จะเปิดสิทธิ์ให้ตามรายชื่อพนักงาน</li>
    <li><b>User Name</b> = ชื่อภาษาอังกฤษ ตามด้วยจุด และ 2 ตัวอักษรแรกของนามสกุลภาษาอังกฤษ<br>
      เช่น Atiwat Suktam → <span class="mono">Atiwat.su</span> (ตัวพิมพ์เล็ก/ใหญ่ไม่มีผล)</li>
    <li><b>รหัสพนักงาน</b> ตามที่อยู่ในระบบ HR เช่น <span class="mono">220358</span></li>
    <li><b>Password</b> ตั้งเอง ยาว 6–16 ตัว ต้องมีตัวพิมพ์เล็ก ตัวพิมพ์ใหญ่ และตัวเลข เช่น <span class="mono">Ab1234</span></li>
    <li>กด <b>สร้างบัญชีใหม่</b> กรอกข้อมูลตามข้อ 2–4 ระบบจะตรวจกับรายชื่อพนักงานแล้วเข้าสู่ระบบให้ทันที</li>
    <li><b>ลืม Password</b> ติดต่อ Admin เพื่อตั้ง Password ใหม่ แล้วเปลี่ยนเองได้ที่แท็บ “บัญชี”</li>
  </ol>
  <p class="small muted">ระบบตรวจว่า User Name และรหัสพนักงานตรงกับรายชื่อที่ Admin เปิดสิทธิ์ ถ้าชื่อภาษาอังกฤษในระบบสะกดต่างจากที่ใช้ ให้แจ้ง Admin แก้ไข</p>
</details>`;

function renderAuth(mode, msg) {
  const signup = mode === 'signup';
  app.innerHTML = `<div class="auth pad">
    <div class="hero"><div class="mark">AS</div><h1>Asset Survey</h1>
      <div class="muted">ค้นหาสินทรัพย์และแจ้งผลการสำรวจผ่านมือถือ</div>
      <div class="beta">App อยู่ระหว่างการทดลองใช้งาน</div></div>
    <form class="card" id="authForm" novalidate>
      <h2 class="title" style="margin-top:0">${signup ? 'สร้างบัญชีใหม่' : 'เข้าสู่ระบบ'}</h2>
      <label class="lb" for="aUser">User Name</label>
      <input class="input" id="aUser" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="เช่น Atiwat.su" required>
      <div class="help">ชื่อภาษาอังกฤษ.2 ตัวแรกของนามสกุล</div>
      <label class="lb" for="aEmp">รหัสพนักงาน</label>
      <input class="input mono" id="aEmp" inputmode="text" autocapitalize="characters" autocomplete="off" placeholder="เช่น 220358" required>
      <label class="lb" for="aPass">Password</label>
      <input class="input" id="aPass" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required>
      ${signup ? `${RULES_HTML}
        <label class="lb" for="aPass2">ยืนยัน Password</label>
        <input class="input" id="aPass2" type="password" autocomplete="new-password" required>` : ''}
      <div class="err" id="authErr" ${msg ? '' : 'hidden'}>${esc(msg || '')}</div>
      <button class="btn primary block" id="authBtn" style="margin-top:18px">${signup ? 'สร้างบัญชี' : 'เข้าสู่ระบบ'}</button>
    </form>
    <div class="switch">${signup ? 'มีบัญชีแล้ว?' : 'ยังไม่มีบัญชี?'}
      <button class="link" id="authSwitch" type="button">${signup ? 'เข้าสู่ระบบ' : 'สร้างบัญชีใหม่'}</button></div>
    ${GUIDE_HTML}
  </div>`;
  $('#authSwitch').onclick = () => renderAuth(signup ? 'login' : 'signup');
  if (signup) { bindRules($('#aPass')); $('#guide').open = true; }
  const showErr = m => { const e = $('#authErr'); e.textContent = m; e.hidden = !m; };

  $('#authForm').onsubmit = async ev => {
    ev.preventDefault(); showErr('');
    const btn = $('#authBtn'); btn.disabled = true;
    const user = cleanUser($('#aUser').value), emp = cleanEmp($('#aEmp').value), pass = $('#aPass').value;
    try {
      if (!USER_RE.test(user)) throw new Error('User Name ต้องเป็น ชื่อภาษาอังกฤษ.2 ตัวแรกของนามสกุล เช่น Atiwat.su');
      if (!EMP_RE.test(emp)) throw new Error('กรอกรหัสพนักงาน');
      if (signup) {
        if (!PASS_RE.test(pass)) throw new Error(PASS_MSG);
        if (pass !== $('#aPass2').value) throw new Error('Password ทั้งสองช่องไม่ตรงกัน');
        btn.textContent = 'กำลังสร้างบัญชี…';
        const { data, error } = await sb.functions.invoke('account', { body: { action: 'signup', username: user, emp_id: emp, password: pass } });
        if (error) { let m = errText(error); try { m = (await error.context.json()).error || m; } catch {} throw new Error(m); }
        if (!data?.ok) throw new Error(data?.error || 'สร้างบัญชีไม่สำเร็จ');
        const { error: e2 } = await sb.auth.signInWithPassword({ email: emailFor(emp, user), password: pass });
        if (e2) throw e2;
        await loadMe(); toast(`สร้างบัญชี ${data.username} แล้ว${data.role === 'admin' ? ' (Admin)' : ''}`); renderShell();
      } else {
        if (!pass) throw new Error('กรอก Password');
        btn.textContent = 'กำลังเข้าสู่ระบบ…';
        const { error } = await sb.auth.signInWithPassword({ email: emailFor(emp, user), password: pass });
        if (error) throw new Error(/invalid/i.test(error.message) ? 'User Name รหัสพนักงาน หรือ Password ไม่ถูกต้อง' : error.message);
        await loadMe(); renderShell();
      }
    } catch (e) { showErr(errText(e)); btn.disabled = false; btn.textContent = signup ? 'สร้างบัญชี' : 'เข้าสู่ระบบ'; }
  };
}

// ---------- shell ----------
const ICON = {
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  survey: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="m9 12 2 2 4-4M9 7h6"/></svg>',
  admin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6z"/><path d="m9 12 2 2 4-4"/></svg>',
  me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
  jobs: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 3v2h6V3M9 10h6M9 14h6M9 18h3"/></svg>',
  dash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/></svg>',
  report: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8.5 15l2.5 2.5 4.5-5"/></svg>',
  print: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 9V3h10v6M7 18H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7"/></svg>',
};
function renderShell() {
  const isAdmin = S.me.role === 'admin';
  const tabs = [['search', 'ค้นหา'], ['jobs', 'งานสำรวจ'], ['dash', 'แดชบอร์ด'], ['report', 'สรุปผล'], ['print', 'พิมพ์'],
    ...(isAdmin ? [['admin', 'จัดการ']] : [])];
  if (S.tab !== 'me' && !tabs.some(t => t[0] === S.tab)) S.tab = 'search';
  app.innerHTML = `
    <header class="topbar pad noprint"><div class="row">
      <div class="logo"><div class="mark">AS</div><div><b>Asset Survey</b><span>S/4HANA Fixed Assets</span></div></div>
      <button class="who" id="who" type="button" title="บัญชีของฉัน" ${S.tab === 'me' ? 'aria-current="page"' : ''}>${isAdmin ? '★ ' : ''}${esc(S.me.username)}</button></div>
      <div class="beta">App อยู่ระหว่างการทดลองใช้งาน</div></header>
    <main class="pad" id="view"></main>
    <nav class="nav noprint"><div class="in">${tabs.map(([k, l]) =>
      `<button type="button" data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>${ICON[k]}${l}</button>`).join('')}</div></nav>`;
  app.querySelectorAll('.nav button').forEach(b => b.onclick = () => go(b.dataset.tab));
  $('#who').onclick = () => go('me');
  ({ search: viewSearch, jobs: viewJobs, dash: viewDash, report: viewReport, print: viewPrint, admin: viewAdmin, me: viewMe })[S.tab]();
}
function go(tab) { document.querySelectorAll('.sheet').forEach(s => s.remove()); document.body.style.overflow = ''; S.tab = tab; renderShell(); window.scrollTo(0, 0); }

// ---------- ค้นหา ----------
async function viewSearch() {
  const v = $('#view');
  v.innerHTML = `
    <div class="searchbox">${ICON.search}<input class="input" id="q" type="search" enterkeyhint="search" autocomplete="off"
      placeholder="เลขสินทรัพย์ ชื่อ ทะเบียนรถ Location" value="${esc(S.q)}"></div>
    <div class="chips" id="coChips"></div>
    <div class="chips" id="fChips" style="padding-top:2px"></div>
    <div class="progress" id="prog"><div class="muted small">กำลังคำนวณความคืบหน้า…</div></div>
    <div class="count" id="count"></div>
    <div class="list" id="list"></div>
    <div class="more"><button class="btn" id="more" type="button" hidden>แสดงเพิ่ม</button></div>`;
  let t;
  $('#q').addEventListener('input', e => { S.q = e.target.value; clearTimeout(t); t = setTimeout(() => search(true), 300); });
  $('#more').onclick = () => search(false);
  renderFilterChips();
  if (!S.companies.length) {
    const { data } = await sb.rpc('company_list');
    S.companies = data || [];
  }
  renderCompanyChips();
  loadStats();
  if (S.rows.length) renderList(); else search(true);
}
function renderCompanyChips() {
  const el = $('#coChips'); if (!el) return;
  el.innerHTML = `<button class="chip" data-c="" aria-pressed="${!S.company}">ทุกบริษัท</button>` +
    S.companies.map(c => `<button class="chip" data-c="${esc(c.company_code)}" aria-pressed="${S.company === c.company_code}">${esc(c.company_code)} ${esc(c.company_name || '')}</button>`).join('');
  el.onclick = e => { const b = e.target.closest('[data-c]'); if (!b) return; S.company = b.dataset.c;
    try { localStorage.setItem('asset-survey.company', S.company); } catch {}
    renderCompanyChips(); loadStats(); search(true); };
}
function renderFilterChips() {
  const opts = [['all', 'ทั้งหมด'], ['none', 'ยังไม่สำรวจ'], ...Object.entries(RESULT).map(([k, r]) => [k, r.label])];
  const el = $('#fChips');
  el.innerHTML = opts.map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${S.filter === k}">${l}</button>`).join('');
  el.onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; S.filter = b.dataset.f; renderFilterChips(); search(true); };
}
async function loadStats() {
  const el = $('#prog'); if (!el) return;
  const { data, error } = await sb.rpc('survey_stats', { p_company: S.company || null });
  if (error || !data?.[0]) { el.innerHTML = `<div class="muted small">ยังโหลดความคืบหน้าไม่ได้</div>`; return; }
  const s = data[0]; S.stats = s;
  const pct = s.total ? (s.surveyed / s.total * 100) : 0;
  const seg = k => s.total ? (s[k] / s.total * 100).toFixed(2) : 0;
  el.innerHTML = `<div class="top"><div><div class="muted small">สำรวจแล้ว${S.company ? ' · บริษัท ' + esc(S.company) : ''}</div>
      <div class="big">${fmtN(s.surveyed)} <span class="muted small">/ ${fmtN(s.total)} รายการ</span></div></div>
      <div class="big" style="color:var(--mint)">${pct.toFixed(pct < 10 ? 1 : 0)}%</div></div>
    <div class="bar" role="img" aria-label="สำรวจแล้ว ${pct.toFixed(1)} เปอร์เซ็นต์">
      ${Object.keys(RESULT).map(k => `<span style="width:${seg(k)}%;background:${RESULT[k].color}"></span>`).join('')}</div>
    <div class="legend">${Object.entries(RESULT).map(([k, r]) => `<span><i style="background:${r.color}"></i>${r.label} ${fmtN(s[k])}</span>`).join('')}</div>`;
}
const PAGE = 30;
let searchSeq = 0;
async function search(reset) {
  if (reset) { S.page = 0; S.rows = []; }
  const seq = ++searchSeq;
  const more = $('#more'); if (more) { more.disabled = true; more.textContent = 'กำลังโหลด…'; }
  if (reset && $('#list')) $('#list').innerHTML = '<div class="loading">กำลังค้นหา…</div>';
  let q = sb.from('asset_list').select('id,company_code,company_name,asset_no,sub_no,asset_class,description,description2,location,note,license_plate,personnel,last_result,last_surveyed_at', { count: 'exact' });
  S.q.toLowerCase().split(/\s+/).filter(Boolean).forEach(tok => { q = q.ilike('search_text', '%' + tok.replace(/[%_\\]/g, m => '\\' + m) + '%'); });
  if (S.company) q = q.eq('company_code', S.company);
  if (S.filter === 'none') q = q.is('last_result', null); else if (S.filter !== 'all') q = q.eq('last_result', S.filter);
  q = q.order('company_code').order('asset_no').order('sub_no').range(S.page * PAGE, S.page * PAGE + PAGE - 1);
  const { data, count, error } = await q;
  if (seq !== searchSeq) return;
  if (error) { $('#list').innerHTML = `<div class="err">ค้นหาไม่สำเร็จ: ${esc(error.message)}</div>`; return; }
  S.rows = S.rows.concat(data); S.total = count ?? S.rows.length; S.page++;
  renderList();
}
function renderList() {
  const list = $('#list'); if (!list) return;
  $('#count').textContent = `พบ ${fmtN(S.total)} รายการ`;
  list.innerHTML = S.rows.length ? S.rows.map(a => `
    <button class="item" type="button" data-id="${a.id}">
      <div class="r1"><span class="no">${esc(a.asset_no)}${a.sub_no ? '-' + a.sub_no : ''}</span>${resultPill(a.last_result)}</div>
      <div class="desc">${esc(a.description)}</div>
      <div class="meta"><span>${esc(a.company_code)} ${esc(a.company_name || '')}</span><span>📍 ${esc(a.location || '–')}${a.note ? ' · ' + esc(a.note) : ''}</span>
        ${a.license_plate ? `<span class="mono">🚚 ${esc(a.license_plate)}</span>` : ''}</div>
    </button>`).join('') : `<div class="empty">ไม่พบรายการ ลองเปลี่ยนคำค้นหาหรือตัวกรอง</div>`;
  list.onclick = e => { const b = e.target.closest('[data-id]'); if (b) openAsset(+b.dataset.id); };
  const more = $('#more'); more.hidden = S.rows.length >= S.total; more.disabled = false; more.textContent = 'แสดงเพิ่ม';
}

// ---------- sheet ----------
function openSheet(title, bodyHtml, footHtml) {
  const el = document.createElement('div');
  el.className = 'sheet';
  el.innerHTML = `<div class="head pad"><button class="back" type="button" aria-label="กลับ">←</button><b>${esc(title)}</b></div>
    <div class="body pad">${bodyHtml}</div>${footHtml ? `<div class="foot pad"><div class="in">${footHtml}</div></div>` : ''}`;
  document.body.appendChild(el); document.body.style.overflow = 'hidden';
  const close = () => { el.remove(); if (!document.querySelector('.sheet')) document.body.style.overflow = ''; };
  $('.back', el).onclick = close;
  return { el, close };
}

async function openAsset(id, ctx = {}) {
  const sh = openSheet('รายละเอียดสินทรัพย์', '<div class="loading">กำลังโหลด…</div>');
  const [{ data: a, error }, { data: hist }] = await Promise.all([
    sb.from('assets').select('*').eq('id', id).single(),
    sb.from('survey_list').select('*').eq('asset_id', id).order('surveyed_at', { ascending: false }).limit(20),
  ]);
  if (error) { $('.body', sh.el).innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
  const isAdmin = S.me.role === 'admin';
  const kv = (k, v, mono) => `<dt>${k}</dt><dd${mono ? ' class="mono"' : ''}>${v === '' || v == null ? '<span class="muted">–</span>' : esc(v)}</dd>`;
  const body = `
    <div class="muted small">${esc(a.company_code)} ${esc(a.company_name || '')}</div>
    <div class="d-title">${esc(a.description)}</div>
    <div class="mono" style="font-size:17px">${esc(a.asset_no)}-${a.sub_no}</div>
    <div style="margin-top:8px">${resultPill(hist?.[0]?.result)} ${hist?.[0] ? `<span class="muted small">ล่าสุด ${fmtDT(hist[0].surveyed_at)}</span>` : ''}</div>
    <div class="sec">ข้อมูลสินทรัพย์</div>
    <dl class="kv">${kv('Asset Class', a.asset_class + (CLASS_NAME[a.asset_class] ? ' · ' + CLASS_NAME[a.asset_class] : ''))}
      ${kv('Description 2', a.description2)}${kv('Inventory No.', a.inventory_no, 1)}${kv('ทะเบียนรถ', a.license_plate, 1)}
      ${kv('Asset Status', a.status ? a.status + (a.status_name ? ' · ' + a.status_name : '') : '')}${kv('Lifecycle', a.lifecycle)}${kv('วันที่ Capitalize', fmtD(a.cap_date), 1)}${kv('อายุการใช้งาน', a.useful_life ? a.useful_life + ' ปี' : '')}</dl>
    <div class="sec">ที่ตั้งและผู้รับผิดชอบ</div>
    <dl class="kv">${kv('Location', a.location, 1)}${kv('หมายเหตุ', a.note)}${kv('ผู้ถือครอง', a.personnel)}
      ${kv('Cost Center', a.cost_center, 1)}${kv('Profit Center', a.profit_center, 1)}${kv('WBS', a.wbs, 1)}</dl>
    ${a.lease_text || a.agreement_no ? `<div class="sec">สัญญาเช่าซื้อ / เงินกู้</div>
    <dl class="kv">${kv('ประเภทสัญญา', a.lease_text)}${kv('Agreement No.', a.agreement_no, 1)}${kv('Lease Start', fmtD(a.lease_start), 1)}${kv('Lease End', fmtD(a.lease_end), 1)}</dl>` : ''}
    <div class="sec">ประวัติการสำรวจ (${fmtN(hist?.length || 0)})</div>
    <div class="list" id="hist">${(hist || []).map(h => histCard(h)).join('') || '<div class="muted small">ยังไม่มีการสำรวจ</div>'}</div>`;
  $('.body', sh.el).innerHTML = body;
  const foot = document.createElement('div'); foot.className = 'foot pad';
  foot.innerHTML = `<div class="in">${isAdmin ? '<button class="btn" id="aEdit" type="button">แก้ไขข้อมูล</button>' : ''}
    <button class="btn primary" id="aSurvey" type="button">แจ้งผลสำรวจ</button></div>`;
  sh.el.appendChild(foot);
  $('#aSurvey', sh.el).onclick = () => openSurveyForm(a, () => { sh.close(); openAsset(id, ctx); ctx.onSurvey && ctx.onSurvey(); }, ctx.jobId);
  if (isAdmin) $('#aEdit', sh.el).onclick = () => openAssetForm(a, () => { sh.close(); openAsset(id, ctx); });
  loadPhotos(sh.el);
}
function histCard(h) {
  return `<div class="hist"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">${resultPill(h.result)}
      <span class="muted small">${fmtDT(h.surveyed_at)}</span></div>
    <div class="small">โดย ${esc(h.surveyed_by_name || '–')}${h.location_found ? ' · พบที่ ' + esc(h.location_found) : ''}${h.holder ? ' · ผู้ถือครอง ' + esc(h.holder) : ''}</div>
    ${h.remark ? `<div class="small">${esc(h.remark)}</div>` : ''}
    ${h.photo_path ? `<img data-photo="${esc(h.photo_path)}" alt="รูปผลสำรวจ" loading="lazy">` : ''}</div>`;
}
async function loadPhotos(root) {
  const imgs = [...root.querySelectorAll('img[data-photo]')];
  if (!imgs.length) return;
  const { data } = await sb.storage.from('survey-photos').createSignedUrls(imgs.map(i => i.dataset.photo), 3600);
  (data || []).forEach((d, i) => { if (d.signedUrl) imgs[i].src = d.signedUrl; });
}

// ---------- แจ้งผลสำรวจ ----------
function openSurveyForm(a, done, jobId) {
  let result = '', photo = null;
  const sh = openSheet('แจ้งผลสำรวจ', `
    <div class="muted small">${esc(a.company_code)} · <span class="mono">${esc(a.asset_no)}-${a.sub_no}</span></div>
    <div class="d-title" style="font-size:18px">${esc(a.description)}</div>
    <div id="sJobWrap" hidden><label class="lb" for="sJob">งานสำรวจ</label><select id="sJob"></select></div>
    <label class="lb">ผลการสำรวจ</label>
    <div class="results" id="sRes">${Object.entries(RESULT).map(([k, r]) =>
      `<button type="button" class="res" data-r="${k}" aria-pressed="false"><span class="ic" style="color:${r.color}">${r.ic}</span>${r.label}</button>`).join('')}</div>
    <label class="lb" for="sLoc">สถานที่ที่พบ</label>
    <input class="input" id="sLoc" value="${esc(a.location || '')}${a.note ? ' ' + esc(a.note) : ''}">
    <label class="lb" for="sHolder">ผู้ถือครอง / ผู้ใช้งาน</label>
    <input class="input" id="sHolder" value="${esc(a.personnel || '')}">
    <label class="lb" for="sRemark">หมายเหตุ</label>
    <textarea class="input" id="sRemark" rows="3" placeholder="เช่น สภาพ การย้ายที่ตั้ง เลขป้ายที่พบ"></textarea>
    <label class="lb">รูปถ่าย (ไม่บังคับ)</label>
    <label class="photo" for="sPhoto" id="sPhotoBox"><span class="muted">📷 แตะเพื่อถ่ายรูปหรือเลือกรูป</span></label>
    <input id="sPhoto" type="file" accept="image/*" capture="environment" hidden>
    <div class="err" id="sErr" hidden></div>`,
    `<button class="btn primary" id="sSave" type="button">บันทึกผลสำรวจ</button>`);
  const el = sh.el;
  // งานสำรวจที่ยังเปิดอยู่และมีสินทรัพย์นี้
  sb.from('survey_job_assets').select('job_id, survey_jobs!inner(code,title,status)').eq('asset_id', a.id).eq('survey_jobs.status', 'open')
    .then(({ data }) => {
      const list = data || [], sel = $('#sJob', el); if (!sel) return;
      sel.innerHTML = '<option value="">ไม่ระบุงาน</option>' + list.map(x =>
        `<option value="${x.job_id}">${esc(x.survey_jobs.code)} · ${esc(x.survey_jobs.title)}</option>`).join('');
      const def = jobId && list.some(x => x.job_id === jobId) ? jobId : list.length === 1 ? list[0].job_id : '';
      sel.value = def ? String(def) : ''; $('#sJobWrap', el).hidden = !list.length;
    });
  $('#sRes', el).onclick = e => { const b = e.target.closest('[data-r]'); if (!b) return; result = b.dataset.r;
    el.querySelectorAll('.res').forEach(x => x.setAttribute('aria-pressed', String(x === b))); };
  $('#sPhoto', el).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { photo = await shrinkImage(f, 1280, 0.8); $('#sPhotoBox', el).innerHTML = `<img src="${URL.createObjectURL(photo)}" alt="รูปที่เลือก">`; }
    catch { toast('อ่านรูปไม่ได้ ลองเลือกรูปอื่น'); }
  };
  $('#sSave', el).onclick = async () => {
    const err = $('#sErr', el); err.hidden = true;
    if (!result) { err.textContent = 'เลือกผลการสำรวจก่อนบันทึก'; err.hidden = false; return; }
    const btn = $('#sSave', el); btn.disabled = true; btn.textContent = 'กำลังบันทึก…';
    try {
      let photo_path = null;
      if (photo) {
        photo_path = `${S.me.id}/${a.id}-${Date.now()}.jpg`;
        const { error } = await sb.storage.from('survey-photos').upload(photo_path, photo, { contentType: 'image/jpeg' });
        if (error) throw error;
      }
      const { error } = await sb.from('surveys').insert({ asset_id: a.id, result, photo_path,
        location_found: $('#sLoc', el).value.trim() || null, holder: $('#sHolder', el).value.trim() || null,
        remark: $('#sRemark', el).value.trim() || null, surveyed_by: S.me.id, job_id: +$('#sJob', el).value || null });
      if (error) throw error;
      toast('บันทึกผลสำรวจแล้ว');
      S.rows = S.rows.map(r => r.id === a.id ? { ...r, last_result: result } : r);
      sh.close(); done && done(); renderList(); loadStats();
    } catch (e) { err.textContent = 'บันทึกไม่สำเร็จ: ' + errText(e); err.hidden = false; btn.disabled = false; btn.textContent = 'บันทึกผลสำรวจ'; }
  };
}
function shrinkImage(file, max, quality) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => b ? resolve(b) : reject(new Error('encode')), 'image/jpeg', quality);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = reject; img.src = URL.createObjectURL(file);
  });
}

// ---------- ผลสำรวจ ----------
async function viewSurveys(v) {
  const isAdmin = S.me.role === 'admin';
  v.innerHTML = `<div class="seg" id="scope" style="margin-top:12px"><button type="button" data-s="mine">ของฉัน</button><button type="button" data-s="all">ทั้งหมด</button></div>
    ${isAdmin ? '<div style="margin-top:10px"><button class="btn sky block" id="sCopy" type="button">⧉ คัดลอกผลสำรวจทั้งหมดไป Excel</button></div>' : ''}
    <div class="count" id="sCount"></div><div class="list" id="sList"><div class="loading">กำลังโหลด…</div></div>`;
  const paint = () => v.querySelectorAll('#scope button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.s === S.surveyScope)));
  paint();
  $('#scope').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; S.surveyScope = b.dataset.s; paint(); load(); };
  if (isAdmin) $('#sCopy').onclick = copySurveys;
  async function load() {
    $('#sList').innerHTML = '<div class="loading">กำลังโหลด…</div>';
    let q = sb.from('survey_list').select('*', { count: 'exact' }).order('surveyed_at', { ascending: false }).limit(100);
    if (S.surveyScope === 'mine') q = q.eq('surveyed_by', S.me.id);
    const { data, count, error } = await q;
    if (error) { $('#sList').innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
    $('#sCount').textContent = `${fmtN(count)} รายการ${count > 100 ? ' (แสดง 100 รายการล่าสุด)' : ''}`;
    $('#sList').innerHTML = data.length ? data.map(h => `<button class="item" type="button" data-id="${h.asset_id}">
        <div class="r1"><span class="no">${esc(h.asset_no)}${h.sub_no ? '-' + h.sub_no : ''}</span>${resultPill(h.result)}</div>
        <div class="desc">${esc(h.description)}</div>
        <div class="meta"><span>${fmtDT(h.surveyed_at)}</span><span>โดย ${esc(h.surveyed_by_name || '–')}</span>${h.location_found ? `<span>📍 ${esc(h.location_found)}</span>` : ''}</div>
      </button>`).join('') : `<div class="empty">ยังไม่มีผลสำรวจ ไปที่แท็บค้นหา เลือกสินทรัพย์ แล้วกด “แจ้งผลสำรวจ”</div>`;
    $('#sList').onclick = e => { const b = e.target.closest('[data-id]'); if (b) openAsset(+b.dataset.id); };
  }
  load();
}
async function copySurveys() {
  const all = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from('survey_list').select('*').order('surveyed_at', { ascending: false }).range(from, from + 999);
    if (error) return toast('โหลดข้อมูลไม่สำเร็จ');
    all.push(...data); if (data.length < 1000) break;
  }
  const head = ['Company Code', 'Asset Number', 'Subnumber', 'Description', 'Location (S/4HANA)', 'ผลสำรวจ', 'สถานที่ที่พบ', 'ผู้ถือครอง', 'หมายเหตุ', 'ผู้สำรวจ', 'วันเวลาที่สำรวจ', 'มีรูป'];
  const clean = v => String(v ?? '').replace(/[\t\r\n]+/g, ' ');
  const lines = all.map(h => [h.company_code, h.asset_no, h.sub_no, h.description, h.location, RESULT[h.result]?.label, h.location_found, h.holder,
    h.remark, h.surveyed_by_name, new Date(h.surveyed_at).toLocaleString('th-TH'), h.photo_path ? 'Y' : ''].map(clean).join('\t'));
  copyText([head.join('\t'), ...lines].join('\n'), `คัดลอก ${fmtN(all.length)} รายการแล้ว วางใน Excel ได้เลย`);
}

// ---------- จัดการ (admin) ----------
function viewAdmin() {
  $('#view').innerHTML = `<h2 class="title">จัดการระบบ</h2>
    <div class="tiles">
      <button class="tile" id="tImport" type="button"><b>นำเข้าไฟล์ S/4HANA</b><span>อัปโหลด CSV เพื่อเพิ่ม/อัปเดตสินทรัพย์ทั้งชุด</span></button>
      <button class="tile" id="tAdd" type="button"><b>เพิ่มสินทรัพย์</b><span>เพิ่มรายการใหม่ทีละรายการ</span></button>
      <button class="tile" id="tUsers" type="button"><b>บัญชีผู้ใช้</b><span>บัญชีที่สร้างแล้ว ตั้ง Password ใหม่ให้ผู้ใช้</span></button>
      <button class="tile" id="tAllow" type="button"><b>รายชื่อพนักงานและสิทธิ์</b><span>เปิด/ปิดสิทธิ์สมัคร ตั้ง Admin นำเข้ารายชื่อพนักงาน</span></button>
    </div>
    <p class="muted small" style="margin-top:14px">แก้ไขหรือลบสินทรัพย์รายตัวได้จากหน้ารายละเอียดสินทรัพย์ในแท็บค้นหา</p>`;
  $('#tImport').onclick = openImport;
  $('#tAdd').onclick = () => openAssetForm(null, () => { S.rows = []; });
  $('#tUsers').onclick = openUsers;
  $('#tAllow').onclick = openStaff;
}

const ASSET_FIELDS = [
  ['company_code', 'Company Code', 1], ['company_name', 'Company Name'], ['asset_no', 'Asset Number', 1], ['sub_no', 'Subnumber', 1],
  ['asset_class', 'Asset Class'], ['description', 'Asset Description', 1], ['description2', 'Asset Description 2'],
  ['inventory_no', 'Inventory Number'], ['cap_date', 'Capitalization Date', 0, 'date'], ['note', 'Additional Note'],
  ['status', 'Asset Status'], ['personnel', 'Personnel Number'], ['cost_center', 'Cost Center'], ['wbs', 'WBS Element'],
  ['profit_center', 'Profit Center'], ['location', 'Asset Location'], ['license_plate', 'License Plate'],
  ['dep_start', 'Depreciation Start', 0, 'date'], ['dep_key', 'Depreciation Key'], ['useful_life', 'Useful Life (ปี)', 0, 'number'],
];
function openAssetForm(a, done) {
  const isNew = !a;
  const sh = openSheet(isNew ? 'เพิ่มสินทรัพย์' : 'แก้ไขสินทรัพย์',
    `<form id="aForm" novalidate>${ASSET_FIELDS.map(([k, l, req, type]) => `
      <label class="lb" for="f_${k}">${l}${req ? ' *' : ''}</label>
      <input class="input${['asset_no', 'sub_no', 'company_code'].includes(k) ? ' mono' : ''}" id="f_${k}" type="${type || 'text'}"
        value="${esc(a?.[k] ?? (k === 'sub_no' ? 0 : ''))}" ${!isNew && ['company_code', 'asset_no', 'sub_no'].includes(k) ? 'readonly' : ''}>`).join('')}
      <div class="err" id="aErr" hidden></div></form>`,
    `${isNew ? '' : '<button class="btn danger" id="aDel" type="button">ลบ</button>'}<button class="btn primary" id="aSave" type="button">บันทึก</button>`);
  const el = sh.el, err = $('#aErr', el);
  $('#aSave', el).onclick = async () => {
    err.hidden = true;
    const row = {};
    ASSET_FIELDS.forEach(([k, , , type]) => { const v = $('#f_' + k, el).value.trim();
      row[k] = v === '' ? null : type === 'number' || k === 'sub_no' ? Number(v) : v; });
    if (!row.company_code || !row.asset_no || !row.description) { err.textContent = 'กรอก Company Code, Asset Number และ Asset Description'; err.hidden = false; return; }
    row.sub_no = row.sub_no || 0; row.updated_at = new Date().toISOString(); row.updated_by = S.me.id;
    const { error } = isNew ? await sb.from('assets').insert(row) : await sb.from('assets').update(row).eq('id', a.id);
    if (error) { err.textContent = /duplicate/.test(error.message) ? 'มีสินทรัพย์เลขนี้ในบริษัทนี้อยู่แล้ว' : error.message; err.hidden = false; return; }
    toast('บันทึกแล้ว'); S.companies = []; sh.close(); done && done();
  };
  if (!isNew) {
    let armed = false;
    $('#aDel', el).onclick = async () => {
      if (!armed) { armed = true; $('#aDel', el).textContent = 'กดอีกครั้งเพื่อยืนยันการลบ'; return; }
      const { error } = await sb.from('assets').delete().eq('id', a.id);
      if (error) { err.textContent = error.message; err.hidden = false; return; }
      toast('ลบสินทรัพย์และผลสำรวจของรายการนี้แล้ว'); S.rows = S.rows.filter(r => r.id !== a.id);
      document.querySelectorAll('.sheet').forEach(s => s.remove()); document.body.style.overflow = ''; renderShell();
    };
  }
}

// นำเข้า CSV จาก S/4HANA รองรับ 2 รูปแบบ
//  - Asset Master Data (UTF-8, มี "Main Asset Number"): อัปเดตชื่อ สถานะ ผู้ถือครอง สัญญา ฯลฯ โดยไม่แตะ Location/Cost Center/ค่าเสื่อมเดิม
//  - Fixed Assets รูปแบบเดิม (TIS-620): อัปเดต Location, Cost Center, WBS, ทะเบียนรถ และค่าเสื่อม
const CSV_MAP_OLD = {
  'Company Code': 'company_code', 'Company Name': 'company_name', 'Asset Number': 'asset_no', 'Asset Subnumber': 'sub_no',
  'Asset Class': 'asset_class', 'Asset Description': 'description', 'Asset Description 2': 'description2', 'Inventory Number': 'inventory_no',
  'Asset Capitalization Date': 'cap_date', 'Additional Note': 'note', 'Asset Status': 'status', 'Personnel Number': 'personnel',
  'Cost Center': 'cost_center', 'WBS Element': 'wbs', 'Profit Center': 'profit_center', 'Asset Location': 'location',
  'License Plate': 'license_plate', 'Depreciation Start Date': 'dep_start', 'Depreciation Key': 'dep_key',
  'Useful Life in Years': 'useful_life', 'Scrap Value Percentage': 'scrap_pct',
};
function parseCsv(t) {
  const rows = []; let r = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true; else if (c === ',') { r.push(f); f = ''; }
    else if (c === '\n') { r.push(f.replace(/\r$/, '')); rows.push(r); r = []; f = ''; } else f += c;
  }
  if (f || r.length) { r.push(f); rows.push(r); }
  return rows.filter(x => x.length > 1 || x[0]);
}
async function readCsvFile(file) {
  const buf = await file.arrayBuffer();
  let txt = new TextDecoder('utf-8').decode(buf);
  if (txt.includes('�')) txt = new TextDecoder('windows-874').decode(buf);
  const [head, ...body] = parseCsv(txt.replace(/^﻿/, ''));
  const h = head.map(x => x.trim());
  return body.filter(r => r.length === h.length).map(r => Object.fromEntries(h.map((k, i) => [k, (r[i] ?? '').trim()])));
}
const isoDate = d => { const m = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(d || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const codeName = v => { const m = /^(\S+)\s+\((.*)\)$/.exec(v || ''); return m ? [m[1], m[2]] : [v || null, null]; };
const nz = v => (v === '' || v == null ? null : v);
function mapAssetRow(g, isNew) {
  if (isNew) {
    const [cc, cn] = codeName(g['Company Code']), [cls, clsName] = codeName(g['Asset Class']), [st, stName] = codeName(g['AssetStatus']);
    return {
      company_code: cc, company_name: cn, asset_no: g['Main Asset Number'], sub_no: Number(g['Asset Subnumber']) || 0,
      asset_class: nz(cls), class_name: nz(clsName), description: nz(g['Asset Description']), description2: nz(g['Additional Description']),
      inventory_no: nz(g['Inventory Number']), note: nz(g['Additional Note']), status: nz(st), status_name: nz(stName),
      personnel: nz(g['Personnel Number']), lifecycle: nz(g['Lifecycle Status']),
      s4_created_at: isoDate(g['Created At (Asia, Bangkok)']), s4_created_by: nz(g['Created By']),
      s4_changed_at: isoDate(g['Changed At (Asia, Bangkok)']), s4_changed_by: nz(g['Changed By']),
      lease_text: nz(g['LeasingText']), agreement_no: nz(g['AgreementNo']), agreement_date: isoDate(g['AgreementDate']),
      lease_start: isoDate(g['LeaseStartDate']), lease_end: isoDate(g['LeaseEndDate']), supplier: nz(g['Supplier']),
      legacy_no: g['Legacy Main Number'] ? `${g['Legacy Company Code']}-${g['Legacy Main Number']}-${g['Legacy Subnumber']}` : null,
      serial_no: nz(g['Serial Number']),
    };
  }
  const o = {};
  for (const [h, k] of Object.entries(CSV_MAP_OLD)) if (h in g) o[k] = nz(g[h]);
  o.sub_no = Number(o.sub_no) || 0; o.cap_date = isoDate(o.cap_date); o.dep_start = isoDate(o.dep_start);
  o.useful_life = o.useful_life == null ? null : Number(o.useful_life) || 0;
  o.scrap_pct = o.scrap_pct == null ? null : Number(o.scrap_pct) || 0;
  return o;
}
async function upsertInChunks(table, rows, onConflict, onProgress, size = 500) {
  for (let i = 0; i < rows.length; i += size) {
    const { error } = await sb.from(table).upsert(rows.slice(i, i + size), { onConflict });
    if (error) throw new Error(`แถว ${i + 1}: ${error.message}`);
    onProgress(Math.min(i + size, rows.length));
  }
}
function openImport() {
  const sh = openSheet('นำเข้าไฟล์ S/4HANA', `
    <p>เลือกไฟล์ CSV ที่ export จาก S/4HANA ได้ 2 แบบ ระบบจะเพิ่มรายการใหม่และอัปเดตรายการเดิมด้วย Company Code + Asset Number + Subnumber
      ผลสำรวจเดิมยังอยู่ครบ</p>
    <ul class="small">
      <li><b>Asset Master Data</b> (เช่น <span class="mono">Asset Master Data 30 Nov 2026.csv</span>) อัปเดตชื่อ สถานะ ผู้ถือครอง สัญญาเช่าซื้อ
        โดยคง Location, Cost Center และค่าเสื่อมเดิมไว้</li>
      <li><b>Fixed Assets</b> รูปแบบเดิม อัปเดต Location, Cost Center, WBS, ทะเบียนรถ และค่าเสื่อม</li></ul>
    <input class="input" id="iFile" type="file" accept=".csv,text/csv">
    <div id="iInfo" class="help"></div>
    <div class="prog" id="iProg" hidden><span></span></div>
    <div class="err" id="iErr" hidden></div><div class="okmsg" id="iOk" hidden></div>`,
    `<button class="btn primary" id="iGo" type="button" disabled>เริ่มนำเข้า</button>`);
  const el = sh.el; let rows = [];
  const fail = m => { $('#iErr', el).textContent = m; $('#iErr', el).hidden = false; };
  $('#iFile', el).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    $('#iErr', el).hidden = true; $('#iOk', el).hidden = true;
    const recs = await readCsvFile(f);
    if (!recs.length) return fail('ไม่พบข้อมูลในไฟล์');
    const isNew = 'Main Asset Number' in recs[0];
    if (!isNew && !('Asset Number' in recs[0] && 'Company Code' in recs[0])) return fail('ไฟล์นี้ไม่ใช่รูปแบบ Asset จาก S/4HANA');
    const seen = new Map();
    recs.forEach(g => { const o = mapAssetRow(g, isNew); if (!o.company_code || !o.asset_no) return;
      o.updated_by = S.me.id; o.updated_at = new Date().toISOString(); seen.set(`${o.company_code}|${o.asset_no}|${o.sub_no}`, o); });
    rows = [...seen.values()];
    $('#iInfo', el).textContent = `${isNew ? 'Asset Master Data' : 'Fixed Assets รูปแบบเดิม'} · พบ ${fmtN(rows.length)} รายการ จาก ${new Set(rows.map(r => r.company_code)).size} บริษัท`;
    $('#iGo', el).disabled = !rows.length;
  };
  $('#iGo', el).onclick = async () => {
    const btn = $('#iGo', el); btn.disabled = true; $('#iProg', el).hidden = false; $('#iErr', el).hidden = true;
    try {
      await upsertInChunks('assets', rows, 'company_code,asset_no,sub_no', n => {
        $('#iProg span', el).style.width = (n / rows.length * 100) + '%'; btn.textContent = `กำลังนำเข้า ${fmtN(n)} / ${fmtN(rows.length)}`; });
      $('#iOk', el).textContent = `นำเข้า ${fmtN(rows.length)} รายการเรียบร้อย`; $('#iOk', el).hidden = false;
      btn.textContent = 'เสร็จแล้ว'; S.rows = []; S.companies = [];
    } catch (e) { fail('นำเข้าไม่สำเร็จที่' + errText(e)); btn.disabled = false; btn.textContent = 'เริ่มนำเข้า'; }
  };
}

async function openUsers() {
  const sh = openSheet('บัญชีผู้ใช้', '<div class="loading">กำลังโหลด…</div>');
  const body = $('.body', sh.el);
  async function load() {
    const { data, error } = await sb.from('profiles').select('*').order('created_at');
    if (error) { body.innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
    body.innerHTML = `<div class="count">${fmtN(data.length)} บัญชี</div><div class="list">${data.map(u => `
      <div class="urow" data-id="${u.id}">
        <div class="r"><b class="mono">${esc(u.username)}</b>
          <span>${u.role === 'admin' ? '<span class="pill p-sky">Admin</span>' : '<span class="pill p-ok">User</span>'}
          ${u.active ? '' : '<span class="pill p-crit">ระงับ</span>'}</span></div>
        <div class="muted small"><span class="mono">${esc(u.emp_id)}</span> · สร้างเมื่อ ${fmtDT(u.created_at)}</div>
        ${u.id === S.me.id ? '<div class="muted small">บัญชีของคุณ</div>' : `<div class="acts">
          <button class="btn" data-act="role" type="button">${u.role === 'admin' ? 'เปลี่ยนเป็น User' : 'ตั้งเป็น Admin'}</button>
          <button class="btn" data-act="active" type="button">${u.active ? 'ระงับบัญชี' : 'เปิดใช้งาน'}</button>
          <button class="btn" data-act="pass" type="button">ตั้ง Password ใหม่</button></div>
          <div class="passbox" hidden><input class="input" type="text" placeholder="Password ใหม่ 6–16 ตัว เล็ก+ใหญ่+ตัวเลข" autocomplete="off">
            <button class="btn primary block" data-act="passgo" type="button" style="margin-top:8px">บันทึก Password</button></div>`}
      </div>`).join('')}</div>`;
    body.querySelector('.list').onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const row = b.closest('.urow'), id = row.dataset.id, u = data.find(x => x.id === id);
      if (b.dataset.act === 'role' || b.dataset.act === 'active') {
        // สิทธิ์เก็บที่รายชื่อพนักงาน แล้ว trigger ส่งต่อไปที่บัญชี
        const patch = b.dataset.act === 'role' ? { role: u.role === 'admin' ? 'user' : 'admin' } : { allowed: !u.active };
        const { error } = u.staff_id ? await sb.from('staff').update(patch).eq('id', u.staff_id)
          : await sb.from('profiles').update(b.dataset.act === 'role' ? { role: patch.role } : { active: patch.allowed }).eq('id', id);
        if (error) return toast(error.message); load(); }
      if (b.dataset.act === 'pass') $('.passbox', row).hidden = false;
      if (b.dataset.act === 'passgo') {
        const pw = $('.passbox input', row).value;
        if (!PASS_RE.test(pw)) return toast(PASS_MSG);
        const { data: r, error } = await sb.functions.invoke('account', { body: { action: 'reset_password', user_id: id, password: pw } });
        if (error || !r?.ok) { let m = errText(error || r); try { m = (await error.context.json()).error || m; } catch {} return toast(m); }
        toast('ตั้ง Password ใหม่ให้ ' + u.username + ' แล้ว'); $('.passbox', row).hidden = true;
      }
    };
  }
  load();
}

// รายชื่อพนักงาน: ใครสมัครได้ (allowed) และสิทธิ์ admin/user
function mapStaffRow(g) {
  const v = k => nz((g[k] ?? '').trim());
  return { emp_id: (g['EmployeeID'] || '').trim().toUpperCase(), name_en: v('Name[EN]'), lastname_en: v('Lastname[EN]'),
    name_th: v('Name[TH]'), lastname_th: v('Lastname[TH]'), company: v('Company'), department: v('Department'), position: v('Position') };
}
const loginOf = s => s.name_en && s.lastname_en ? `${s.name_en.trim()}.${s.lastname_en.trim().slice(0, 2).toLowerCase()}` : '';
function openStaff() {
  const sh = openSheet('รายชื่อพนักงานและสิทธิ์', `
    <div class="progress" id="stSum"><span class="muted small">กำลังโหลด…</span></div>
    <div class="searchbox" style="margin-top:12px">${ICON.search}<input class="input" id="stQ" type="search" placeholder="ค้นหาชื่อ นามสกุล รหัสพนักงาน บริษัท"></div>
    <div class="chips" id="stF">
      <button class="chip" data-f="all" aria-pressed="true">ทั้งหมด</button><button class="chip" data-f="admin" aria-pressed="false">Admin</button>
      <button class="chip" data-f="blocked" aria-pressed="false">ปิดสิทธิ์</button><button class="chip" data-f="noen" aria-pressed="false">ไม่มีชื่ออังกฤษ</button></div>
    <div class="count" id="stCount"></div><div class="list" id="stList"></div>
    <div class="sec">นำเข้ารายชื่อพนักงาน</div>
    <div class="card"><p class="small" style="margin-top:0">ไฟล์ CSV รายชื่อพนักงาน (เช่น <span class="mono">SCG_StaffDirectory.csv</span>) ต้องมีคอลัมน์
      EmployeeID, Name[EN], Lastname[EN] ระบบเพิ่มคนใหม่และอัปเดตชื่อ บริษัท แผนก โดยคงสิทธิ์ที่ตั้งไว้แล้ว คนใหม่ได้สิทธิ์ User</p>
      <input class="input" id="stFile" type="file" accept=".csv,text/csv"><div class="help" id="stInfo"></div>
      <div class="prog" id="stProg" hidden><span></span></div>
      <button class="btn primary block" id="stGo" type="button" style="margin-top:10px" disabled>นำเข้ารายชื่อ</button></div>
    <div class="sec">เพิ่มพนักงานทีละคน</div>
    <form class="card" id="stAdd" novalidate>
      <label class="lb" for="saEmp">รหัสพนักงาน *</label><input class="input mono" id="saEmp">
      <label class="lb" for="saFn">ชื่อภาษาอังกฤษ *</label><input class="input" id="saFn">
      <label class="lb" for="saLn">นามสกุลภาษาอังกฤษ *</label><input class="input" id="saLn">
      <label class="lb" for="saTh">ชื่อ–นามสกุลภาษาไทย</label><input class="input" id="saTh">
      <label class="lb" for="saCo">บริษัท</label><input class="input" id="saCo">
      <button class="btn primary block" style="margin-top:12px">เพิ่มและเปิดสิทธิ์</button></form>`);
  const el = sh.el; let filter = 'all', qT, rows = [];
  async function sum() {
    const c = async f => { let q = sb.from('staff').select('id', { count: 'exact', head: true }); q = f ? f(q) : q; return (await q).count || 0; };
    const [all, ok, adm, acc] = await Promise.all([c(), c(q => q.eq('allowed', true)), c(q => q.eq('role', 'admin')),
      sb.from('profiles').select('id', { count: 'exact', head: true }).then(r => r.count || 0)]);
    $('#stSum', el).innerHTML = `<div class="top"><div><div class="muted small">พนักงานในรายชื่อ</div><div class="big">${fmtN(all)}</div></div>
      <div style="text-align:right"><div class="muted small">สร้างบัญชีแล้ว</div><div class="big" style="color:var(--mint)">${fmtN(acc)}</div></div></div>
      <div class="legend"><span>เปิดสิทธิ์ ${fmtN(ok)}</span><span>ปิดสิทธิ์ ${fmtN(all - ok)}</span><span>Admin ${fmtN(adm)}</span></div>`;
  }
  async function load() {
    let q = sb.from('staff').select('*', { count: 'exact' }).order('emp_id').limit(50);
    const t = $('#stQ', el).value.trim().replace(/[%_,()\\*]/g, ' ').trim();
    if (t) q = q.or(['emp_id', 'name_en', 'lastname_en', 'name_th', 'lastname_th', 'company', 'login_name'].map(c => `${c}.ilike.*${t}*`).join(','));
    if (filter === 'admin') q = q.eq('role', 'admin');
    if (filter === 'blocked') q = q.eq('allowed', false);
    if (filter === 'noen') q = q.eq('login_name', '');
    const { data, count, error } = await q;
    if (error) { $('#stList', el).innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
    rows = data;
    $('#stCount', el).textContent = `${fmtN(count)} คน${count > 50 ? ' (แสดง 50 คนแรก ค้นหาเพื่อหาคนอื่น)' : ''}`;
    $('#stList', el).innerHTML = data.map(s => `<div class="urow" data-id="${s.id}">
      <div class="r"><b class="mono">${esc(loginOf(s) || '— ไม่มีชื่ออังกฤษ —')}</b>
        <span>${s.role === 'admin' ? '<span class="pill p-sky">Admin</span>' : '<span class="pill p-ok">User</span>'}
        ${s.allowed ? '' : '<span class="pill p-crit">ปิดสิทธิ์</span>'}</span></div>
      <div class="small"><span class="mono">${esc(s.emp_id)}</span> · ${esc([s.name_th, s.lastname_th].filter(Boolean).join(' '))}</div>
      <div class="muted small">${esc(s.company || '')}${s.department ? ' · ' + esc(s.department) : ''}</div>
      <div class="acts">
        <button class="btn" data-act="allowed" type="button">${s.allowed ? 'ปิดสิทธิ์' : 'เปิดสิทธิ์'}</button>
        <button class="btn" data-act="role" type="button">${s.role === 'admin' ? 'เปลี่ยนเป็น User' : 'ตั้งเป็น Admin'}</button>
        <button class="btn" data-act="edit" type="button">แก้ชื่ออังกฤษ</button></div>
      <div class="passbox" hidden>
        <input class="input" data-k="name_en" value="${esc(s.name_en || '')}" placeholder="ชื่อภาษาอังกฤษ">
        <input class="input" data-k="lastname_en" value="${esc(s.lastname_en || '')}" placeholder="นามสกุลภาษาอังกฤษ" style="margin-top:8px">
        <button class="btn primary block" data-act="save" type="button" style="margin-top:8px">บันทึก</button></div>
    </div>`).join('') || '<div class="empty">ไม่พบรายชื่อ</div>';
  }
  $('#stQ', el).addEventListener('input', () => { clearTimeout(qT); qT = setTimeout(load, 300); });
  $('#stF', el).onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; filter = b.dataset.f;
    el.querySelectorAll('#stF .chip').forEach(x => x.setAttribute('aria-pressed', String(x === b))); load(); };
  $('#stList', el).onclick = async e => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const row = b.closest('.urow'), s = rows.find(x => x.id === +row.dataset.id);
    if (b.dataset.act === 'edit') { $('.passbox', row).hidden = false; return; }
    let patch;
    if (b.dataset.act === 'allowed') patch = { allowed: !s.allowed };
    if (b.dataset.act === 'role') patch = { role: s.role === 'admin' ? 'user' : 'admin' };
    if (b.dataset.act === 'save') patch = { name_en: nz($('[data-k=name_en]', row).value.trim()), lastname_en: nz($('[data-k=lastname_en]', row).value.trim()) };
    if (s.id === S.me.staff_id && (patch.role === 'user' || patch.allowed === false)) return toast('เปลี่ยนสิทธิ์ของตัวเองไม่ได้ ให้ Admin คนอื่นทำแทน');
    const { error } = await sb.from('staff').update(patch).eq('id', s.id);
    if (error) return toast(/duplicate/.test(error.message) ? 'มีพนักงานรหัสนี้ที่ใช้ User Name เดียวกันอยู่แล้ว' : error.message);
    toast('บันทึกแล้ว'); load(); sum();
  };
  let staffRows = [];
  $('#stFile', el).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const recs = await readCsvFile(f);
    if (!recs.length || !('EmployeeID' in recs[0])) { $('#stInfo', el).textContent = 'ไม่พบคอลัมน์ EmployeeID ในไฟล์'; return; }
    const m = new Map();
    recs.map(mapStaffRow).filter(s => s.emp_id).forEach(s => m.set(`${s.emp_id}|${loginOf(s).toLowerCase()}`, s));
    staffRows = [...m.values()];
    $('#stInfo', el).textContent = `พบ ${fmtN(staffRows.length)} คน (ไม่มีชื่ออังกฤษ ${fmtN(staffRows.filter(s => !loginOf(s)).length)} คน ต้องแก้ชื่อก่อนจึงจะสร้างบัญชีได้)`;
    $('#stGo', el).disabled = !staffRows.length;
  };
  $('#stGo', el).onclick = async () => {
    const btn = $('#stGo', el); btn.disabled = true; $('#stProg', el).hidden = false;
    try {
      await upsertInChunks('staff', staffRows, 'emp_id,login_name', n => {
        $('#stProg span', el).style.width = (n / staffRows.length * 100) + '%'; btn.textContent = `กำลังนำเข้า ${fmtN(n)} / ${fmtN(staffRows.length)}`; });
      btn.textContent = 'นำเข้าเรียบร้อย'; toast(`นำเข้ารายชื่อ ${fmtN(staffRows.length)} คนแล้ว`); load(); sum();
    } catch (e) { toast('นำเข้าไม่สำเร็จ ' + errText(e)); btn.disabled = false; btn.textContent = 'นำเข้ารายชื่อ'; }
  };
  $('#stAdd', el).onsubmit = async ev => {
    ev.preventDefault();
    const th = $('#saTh', el).value.trim().split(/\s+/);
    const s = { emp_id: cleanEmp($('#saEmp', el).value), name_en: nz($('#saFn', el).value.trim()), lastname_en: nz($('#saLn', el).value.trim()),
      name_th: nz(th[0] || ''), lastname_th: nz(th.slice(1).join(' ')), company: nz($('#saCo', el).value.trim()), allowed: true };
    if (!EMP_RE.test(s.emp_id) || !s.name_en || !s.lastname_en) return toast('กรอกรหัสพนักงาน ชื่อ และนามสกุลภาษาอังกฤษ');
    const { error } = await sb.from('staff').upsert(s, { onConflict: 'emp_id,login_name' });
    if (error) return toast(error.message);
    toast(`เปิดสิทธิ์ ${loginOf(s)} (${s.emp_id}) แล้ว`); ev.target.reset(); $('#stQ', el).value = s.emp_id; load(); sum();
  };
  sum(); load();
}

// ---------- งานสำรวจ ----------
const JOB_TYPE = {
  company: { label: 'By Company', th: 'สำรวจทั้งบริษัท', scope: 'บริษัท' },
  location: { label: 'By Location', th: 'สำรวจตาม Location', scope: 'Location' },
  personal: { label: 'By Personal', th: 'สำรวจตามผู้ถือครอง', scope: 'ผู้ถือครอง' },
  cost_center: { label: 'By Cost Center', th: 'สำรวจตาม Cost Center', scope: 'Cost Center' },
  job: { label: 'By Job', th: 'เลือกรายการสินทรัพย์เอง', scope: 'รายการที่เลือก' },
};
const jobStatusPill = j => j.status === 'confirmed' ? '<span class="pill p-ok">ยืนยันผลแล้ว</span>' : '<span class="pill p-sky">กำลังสำรวจ</span>';
const jobScopeText = j => j.job_type === 'job' ? 'เลือกรายการเอง' + (j.company_code ? ' · บริษัท ' + j.company_code : '')
  : j.job_type === 'company' ? 'บริษัท ' + j.company_code
  : `${JOB_TYPE[j.job_type].scope}: ${j.scope_value || '(ไม่ระบุ)'}${j.company_code ? ' · บริษัท ' + j.company_code : ''}`;
const pct = (a, b) => b ? a / b * 100 : 0;
const fmtP = p => (p > 0 && p < 10 ? p.toFixed(1) : Math.round(p)) + '%';
const resultBar = s => `<div class="bar">${Object.keys(RESULT).map(k =>
  `<span style="width:${pct(s[k], s.total).toFixed(2)}%;background:${RESULT[k].color}"></span>`).join('')}</div>`;
const resultLegend = s => `<div class="legend">${Object.entries(RESULT).map(([k, r]) =>
  `<span><i style="background:${r.color}"></i>${r.label} ${fmtN(s[k])}</span>`).join('')}<span><i style="background:var(--idle)"></i>ยังไม่สำรวจ ${fmtN(s.total - s.surveyed)}</span></div>`;
const tokFilter = (q, text) => { text.toLowerCase().split(/\s+/).filter(Boolean).forEach(t => { q = q.ilike('search_text', '%' + t.replace(/[%_\\]/g, m => '\\' + m) + '%'); }); return q; };
async function loadJobs(force) {
  if (S.jobs && !force) return S.jobs;
  const { data, error } = await sb.from('survey_jobs').select('id,code,title,job_type,company_code,scope_value,status').order('id', { ascending: false });
  if (error) throw error;
  return (S.jobs = data);
}
async function ensureCompanies() { if (!S.companies.length) { const { data } = await sb.rpc('company_list'); S.companies = data || []; } return S.companies; }
const jobOptions = (sel, allLabel) => (allLabel ? `<option value="">${esc(allLabel)}</option>` : '') + (S.jobs || []).map(j =>
  `<option value="${j.id}" ${String(sel) === String(j.id) ? 'selected' : ''}>${esc(j.code)} · ${esc(j.title)}${j.status === 'confirmed' ? ' ✓' : ''}</option>`).join('');
function setJob(id) { S.jobId = id ? +id : null; try { localStorage.setItem('asset-survey.job', S.jobId || ''); } catch {} }
const itemHtml = a => `<button class="item" type="button" data-id="${a.asset_id ?? a.id}">
  <div class="r1"><span class="no">${esc(a.asset_no)}${a.sub_no ? '-' + a.sub_no : ''}</span>${resultPill(a.result ?? a.last_result)}</div>
  <div class="desc">${esc(a.description)}</div>
  <div class="meta"><span>${esc(a.company_code)}</span><span>📍 ${esc(a.location || '–')}${a.note ? ' · ' + esc(a.note) : ''}</span>
    ${a.license_plate ? `<span class="mono">🚚 ${esc(a.license_plate)}</span>` : ''}${a.surveyed_by_name ? `<span>โดย ${esc(a.surveyed_by_name)}</span>` : ''}</div></button>`;

async function viewJobs() {
  const v = $('#view');
  v.innerHTML = `<h2 class="title">งานสำรวจ</h2>
    <div class="seg" id="jSeg"><button type="button" data-s="jobs">งานสำรวจ</button><button type="button" data-s="recent">ผลสำรวจล่าสุด</button></div>
    <div id="jBody"></div>`;
  const paint = () => v.querySelectorAll('#jSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.s === S.jobsSeg)));
  const body = () => S.jobsSeg === 'recent' ? viewSurveys($('#jBody')) : jobList($('#jBody'));
  $('#jSeg').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; S.jobsSeg = b.dataset.s; paint(); body(); };
  paint(); body();
}
async function jobList(el) {
  const isAdmin = S.me.role === 'admin';
  el.innerHTML = `${isAdmin ? '<button class="btn primary block" id="jNew" type="button" style="margin-top:12px">+ สร้างงานสำรวจ</button>' : ''}
    <div class="chips" id="jF">${[['open', 'กำลังสำรวจ'], ['confirmed', 'ยืนยันผลแล้ว'], ['all', 'ทั้งหมด']].map(([k, l]) =>
      `<button class="chip" data-f="${k}" aria-pressed="${S.jobFilter === k}">${l}</button>`).join('')}</div>
    <div class="list" id="jList"><div class="loading">กำลังโหลด…</div></div>`;
  if (isAdmin) $('#jNew', el).onclick = () => openJobForm(() => jobList(el));
  $('#jF', el).onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; S.jobFilter = b.dataset.f; jobList(el); };
  let q = sb.from('survey_job_summary').select('*').order('id', { ascending: false }).limit(100);
  if (S.jobFilter !== 'all') q = q.eq('status', S.jobFilter);
  const { data, error } = await q;
  const list = $('#jList', el); if (!list) return;
  if (error) { list.innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
  list.innerHTML = data.length ? data.map(j => `<button class="item" type="button" data-id="${j.id}">
      <div class="r1"><span class="no">${esc(j.code)}</span>${jobStatusPill(j)}</div>
      <div class="desc">${esc(j.title)}</div>
      <div class="meta"><span class="pill p-idle">${JOB_TYPE[j.job_type].label}</span><span>${esc(jobScopeText(j))}</span>
        ${j.due_date ? `<span>กำหนดเสร็จ ${fmtD(j.due_date)}</span>` : ''}</div>
      ${resultBar(j)}
      <div class="meta"><span>สำรวจแล้ว ${fmtN(j.surveyed)} / ${fmtN(j.total)} (${fmtP(pct(j.surveyed, j.total))})</span>
        ${j.not_found ? `<span style="color:var(--crit)">ไม่พบ ${fmtN(j.not_found)}</span>` : ''}</div></button>`).join('')
    : `<div class="empty">${S.jobFilter === 'confirmed' ? 'ยังไม่มีงานที่ยืนยันผล' : 'ยังไม่มีงานสำรวจ'}${isAdmin ? ' กด “สร้างงานสำรวจ” เพื่อเริ่ม' : ' รอ Admin สร้างงานสำรวจ'}</div>`;
  list.onclick = e => { const b = e.target.closest('[data-id]'); if (b) openJob(+b.dataset.id, () => jobList(el)); };
}

async function openJob(id, onChange) {
  const sh = openSheet('งานสำรวจ', `<div id="jHead"><div class="loading">กำลังโหลด…</div></div>
    <div class="searchbox" style="margin-top:14px">${ICON.search}<input class="input" id="jq" type="search" enterkeyhint="search" placeholder="ค้นหาในงานนี้ เลขสินทรัพย์ ชื่อ Location"></div>
    <div class="chips" id="jiF"></div><div class="count" id="jiCount"></div><div class="list" id="jiList"></div>
    <div class="more"><button class="btn" id="jiMore" type="button" hidden>แสดงเพิ่ม</button></div>`);
  const el = sh.el, isAdmin = S.me.role === 'admin';
  let j, filter = 'all', q = '', rows = [], total = 0, page = 0, seq = 0, t;
  async function head() {
    const { data, error } = await sb.from('survey_job_summary').select('*').eq('id', id).single();
    if (error) { $('#jHead', el).innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
    j = data; $('.head b', el).textContent = j.code;
    $('#jHead', el).innerHTML = `<div class="muted small">${JOB_TYPE[j.job_type].label} · ${esc(jobScopeText(j))}</div>
      <div class="d-title">${esc(j.title)}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${jobStatusPill(j)}
        <span class="muted small">สร้างโดย ${esc(j.created_by_name || '–')} ${fmtDT(j.created_at)}${j.due_date ? ' · กำหนดเสร็จ ' + fmtD(j.due_date) : ''}</span></div>
      <div class="progress"><div class="top"><div><div class="muted small">สำรวจแล้ว</div>
        <div class="big">${fmtN(j.surveyed)} <span class="muted small">/ ${fmtN(j.total)} รายการ</span></div></div>
        <div class="big" style="color:var(--mint)">${fmtP(pct(j.surveyed, j.total))}</div></div>${resultBar(j)}${resultLegend(j)}</div>`;
    const foot = $('.foot', el) || Object.assign(el.appendChild(document.createElement('div')), { className: 'foot pad' });
    foot.innerHTML = `<div class="in">${isAdmin && j.status === 'open' ? '<button class="btn danger" id="jDel" type="button">ลบงาน</button>' : ''}
      <button class="btn primary" id="jRep" type="button">สรุปผลงานนี้</button></div>`;
    $('#jRep', el).onclick = () => { setJob(id); go('report'); };
    if ($('#jDel', el)) $('#jDel', el).onclick = async () => {
      if (!confirm(`ลบงาน ${j.code}? ผลสำรวจที่บันทึกไว้ยังอยู่ แต่จะไม่ผูกกับงานนี้แล้ว`)) return;
      const { error: e } = await sb.from('survey_jobs').delete().eq('id', id);
      if (e) return toast(e.message);
      S.jobs = null; toast('ลบงานแล้ว'); sh.close(); onChange && onChange();
    };
  }
  function chips() {
    const opts = [['all', 'ทั้งหมด'], ['none', 'ยังไม่สำรวจ'], ...Object.entries(RESULT).map(([k, r]) => [k, r.label])];
    $('#jiF', el).innerHTML = opts.map(([k, l]) => `<button class="chip" data-f="${k}" aria-pressed="${filter === k}">${l}</button>`).join('');
  }
  async function load(reset) {
    if (reset) { page = 0; rows = []; $('#jiList', el).innerHTML = '<div class="loading">กำลังโหลด…</div>'; }
    const my = ++seq;
    let qq = sb.from('survey_job_items').select('asset_id,company_code,asset_no,sub_no,description,location,note,license_plate,result,surveyed_by_name', { count: 'exact' }).eq('job_id', id);
    qq = tokFilter(qq, q);
    if (filter === 'none') qq = qq.is('result', null); else if (filter !== 'all') qq = qq.eq('result', filter);
    const { data, count, error } = await qq.order('company_code').order('asset_no').order('sub_no').range(page * PAGE, page * PAGE + PAGE - 1);
    if (my !== seq) return;
    if (error) { $('#jiList', el).innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
    rows = rows.concat(data); total = count ?? rows.length; page++;
    $('#jiCount', el).textContent = `${fmtN(total)} รายการ`;
    $('#jiList', el).innerHTML = rows.map(itemHtml).join('') || '<div class="empty">ไม่พบรายการ</div>';
    $('#jiMore', el).hidden = rows.length >= total;
  }
  $('#jq', el).addEventListener('input', e => { q = e.target.value; clearTimeout(t); t = setTimeout(() => load(true), 300); });
  $('#jiF', el).onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; filter = b.dataset.f; chips(); load(true); };
  $('#jiMore', el).onclick = () => load(false);
  $('#jiList', el).onclick = e => { const b = e.target.closest('[data-id]'); if (!b) return;
    openAsset(+b.dataset.id, { jobId: id, onSurvey: () => { head(); load(true); onChange && onChange(); } }); };
  chips(); await head(); load(true);
}

async function openJobForm(onDone) {
  await ensureCompanies();
  let type = 'location', scope = null, scopeLabel = '', scopeN = 0, opts = [], titleTouched = false, pickSeq = 0, shown = [];
  const picked = new Map();
  const sh = openSheet('สร้างงานสำรวจ', `
    <label class="lb">ประเภทการสำรวจ</label>
    <div class="types" id="fType">${Object.entries(JOB_TYPE).map(([k, t], i) =>
      `<button type="button" class="res typ" data-t="${k}" aria-pressed="false"><b>${i + 1}. ${t.label}</b><span>${t.th}</span></button>`).join('')}</div>
    <div id="fCoWrap"><label class="lb" for="fCo">บริษัท</label>
      <select id="fCo"><option value="">ทุกบริษัท</option>${S.companies.map(c =>
        `<option value="${esc(c.company_code)}">${esc(c.company_code)} ${esc(c.company_name || '')}</option>`).join('')}</select></div>
    <div id="fScopeWrap"><label class="lb" id="fScopeLb"></label>
      <div class="searchbox">${ICON.search}<input class="input" id="fScopeQ" type="search" placeholder="พิมพ์เพื่อค้นหา"></div>
      <div class="picklist" id="fScope"></div></div>
    <div id="fPickWrap" hidden><label class="lb">เลือกรายการสินทรัพย์ที่จะสำรวจ</label>
      <div class="searchbox">${ICON.search}<input class="input" id="fPickQ" type="search" placeholder="เลขสินทรัพย์ ชื่อ ทะเบียนรถ Location"></div>
      <div class="pickbar"><span id="fPickN">เลือกแล้ว 0 รายการ</span>
        <span><button class="link" id="fPickAll" type="button">เลือกทั้งหมดที่แสดง</button><button class="link" id="fPickClr" type="button">ล้าง</button></span></div>
      <div class="picklist" id="fPick"></div></div>
    <label class="lb" for="fTitle">ชื่องาน</label><input class="input" id="fTitle" placeholder="เช่น ตรวจนับสินทรัพย์ประจำปี 2026">
    <label class="lb" for="fDue">กำหนดเสร็จ (ไม่บังคับ)</label><input class="input" id="fDue" type="date">
    <div class="preview" id="fPrev"></div>
    <div class="help">รหัสงานออกให้อัตโนมัติ รูปแบบ Asset Survey_ปี ค.ศ./เลขรัน 3 หลัก เช่น Asset Survey_${new Date().getFullYear()}/001</div>
    <div class="err" id="fErr" hidden></div>`,
    `<button class="btn primary" id="fGo" type="button">สร้างงานสำรวจ</button>`);
  const el = sh.el;
  const co = () => $('#fCo', el).value;
  function autoTitle() {
    if (titleTouched) return;
    const c = co();
    $('#fTitle', el).value = type === 'job' ? `สำรวจรายการที่เลือก${c ? ' บริษัท ' + c : ''}`
      : scope == null ? '' : `${JOB_TYPE[type].th} ${scopeLabel}${type !== 'company' && c ? ' (' + c + ')' : ''}`;
  }
  function preview() {
    const n = type === 'job' ? picked.size : scope == null ? 0 : scopeN;
    $('#fPrev', el).textContent = n ? `งานนี้จะมีสินทรัพย์ ${fmtN(n)} รายการ` : type === 'job' ? 'ยังไม่ได้เลือกรายการ' : `เลือก${JOB_TYPE[type].scope}ก่อน`;
    autoTitle();
  }
  function setType(t) {
    type = t; scope = null; scopeLabel = ''; scopeN = 0;
    el.querySelectorAll('#fType .typ').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === t)));
    $('#fCoWrap', el).hidden = t === 'company';
    $('#fScopeWrap', el).hidden = t === 'job';
    $('#fPickWrap', el).hidden = t !== 'job';
    $('#fScopeLb', el).textContent = `เลือก${JOB_TYPE[t].scope}`;
    $('#fScopeQ', el).value = '';
    if (t === 'job') pickSearch(); else loadScope();
    preview();
  }
  async function loadScope() {
    $('#fScope', el).innerHTML = '<div class="loading">กำลังโหลด…</div>';
    const { data, error } = await sb.rpc('survey_scope_options', { p_type: type, p_company: type === 'company' ? null : co() || null });
    if (error) { $('#fScope', el).innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
    opts = data; paintScope();
  }
  function paintScope() {
    const f = $('#fScopeQ', el).value.trim().toLowerCase();
    const list = opts.filter(o => !f || (o.label || o.value || '').toLowerCase().includes(f)).slice(0, 80);
    $('#fScope', el).innerHTML = list.map(o => `<button type="button" class="pick" data-v="${esc(o.value)}" aria-pressed="${scope === o.value}">
        <span>${esc(o.label || o.value || '(ไม่ระบุ)')}</span><span class="muted small">${fmtN(o.n)} รายการ</span></button>`).join('')
      || '<div class="muted small" style="padding:10px">ไม่พบ</div>';
  }
  async function pickSearch() {
    const my = ++pickSeq;
    let q = sb.from('asset_list').select('id,company_code,asset_no,sub_no,description,location,last_result');
    q = tokFilter(q, $('#fPickQ', el).value);
    if (co()) q = q.eq('company_code', co());
    const { data, error } = await q.order('company_code').order('asset_no').order('sub_no').limit(100);
    if (my !== pickSeq) return;
    if (error) { $('#fPick', el).innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
    shown = data; paintPick();
  }
  function paintPick() {
    $('#fPickN', el).textContent = `เลือกแล้ว ${fmtN(picked.size)} รายการ`;
    $('#fPick', el).innerHTML = shown.map(a => `<button type="button" class="pick chk" data-id="${a.id}" aria-pressed="${picked.has(a.id)}">
        <span><span class="mono">${esc(a.company_code)} ${esc(a.asset_no)}-${a.sub_no}</span><br>${esc(a.description)}</span>
        <span class="muted small">${esc(a.location || '')}</span></button>`).join('') || '<div class="muted small" style="padding:10px">ไม่พบรายการ</div>';
    preview();
  }
  let st;
  $('#fType', el).onclick = e => { const b = e.target.closest('[data-t]'); if (b) setType(b.dataset.t); };
  $('#fCo', el).onchange = () => { scope = null; type === 'job' ? pickSearch() : loadScope(); preview(); };
  $('#fScopeQ', el).addEventListener('input', paintScope);
  $('#fScope', el).onclick = e => { const b = e.target.closest('[data-v]'); if (!b) return;
    const o = opts.find(x => x.value === b.dataset.v); scope = o.value; scopeN = o.n;
    scopeLabel = type === 'company' ? o.label : (o.value || '(ไม่ระบุ)'); paintScope(); preview(); };
  $('#fPickQ', el).addEventListener('input', () => { clearTimeout(st); st = setTimeout(pickSearch, 300); });
  $('#fPick', el).onclick = e => { const b = e.target.closest('[data-id]'); if (!b) return; const id = +b.dataset.id;
    picked.has(id) ? picked.delete(id) : picked.set(id, true); paintPick(); };
  $('#fPickAll', el).onclick = () => { shown.forEach(a => picked.set(a.id, true)); paintPick(); };
  $('#fPickClr', el).onclick = () => { picked.clear(); paintPick(); };
  $('#fTitle', el).addEventListener('input', () => { titleTouched = true; });
  $('#fGo', el).onclick = async () => {
    const err = $('#fErr', el); err.hidden = true;
    const fail = m => { err.textContent = m; err.hidden = false; };
    if (type === 'job' ? !picked.size : scope == null) return fail(type === 'job' ? 'เลือกสินทรัพย์อย่างน้อย 1 รายการ' : `เลือก${JOB_TYPE[type].scope}ก่อน`);
    const title = $('#fTitle', el).value.trim(); if (!title) return fail('กรอกชื่องาน');
    const btn = $('#fGo', el); btn.disabled = true; btn.textContent = 'กำลังสร้าง…';
    const { data, error } = await sb.rpc('create_survey_job', { p_type: type, p_title: title,
      p_company: type === 'company' ? scope : co() || null, p_scope: ['location', 'personal', 'cost_center'].includes(type) ? scope : null,
      p_asset_ids: type === 'job' ? [...picked.keys()] : null, p_due: $('#fDue', el).value || null });
    if (error) { btn.disabled = false; btn.textContent = 'สร้างงานสำรวจ'; return fail(error.message); }
    S.jobs = null; setJob(data.id);
    toast(`สร้าง ${data.code} แล้ว (${fmtN(data.total)} รายการ)`);
    sh.close(); onDone && onDone(); openJob(data.id, onDone);
  };
  setType('location');
}

// ---------- แดชบอร์ด ----------
const DIMS = [['company', 'บริษัท'], ['location', 'Location'], ['cost_center', 'Cost Center'], ['personal', 'ผู้ถือครอง'], ['class', 'Asset Class']];
async function viewDash() {
  const v = $('#view');
  v.innerHTML = `<h2 class="title">แดชบอร์ดผลสำรวจ</h2><div class="loading">กำลังโหลด…</div>`;
  await Promise.all([loadJobs().catch(() => []), ensureCompanies()]);
  if (S.jobId && !S.jobs.some(j => j.id === S.jobId)) setJob(null);
  v.innerHTML = `<h2 class="title">แดชบอร์ดผลสำรวจ</h2>
    <select id="dJob" aria-label="งานสำรวจ">${jobOptions(S.jobId || '', 'ทุกสินทรัพย์ (ไม่แยกงาน)')}</select>
    <select id="dCo" aria-label="บริษัท" style="margin-top:8px" ${S.jobId ? 'hidden' : ''}><option value="">ทุกบริษัท</option>${S.companies.map(c =>
      `<option value="${esc(c.company_code)}" ${S.dashCo === c.company_code ? 'selected' : ''}>${esc(c.company_code)} ${esc(c.company_name || '')}</option>`).join('')}</select>
    <div id="dBody"><div class="loading">กำลังโหลด…</div></div>`;
  $('#dJob').onchange = e => { setJob(e.target.value); viewDash(); };
  $('#dCo').onchange = e => { S.dashCo = e.target.value; paint(); };
  paint();
  async function paint() {
    const job = S.jobId, co = job ? null : S.dashCo || null, body = $('#dBody');
    body.innerHTML = '<div class="loading">กำลังโหลด…</div>';
    const [st, br, act] = await Promise.all([
      job ? sb.from('survey_job_summary').select('*').eq('id', job).single()
        : sb.rpc('survey_stats', { p_company: co }).then(r => ({ data: r.data?.[0], error: r.error })),
      sb.rpc('survey_breakdown', { p_job: job, p_dim: S.dashDim, p_company: co, p_limit: 12 }),
      sb.rpc('survey_activity', { p_job: job, p_company: co, p_days: 30 }),
    ]);
    const err = st.error || br.error || act.error;
    if (err) { body.innerHTML = `<div class="err">${esc(err.message)}</div>`; return; }
    const s = st.data, p = pct(s.surveyed, s.total);
    const kpi = (label, n, sub, color) => `<div class="kpi"><div class="muted small">${label}</div>
      <div class="kv-n" ${color ? `style="color:${color}"` : ''}>${fmtN(n)}</div><div class="muted small">${sub}</div></div>`;
    const days = [], m = new Map((act.data.daily || []).map(d => [d.d, d.n]));
    for (let i = 29; i >= 0; i--) { const d = new Date(Date.now() - i * 864e5 + 7 * 36e5).toISOString().slice(0, 10); days.push([d, m.get(d) || 0]); }
    const maxD = Math.max(1, ...days.map(d => d[1])), people = act.data.people || [], maxP = Math.max(1, ...people.map(x => x.n));
    body.innerHTML = `
      ${job ? `<div class="muted small" style="margin-top:12px">${JOB_TYPE[s.job_type].label} · ${esc(jobScopeText(s))} · ${jobStatusPill(s)}</div>` : ''}
      <div class="progress" style="margin-top:12px"><div class="top"><div><div class="muted small">ความคืบหน้า</div>
        <div class="big">${fmtN(s.surveyed)} <span class="muted small">/ ${fmtN(s.total)} รายการ</span></div></div>
        <div class="ring" style="--p:${p.toFixed(1)}"><span>${fmtP(p)}</span></div></div>${resultBar(s)}${resultLegend(s)}</div>
      <div class="kpis">
        ${kpi('ยังไม่สำรวจ', s.total - s.surveyed, fmtP(pct(s.total - s.surveyed, s.total)) + ' ของทั้งหมด', 'var(--idle)')}
        ${Object.entries(RESULT).map(([k, r]) => kpi(r.label, s[k], fmtP(pct(s[k], s.surveyed)) + ' ของที่สำรวจ', r.color)).join('')}
      </div>
      <div class="sec">แยกตาม</div>
      <div class="chips" id="dDim" style="padding-top:0">${DIMS.map(([k, l]) => `<button class="chip" data-d="${k}" aria-pressed="${S.dashDim === k}">${l}</button>`).join('')}</div>
      <div class="card brk">${br.data.map(r => `<div class="brow"><div class="bl"><span>${esc(S.dashDim === 'class' && CLASS_NAME[r.grp] ? r.grp + ' ' + CLASS_NAME[r.grp] : r.grp)}</span>
          <span class="mono small">${fmtN(r.surveyed)}/${fmtN(r.total)} · ${fmtP(pct(r.surveyed, r.total))}</span></div>${resultBar(r)}</div>`).join('') || '<div class="muted small">ไม่มีข้อมูล</div>'}
        <div class="muted small" style="margin-top:6px">แสดง 12 กลุ่มที่มีสินทรัพย์มากที่สุด</div></div>
      <div class="sec">จำนวนที่สำรวจรายวัน (30 วันล่าสุด)</div>
      <div class="card"><div class="spark">${days.map(([d, n]) => `<span title="${fmtD(d)}: ${n} รายการ" style="height:${n ? Math.max(4, n / maxD * 100) : 0}%"></span>`).join('')}</div>
        <div class="axis"><span>${fmtD(days[0][0])}</span><span>สูงสุด ${fmtN(maxD === 1 && !days.some(d => d[1]) ? 0 : maxD)} รายการ/วัน</span><span>${fmtD(days[29][0])}</span></div></div>
      <div class="sec">ผู้สำรวจ</div>
      <div class="card brk">${people.map(x => `<div class="brow"><div class="bl"><span>${esc(x.who)}</span><span class="mono small">${fmtN(x.n)}</span></div>
          <div class="bar"><span style="width:${(x.n / maxP * 100).toFixed(1)}%;background:var(--sky)"></span></div></div>`).join('') || '<div class="muted small">ยังไม่มีผลสำรวจ</div>'}</div>`;
    $('#dDim').onclick = e => { const b = e.target.closest('[data-d]'); if (!b) return; S.dashDim = b.dataset.d; paint(); };
  }
}

// ---------- สรุปรายงานผลสำรวจ + ยืนยันผล ----------
async function pickReportJob(v, title) {
  v.innerHTML = `<h2 class="title">${title}</h2><div class="loading">กำลังโหลด…</div>`;
  try { await loadJobs(true); } catch (e) { v.innerHTML += `<div class="err">${esc(errText(e))}</div>`; return false; }
  if (!S.jobs.length) { v.innerHTML = `<h2 class="title">${title}</h2><div class="empty">ยังไม่มีงานสำรวจ${S.me.role === 'admin' ? ' สร้างงานได้ที่แท็บ “งานสำรวจ”' : ''}</div>`; return false; }
  if (!S.jobs.some(j => j.id === S.jobId)) setJob(S.jobs[0].id);
  return true;
}
async function viewReport() {
  const v = $('#view'), isAdmin = S.me.role === 'admin';
  if (!await pickReportJob(v, 'สรุปรายงานผลสำรวจ')) return;
  v.innerHTML = `<h2 class="title">สรุปรายงานผลสำรวจ</h2><select id="rJob" aria-label="งานสำรวจ">${jobOptions(S.jobId)}</select>
    <div id="rBody"><div class="loading">กำลังโหลด…</div></div>`;
  $('#rJob').onchange = e => { setJob(e.target.value); viewReport(); };
  const [{ data: j, error }, { data: ex, count: exN }] = await Promise.all([
    sb.from('survey_job_summary').select('*').eq('id', S.jobId).single(),
    sb.from('survey_job_items').select('asset_id,company_code,asset_no,sub_no,description,location,result,location_found,remark,surveyed_by_name,surveyed_at', { count: 'exact' })
      .eq('job_id', S.jobId).in('result', ['not_found', 'found_damaged', 'other']).order('result').order('asset_no').limit(100),
  ]);
  const body = $('#rBody');
  if (error) { body.innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
  const left = j.total - j.surveyed, kv = (k, val) => `<dt>${k}</dt><dd>${val}</dd>`;
  const sumRow = (label, n, base, color) => `<tr><td>${color ? `<i class="dot" style="background:${color}"></i>` : ''}${label}</td><td class="mono">${fmtN(n)}</td><td class="mono">${fmtP(pct(n, base))}</td></tr>`;
  body.innerHTML = `
    <div class="sec">ข้อมูลงาน</div>
    <dl class="kv">${kv('รหัสงาน', `<span class="mono">${esc(j.code)}</span>`)}${kv('ชื่องาน', esc(j.title))}
      ${kv('ประเภท', JOB_TYPE[j.job_type].label + ' · ' + JOB_TYPE[j.job_type].th)}${kv('ขอบเขต', esc(jobScopeText(j)))}
      ${kv('สร้างโดย', esc(j.created_by_name || '–') + ' · ' + fmtDT(j.created_at))}${kv('กำหนดเสร็จ', j.due_date ? fmtD(j.due_date) : '–')}
      ${kv('สำรวจล่าสุด', fmtDT(j.last_surveyed_at))}${kv('สถานะ', jobStatusPill(j))}</dl>
    <div class="sec">ผลการสำรวจ</div>
    <div class="card"><table class="sum"><thead><tr><th>ผล</th><th>จำนวน</th><th>%</th></tr></thead><tbody>
      ${sumRow('<b>สินทรัพย์ทั้งหมดในงาน</b>', j.total, j.total)}
      ${Object.entries(RESULT).map(([k, r]) => sumRow(r.label, j[k], j.total, r.color)).join('')}
      ${sumRow('ยังไม่สำรวจ', left, j.total, 'var(--idle)')}
      ${sumRow('<b>สำรวจแล้ว</b>', j.surveyed, j.total)}</tbody></table>${resultBar(j)}</div>
    <div class="sec">รายการที่ต้องติดตาม (ไม่พบ / ชำรุด / อื่นๆ) ${fmtN(exN || 0)} รายการ</div>
    <div class="list" id="rEx">${(ex || []).map(h => `<button class="item" type="button" data-id="${h.asset_id}">
        <div class="r1"><span class="no">${esc(h.asset_no)}${h.sub_no ? '-' + h.sub_no : ''}</span>${resultPill(h.result)}</div>
        <div class="desc">${esc(h.description)}</div>
        <div class="meta"><span>📍 ${esc(h.location || '–')}</span>${h.location_found ? `<span>พบที่ ${esc(h.location_found)}</span>` : ''}
          <span>โดย ${esc(h.surveyed_by_name || '–')}</span></div>${h.remark ? `<div class="small">${esc(h.remark)}</div>` : ''}</button>`).join('')
      || '<div class="muted small">ไม่มี</div>'}${exN > 100 ? '<div class="muted small">แสดง 100 รายการแรก ดูทั้งหมดได้ที่แท็บพิมพ์</div>' : ''}</div>
    <div class="sec">ยืนยันผลสำรวจ</div>
    <div class="card" id="rConfirm"></div>
    <button class="btn sky block" id="rPrint" type="button" style="margin-top:14px">🖨 ไปหน้าพิมพ์รายงาน</button>`;
  $('#rEx').onclick = e => { const b = e.target.closest('[data-id]'); if (b) openAsset(+b.dataset.id, { jobId: j.id }); };
  $('#rPrint').onclick = () => go('print');
  const c = $('#rConfirm');
  if (j.status === 'confirmed') {
    c.innerHTML = `<div class="okmsg" style="margin-top:0">✓ ยืนยันผลแล้ว โดย ${esc(j.confirmed_by_name || '–')} เมื่อ ${fmtDT(j.confirmed_at)}</div>
      <dl class="kv" style="margin-top:12px"><dt>ผู้ตรวจนับ</dt><dd>${esc(j.counters || '–')}</dd><dt>หมายเหตุ</dt><dd>${esc(j.confirm_note || '–')}</dd></dl>
      ${isAdmin ? '<button class="btn block" id="rReopen" type="button" style="margin-top:12px">ยกเลิกการยืนยัน (เปิดให้สำรวจต่อ)</button>' : ''}`;
    if (isAdmin) $('#rReopen').onclick = async () => {
      if (!confirm(`ยกเลิกการยืนยันผลงาน ${j.code}?`)) return;
      const { error: e } = await sb.from('survey_jobs').update({ status: 'open' }).eq('id', j.id);
      if (e) return toast(e.message); toast('ยกเลิกการยืนยันแล้ว'); S.jobs = null; viewReport();
    };
  } else {
    c.innerHTML = `<label class="lb" for="rCounters" style="margin-top:0">ชื่อผู้ตรวจนับ *</label>
      <textarea class="input" id="rCounters" rows="2" placeholder="เช่น Atiwat.su, Somchai.ja">${esc(j.counters || j.surveyors || '')}</textarea>
      <div class="help">ดึงจากผู้ที่บันทึกผลในงานนี้ให้แล้ว แก้ไขหรือเพิ่มชื่อได้</div>
      <label class="lb" for="rNote">หมายเหตุ</label><textarea class="input" id="rNote" rows="2"></textarea>
      ${left ? `<div class="err">ยังไม่สำรวจ ${fmtN(left)} รายการ</div>` : '<div class="okmsg">สำรวจครบทุกรายการแล้ว</div>'}
      ${isAdmin ? '<button class="btn primary block" id="rGo" type="button" style="margin-top:12px">ยืนยันผลสำรวจ</button>'
        : '<div class="muted small" style="margin-top:12px">เฉพาะ Admin กดยืนยันผลได้ แจ้ง Admin เมื่อสำรวจครบ</div>'}`;
    if (isAdmin) $('#rGo').onclick = async () => {
      const counters = $('#rCounters').value.trim();
      if (!counters) return toast('กรอกชื่อผู้ตรวจนับ');
      if (!confirm(`${left ? `ยังไม่สำรวจ ${fmtN(left)} รายการ\n` : ''}ยืนยันผลงาน ${j.code}? หลังยืนยันจะบันทึกผลเพิ่มในงานนี้ไม่ได้ จนกว่าจะยกเลิกการยืนยัน`)) return;
      const { error: e } = await sb.from('survey_jobs').update({ status: 'confirmed', counters, confirm_note: $('#rNote').value.trim() || null }).eq('id', j.id);
      if (e) return toast(e.message); toast('ยืนยันผลสำรวจแล้ว'); S.jobs = null; viewReport();
    };
  }
}

// ---------- พิมพ์สรุปรายงาน ----------
async function viewPrint() {
  const v = $('#view');
  if (!await pickReportJob(v, 'พิมพ์สรุปรายงานผลสำรวจ')) return;
  v.innerHTML = `<div class="noprint"><h2 class="title">พิมพ์สรุปรายงานผลสำรวจ</h2>
      <select id="pJob" aria-label="งานสำรวจ">${jobOptions(S.jobId)}</select>
      <div class="seg" id="pMode" style="margin-top:10px"><button type="button" data-m="all">ทุกรายการ</button><button type="button" data-m="issue">เฉพาะที่ต้องติดตาม</button></div>
      <button class="btn primary block" id="pGo" type="button" style="margin-top:10px" disabled>🖨 พิมพ์ / บันทึกเป็น PDF</button>
      <p class="muted small">ตัวอย่างรายงานอยู่ด้านล่าง ขนาด A4 แนวนอน ในหน้าต่างพิมพ์เลือก “บันทึกเป็น PDF” เพื่อเก็บไฟล์ได้</p></div>
    <div class="doc" id="doc"><div class="loading">กำลังเตรียมรายงาน…</div></div>`;
  const paintMode = () => v.querySelectorAll('#pMode button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === S.printMode)));
  paintMode();
  $('#pJob').onchange = e => { setJob(e.target.value); viewPrint(); };
  $('#pMode').onclick = e => { const b = e.target.closest('[data-m]'); if (!b) return; S.printMode = b.dataset.m; paintMode(); build(); };
  $('#pGo').onclick = () => window.print();
  let seq = 0;
  async function build() {
    const my = ++seq, doc = $('#doc'); $('#pGo').disabled = true;
    doc.innerHTML = '<div class="loading">กำลังเตรียมรายงาน…</div>';
    const { data: j, error } = await sb.from('survey_job_summary').select('*').eq('id', S.jobId).single();
    if (error) { doc.innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
    const rows = [];
    for (let from = 0; ; from += 1000) {
      let q = sb.from('survey_job_items').select('company_code,asset_no,sub_no,description,location,note,result,location_found,holder,remark,surveyed_by_name,surveyed_at').eq('job_id', j.id);
      if (S.printMode === 'issue') q = q.or('result.is.null,result.neq.found_ok');
      const { data, error: e } = await q.order('company_code').order('asset_no').order('sub_no').range(from, from + 999);
      if (my !== seq) return;
      if (e) { doc.innerHTML = `<div class="err">${esc(e.message)}</div>`; return; }
      rows.push(...data); doc.innerHTML = `<div class="loading">กำลังเตรียมรายงาน… ${fmtN(rows.length)} รายการ</div>`;
      if (data.length < 1000) break;
    }
    const left = j.total - j.surveyed;
    const counters = (j.counters || j.surveyors || '').split(/\s*,\s*/).filter(Boolean);
    const sign = (role, names) => `<div class="sg"><div class="ln"></div><div>(${names || '..............................................'})</div><div>${role}</div><div>วันที่ ......../......../............</div></div>`;
    doc.innerHTML = `
      <div class="dh"><div><div class="dt">รายงานสรุปผลการตรวจนับสินทรัพย์ถาวร</div><div class="mono">${esc(j.code)}</div></div>
        <div class="r small">พิมพ์เมื่อ ${fmtDT(new Date().toISOString())}<br>${j.status === 'confirmed' ? `ยืนยันผลแล้ว ${fmtDT(j.confirmed_at)}<br>โดย ${esc(j.confirmed_by_name || '')}` : '<b>ยังไม่ยืนยันผล</b>'}</div></div>
      <table class="di"><tr><th>ชื่องาน</th><td>${esc(j.title)}</td><th>ประเภท</th><td>${JOB_TYPE[j.job_type].label} · ${JOB_TYPE[j.job_type].th}</td></tr>
        <tr><th>ขอบเขต</th><td>${esc(jobScopeText(j))}</td><th>กำหนดเสร็จ</th><td>${j.due_date ? fmtD(j.due_date) : '–'}</td></tr>
        <tr><th>ผู้ตรวจนับ</th><td>${esc(counters.join(', ') || '–')}</td><th>สร้างโดย</th><td>${esc(j.created_by_name || '–')} ${fmtDT(j.created_at)}</td></tr></table>
      <div class="ds">
        ${[['ทั้งหมด', j.total, ''], ['สำรวจแล้ว', j.surveyed, fmtP(pct(j.surveyed, j.total))], ...Object.entries(RESULT).map(([k, r]) => [r.label, j[k], fmtP(pct(j[k], j.total))]),
          ['ยังไม่สำรวจ', left, fmtP(pct(left, j.total))]].map(([l, n, p]) => `<div><span>${l}</span><b>${fmtN(n)}</b><small>${p}</small></div>`).join('')}</div>
      ${j.confirm_note ? `<p><b>หมายเหตุ:</b> ${esc(j.confirm_note)}</p>` : ''}
      <div class="dsub">${S.printMode === 'issue' ? 'รายการที่ต้องติดตาม (ยังไม่สำรวจ / ชำรุด / ไม่พบ / อื่นๆ)' : 'รายละเอียดทุกรายการ'} · ${fmtN(rows.length)} รายการ</div>
      <table class="dtab"><thead><tr><th>#</th><th>Co.</th><th>Asset No.</th><th>Description</th><th>Location (S/4HANA)</th><th>ผลสำรวจ</th><th>พบที่ / ผู้ถือครอง / หมายเหตุ</th><th>ผู้สำรวจ</th><th>วันที่</th></tr></thead>
        <tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.company_code)}</td><td class="mono">${esc(r.asset_no)}-${r.sub_no}</td><td>${esc(r.description)}</td>
          <td>${esc(r.location || '')}${r.note ? ' ' + esc(r.note) : ''}</td><td class="${r.result ? 'r-' + r.result : 'r-none'}">${r.result ? RESULT[r.result].label : 'ยังไม่สำรวจ'}</td>
          <td>${esc([r.location_found, r.holder, r.remark].filter(Boolean).join(' · '))}</td><td>${esc(r.surveyed_by_name || '')}</td><td>${r.surveyed_at ? fmtD(r.surveyed_at.slice(0, 10)) : ''}</td></tr>`).join('')}</tbody></table>
      <div class="sign">${sign('ผู้ตรวจนับ', esc(counters.join(', ')))}${sign('ผู้สอบทาน')}${sign('ผู้อนุมัติ')}</div>`;
    $('#pGo').disabled = false;
  }
  build();
}

// ---------- บัญชี ----------
function viewMe() {
  $('#view').innerHTML = `<h2 class="title">บัญชีของฉัน</h2>
    <dl class="kv"><dt>User Name</dt><dd class="mono">${esc(S.me.username)}</dd><dt>ชื่อ</dt><dd>${esc(S.me.name_en)}</dd>
      <dt>รหัสพนักงาน</dt><dd class="mono">${esc(S.me.emp_id)}</dd><dt>สิทธิ์</dt><dd>${S.me.role === 'admin' ? 'Admin · เพิ่ม/แก้ไขข้อมูลได้' : 'User · ดู ค้นหา แจ้งผลสำรวจ'}</dd></dl>
    <div class="sec">เปลี่ยน Password</div>
    <div class="card"><input class="input" id="npw" type="password" autocomplete="new-password" placeholder="Password ใหม่ 6–16 ตัว เล็ก+ใหญ่+ตัวเลข">
      <button class="btn primary block" id="npwGo" type="button" style="margin-top:10px">บันทึก Password ใหม่</button></div>
    <button class="btn block" id="logout" type="button" style="margin-top:20px">ออกจากระบบ</button>`;
  $('#npwGo').onclick = async () => {
    const pw = $('#npw').value;
    if (!PASS_RE.test(pw)) return toast(PASS_MSG);
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) return toast(error.message);
    $('#npw').value = ''; toast('เปลี่ยน Password แล้ว');
  };
  $('#logout').onclick = async () => { await sb.auth.signOut(); S.me = null; S.rows = []; renderAuth('login'); };
}

boot().catch(e => renderAuth('login', errText(e)));
})();
