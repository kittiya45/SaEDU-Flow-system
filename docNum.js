/* ─── DOC NUM — ออกเลขที่หนังสือขาออก (กนค. SPPTNNN/BBBB หรือ กนค. SPPTNNN-CC/BBBB)
       และลงทะเบียนรับหนังสือขาเข้า (เลขรับ NNNN/BBBB เรียงต่อเนื่องทั้งปี + ตรารับ) ─── */
var _thFontCache=null;

/* แปลงชื่อชมรม → รหัส CLUBS (หลัก 8-9 ของเลขหนังสือ) — ยึด CLUBS เป็น canonical เดียว
   ให้ขาเข้าได้รหัสชมรมเดียวกับขาออกเสมอ (เดิมขาเข้าใช้รหัส SENDER_POS ที่ไม่ตรงกับ CLUBS)
   normalize: ตัดช่องว่าง + ส่วนท้าย "คณะครุศาสตร์ จุฬาฯ/จุฬาลงกรณ์มหาวิทยาลัย" ให้ชื่อสองชุดแมตช์กัน
   คืน '' ถ้าไม่พบใน CLUBS (ผู้เรียกจะ fallback รหัสเดิม ไม่ให้สูญหาย) */
var _CLUB_NAME_ALIAS={'ชมรมกิจกรรมและสันทนาการ':'07'}; // ชื่อใน SENDER_POS ที่ตรงกับชมรมเดิมใน CLUBS (เชียร์และสันทนาการ)
function _clubCodeByName(name){
  if(!name) return '';
  if(_CLUB_NAME_ALIAS[name]) return _CLUB_NAME_ALIAS[name];
  var _norm=function(s){return String(s||'').replace(/\s+/g,'').replace(/คณะครุศาสตร์จุฬา(ลงกรณ์มหาวิทยาลัย|ฯ)?$/,'');};
  var t=_norm(name);
  if(!t) return '';
  var keys=Object.keys(CLUBS);
  for(var i=0;i<keys.length;i++){ if(_norm(CLUBS[keys[i]])===t) return keys[i]; }
  return '';
}

// Query the next available sequence number for a given category, excluding the current doc
/* นับจาก "ปีที่อยู่ในเลข" (/{ปี พ.ศ.}) ไม่ใช่ created_at — เอกสารที่สร้างเดือน ธ.ค. แต่ออกเลขเดือน ม.ค.
   ได้เลขของปีใหม่ เดิมกรองด้วย created_at>=1 ม.ค. ฉบับนั้นจึงหลุดจากการนับ ฉบับถัดไปในหมวดเดียวกันได้เลขซ้ำ
   ชน unique index และลูป retry คำนวณได้เลขเดิมทุกรอบ → หมวดนั้นออกเลขไม่ได้ทั้งปี
   (แก้ 2026-12-13 ก่อนข้ามปีครั้งแรกของระบบ — สคริปต์ 54_purge_cancelled_docs.mjs นับ max ตามปีในเลขแบบเดียวกัน)
   การกรองตามปีในเลขยังทำให้ผลลัพธ์เล็กพอไม่โดนเพดาน 1,000 แถวของ PostgREST */
async function _nextDocNum(docId,docType,catPfx,club,thisYear,thaiYear){
  var gnkPfx='กนค. ',fullPfx=gnkPfx+catPfx;
  var q='?doc_type=eq.'+docType+'&doc_number=like.'+encodeURIComponent(fullPfx+'*/'+thaiYear)+'&select=doc_number,id';
  try{
    // seq_reset_at (ปุ่ม "รีเซ็ตลำดับ" ใน ตั้งค่าระบบ) — เริ่มนับใหม่กลางปี: นับเฉพาะเอกสารหลังจุดรีเซ็ต
    var rcfg=await dg('doc_number_settings','?year=eq.'+thaiYear+'&select=seq_reset_at&limit=1');
    var _rs=rcfg&&rcfg[0]&&rcfg[0].seq_reset_at;
    if(_rs&&_rs>thisYear+'-01-01T00:00:00Z') q+='&created_at=gte.'+encodeURIComponent(_rs);
  }catch(e){}
  var seq=await dg('documents',q);
  // dg() คืน error object แทนการ throw — ต้องโยนเอง ไม่งั้นได้ 001 ซ้ำกับฉบับที่มีอยู่
  if(!Array.isArray(seq)) throw new Error('อ่านเลขหนังสือที่ออกแล้วไม่สำเร็จ');
  var cat=seq.filter(function(d){
    if(d.id===docId)return false;
    var n=d.doc_number||'';
    if(!n.startsWith(fullPfx))return false;
    var rest=n.slice(fullPfx.length);
    if(!/^\d{3}/.test(rest))return false;
    return club?(rest[3]==='-'&&rest.slice(4,4+club.length)===club&&rest[4+club.length]==='/'):(rest[3]==='/');
  });
  var mx=cat.reduce(function(m,d){
    var s=parseInt((d.doc_number||'').slice(fullPfx.length,fullPfx.length+3),10)||0;
    return s>m?s:m;
  },0);
  return gnkPfx+catPfx+String(mx+1).padStart(3,'0')+(club?'-'+club:'')+'/'+thaiYear;
}

/* ลำดับ (NNN ของขาออก / NNNN ของเลขรับ) ในเลขหนังสือ — 0 ถ้าไม่ใช่รูปแบบที่ระบบออก */
function _docNumSeq(num){
  var m=/^กนค\. \d+?(\d{3})(?:-\d+)?\/\d{4}$/.exec(num||'')||/^(\d{4,})\/\d{4}$/.exec(num||'');
  return m?parseInt(m[1],10):0;
}
/* เลขถัดจาก num ในหมวดเดียวกัน — ใช้ในลูป retry เมื่อคำนวณใหม่ได้เลขไม่สูงกว่าเลขที่เพิ่งชน
   (แปลว่านับพลาด เช่นมีการรีเซ็ตลำดับกลางปี) ให้ข้ามเลขที่มีอยู่แล้วไปแทนการวนชนเลขเดิมจนออกเลขไม่ได้ */
function _docNumAfter(num){
  var m=/^(กนค\. \d+?)(\d{3})((?:-\d+)?\/\d{4})$/.exec(num||'');
  if(m) return m[1]+String(parseInt(m[2],10)+1).padStart(3,'0')+m[3];
  var r=/^(\d{4,})(\/\d{4})$/.exec(num||'');
  if(r) return String(parseInt(r[1],10)+1).padStart(r[1].length,'0')+r[2];
  return num;
}

/* ── เลขทะเบียนรับ (หนังสือขาเข้า) ──
   ระเบียบงานสารบรรณ: เลขรับเรียงต่อเนื่องตลอดปีปฏิทิน ขึ้นปีใหม่เริ่ม 0001 — รูปแบบ NNNN/{ปี พ.ศ.}
   ไม่มีภาค/ตำแหน่ง/ประเภท และไม่มี "กนค." นำหน้า จึงไม่ชนช่วงเลขของหนังสือขาออก
   (เดิมใช้รูปแบบเลขส่งของ กนค. ซึ่งผิดความหมาย — ตำแหน่งได้ 00 เสมอเพราะผู้ลงทะเบียนเป็น จนท.
    ลำดับนับแยกตามหมวดแทนที่จะต่อเนื่องทั้งปี และใช้ช่วงเลข "กนค. XXXX" ร่วมกับขาออกจนชนกันได้)
   dg() คืน error object แทนการ throw — ต้องโยนเอง ไม่งั้นได้ 0001 ซ้ำกับฉบับที่มีอยู่ */
async function _nextRecvNum(docId,thaiYear){
  var rows=await dg('documents','?doc_type=eq.incoming&doc_number=like.'+encodeURIComponent('*/'+thaiYear)+'&select=doc_number,id');
  if(!Array.isArray(rows)) throw new Error('อ่านทะเบียนรับไม่สำเร็จ');
  var re=new RegExp('^(\\d{4,})/'+thaiYear+'$');
  var mx=rows.reduce(function(m,d){
    if(d.id===docId) return m;
    var r=re.exec(d.doc_number||'');
    var n=r?parseInt(r[1],10):0;
    return n>m?n:m;
  },0);
  return String(mx+1).padStart(4,'0')+'/'+thaiYear;
}

/* ── ตรารับ (กรอบ 4 บรรทัด) — ค่าระยะชุดเดียวใช้ทั้ง preview และตอนวาดลง PDF ให้ตรงกัน
   1 CSS px ใน container ของ preview = 1 PDF pt */
var _RECV_ORG='คณะกรรมการนิสิต คณะครุศาสตร์';
function _recvStampMetrics(sz){ return {padX:sz*0.8,padY:sz*0.45,gap:sz*0.3,lineH:sz}; }
function _fmtRecvTime(t){ return t?String(t).replace(':','.')+' น.':''; }
function _recvStampLines(num,dateStr,timeStr){
  return [_RECV_ORG,'เลขรับที่ '+(num||''),'วันที่ '+_fmtDateThai(dateStr||''),'เวลา '+_fmtRecvTime(timeStr)];
}
/* วาดเนื้อในตรารับใน preview ใหม่ (เรียกเมื่อเปลี่ยนวันที่/เวลา/ขนาดตัวอักษร) */
function _renderRecvStamp(){
  var ns=$e('num-stamp-num'); if(!ns||!$e('num-recv-mode')) return;
  var sz=parseInt(($e('num-fontsize')||{}).value)||12;
  var m=_recvStampMetrics(sz);
  var lines=_recvStampLines(($e('num-preview')||{}).textContent||'',gv('num-docdate'),gv('num-recvtime'));
  ns.style.fontSize=sz+'px';
  ns.style.padding=m.padY+'px '+m.padX+'px';
  ns.style.gap=m.gap+'px';
  ns.innerHTML=lines.map(function(l){return '<div style="line-height:1;height:'+m.lineH+'px">'+esc(l)+'</div>'}).join('');
}

/* ── การส่งต่อหลังออกเลข — บังคับส่งเข้าคิว จนท.กิจการนิสิตอัตโนมัติเสมอ ──
   เดิมเป็น dropdown ที่เว้นว่างได้ (มีตัวเลือก "ไม่ส่งต่อ") ทำให้เอกสารเข้าสถานะ
   "รอเจ้าหน้าที่ยื่นในระบบ" โดยไม่เคยผ่านมือ จนท. เลย — ตอนนี้ตัดการเลือกออกทั้งหมด
   ผู้จัดทำจึงข้ามขั้นตอนเจ้าหน้าที่ไม่ได้อีก (ดู _doSetDocNumberConfirmed) */
function _numFwdNoticeHtml(staffList){
  var n=(staffList||[]).length;
  return '<div class="al al-in" style="margin-top:4px;margin-bottom:12px;align-items:flex-start">'+
    '<span class="al-icon">'+svg('sign',13)+'</span>'+
    '<span style="font-size:12px;line-height:1.7"><strong>ส่งเข้ากิจการนิสิตอัตโนมัติ</strong> — เมื่อออกเลขแล้ว ระบบจะส่งเอกสารเข้าคิวเจ้าหน้าที่กิจการนิสิต'+
    (n?' ทั้ง '+n+' คน':'')+' ทันที เจ้าหน้าที่คนใดคนหนึ่งกดรับแล้วนำไปยื่นในระบบมหาวิทยาลัยต่อ</span></div>';
}

async function showNumModal(docId){
  var w=$e('mwrap'); if(!w)return;
  var doc=(await dg('documents','?id=eq.'+safeId(docId)))[0]||{};
  var today=new Date().toISOString().slice(0,10);
  // รายชื่อ จนท.กิจการนิสิต — ใช้ร่วมทั้งฟอร์มขาเข้าและขาออก (บังคับเลือกผู้รับก่อนออกเลข)
  var _stfList=await dg('user_directory','?role_code=eq.ROLE-STF&is_active=eq.true&approval_status=eq.approved&order=full_name');
  if(!Array.isArray(_stfList)) _stfList=[];
  var _fwdFieldHtml=_numFwdNoticeHtml(_stfList);

  if(doc.doc_type==='incoming'){ /* สลับ 2026-07-22: incoming=ฟอร์มง่าย — ลงทะเบียนรับ (เลขรับต่อเนื่องทั้งปี) ไม่ใช่เลขส่งของ กนค. */
    var _now=new Date();
    var _thaiYear=String(_now.getFullYear()+543);
    var _nowTime=String(_now.getHours()).padStart(2,'0')+':'+String(_now.getMinutes()).padStart(2,'0');
    // วันที่ตามเวลาเครื่อง (ไทย) — today ด้านบนเป็นวันที่ UTC ซึ่งช่วงเที่ยงคืน–7 โมงเช้ายังเป็น "เมื่อวาน"
    var _todayLocal=_now.getFullYear()+'-'+String(_now.getMonth()+1).padStart(2,'0')+'-'+String(_now.getDate()).padStart(2,'0');
    // เลขรับถัดไปจริง ๆ (ไม่ใช่ XXX) — ถ้ามีคนลงทะเบียนพร้อมกัน ตอนบันทึกจะคำนวณใหม่และอาจเลื่อนไปหนึ่งเลข
    var _nextNo='';
    if(isIssuedDocNum(doc)) _nextNo=doc.doc_number;   // ฉบับแก้ไขของหนังสือที่ลงทะเบียนแล้ว — ใช้เลขรับเดิม
    else try{ _nextNo=await _nextRecvNum(docId,_thaiYear); }catch(_ne){ console.warn('อ่านทะเบียนรับไม่สำเร็จ:',_ne); }
    // ผู้ดำรงตำแหน่งที่หนังสือส่งถึง — จะถูกเสนอให้รับทราบอัตโนมัติหลังลงทะเบียน
    var _addrPos=doc.addressed_to||'';
    var _addrUsers=_addrPos?await dg('user_directory','?position_code=eq.'+encodeURIComponent(_addrPos)+'&is_active=eq.true&approval_status=eq.approved&select=id,full_name&order=full_name'):[];
    if(!Array.isArray(_addrUsers)) _addrUsers=[];
    _addrUsers=_addrUsers.filter(function(u){return u.id!==doc.created_by});
    var _addrLbl=_addrPos?(PTH[_addrPos]||_addrPos):'';
    var _ackNotice=_addrUsers.length
      ?'<div class="al al-in" style="margin-top:4px;margin-bottom:12px;align-items:flex-start"><span class="al-icon">'+svg('eye',13)+'</span>'+
        '<span style="font-size:12px;line-height:1.7"><strong>เสนอผู้รับอัตโนมัติ</strong> — เมื่อลงทะเบียนแล้ว ระบบจะเสนอหนังสือให้ <strong>'+esc(_addrLbl)+'</strong> ('+
        _addrUsers.map(function(u){return esc(u.full_name||'')}).join(', ')+') รับทราบและแจ้งเตือนทันที</span></div>'
      :'<div class="al al-wa" style="margin-top:4px;margin-bottom:12px;align-items:flex-start"><span class="al-icon">'+svg('info',13)+'</span>'+
        '<span style="font-size:12px;line-height:1.7">ไม่พบผู้ดำรงตำแหน่ง'+(_addrLbl?' <strong>'+esc(_addrLbl)+'</strong>':'ที่หนังสือส่งถึง')+
        ' — หลังลงทะเบียนแล้ว กด “เสนอให้รับทราบ” ในหน้าเอกสารเพื่อเลือกผู้รับเอง</span></div>';

    w.innerHTML=[
      '<div class="mo"><div class="modal" style="max-width:880px;width:95vw">',
      '<div class="modal-head"><span class="modal-title">'+svg('pen',15)+' ลงทะเบียนรับหนังสือขาเข้า</span>',
      '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>',
      '<div class="modal-body" style="display:grid;grid-template-columns:280px 1fr;gap:18px;align-items:start;max-height:72vh;overflow:hidden;padding-bottom:0">',

      // ─── ซ้าย: กรอกข้อมูล ───
      '<div style="overflow-y:auto;max-height:72vh;padding-right:4px;padding-bottom:16px">',
      '<input type="hidden" id="num-recv-mode" value="1">',
      '<div class="al al-in" style="margin-bottom:12px;align-items:flex-start"><span class="al-icon">'+svg('info',13)+'</span>',
      '<span style="font-size:12px;line-height:1.7">เลขรับเรียงต่อเนื่องตลอดปีปฏิทินตามระเบียบงานสารบรรณ (ขึ้นปีใหม่เริ่ม 0001) — ระบบออกเลขถัดไปให้เอง ลากตรารับบนตัวอย่างไปวางมุมบนขวาของหนังสือ</span></div>',
      '<div class="fg"><label class="fl">เลขรับที่</label>',
      '<div class="fi" id="num-preview" style="background:#f9f7f5;color:#1261AB;font-size:14px;font-family:\'TH Sarabun PSK\', Sarabun, sans-serif;font-weight:700;cursor:default;letter-spacing:.5px">'+esc(_nextNo||('XXXX/'+_thaiYear))+'</div>',
      '<div style="font-size:11px;color:#a89e99;margin-top:4px;line-height:1.6">ถ้ามีผู้ลงทะเบียนรับพร้อมกัน ระบบจะใช้เลขถัดไปที่ว่างโดยอัตโนมัติ</div></div>',
      '<div class="two-col-sm"><div class="fg"><label class="fl">วันที่รับ <span class="req">*</span></label>',
      '<input type="date" class="fi" id="num-docdate" value="'+_todayLocal+'" min="'+_now.getFullYear()+'-01-01" max="'+_todayLocal+'" onchange="_renderRecvStamp()"></div>',
      '<div class="fg"><label class="fl">เวลารับ <span class="req">*</span></label>',
      '<input type="time" class="fi" id="num-recvtime" value="'+_nowTime+'" onchange="_renderRecvStamp()"></div></div>',
      /* "ที่" ของหนังสือต้นทาง (เช่น อว 64.6(2790.04)/0422) — คนละเลขกับเลขรับที่ กนค. ออกเอง เก็บไว้อ้างอิง/ค้นหา */
      '<div class="fg"><label class="fl">ที่ (เลขที่หนังสือของหน่วยงานต้นทาง)</label>',
      '<input class="fi" id="num-recvno" value="'+esc(doc.received_number||'')+'" placeholder="เช่น อว 64.6(2790.04)/0422"></div>',
      '<div class="fg"><label class="fl">ลงวันที่ (ของหนังสือต้นทาง)</label>',
      '<input type="date" class="fi" id="num-recvdate" value="'+esc(doc.received_date||'')+'"></div>',
      '<div class="fg"><label class="fl">ส่งถึง</label>',
      '<div class="fi" style="background:#f9f7f5;color:#6b6560;cursor:default;font-size:12px">'+esc(_addrLbl||'— ไม่ระบุ —')+'</div></div>',
      _ackNotice,
      '<div class="fg"><label class="fl">ขนาดตัวอักษร</label>',
      '<div style="display:flex;align-items:center;gap:8px">',
      '<input type="range" id="num-fontsize" min="8" max="24" value="12" style="flex:1" oninput="_updateStampFontSize()">',
      '<span id="num-fontsize-val" style="font-size:12px;color:#6b6560;min-width:36px;text-align:right">12 pt</span>',
      '</div></div>',
      '<div class="fg"><label class="fl" style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:500">',
      '<input type="checkbox" id="num-stamp-lock" onchange="_toggleStampLock()">',
      '<span>ล็อคตำแหน่งตรารับ</span></label>',
      '<div style="font-size:11px;color:#a89e99;margin-top:4px;line-height:1.6">เมื่อล็อคแล้วตำแหน่งจะไม่เลื่อน — เลื่อนดูเอกสารแต่ละหน้าได้ตามปกติ</div></div>',
      '<div class="fg"><label class="fl">ข้อความถึงผู้รับ (ถ้ามี)</label>',
      '<textarea class="fi" id="num-note" rows="2" placeholder="เช่น โปรดพิจารณาดำเนินการ"></textarea></div>',
      '</div>',

      // ─── ขวา: PDF preview พร้อมตรารับที่ลากได้ ───
      '<div id="num-pdf-outer" style="background:#525659;border-radius:8px;overflow-y:auto;overflow-x:hidden;max-height:72vh;min-height:320px;padding:8px">',
      '<div id="num-pdf-wrap" style="display:block;width:100%">',
      '<div id="num-pdf-loading" style="color:rgba(255,255,255,.7);font-size:13px;display:flex;flex-direction:column;align-items:center;gap:10px">',
      '<span class="sp" style="border-color:rgba(255,255,255,.25);border-top-color:#fff;width:28px;height:28px;border-width:3px"></span>',
      '<span>กำลังโหลดเอกสาร...</span></div>',
      '</div></div>',

      '</div>',
      '<div class="modal-foot">',
      '<button class="btn btn-soft" data-action="closeModal">ยกเลิก</button>',
      '<button class="btn btn-primary" data-action="doSetDocNumber" data-id="'+docId+'">'+svg('ok',13)+' ลงทะเบียนรับ</button>',
      '</div></div></div>'
    ].join('');

    setTimeout(function(){_loadNumPDFPreview(docId)},80);
    return;
  }

  // หนังสือขาออก (สลับ 2026-07-22: มีขั้นตอนอนุมัติ): auto-generate เลขที่ (รูปแบบ กนค. SPPTNNN-CC/BBBB)
  // วันที่หนังสือ = วันทำการตามกติกาออกเลข (numIssueInfo ใน utils.js) ไม่ใช่วันที่ตามนาฬิกาเครื่อง —
  // เลย 22:00 น. ได้วันทำการถัดไป, วันหยุดตามปฏิทินนิสิต/เสาร์–อาทิตย์ออกไม่ได้
  /* ฉบับแก้ไขของหนังสือที่ออกเลขไปแล้ว (ดึงกลับ/เจ้าหน้าที่ส่งคืนหลังออกเลข) — ประทับเลขและวันที่เดิม
     ไม่ออกเลขใหม่ (เลขเดิมจะหายจากลำดับ และหนังสืออาจถูกอ้างถึงด้วยเลขเดิมแล้ว) และไม่ผ่านกติกาวันที่ออกเลข
     เพราะไม่ได้ออกเลขวันนี้ — trigger documents_num_issue_date ข้ามแถวที่ doc_number ไม่เปลี่ยนอยู่แล้ว */
  if(isIssuedDocNum(doc)) return _showReissueModal(w,doc,docId,_fwdFieldHtml);
  var _ni=await checkNumIssue();
  if(_ni.blocked||!_ni.date){showAlert(numIssueMsg(_ni),'wa');return;}
  today=_ni.date;
  var _niNote=rNumIssueNote(_ni);
  var _ltIdx=LETTER_TYPES.indexOf(doc.description);
  var _ltCode=_ltIdx>=0?String(_ltIdx+1):'';
  var _sEntry=(SENDER_POS||[]).filter(function(p){return p.name===doc.addressed_to})[0]||null;
  var _sCode=_sEntry?_sEntry.code:'00';
  var _sIsClub=_sEntry?_sEntry.isClub:false;
  // หลัก 8-9 (ชมรม) ยึด CLUBS เป็นหลัก ให้ตรงกับขาออก; ถ้าไม่พบใน CLUBS fallback รหัส SENDER_POS เดิม
  var _sClubCode=_sIsClub?(_clubCodeByName(doc.addressed_to)||_sCode):'';
  var semOpts=Object.keys(SEMS).map(function(k){return '<option value="'+k+'">'+k+' — '+esc(SEMS[k])+'</option>';}).join('');
  var incLtOpts='<option value="">— กรุณาเลือกประเภทหนังสือ —</option>'+LETTER_TYPES.map(function(t,i){
    var code=String(i+1);
    return '<option value="'+code+'"'+(code===_ltCode?' selected':'')+'>'+code+'. '+esc(t)+'</option>';
  }).join('');
  w.innerHTML=[
    '<div class="mo"><div class="modal" style="max-width:880px;width:95vw">',
    '<div class="modal-head"><span class="modal-title">'+svg('pen',15)+' ออกเลขที่หนังสือขาออก</span>',
    '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>',
    '<div class="modal-body" style="display:grid;grid-template-columns:280px 1fr;gap:18px;align-items:start;max-height:72vh;overflow:hidden;padding-bottom:0">',
    '<div style="overflow-y:auto;max-height:72vh;padding-right:4px;padding-bottom:16px">',
    '<div class="al al-ok" style="margin-bottom:12px"><span class="al-icon">'+svg('ok',13)+'</span>',
    '<span style="font-size:12px">ลายเซ็นครบแล้ว กรอกข้อมูลแล้วลากตำแหน่งเลขที่/วันที่บนตัวอย่างเอกสาร</span></div>',
    '<div class="fg"><label class="fl">ภาคการศึกษา (หลักที่ 1) <span class="req">*</span></label>',
    '<select class="fi" id="num-sem" onchange="_previewIncNum()">'+semOpts+'</select></div>',
    '<div class="fg"><label class="fl">ตำแหน่ง / สังกัดผู้ส่ง (หลักที่ 2–3'+(_sIsClub?' และ 8–9':'')+')</label>',
    '<div class="fi" style="background:#f9f7f5;color:#6b6560;cursor:default;font-size:12px">'+esc(_sCode)+' — '+esc(doc.addressed_to||'—')+'</div></div>',
    '<input type="hidden" id="num-sendercode" value="'+esc(_sCode)+'">',
    '<input type="hidden" id="num-senderclub" value="'+esc(_sClubCode)+'">',
    '<div class="fg"><label class="fl">ประเภทหนังสือ (หลักที่ 4) <span class="req">*</span></label>',
    '<select class="fi" id="num-lt" onchange="_previewIncNum()">'+incLtOpts+'</select></div>',
    '<div class="fg"><label class="fl">วันที่หนังสือ</label>',
    '<div class="fi" style="background:#f9f7f5;color:#6b6560;cursor:default">'+_fmtDateThai(today)+'</div>',
    '<input type="hidden" id="num-docdate" value="'+today+'">'+_niNote+'</div>',
    '<div class="fg"><label class="fl">ขนาดตัวอักษร</label>',
    '<div style="display:flex;align-items:center;gap:8px">',
    '<input type="range" id="num-fontsize" min="8" max="24" value="10" style="flex:1" oninput="_updateStampFontSize()">',
    '<span id="num-fontsize-val" style="font-size:12px;color:#6b6560;min-width:36px;text-align:right">10 pt</span>',
    '</div></div>',
    '<div class="fg"><label class="fl" style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:500">',
    '<input type="checkbox" id="num-stamp-lock" onchange="_toggleStampLock()">',
    '<span>ล็อคตำแหน่งเลขที่/วันที่</span></label>',
    '<div style="font-size:11px;color:#a89e99;margin-top:4px;line-height:1.6">เมื่อล็อคแล้วตำแหน่งจะไม่เลื่อน — เลื่อนดูเอกสารแต่ละหน้าได้ตามปกติ</div></div>',
    '<div class="fg"><label class="fl">ตัวอย่างเลขที่</label>',
      '<div class="fi" id="num-preview" style="background:#f9f7f5;color:#1261AB;font-size:12px;font-family:\TH Sarabun PSK\', Sarabun, sans-serif;font-weight:700;cursor:default;letter-spacing:.5px">—</div></div>',
    _fwdFieldHtml,
    '<div class="fg"><label class="fl">หมายเหตุ</label>',
    '<textarea class="fi" id="num-note" rows="2" placeholder="หมายเหตุ (ถ้ามี)"></textarea></div>',
    '<div style="font-size:11px;color:#a89e99;margin-top:6px;line-height:1.7;display:flex;gap:6px;align-items:flex-start">',
    svg('info',12)+'<span>ลากกล่องเลขที่และวันที่บนตัวอย่างด้านขวาเพื่อปรับตำแหน่งก่อนบันทึก</span></div>',
    '</div>',
    '<div id="num-pdf-outer" style="background:#525659;border-radius:8px;overflow-y:auto;overflow-x:hidden;max-height:72vh;min-height:320px;padding:8px">',
    '<div id="num-pdf-wrap" style="display:block;width:100%">',
    '<div id="num-pdf-loading" style="color:rgba(255,255,255,.7);font-size:13px;display:flex;flex-direction:column;align-items:center;gap:10px">',
    '<span class="sp" style="border-color:rgba(255,255,255,.25);border-top-color:#fff;width:28px;height:28px;border-width:3px"></span>',
    '<span>กำลังโหลดเอกสาร...</span></div>',
    '</div></div>',
    '</div>',
    '<div class="modal-foot">',
    '<button class="btn btn-soft" data-action="closeModal">ยกเลิก</button>',
    '<button class="btn btn-primary" data-action="doSetDocNumber" data-id="'+docId+'">'+svg('ok',13)+' ออกเลขและเสร็จสิ้น</button>',
    '</div></div></div>'
  ].join('');
  _previewIncNum();
  setTimeout(function(){_loadNumPDFPreview(docId)},80);
}

async function _showReissueModal(w,doc,docId,fwdFieldHtml){
  var _d=doc.doc_date?String(doc.doc_date).slice(0,10):'';
  if(!_d){var _n=new Date();_d=_n.getFullYear()+'-'+String(_n.getMonth()+1).padStart(2,'0')+'-'+String(_n.getDate()).padStart(2,'0');}
  // ไฟล์ที่จะประทับเป็นฉบับที่ประทับเลขไว้แล้ว (แก้บนไฟล์เดิม) → ไม่ต้องประทับซ้ำ ไม่งั้นเลขซ้อนกันสองชั้น
  var _tgt=null; try{_tgt=await _numTargetPdf(docId)}catch(_e){}
  var _already=!!(_tgt&&/^stamped_/.test(_tgt.file_path||''));
  w.innerHTML=[
    '<div class="mo"><div class="modal" style="max-width:880px;width:95vw">',
    '<div class="modal-head"><span class="modal-title">'+svg('pen',15)+' ประทับเลขเดิมให้ฉบับแก้ไข</span>',
    '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>',
    '<div class="modal-body" style="display:grid;grid-template-columns:280px 1fr;gap:18px;align-items:start;max-height:72vh;overflow:hidden;padding-bottom:0">',
    '<div style="overflow-y:auto;max-height:72vh;padding-right:4px;padding-bottom:16px">',
    '<input type="hidden" id="num-reissue" value="1">',
    '<div class="al al-ok" style="margin-bottom:12px"><span class="al-icon">'+svg('ok',13)+'</span>',
    '<span style="font-size:12px">ฉบับแก้ไขใช้เลขที่และวันที่เดิม ไม่ออกเลขใหม่</span></div>',
    '<div class="fg"><label class="fl">เลขที่หนังสือ (เดิม)</label>',
    '<div class="fi" id="num-preview" style="background:#f9f7f5;color:#1261AB;font-size:14px;font-family:\'TH Sarabun PSK\', Sarabun, sans-serif;font-weight:700;cursor:default;letter-spacing:.5px">'+esc(doc.doc_number||'')+'</div></div>',
    '<div class="fg"><label class="fl">วันที่หนังสือ (เดิม)</label>',
    '<div class="fi" style="background:#f9f7f5;color:#6b6560;cursor:default">'+_fmtDateThai(_d)+'</div>',
    '<input type="hidden" id="num-docdate" value="'+_d+'"></div>',
    '<div class="fg"><label class="fl" style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;font-weight:500">',
    '<input type="checkbox" id="num-restamp" style="margin-top:4px"'+(_already?'':' checked')+' onchange="_toggleReissueStamp()">',
    '<span>ประทับเลขที่และวันที่ลงไฟล์ฉบับแก้ไข</span></label>',
    '<div style="font-size:11px;color:#a89e99;margin-top:4px;line-height:1.6">'+(_already
      ?'ไฟล์นี้มีเลขที่และวันที่ประทับไว้แล้ว (แก้บนไฟล์เดิม) — ไม่ต้องประทับซ้ำ'
      :'ถ้าไฟล์มีเลขที่และวันที่อยู่แล้ว ให้เอาเครื่องหมายออก ไม่งั้นเลขจะซ้อนกัน')+'</div></div>',
    '<div class="fg"><label class="fl">ขนาดตัวอักษร</label>',
    '<div style="display:flex;align-items:center;gap:8px">',
    '<input type="range" id="num-fontsize" min="8" max="24" value="10" style="flex:1" oninput="_updateStampFontSize()">',
    '<span id="num-fontsize-val" style="font-size:12px;color:#6b6560;min-width:36px;text-align:right">10 pt</span>',
    '</div></div>',
    '<div class="fg"><label class="fl" style="display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:500">',
    '<input type="checkbox" id="num-stamp-lock" onchange="_toggleStampLock()">',
    '<span>ล็อคตำแหน่งเลขที่/วันที่</span></label></div>',
    fwdFieldHtml,
    '<div class="fg"><label class="fl">หมายเหตุ</label>',
    '<textarea class="fi" id="num-note" rows="2" placeholder="เช่น แก้ไขตามที่เจ้าหน้าที่แจ้งแล้ว"></textarea></div>',
    '</div>',
    '<div id="num-pdf-outer" style="background:#525659;border-radius:8px;overflow-y:auto;overflow-x:hidden;max-height:72vh;min-height:320px;padding:8px">',
    '<div id="num-pdf-wrap" style="display:block;width:100%">',
    '<div id="num-pdf-loading" style="color:rgba(255,255,255,.7);font-size:13px;display:flex;flex-direction:column;align-items:center;gap:10px">',
    '<span class="sp" style="border-color:rgba(255,255,255,.25);border-top-color:#fff;width:28px;height:28px;border-width:3px"></span>',
    '<span>กำลังโหลดเอกสาร...</span></div>',
    '</div></div>',
    '</div>',
    '<div class="modal-foot">',
    '<button class="btn btn-soft" data-action="closeModal">ยกเลิก</button>',
    '<button class="btn btn-primary" data-action="doSetDocNumber" data-id="'+docId+'">'+svg('ok',13)+' ประทับเลขเดิมและส่งเจ้าหน้าที่</button>',
    '</div></div></div>'
  ].join('');
  setTimeout(function(){_loadNumPDFPreview(docId).then(_toggleReissueStamp)},80);
}
/* ไม่ประทับซ้ำ → ซ่อนกล่องเลขที่/วันที่บนตัวอย่าง ให้เห็นตรงกับไฟล์ที่จะได้ */
function _toggleReissueStamp(){
  var cb=$e('num-restamp'); if(!cb) return;
  ['num-stamp-num','num-stamp-date'].forEach(function(id){var el=$e(id);if(el)el.style.visibility=cb.checked?'':'hidden'});
}

function _previewOutNum(){
  var sem=gv('num-sem')||'';
  var pos=($e('num-poscode')||{}).value||'00';
  var lt=gv('num-lt')||'';
  var club=gv('num-club')||'';
  var p=$e('num-preview');
  if(!p) return;
  if(!sem||!lt){p.textContent='— (กรุณาเลือกภาคเรียนและประเภทจดหมาย)';return}
  var _dd=gv('num-docdate')||''; // ปีของเลขตามวันที่หนังสือ — ออกหลัง 22:00 น. ของ 31 ธ.ค. เป็นเลขของปีถัดไป
  var _bbbb=String((/^\d{4}/.test(_dd)?+_dd.slice(0,4):new Date().getFullYear())+543);
  var txt='กนค. '+sem+pos+lt+'XXX'+(club?'-'+club:'')+'/'+_bbbb;
  p.textContent=txt;
  var ns=$e('num-stamp-num');
  if(ns) ns.textContent=txt;
}

function _previewIncNum(){
  var sem=gv('num-sem')||'';
  var pos=($e('num-sendercode')||{}).value||'00';
  var club=($e('num-senderclub')||{}).value||'';
  var lt=gv('num-lt')||'';
  var p=$e('num-preview');
  if(!p) return;
  if(!sem||!lt){p.textContent='— (กรุณาเลือกภาคเรียนและประเภทหนังสือ)';return}
  var _dd=gv('num-docdate')||''; // ปีของเลขตามวันที่หนังสือ — ออกหลัง 22:00 น. ของ 31 ธ.ค. เป็นเลขของปีถัดไป
  var _bbbb=String((/^\d{4}/.test(_dd)?+_dd.slice(0,4):new Date().getFullYear())+543);
  var txt='กนค. '+sem+pos+lt+'XXX'+(club?'-'+club:'')+'/'+_bbbb;
  p.textContent=txt;
  var ns=$e('num-stamp-num');
  if(ns) ns.textContent=txt;
}

/* ─── Thai date formatter: 5 พฤษภาคม 2568 ─── */
function _fmtDateThai(dateStr){
  if(!dateStr) return '';
  var d=new Date(dateStr+'T12:00:00');
  if(isNaN(d.getTime())) return '';
  var m=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน',
         'กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  return d.getDate()+' '+m[d.getMonth()]+' '+(d.getFullYear()+543);
}

function _updateDateStamp(){
  var ds=$e('num-stamp-date');
  if(ds) ds.textContent=_fmtDateThai(gv('num-docdate')||'');
}

function _updateStampFontSize(){
  var sz=parseInt(($e('num-fontsize')||{}).value)||10; // 1 px ใน preview = 1 PDF pt
  var lbl=$e('num-fontsize-val'); if(lbl) lbl.textContent=sz+' pt';
  var ns=$e('num-stamp-num'); if(ns) ns.style.fontSize=sz+'px';
  var ds=$e('num-stamp-date'); if(ds) ds.style.fontSize=sz+'px';
  _renderRecvStamp();
}

function _toggleStampLock(){
  var locked=!!(($e('num-stamp-lock')||{}).checked);
  ['num-stamp-num','num-stamp-date'].forEach(function(id){
    var el=$e(id); if(!el) return;
    el.dataset.locked=locked?'1':'';
    el.style.cursor=locked?'default':'grab';
    el.style.outline=locked?'1px solid rgba(18,97,171,.75)':'1px dashed rgba(18,97,171,.45)';
  });
}

/* โหลดฟอนต์ THSarabunNew ตัวเดียวกับที่ใช้ฝังลง PDF มาใช้ใน preview ด้วย —
   ถ้าปล่อยให้ fallback เป็น sans-serif ความกว้าง/สัดส่วนตัวอักษรบนจอจะไม่ตรงกับผลจริง */
function _ensureSarabunPrevFont(){
  if($e('sarabun-prev-style'))return;
  var st=document.createElement('style');
  st.id='sarabun-prev-style';
  st.textContent="@font-face{font-family:'THSarabunPrev';src:url('https://cdn.jsdelivr.net/gh/Phonbopit/sarabun-webfont@master/fonts/thsarabunnew-webfont.ttf') format('truetype');font-display:swap}";
  document.head.appendChild(st);
}

/* ตำแหน่ง stamp ใน PDF point — อ่านจาก DOM จริง (ไม่พึ่ง style.left/top อย่างเดียว) */
function _stampPdfPos(el,container){
  if(!el) return {x:0,y:0};
  var sc=container?(parseFloat(container.dataset.scale)||1):1;
  if(container){
    var cr=container.getBoundingClientRect();
    var er=el.getBoundingClientRect();
    return {x:(er.left-cr.left)/sc,y:(er.top-cr.top)/sc};
  }
  return {x:parseFloat(el.style.left)||0,y:parseFloat(el.style.top)||0};
}

/* วัด ascent ในหน่วยเดียวกับ preview (1 CSS px = 1 PDF pt ใน container) */
function _stampAscentPx(sz){
  _ensureSarabunPrevFont();
  var c=document.createElement('canvas');
  var x=c.getContext('2d');
  x.font=sz+'px THSarabunPrev, Sarabun, sans-serif';
  var m=x.measureText('ก');
  return m.actualBoundingBoxAscent||m.fontBoundingBoxAscent||sz*0.72;
}

/* ─── Drag handler สำหรับ stamp overlays ─── */
function _makeStampDraggable(el,container){
  var drag=false,ox=0,oy=0,sx=0,sy=0,ew=0,eh=0;
  function _sc(){return parseFloat(container.dataset.scale)||1;}
  el.addEventListener('pointerdown',function(e){
    if(el.dataset.locked==='1') return;
    drag=true; sx=e.clientX; sy=e.clientY;
    ox=parseFloat(el.style.left)||0; oy=parseFloat(el.style.top)||0;
    ew=el.offsetWidth; eh=el.offsetHeight;
    el.style.willChange='transform';
    el.setPointerCapture(e.pointerId); el.style.cursor='grabbing'; e.preventDefault();
  });
  el.addEventListener('pointermove',function(e){
    if(!drag) return;
    var s=_sc();
    var cw=parseFloat(container.dataset.pdfW)||container.offsetWidth;
    var ch=parseFloat(container.dataset.pdfH)||container.offsetHeight;
    // เคลื่อนเมาส์เป็นพิกเซลจอ แต่ left/top เป็น PDF pt — หาร scale ของ container
    var dx=(e.clientX-sx)/s, dy=(e.clientY-sy)/s;
    var nl=Math.max(0,Math.min(cw-ew,ox+dx));
    var nt=Math.max(0,Math.min(ch-eh,oy+dy));
    el.style.transform='translate3d('+(nl-ox)+'px,'+(nt-oy)+'px,0)';
  });
  el.addEventListener('pointerup',function(e){
    if(!drag) return;
    drag=false; el.releasePointerCapture(e.pointerId); el.style.cursor='grab';
    var s=_sc();
    var cw=parseFloat(container.dataset.pdfW)||container.offsetWidth;
    var ch=parseFloat(container.dataset.pdfH)||container.offsetHeight;
    var dx=(e.clientX-sx)/s, dy=(e.clientY-sy)/s;
    var nl=Math.max(0,Math.min(cw-ew,ox+dx));
    var nt=Math.max(0,Math.min(ch-eh,oy+dy));
    el.style.transform=''; el.style.willChange='';
    el.style.left=nl+'px'; el.style.top=nt+'px';
  });
}

/* ไฟล์ที่จะถูกปั๊มเลข = "ฉบับทำงาน" ตัวเดียวกับที่ใช้ตอนลงนาม (_signPdfWorkingCopy ใน utils.js)
   เดิมใช้ order=version.desc&limit=1 ซึ่งหยิบ version สูงสุดของทั้งเอกสาร ไม่ใช่ฉบับที่ลงนามแล้ว —
   พอผู้จัดทำอัปไฟล์เพิ่มระหว่างทาง (version เดินต่อ) หรือ version เสมอกัน ระบบจะไปปั๊มเลขลงฉบับเปล่า
   แล้ว insert แถวใหม่ที่ uploaded_at ใหม่สุด → _fileGroups() โชว์ฉบับไม่มีลายเซ็นเป็น "ฉบับปัจจุบัน"
   ส่วนฉบับที่เซ็นครบตกไปอยู่ประวัติเวอร์ชัน (เห็นเฉพาะ จนท./admin) = ผู้ใช้เห็นว่า "ลายเซ็นหาย" */
async function _numTargetPdf(docId){
  var pdfs=await dg('document_files','?document_id=eq.'+safeId(docId)+'&file_type=like.application%2Fpdf');
  if(!Array.isArray(pdfs)||!pdfs.length) return null;
  var sp=_signPdfWorkingCopy(pdfs);
  return (sp&&sp.working)||null;
}

/* ─── โหลด PDF ทุกหน้า + stamp บนหน้า 1 (เลื่อนดูแต่ละหน้าได้) ─── */
async function _loadNumPDFPreview(docId){
  var wrap=$e('num-pdf-wrap'); if(!wrap) return;
  try{
    var _tgt=await _numTargetPdf(docId);
    var files=_tgt?[_tgt]:[];
    if(!files||!files.length){
      wrap.innerHTML='<div style="color:rgba(255,255,255,.6);font-size:12px;padding:20px;text-align:center">ไม่พบไฟล์ PDF<br>ระบบจะประทับที่ตำแหน่งเริ่มต้น</div>';
      return;
    }
    var pdfUrl=await resolveFilePath(files[0].file_path);
    if(!window.pdfjsLib){
      await loadSc('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js');
      pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    } else if(!pdfjsLib.GlobalWorkerOptions.workerSrc){
      pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    var pdf=await pdfjsLib.getDocument({url:pdfUrl,isEvalSupported:false}).promise;
    var outer=$e('num-pdf-outer');
    var availW=Math.max((outer?outer.clientWidth:420)-16, 200);
    var page1=await pdf.getPage(1);
    var vp0=page1.getViewport({scale:1});
    var sc=availW/vp0.width; // zoom เต็มความกว้างพื้นที่ preview
    var dpr=window.devicePixelRatio||1;

    _ensureSarabunPrevFont();
    if(document.fonts&&document.fonts.load){
      try{
        var _fs=parseInt(($e('num-fontsize')||{}).value)||10;
        await document.fonts.load(_fs+'px THSarabunPrev');
      }catch(_fl){}
    }

    var col=document.createElement('div');
    col.id='num-pdf-pages';
    col.style.cssText='display:flex;flex-direction:column;align-items:center;gap:12px;width:100%';

    var SCSS='position:absolute;color:#1261AB;font-family:"THSarabunPrev","TH Sarabun PSK",Sarabun,sans-serif;font-weight:400;white-space:nowrap;cursor:grab;'+
             'user-select:none;padding:0;margin:0;line-height:1;touch-action:none;'+
             'outline:1px dashed rgba(18,97,171,.45);outline-offset:1px';
    var defTop=Math.round(vp0.height*0.32);
    var cont=null, ns=null, ds=null;

    for(var pi=1; pi<=pdf.numPages; pi++){
      var page=await pdf.getPage(pi);
      var pvp0=page.getViewport({scale:1});
      var vpHi=page.getViewport({scale:sc*dpr});
      var canvas=document.createElement('canvas');
      canvas.width=vpHi.width; canvas.height=vpHi.height;
      canvas.style.cssText='display:block;width:'+pvp0.width+'px;height:'+pvp0.height+'px;border-radius:4px';
      await page.render({canvasContext:canvas.getContext('2d'),viewport:vpHi}).promise;

      var slot=document.createElement('div');
      slot.className='num-pdf-page-slot';
      slot.dataset.page=String(pi);
      slot.style.cssText='width:'+(pvp0.width*sc)+'px;height:'+(pvp0.height*sc)+'px;position:relative;flex-shrink:0;'+
        'box-shadow:0 4px 16px rgba(0,0,0,.45);border-radius:4px;overflow:hidden;background:#fff';

      var inner=document.createElement('div');
      inner.style.cssText='position:absolute;left:0;top:0;width:'+pvp0.width+'px;height:'+pvp0.height+'px;transform:scale('+sc+');transform-origin:top left';
      inner.appendChild(canvas);

      if(pi===1){
        cont=document.createElement('div');
        cont.id='num-stamp-container';
        cont.style.cssText='position:absolute;left:0;top:0;width:'+pvp0.width+'px;height:'+pvp0.height+'px';
        cont.dataset.scale=String(sc);
        cont.dataset.pdfW=String(pvp0.width);
        cont.dataset.pdfH=String(pvp0.height);

        ns=document.createElement('div');
        ns.id='num-stamp-num'; ns.style.cssText=SCSS;
        if($e('num-recv-mode')){
          // ตรารับ: กรอบเดียว 4 บรรทัด วางมุมบนขวา (ตั้ง left จริงหลังวัดความกว้างได้ — ดูท้ายฟังก์ชัน)
          ns.style.cssText+=';display:flex;flex-direction:column;border:1px solid #1261AB;background:rgba(255,255,255,.6)';
          ns.style.left='0px'; ns.style.top='28px';
          cont.appendChild(ns);
          _renderRecvStamp();
        }else{
          ns.style.left='42px'; ns.style.top=defTop+'px';
          ns.textContent=($e('num-preview')||{}).textContent||'กนค. XXXX/XXXX';
          cont.appendChild(ns);

          ds=document.createElement('div');
          ds.id='num-stamp-date'; ds.style.cssText=SCSS;
          ds.style.left='42px'; ds.style.top=(defTop+Math.round(pvp0.height*0.065))+'px';
          ds.textContent=_fmtDateThai(gv('num-docdate')||'');
          cont.appendChild(ds);
        }

        inner.appendChild(cont);
      }

      if(pdf.numPages>1){
        var badge=document.createElement('div');
        badge.style.cssText='position:absolute;right:8px;top:8px;z-index:2;background:rgba(0,0,0,.55);color:#fff;font-size:11px;padding:2px 8px;border-radius:10px;pointer-events:none';
        badge.textContent='หน้า '+pi+'/'+pdf.numPages;
        slot.appendChild(badge);
      }

      slot.appendChild(inner);
      col.appendChild(slot);
    }

    wrap.innerHTML=''; wrap.style.cssText='display:block;width:100%';
    wrap.appendChild(col);
    if(cont&&ns){
      _makeStampDraggable(ns,cont);
      if(ds) _makeStampDraggable(ds,cont);
      _updateStampFontSize();
      _toggleStampLock();
      if(!ds){ // ตรารับ — ชิดขวาบนหลังรู้ความกว้างจริง
        var _pw=parseFloat(cont.dataset.pdfW)||cont.offsetWidth;
        ns.style.left=Math.max(0,_pw-ns.offsetWidth-28)+'px';
      }
    }
  }catch(e){
    console.warn('PDF preview failed:',e);
    wrap.innerHTML='<div style="color:rgba(255,255,255,.6);font-size:12px;padding:20px;text-align:center">โหลดตัวอย่างไม่ได้<br>ระบบจะประทับที่ตำแหน่งเริ่มต้น</div>';
  }
}

/* [UX] wrap doSetDocNumber ด้วย showConfirm ก่อน irreversible action */
function doSetDocNumber(docId){
  var docDate=gv('num-docdate');
  var _recvMode=!!$e('num-recv-mode');
  if(!docDate){showAlert(_recvMode?'กรุณาระบุวันที่รับ':'กรุณาเลือกวันที่หนังสือ','wa');return}
  if(_recvMode){
    // เลขรับนับต่อเนื่องภายในปีปฏิทิน — วันที่รับต้องอยู่ในปีเดียวกับเลขที่จะออก และไม่ใช่วันในอนาคต
    var _dEl=$e('num-docdate');
    if((_dEl&&_dEl.min&&docDate<_dEl.min)||(_dEl&&_dEl.max&&docDate>_dEl.max)){showAlert('วันที่รับต้องอยู่ในปีปัจจุบันและไม่เกินวันนี้','wa');return}
    if(!gv('num-recvtime')){showAlert('กรุณาระบุเวลารับ','wa');return}
  }
  // จับค่าฟอร์มทั้งหมดก่อน showConfirm เพราะ showConfirm จะ replace mwrap แล้วทำให้ elements หาย
  var _ns=$e('num-stamp-num'), _ds=$e('num-stamp-date');
  var _cont=$e('num-stamp-container');
  // ตำแหน่งจาก DOM จริง (สัดส่วนเดียวกับ PDF ที่จะฝัง)
  var _numPdfX,_numTopPdf,_datPdfX,_datTopPdf;
  if(_ns){var _no=_stampPdfPos(_ns,_cont); _numPdfX=_no.x; _numTopPdf=_no.y;}
  else    {_numPdfX=42; _numTopPdf=256;}
  if(_ds){var _do2=_stampPdfPos(_ds,_cont); _datPdfX=_do2.x; _datTopPdf=_do2.y;}
  else    {_datPdfX=42; _datTopPdf=276;}
  var _cap={
    docDate:docDate,
    sem:gv('num-sem')||'',
    lt:gv('num-lt')||'',
    poscode:($e('num-poscode')||{}).value||'00',
    club:gv('num-club')||'',
    sendercode:($e('num-sendercode')||{}).value||'00',
    senderclub:($e('num-senderclub')||{}).value||'',
    note:(gv('num-note')||'').trim(),
    recvNo:(gv('num-recvno')||'').trim(),   // เลขรับต้นทาง (ขาเข้า) — บันทึกแยกจาก doc_number
    recvDate:gv('num-recvdate')||'',
    fwdId:null,          // ไม่มีการเลือกผู้รับอีกแล้ว — ส่งเข้าคิวกลุ่ม จนท. เสมอ
    fwdStaffAll:true,
    docnum:(gv('num-docnum')||'').trim(),
    fontsize:parseInt(($e('num-fontsize')||{}).value)||10,
    numPdfX:_numPdfX, numTopPdf:_numTopPdf,
    datPdfX:_datPdfX, datTopPdf:_datTopPdf,
    recvMode:_recvMode,
    reissue:!!$e('num-reissue'),
    restamp:$e('num-reissue')?!!($e('num-restamp')||{}).checked:true,
    recvTime:gv('num-recvtime')||'',
    hasStampPos:!!_ns   // false = โหลดตัวอย่างไม่ได้ → ตรารับใช้ตำแหน่งเริ่มต้นมุมบนขวา
  };
  var previewNum=($e('num-preview')||{}).textContent||'—';
  var dateDisplay=_fmtDateThai?_fmtDateThai(docDate):docDate;
  if(_recvMode){
    showConfirm(
      'ยืนยันลงทะเบียนรับ?',
      'เลขรับที่: '+previewNum+'\nวันที่รับ: '+dateDisplay+' เวลา '+_fmtRecvTime(_cap.recvTime),
      function(){_doSetDocNumberConfirmed(docId,_cap);},
      {
        confirmLabel:'ลงทะเบียนรับ',
        confirmClass:'btn-primary',
        cancelLabel:'กลับไปตรวจสอบ',
        icon:'pen',
        iconBg:'#EFF6FF',
        iconColor:'#2563EB',
        detail:'เลขรับออกแล้วแก้ไขภายหลังไม่ได้ — ระบบจะประทับตรารับลงหนังสือ และเสนอให้ผู้รับตามหนังสือรับทราบทันที'
      }
    );
    return;
  }
  if(_cap.reissue){
    showConfirm(
      'ยืนยันประทับเลขเดิม?',
      'เลขที่: '+previewNum+'\nวันที่: '+dateDisplay,
      function(){_doSetDocNumberConfirmed(docId,_cap);},
      {
        confirmLabel:'ประทับเลขเดิม',
        confirmClass:'btn-primary',
        cancelLabel:'กลับไปตรวจสอบ',
        icon:'pen',
        iconBg:'#EFF6FF',
        iconColor:'#2563EB',
        detail:(_cap.restamp?'ระบบจะประทับเลขที่และวันที่เดิมลงฉบับแก้ไข':'ไม่ประทับลงไฟล์ (ไฟล์มีเลขอยู่แล้ว)')+' — เอกสารจะถูกส่งเข้าคิวเจ้าหน้าที่กิจการนิสิตอีกครั้ง'
      }
    );
    return;
  }
  showConfirm(
    'ยืนยันออกเลขหนังสือ?',
    'เลขที่: '+previewNum+'\nวันที่: '+dateDisplay,
    function(){_doSetDocNumberConfirmed(docId,_cap);},
    {
      confirmLabel:'ออกเลขและเสร็จสิ้น',
      confirmClass:'btn-primary',
      cancelLabel:'กลับไปตรวจสอบ',
      icon:'pen',
      iconBg:'#EFF6FF',
      iconColor:'#2563EB',
      detail:'การออกเลขไม่สามารถเปลี่ยนแปลงได้ภายหลัง — เอกสารจะถูกส่งเข้าคิวเจ้าหน้าที่กิจการนิสิตทันที'
    }
  );
}
async function _doSetDocNumberConfirmed(docId,cap){
  var docDate=cap.docDate;
  var btn=document.querySelector('[data-action="doSetDocNumber"]');
  if(btn){btn.disabled=true;btn.innerHTML='<span class="sp"></span>'}
  try{
    var doc=(await dg('documents','?id=eq.'+safeId(docId)))[0]||{};
    var docNum, note='', fwdId=null, fwdStaffAll=false;
    var _numPdfX=cap.numPdfX,_numTopPdf=cap.numTopPdf,_datPdfX=cap.datPdfX,_datTopPdf=cap.datTopPdf,_dateText='';
    // อ่านสถานะสดก่อนออกเลข — กันออกเลขซ้ำเมื่อมีคนลงทะเบียน/ออกเลขฉบับนี้ไปแล้วระหว่างที่หน้านี้เปิดค้าง
    if(doc.status!=='numbering'){
      showAlert('เอกสารนี้ไม่อยู่ในสถานะรอออกเลขแล้ว'+(doc.doc_number?' (เลขปัจจุบัน: '+doc.doc_number+')':'')+' — กรุณาโหลดหน้าใหม่','wa');
      if(btn){btn.disabled=false;btn.innerHTML=svg('ok',13)+' บันทึก';}
      return;
    }
    var _recvNote='';   // ข้อความถึงผู้รับ (ขาเข้า) — ใช้เป็นข้อความในรายการ "เสนอเพื่อโปรดทราบ"

    var _reissue=false;   // ฉบับแก้ไข — ใช้เลข/วันที่เดิม (ดู _showReissueModal)
    if(doc.doc_type==='incoming'){ /* สลับ 2026-07-22: incoming=ฟอร์มง่าย — ลงทะเบียนรับ ไม่ส่งเข้าคิว จนท. (จนท. เป็นผู้ลงทะเบียนเอง) */
      var thisYear=new Date().getFullYear();
      var thaiYear=String(thisYear+543);
      _reissue=isIssuedDocNum(doc);
      docNum=_reissue?doc.doc_number:await _nextRecvNum(docId,thaiYear);
      _recvNote=cap.note||'';
      note='วันที่รับ '+_fmtDateThai(docDate)+' เวลา '+_fmtRecvTime(cap.recvTime)+(_recvNote?' · '+_recvNote:'');
      _dateText=_fmtDateThai(docDate);
    } else if(doc.doc_type==='outgoing'&&cap.reissue){
      // หน้าต่างเปิดในโหมดเลขเดิม แต่เลขในฐานข้อมูลต้องยังเป็นเลขจริงอยู่ — ถ้าไม่ใช่ (ถูกล้าง/แก้ระหว่างนั้น) ให้เปิดใหม่
      if(!isIssuedDocNum(doc)){showAlert('เลขหนังสือของเอกสารนี้เปลี่ยนไปแล้ว กรุณากดออกเลขอีกครั้ง','wa');if(btn){btn.disabled=false;btn.innerHTML=svg('ok',13)+' ประทับเลขเดิม'}return}
      _reissue=true;
      docNum=doc.doc_number;
      if(doc.doc_date) docDate=String(doc.doc_date).slice(0,10);
      note=cap.note||'';
      fwdStaffAll=true; fwdId=null;
      _dateText=cap.restamp?_fmtDateThai(docDate):'';
    } else if(doc.doc_type==='outgoing'){
      var sem=cap.sem||'1';
      var pos=cap.sendercode||'00';
      var club=cap.senderclub||'';
      var lt=cap.lt||'';
      note=cap.note||'';
      fwdStaffAll=true; fwdId=null;   // ส่งเข้าคิว จนท.กิจการนิสิตเสมอ ไม่มีทางข้ามขั้นตอนนี้
      if(!lt){showAlert('กรุณาเลือกประเภทหนังสือ','wa');if(btn){btn.disabled=false;btn.innerHTML=svg('ok',13)+' ออกเลขและเสร็จสิ้น';}return}
      // เช็คกติกาวันที่ออกเลขซ้ำตอนกดยืนยัน — หน้าต่างอาจเปิดค้างข้าม 22:00 น. หรือข้ามเที่ยงคืน
      // วันที่ที่ประทับลง PDF ต้องตรงกับที่ผู้ใช้เห็นตอนวางตำแหน่ง จึงให้เปิดใหม่แทนการเปลี่ยนวันเงียบ ๆ
      var _ni=await checkNumIssue();
      if(_ni.blocked||!_ni.date){showAlert(numIssueMsg(_ni),'wa');return}
      if(_ni.date!==docDate){
        showAlert('วันที่หนังสือเปลี่ยนเป็น'+_numDateLong(_ni.date)+(numIssueMsg(_ni)?' — '+numIssueMsg(_ni):'')+' กรุณากด "ออกเลขหนังสือ" อีกครั้งเพื่อตรวจสอบวันที่ก่อนออกเลข','wa');
        return;
      }
      var thisYear=+docDate.slice(0,4); // ปีของวันที่หนังสือ ไม่ใช่ปีตามนาฬิกา
      var thaiYear=String(thisYear+543);
      var catPfx=sem+pos+lt;
      docNum=await _nextDocNum(docId,'outgoing',catPfx,club,thisYear,thaiYear);
      note=note||('ออกเลขหนังสือขาออก: '+docNum);
      _dateText=_fmtDateThai(docDate);
    } else {
      docNum=cap.docnum||'';
      note=cap.note||'';
      fwdId=cap.fwdId||null;
      if(!docNum){showAlert('กรุณาระบุเลขที่หนังสือ','wa');if(btn){btn.disabled=false;btn.innerHTML=svg('ok',13)+' บันทึกและเสร็จสิ้น';}return}
    }

    // ด่านสุดท้าย: หนังสือขาออกต้องเข้าคิว จนท. เสมอ (กันกรณีค่าถูกแก้ผ่าน DOM/console)
    // ขาเข้าไม่ต้อง — จนท. คือผู้ลงทะเบียนรับเอง ปลายทางคือผู้รับตามหนังสือ (เสนอเพื่อโปรดทราบด้านล่าง)
    if(doc.doc_type==='outgoing'&&!fwdStaffAll&&!fwdId){
      fwdStaffAll=true; fwdId=null;
    }

    var upd={doc_number:docNum,doc_date:docDate,status:'completed',updated_at:new Date().toISOString()};
    if(fwdStaffAll) Object.assign(upd,{forwarded_to_staff:true,forwarded_to_id:null,forwarded_at:new Date().toISOString()});
    else if(fwdId) Object.assign(upd,{forwarded_to_id:fwdId,forwarded_to_staff:false,forwarded_at:new Date().toISOString()});
    // เขียนเลข + retry เมื่อชนเลขซ้ำ — อาศัย partial unique index บน documents(doc_number)
    // (ดู supabase/11_add_doc_number_unique_index.sql) ให้ DB ปฏิเสธเลขซ้ำจริง ถ้าชนจาก race
    // condition ให้คำนวณเลขถัดไปใหม่แล้วลองใหม่ (กันเลขหนังสือราชการซ้ำได้จริง ไม่ใช่แค่ best-effort)
    var _isSeqDoc=!_reissue&&(doc.doc_type==='outgoing'||doc.doc_type==='incoming');
    var _saved=false;
    for(var _r=0;_r<4&&!_saved;_r++){
      try{
        await dpa('documents',docId,upd);
        _saved=true;
      }catch(_ue){
        var _isDup=/duplicate key|unique|23505/i.test((_ue&&_ue.message)||'');
        if(_isSeqDoc&&_isDup&&_r<3){
          var _collided=docNum;
          docNum=(doc.doc_type==='incoming')
            ?await _nextRecvNum(docId,thaiYear)
            :await _nextDocNum(docId,doc.doc_type,catPfx,club,thisYear,thaiYear);
          // คำนวณใหม่แล้วไม่สูงกว่าเลขที่เพิ่งชน = การนับพลาด ไม่ใช่ race → ข้ามไปเลขถัดไป ไม่วนชนเลขเดิม
          if(_docNumSeq(docNum)<=_docNumSeq(_collided)) docNum=_docNumAfter(_collided);
          upd.doc_number=docNum;
          if(doc.doc_type==='outgoing'&&!cap.note) note='ออกเลขหนังสือขาออก: '+docNum;
        }else{
          throw _ue; // เลขซ้ำเกิน 4 รอบ (แทบเป็นไปไม่ได้) หรือ error อื่น — โยนให้ catch แสดงผล ผู้ใช้กดใหม่ได้
        }
      }
    }
    /* เลขรับต้นทาง — PATCH แยกและกลืน error โดยตั้งใจ
       คอลัมน์ received_number/received_date มาจาก supabase/43_...sql ที่อาจยังไม่ถูกรัน
       ถ้ารวมไว้ใน upd ด้านบน การออกเลขทั้งใบจะล้มเพราะคอลัมน์ไม่มี — เรื่องเล็กห้ามทำให้เรื่องใหญ่พัง */
    if(cap.recvNo||cap.recvDate){
      try{
        await dpa('documents',docId,{received_number:cap.recvNo||null,received_date:cap.recvDate||null});
      }catch(_re){console.warn('บันทึกเลขรับไม่สำเร็จ (ยังไม่ได้รัน 43_incoming_receive_no_and_ack.sql?):',_re)}
    }
    if(_reissue) await dp('document_history',{document_id:docId,action:'ใช้เลขหนังสือเดิมกับฉบับแก้ไข: '+docNum,performed_by:CU.id,note:note||(cap.restamp===false?'ไม่ประทับซ้ำ — ไฟล์มีเลขเดิมอยู่แล้ว':'ประทับเลขที่และวันที่เดิมลงฉบับแก้ไข')});
    else if(doc.doc_type==='incoming') await dp('document_history',{document_id:docId,action:'ลงทะเบียนรับหนังสือ เลขรับที่: '+docNum,performed_by:CU.id,note:note});
    else await dp('document_history',{document_id:docId,action:'ออกเลขที่หนังสือ: '+docNum,performed_by:CU.id,note:note||'ออกเลขหนังสือและวันที่เรียบร้อยแล้ว'});
    if(fwdStaffAll){
      await dp('document_history',{document_id:docId,action:'ส่งเข้ากิจการทั้งหมด',performed_by:CU.id,note:note||'แจ้งเจ้าหน้าที่กิจการนิสิตทุกคน'});
    } else if(fwdId){
      // เดิมการส่งต่อตอนออกเลขไม่ถูกบันทึกไว้เลย ทำให้ไล่ไม่ได้ว่าเอกสารถูกส่งถึงใคร
      var _fwdName='';
      try{_fwdName=((await dg('user_directory','?id=eq.'+safeId(fwdId)+'&select=full_name&limit=1'))[0]||{}).full_name||''}catch(_fe){}
      await dp('document_history',{document_id:docId,action:'ส่งต่อเอกสาร',performed_by:CU.id,note:'ส่งต่อให้เจ้าหน้าที่'+(_fwdName?': '+_fwdName:'')});
    }

    // ── ประทับเลขและวันที่ลงบน PDF (ขาออกและขาเข้า) ──
    if(_dateText){
      try{
        var _pf=await _numTargetPdf(docId);
        if(_pf){
          if(!window.PDFLib) await loadSc('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js');
          if(!window.fontkit) await loadSc('https://unpkg.com/@pdf-lib/fontkit/dist/fontkit.umd.min.js');
          // cache:'reload' — กันเบราว์เซอร์คืนไบต์ "ก่อนเซ็น" จากแคช แล้วปั๊มเลขทับฉบับเก่า (ปัญหาเดียวกับตอนลงนาม)
          var _pdfResp=await fetch(await resolveFileUrl(_pf.file_path),{cache:'reload'});
          if(_pdfResp.ok){
            var _pdfBuf=await _pdfResp.arrayBuffer();
            var _pdfDoc=await PDFLib.PDFDocument.load(new Uint8Array(_pdfBuf),{ignoreEncryption:true});
            var _pg=_pdfDoc.getPage(0);
            var _ph=_pg.getHeight();
            var _stampFont=null;
            try{
              _pdfDoc.registerFontkit(window.fontkit);
              if(!_thFontCache){
                _thFontCache=await fetch('https://cdn.jsdelivr.net/gh/Phonbopit/sarabun-webfont@master/fonts/thsarabunnew-webfont.ttf').then(function(r){
                  if(!r.ok) throw new Error('Font HTTP error');
                  return r.arrayBuffer();
                });
              }
              _stampFont=await _pdfDoc.embedFont(_thFontCache.slice(0));
            }catch(_fe){
              console.warn('Thai font load failed, skipping auto-stamp:',_fe.message);
              // ฟอนต์ไทยโหลดไม่ได้ → ห้ามลบภาษาไทยแล้วปั๊มเลขผิด (เดิมทำให้ "กนค. ..." หายเหลือแต่ตัวเลข
              // = เลขบนเอกสารไม่ตรงกับเลขจริงในระบบ) ให้ "ข้าม" การปั๊มอัตโนมัติแทน เลขในระบบถูกต้องอยู่แล้ว
              _stampFont=null;
            }
            if(_stampFont){
              var _clr=PDFLib.rgb(0.07,0.38,0.67);
              var _stampSz=cap.fontsize||10;
              var _ascentAt=_stampAscentPx(_stampSz);
              if(doc.doc_type==='incoming'){
                /* ตรารับ — กรอบ + 4 บรรทัด ใช้ระยะชุดเดียวกับ preview (_recvStampMetrics) */
                var _rm=_recvStampMetrics(_stampSz);
                var _rl=_recvStampLines(docNum,docDate,cap.recvTime);
                var _rw=_rl.reduce(function(m,l){return Math.max(m,_stampFont.widthOfTextAtSize(l,_stampSz))},0)+_rm.padX*2;
                var _rh=_rl.length*_rm.lineH+(_rl.length-1)*_rm.gap+_rm.padY*2;
                var _rx=cap.hasStampPos?_numPdfX:Math.max(0,_pg.getWidth()-_rw-28);
                var _rt=cap.hasStampPos?_numTopPdf:28;
                _pg.drawRectangle({x:_rx,y:_ph-_rt-_rh,width:_rw,height:_rh,borderColor:_clr,borderWidth:1});
                _rl.forEach(function(l,i){
                  _pg.drawText(l,{x:_rx+_rm.padX,y:_ph-_rt-_rm.padY-i*(_rm.lineH+_rm.gap)-_ascentAt,size:_stampSz,font:_stampFont,color:_clr});
                });
              }else{
                if(docNum) _pg.drawText(docNum,{x:_numPdfX,y:_ph-_numTopPdf-_ascentAt,size:_stampSz,font:_stampFont,color:_clr});
                if(_dateText) _pg.drawText(_dateText,{x:_datPdfX,y:_ph-_datTopPdf-_ascentAt,size:_stampSz,font:_stampFont,color:_clr});
              }
              var _stampBytes=await _pdfDoc.save();
              var _stampPath='stamped_'+Date.now()+'_'+_pf.file_name.replace(/[^a-zA-Z0-9._-]/g,'_');
              var _stampBlob=new Blob([_stampBytes],{type:'application/pdf'});
              await upFile(_stampPath,_stampBlob);
              await dp('document_files',{document_id:docId,file_name:_pf.file_name,file_path:_stampPath,file_size:_stampBlob.size,file_type:'application/pdf',uploaded_by:CU.id,version:(_pf.version||1)+1});
              await dp('document_history',{document_id:docId,action:(doc.doc_type==='incoming'?'ประทับตรารับลงในเอกสาร: ':'ประทับเลขหนังสือลงในเอกสาร: ')+docNum,performed_by:CU.id});
            }else{
              // ปั๊มอัตโนมัติไม่สำเร็จ — บันทึก audit ให้รู้ว่าต้องปั๊มเอง (เลขที่ในระบบยังถูกต้อง)
              await dp('document_history',{document_id:docId,action:'ปั๊มเลขอัตโนมัติไม่สำเร็จ (โหลดฟอนต์ไทยไม่ได้) เลขที่ในระบบถูกต้อง โปรดดาวน์โหลดไฟล์แล้วปั๊มเลขเอง',performed_by:CU.id,note:'เลขที่: '+docNum});
            }
          }
        }
      }catch(_se){console.warn('PDF stamp failed:',_se)}
    }
    /* หนังสือขาเข้า: ลงทะเบียนแล้วเสนอผู้รับตามหนังสือ (addressed_to) ให้รับทราบอัตโนมัติ
       เดิมส่งเข้าคิว จนท. ทั้งที่ จนท. เป็นผู้ลงทะเบียนเอง (วนกลับมาที่เดิม) และอีเมลแจ้งผู้รับซ้ำกับตอนสร้าง
       ตอนนี้ผู้รับได้รายการ "เสนอเพื่อโปรดทราบ" + อีเมล/LINE ขอให้รับทราบ ผ่านโค้ดชุดเดียวกับการเสนอเอง (docAck.js) */
    if(doc.doc_type==='incoming'){
      var _ack={added:[],reason:'error'};
      try{ _ack=await _autoProposeAckToAddressee(docId,_recvNote); }catch(ae){console.warn('auto ack failed:',ae)}
      $e('mwrap').innerHTML='';
      var _ackMsg=_ack.added.length
        ?' และเสนอให้ <strong>'+_ack.added.map(function(u){return esc(u.full_name||'')}).join(', ')+'</strong> รับทราบแล้ว'
        :(_ack.reason==='exists'?'':' — <strong>ยังไม่ได้เสนอผู้รับ</strong> ('+(_ack.reason==='no_holder'?'ไม่พบผู้ดำรงตำแหน่งที่หนังสือส่งถึง':'เสนออัตโนมัติไม่สำเร็จ')+') กรุณากด “เสนอให้รับทราบ”');
      var a2=$e('dal');if(a2)a2.innerHTML='<div class="al '+(_ack.added.length||_ack.reason==='exists'?'al-ok':'al-wa')+'"><span class="al-icon">'+svg('ok',13)+'</span><span>ลงทะเบียนรับเรียบร้อยแล้ว เลขรับที่: <strong class="mono">'+esc(docNum)+'</strong>'+_ackMsg+'</span></div>';
      if(!_ack.added.length&&_ack.reason!=='exists'){ setTimeout(function(){nav('det',docId)},3000); return; } // ให้อ่านคำเตือนทัน
    } else {
      await _notifyNumberForward(docId,docNum,note,fwdId,fwdStaffAll,'ขาออก');
      $e('mwrap').innerHTML='';
      var a=$e('dal');if(a)a.innerHTML=alrtH('ok',(_reissue?'ประทับเลขเดิมให้ฉบับแก้ไขแล้ว':'ออกเลขเอกสารเรียบร้อยแล้ว')+' เลขที่: <strong class="mono">'+esc(docNum)+'</strong>'+(fwdStaffAll?' และส่งเข้ากิจการทั้งหมดแล้ว':(fwdId?' และส่งต่อแล้ว':'')));
    }
    setTimeout(function(){nav('det',docId)},900)
  }catch(e){showAlert('เกิดข้อผิดพลาด: '+e.message,'er');if(btn){btn.disabled=false;btn.innerHTML=svg('ok',13)+' บันทึกและเสร็จสิ้น'}}
}

/* แจ้งผู้รับที่เลือกไว้ตอนออกเลข — คิวกลุ่ม จนท. หรือ จนท.คนใดคนหนึ่ง (ใช้ทั้งขาเข้า/ขาออก) */
async function _notifyNumberForward(docId, docNum, note, fwdId, fwdStaffAll, lbl){
  lbl=lbl||'ขาออก';
  if(fwdStaffAll){
    try{await _notifyStaffPoolForward(docId,docNum,note,lbl);}catch(fe){console.warn('Staff-pool notify failed:',fe)}
    return;
  }
  if(!fwdId) return;
  try{
    var fwdUser=(await dg('user_directory','?id=eq.'+safeId(fwdId)))[0];
    var doc2=(await dg('documents','?id=eq.'+safeId(docId)))[0]||{};
    var fwdEmail=fwdUser?(fwdUser.contact_email||fwdUser.email):'';
    var fwdSubj='[กนค.] ส่งต่อหนังสือ'+lbl+': '+(doc2.title||'');
    var fwdBody='เรียน '+(fwdUser?fwdUser.full_name:'')+', ท่านได้รับหนังสือ'+lbl+'เลขที่ '+docNum+' เรื่อง "'+(doc2.title||'')+'" ที่ผ่านการลงนามครบถ้วนแล้ว'+(note?' หมายเหตุ: '+note:'');
    var fwdEmailStatus='skipped';
    if(fwdEmail&&!fwdEmail.includes('@gnk.student')){
      var r=await sendEmailEdge({to:fwdEmail,subject:fwdSubj,html:fwdBody,documentId:docId,recipientUserId:fwdId});
      fwdEmailStatus=r.ok?'sent':'failed';
      if(r.ok&&typeof showEmailToast==='function') showEmailToast(fwdEmail,fwdSubj);
    }
    await logNotifRow({document_id:docId,recipient_id:fwdId,recipient_email:fwdEmail||'',subject:fwdSubj,body:fwdBody,notification_type:'forward',status:fwdEmailStatus,sent_at:new Date().toISOString()});
    // LINE: ส่งต่อถึงคนที่ระบุชื่อ = ถึงคิวเขากดรับ (2026-10-04)
    try{
      if(typeof sendLineWithLog==='function') await sendLineWithLog(docId,fwdId,fwdEmail||'',fwdSubj,
        (SETT.email_prefix||'[กนค.]')+' 📥 ส่งต่อหนังสือ'+lbl+'ถึงท่าน — รอกดรับ\nเรียน '+(fwdUser?fwdUser.full_name:'')+'\nเรื่อง: '+(doc2.title||'')+'\nเลขที่: '+docNum+
        (SETT.app_url?'\n\nเข้าสู่ระบบ: '+SETT.app_url:''),'forward',null);
    }catch(le){console.warn('Forward LINE failed:',le)}
  }catch(fe){console.warn('Forward notify failed:',fe)}
}

/* แจ้ง จนท.ทุกคนเมื่อส่งเข้ากิจการทั้งหมด — อีเมล + LINE รายคน
   LINE เพิ่ม 2026-09-30 แทนข้อความกลุ่มที่ปิดไป (SETT.line_group_doc_notify) — นี่คืองานที่ จนท. ต้องกดรับจริง
   คนที่ยังไม่ผูก LINE ได้ skipped จาก send-line (ไม่ใช่ error, ไม่ถูก log) */
async function _notifyStaffPoolForward(docId, docNum, note, lbl){
  lbl=lbl||'ขาออก';
  var doc2=(await dg('documents','?id=eq.'+safeId(docId)))[0]||{};
  var staff=await dg('user_directory','?role_code=eq.ROLE-STF&is_active=eq.true&approval_status=eq.approved&select=id,full_name,email,contact_email');
  if(!Array.isArray(staff)) staff=[];
  var fwdSubj='[กนค.] ส่งเข้ากิจการทั้งหมด: '+(doc2.title||'');
  var _lnSteps=[];
  try{
    var _wf=await dg('workflow_steps','?document_id=eq.'+safeId(docId)+'&order=step_number&select=step_number,step_name,assigned_to,status');
    _lnSteps=await _lineStepsInfo(Array.isArray(_wf)?_wf:[]);
  }catch(_se){}
  for(var i=0;i<staff.length;i++){
    var u=staff[i];
    var em=u.contact_email||u.email||'';
    var body='เรียน '+u.full_name+', มีหนังสือ'+lbl+'เลขที่ '+docNum+' เรื่อง "'+(doc2.title||'')+'" ส่งเข้ากิจการนิสิตทั้งหมด'+(note?' หมายเหตุ: '+note:'')+' — ท่านหรือเจ้าหน้าที่ท่านอื่นสามารถเปิดดูไฟล์และกดรับเอกสารได้';
    try{
      var st='skipped';
      if(em&&em.indexOf('@gnk.student')<0){
        var r=await sendEmailEdge({to:em,subject:fwdSubj,html:body,documentId:docId,recipientUserId:u.id});
        st=r.ok?'sent':'failed';
        if(r.ok&&typeof showEmailToast==='function') showEmailToast(em,fwdSubj);
      }
      await logNotifRow({document_id:docId,recipient_id:u.id,recipient_email:em||'',subject:fwdSubj,body:body,notification_type:'forward',status:st,sent_at:new Date().toISOString()});
    }catch(e){console.warn('Staff pool email failed',u.id,e)}
    try{
      var _lTxt=(SETT.email_prefix||'[กนค.]')+' 📥 เอกสารเข้าคิวเจ้าหน้าที่ — รอกดรับ\n'+
        'เรียน '+u.full_name+'\nเรื่อง: '+(doc2.title||'')+'\nเลขที่: '+docNum+
        (note?'\nหมายเหตุ: '+note:'')+
        '\n\nท่านหรือเจ้าหน้าที่ท่านอื่นกดรับเอกสารได้\n'+
        (SETT.app_url?('เข้าสู่ระบบ: '+SETT.app_url):'กรุณาเข้าสู่ระบบ SAEDU Flow');
      var _lFlex=null;
      try{
        _lFlex=buildLineFlex({
          headText:'📥 เอกสารเข้าคิวเจ้าหน้าที่', headIcon:'receive',
          subj:doc2.title||'', recipName:u.full_name,
          rows:[['เลขที่',docNum],['ประเภท','หนังสือ'+lbl]],
          steps:_lnSteps,
          infoText:'ท่านหรือเจ้าหน้าที่ท่านอื่นกดรับเอกสารได้ — ผู้ที่กดรับก่อนจะเป็นผู้ถือเอกสาร',
          button:'เปิดเอกสารเพื่อกดรับ'
        });
      }catch(fe){}
      await sendLineWithLog(docId,u.id,em,fwdSubj,_lTxt,'forward',_lFlex);
    }catch(e){console.warn('Staff pool LINE failed',u.id,e)}
  }
}

