// สมัครสมาชิก และให้ admin ตั้งรหัสผ่านใหม่ให้ผู้ใช้
// POST { action: 'signup', username, emp_id, password }
// POST { action: 'reset_password', user_id, password }  (ต้องเป็น admin)
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// User Name = ชื่อภาษาอังกฤษ + "." + 2 ตัวอักษรแรกของนามสกุล เช่น Atiwat.su
const USERNAME_RE = /^[A-Za-z][A-Za-z'-]*(?: [A-Za-z'-]+)*\.[A-Za-z]{2}$/;
const EMP_RE = /^[A-Za-z0-9]{4,10}$/;
// 6–16 ตัว ต้องมีพิมพ์เล็ก พิมพ์ใหญ่ และตัวเลข
const PASSWORD_RE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d]{6,16}$/;
const PASSWORD_MSG = 'Password ต้องยาว 6–16 ตัว มีตัวพิมพ์เล็ก ตัวพิมพ์ใหญ่ และตัวเลข (ใช้ได้เฉพาะ A–Z a–z 0–9)';
const emailFor = (empId: string, login: string) => `${empId}.${login}@asset-data.local`.toLowerCase();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  let body: Record<string, string>;
  try { body = await req.json(); } catch { return json({ error: 'ข้อมูลที่ส่งมาไม่ถูกต้อง' }, 400); }

  if (body.action === 'signup') {
    const username = String(body.username ?? '').trim().replace(/\s+/g, ' ');
    const empId = String(body.emp_id ?? '').trim().toUpperCase();
    const password = String(body.password ?? '');
    if (!USERNAME_RE.test(username)) return json({ error: 'User Name ต้องเป็น ชื่อภาษาอังกฤษ.2 ตัวแรกของนามสกุล เช่น Atiwat.su' }, 400);
    if (!EMP_RE.test(empId)) return json({ error: 'รหัสพนักงานไม่ถูกต้อง' }, 400);
    if (!PASSWORD_RE.test(password)) return json({ error: PASSWORD_MSG }, 400);
    const login = username.toLowerCase();

    const { data: staff } = await admin.from('staff').select('*').eq('emp_id', empId).eq('login_name', login).maybeSingle();
    if (!staff || !staff.allowed) {
      return json({ error: 'ไม่พบสิทธิ์ใช้งานสำหรับ User Name และรหัสพนักงานนี้ ตรวจสอบการสะกด หรือติดต่อผู้ดูแลระบบเพื่อขอสิทธิ์' }, 403);
    }
    const { data: dup } = await admin.from('profiles').select('id').eq('emp_id', empId).eq('login_name', login).maybeSingle();
    if (dup) return json({ error: 'มีบัญชีนี้อยู่แล้ว ให้เข้าสู่ระบบ หรือติดต่อผู้ดูแลระบบเพื่อตั้ง Password ใหม่' }, 409);

    const display = `${staff.name_en}.${staff.lastname_en.slice(0, 2).toLowerCase()}`;
    const { error } = await admin.auth.admin.createUser({
      email: emailFor(empId, login), password, email_confirm: true,
      app_metadata: { via: 'account-fn', staff_id: staff.id },
      user_metadata: { username: display, emp_id: empId },
    });
    if (error) return json({ error: 'สร้างบัญชีไม่สำเร็จ: ' + error.message }, 400);
    return json({ ok: true, username: display, role: staff.role });
  }

  if (body.action === 'reset_password') {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const { data: me } = await admin.auth.getUser(token);
    if (!me?.user) return json({ error: 'กรุณาเข้าสู่ระบบ' }, 401);
    const { data: prof } = await admin.from('profiles').select('role, active').eq('id', me.user.id).maybeSingle();
    if (prof?.role !== 'admin' || !prof.active) return json({ error: 'เฉพาะผู้ดูแลระบบ' }, 403);
    if (!PASSWORD_RE.test(String(body.password ?? ''))) return json({ error: PASSWORD_MSG }, 400);
    const { error } = await admin.auth.admin.updateUserById(String(body.user_id), { password: String(body.password) });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }

  return json({ error: 'unknown action' }, 400);
});
