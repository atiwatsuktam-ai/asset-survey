-- งานสำรวจ (Survey Job): สำรวจตามบริษัท / Location / ผู้ถือครอง / Cost Center / เลือกรายการเอง
-- รหัสงาน Asset Survey_ปี ค.ศ./เลขรัน 3 หลัก เช่น Asset Survey_2026/001

create table public.survey_jobs (
  id bigint generated always as identity primary key,
  code text not null unique,
  year int not null,
  seq int not null,
  job_type text not null check (job_type in ('company','location','personal','cost_center','job')),
  title text not null,
  company_code text,
  scope_value text,
  due_date date,
  status text not null default 'open' check (status in ('open','confirmed')),
  counters text,
  confirm_note text,
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  confirmed_by uuid references auth.users(id) on delete set null,
  confirmed_by_name text,
  confirmed_at timestamptz,
  unique (year, seq)
);
alter table public.survey_jobs enable row level security;
create policy "jobs: members read" on public.survey_jobs for select to authenticated using ((select public.is_member()));
create policy "jobs: admin update" on public.survey_jobs for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "jobs: admin delete" on public.survey_jobs for delete to authenticated using ((select public.is_admin()));

create table public.survey_job_assets (
  job_id bigint not null references public.survey_jobs(id) on delete cascade,
  asset_id bigint not null references public.assets(id) on delete cascade,
  primary key (job_id, asset_id)
);
create index survey_job_assets_asset on public.survey_job_assets (asset_id);
alter table public.survey_job_assets enable row level security;
create policy "job assets: members read" on public.survey_job_assets for select to authenticated using ((select public.is_member()));
create policy "job assets: admin delete" on public.survey_job_assets for delete to authenticated using ((select public.is_admin()));

alter table public.surveys add column job_id bigint references public.survey_jobs(id) on delete set null;
create index surveys_job_asset on public.surveys (job_id, asset_id, surveyed_at desc);

-- ผลสำรวจที่ผูกกับงาน: สินทรัพย์ต้องอยู่ในงาน และงานต้องยังไม่ยืนยันผล
create or replace function public.check_survey_job() returns trigger
language plpgsql security definer set search_path = '' as $$
declare st text;
begin
  if new.job_id is null then return new; end if;
  select status into st from public.survey_jobs where id = new.job_id;
  if st is null then raise exception 'ไม่พบงานสำรวจ'; end if;
  if st <> 'open' then raise exception 'งานสำรวจนี้ยืนยันผลแล้ว บันทึกเพิ่มไม่ได้'; end if;
  if not exists (select 1 from public.survey_job_assets where job_id = new.job_id and asset_id = new.asset_id) then
    raise exception 'สินทรัพย์นี้ไม่อยู่ในงานสำรวจที่เลือก';
  end if;
  return new;
end $$;
revoke execute on function public.check_survey_job() from public, anon, authenticated;
create trigger surveys_check_job before insert or update of job_id on public.surveys
  for each row execute function public.check_survey_job();

-- ยืนยัน/ยกเลิกยืนยัน: บันทึกผู้ยืนยันและเวลาให้อัตโนมัติ
create or replace function public.stamp_job_confirm() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'confirmed' and old.status <> 'confirmed' then
    new.confirmed_by := auth.uid();
    new.confirmed_by_name := (select username from public.profiles where id = auth.uid());
    new.confirmed_at := now();
  elsif new.status = 'open' and old.status <> 'open' then
    new.confirmed_by := null; new.confirmed_by_name := null; new.confirmed_at := null;
  end if;
  return new;
end $$;
revoke execute on function public.stamp_job_confirm() from public, anon, authenticated;
create trigger survey_jobs_confirm before update on public.survey_jobs
  for each row execute function public.stamp_job_confirm();

-- สร้างงานสำรวจ (Admin): ออกเลขรันต่อปี แล้วดึงรายการสินทรัพย์ตามประเภท
create or replace function public.create_survey_job(p_type text, p_title text, p_company text default null,
  p_scope text default null, p_asset_ids bigint[] default null, p_due date default null)
returns json language plpgsql security definer set search_path = '' as $$
declare y int := extract(year from (now() at time zone 'Asia/Bangkok'))::int; s int; j public.survey_jobs; n int;
begin
  if not public.is_admin() then raise exception 'เฉพาะ Admin สร้างงานสำรวจได้'; end if;
  if p_type not in ('company','location','personal','cost_center','job') then raise exception 'ประเภทงานไม่ถูกต้อง'; end if;
  if p_type = 'company' and coalesce(p_company,'') = '' then raise exception 'เลือกบริษัท'; end if;
  if p_type in ('location','personal','cost_center') and p_scope is null then raise exception 'เลือกขอบเขตการสำรวจ'; end if;
  if p_type = 'job' and coalesce(array_length(p_asset_ids,1),0) = 0 then raise exception 'เลือกสินทรัพย์อย่างน้อย 1 รายการ'; end if;
  perform pg_advisory_xact_lock(hashtext('survey_job_seq'));
  select coalesce(max(seq),0) + 1 into s from public.survey_jobs where year = y;
  insert into public.survey_jobs (code, year, seq, job_type, title, company_code, scope_value, due_date, created_by, created_by_name)
  values (format('Asset Survey_%s/%s', y, lpad(s::text, 3, '0')), y, s, p_type, coalesce(nullif(btrim(p_title),''), 'งานสำรวจ'),
    nullif(p_company,''), p_scope, p_due, auth.uid(), (select username from public.profiles where id = auth.uid()))
  returning * into j;
  insert into public.survey_job_assets (job_id, asset_id)
  select j.id, a.id from public.assets a
  where (p_type = 'job' and a.id = any(p_asset_ids))
     or (p_type <> 'job' and (coalesce(p_company,'') = '' or a.company_code = p_company)
         and case p_type when 'company' then true
                         when 'location' then coalesce(a.location,'') = p_scope
                         when 'personal' then coalesce(a.personnel,'') = p_scope
                         when 'cost_center' then coalesce(a.cost_center,'') = p_scope end);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'ไม่พบสินทรัพย์ตามเงื่อนไขที่เลือก'; end if;
  return json_build_object('id', j.id, 'code', j.code, 'total', n);
end $$;
revoke execute on function public.create_survey_job(text,text,text,text,bigint[],date) from public, anon;

-- ตัวเลือกขอบเขต (Location / ผู้ถือครอง / Cost Center / บริษัท) พร้อมจำนวนสินทรัพย์
create or replace function public.survey_scope_options(p_type text, p_company text default null)
returns table(value text, label text, n bigint) language sql stable set search_path = '' as $$
  select v, max(l), count(*) from (
    select case p_type when 'company' then a.company_code when 'location' then coalesce(a.location,'')
             when 'personal' then coalesce(a.personnel,'') when 'cost_center' then coalesce(a.cost_center,'') end v,
           case p_type when 'company' then a.company_code || ' ' || coalesce(a.company_name,'') else null end l
    from public.assets a where coalesce(p_company,'') = '' or a.company_code = p_company) x
  group by v order by count(*) desc;
$$;
revoke execute on function public.survey_scope_options(text,text) from public, anon;

-- รายการในงาน + ผลสำรวจล่าสุดของงานนั้น
create view public.survey_job_items with (security_invoker = true) as
select ja.job_id, a.id as asset_id, a.company_code, a.company_name, a.asset_no, a.sub_no, a.asset_class, a.description,
  a.location, a.note, a.personnel, a.cost_center, a.license_plate, a.search_text,
  s.id as survey_id, s.result, s.surveyed_at, s.location_found, s.holder, s.remark, s.photo_path,
  coalesce(p.username, s.surveyor_name) as surveyed_by_name
from public.survey_job_assets ja
join public.assets a on a.id = ja.asset_id
left join lateral (
  select * from public.surveys x where x.job_id = ja.job_id and x.asset_id = ja.asset_id order by x.surveyed_at desc limit 1
) s on true
left join public.profiles p on p.id = s.surveyed_by;

-- สรุปต่องาน
create view public.survey_job_summary with (security_invoker = true) as
select j.*, coalesce(c.total,0) total, coalesce(c.surveyed,0) surveyed, coalesce(c.found_ok,0) found_ok,
  coalesce(c.found_damaged,0) found_damaged, coalesce(c.not_found,0) not_found, coalesce(c.other,0) other,
  (select string_agg(distinct coalesce(p.username, s.surveyor_name), ', ')
     from public.surveys s left join public.profiles p on p.id = s.surveyed_by where s.job_id = j.id) surveyors,
  (select max(s.surveyed_at) from public.surveys s where s.job_id = j.id) last_surveyed_at
from public.survey_jobs j
left join lateral (
  select count(*) total, count(r) surveyed, count(*) filter (where r='found_ok') found_ok,
    count(*) filter (where r='found_damaged') found_damaged, count(*) filter (where r='not_found') not_found,
    count(*) filter (where r='other') other
  from (select (select x.result from public.surveys x where x.job_id = j.id and x.asset_id = ja.asset_id order by x.surveyed_at desc limit 1) r
        from public.survey_job_assets ja where ja.job_id = j.id) t
) c on true;
revoke all on public.survey_job_items, public.survey_job_summary from anon;

-- แดชบอร์ด: แยกตามมิติ (ทั้งระบบ หรือเฉพาะงาน)
create or replace function public.survey_breakdown(p_job bigint default null, p_dim text default 'company', p_company text default null, p_limit int default 15)
returns table(grp text, total bigint, surveyed bigint, found_ok bigint, found_damaged bigint, not_found bigint, other bigint)
language sql stable set search_path = '' as $$
  with base as (
    select a.*, (select x.result from public.surveys x where x.asset_id = a.id and (p_job is null or x.job_id = p_job)
                 order by x.surveyed_at desc limit 1) r
    from public.assets a
    where (p_job is null or exists (select 1 from public.survey_job_assets ja where ja.job_id = p_job and ja.asset_id = a.id))
      and (coalesce(p_company,'') = '' or a.company_code = p_company)
  )
  select case p_dim when 'company' then company_code || ' ' || coalesce(company_name,'')
           when 'location' then coalesce(nullif(location,''),'(ไม่ระบุ)')
           when 'cost_center' then coalesce(nullif(cost_center,''),'(ไม่ระบุ)')
           when 'personal' then coalesce(nullif(personnel,''),'(ไม่ระบุ)')
           when 'class' then asset_class else 'ทั้งหมด' end g,
    count(*), count(r), count(*) filter (where r='found_ok'), count(*) filter (where r='found_damaged'),
    count(*) filter (where r='not_found'), count(*) filter (where r='other')
  from base group by 1 order by 2 desc limit p_limit;
$$;
revoke execute on function public.survey_breakdown(bigint,text,text,int) from public, anon;

-- แดชบอร์ด: จำนวนที่สำรวจรายวัน และรายผู้สำรวจ
create or replace function public.survey_activity(p_job bigint default null, p_company text default null, p_days int default 30)
returns json language sql stable set search_path = '' as $$
  with s as (
    select x.*, coalesce(p.username, x.surveyor_name) who from public.surveys x
    join public.assets a on a.id = x.asset_id
    left join public.profiles p on p.id = x.surveyed_by
    where (p_job is null or x.job_id = p_job) and (coalesce(p_company,'') = '' or a.company_code = p_company)
  )
  select json_build_object(
    'daily', (select coalesce(json_agg(json_build_object('d', d, 'n', n) order by d), '[]') from (
       select (surveyed_at at time zone 'Asia/Bangkok')::date d, count(*) n from s
       where surveyed_at > now() - make_interval(days => p_days) group by 1) t),
    'people', (select coalesce(json_agg(json_build_object('who', who, 'n', n) order by n desc), '[]') from (
       select coalesce(who,'–') who, count(*) n from s group by 1 order by 2 desc limit 10) t));
$$;
revoke execute on function public.survey_activity(bigint,text,int) from public, anon;
