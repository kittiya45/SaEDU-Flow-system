#!/bin/bash
# ============================================================================
# SAEDU Flow — heartbeat ของงานอัตโนมัติบนเครื่องนี้ (source จาก archive-nightly.sh / backup-weekly.sh)
#
# ปัญหาที่แก้: launchd บน Mac ที่ปิดอยู่ "เงียบ" — ไม่มีอะไรบอกใครว่างานไม่ได้รันมา 3 สัปดาห์
# จนกว่า Supabase จะเต็มอีกรอบ ทางเดียวที่เตือนได้คือให้ "ที่อื่น" เห็นเวลารอบล่าสุด:
# ทุกรอบที่จบเขียน app_settings.ops_<งาน>_last_ok = เวลาตอนนี้ (ISO) ผ่าน REST ด้วย service role
# (RLS ไม่กั้น service role; upsert ด้วย Prefer: resolution=merge-duplicates บน PK key)
# หน้าเว็บโหลด app_settings ทุกครั้งที่ล็อกอินอยู่แล้ว (loadAppSettings → SETT) — homeViews.js
# _rOpsWatch() เทียบกับเวลาปัจจุบัน เกินเกณฑ์ก็ขึ้นแบนเนอร์ให้แอดมิน/จนท./dev + ยิง LINE เข้ากลุ่ม
#
# key ที่ใช้:  ops_archive_last_ok · ops_backup_last_ok · ops_mirror_last_ok  (ISO เวลาที่จบสำเร็จ)
#             ops_<งาน>_last_fail  (ISO|ข้อความสั้น ๆ) — เขียนเมื่อรอบล้มเหลว หน้าเว็บโชว์ถ้าใหม่กว่า last_ok
# ไม่มีรอบไหนพัง ถ้าเขียน heartbeat ไม่ได้ — แค่ log แล้วไปต่อ (มันคือตัวเสริม ไม่ใช่ตัวงาน)
# ต้องมี env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY และฟังก์ชัน log() ของผู้เรียก
#
# นอกจาก heartbeat ไฟล์นี้ยังถือ 2 ตัวช่วยที่งานกลางคืนทั้งคู่ต้องใช้ (มันถูก source อยู่แล้ว):
#   wait_for_network [นาที]  รอจน Supabase ตอบ (poll ทุก 15 วิ) — launchd รันงานที่พลาดรอบทันทีที่
#                            เครื่องตื่น ซึ่ง Wi-Fi ยังไม่ต่อ ผลคือ "fetch failed" ทุกตาราง (2026-09-20:
#                            backup เริ่ม 04:09 ตอนเครื่องกึ่งหลับ ค้าง 8 ชม. จบ 12:27 ตอนตื่นแต่เน็ตยังไม่มา
#                            แล้วรอไปอีก 7 วันกว่าจะได้ลองใหม่) — รอไม่ไหวคืน 1 ให้ผู้เรียก fail ชัด ๆ
#   keep_awake               re-exec ตัวเองใต้ caffeinate -i (กัน idle sleep ระหว่างรัน; ปิดฝา/แบตหมด
#                            กันไม่ได้) — เรียกบรรทัดแรก ๆ ก่อน lock/trap เพราะมัน exec ทับ process
# ============================================================================

keep_awake() {
  [ "${SAEDU_CAFFEINATED:-}" = "1" ] && return 0
  command -v caffeinate >/dev/null 2>&1 || return 0
  # ผู้เรียกทั้งสอง cd เข้าโฟลเดอร์ตัวเองแล้ว → $PWD/ชื่อไฟล์ คือ path สัมบูรณ์ที่ถูกเสมอ
  # ($0 ดิบใช้ไม่ได้: เรียกเป็น bash supabase/x.sh จาก repo root มันจะกลายเป็น supabase/supabase/x.sh)
  local self="$PWD/$(basename "$0")"
  SAEDU_CAFFEINATED=1 exec caffeinate -i /bin/bash "$self" "$@"
}
wait_for_network() {
  local max_min="${1:-10}" tries i
  tries=$(( max_min * 4 ))
  for (( i = 1; i <= tries; i++ )); do
    if curl -sS -o /dev/null --max-time 8 -H "apikey: ${SUPABASE_SERVICE_ROLE_KEY:-}" "$SUPABASE_URL/rest/v1/" 2>/dev/null; then
      [ "$i" -gt 1 ] && log "เน็ตกลับมาแล้วหลังรอ $(( (i - 1) * 15 )) วิ" 2>/dev/null
      return 0
    fi
    [ "$i" -eq 1 ] && log "ยังต่อ Supabase ไม่ได้ — รอเน็ตสูงสุด $max_min นาที" 2>/dev/null
    sleep 15
  done
  return 1
}

_hb_put() {   # $1 key  $2 value  $3 label
  local key="$1" val="$2" label="$3" now body code
  now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
  # กัน " และ \ ในข้อความ (ข้อความ fail อาจมีอะไรก็ได้)
  val="$(printf '%s' "$val" | sed 's/\\/\\\\/g; s/"/\\"/g' | tr -d '\n\r')"
  body="[{\"key\":\"$key\",\"value\":\"$val\",\"label\":\"$label\",\"value_type\":\"text\",\"updated_at\":\"$now\"}]"
  code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 \
    -X POST "$SUPABASE_URL/rest/v1/app_settings" \
    -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
    -H "Content-Type: application/json" -H "Prefer: resolution=merge-duplicates,return=minimal" \
    -d "$body" 2>/dev/null || echo 000)"
  case "$code" in 2*) return 0;; esac
  log "heartbeat $key เขียนไม่ได้ (HTTP $code) — ไม่กระทบงานหลัก" 2>/dev/null || true
  return 1
}
heartbeat_ok()   { _hb_put "ops_${1}_last_ok"   "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "เวลาที่งาน $1 สำเร็จล่าสุด (เขียนอัตโนมัติจากเครื่องผู้ดูแล — ห้ามแก้เอง)"; }
heartbeat_fail() { _hb_put "ops_${1}_last_fail" "$(date -u +%Y-%m-%dT%H:%M:%SZ)|${2:-ล้มเหลว}" "เวลาที่งาน $1 ล้มเหลวล่าสุด + สาเหตุ (เขียนอัตโนมัติ)"; }

# ลบ heartbeat ของงานที่เลิกใช้แล้ว — ไม่ลบ หน้าเว็บจะเห็น last_ok ค้างแล้วเตือนว่า "ไม่ได้รันมา N วัน" ไปตลอด
# (_rOpsWatch ข้ามงานที่ไม่เคยมี heartbeat) · $1 = เงื่อนไข PostgREST เช่น 'key=like.ops_mirror_*'
heartbeat_clear() {
  local code
  code="$(curl -sS -o /dev/null -w '%{http_code}' --max-time 20 -G \
    -X DELETE "$SUPABASE_URL/rest/v1/app_settings" --data-urlencode "$1" ${2:+--data-urlencode "$2"} \
    -H "apikey: $SUPABASE_SERVICE_ROLE_KEY" -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" \
    -H "Prefer: return=minimal" 2>/dev/null || echo 000)"
  case "$code" in 2*) return 0;; esac
  log "heartbeat_clear $1 ไม่สำเร็จ (HTTP $code) — ไม่กระทบงานหลัก" 2>/dev/null || true
  return 1
}

# ลิงก์โฟลเดอร์คลังรายปี — หน้าเว็บรู้แค่ลิงก์ "ไฟล์" (document_files.archive_url) ไม่รู้ ID ของ "โฟลเดอร์"
# ปุ่ม "ดาวน์โหลดไฟล์ลงนาม (PDF รวม)" (stats.js _showArchivedPdfModal) ใช้เปิด SaEDU-Archive/<ปี> เมื่อไฟล์ย้ายไปคลังแล้ว
# เขียน app_settings.ops_archive_folders = {"at":…,"root":url,"2569":url,…} · Google Drive เท่านั้น —
# OneDrive ไม่มีลิงก์จาก ID ที่เปิดตามสิทธิ์ของโฟลเดอร์ (เหตุผลเดียวกับ makeLink ใน 47_archive_to_drive.mjs)
heartbeat_archive_folders() {   # $1 = remote · $2 = โฟลเดอร์บนสุด (ค่าเริ่มต้น SaEDU-Archive)
  local remote="$1" root="${2:-SaEDU-Archive}" typ years top val
  typ="$(rclone listremotes --long 2>/dev/null | awk -v r="$remote:" '$1==r{print $2}')"
  [ "$typ" = "drive" ] || return 0
  years="$(rclone lsjson --dirs-only "$remote:$root" 2>/dev/null)" || return 0
  top="$(rclone lsjson --dirs-only "$remote:" 2>/dev/null)" || top='[]'
  val="$(YEARS="$years" TOP="$top" ROOT="$root" node -e '
    const u = id => "https://drive.google.com/drive/folders/" + id, o = { at: new Date().toISOString() };
    const t = JSON.parse(process.env.TOP || "[]").find(d => d.IsDir && d.Name === process.env.ROOT);
    if (t && t.ID) o.root = u(t.ID);
    for (const d of JSON.parse(process.env.YEARS || "[]")) if (d.IsDir && d.ID && /^[0-9]{4}$/.test(d.Name)) o[d.Name] = u(d.ID);
    process.stdout.write(JSON.stringify(o));' 2>/dev/null)" || return 0
  [ -n "$val" ] || return 0
  _hb_put "ops_archive_folders" "$val" "ลิงก์โฟลเดอร์คลังรายปีบน Google Drive (เขียนอัตโนมัติจากเครื่องผู้ดูแล — ห้ามแก้เอง)"
}

# พื้นที่บนคลาวด์ — หน้าเว็บอ่าน Google Drive/OneDrive เองไม่ได้ (ไม่มี token ของ rclone) จึงให้เครื่องนี้
# รายงานผล `rclone about --json` ลง app_settings.ops_space_<remote> เป็น JSON สั้น ๆ ทุกรอบที่รัน
# homeViews.js/sysAdmin.js อ่านจาก SETT ไปแสดงการ์ด "พื้นที่จัดเก็บ" + เตือนเมื่อเหลือไม่ถึง 1 GiB
heartbeat_space() {   # $1 = ชื่อ remote ใน rclone
  local remote="$1" js total used free typ
  js="$(rclone about --json "$remote:" 2>/dev/null)" || return 0
  total="$(printf '%s' "$js" | awk -F'[:,]' '/"total"/{gsub(/[ \t]/,"",$2);print $2}')"
  used="$(printf '%s' "$js"  | awk -F'[:,]' '/"used"/{gsub(/[ \t]/,"",$2);print $2}')"
  free="$(printf '%s' "$js"  | awk -F'[:,]' '/"free"/{gsub(/[ \t]/,"",$2);print $2}')"
  [ -n "$total" ] || return 0
  typ="$(rclone listremotes --long 2>/dev/null | awk -v r="$remote:" '$1==r{print $2}')"
  _hb_put "ops_space_${remote}" \
    "{\"at\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"remote\":\"$remote\",\"type\":\"${typ:-?}\",\"total\":${total},\"used\":${used:-0},\"free\":${free:-0}}" \
    "พื้นที่บนคลาวด์ $remote (เขียนอัตโนมัติจากเครื่องผู้ดูแล — ห้ามแก้เอง)"
}
