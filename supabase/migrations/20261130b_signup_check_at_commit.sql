-- GoTrue ใส่ app_metadata หลัง insert ในธุรกรรมเดียวกัน จึงตรวจตอน commit (deferred) และอ่านแถวล่าสุดจากตาราง
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare u auth.users; s public.staff;
begin
  select * into u from auth.users where id = new.id;
  if u.id is null then return null; end if;
  if coalesce(u.raw_app_meta_data->>'via', '') <> 'account-fn' then
    raise exception 'sign-up is only allowed through the app';
  end if;
  select * into s from public.staff where id = (u.raw_app_meta_data->>'staff_id')::bigint;
  if s.id is null or not s.allowed then raise exception 'employee is not allowed'; end if;
  insert into public.profiles (id, username, name_en, emp_id, login_name, staff_id, role)
  values (u.id, u.raw_user_meta_data->>'username', s.name_en, s.emp_id, s.login_name, s.id, s.role)
  on conflict (id) do nothing;
  -- ผลสำรวจของบัญชีเดิมที่ถูกลบ (รหัสพนักงานเดียวกัน) กลับมาเป็นของบัญชีใหม่
  update public.surveys set surveyed_by = u.id where surveyed_by is null and surveyor_emp_id = s.emp_id;
  return null;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
drop trigger on_auth_user_created on auth.users;
create constraint trigger on_auth_user_created after insert on auth.users
  deferrable initially deferred for each row execute function public.handle_new_user();
