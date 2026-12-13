-- 66_working_days_skip_holidays.sql
-- วันทำการของกำหนดเวลาขั้นตอน / การเตือนเกินกำหนด / การอนุมัติอัตโนมัติ ต้องไม่นับวันหยุด
--
-- เดิม add_working_days() (21/22) ข้ามแค่เสาร์–อาทิตย์ และดูวันในสัปดาห์ตามเวลา UTC
-- ช่วงปิดทำการปีใหม่/สงกรานต์จึงถูกนับเป็นวันทำการ: step_deadline_ts() ให้เส้นตายตกในวันหยุด,
-- และ auto_approve_overdue() นับ grace (sla_cascade_days) ผ่านวันหยุด แล้วอนุมัติขั้นตอนสุดท้าย
-- แทนผู้ลงนาม (ไม่มีลายเซ็น) ทั้งที่ทุกคนหยุดอยู่
--
-- แก้: ใช้รายการวันหยุดชุดเดียวกับการออกเลขหนังสือขาออก — app_settings.num_holidays
-- (ตั้งค่าระบบ → วันที่ออกเลขหนังสือขาออก, บรรทัดละวัน YYYY-MM-DD ตามด้วยชื่อวันหยุดได้)
-- และนับวันตามเวลาไทย (Asia/Bangkok) แบบเดียวกับ num_issue_info() ใน 60
-- ต้องตรงกับ addWorkingDays()/workingDaysLeft()/workingDaysElapsed() ใน utils.js
-- และ addWorkingDays()/workingDaysElapsed()/subWorkingDays() ใน functions/check-overdue —
-- แก้กติกาต้องแก้ทั้งสามที่
--
-- เปลี่ยน IMMUTABLE → STABLE เพราะอ่าน app_settings (ไม่มี index/คอลัมน์ไหนพึ่งฟังก์ชันนี้)
-- security definer เพื่ออ่านรายการวันหยุดได้เสมอไม่ว่าผู้เรียกเป็นใคร (อ่านแค่คีย์เดียว ไม่เปิดเผยอะไรเพิ่ม)
-- เส้นตายที่บันทึกไว้แล้วใน workflow_steps.deadline_datetime ไม่เปลี่ยน — มีผลกับขั้นตอนที่ active หลังรันไฟล์นี้
-- และกับการนับ grace ของ auto_approve_overdue() ทันที
--
-- รันหลัง 22 และ 55 · idempotent · ต้อง deploy check-overdue ใหม่คู่กัน
--   (npx supabase functions deploy check-overdue --no-verify-jwt)

begin;

create or replace function public.add_working_days(p_from timestamptz, p_days integer)
returns timestamptz
language plpgsql stable security definer
set search_path = public
as $$
declare
  d     timestamptz := p_from;
  i     int := 0;
  n     int := 0;
  v_hol text;
  v_day date;
begin
  select coalesce(value, '') into v_hol from public.app_settings where key = 'num_holidays';
  v_hol := coalesce(v_hol, '');
  while i < coalesce(p_days, 0) loop
    d := d + interval '1 day';
    n := n + 1;
    exit when n > 400;  -- กันวนไม่จบถ้ารายการวันหยุดถูกกรอกผิดจนไม่มีวันทำการเหลือ
    v_day := (d at time zone 'Asia/Bangkok')::date;
    if extract(isodow from v_day) < 6
       and position(to_char(v_day, 'YYYY-MM-DD') in v_hol) = 0 then
      i := i + 1;
    end if;
  end loop;
  return d;
end;
$$;
revoke execute on function public.add_working_days(timestamptz, integer) from public, anon;
grant execute on function public.add_working_days(timestamptz, integer) to authenticated, service_role;

commit;

-- ตรวจหลังรัน: 2026-12-30 (พุธ) + 1 วันทำการ — ถ้า num_holidays มี 2026-12-31 และ 2027-01-01
-- ควรได้ 2027-01-04 (จันทร์) ไม่ใช่ 2026-12-31
select (public.add_working_days('2026-12-30 09:00+07', 1) at time zone 'Asia/Bangkok')::date as next_working_day,
       position('2026-12-31' in coalesce((select value from public.app_settings where key = 'num_holidays'), '')) > 0
         as dec31_listed_as_holiday;
