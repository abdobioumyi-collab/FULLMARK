-- ============================================================================
-- Student identity: the account key is the sign-in identity (Google now,
-- Telegram later), not the phone number.
--   * the phone is a field collected at registration
--   * a returning student signs in with the same account and is straight in
--   * a different account presenting a number that already belongs to a
--     student does NOT become that student: it goes to the teacher as a request
-- Safe to run twice. Nothing here touches existing rows or drops anything.
-- Prepared 2026-12-17 (build 2026-12-17.15). Not applied yet.
-- ============================================================================

alter table public.students add column if not exists pending_google_sub   text;
alter table public.students add column if not exists pending_google_email text;
alter table public.students add column if not exists telegram_id          text;
alter table public.students add column if not exists telegram_phone       text;

create index if not exists students_teacher_google_idx
  on public.students (teacher_id, google_sub);
create index if not exists students_teacher_pending_google_idx
  on public.students (teacher_id, pending_google_sub);

-- ---------------------------------------------------------------------------
-- 1) The door. A signed-in account asks "who am I on this platform?"
--    Returns: no_session | new | request_pending | pending | ok | kicked
-- ---------------------------------------------------------------------------
create or replace function public.student_google_login(p_slug text, p_device text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  tid     uuid := public._student_teacher(p_slug);
  v_uid   uuid := auth.uid();
  s       public.students;
begin
  if v_uid is null then
    return jsonb_build_object('status', 'no_session');
  end if;
  if p_device is null or length(p_device) < 16 or length(p_device) > 80 then
    raise exception 'bad_input' using errcode = '22023';
  end if;

  -- this account already owns a student on this platform
  select * into s
    from public.students
   where teacher_id = tid and google_sub = v_uid::text
   limit 1;
  if found then
    if s.status = 'kicked' then
      return jsonb_build_object('status', 'kicked', 'row', public._student_safe(s, p_device, null));
    end if;
    -- same account, any device: straight in, and this device becomes the one
    update public.students
       set device_token = p_device, updated_at = now()
     where id = s.id
     returning * into s;
    return jsonb_build_object(
      'status', case when s.status = 'active' then 'ok' else 'pending' end,
      'row', public._student_safe(s, p_device, null));
  end if;

  -- this account already asked to take over a number, and is waiting
  select * into s
    from public.students
   where teacher_id = tid
     and pending_google_sub = v_uid::text
     and coalesce(transfer_requested, false)
   limit 1;
  if found then
    return jsonb_build_object('status', 'request_pending', 'row', public._student_safe(s, null, p_device));
  end if;

  return jsonb_build_object('status', 'new');
end $function$;

-- ---------------------------------------------------------------------------
-- 2) Lookup by number only, for the "is this you?" screen.
--    Name and grade only. Never the receipt, the points or anything else.
-- ---------------------------------------------------------------------------
create or replace function public.student_phone_lookup(p_slug text, p_phone text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  tid uuid := public._student_teacher(p_slug);
  s   public.students;
  v_phone text := btrim(coalesce(p_phone, ''));
begin
  if length(v_phone) < 8 or length(v_phone) > 20 then
    return jsonb_build_object('found', false);
  end if;
  select * into s from public.students where teacher_id = tid and phone = v_phone;
  if not found then
    return jsonb_build_object('found', false);
  end if;
  return jsonb_build_object(
    'found',  true,
    'name',   s.name,
    'stage',  s.stage_key,
    'status', s.status,
    'claimed', (s.google_sub is not null or s.telegram_id is not null));
end $function$;

-- ---------------------------------------------------------------------------
-- 3) A different sign-in presents an existing number.
--    Same device that already owns the account  -> bind now, straight in.
--    Anything else                              -> a request for the teacher.
--    The old device keeps working until the teacher approves.
-- ---------------------------------------------------------------------------
create or replace function public.student_request_google(p_slug text, p_phone text, p_device text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  tid     uuid := public._student_teacher(p_slug);
  v_uid   uuid := auth.uid();
  v_email text := nullif(auth.jwt() ->> 'email', '');
  v_phone text := btrim(coalesce(p_phone, ''));
  s       public.students;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_device is null or length(p_device) < 16 or length(p_device) > 80 then
    raise exception 'bad_input' using errcode = '22023';
  end if;

  select * into s from public.students where teacher_id = tid and phone = v_phone;
  if not found then
    return jsonb_build_object('result', 'not_found');
  end if;
  if s.status = 'kicked' then
    return jsonb_build_object('result', 'kicked');
  end if;
  if s.google_sub = v_uid::text then
    return jsonb_build_object('result', 'already', 'row', public._student_safe(s, p_device, null));
  end if;
  -- this account already owns a different student on this platform
  if exists (select 1 from public.students s2
              where s2.teacher_id = tid and s2.google_sub = v_uid::text and s2.id <> s.id) then
    return jsonb_build_object('result', 'account_taken');
  end if;

  -- the same device that already owns the account: bind now, no waiting
  if s.google_sub is null and s.device_token is not null and s.device_token = p_device then
    update public.students
       set google_sub = v_uid::text,
           google_email = coalesce(v_email, google_email),
           updated_at = now()
     where id = s.id
     returning * into s;
    return jsonb_build_object('result', 'bound', 'row', public._student_safe(s, p_device, null));
  end if;

  -- otherwise: a request for the teacher, old device untouched
  if coalesce(s.transfer_requested, false)
     and s.transfer_requested_at > now() - interval '5 minutes'
     and s.pending_google_sub is distinct from v_uid::text then
    raise exception 'transfer_throttled' using errcode = '54000';
  end if;

  update public.students
     set pending_google_sub   = v_uid::text,
         pending_google_email = coalesce(v_email, pending_google_email),
         pending_device_token = p_device,
         transfer_requested   = true,
         transfer_requested_at = now()
   where id = s.id
   returning * into s;

  return jsonb_build_object('result', 'requested', 'row', public._student_safe(s, null, p_device));
end $function$;

-- ---------------------------------------------------------------------------
-- 4) Right after a fresh registration on this device: key the new account
--    to the sign-in identity that just registered it.
-- ---------------------------------------------------------------------------
create or replace function public.student_bind_after_register(p_slug text, p_phone text, p_device text)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  tid     uuid := public._student_teacher(p_slug);
  v_uid   uuid := auth.uid();
  v_email text := nullif(auth.jwt() ->> 'email', '');
  s       public.students;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'no_session');
  end if;
  select * into s
    from public.students
   where teacher_id = tid and phone = btrim(coalesce(p_phone, ''))
   limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if s.google_sub is not null and s.google_sub <> v_uid::text then
    return jsonb_build_object('ok', false, 'reason', 'account_taken');
  end if;
  if s.device_token is distinct from p_device then
    return jsonb_build_object('ok', false, 'reason', 'other_device');
  end if;
  if exists (select 1 from public.students s2
              where s2.teacher_id = tid and s2.google_sub = v_uid::text and s2.id <> s.id) then
    return jsonb_build_object('ok', false, 'reason', 'google_used');
  end if;
  update public.students
     set google_sub = v_uid::text,
         google_email = coalesce(v_email, google_email),
         updated_at = now()
   where id = s.id;
  return jsonb_build_object('ok', true);
end $function$;

grant execute on function public.student_google_login(text, text)          to anon, authenticated;
grant execute on function public.student_phone_lookup(text, text)          to anon, authenticated;
grant execute on function public.student_request_google(text, text, text)  to anon, authenticated;
grant execute on function public.student_bind_after_register(text, text, text) to anon, authenticated;
