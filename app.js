(function () {
'use strict';
const CFG = window.APP_CONFIG;
const sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'asset-survey-auth' },
});

// ---------- กติกา User Name / Password ----------
const NAME_RE = /^([A-Za-z][A-Za-z .'-]{0,48}[A-Za-z]|[A-Za-z])$/;
const EMP_RE = /^\d{3,12}$/;
const PASS_RE = /^(?=.*[A-Za-z])(?=.*\d)[A-Za-z\d]{6,8}$/;
const emailFor = emp => `${emp}@${CFG.emailDomain}`;
function parseUsername(s) {
  const t = String(s || '').trim();
  const m = /^(.*?)\s*\(\s*(\d{3,12})\s*\)$/.exec(t);
  if (m) return { name: m[1].trim(), emp: m[2] };
  if (EMP_RE.test(t)) return { name: '', emp: t };
  return null;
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
async function loadMe(expectName) {
  const { data: { user } } = await sb.auth.getUser();
  if (!user) return false;
  const { data: p, error } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (error || !p) { await sb.auth.signOut(); return false; }
  if (!p.active) { await sb.auth.signOut(); throw new Error('บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ'); }
  if (expectName && expectName.toLowerCase() !== p.name_en.toLowerCase()) {
    await sb.auth.signOut(); throw new Error('User Name ไม่ตรงกับรหัสพนักงาน');
  }
  S.me = p; return true;
}

function renderAuth(mode, msg) {
  const signup = mode === 'signup';
  app.innerHTML = `<div class="auth pad">
    <div class="hero"><div class="mark">AS</div><h1>Asset Survey</h1>
      <div class="muted">ค้นหาสินทรัพย์และแจ้งผลการสำรวจผ่านมือถือ</div>
      <div class="beta">App อยู่ระหว่างการทดลองใช้งาน</div></div>
    <form class="card" id="authForm" novalidate>
      <h2 class="title" style="margin-top:0">${signup ? 'สร้างบัญชีใหม่' : 'เข้าสู่ระบบ'}</h2>
      ${signup ? `
        <label class="lb" for="suName">ชื่อภาษาอังกฤษ</label>
        <input class="input" id="suName" autocomplete="given-name" autocapitalize="words" placeholder="เช่น Somchai" required>
        <label class="lb" for="suEmp">รหัสพนักงาน</label>
        <input class="input mono" id="suEmp" inputmode="numeric" pattern="\\d*" placeholder="เช่น 220304" required>
        <div class="preview" id="suPreview">User Name: –</div>
        <label class="lb" for="suPass">Password</label>
        <input class="input" id="suPass" type="password" autocomplete="new-password" maxlength="8" required>
        <ul class="rules" id="suRules">
          <li data-r="len">6–8 ตัว</li><li data-r="alpha">มีตัวอักษรภาษาอังกฤษ</li>
          <li data-r="digit">มีตัวเลข</li><li data-r="only">ใช้เฉพาะตัวอักษรและตัวเลข</li></ul>
        <label class="lb" for="suPass2">ยืนยัน Password</label>
        <input class="input" id="suPass2" type="password" autocomplete="new-password" maxlength="8" required>
      ` : `
        <label class="lb" for="liUser">User Name</label>
        <input class="input" id="liUser" autocomplete="username" autocapitalize="none" placeholder="ชื่อภาษาอังกฤษ(รหัสพนักงาน)" required>
        <div class="help">เช่น Somchai(220304)</div>
        <label class="lb" for="liPass">Password</label>
        <input class="input" id="liPass" type="password" autocomplete="current-password" maxlength="8" required>
      `}
      <div class="err" id="authErr" ${msg ? '' : 'hidden'}>${esc(msg || '')}</div>
      <button class="btn primary block" id="authBtn" style="margin-top:18px">${signup ? 'สร้างบัญชี' : 'เข้าสู่ระบบ'}</button>
    </form>
    <div class="switch">${signup ? 'มีบัญชีแล้ว?' : 'ยังไม่มีบัญชี?'}
      <button class="link" id="authSwitch" type="button">${signup ? 'เข้าสู่ระบบ' : 'สร้างบัญชีใหม่'}</button></div>
  </div>`;
  $('#authSwitch').onclick = () => renderAuth(signup ? 'login' : 'signup');
  const showErr = m => { const e = $('#authErr'); e.textContent = m; e.hidden = !m; };

  if (signup) {
    const upd = () => {
      const n = $('#suName').value.trim().replace(/\s+/g, ' '), e = $('#suEmp').value.trim(), p = $('#suPass').value;
      $('#suPreview').textContent = 'User Name: ' + (n || e ? `${n || '…'}(${e || '…'})` : '–');
      const r = { len: p.length >= 6 && p.length <= 8, alpha: /[A-Za-z]/.test(p), digit: /\d/.test(p), only: p.length > 0 && /^[A-Za-z\d]+$/.test(p) };
      $('#suRules').querySelectorAll('li').forEach(li => li.classList.toggle('ok', r[li.dataset.r]));
    };
    ['suName', 'suEmp', 'suPass'].forEach(id => $('#' + id).addEventListener('input', upd));
  }

  $('#authForm').onsubmit = async ev => {
    ev.preventDefault(); showErr('');
    const btn = $('#authBtn'); btn.disabled = true;
    try {
      if (signup) {
        const name = $('#suName').value.trim().replace(/\s+/g, ' '), emp = $('#suEmp').value.trim();
        const pass = $('#suPass').value, pass2 = $('#suPass2').value;
        if (!NAME_RE.test(name)) throw new Error('ชื่อต้องเป็นตัวอักษรภาษาอังกฤษ');
        if (!EMP_RE.test(emp)) throw new Error('รหัสพนักงานต้องเป็นตัวเลข 3–12 หลัก');
        if (!PASS_RE.test(pass)) throw new Error('Password ต้องมีทั้งตัวอักษรภาษาอังกฤษและตัวเลข ยาว 6–8 ตัว');
        if (pass !== pass2) throw new Error('Password ทั้งสองช่องไม่ตรงกัน');
        btn.textContent = 'กำลังสร้างบัญชี…';
        const { data, error } = await sb.functions.invoke('account', { body: { action: 'signup', username: `${name}(${emp})`, password: pass } });
        if (error) { let m = errText(error); try { m = (await error.context.json()).error || m; } catch {} throw new Error(m); }
        if (!data?.ok) throw new Error(data?.error || 'สร้างบัญชีไม่สำเร็จ');
        const { error: e2 } = await sb.auth.signInWithPassword({ email: emailFor(emp), password: pass });
        if (e2) throw e2;
        await loadMe(); toast('สร้างบัญชี ' + data.username + ' แล้ว'); renderShell();
      } else {
        const u = parseUsername($('#liUser').value), pass = $('#liPass').value;
        if (!u) throw new Error('กรอก User Name ในรูปแบบ ชื่อภาษาอังกฤษ(รหัสพนักงาน)');
        if (!pass) throw new Error('กรอก Password');
        btn.textContent = 'กำลังเข้าสู่ระบบ…';
        const { error } = await sb.auth.signInWithPassword({ email: emailFor(u.emp), password: pass });
        if (error) throw new Error(/invalid/i.test(error.message) ? 'User Name หรือ Password ไม่ถูกต้อง' : error.message);
        await loadMe(u.name); renderShell();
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
      ${kv('Asset Status', a.status, 1)}${kv('วันที่ Capitalize', fmtD(a.cap_date), 1)}${kv('อายุการใช้งาน', a.useful_life ? a.useful_life + ' ปี' : '')}</dl>
    <div class="sec">ที่ตั้งและผู้รับผิดชอบ</div>
    <dl class="kv">${kv('Location', a.location, 1)}${kv('หมายเหตุ', a.note)}${kv('ผู้ถือครอง', a.personnel)}
      ${kv('Cost Center', a.cost_center, 1)}${kv('Profit Center', a.profit_center, 1)}${kv('WBS', a.wbs, 1)}</dl>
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
      <button class="tile" id="tUsers" type="button"><b>ผู้ใช้งาน</b><span>กำหนดสิทธิ์ admin / user ระงับบัญชี ตั้งรหัสผ่านใหม่</span></button>
      <button class="tile" id="tAllow" type="button"><b>รหัสพนักงานที่สมัครได้</b><span>จำกัดว่าใครสร้างบัญชีได้</span></button>
    </div>
    <p class="muted small" style="margin-top:14px">แก้ไขหรือลบสินทรัพย์รายตัวได้จากหน้ารายละเอียดสินทรัพย์ในแท็บค้นหา</p>`;
  $('#tImport').onclick = openImport;
  $('#tAdd').onclick = () => openAssetForm(null, () => { S.rows = []; });
  $('#tUsers').onclick = openUsers;
  $('#tAllow').onclick = openAllow;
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

// นำเข้า CSV จาก S/4HANA (รองรับไฟล์ภาษาไทย TIS-620 และ UTF-8)
const CSV_MAP = {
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
const isoDate = d => { const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(d || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
function openImport() {
  const sh = openSheet('นำเข้าไฟล์ S/4HANA', `
    <p>เลือกไฟล์ CSV ที่ export จาก S/4HANA (รูปแบบเดียวกับ <span class="mono">S4HANA_Fixed Assets.csv</span>)
      ระบบจะเพิ่มรายการใหม่และอัปเดตรายการเดิมโดยใช้ Company Code + Asset Number + Subnumber ผลสำรวจเดิมยังอยู่ครบ</p>
    <input class="input" id="iFile" type="file" accept=".csv,text/csv">
    <div id="iInfo" class="help"></div>
    <div class="prog" id="iProg" hidden><span></span></div>
    <div class="err" id="iErr" hidden></div><div class="okmsg" id="iOk" hidden></div>`,
    `<button class="btn primary" id="iGo" type="button" disabled>เริ่มนำเข้า</button>`);
  const el = sh.el; let rows = [];
  $('#iFile', el).onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    const buf = await f.arrayBuffer();
    let txt = new TextDecoder('utf-8').decode(buf);
    if (txt.includes('�')) txt = new TextDecoder('windows-874').decode(buf);
    const [head, ...body] = parseCsv(txt.replace(/^﻿/, ''));
    const idx = Object.fromEntries(head.map((h, i) => [h.trim(), i]));
    const missing = ['Company Code', 'Asset Number', 'Asset Description'].filter(h => !(h in idx));
    if (missing.length) { $('#iErr', el).textContent = 'ไม่พบคอลัมน์ ' + missing.join(', '); $('#iErr', el).hidden = false; return; }
    const seen = new Set();
    rows = [];
    body.forEach(r => {
      const o = {};
      for (const [h, k] of Object.entries(CSV_MAP)) { if (!(h in idx)) continue; const v = (r[idx[h]] ?? '').trim(); o[k] = v === '' ? null : v; }
      if (!o.company_code || !o.asset_no) return;
      o.sub_no = Number(o.sub_no) || 0; o.cap_date = isoDate(o.cap_date); o.dep_start = isoDate(o.dep_start);
      o.useful_life = o.useful_life == null ? null : Number(o.useful_life) || 0;
      o.scrap_pct = o.scrap_pct == null ? null : Number(o.scrap_pct) || 0;
      o.updated_by = S.me.id; o.updated_at = new Date().toISOString();
      const key = o.company_code + '|' + o.asset_no + '|' + o.sub_no;
      if (!seen.has(key)) { seen.add(key); rows.push(o); }
    });
    $('#iInfo', el).textContent = `พบ ${fmtN(rows.length)} รายการ จาก ${new Set(rows.map(r => r.company_code)).size} บริษัท`;
    $('#iGo', el).disabled = !rows.length;
  };
  $('#iGo', el).onclick = async () => {
    const btn = $('#iGo', el); btn.disabled = true; $('#iProg', el).hidden = false; $('#iErr', el).hidden = true;
    const bar = $('#iProg span', el), size = 500;
    for (let i = 0; i < rows.length; i += size) {
      const { error } = await sb.from('assets').upsert(rows.slice(i, i + size), { onConflict: 'company_code,asset_no,sub_no' });
      if (error) { $('#iErr', el).textContent = `นำเข้าไม่สำเร็จที่แถว ${i + 1}: ${error.message}`; $('#iErr', el).hidden = false; btn.disabled = false; return; }
      bar.style.width = Math.min(100, (i + size) / rows.length * 100) + '%';
      btn.textContent = `กำลังนำเข้า ${fmtN(Math.min(i + size, rows.length))} / ${fmtN(rows.length)}`;
    }
    $('#iOk', el).textContent = `นำเข้า ${fmtN(rows.length)} รายการเรียบร้อย`; $('#iOk', el).hidden = false;
    btn.textContent = 'เสร็จแล้ว'; S.rows = []; S.companies = [];
  };
}

async function openUsers() {
  const sh = openSheet('ผู้ใช้งาน', '<div class="loading">กำลังโหลด…</div>');
  const body = $('.body', sh.el);
  async function load() {
    const { data, error } = await sb.from('profiles').select('*').order('created_at');
    if (error) { body.innerHTML = `<div class="err">${esc(error.message)}</div>`; return; }
    body.innerHTML = `<div class="count">${fmtN(data.length)} บัญชี</div><div class="list">${data.map(u => `
      <div class="urow" data-id="${u.id}">
        <div class="r"><b class="mono">${esc(u.username)}</b>
          <span>${u.role === 'admin' ? '<span class="pill p-sky">Admin</span>' : '<span class="pill p-ok">User</span>'}
          ${u.active ? '' : '<span class="pill p-crit">ระงับ</span>'}</span></div>
        <div class="muted small">สร้างเมื่อ ${fmtDT(u.created_at)}</div>
        ${u.id === S.me.id ? '<div class="muted small">บัญชีของคุณ</div>' : `<div class="acts">
          <button class="btn" data-act="role" type="button">${u.role === 'admin' ? 'เปลี่ยนเป็น User' : 'ตั้งเป็น Admin'}</button>
          <button class="btn" data-act="active" type="button">${u.active ? 'ระงับบัญชี' : 'เปิดใช้งาน'}</button>
          <button class="btn" data-act="pass" type="button">ตั้ง Password ใหม่</button></div>
          <div class="passbox" hidden><input class="input" type="text" maxlength="8" placeholder="Password ใหม่ 6–8 ตัว อักษร+ตัวเลข" autocomplete="off">
            <button class="btn primary block" data-act="passgo" type="button" style="margin-top:8px">บันทึก Password</button></div>`}
      </div>`).join('')}</div>`;
    body.querySelector('.list').onclick = async e => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const row = b.closest('.urow'), id = row.dataset.id, u = data.find(x => x.id === id);
      if (b.dataset.act === 'role') { const { error } = await sb.from('profiles').update({ role: u.role === 'admin' ? 'user' : 'admin' }).eq('id', id); if (error) return toast(error.message); load(); }
      if (b.dataset.act === 'active') { const { error } = await sb.from('profiles').update({ active: !u.active }).eq('id', id); if (error) return toast(error.message); load(); }
      if (b.dataset.act === 'pass') $('.passbox', row).hidden = false;
      if (b.dataset.act === 'passgo') {
        const pw = $('.passbox input', row).value;
        if (!PASS_RE.test(pw)) return toast('Password ต้องมีตัวอักษรและตัวเลข ยาว 6–8 ตัว');
        const { data: r, error } = await sb.functions.invoke('account', { body: { action: 'reset_password', user_id: id, password: pw } });
        if (error || !r?.ok) { let m = errText(error || r); try { m = (await error.context.json()).error || m; } catch {} return toast(m); }
        toast('ตั้ง Password ใหม่ให้ ' + u.username + ' แล้ว'); $('.passbox', row).hidden = true;
      }
    };
  }
  load();
}

async function openAllow() {
  const sh = openSheet('รหัสพนักงานที่สมัครได้', `
    <p class="small">ถ้ารายการนี้ว่าง ใครก็สร้างบัญชีได้ ถ้าเพิ่มรหัสพนักงานแล้ว จะสร้างบัญชีได้เฉพาะรหัสในรายการนี้ (บัญชีที่สร้างไว้แล้วยังใช้งานได้ตามเดิม)</p>
    <label class="lb" for="alIn">เพิ่มรหัสพนักงาน (วางได้หลายรหัส คั่นด้วยบรรทัดใหม่ เว้นวรรค หรือจุลภาค)</label>
    <textarea class="input mono" id="alIn" rows="4" placeholder="220304&#10;220234"></textarea>
    <button class="btn primary block" id="alAdd" type="button" style="margin-top:10px">เพิ่มในรายการ</button>
    <div class="count" id="alCount"></div><div class="list" id="alList"></div>`);
  const el = sh.el;
  async function load() {
    const { data, error } = await sb.from('allowed_employees').select('*').order('emp_id');
    if (error) return toast(error.message);
    $('#alCount', el).textContent = data.length ? `${fmtN(data.length)} รหัส` : 'ยังไม่จำกัด ทุกคนสร้างบัญชีได้';
    $('#alList', el).innerHTML = data.map(r => `<div class="urow"><div class="r"><b class="mono">${esc(r.emp_id)}</b>
      <button class="btn danger" data-del="${esc(r.emp_id)}" type="button" style="min-height:36px;padding:4px 12px">ลบ</button></div></div>`).join('');
  }
  $('#alAdd', el).onclick = async () => {
    const ids = [...new Set($('#alIn', el).value.split(/[\s,;]+/).map(s => s.trim()).filter(s => EMP_RE.test(s)))];
    if (!ids.length) return toast('ไม่พบรหัสพนักงานที่เป็นตัวเลข');
    const { error } = await sb.from('allowed_employees').upsert(ids.map(emp_id => ({ emp_id })), { onConflict: 'emp_id', ignoreDuplicates: true });
    if (error) return toast(error.message);
    $('#alIn', el).value = ''; toast(`เพิ่ม ${ids.length} รหัสแล้ว`); load();
  };
  $('#alList', el).onclick = async e => { const b = e.target.closest('[data-del]'); if (!b) return;
    const { error } = await sb.from('allowed_employees').delete().eq('emp_id', b.dataset.del); if (error) return toast(error.message); load(); };
  load();
}

// ---------- บัญชี ----------
function viewMe() {
  $('#view').innerHTML = `<h2 class="title">บัญชีของฉัน</h2>
    <dl class="kv"><dt>User Name</dt><dd class="mono">${esc(S.me.username)}</dd><dt>ชื่อ</dt><dd>${esc(S.me.name_en)}</dd>
      <dt>รหัสพนักงาน</dt><dd class="mono">${esc(S.me.emp_id)}</dd><dt>สิทธิ์</dt><dd>${S.me.role === 'admin' ? 'Admin · เพิ่ม/แก้ไขข้อมูลได้' : 'User · ดู ค้นหา แจ้งผลสำรวจ'}</dd></dl>
    <div class="sec">เปลี่ยน Password</div>
    <div class="card"><input class="input" id="npw" type="password" maxlength="8" autocomplete="new-password" placeholder="Password ใหม่ 6–8 ตัว อักษร+ตัวเลข">
      <button class="btn primary block" id="npwGo" type="button" style="margin-top:10px">บันทึก Password ใหม่</button></div>
    <button class="btn block" id="logout" type="button" style="margin-top:20px">ออกจากระบบ</button>`;
  $('#npwGo').onclick = async () => {
    const pw = $('#npw').value;
    if (!PASS_RE.test(pw)) return toast('Password ต้องมีตัวอักษรและตัวเลข ยาว 6–8 ตัว');
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) return toast(error.message);
    $('#npw').value = ''; toast('เปลี่ยน Password แล้ว');
  };
  $('#logout').onclick = async () => { await sb.auth.signOut(); S.me = null; S.rows = []; renderAuth('login'); };
}

boot().catch(e => renderAuth('login', errText(e)));
})();
