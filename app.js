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
  companies: [], stats: null, surveyScope: 'mine' };
try { S.company = localStorage.getItem('asset-survey.company') || ''; } catch {}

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
};
function renderShell() {
  const isAdmin = S.me.role === 'admin';
  const tabs = [['search', 'ค้นหา'], ['survey', 'ผลสำรวจ'], ...(isAdmin ? [['admin', 'จัดการ']] : []), ['me', 'บัญชี']];
  if (!tabs.some(t => t[0] === S.tab)) S.tab = 'search';
  app.innerHTML = `
    <header class="topbar pad"><div class="row">
      <div class="logo"><div class="mark">AS</div><div><b>Asset Survey</b><span>S/4HANA Fixed Assets</span></div></div>
      <div class="who" title="${esc(S.me.username)}">${isAdmin ? '★ ' : ''}${esc(S.me.username)}</div></div>
      <div class="beta">App อยู่ระหว่างการทดลองใช้งาน</div></header>
    <main class="pad" id="view"></main>
    <nav class="nav"><div class="in">${tabs.map(([k, l]) =>
      `<button type="button" data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>${ICON[k]}${l}</button>`).join('')}</div></nav>`;
  app.querySelectorAll('.nav button').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; renderShell(); window.scrollTo(0, 0); });
  ({ search: viewSearch, survey: viewSurveys, admin: viewAdmin, me: viewMe })[S.tab]();
}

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

async function openAsset(id) {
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
  $('#aSurvey', sh.el).onclick = () => openSurveyForm(a, () => { sh.close(); openAsset(id); });
  if (isAdmin) $('#aEdit', sh.el).onclick = () => openAssetForm(a, () => { sh.close(); openAsset(id); });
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
function openSurveyForm(a, done) {
  let result = '', photo = null;
  const sh = openSheet('แจ้งผลสำรวจ', `
    <div class="muted small">${esc(a.company_code)} · <span class="mono">${esc(a.asset_no)}-${a.sub_no}</span></div>
    <div class="d-title" style="font-size:18px">${esc(a.description)}</div>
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
        remark: $('#sRemark', el).value.trim() || null, surveyed_by: S.me.id });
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
async function viewSurveys() {
  const v = $('#view'); const isAdmin = S.me.role === 'admin';
  v.innerHTML = `<h2 class="title">ผลการสำรวจ</h2>
    <div class="seg" id="scope"><button type="button" data-s="mine">ของฉัน</button><button type="button" data-s="all">ทั้งหมด</button></div>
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
