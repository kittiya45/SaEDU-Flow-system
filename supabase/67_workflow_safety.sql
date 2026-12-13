-- 67_workflow_safety.sql — ช่องโหว่ใน workflow ที่พบจากการตรวจระบบ 2026-12-13
--
-- 1) ผู้รับทราบ (document_acks) บันทึกไฟล์ที่ประทับลายเซ็นรับทราบไม่ได้
--    policy document_files_insert/update (05, 40) ให้เขียนได้เฉพาะ admin, ผู้จัดทำ, ผู้รับเอกสารส่งต่อ
--    และผู้ที่มีขั้นตอนในเอกสาร — หนังสือขาเข้ามีขั้นตอนเดียว (ผู้จัดทำ) ผู้ที่ถูกเสนอให้รับทราบ
--    (ค่าเริ่มต้นคือหัวหน้านิสิต/เลขานุการ) จึงไม่เข้าเงื่อนไขใดเลย: RLS ปฏิเสธ แถว [ลงนาม] ไม่ถูกสร้าง/แก้
--    หน้าเว็บบันทึก "รับทราบ" ได้ (document_acks มี policy ของตัวเอง) แต่ลายเซ็นไม่อยู่ในไฟล์
--    และทิ้งไฟล์ค้างไว้ใน Storage — ประวัติเอกสารมีแถว 'ฝังลายเซ็นรับทราบไม่สำเร็จ'
--    แก้: เพิ่มผู้ที่ "ยังรอรับทราบ" (status = 'pending') ของเอกสารนั้นในทั้งสอง policy
--    ผ่านฟังก์ชัน security definer (กติกาจาก 64: policy ห้ามค้นตารางอื่นที่อาจวนกลับมา)
--    รับทราบแล้วสิทธิ์นี้หมดไปเอง
--
-- 2) user_directory ไม่มี expires_at — บัญชี กนค. ที่หมดอายุยังขึ้นในตัวเลือกผู้ลงนาม
--    และถูกเลือกเป็นค่าเริ่มต้น (หัวหน้านิสิต/เหรัญญิก) ได้ ทั้งที่ตั้งแต่ 61 บัญชีนั้นทำอะไรไม่ได้เลย
--    แก้: เพิ่มคอลัมน์ expires_at ต่อท้าย view (create or replace เพิ่มคอลัมน์ท้ายได้ สิทธิ์เดิมคงอยู่)
--    หน้าเว็บกรองเอง (dirUsable ใน utils.js) จึงใช้ได้ทั้งก่อนและหลังรันไฟล์นี้
--
-- 3) งานหลายคำสั่งจากหน้าเว็บที่ล้มกลางทางแล้วเอกสารค้างครึ่ง ๆ กลาง ๆ — ย้ายเป็น transaction เดียว
--    cancel_document(p_doc, p_note)              ยกเลิกเอกสาร (เดิม doCancelDoc: PATCH ทีละขั้น + เอกสาร + ประวัติ)
--    replace_workflow_steps(p_doc, p_steps, …)   เขียนขั้นตอนใหม่ของฉบับร่าง/รอบแก้ไข
--                                                (เดิม _rebuildDraftSteps: ลบทั้งหมดแล้วใส่ใหม่ทีละแถว
--                                                 ล้มกลางทาง = เอกสารเหลือขั้นตอนไม่ครบหรือไม่มีเลย)
--    reassign_workflow_step(p_step, p_user, …)   เจ้าหน้าที่เปลี่ยนผู้ลงนามของขั้นตอนที่ยังไม่ถึง/กำลังรอ
--                                                (เดิมมีแต่เครื่องมือใน Dev Panel — ผู้ลงนามลาออก/บัญชีหมดอายุ
--                                                 แล้วเอกสารค้างโดยไม่มีใครทำต่อได้)
--    หน้าเว็บเรียก RPC ก่อน และ fallback เป็นวิธีเดิมถ้ายังไม่ได้รันไฟล์นี้ — ลำดับการ deploy จึงไม่สำคัญ
--
-- รันซ้ำได้ · ต้องรันหลัง 05, 22 (step_deadline_ts), 40, 43, 61, 64
-- ⚠️ ข้อความ action 'ยกเลิกเอกสาร' ใน document_history ถูกใช้ค้นหา (54_purge_cancelled_docs.mjs) ห้ามเปลี่ยน

begin;

-- ── 1) ผู้รอรับทราบเขียน document_files ของเอกสารนั้นได้ ─────────────────────
create or replace function public.ack_pending_participant(p_doc uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.document_acks a
    where a.document_id = p_doc
      and a.status = 'pending'
      and a.user_id = (select id from public.current_profile())
  );
$$;
revoke execute on function public.ack_pending_participant(uuid) from public, anon;
grant execute on function public.ack_pending_participant(uuid) to authenticated, service_role;

-- คัดลอกเงื่อนไขเดิมจาก 05/40 ทุกข้อ แล้วเพิ่มบรรทัดสุดท้าย
drop policy if exists document_files_insert on public.document_files;
create policy document_files_insert on public.document_files for insert
  with check (
    public.is_admin()
    or exists (select 1 from public.documents d
      where d.id = document_files.document_id
        and (d.created_by = (select id from public.current_profile())
          or d.forwarded_to_id = (select id from public.current_profile())))
    or exists (select 1 from public.workflow_steps ws
      where ws.document_id = document_files.document_id
        and (ws.assigned_to = (select id from public.current_profile())
          or ws.rejected_by = (select id from public.current_profile())))
    or public.ack_pending_participant(document_files.document_id)
  );

drop policy if exists document_files_update on public.document_files;
create policy document_files_update on public.document_files for update
  using (
    public.is_admin()
    or exists (select 1 from public.documents d
      where d.id = document_files.document_id
        and (d.created_by = (select id from public.current_profile())
          or d.forwarded_to_id = (select id from public.current_profile())))
    or exists (select 1 from public.workflow_steps ws
      where ws.document_id = document_files.document_id
        and (ws.assigned_to = (select id from public.current_profile())
          or ws.rejected_by = (select id from public.current_profile())))
    or public.ack_pending_participant(document_files.document_id)
  )
  with check (
    public.is_admin()
    or exists (select 1 from public.documents d
      where d.id = document_files.document_id
        and (d.created_by = (select id from public.current_profile())
          or d.forwarded_to_id = (select id from public.current_profile())))
    or exists (select 1 from public.workflow_steps ws
      where ws.document_id = document_files.document_id
        and (ws.assigned_to = (select id from public.current_profile())
          or ws.rejected_by = (select id from public.current_profile())))
    or public.ack_pending_participant(document_files.document_id)
  );

-- ── 2) user_directory + expires_at (คอลัมน์เดิมทุกตัวต้องอยู่ลำดับเดิม) ───────
create or replace view public.user_directory as
  select id, full_name, email, contact_email, role_code,
         position_code, department, is_active, approval_status, expires_at
  from public.users;
-- create or replace view คงสิทธิ์เดิม แต่ย้ำให้ตรงกับ 43_lock_down_user_views.sql
revoke all on public.user_directory from anon, public;
grant select on public.user_directory to authenticated;

-- ── 3a) ยกเลิกเอกสาร ────────────────────────────────────────────────────────
-- กติกาเดียวกับ canCancelDoc() + doCancelDoc() ใน utils.js/docDetail.js:
-- ผู้จัดทำ หรือ ROLE-STF/SYS (is_admin) / ROLE-DEV · ทุกสถานะยกเว้น cancelled
-- ปิดเฉพาะขั้นตอน pending/active — done/rejected เป็นหลักฐานว่าใครเซ็น/ใครตีกลับ ต้องคงไว้
create or replace function public.cancel_document(p_doc uuid, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_doc public.documents%rowtype;
  v_open uuid[];
begin
  select id into v_uid from public.current_profile();
  if v_uid is null then raise exception 'not authenticated'; end if;
  if coalesce(btrim(p_note), '') = '' then raise exception 'cancel reason required'; end if;

  select * into v_doc from public.documents where id = p_doc for update;
  if not found then raise exception 'document not found'; end if;
  if v_doc.created_by is distinct from v_uid and not public.is_admin() and not public.is_dev() then
    raise exception 'not allowed to cancel this document';
  end if;
  if v_doc.status not in ('draft','pending','rejected','numbering','completed','awaiting_submit') then
    raise exception 'document status changed (%)', v_doc.status;
  end if;

  select coalesce(array_agg(distinct assigned_to) filter (where assigned_to is not null), '{}')
    into v_open
  from public.workflow_steps
  where document_id = p_doc and status in ('pending','active');

  update public.workflow_steps set status = 'cancelled'
  where document_id = p_doc and status in ('pending','active');

  update public.documents set status = 'cancelled', updated_at = now() where id = p_doc;

  insert into public.document_history(document_id, action, performed_by, note)
  values (p_doc, 'ยกเลิกเอกสาร', v_uid, btrim(p_note));

  return jsonb_build_object('status', 'cancelled', 'open_assignees', to_jsonb(v_open),
                            'created_by', v_doc.created_by);
end;
$$;
revoke execute on function public.cancel_document(uuid, text) from public, anon;
grant execute on function public.cancel_document(uuid, text) to authenticated, service_role;

-- ── 3b) เขียนขั้นตอนใหม่ทั้งชุด (ฉบับร่าง / รอบแก้ไขที่เปลี่ยนผู้ลงนาม) ─────────
-- p_steps = [{step_number, step_name, role_required, assigned_to, deadline_days,
--             status, deadline_datetime, action_taken, action_at, completed_at}, …]
-- หน้าเว็บคำนวณสถานะแต่ละขั้นเหมือนเดิม (_rebuildDraftSteps) ฟังก์ชันนี้ตรวจรูปแล้วเขียนทั้งชุด
-- พร้อมสถานะเอกสารใน transaction เดียว — ล้มตรงไหนก็ย้อนกลับทั้งหมด
create or replace function public.replace_workflow_steps(
  p_doc uuid, p_steps jsonb, p_status text, p_current_step integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_doc public.documents%rowtype;
  v_n int;
  v_bad int;
begin
  select id into v_uid from public.current_profile();
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_doc from public.documents where id = p_doc for update;
  if not found then raise exception 'document not found'; end if;
  if v_doc.created_by is distinct from v_uid and not public.is_admin() and not public.is_dev() then
    raise exception 'only creator can change the signers';
  end if;
  -- เขียนขั้นตอนใหม่ได้เฉพาะเอกสารที่ยังไม่มีใครลงนามต่อ — ฉบับร่าง หรือถูกส่งคืนมาแก้ไข
  if v_doc.status not in ('draft','rejected') then
    raise exception 'document status changed (%)', v_doc.status;
  end if;
  if p_status not in ('draft','rejected','pending','numbering','completed') then
    raise exception 'invalid target status %', p_status;
  end if;

  if jsonb_typeof(p_steps) is distinct from 'array' or jsonb_array_length(p_steps) = 0 then
    raise exception 'steps required';
  end if;
  v_n := jsonb_array_length(p_steps);

  select count(*) into v_bad
  from jsonb_array_elements(p_steps) with ordinality as e(s, i)
  where (e.s->>'step_number')::int is distinct from e.i::int
     or coalesce(e.s->>'status','') not in ('pending','active','done');
  if v_bad > 0 then raise exception 'steps must be numbered 1..n with status pending/active/done'; end if;
  if (select count(*) from jsonb_array_elements(p_steps) e(s) where e.s->>'status' = 'active') > 1 then
    raise exception 'at most one active step';
  end if;

  delete from public.workflow_steps where document_id = p_doc;

  insert into public.workflow_steps(document_id, step_number, step_name, role_required, assigned_to,
    deadline_days, status, deadline_datetime, action_taken, action_at, completed_at)
  select p_doc,
         (e.s->>'step_number')::int,
         e.s->>'step_name',
         e.s->>'role_required',
         nullif(e.s->>'assigned_to','')::uuid,
         coalesce((e.s->>'deadline_days')::int, 2),
         e.s->>'status',
         nullif(e.s->>'deadline_datetime','')::timestamptz,
         nullif(e.s->>'action_taken',''),
         nullif(e.s->>'action_at','')::timestamptz,
         nullif(e.s->>'completed_at','')::timestamptz
  from jsonb_array_elements(p_steps) e(s);

  update public.documents
     set status = p_status, current_step = p_current_step, total_steps = v_n, updated_at = now()
   where id = p_doc;

  return jsonb_build_object('steps', v_n, 'status', p_status);
end;
$$;
revoke execute on function public.replace_workflow_steps(uuid, jsonb, text, integer) from public, anon;
grant execute on function public.replace_workflow_steps(uuid, jsonb, text, integer) to authenticated, service_role;

-- ── 3c) เจ้าหน้าที่เปลี่ยนผู้ลงนาม ─────────────────────────────────────────────
-- เฉพาะ ROLE-STF/SYS (is_admin) และ ROLE-DEV · ขั้นตอน pending/active ของเอกสารที่ยังเดินอยู่
-- ผู้รับใหม่ต้องเป็นบัญชีที่ใช้งานได้ (อนุมัติแล้ว เปิดอยู่ ไม่หมดอายุ)
-- ขั้นที่กำลังรออยู่ (active) ได้กำหนดเวลาใหม่นับจากวันนี้ — ผู้รับใหม่เพิ่งได้เอกสาร
create or replace function public.reassign_workflow_step(p_step uuid, p_user uuid, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_step public.workflow_steps%rowtype;
  v_doc public.documents%rowtype;
  v_old_name text;
  v_new_name text;
begin
  select id into v_uid from public.current_profile();
  if v_uid is null then raise exception 'not authenticated'; end if;
  if not public.is_admin() and not public.is_dev() then raise exception 'staff only'; end if;

  select * into v_step from public.workflow_steps where id = p_step for update;
  if not found then raise exception 'step not found'; end if;
  select * into v_doc from public.documents where id = v_step.document_id for update;
  if v_doc.status not in ('draft','pending','rejected') then
    raise exception 'document status does not allow changing signers (%)', v_doc.status;
  end if;
  if v_step.status not in ('pending','active') then
    raise exception 'step already finished (%)', v_step.status;
  end if;
  if v_step.step_number = 1 then raise exception 'cannot reassign the creator step'; end if;

  select full_name into v_new_name from public.users
   where id = p_user and is_active is true and approval_status = 'approved'
     and (expires_at is null or expires_at > now());
  if v_new_name is null then raise exception 'new signer account is not usable'; end if;
  if p_user = v_step.assigned_to then raise exception 'same signer'; end if;
  select full_name into v_old_name from public.users where id = v_step.assigned_to;

  update public.workflow_steps
     set assigned_to = p_user,
         deadline_datetime = case when status = 'active'
                                  then public.step_deadline_ts(deadline_days)
                                  else deadline_datetime end
   where id = p_step;

  insert into public.document_history(document_id, action, performed_by, note)
  values (v_step.document_id, 'เปลี่ยนผู้ลงนาม', v_uid,
          'ขั้นตอนที่ ' || v_step.step_number || ' (' || v_step.step_name || '): '
          || coalesce(v_old_name, 'ไม่มีผู้รับผิดชอบ') || ' → ' || v_new_name
          || coalesce(' — ' || nullif(btrim(p_note), ''), ''));

  return jsonb_build_object('active', v_step.status = 'active', 'document_id', v_step.document_id,
                            'old_user', v_step.assigned_to, 'new_user', p_user);
end;
$$;
revoke execute on function public.reassign_workflow_step(uuid, uuid, text) from public, anon;
grant execute on function public.reassign_workflow_step(uuid, uuid, text) to authenticated, service_role;

commit;

-- ตรวจหลังรัน: ควรได้ 4 ฟังก์ชัน, view มี expires_at, และ policy ของ document_files อ้าง ack_pending_participant
select proname from pg_proc
 where proname in ('ack_pending_participant','cancel_document','replace_workflow_steps','reassign_workflow_step')
 order by proname;
select exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'user_directory' and column_name = 'expires_at')
       as user_directory_has_expires_at;
select policyname, cmd from pg_policies
 where tablename = 'document_files'
   and (coalesce(qual,'') || coalesce(with_check,'')) like '%ack_pending_participant%';
