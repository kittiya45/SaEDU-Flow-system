-- 63_revision_resubmit.sql — ส่งคืนแก้ไข → แก้ไข → ส่งฉบับแก้ไขในเลขเดิม (2026-12)
--
-- เดิม: การดึงกลับ (recall_document) และการที่เจ้าหน้าที่ไม่อนุมัติ (forward_decline) "ล้างขั้นตอนทั้งหมด"
-- ทันทีที่กด ผู้ลงนามทุกคนจึงต้องลงนามใหม่ตั้งแต่ขั้นที่ 2 แม้คนที่ตีกลับจะเป็นอาจารย์ขั้นสุดท้าย
-- และเจ้าหน้าที่ส่งคืนได้เฉพาะก่อนกด "รับเรื่อง"
--
-- ใหม่: การส่งคืนไม่แตะขั้นตอนที่ลงนามแล้ว แต่จด "จุดที่จะกลับไปต่อ" ไว้ที่เอกสาร แล้วให้ผู้จัดทำเลือก
-- ตอนส่งฉบับแก้ไข (resubmit_revision) ว่าจะ
--   resume  = กลับไปที่ผู้ส่งคืน (ผู้ที่ลงนามแล้วไม่ต้องลงนามซ้ำ — ใช้เมื่อแก้บนไฟล์ที่มีลายเซ็นเดิม)
--   restart = ลงนามใหม่ทั้งหมดตั้งแต่ขั้นที่ 2 (ใช้เมื่ออัปโหลดไฟล์ใหม่ทั้งไฟล์)
-- ผู้ส่งคืนบังคับ restart ได้ (revision_restart) เมื่อแก้เนื้อหามาก
-- เลขหนังสือที่ออกไปแล้วไม่ถูกล้าง — หน้าออกเลข (docNum.js) ประทับเลขเดิมแทนการออกเลขใหม่
--
-- ฟังก์ชันเดิม recall_document / forward_decline ยังอยู่ — หน้าเว็บรุ่นก่อนไฟล์นี้ยังเรียกได้ตามเดิม
-- หน้าเว็บรุ่นใหม่ตรวจว่ารันไฟล์นี้แล้วจากคอลัมน์ documents.revision_restart
-- ถ้ายังไม่รัน จะทำงานแบบเดิมทั้งหมด (ไม่มีอะไรพัง)
--
-- รันซ้ำได้ (if not exists / create or replace) · ต้องรันหลัง 22, 23, 31, 38, 55
-- ⚠️ อย่าเปลี่ยนข้อความ action ใน document_history: 'ดึงเอกสารกลับ' และ
--    'ไม่อนุมัติ — ส่งคืนให้ดำเนินการใหม่' ถูกใช้ค้นหา/แสดงผลในหน้าเว็บ
begin;

-- ── 1) คอลัมน์ "อยู่ระหว่างแก้ไข" บนเอกสาร ─────────────────────────────────────────
alter table public.documents add column if not exists revision_from text;            -- reject | staff | recall
alter table public.documents add column if not exists revision_by uuid
  references public.users(id) on delete set null;                                    -- ผู้ส่งคืน/ผู้ดึงกลับ (แจ้งกลับเมื่อแก้เสร็จ)
alter table public.documents add column if not exists revision_at timestamptz;
alter table public.documents add column if not exists revision_resume_step integer;  -- step_number ที่จะเปิดต่อ · 0 = ลายเซ็นครบแล้ว กลับไปออกเลข · null = ต้องเริ่มใหม่
alter table public.documents add column if not exists revision_restart boolean not null default false;  -- ผู้ส่งคืนกำหนดให้ลงนามใหม่ทั้งหมด

-- ── 2) ผู้ลงนามตีกลับ — บันทึกจุดกลับไปต่อหลัง workflow_action('reject') ─────────────
-- workflow_action() ไม่ถูกแก้ (ผูกกับการสลับ incoming/outgoing — ดู 37) ฝั่งเว็บเรียกฟังก์ชันนี้ต่อท้าย
create or replace function public.mark_revision(p_doc uuid, p_restart boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_doc public.documents%rowtype;
  v_step public.workflow_steps%rowtype;
begin
  select id into v_uid from public.current_profile();
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_doc from public.documents where id = p_doc for update;
  if not found then raise exception 'document not found'; end if;
  if v_doc.status <> 'rejected' then raise exception 'document not rejected'; end if;

  select * into v_step from public.workflow_steps
  where document_id = p_doc and status = 'rejected'
  order by action_at desc nulls last, step_number desc
  limit 1;
  if not found then raise exception 'no rejected step'; end if;

  if v_step.rejected_by is distinct from v_uid
     and not public.is_admin() and not public.is_dev() then
    raise exception 'not the rejecter';
  end if;

  update public.documents set
    revision_from = 'reject',
    revision_by = coalesce(v_step.rejected_by, v_uid),
    revision_at = coalesce(v_step.action_at, now()),
    revision_resume_step = v_step.step_number,
    revision_restart = coalesce(p_restart, false)
  where id = p_doc;
end;
$$;

-- ── 3) ผู้จัดทำดึงกลับมาแก้ไข ─────────────────────────────────────────────────────
-- ดึงได้ระหว่างลงนาม (pending) · ลงนามครบรอออกเลข (numbering) · ออกเลขแล้วแต่เจ้าหน้าที่ยังไม่รับ
-- ขั้นที่ลงนามแล้วคงไว้ ขั้นที่ถืองานอยู่ถูกพักเป็น pending (ผู้ถือจะไม่เห็นเป็นงานค้าง)
-- ขั้นผู้จัดทำ (ขั้นแรก) กลับเป็น active เหมือนฉบับร่างปกติ — ขึ้นใน "รอฉันดำเนินการ" ของผู้จัดทำ
create or replace function public.recall_for_revision(p_doc uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_doc public.documents%rowtype;
  v_act public.workflow_steps%rowtype;
  v_first int;
  v_resume int;
  v_notify uuid[] := '{}';
  v_note text;
begin
  select id into v_uid from public.current_profile();
  if v_uid is null then raise exception 'not authenticated'; end if;

  select * into v_doc from public.documents where id = p_doc for update;
  if not found then raise exception 'document not found'; end if;

  if v_doc.created_by is distinct from v_uid
     and not public.is_admin() and not public.is_dev() then
    raise exception 'only creator can recall';
  end if;

  select min(step_number) into v_first from public.workflow_steps where document_id = p_doc;
  if v_first is null then raise exception 'no workflow steps'; end if;

  if v_doc.status = 'pending' then
    select * into v_act from public.workflow_steps
    where document_id = p_doc and status = 'active'
    order by step_number limit 1
    for update;
    if found and v_act.step_number > v_first then
      v_resume := v_act.step_number;
      if v_act.assigned_to is not null and v_act.assigned_to <> v_doc.created_by then
        v_notify := array_append(v_notify, v_act.assigned_to);
      end if;
      update public.workflow_steps set
        status = 'pending', action_taken = null, note = null, revision_section = null,
        action_at = null, completed_at = null, rejected_by = null, deadline_datetime = null
      where id = v_act.id;
    end if;
    v_note := 'ผู้จัดทำดึงเอกสารกลับมาแก้ไข — ลายเซ็นที่ได้แล้วยังคงอยู่';

  elsif v_doc.status = 'numbering' and v_doc.doc_type = 'outgoing' then
    v_resume := 0;
    v_note := 'ผู้จัดทำดึงเอกสารกลับมาแก้ไข (ลงนามครบแล้ว ยังไม่ออกเลข)';

  elsif v_doc.status = 'completed' and v_doc.doc_type = 'outgoing'
        and (v_doc.forwarded_to_staff or v_doc.forwarded_to_id is not null) then
    -- นับเฉพาะการรับหลังการส่งต่อรอบล่าสุด (เหมือน forward_decline) — รับแล้วต้องให้เจ้าหน้าที่ส่งคืนแทน
    if exists (
      select 1 from public.document_history h
      where h.document_id = p_doc
        and h.action = 'เจ้าหน้าที่รับเอกสาร'
        and (v_doc.forwarded_at is null or h.performed_at >= v_doc.forwarded_at)
    ) then
      raise exception 'already accepted';
    end if;
    if v_doc.forwarded_to_id is not null and v_doc.forwarded_to_id <> v_doc.created_by then
      v_notify := array_append(v_notify, v_doc.forwarded_to_id);
    end if;
    v_resume := 0;
    v_note := 'ผู้จัดทำดึงเอกสารกลับจากคิวเจ้าหน้าที่มาแก้ไข — ใช้เลขหนังสือเดิม ' || coalesce(v_doc.doc_number, '');

  else
    raise exception 'document not recallable';
  end if;

  update public.workflow_steps set
    status = 'active', action_taken = null, note = null, revision_section = null,
    action_at = null, completed_at = null, rejected_by = null,
    deadline_datetime = public.step_deadline_ts(deadline_days)
  where document_id = p_doc and step_number = v_first;

  update public.documents set
    status = 'draft',
    forwarded_to_id = case when v_doc.status = 'pending' then forwarded_to_id else null end,
    forwarded_to_staff = case when v_doc.status = 'pending' then forwarded_to_staff else false end,
    forwarded_at = case when v_doc.status = 'pending' then forwarded_at else null end,
    revision_from = 'recall',
    revision_by = v_uid,
    revision_at = now(),
    revision_resume_step = v_resume,
    revision_restart = false,
    updated_at = now()
  where id = p_doc;

  insert into public.document_history (document_id, action, performed_by, note)
  values (p_doc, 'ดึงเอกสารกลับ', v_uid, v_note);

  return jsonb_build_object('notify_ids', to_jsonb(v_notify), 'from_status', v_doc.status, 'resume_step', v_resume);
end;
$$;

-- ── 4) เจ้าหน้าที่ส่งคืนแก้ไข — ก่อนกดรับเรื่อง (completed + ส่งต่อค้าง) หรือหลังรับแล้ว (awaiting_submit) ──
-- ต่างจาก forward_decline ตรงที่ไม่ล้างขั้นตอน: ลายเซ็นครบอยู่แล้ว ผู้จัดทำเลือกได้ว่าจะแก้แล้ว
-- กลับไปประทับเลขเดิมเลย หรือให้ลงนามใหม่ทั้งหมด (p_restart = เจ้าหน้าที่บังคับให้ลงนามใหม่)
create or replace function public.staff_return_document(p_doc uuid, p_note text, p_restart boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_role text;
  v_doc public.documents%rowtype;
begin
  select id, role_code into v_uid, v_role from public.current_profile();
  if v_uid is null then raise exception 'not authenticated'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'note required'; end if;

  select * into v_doc from public.documents where id = p_doc for update;
  if not found then raise exception 'document not found'; end if;

  if v_doc.status = 'completed' then
    if v_doc.forwarded_to_staff then
      if v_role is distinct from 'ROLE-STF' and not public.is_admin() and not public.is_dev() then
        raise exception 'not a staff inbox recipient';
      end if;
    else
      if v_doc.forwarded_to_id is null then raise exception 'document not forwarded'; end if;
      if v_doc.forwarded_to_id is distinct from v_uid and not public.is_admin() and not public.is_dev() then
        raise exception 'not forwarded to you';
      end if;
    end if;
    if exists (
      select 1 from public.document_history h
      where h.document_id = p_doc
        and h.action = 'เจ้าหน้าที่รับเอกสาร'
        and (v_doc.forwarded_at is null or h.performed_at >= v_doc.forwarded_at)
    ) then
      raise exception 'already accepted';
    end if;
  elsif v_doc.status = 'awaiting_submit' then
    if v_doc.accepted_by is distinct from v_uid
       and v_role is distinct from 'ROLE-STF'
       and not public.is_admin() and not public.is_dev() then
      raise exception 'not the holder';
    end if;
  else
    raise exception 'document not returnable';
  end if;

  update public.documents set
    status = 'rejected',
    forwarded_to_id = null,
    forwarded_to_staff = false,
    forwarded_at = null,
    accepted_by = null,
    accepted_at = null,
    revision_from = 'staff',
    revision_by = v_uid,
    revision_at = now(),
    revision_resume_step = 0,
    revision_restart = coalesce(p_restart, false),
    updated_at = now()
  where id = p_doc;

  insert into public.document_history (document_id, action, performed_by, note)
  values (p_doc, 'ไม่อนุมัติ — ส่งคืนให้ดำเนินการใหม่', v_uid, p_note);

  return jsonb_build_object('status', 'rejected', 'from_status', v_doc.status);
end;
$$;

-- ── 5) ผู้จัดทำส่งฉบับแก้ไข ────────────────────────────────────────────────────────
-- p_mode: 'resume' = กลับไปต่อที่จุดที่ส่งคืน · 'restart' = ลงนามใหม่ทั้งหมดตั้งแต่ขั้นที่ 2
-- คืน returned_by ให้หน้าเว็บแจ้งกลับผู้ส่งคืนว่าแก้ไขแล้ว
create or replace function public.resubmit_revision(p_doc uuid, p_mode text, p_note text default '')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid;
  v_doc public.documents%rowtype;
  v_rej public.workflow_steps%rowtype;
  v_next public.workflow_steps%rowtype;
  v_first int;
  v_resume int;
  v_by uuid;
  v_from text;
  v_nst text;
  v_cur int;
  v_what text;
  v_step_name text;
begin
  select id into v_uid from public.current_profile();
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_mode not in ('resume', 'restart') then raise exception 'invalid mode'; end if;

  select * into v_doc from public.documents where id = p_doc for update;
  if not found then raise exception 'document not found'; end if;

  if v_doc.created_by is distinct from v_uid
     and not public.is_admin() and not public.is_dev() then
    raise exception 'only creator can resubmit';
  end if;
  if v_doc.status not in ('draft', 'rejected') then raise exception 'document not in revision'; end if;

  select min(step_number) into v_first from public.workflow_steps where document_id = p_doc;
  if v_first is null then raise exception 'no workflow steps'; end if;

  v_by := v_doc.revision_by;
  v_from := v_doc.revision_from;

  if p_mode = 'resume' then
    if v_doc.revision_restart then raise exception 'restart required'; end if;
    v_resume := v_doc.revision_resume_step;
    if v_resume is null then
      -- ตีกลับก่อนรันไฟล์นี้ (ไม่มีคอลัมน์จด) — ขั้นที่ตีกลับคือจุดกลับไปต่อ
      select * into v_rej from public.workflow_steps
      where document_id = p_doc and status = 'rejected'
      order by action_at desc nulls last, step_number desc limit 1;
      if found then
        v_resume := v_rej.step_number;
        v_by := coalesce(v_by, v_rej.rejected_by);
        v_from := coalesce(v_from, 'reject');
      end if;
    end if;
    if v_resume is null or v_resume = v_first then raise exception 'no resume point'; end if;

    if v_resume > 0 then
      if not exists (select 1 from public.workflow_steps where document_id = p_doc and step_number = v_resume) then
        raise exception 'no resume point';
      end if;
      if exists (
        select 1 from public.workflow_steps
        where document_id = p_doc and step_number > v_first and step_number < v_resume and status <> 'done'
      ) then
        raise exception 'earlier steps not signed';
      end if;
    else
      if exists (
        select 1 from public.workflow_steps
        where document_id = p_doc and step_number > v_first and status <> 'done'
      ) then
        raise exception 'earlier steps not signed';
      end if;
    end if;
  end if;

  -- ขั้นผู้จัดทำ = ยืนยันส่ง
  update public.workflow_steps set
    status = 'done', action_taken = 'approve', action_at = now(), completed_at = now(),
    rejected_by = null, note = null, revision_section = null
  where document_id = p_doc and step_number = v_first;

  if p_mode = 'resume' and v_resume > 0 then
    update public.workflow_steps set
      status = 'pending', action_taken = null, note = null, revision_section = null,
      action_at = null, completed_at = null, rejected_by = null, deadline_datetime = null
    where document_id = p_doc and step_number > v_resume;
    update public.workflow_steps set
      status = 'active', action_taken = null, note = null, revision_section = null,
      action_at = null, completed_at = null, rejected_by = null,
      deadline_datetime = public.step_deadline_ts(deadline_days)
    where document_id = p_doc and step_number = v_resume
    returning step_name into v_step_name;
    v_nst := 'pending';
    v_cur := v_resume;
    v_what := 'กลับไปที่ขั้นตอน: ' || coalesce(v_step_name, v_resume::text) || ' — ผู้ที่ลงนามแล้วไม่ต้องลงนามซ้ำ';

  elsif p_mode = 'resume' then
    -- ลายเซ็นครบแล้ว → กลับไปออกเลข (หน้าออกเลขประทับเลขเดิมถ้ามี)
    v_nst := case when v_doc.doc_type in ('incoming', 'outgoing') then 'numbering' else 'completed' end;
    v_cur := v_doc.current_step;
    v_what := 'ลายเซ็นครบแล้ว — กลับไปออกเลขหนังสือ' ||
              case when v_doc.doc_number like 'กนค. %' then ' (เลขเดิม ' || v_doc.doc_number || ')' else '' end;

  else
    select * into v_next from public.workflow_steps
    where document_id = p_doc and step_number > v_first
    order by step_number limit 1;
    if found then
      update public.workflow_steps set
        status = 'pending', action_taken = null, note = null, revision_section = null,
        action_at = null, completed_at = null, rejected_by = null, deadline_datetime = null
      where document_id = p_doc and step_number > v_first;
      update public.workflow_steps set
        status = 'active', deadline_datetime = public.step_deadline_ts(deadline_days)
      where id = v_next.id;
      v_nst := 'pending';
      v_cur := v_next.step_number;
    else
      v_nst := case when v_doc.doc_type in ('incoming', 'outgoing') then 'numbering' else 'completed' end;
      v_cur := v_first;
    end if;
    v_what := 'เริ่มลงนามใหม่ทั้งหมด';
  end if;

  update public.documents set
    status = v_nst,
    current_step = v_cur,
    forwarded_to_id = case when v_nst = 'numbering' and p_mode = 'resume' then v_doc.created_by else forwarded_to_id end,
    forwarded_to_staff = case when v_nst = 'numbering' and p_mode = 'resume' then false else forwarded_to_staff end,
    forwarded_at = case when v_nst = 'numbering' and p_mode = 'resume' then now() else forwarded_at end,
    revision_from = null,
    revision_by = null,
    revision_at = null,
    revision_resume_step = null,
    revision_restart = false,
    updated_at = now()
  where id = p_doc;

  insert into public.document_history (document_id, action, performed_by, note)
  values (p_doc, 'ส่งใหม่อีกครั้ง (ฉบับแก้ไข)', v_uid,
          v_what || case when coalesce(trim(p_note), '') <> '' then ' · สิ่งที่แก้ไข: ' || trim(p_note) else '' end);

  return jsonb_build_object(
    'status', v_nst,
    'mode', p_mode,
    'resume_step', v_resume,
    'returned_by', v_by,
    'returned_from', v_from
  );
end;
$$;

-- ── 6) สิทธิ์เรียกใช้ (รูปแบบเดียวกับ 55: ไม่ให้ anon) ─────────────────────────────
revoke execute on function public.mark_revision(uuid, boolean) from public, anon;
revoke execute on function public.recall_for_revision(uuid) from public, anon;
revoke execute on function public.staff_return_document(uuid, text, boolean) from public, anon;
revoke execute on function public.resubmit_revision(uuid, text, text) from public, anon;
grant execute on function public.mark_revision(uuid, boolean) to authenticated, service_role;
grant execute on function public.recall_for_revision(uuid) to authenticated, service_role;
grant execute on function public.staff_return_document(uuid, text, boolean) to authenticated, service_role;
grant execute on function public.resubmit_revision(uuid, text, text) to authenticated, service_role;

commit;

-- ให้ PostgREST เห็นคอลัมน์/ฟังก์ชันใหม่ทันที
notify pgrst, 'reload schema';

-- ตรวจผล
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'documents' and column_name like 'revision_%'
order by column_name;
select proname from pg_proc
where proname in ('mark_revision', 'recall_for_revision', 'staff_return_document', 'resubmit_revision');
