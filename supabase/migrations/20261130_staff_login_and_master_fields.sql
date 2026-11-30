-- รายชื่อพนักงานที่มีสิทธิ์ใช้งาน + รูปแบบ Log in ใหม่ + คอลัมน์จากไฟล์ Asset Master Data รูปแบบใหม่

-- ---------- รายชื่อพนักงาน (ใช้กำหนดสิทธิ์สมัคร และสิทธิ์ admin/user) ----------
create table public.staff (
  id bigint generated always as identity primary key,
  emp_id text not null,
  name_en text,
  lastname_en text,
  name_th text,
  lastname_th text,
  company text,
  department text,
  position text,
  role text not null default 'user' check (role in ('user','admin')),
  allowed boolean not null default true,
  login_name text generated always as (
    case when coalesce(name_en,'') <> '' and coalesce(lastname_en,'') <> ''
      then lower(btrim(name_en) || '.' || left(btrim(lastname_en), 2)) else '' end) stored,
  updated_at timestamptz not null default now(),
  unique (emp_id, login_name)
);
create index staff_emp on public.staff (emp_id);
alter table public.staff enable row level security;
create policy "staff: admin all" on public.staff for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ---------- profiles: ผูกกับ staff, ให้รหัสพนักงานซ้ำได้ (คนละบริษัท) ----------
alter table public.profiles drop constraint profiles_emp_id_key;
alter table public.profiles drop constraint profiles_username_key;
alter table public.profiles add column login_name text;
alter table public.profiles add column staff_id bigint references public.staff(id) on delete set null;
alter table public.profiles alter column name_en drop not null;
create unique index profiles_emp_login on public.profiles (emp_id, login_name);

-- สร้าง profile เมื่อสมัคร: รับเฉพาะบัญชีที่สร้างผ่าน edge function (app_metadata ตั้งได้จาก service role เท่านั้น)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s public.staff;
begin
  if coalesce(new.raw_app_meta_data->>'via', '') <> 'account-fn' then
    raise exception 'sign-up is only allowed through the app';
  end if;
  select * into s from public.staff where id = (new.raw_app_meta_data->>'staff_id')::bigint;
  if s.id is null or not s.allowed then raise exception 'employee is not allowed'; end if;
  insert into public.profiles (id, username, name_en, emp_id, login_name, staff_id, role)
  values (new.id, new.raw_user_meta_data->>'username', s.name_en, s.emp_id, s.login_name, s.id, s.role);
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- เปลี่ยนสิทธิ์/ปิดสิทธิ์ในรายชื่อพนักงาน → มีผลกับบัญชีที่สร้างแล้วด้วย
create or replace function public.sync_staff_to_profile() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set role = new.role, active = new.allowed where staff_id = new.id;
  new.updated_at := now();
  return new;
end $$;
revoke execute on function public.sync_staff_to_profile() from public, anon, authenticated;
create trigger staff_sync before update of role, allowed on public.staff
  for each row execute function public.sync_staff_to_profile();

drop table public.allowed_employees;
drop table public.admin_emp_ids;

-- ---------- assets: คอลัมน์จากไฟล์รูปแบบใหม่ ----------
drop view public.asset_list;
drop view public.survey_list;
alter table public.assets drop column search_text;
alter table public.assets
  add column status_name text,
  add column class_name text,
  add column lifecycle text,
  add column s4_created_at date,
  add column s4_created_by text,
  add column s4_changed_at date,
  add column s4_changed_by text,
  add column lease_text text,
  add column agreement_no text,
  add column agreement_date date,
  add column lease_start date,
  add column lease_end date,
  add column supplier text,
  add column legacy_no text,
  add column serial_no text;
alter table public.assets add column search_text text generated always as (lower(
    coalesce(company_code,'')||' '||coalesce(company_name,'')||' '||asset_no||' '||asset_no||'-'||sub_no||' '||
    coalesce(asset_class,'')||' '||coalesce(class_name,'')||' '||coalesce(description,'')||' '||coalesce(description2,'')||' '||
    coalesce(inventory_no,'')||' '||coalesce(note,'')||' '||coalesce(personnel,'')||' '||coalesce(cost_center,'')||' '||
    coalesce(wbs,'')||' '||coalesce(location,'')||' '||coalesce(license_plate,'')||' '||replace(coalesce(license_plate,''),'-','')||' '||
    coalesce(status_name,'')||' '||coalesce(agreement_no,'')||' '||coalesce(lease_text,'')||' '||coalesce(supplier,'')||' '||
    coalesce(legacy_no,'')||' '||coalesce(serial_no,''))) stored;
create index assets_search_trgm on public.assets using gin (search_text extensions.gin_trgm_ops);

create view public.asset_list with (security_invoker = true) as
select a.*, s.result as last_result, s.surveyed_at as last_surveyed_at, s.location_found as last_location
from public.assets a
left join lateral (
  select result, surveyed_at, location_found from public.surveys x where x.asset_id = a.id order by surveyed_at desc limit 1
) s on true;

create view public.survey_list with (security_invoker = true) as
select s.*, p.username as surveyed_by_name, a.company_code, a.asset_no, a.sub_no, a.description, a.location
from public.surveys s
join public.assets a on a.id = s.asset_id
left join public.profiles p on p.id = s.surveyed_by;

revoke all on public.asset_list, public.survey_list from anon;

-- ---------- ผลสำรวจคงอยู่แม้ลบบัญชีผู้สำรวจ ----------
alter table public.surveys add column surveyor_name text;
alter table public.surveys add column surveyor_emp_id text;
update public.surveys s set surveyor_name = p.username, surveyor_emp_id = p.emp_id from public.profiles p where p.id = s.surveyed_by;
alter table public.surveys alter column surveyed_by drop not null;
alter table public.surveys drop constraint surveys_surveyed_by_fkey;
alter table public.surveys add constraint surveys_surveyed_by_fkey foreign key (surveyed_by) references auth.users(id) on delete set null;
create or replace function public.stamp_surveyor() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  select username, emp_id into new.surveyor_name, new.surveyor_emp_id from public.profiles where id = new.surveyed_by;
  return new;
end $$;
revoke execute on function public.stamp_surveyor() from public, anon, authenticated;
create trigger surveys_stamp before insert on public.surveys for each row execute function public.stamp_surveyor();

drop view public.survey_list;
create view public.survey_list with (security_invoker = true) as
select s.*, coalesce(p.username, s.surveyor_name) as surveyed_by_name, a.company_code, a.asset_no, a.sub_no, a.description, a.location
from public.surveys s
join public.assets a on a.id = s.asset_id
left join public.profiles p on p.id = s.surveyed_by;
revoke all on public.survey_list from anon;
