-- 65_allow_auth_user_unlink.sql
-- แก้: ลบผู้ใช้ไม่ได้ — หน้าเว็บขึ้น "ไม่สามารถลบผู้ใช้ได้ — {}"
-- (พบ 2026-12-12 หลังรัน 64 แล้ว ขั้นล้างการอ้างอิงผ่าน แต่ขั้นลบบัญชีเข้าสู่ระบบล้ม)
--
-- สาเหตุ: trigger users_security_fields (61_security_access_guards.sql) ปฏิเสธทุกการแก้แถว users
-- ที่ผู้เรียกไม่ใช่แอดมิน ยกเว้น GoTrue (supabase_auth_admin) "ผูก" auth_uid ตอนสมัคร
-- แต่การลบ auth.users ทำให้ FK users_auth_uid_fkey (ON DELETE SET NULL) UPDATE users.auth_uid = null
-- ในนาม supabase_auth_admin ซึ่งไม่มี JWT → caller_role เป็น null → raise
-- 'Not authorized to change account security fields' → GoTrue ตอบ 500 "Database error deleting user"
-- → supabase-js รุ่นใหม่แปลง 5xx ทุกตัวเป็น AuthRetryableFetchError ที่ message = JSON.stringify(Response) = "{}"
-- Edge Function admin-delete-user จึงส่ง {error:"{}"} กลับมา
-- กระทบทั้งปุ่มลบผู้ใช้ในระบบ และการลบผู้ใช้จาก Supabase Dashboard → Authentication
--
-- แก้: ให้ supabase_auth_admin "ปลด" auth_uid (ค่า → null) ได้ด้วย นอกจาก "ผูก" (null → ค่า)
-- โดยคอลัมน์อื่นต้องไม่เปลี่ยน — เปลี่ยน auth_uid จาก A เป็น B ยังไม่ได้ การป้องกันเลื่อนสิทธิ์ตัวเองเหมือนเดิม
-- ฟังก์ชันด้านล่างคัดจาก 61 ทั้งตัว ต่างกันแค่เงื่อนไขของ supabase_auth_admin
--
-- รันหลัง 61 · idempotent (create or replace — trigger เดิมผูกฟังก์ชันนี้อยู่แล้ว) · ไม่ต้องอัปเดตหน้าเว็บ

begin;

create or replace function public.guard_user_security_fields()
returns trigger language plpgsql security definer set search_path = public
as $$
declare caller_role text;
begin
  -- Trusted SQL maintenance and service-role jobs retain their existing access.
  if auth.role() = 'service_role' or
     (auth.uid() is null and session_user in ('postgres', 'supabase_admin')) then
    return new;
  end if;
  -- GoTrue (session_user supabase_auth_admin, no JWT) touches public.users in exactly two ways:
  --  * link:   link_auth_user() on auth.users insert fills an empty auth_uid (ON CONFLICT DO UPDATE)
  --  * unlink: deleting an auth.users row fires users_auth_uid_fkey ON DELETE SET NULL
  -- Allow only those: auth_uid null -> value, or value -> null, every other column unchanged.
  -- (61 allowed only the link, so every account deletion failed — 65_allow_auth_user_unlink.sql)
  if session_user = 'supabase_auth_admin' and auth.uid() is null
     and (old.auth_uid is null or new.auth_uid is null)
     and (to_jsonb(new) - 'auth_uid') = (to_jsonb(old) - 'auth_uid') then
    return new;
  end if;
  select p.role_code into caller_role from public.current_profile() p;
  if caller_role in ('ROLE-SYS', 'ROLE-STF') then return new; end if;
  if caller_role = 'ROLE-DEV' and old.role_code <> 'ROLE-SYS' and new.role_code <> 'ROLE-SYS' then
    return new;
  end if;
  -- Allowlist self-service columns; new schema columns are protected by default.
  if caller_role is null or old.auth_uid is distinct from auth.uid() or
     (to_jsonb(new) - array['contact_email','phone','avatar_path','signature_path',
        'signature_updated_at','line_link_code','line_link_code_expires_at','line_user_id'])
       is distinct from
     (to_jsonb(old) - array['contact_email','phone','avatar_path','signature_path',
        'signature_updated_at','line_link_code','line_link_code_expires_at','line_user_id']) then
    raise exception 'Not authorized to change account security fields' using errcode = '42501';
  end if;
  if (new.line_user_id is distinct from old.line_user_id and new.line_user_id is not null)
     or (new.signature_path is distinct from old.signature_path and new.signature_path is not null
         and split_part(new.signature_path, '/', 1) <> old.id::text)
     or ((to_jsonb(new)->>'avatar_path') is distinct from (to_jsonb(old)->>'avatar_path')
         and (to_jsonb(new)->>'avatar_path') is not null
         and split_part(to_jsonb(new)->>'avatar_path', '/', 1) <> old.id::text) then
    raise exception 'Invalid profile asset or LINE account assignment' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_user_security_fields() from public, anon, authenticated;

commit;

-- ตรวจหลังรัน: ควรเห็น "(old.auth_uid is null or new.auth_uid is null)" ในผลลัพธ์
select position('old.auth_uid is null or new.auth_uid is null' in prosrc) > 0 as unlink_allowed
from pg_proc where proname = 'guard_user_security_fields';
