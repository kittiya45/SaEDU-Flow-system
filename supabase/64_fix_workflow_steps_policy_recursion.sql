-- 64_fix_workflow_steps_policy_recursion.sql
-- แก้: ทุก UPDATE บน workflow_steps ผ่าน REST ล้มด้วย
--   42P17 infinite recursion detected in policy for relation "workflow_steps"
-- (พบ 2026-12-12 ตอนลบผู้ใช้ — ขั้น "ล้าง workflow_steps.rejected_by" ใน admin.js)
--
-- สาเหตุ: policy workflow_steps_update (จาก 05_tighten_workflow_rls.sql) มี
--   EXISTS (SELECT 1 FROM public.workflow_steps ws2 …) — อ้างถึงตารางตัวเอง
-- เดิมไม่เป็นไร เพราะ SELECT policy ของ workflow_steps ไม่มี subquery
-- (Postgres ตรวจ recursion เฉพาะตอน policy ของตารางที่ถูกอ้างซ้อนมี sublink)
-- แต่ 61_security_access_guards.sql เพิ่ม restrictive policy active_account_required
--   using ((select id from public.current_profile()) is not null)
-- ซึ่งเป็น sublink → ws2 ข้างในต้องขยาย policy ของ workflow_steps อีกรอบ
-- ขณะที่ workflow_steps ยังอยู่ในรายการที่กำลังขยาย → error ทุกครั้ง
-- ไม่ว่าผู้เรียกจะเป็นแอดมินหรือไม่ (policy ถูกขยายก่อนประเมินค่า)
--
-- ผลกระทบตั้งแต่รัน 61: ทุกจุดที่หน้าเว็บ PATCH workflow_steps ตรง ๆ ล้มหมด —
--   ยกเลิกเอกสาร (doCancelDoc), ส่งเอกสารที่ถูกตีกลับใหม่ (restartDocWorkflow),
--   ล้างการอ้างอิงตอนลบผู้ใช้ (admin.js), เครื่องมือซ่อมขั้นตอนใน Dev Panel,
--   และทาง fallback ของ doAct()/recall/decline เมื่อไม่มี RPC
-- ส่วนที่ผ่าน RPC แบบ security definer (workflow_action, forward_*, recall_document,
-- mark_revision ฯลฯ) ไม่โดน เพราะรันในนามเจ้าของตารางซึ่งข้าม RLS
--
-- วิธีแก้: ย้ายการเช็ค "เป็นผู้ลงนาม/ผู้ตีกลับในเอกสารนี้" ไปไว้ในฟังก์ชัน security definer
-- ตัวฟังก์ชันไม่ถูกขยายโดย rewriter จึงไม่มีการอ้างตารางตัวเองใน policy อีก
-- เงื่อนไขสิทธิ์เหมือนเดิมทุกประการ (แอดมิน / ผู้สร้าง / ผู้รับส่งต่อ / ผู้มีขั้นตอนในเอกสาร)
-- restrictive active_account_required ยังบังคับบัญชาที่ปิด/หมดอายุ/รออนุมัติเหมือนเดิม
--
-- กฎสำหรับ policy ใหม่ในอนาคต: ห้าม policy ของตาราง X มี subquery ที่ FROM X
-- ให้ใช้ฟังก์ชัน security definer แทน (61 ทำให้ทุกตารางในรายการของมันมี sublink แล้ว)
--
-- รันหลัง 05 และ 61 · idempotent · ไม่ต้องอัปเดตหน้าเว็บ

begin;

create or replace function public.wf_step_participant(p_doc uuid)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workflow_steps ws
    where ws.document_id = p_doc
      and (ws.assigned_to = (select id from public.current_profile())
        or ws.rejected_by = (select id from public.current_profile()))
  );
$$;
revoke execute on function public.wf_step_participant(uuid) from public, anon;
grant execute on function public.wf_step_participant(uuid) to authenticated, service_role;

drop policy if exists workflow_steps_update on public.workflow_steps;
create policy workflow_steps_update on public.workflow_steps for update
  using (
    is_admin()
    or exists (
      select 1 from public.documents d
      where d.id = workflow_steps.document_id
        and (d.created_by = (select id from public.current_profile())
          or d.forwarded_to_id = (select id from public.current_profile()))
    )
    or public.wf_step_participant(workflow_steps.document_id)
  );

commit;

-- ตรวจหลังรัน: ไม่ควรเหลือ policy ไหนที่ query ตารางตัวเอง (ควรได้ 0 แถว)
select tablename, policyname
from pg_policies
where schemaname = 'public'
  and (coalesce(qual, '') ~* ('from\s+(public\.)?' || tablename || '\M')
    or coalesce(with_check, '') ~* ('from\s+(public\.)?' || tablename || '\M'));
