-- ============================================================================
-- teacher_student_update: allow the four account-key columns.
-- The approval of a transfer request now also keys the student to the sign-in
-- account that asked for it, and the function's allowlist rejected those keys,
-- which failed the WHOLE approval (even a plain device transfer).
-- Safe to run twice. Nothing else about the function changes.
-- ============================================================================

create or replace function public.teacher_student_update(p_token text, p_phone text, p_patch jsonb)
returns public.students
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  tid uuid := public._session_teacher(p_token);
  allowed text[] := array['status','name','name_en','stage_key','batch','group_name','activated_at',
    'flagged_duplicate','duplicate_image_of','duplicate_image_name','phone_change_attempt',
    'transfer_requested','transfer_requested_at','pending_device_token','pending_name','device_token',
    'google_sub','google_email','pending_google_sub','pending_google_email'];
  k text; v_sets text := ''; v_row public.students;
begin
  if p_phone is null or length(btrim(p_phone)) = 0 then raise exception 'bad_input' using errcode = '22023'; end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb then raise exception 'bad_input' using errcode = '22023'; end if;
  for k in select jsonb_object_keys(p_patch) loop
    if not (k = any(allowed)) then raise exception 'column_not_allowed: %', k using errcode = '42501'; end if;
    v_sets := v_sets || case when v_sets = '' then '' else ', ' end || format('%I = r.%I', k, k);
  end loop;
  execute 'update public.students s set ' || v_sets
       || ' from (select * from jsonb_populate_record(null::public.students, $1)) r'
       || ' where s.teacher_id = $2 and s.phone = $3 returning s.*'
    into v_row using p_patch, tid, p_phone;
  if v_row.id is null then raise exception 'student_not_found' using errcode = 'P0002'; end if;
  return v_row;
end $function$;
