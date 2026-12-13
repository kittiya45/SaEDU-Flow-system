/* [UX] toggle dropdown "⋮" สำหรับ admin actions ใน doc detail */
function _toggleDetMore(){
  var d=$e('det-more-drop');
  if(!d) return;
  d.style.display=d.style.display==='none'?'block':'none';
  // ปิด dropdown เมื่อ click นอก
  if(d.style.display==='block'){
    setTimeout(function(){
      document.addEventListener('click',function _close(e){
        if(!document.getElementById('det-more-wrap').contains(e.target)){
          d.style.display='none';
          document.removeEventListener('click',_close,true);
        }
      },true);
    },10);
  }
}

/* ── จัดกลุ่มไฟล์แนบตามชื่อไฟล์ต้นฉบับ (ตัด tag [ลงนาม]/[ตีกลับ]/[แก้ไข] ออก) ──
   ไฟล์ล่าสุดของแต่ละชื่อ = "ฉบับปัจจุบัน" (ไฟล์ที่เซ็นใหม่ทับฉบับเก่าของไฟล์เดียวกัน)
   เวอร์ชันเก่าเห็นได้เฉพาะ admin/เจ้าหน้าที่ (_canSeeVerHist) */
function _fileBaseName(f){
  return f.file_name.replace(/^(\[(ลงนาม|ตีกลับ|แก้ไข)\]\s*)+/g,'').replace(/^(signed|reject|edited)_\d+_/,'');
}
function _isSignedFile(f){
  return f.file_name.indexOf('[ลงนาม]')>=0||f.file_path.indexOf('signed/')===0||/^signed_/.test(f.file_path||'');
}
/* ── ไฟล์ที่ย้ายไปคลังภายนอกแล้ว (supabase/46_+47_archive_to_drive) ──
   เอกสารที่จบกระบวนการ (completed/cancelled/rejected) ถูกย้ายไฟล์ออกจาก Supabase Storage
   เพื่อคืนพื้นที่ — แถวใน document_files ยังอยู่ครบทุกแถว เปลี่ยนแค่ "ไฟล์จริงอยู่ที่ไหน"
   ปุ่ม ดู/แก้ไข/โหลด ใช้ไม่ได้เพราะ file_path ไม่มีของจริงใน Storage แล้ว จึงแทนด้วยลิงก์ไปคลัง
   (เอกสารที่ยังเดินอยู่ไม่เคยถูกย้าย สคริปต์ปฏิเสธสถานะพวกนั้น — pipeline ลายเซ็นจึงไม่กระทบ)
   คลังเคยเป็น Google Drive แล้วย้ายไป OneDrive (2026-09) — ระหว่างย้ายมีทั้งสองแบบปนกันได้
   จึงอ่านชื่อผู้ให้บริการจากโดเมนของลิงก์แต่ละไฟล์ ไม่เขียนตายไว้ */
function _isArchivedFile(f){return !!(f&&f.archive_url)}
function _archiveProvider(url){
  var h='';try{h=new URL(url).hostname.toLowerCase()}catch(e){}
  if(/(^|\.)(drive|docs)\.google\.com$/.test(h))return 'Google Drive';
  if(/sharepoint\.com$/.test(h)||/(^|\.)onedrive\.live\.com$/.test(h)||h==='1drv.ms')return 'OneDrive';
  return 'คลังเอกสาร';
}
function _archivedFileActions(f){
  return '<a class="btn btn-soft xs" href="'+esc(f.archive_url)+'" target="_blank" rel="noopener noreferrer">'+svg('dn',11)+' เปิดใน '+esc(_archiveProvider(f.archive_url))+'</a>';
}
/* path ของไฟล์ฉบับลงนาม — ต้อง "ไม่ซ้ำเดิม" ทุกครั้งที่เซ็นทับ
   เดิมใช้ path คงที่ signed/{doc}/{name}.pdf แล้วอัปทับที่เดิม ทำให้ signed URL เดิม (แคชใน _furlCache
   ~55 นาที) + cache-control ของ Storage (max-age 3600) ส่งไฟล์ "ก่อนเซ็น" กลับมา
   → ผู้เซ็นคนถัดไปโหลดไบต์เก่าเข้า pdf-lib แล้วอัปทับ = ลายเซ็นคนก่อนหน้าหายถาวร
   ใส่หมายเลขรอบไว้ใน path จึงได้ URL ใหม่เสมอ ไม่มีทางโดนแคชเก่า (ไฟล์รอบก่อนถูกลบทิ้งใน doAct) */
function _signedStablePath(docId,baseName,ver){
  var safe=baseName.replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,100);
  return 'signed/'+docId+'/v'+(ver||1)+'_'+Date.now()+'_'+safe+'.pdf';
}
async function _deleteStorage(path){
  if(!path) return;
  try{
    await fetch(SU+'/storage/v1/object/documents/'+encodeURIComponent(path),{method:'DELETE',headers:{apikey:SK,Authorization:H.Authorization}});
  }catch(e){}
}
function _fileGroups(files){
  var m={},order=[];
  files.forEach(function(f){
    var k=_fileBaseName(f);
    if(!m[k]){m[k]=[];order.push(k)}
    m[k].push(f);
  });
  var cur=[],hist=[];
  order.forEach(function(k){
    // ใหม่สุดก่อน — เทียบเวลาอัปโหลดจริงเป็นหลัก (version เชื่อไม่ได้ ตัวแก้ไข PDF insert v1 เสมอ)
    var g=m[k].slice().sort(function(a,b){
      var ta=a.uploaded_at?new Date(a.uploaded_at).getTime():0, tb=b.uploaded_at?new Date(b.uploaded_at).getTime():0;
      return (tb-ta)||((b.version||1)-(a.version||1));
    });
    cur.push(g[0]);
    for(var i=1;i<g.length;i++) hist.push(g[i]);
  });
  return {cur:cur,hist:hist};
}
function _canSeeVerHist(){return ['ROLE-SYS','ROLE-STF','ROLE-DEV'].includes(CU.role_code)}
function _rCurFileRow(f,docId){
  var ft=fType(f);
  var isSigned=_isSignedFile(f);
  var isRejFile=f.file_name.indexOf('[ตีกลับ]')>=0;
  var isEditFile=f.file_name.indexOf('[แก้ไข]')>=0||f.file_name.indexOf('edited_')>=0;
  var _dispName=_fileBaseName(f);
  var _ext=(f.file_name||'').split('.').pop().toLowerCase();
  var dtStr=f.uploaded_at?new Date(f.uploaded_at).toLocaleString('th-TH',{day:'numeric',month:'short',year:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
  var h=['<div class="file-item file-item-detail">'];
  h.push('<div class="file-chip-wrap">'+fChip(f,18)+'</div>');
  h.push('<div class="file-info">');
  h.push('<div class="file-name">'+esc(_dispName)+'</div>');
  h.push('<div class="file-sub">');
  h.push('<span class="badge b-completed">v'+f.version+' ล่าสุด</span>');
  if(isSigned) h.push('<span class="badge b-signed">ลงนามแล้ว</span>');
  if(isRejFile) h.push('<span class="badge b-rejected">ตีกลับ</span>');
  if(isEditFile) h.push('<span class="badge b-pending">แก้ไข</span>');
  if(_isArchivedFile(f)) h.push('<span class="badge badge-muted" title="ย้ายไปเก็บใน '+esc(_archiveProvider(f.archive_url))+' เพื่อประหยัดพื้นที่ ประวัติและลายเซ็นยังอยู่ครบ">'+svg('folder',10)+' ในคลัง</span>');
  h.push('<span class="file-meta">'+ft.label+' · '+fsz(f.file_size)+(dtStr?' · '+dtStr:'')+'</span>');
  h.push('</div></div><div class="file-actions">');
  if(_isArchivedFile(f)){
    h.push(_archivedFileActions(f));
  }else{
    h.push('<button class="btn btn-ghost xs" data-action="openViewer" data-path="'+esc(f.file_path)+'" data-name="'+esc(_dispName)+'" data-ext="'+esc(_ext)+'">'+svg('eye',11)+' ดู</button>');
    h.push('<button class="btn btn-soft xs" data-action="openEditor" data-path="'+esc(f.file_path)+'" data-name="'+esc(_dispName)+'" data-fid="'+f.id+'" data-did="'+docId+'">'+svg('edit',11)+' แก้ไข</button>');
    h.push('<button class="btn btn-soft xs" data-action="dlFile" data-path="'+esc(f.file_path)+'" data-name="'+esc(_dispName)+'">'+svg('dn',11)+' โหลด</button>');
  }
  h.push('</div></div>');
  return h.join('');
}
function _rFilesBodyHtml(files,docId){
  if(!files.length) return '<div class="card-empty py-6"><div class="card-empty-icon">'+svg('folder',40)+'</div><div class="card-empty-text">ยังไม่มีไฟล์แนบ</div></div>';
  var fg=_fileGroups(files);
  var h=['<div class="files-list">'];
  fg.cur.forEach(function(f){h.push(_rCurFileRow(f,docId))});
  h.push('</div>');
  if(_canSeeVerHist()&&fg.hist.length){
    h.push('<button class="files-hist-toggle" data-action="showVerHist" data-id="'+docId+'">'+svg('tri',10)+' เวอร์ชันก่อนหน้า ('+fg.hist.length+')</button>');
  }
  return h.join('');
}

/* ─── DOC DETAIL ─── */
async function vDet(docId){
  var _id=safeId(docId);
  var rs=await Promise.all([
    dg('documents','?id=eq.'+_id),
    dg('document_files','?document_id=eq.'+_id+'&order=version.desc,uploaded_at.desc'),
    dg('workflow_steps','?document_id=eq.'+_id+'&order=step_number'),
    dg('document_history','?document_id=eq.'+_id+'&order=performed_at.desc&limit=50'),
    // รายชื่อผู้รับทราบ — null ได้ (ตาราง document_acks ยังไม่ถูกสร้าง) ดู docAck.js
    (typeof loadDocAcks==='function'?loadDocAcks(docId):Promise.resolve(null))
  ]);
  var doc=rs[0][0]; if(!doc) return '<div class="card-empty"><div class="card-empty-icon">'+svg('x',40)+'</div><div class="card-empty-text">ไม่พบเอกสาร</div></div>';
  var files=rs[1], wf=rs[2], hist=rs[3], acks=rs[4];
  // รวม creator เข้าใน batch user lookup แทนการ query แยก
  var _aIds=wf.filter(function(s){return s.assigned_to}).map(function(s){return s.assigned_to});
  if(doc.created_by&&_aIds.indexOf(doc.created_by)===-1) _aIds.push(doc.created_by);
  if(doc.forwarded_to_id&&_aIds.indexOf(doc.forwarded_to_id)===-1) _aIds.push(doc.forwarded_to_id);
  if(doc.final_recipient_id&&_aIds.indexOf(doc.final_recipient_id)===-1) _aIds.push(doc.final_recipient_id);
  if(doc.accepted_by&&_aIds.indexOf(doc.accepted_by)===-1) _aIds.push(doc.accepted_by);
  // ผู้ส่งคืน/ผู้ตีกลับ (รอบแก้ไข) — อาจเป็นเจ้าหน้าที่ที่ไม่อยู่ในขั้นตอนใดเลย
  if(doc.revision_by&&_aIds.indexOf(doc.revision_by)===-1) _aIds.push(doc.revision_by);
  wf.forEach(function(s){if(s.rejected_by&&_aIds.indexOf(s.rejected_by)===-1)_aIds.push(s.rejected_by)});
  (acks||[]).forEach(function(a){if(a.user_id&&_aIds.indexOf(a.user_id)===-1)_aIds.push(a.user_id)});
  var _aMap={};
  if(_aIds.length){
    // select=* — ต้องการ is_active/approval_status/expires_at ด้วย (เตือนขั้นตอนที่ผู้ลงนามทำต่อไม่ได้)
    // expires_at มีตั้งแต่ 67 — ระบุชื่อคอลัมน์ไม่ได้ เพราะ PostgREST ตอบ error ถ้ายังไม่มีคอลัมน์
    var _aus=await dg('user_directory','?id=in.('+_aIds.map(safeId).join(',')+')'+'&select=*');
    _aus.forEach(function(u){_aMap[u.id]=u})
  }
  var creator=_aMap[doc.created_by]||{full_name:'—'};
  wf.forEach(function(s){
    if(s.assigned_to&&_aMap[s.assigned_to]){
      s._assigneeName=_aMap[s.assigned_to].full_name;
      s._assigneeEmail=_aMap[s.assigned_to].contact_email||_aMap[s.assigned_to].email
    }
  })
  var _curStep=wf.filter(function(s){return s.status==='active'})[0];
  var canAct=(_curStep&&(_curStep.assigned_to===CU.id || _curStep.rejected_by===CU.id))&&doc.status==='pending';

  // ตรวจสอบว่ามีการส่งคืนแก้ไขในอดีตหรือไม่
  var hasRejectedHistory=wf.some(function(s){return s.status==='rejected'});
  // รอบแก้ไข (ตีกลับ / เจ้าหน้าที่ส่งคืน / ผู้จัดทำดึงกลับ) — null ถ้าไม่ได้อยู่ระหว่างแก้ไข
  var _rev=revisionInfo(doc,wf);

  var _fwdAcceptedEarly=hist.some(function(h){
    return h.action&&h.action.indexOf('เจ้าหน้าที่รับเอกสาร')>=0&&acceptIsCurrent(h.performed_at,doc.forwarded_at);
  });
  var _fwdPendingEarly=doc.status==='completed'&&!_fwdAcceptedEarly&&(!!doc.forwarded_to_id||!!doc.forwarded_to_staff);
  // คำนวณไว้ก่อนวาด toolbar — ใช้ทั้งที่ปุ่ม "รับเรื่อง" และที่ป้าย "รอเจ้าหน้าที่รับเอกสาร" (อย่าให้โผล่พร้อมกัน)
  var _canAcceptFwd=canAcceptFwdDoc(doc,_fwdAcceptedEarly);
  var html=['<div class="detail-toolbar">'];
  html.push('<button class="btn-back" data-action="nav" data-view="docs">'+svg('back',15)+' กลับรายการ</button>');
  html.push('<span class="detail-toolbar-status">'+(_fwdPendingEarly?sBadgeFwd(true):sBadge(doc.status))+'</span>');
  // Status banners — เก็บแยกไว้ก่อน แสดงเป็นแถบเต็มความกว้างใต้ toolbar (ไม่ปนกับปุ่ม action)
  var banners=[];
  if(doc.status==='completed'&&_fwdPendingEarly) banners.push('<div class="al al-wa"><span class="al-icon">'+svg('inbox',13)+'</span><span><strong>'+FWD_STATUS_LABEL+'</strong> — รอเจ้าหน้าที่รับเอกสาร'+
    (_canAcceptFwd?'<div style="margin-top:3px">กดปุ่ม <strong>“รับเรื่อง”</strong> ด้านบนเพื่อรับเอกสารนี้ไว้ สถานะจะเปลี่ยนเป็น <strong>รอเจ้าหน้าที่ยื่นในระบบ</strong></div>':'')+
    '</span></div>');
  else if(doc.status==='awaiting_submit'){
    // ระบุตัวคนที่ถืออยู่ — เดิม forward_accept ล้างผู้รับทิ้ง ทำให้ไม่รู้ว่าเอกสารอยู่กับใคร
    var _accUser=doc.accepted_by?_aMap[doc.accepted_by]:null;
    var _accHead=_accUser
      ?'<strong>เจ้าหน้าที่รับเอกสารแล้ว</strong> — '+esc(_accUser.full_name)+(doc.accepted_at?' รับเมื่อ '+fdTime(doc.accepted_at):'')
      :'<strong>เจ้าหน้าที่รับเอกสารแล้ว</strong>';
    banners.push('<div class="al al-ok"><span class="al-icon">'+svg('ok',13)+'</span><span>'+_accHead+
      '<div style="margin-top:3px">ขณะนี้อยู่ระหว่าง<strong>รอเจ้าหน้าที่ยื่นในระบบมหาวิทยาลัย</strong> — เมื่อยื่นเสร็จและอัปโหลดฉบับประทับกลับมา สถานะจะเป็นเสร็จสมบูรณ์</div></span></div>');
  }
  else if(doc.status==='completed') banners.push('<div class="al al-ok"><span class="al-icon">'+svg('ok',13)+'</span><span><strong>เสร็จสมบูรณ์</strong> — เอกสารดำเนินการครบแล้ว</span></div>');
  if(doc.status==='cancelled'){
    var _cxH=hist.filter(function(h){return h.action==='ยกเลิกเอกสาร'})[0];
    var _cxWhen=_cxH&&_cxH.performed_at?(' · '+fdTime(_cxH.performed_at)):'';
    var _cxNote=_cxH&&_cxH.note?('<div style="margin-top:3px">เหตุผล: "'+esc(_cxH.note)+'"</div>'):'';
    banners.push('<div class="al al-wa"><span class="al-icon">'+svg('x',13)+'</span><span><strong>เอกสารนี้ถูกยกเลิกแล้ว</strong>'+_cxWhen+
      '<div style="margin-top:3px">ประวัติการลงนามและเลขหนังสือถูกเก็บไว้เป็นหลักฐาน (เลขไม่ถูกนำไปใช้ซ้ำ) · หากต้องการนำกลับมาใช้ ให้ผู้ดูแลระบบเปลี่ยนสถานะกลับเป็น "ร่างเอกสาร"</div>'+_cxNote+'</span></div>');
  }
  var _canNum=doc.status==='numbering'&&(doc.created_by===CU.id||['ROLE-SYS','ROLE-STF'].includes(CU.role_code));
  // เลขหนังสือออกไปแล้วก่อนถูกส่งคืน → ประทับเลขเดิมลงฉบับแก้ไข ไม่ออกเลขใหม่ (ดู showNumModal)
  var _reNum=doc.status==='numbering'&&doc.doc_type==='outgoing'&&isIssuedDocNum(doc);
  if(_reNum) banners.push('<div class="al al-wa"><span class="al-icon">'+svg('pen',13)+'</span><span>'+(_canNum
    ?'<strong>ฉบับแก้ไขพร้อมประทับเลขเดิม</strong> — กด “ประทับเลขเดิม” ด้านบนเพื่อประทับเลขที่ '+esc(doc.doc_number)+' ลงฉบับแก้ไข แล้วส่งเข้าคิวเจ้าหน้าที่อีกครั้ง'
    :'<strong>รอผู้จัดทำประทับเลขเดิม</strong> ('+esc(doc.doc_number)+') ลงฉบับแก้ไข')+'</span></div>');
  else if(doc.status==='numbering'&&doc.doc_type==='incoming') banners.push('<div class="al al-wa"><span class="al-icon">'+svg('pen',13)+'</span><span>'+(_canNum?'<strong>หนังสือขาเข้ารอลงทะเบียนรับ</strong> กดปุ่ม “ลงทะเบียนรับ” ด้านบนเพื่อออกเลขรับและประทับตรารับ':'<strong>รอลงทะเบียนรับ</strong>')+'</span></div>');
  else if(doc.status==='numbering'){
    banners.push('<div class="al al-wa"><span class="al-icon">'+svg('pen',13)+'</span><span>'+(_canNum?'<strong>ลายเซ็นครบทุกขั้นตอนแล้ว</strong> กดปุ่ม “ออกเลขหนังสือ” ด้านบนเพื่อกำหนดเลขที่และวันที่':'<strong>รอผู้จัดทำออกเลขที่หนังสือ</strong> เอกสารผ่านการลงนามครบแล้ว')+'</span></div>');
    // หนังสือขาออก: บอกล่วงหน้าว่าออกเลขได้ช่วงไหน (คิดจากเวลาเครื่อง — หน้าออกเลขเช็คกับเวลาเซิร์ฟเวอร์อีกครั้ง)
    if(_canNum&&doc.doc_type==='outgoing') banners.push(rNumIssueNote(numIssueInfo()));
  }
  // แผงรอบแก้ไข — ผู้จัดทำเห็นขั้นตอนที่ต้องทำ คนอื่นเห็นว่าเอกสารอยู่ระหว่างแก้ไข
  if(_rev) banners.unshift(_rRevisionPanel(doc,_rev,wf,files,hist,_aMap));
  // ฉบับแก้ไขถึงคิวผู้ลงนาม — บอกว่าแก้อะไร (ข้อความจากผู้จัดทำตอนส่งฉบับแก้ไข)
  if(canAct){
    var _lastTurn=hist.filter(function(h){return h.action==='อนุมัติ / ลงนาม'||(h.action||'').indexOf('ส่งใหม่อีกครั้ง')===0})[0];
    if(_lastTurn&&_lastTurn.action==='ส่งใหม่อีกครั้ง (ฉบับแก้ไข)'){
      banners.push('<div class="al al-in"><span class="al-icon">'+svg('edit',13)+'</span><span><strong>ฉบับแก้ไข</strong> — ผู้จัดทำแก้ไขแล้วส่งกลับเมื่อ '+fdTime(_lastTurn.performed_at)+
        (_lastTurn.note?'<div style="margin-top:3px">'+esc(_lastTurn.note)+'</div>':'')+'</span></div>');
    }
  }
  // Banner: cascade — แสดงเมื่อ step ที่ active ถูก re-activate เพราะ step ถัดไปตีกลับ
  var _curActWf=wf.filter(function(s){return s.status==='active'})[0];
  var _nextRejWf=_curActWf?wf.find(function(s){return s.step_number>_curActWf.step_number&&s.status==='rejected'}):null;
  if(_nextRejWf&&doc.status==='pending'){
    var _rejReason=_nextRejWf.revision_section?(' — <span class="font-semibold text-[#DC2626]">'+esc(_nextRejWf.revision_section)+'</span>'):'';
    var _rejNote=_nextRejWf.note?(' "<em>'+esc(_nextRejWf.note)+'</em>"'):'';
    banners.push('<div class="al al-wa"><span class="al-icon">'+svg('undo',13)+'</span><span>ส่งคืนมาจากขั้นตอน: <strong>'+esc(_nextRejWf.step_name)+'</strong>'+_rejReason+_rejNote+' · กรุณาดำเนินการภายใน <strong>'+(SETT.sla_cascade_days||3)+' วัน</strong></span></div>');
  } else if(hasRejectedHistory && doc.status==='pending') {
    banners.push('<div class="al al-wa"><span class="al-icon">'+svg('undo',13)+'</span><span>เอกสารที่แก้ไขแล้วหลังการส่งคืน - รอการอนุมัติตามขั้นตอน</span></div>');
  }
  /* Banner: เอกสารค้างที่ขั้นตอนเดิมนานผิดปกติ
     ให้ทุกคนที่เปิดเอกสารเห็นตรงกันว่าติดอยู่ที่ใครและมากี่วัน โดยไม่ต้องไล่ไทม์ไลน์ทีละขั้น
     นับจากเวลาที่ขั้นก่อนหน้าอนุมัติ (stepStallInfo ใน utils.js) */
  if(doc.status==='pending'){
    var _stall=stepStallInfo(wf,doc);
    if(_stall&&(_stall.late||_stall.days>=3)){
      var _stallWho=_stall.step._assigneeName?esc(_stall.step._assigneeName):'ผู้รับผิดชอบขั้นตอน';
      var _stallDdl=_stall.deadline?_stall.deadline.toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'2-digit'}):'';
      banners.push('<div class="al '+(_stall.late?'al-er':'al-wa')+'"><span class="al-icon">'+svg('clock',13)+'</span><span>'+
        (_stall.late?'<strong>เกินกำหนดลงนามแล้ว</strong> — ':'')+
        'เอกสารค้างอยู่ที่ <strong>'+esc(_stall.step.step_name||'ขั้นตอนปัจจุบัน')+'</strong>'+
        (_stall.step._assigneeName?' · <strong>'+_stallWho+'</strong>':'')+
        ' มา <strong>'+_stall.days+' วันทำการ</strong>'+
        (_stallDdl?' (ครบกำหนด '+_stallDdl+')':'')+
        '</span></div>');
    }
  }
  // Banner: SLA countdown เมื่อเอกสารถูกส่งคืนถึงผู้จัดทำ (status=rejected)
  if(doc.status==='rejected'){
    var _lastRejH=hist.filter(function(h){return h.action&&(h.action.indexOf('ส่งคืน')>=0||h.action.indexOf('ตีกลับ')>=0)})[0];
    if(_lastRejH&&_lastRejH.performed_at){
      var _slaDays2=SETT.sla_cascade_days||3;
      var _rejTs=new Date(_lastRejH.performed_at);
      var _slaTs=addWorkingDays(_rejTs,_slaDays2);
      _slaTs.setHours(23,59,0,0);
      var _slaIsLate=new Date()>_slaTs;
      var _slaStr=_slaTs.toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'2-digit'});
      var _wdLeft=workingDaysLeft(_slaTs);
      var _wdLabel=_slaIsLate?'<strong class="text-[#DC2626]">เกินกำหนดแก้ไขแล้ว!</strong> ครบกำหนด: '+_slaStr:
        (_wdLeft<=1?'<strong class="text-[#DC2626]">วันสุดท้ายแล้ว!</strong> ครบกำหนด: '+_slaStr:
        'กรุณาแก้ไขและส่งใหม่ภายใน <strong>'+_slaStr+'</strong> เหลืออีก '+_wdLeft+' วันทำการ (SLA '+_slaDays2+' วันทำการ)');
      banners.push('<div class="al '+(_slaIsLate?'al-er':_wdLeft<=1?'al-er':'al-wa')+'"><span class="al-icon">'+svg('clock',13)+'</span><span>'+_wdLabel+'</span></div>');
    }
  }
  /* [UX] จัดกลุ่ม action buttons:
     - Primary actions: อนุมัติ, ส่งคืน, ออกเลข, ส่งใหม่
     - Secondary actions: แก้ไข, อัปโหลด, ส่งต่อ, Export
     - Destructive actions: ลบ, เปลี่ยนสถานะ — ซ่อนใน dropdown ⋮ (admin เท่านั้น) */
  html.push('<div class="detail-toolbar-actions">');
  // Primary — action ที่ user ต้องทำตอนนี้
  if(canAct){
    html.push('<button class="btn btn-success sm" data-action="showActModal" data-act="approve" data-id="'+docId+'">'+svg('ok',13)+' อนุมัติ / ลงนาม</button>');
    html.push('<button class="btn btn-danger-line sm" data-action="showActModal" data-act="reject" data-id="'+docId+'">'+svg('x',13)+' ส่งคืนแก้ไข</button>');
  }
  if(_canNum){
    html.push('<button class="btn btn-primary sm" data-action="showNumModal" data-id="'+docId+'">'+svg('pen',13)+(doc.doc_type==='incoming'?' ลงทะเบียนรับ':_reNum?' ประทับเลขเดิม':' ออกเลขหนังสือ')+'</button>');
  }
  if(_rev&&doc.created_by===CU.id&&wf.length>0){
    // รอบแก้ไข — เลือกได้ว่าจะกลับไปที่ผู้ส่งคืนหรือให้ลงนามใหม่ทั้งหมด (showResubmitModal)
    html.push('<button class="btn btn-primary sm" data-action="showResubmitModal" data-id="'+docId+'">'+svg('up',13)+' ส่งฉบับแก้ไข</button>');
  } else if(doc.status==='rejected'&&doc.created_by===CU.id){
    html.push('<button class="btn btn-primary sm" data-action="doReSubmit" data-id="'+docId+'">'+svg('up',13)+' ส่งใหม่อีกครั้ง</button>');
  } else if(doc.status==='draft'&&doc.created_by===CU.id&&wf.length>0){
    html.push('<button class="btn btn-primary sm" data-action="doReSubmit" data-id="'+docId+'">'+svg('up',13)+' ส่งเข้าระบบอีกครั้ง</button>');
  }
  // ผู้จัดทำดึงกลับมาแก้ไขได้ระหว่างลงนาม รอออกเลข และออกเลขแล้วแต่เจ้าหน้าที่ยังไม่รับ (canRecallDoc)
  if(canRecallDoc(doc,wf,_fwdAcceptedEarly)){
    html.push('<button class="btn btn-soft sm" data-action="doRecall" data-id="'+docId+'">'+svg('undo',13)+' ดึงกลับมาแก้ไข</button>');
  }
  // เจ้าหน้าที่ส่งคืนแก้ไขได้แม้กดรับเรื่องไปแล้ว (ระหว่างรอยื่นในระบบมหาวิทยาลัย)
  if(canStaffReturnDoc(doc)){
    html.push('<button class="btn btn-danger-line sm" data-action="showDeclineFwdModal" data-id="'+docId+'">'+svg('undo',13)+' ส่งคืนแก้ไข</button>');
  }
  // Secondary
  if(CAN.up(CU.role_code)&&doc.status!=='cancelled'){
    // แจ้งผู้จัดทำซ้ำได้ — สำหรับเอกสารที่ จนท. รับไปแล้วแต่ผู้จัดทำยังไม่เคยได้รับแจ้ง
    if(doc.status==='awaiting_submit'&&canAcceptDoc(doc)){
      html.push('<button class="btn btn-soft sm" data-action="notifyAccepted" data-id="'+docId+'">'+svg('bell',13)+' แจ้งผู้จัดทำ</button>');
    }
    var _upLbl=doc.status==='awaiting_submit'?'อัปโหลดฉบับประทับ':'อัปโหลด';
    html.push('<button class="btn '+(doc.status==='awaiting_submit'?'btn-primary':'btn-soft')+' sm" data-action="detUp">'+svg('up',13)+' '+_upLbl+'</button>');
    html.push('<input type="file" id="dup" class="hidden" multiple accept=".pdf,.doc,.docx,.png,.jpg">');
  }
  if(CAN.ed(CU.role_code)&&(doc.status==='draft'||(doc.status==='rejected'&&doc.created_by===CU.id))){
    html.push('<button class="btn btn-soft sm" data-action="nav" data-view="edit" data-id="'+docId+'">'+svg('edit',13)+' แก้ไข</button>');
  }
  if(doc.status==='completed'){
    var _fwdPending=_fwdPendingEarly;
    var _holdsDoc=doc.forwarded_to_staff?_canActStaffPool():(doc.forwarded_to_id?doc.forwarded_to_id===CU.id:doc.created_by===CU.id);
    var _canFwd=(!_fwdPending)&&(_holdsDoc||['ROLE-SYS','ROLE-STF'].includes(CU.role_code));
    if(_canFwd){
      html.push('<button class="btn btn-soft sm" data-action="showFwdModal" data-id="'+docId+'">'+svg('sign',13)+' ส่งต่อ</button>');
    } else if(_fwdPending&&!_canAcceptFwd){
      // คนที่กดรับได้จะเห็นปุ่ม "รับเรื่อง" แทน — ไม่ต้องบอกให้รอ จนท. ทั้งที่ตัวเองคือ จนท.
      html.push('<span style="font-size:12px;color:#D97706;display:flex;align-items:center;gap:4px">'+svg('clock',13)+' '+(doc.forwarded_to_staff?'รอเจ้าหน้าที่กิจการรับเอกสาร (คิวกลุ่ม)':'รอเจ้าหน้าที่รับเอกสาร')+'</span>');
    }
  }
  // Accept / Decline — คนที่ถูกส่งต่อ หรือ จนท./แอดมิน (คิวกลุ่ม + รับแทนเมื่อผู้รับที่ระบุกดเองไม่ได้)
  // ผู้จัดทำกดรับเอกสารของตัวเองไม่ได้ (canAcceptDoc) — ต้องผ่านมือ จนท.จริงเสมอ
  if(_canAcceptFwd){
    html.push('<button class="btn btn-success sm" data-action="acceptFwd" data-id="'+docId+'">'+svg('ok',13)+' รับเรื่อง</button>');
    html.push('<button class="btn btn-danger sm" data-action="showDeclineFwdModal" data-id="'+docId+'">'+svg('x',13)+' ไม่อนุมัติ / ส่งคืน</button>');
  }
  html.push('<button class="btn btn-soft sm" data-action="exportDocPDF" data-id="'+docId+'">'+svg('pdf_ico',13)+' PDF</button>');
  // ยกเลิกเอกสาร — ผู้จัดทำ/จนท./แอดมิน ทำได้ก่อนออกเลขหนังสือจริง (ดู canCancelDoc ใน utils.js)
  if(canCancelDoc(doc)){
    html.push('<button class="btn btn-soft sm" data-action="showCancelDocModal" data-id="'+docId+'" style="color:#B91C1C">'+svg('x',13)+' ยกเลิกเอกสาร</button>');
  }
  // Destructive — ซ่อนใน ⋮ dropdown สำหรับ admin เท่านั้น
  if(CU.role_code==='ROLE-SYS'){
    html.push(
      '<div style="position:relative;display:inline-block" id="det-more-wrap">'+
      '<button class="btn btn-soft sm" onclick="_toggleDetMore()" title="เพิ่มเติม">'+svg('dots',14)+'</button>'+
      '<div id="det-more-drop" style="display:none;position:absolute;right:0;top:100%;margin-top:4px;background:#fff;border:1px solid #EBEBEB;border-radius:10px;box-shadow:0 8px 24px rgba(0,0,0,.12);min-width:160px;z-index:200;overflow:hidden">'+
        '<button class="am-item" data-action="admChgStatus" data-id="'+docId+'">'+svg('refresh',13)+' เปลี่ยนสถานะ</button>'+
        '<div class="am-divider"></div>'+
        '<button class="am-item am-danger" data-action="admDelDoc" data-id="'+docId+'">'+svg('trash',13)+' ลบเอกสาร</button>'+
      '</div></div>'
    );
  }
  html.push('</div></div>');
  if(banners.length) html.push('<div class="detail-banners">'+banners.join('')+'</div>');
  html.push('<div id="dal"></div>');
  html.push('<div class="two-col"><div>');

  // Info
  var _ico=function(i,bg,cl){return '<div style="width:26px;height:26px;border-radius:7px;background:'+bg+';display:flex;align-items:center;justify-content:center;color:'+cl+'">'+svg(i,13)+'</div>'};
  html.push('<div class="card"><div class="card-head">'+_ico('doc','#FFF3EE','#E83A00')+'<span class="card-head-title">ข้อมูลเอกสาร</span></div><div class="card-body">');
  /* ผู้ส่ง/ผู้รับอ่านผ่าน docFacets — สองประเภทเก็บคนละความหมายในคอลัมน์เดียวกัน (ดู utils.js)
     ขาออก: addressed_to คือ "ตำแหน่ง / สังกัด" ของผู้ส่งตามฟอร์ม ไม่ใช่ผู้รับ — เดิมขึ้นป้าย "เรียน (ถึง)" ผิด */
  var _fc=docFacets(doc), _isInc=doc.doc_type==='incoming'; /* สลับ 2026-07-22 */
  var _party1=_isInc?['ส่งถึงตำแหน่ง',_fc.recipient]:['ผู้ส่งเอกสาร',_fc.senderName];
  var _party2=_isInc?['สังกัด / ชมรม',_fc.senderUnit]:['ตำแหน่ง / สังกัด',_fc.senderUnit];
  // หัวเรื่อง + เลขที่เอกสาร
  html.push('<div class="detail-head"><span class="detail-title">'+esc(doc.title)+'</span><span class="detail-num">'+esc(doc.doc_number||'—')+'</span></div>');
  var _scell=function(label,val){return '<div class="stat-cell"><span class="stat-label">'+label+'</span><span class="stat-value">'+val+'</span></div>'};
  // โซน 1: ผู้รับ/ผู้ส่ง — พื้นอ่อน 2 คอลัมน์เท่ากัน
  html.push('<div class="detail-parties">');
  html.push(_scell(_party1[0],_party1[1]?'<span class="detail-val-accent">'+esc(_party1[1])+'</span>':'<span class="detail-val-muted">—</span>'));
  html.push(_scell(_party2[0],_party2[1]?'<span class="detail-val">'+esc(_party2[1])+'</span>':'<span class="detail-val-muted">—</span>'));
  html.push('</div>');
  // โซน 2: เมตาดาต้า — grid 3 คอลัมน์
  html.push('<div class="detail-fields">');
  [['ประเภท',tBadge(doc.doc_type)],
   ['ประเภทหนังสือ',_fc.letterType?'<span class="detail-val">'+esc(_fc.letterType)+'</span>':'<span class="detail-val-muted">—</span>'],
   ['โครงการ / กิจกรรม',_fc.project?'<span class="detail-val">'+esc(_fc.project)+'</span>':'<span class="detail-val-muted">—</span>'],
   ['ความเร่งด่วน',uBadge(doc.urgency)+
     (['ROLE-STF','ROLE-SYS'].includes(CU.role_code)?'<button class="btn btn-soft xs" data-action="showChgUrgency" data-id="'+docId+'" title="แก้ไขความเร่งด่วน">'+svg('edit',11)+'</button>':'')],
   ['วันที่เอกสาร','<span class="detail-val">'+fd(doc.doc_date)+'</span>'],
   ['กำหนดเสร็จ','<span class="detail-val-warn">'+fd(doc.due_date)+(doc.deadline_datetime?' '+new Date(doc.deadline_datetime).toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'}):'')+'</span>'],
   ['ผู้จัดทำ','<span class="detail-val">'+esc(creator.full_name)+'</span>'],
   ['ผู้รับเอกสารเสร็จสิ้น',doc.final_recipient_id&&_aMap[doc.final_recipient_id]?'<span class="detail-val">'+esc(_aMap[doc.final_recipient_id].full_name)+'</span>':'<span class="detail-val-muted">ผู้จัดทำ (ค่าเริ่มต้น)</span>']
  ].concat(
   // "ที่" ของหนังสือต้นทาง — แสดงเมื่อกรอกไว้ หรือเป็นหนังสือขาเข้า (ควรมีแต่ยังว่าง)
   (doc.received_number||doc.doc_type==='incoming')
     ? [['ที่ (หนังสือต้นทาง)',doc.received_number
          ?'<span class="detail-val mono">'+esc(doc.received_number)+'</span>'+(doc.received_date?'<div style="font-size:11px;color:#a89e99;margin-top:2px">ลงวันที่ '+fd(doc.received_date)+'</div>':'')
          :'<span class="detail-val-muted">— ยังไม่ได้บันทึก —</span>']]
     : []
  ).concat(
   // เจ้าหน้าที่ที่กดรับเอกสาร — แสดงเฉพาะเมื่อรับแล้ว (awaiting_submit / completed)
   doc.accepted_by&&_aMap[doc.accepted_by]
     ? [['เจ้าหน้าที่ผู้รับเอกสาร','<span class="detail-val">'+esc(_aMap[doc.accepted_by].full_name)+'</span>'+(doc.accepted_at?'<div style="font-size:11px;color:#a89e99;margin-top:2px">'+fdTime(doc.accepted_at)+'</div>':'')]]
     : []
  ).forEach(function(r){html.push(_scell(r[0],r[1]))});
  html.push('</div>');
  // โซน 3: รายละเอียดเพิ่มเติม — ข้อความยาว แยกเป็นบล็อกอ่านง่าย line-height สูง
  // description ของทั้งสองประเภทคือ "ประเภทหนังสือ" หรือ "โครงการ" ซึ่งแสดงในช่องด้านบนแล้ว — กล่องนี้เหลือไว้เฉพาะข้อความที่ยังไม่ถูกแสดง
  var _descRaw=normText(doc.description);
  var _descBoxText=(_descRaw&&_descRaw!==_fc.project&&_fc.letterType.indexOf(_descRaw)!==0)?_descRaw:'';
  if(_descBoxText) html.push('<div class="detail-desc"><div class="detail-desc-label">'+svg('doc',13)+' รายละเอียดเพิ่มเติม</div><div class="detail-desc-text">'+esc(_descBoxText)+'</div></div>');
  // Show forwarded_to / staff-pool info
  if(doc.status==='completed'&&doc.forwarded_to_staff&&_fwdPendingEarly){
    html.push('<div class="al al-wa detail-fwd"><span class="al-icon">'+svg('inbox',15)+'</span><div style="line-height:1.65"><strong>ส่งเข้ากิจการทั้งหมด</strong> — เจ้าหน้าที่กิจการนิสิตทุกคนเปิดดูไฟล์ได้ คนใดคนหนึ่งกดรับได้'+(doc.forwarded_at?'<div style="font-size:11px;margin-top:4px;opacity:.85">เมื่อ '+new Date(doc.forwarded_at).toLocaleString('th-TH',{dateStyle:'medium',timeStyle:'short'})+'</div>':'')+'</div></div>');
  } else if(doc.forwarded_to_id&&doc.status==='completed'){
    var _fwdUser=_aMap[doc.forwarded_to_id];
    if(_fwdUser) html.push('<div class="al al-ok detail-fwd"><span class="al-icon">'+svg('sign',15)+'</span><div style="line-height:1.65"><strong>ส่งเอกสารถึง: '+esc(_fwdUser.full_name)+'</strong>'+(doc.forwarded_at?'<div style="font-size:11px;margin-top:4px;opacity:.85">เมื่อ '+new Date(doc.forwarded_at).toLocaleString('th-TH',{dateStyle:'medium',timeStyle:'short'})+'</div>':'')+'</div></div>')
  }
  html.push('</div></div>');

  // Files — หัวการ์ดเหลือแค่ "ไฟล์แนบ" (ไม่ใส่ปุ่มฉบับเซ็น/ตัวนับเวอร์ชัน — กันสับสน)
  // เวอร์ชันเก่าที่ถูกทับเห็นได้เฉพาะ admin/เจ้าหน้าที่ (ดู _fileGroups/_canSeeVerHist ด้านบน)
  html.push('<div class="card files-card"><div class="card-head files-card-head">'+_ico('folder','#FFF3EE','#E83A00')+'<span class="card-head-title">ไฟล์แนบ</span></div>');
  html.push('<div class="card-body" id="dfiles">'+_rFilesBodyHtml(files,docId)+'</div></div>');

  // Notification log card — admin only
  if(CU.role_code==='ROLE-SYS'){
    html.push('<div class="card"><div class="card-head">'+_ico('bell','#FFF3EE','#E83A00')+'<span class="card-head-title">บันทึกการแจ้งเตือนอีเมล</span></div><div class="card-body" id="d-notif-list">');
    html.push('<div class="al al-in text-xs"><span class="al-icon">'+svg('info',13)+'</span><span>ระบบส่งอีเมลแจ้งเตือนอัตโนมัติเมื่อมีการเปลี่ยนขั้นตอน</span></div>');
    html.push('<div id="notif-loading" class="text-[#a89e99] text-[13px]">กำลังโหลด...</div>');
    html.push('</div></div>');
  }
  html.push('</div>');

  // Right: Workflow
  html.push('<div><div class="card"><div class="card-head">'+_ico('ok','#FFF3EE','#E83A00')+'<span class="card-head-title">ติดตามสถานะงาน</span><span class="ml-auto text-[11px] text-[#a89e99]">'+wf.filter(function(s){return s.status==="done"}).length+'/'+wf.length+' ขั้นตอน</span></div><div class="card-body">');
  if(wf.length){
    html.push('<div class="timeline">');
    wf.forEach(function(s,i){
      var done=s.status==='done', act=s.status==='active', rej=s.status==='rejected', cxl=s.status==='cancelled', last=i===wf.length-1;
      html.push('<div class="tl-item'+(!done&&!act&&!rej?' tl-item-wait':'')+'" style="--i:'+i+'">');
      html.push('<div class="tl-spine"><div class="tl-dot '+(done?'tl-dot-done':act?'tl-dot-active':rej?'tl-dot-rejected':'tl-dot-wait')+'">'+(done?svg('ok',11):rej?svg('x',11):i+1)+'</div>'+(!last?'<div class="tl-line '+(done?'tl-line-done':'tl-line-wait')+'"></div>':'')+'</div>');
      html.push('<div class="tl-body"><div class="tl-title '+(act?'text-[#E83A00]':rej?'text-[#DC2626]':'')+'">'+esc(s.step_name)+'</div>');
      html.push('<div class="tl-sub">'+(RTH[s.role_required]||s.role_required)+(s._assigneeName?' · <strong>'+esc(s._assigneeName)+'</strong>':'')+'</div>');
      /* ผู้ลงนามที่ทำต่อไม่ได้ (ลบบัญชี/ปิดบัญชี/หมดอายุ) — เดิมไม่มีอะไรบอก เอกสารค้างเงียบ ๆ */
      if((s.status==='pending'||s.status==='active')&&s.step_number>1&&REASSIGN_DOC_ST.indexOf(doc.status)>=0){
        var _uwhy=s.assigned_to?dirUnusableWhy(_aMap[s.assigned_to]):'ไม่มีผู้รับผิดชอบ';
        if(_uwhy) html.push('<div class="tl-note text-[#B91C1C]">'+svg('warn',11)+' '+esc(_uwhy)+' — เอกสารจะค้างที่ขั้นตอนนี้'+(_canReassignSteps()?'':' กรุณาแจ้งเจ้าหน้าที่ให้เปลี่ยนผู้ลงนาม')+'</div>');
        if(_canReassignStep(doc,s)) html.push('<button class="btn btn-soft sm" style="margin-top:6px" data-action="showReassignStep" data-id="'+s.id+'">'+svg('users',12)+' เปลี่ยนผู้ลงนาม</button>');
      }
      if(s.action_at){
        var _adt=new Date(s.action_at);
        var _adtStr=_adt.toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'2-digit'})+' '+_adt.toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'});
        html.push('<div class="tl-time '+(done?'text-[#16A34A]':'text-[#DC2626]')+'">'+(done?svg('ok',11)+' เสร็จสิ้น':svg('x',11)+' ส่งคืน')+' · '+_adtStr+'</div>');
      }
      if(act){
        var _ddl=s.deadline_datetime?new Date(s.deadline_datetime):null;
        var _late=_ddl&&(new Date())>_ddl;
        var _ddlStr=_ddl?(_ddl.toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'2-digit'})+' '+_ddl.toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'})):'';
        html.push('<div class="tl-time '+(_late?'text-[#DC2626] font-semibold':'text-[#D97706]')+'">'+svg('clock',12)+' '+(_late?'เกินกำหนดแล้ว':'กำลังดำเนินการ')+(_ddlStr?' · ครบกำหนด '+_ddlStr:'')+'</div>');
        if(!_ddlStr) html.push('<div class="tl-time text-[#a89e99]">กำหนด '+s.deadline_days+' วัน</div>');
      }
      if(cxl) html.push('<div class="tl-time text-[#a89e99]">'+svg('x',11)+' ยกเลิก — ไม่ต้องดำเนินการ</div>');
      if(s.revision_section) html.push('<div class="tl-note text-[#DC2626]">ส่วนที่ต้องแก้ไข: <strong>'+esc(s.revision_section)+'</strong></div>');
      if(s.note) html.push('<div class="tl-note">"'+esc(s.note)+'"</div>');
      html.push('</div></div>');
    });
    html.push('</div>')
  } else {
    html.push('<div class="card-empty py-6"><div class="card-empty-icon">'+svg('doc',40)+'</div><div class="card-empty-text">ยังไม่ได้กำหนดขั้นตอน</div></div>')
  }
  html.push('</div></div>');

  // การรับทราบ (หนังสือขาเข้า) — ว่างเปล่าเมื่อยังไม่ได้รันสคริปต์ SQL หรือไม่เกี่ยวข้อง
  if(typeof _rAckCard==='function') html.push(_rAckCard(docId,doc,acks,_aMap));

  // History — right column, below workflow
  var _histIcon=function(action){
    var a=action||'';
    if(a.indexOf('ยกเลิกเอกสาร')>=0)                    return {ic:'x',   bg:'#F5F3F0',cl:'#8c8279'};
    if(a.indexOf('ดึงเอกสารกลับ')>=0)                   return {ic:'undo',bg:'#FEF3C7',cl:'#D97706'};
    if(a.indexOf('เลขหนังสือเดิม')>=0)                  return {ic:'pen', bg:'#FFF3EE',cl:'#E83A00'};
    if(a.indexOf('ฉบับแก้ไข')>=0&&a.indexOf('ฝังลายเซ็น')<0) return {ic:'up',bg:'#DBEAFE',cl:'#2563EB'};
    if(a.indexOf('ยืนยัน')>=0)                          return {ic:'ok',  bg:'#D1FAE5',cl:'#16A34A'};
    if(a.indexOf('อนุมัติ')>=0||a.indexOf('ลงนาม')>=0) return {ic:'ok',  bg:'#D1FAE5',cl:'#16A34A'};
    if(a.indexOf('ออกเลขหนังสือ')>=0)                   return {ic:'pen', bg:'#FFF3EE',cl:'#E83A00'};
    if(a.indexOf('ส่งคืน')>=0)                          return {ic:'x',   bg:'#FEE2E2',cl:'#DC2626'};
    if(a.indexOf('ส่งใหม่')>=0||a.indexOf('ส่งอีกครั้ง')>=0) return {ic:'undo',bg:'#DBEAFE',cl:'#2563EB'};
    if(a.indexOf('ฉบับประทับ')>=0||a.indexOf('อัปโหลด')>=0) return {ic:'up',  bg:'#EDE9FE',cl:'#7C3AED'};
    if(a.indexOf('ฝังลายเซ็น')>=0)                      return {ic:'pen', bg:'#D1FAE5',cl:'#16A34A'};
    if(a.indexOf('แก้ไข')>=0)                           return {ic:'edit',bg:'#FEF3C7',cl:'#D97706'};
    if(a.indexOf('ส่งต่อ')>=0)                          return {ic:'sign',bg:'#FFF3EE',cl:'#E83A00'};
    if(a.indexOf('เปิดดู')>=0)                          return {ic:'eye', bg:'#EFF6FF',cl:'#2563EB'};
    if(a.indexOf('สร้าง')>=0||a.indexOf('ส่งเอกสาร')>=0) return {ic:'doc',bg:'#FFF3EE',cl:'#E83A00'};
    return {ic:'doc',bg:'#F5F5F5',cl:'#6b6560'};
  };
  html.push('<div class="card"><div class="card-head">'+_ico('cal','#FFF3EE','#E83A00')+'<span class="card-head-title">ประวัติการดำเนินการ</span></div><div class="card-body">');
  /* ประวัติละเอียด = ROLE-SYS / ROLE-DEV เท่านั้น
     คนอื่นเห็นเฉพาะขั้นสำคัญ (สร้าง/อนุมัติ/ส่งคืน/ออกเลข/ส่งต่อ/รับเอกสาร) ไม่โชว์ note ยกเว้นตอนส่งคืน */
  var _histFullDetail=['ROLE-SYS','ROLE-DEV'].includes(CU.role_code);
  var _hidePrefix=['เปิดดูไฟล์','เปลี่ยนสถานะ (Admin)'];
  var _dispHist=hist.filter(function(h){return !(h.action&&_hidePrefix.some(function(p){return h.action.indexOf(p)===0}))});
  if(!_histFullDetail){
    var _keepKw=['สร้างเอกสาร','ส่งเอกสาร','อนุมัติ','ลงนาม','ส่งคืน','ส่งใหม่','ส่งอีกครั้ง','ออกเลข','ดึงเอกสารกลับ','ยกเลิกเอกสาร','เจ้าหน้าที่รับ','ส่งต่อ','ส่งเข้ากิจการ','ไม่อนุมัติ','ฉบับประทับ','เสร็จสมบูรณ์','ฉบับแก้ไข'];
    _dispHist=_dispHist.filter(function(h){
      var a=h.action||'';
      return _keepKw.some(function(k){return a.indexOf(k)>=0});
    });
  }
  if(_dispHist.length){
    _dispHist.forEach(function(h,hi){
      var _hi=_histIcon(h.action);
      var _showNote=h.note&&(_histFullDetail||(h.action&&(h.action.indexOf('ส่งคืน')>=0||h.action.indexOf('ไม่อนุมัติ')>=0||h.action.indexOf('ยกเลิกเอกสาร')>=0||h.action.indexOf('ฉบับแก้ไข')>=0)));
      /* hist เรียง performed_at.desc — แถวแรกคือเหตุการณ์ล่าสุด */
      html.push('<div class="htl-item'+(hi===0?' htl-item-latest':'')+'" style="--i:'+hi+'">');
      html.push('<div class="htl-ic" style="background:'+_hi.cl+'">'+svg(_hi.ic,15)+'</div>');
      html.push('<div class="htl-body"><div class="htl-action">'+esc(h.action)+'</div>');
      if(_showNote) html.push('<div class="htl-note">"'+esc(h.note)+'"</div>');
      html.push('<div class="htl-time">'+fdTime(h.performed_at)+'</div></div></div>');
    })
  } else {
    html.push('<p class="text-[#a89e99] text-[13px]">ยังไม่มีประวัติการดำเนินการ</p>')
  }
  html.push('</div></div>');

  html.push('</div></div>');

  setTimeout(function(){
    var dup=$e('dup');
    if(dup) dup.onchange=function(){detUp(Array.from(dup.files),docId)};
    var rup=$e('rev-up');
    if(rup) rup.onchange=function(){var f=rup.files&&rup.files[0];rup.value='';if(f)doRevUpload(docId,f)};
    if(CU.role_code==='ROLE-SYS'){
      loadNotifLog(docId);
      var _np=setInterval(function(){if(!$e('d-notif-list')){clearInterval(_np);return}loadNotifLog(docId)},60000);
    }
  },80);

  return html.join('')
}

async function detUp(files,docId){
  var a=$e('dal');
  var list=Array.from(files||[]);
  var dupClr=$e('dup'); if(dupClr) dupClr.value='';
  var ALLOWED_MIME2=['application/pdf','application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/png','image/jpeg'];
  var MAX_SIZE2=(SETT.max_file_size_mb||10)*1024*1024;
  var errs2=[], valid=[];
  for(var k=0;k<list.length;k++){
    var fk=list[k];
    if(fk.size>MAX_SIZE2) errs2.push(fk.name+' เกิน '+(SETT.max_file_size_mb||10)+' MB ('+fsz(fk.size)+')');
    else if(ALLOWED_MIME2.indexOf(fk.type)===-1) errs2.push(fk.name+' ประเภทไม่รองรับ ('+(fk.type||'ไม่ทราบ')+')');
    else valid.push(fk);
  }
  if(errs2.length){if(a)a.innerHTML=alrtH('er',errs2.join(' · '));if(!valid.length)return}
  if(!valid.length) return;
  var existingAll=await dg('document_files','?document_id=eq.'+safeId(docId)+'&select=file_name,version&order=version.desc');
  if(!Array.isArray(existingAll)) existingAll=[];
  // เทียบกับชื่อต้นฉบับ (ตัด [ลงนาม]/[แก้ไข] ฯลฯ) — กันอัปโหลดซ้ำทั้งที่ฉบับเซ็นมีอยู่แล้ว
  var existingBase=existingAll.map(function(f){return {file_name:_fileBaseName(f)}});
  var split=_splitDupFiles(valid, existingBase);
  if(!split.fresh.length){
    if(a) a.innerHTML=alrtH('wa','ไฟล์ที่เลือกซ้ำกับฉบับปัจจุบันแล้ว — ไม่ได้อัปโหลดซ้ำ: '+split.dups.join(' · '));
    return;
  }
  function _goDet(){ _detUpFiles(split.fresh, split.dups, docId); }
  if(split.dups.length){
    showConfirm(
      'พบไฟล์ชื่อซ้ำ',
      'จะข้าม '+split.dups.length+' ไฟล์ชื่อซ้ำ แล้วอัปโหลดเฉพาะ '+split.fresh.length+' ไฟล์ใหม่',
      _goDet,
      {confirmLabel:'อัปโหลดไฟล์ใหม่', confirmClass:'btn-primary', cancelLabel:'ยกเลิก', detail:split.dups.join(', '), icon:'warn'}
    );
  } else _goDet();
}

async function _detUpFiles(files, skipped, docId){
  var a=$e('dal');
  var existingFiles=await dg('document_files','?document_id=eq.'+safeId(docId)+'&select=version&order=version.desc&limit=1');
  var nextVer=(Array.isArray(existingFiles)&&existingFiles.length&&existingFiles[0].version?existingFiles[0].version:0)+1;
  var ok=0, fail=[];
  for(var i=0;i<files.length;i++){
    var f=files[i];
    if(a) a.innerHTML='<div class="al al-busy"><span class="sp sp-dark"></span><span> กำลังอัปโหลด '+(i+1)+'/'+files.length+': '+esc(f.name)+'</span></div>';
    try{
      var safeName2=f.name.replace(/[^a-zA-Z0-9._-]/g,'_');
      var path=Date.now()+'_'+i+'_'+safeName2;
      await upFile(path,f);
      await dp('document_files',{document_id:docId,file_name:f.name,file_path:path,file_size:f.size,file_type:f.type,uploaded_by:CU.id,version:nextVer+i});
      await dp('document_history',{document_id:docId,action:'อัปโหลดไฟล์: '+f.name,performed_by:CU.id});
      ok++;
    }catch(e){
      fail.push(f.name+(e&&e.message?(' ('+e.message+')'):''));
    }
  }
  var nf=await dg('document_files','?document_id=eq.'+safeId(docId)+'&order=version.desc,uploaded_at.desc');
  if(!Array.isArray(nf)) nf=[];
  var df=$e('dfiles');
  if(df) df.innerHTML=_rFilesBodyHtml(nf,docId);
  var msg='อัปโหลดสำเร็จ '+ok+' ไฟล์';
  if(skipped&&skipped.length) msg+=' · ข้ามชื่อซ้ำ '+skipped.length+' ไฟล์';
  if(fail.length) msg+=' · ล้มเหลว: '+fail.join(' · ');
  /* หลังรับเอกสาร (awaiting_submit): อัปฉบับประทับสำเร็จ → เสร็จสมบูรณ์ทันที */
  if(ok>0){
    try{
      var _docNow=(await dg('documents','?id=eq.'+safeId(docId)+'&select=id,status'))[0];
      if(_docNow&&_docNow.status==='awaiting_submit'){
        await dpa('documents',docId,{status:'completed',updated_at:new Date().toISOString()});
        await dp('document_history',{document_id:docId,action:'อัปโหลดฉบับประทับจากมหาวิทยาลัย',performed_by:CU.id,note:'ยื่นในระบบมหาวิทยาลัยแล้ว — สถานะเสร็จสมบูรณ์'});
        msg+=' · สถานะเปลี่ยนเป็น <strong>เสร็จสมบูรณ์</strong>';
        setTimeout(function(){nav('det',docId)},900);
      }
    }catch(_se){console.warn('mark completed after stamp upload failed',_se)}
  }
  if(a) a.innerHTML=alrtH(fail.length?'wa':'ok', msg);
}

async function showVerHist(docId){
  // ประวัติเวอร์ชันเห็นได้เฉพาะ admin/เจ้าหน้าที่ — คนอื่นเห็นแค่ฉบับปัจจุบัน
  if(!_canSeeVerHist()) return;
  var w=$e('mwrap'); if(!w)return;
  var files=await dg('document_files','?document_id=eq.'+safeId(docId)+'&order=version.desc,uploaded_at.desc');
  var _histFiles=_fileGroups(files).hist;
  if(!_histFiles.length){w.innerHTML='';return}
  var rows=_histFiles.map(function(f){
    var ft=fType(f);
    var isSigned=_isSignedFile(f);
    var isEdited=f.file_name.indexOf('[แก้ไข]')>=0||f.file_name.indexOf('edited_')>=0;
    var isRejFile=f.file_name.indexOf('[ตีกลับ]')>=0;
    var dtStr=f.uploaded_at?new Date(f.uploaded_at).toLocaleString('th-TH',{day:'numeric',month:'short',year:'2-digit',hour:'2-digit',minute:'2-digit'}):'';
    var _dn=_fileBaseName(f);
    var _ext=(f.file_name||'').split('.').pop().toLowerCase();
    return '<div class="file-item file-item-detail file-item-hist">'+
      '<div class="file-chip-wrap">'+fChip(f,17)+'</div>'+
      '<div class="file-info">'+
        '<div class="file-name file-name-muted">'+esc(_dn)+'</div>'+
        '<div class="file-sub">'+
          '<span class="badge b-draft">v'+f.version+'</span>'+
          (isSigned?'<span class="badge b-signed">ลงนาม</span>':'')+
          (isEdited?'<span class="badge badge-muted">แก้ไข</span>':'')+
          (isRejFile?'<span class="badge b-rejected">ตีกลับ</span>':'')+
          (_isArchivedFile(f)?'<span class="badge badge-muted">'+svg('folder',10)+' ในคลัง</span>':'')+
          '<span class="file-meta">'+ft.label+' · '+fsz(f.file_size)+(dtStr?' · '+dtStr:'')+'</span>'+
        '</div>'+
      '</div>'+
      '<div class="file-actions">'+
        (_isArchivedFile(f)
          ? _archivedFileActions(f)
          : '<button class="btn btn-ghost xs" data-action="openViewer" data-path="'+esc(f.file_path)+'" data-name="'+esc(_dn)+'" data-ext="'+esc(_ext)+'">'+svg('eye',11)+' ดู</button>'+
            '<button class="btn btn-soft xs" data-action="dlFile" data-path="'+esc(f.file_path)+'" data-name="'+esc(_dn)+'">'+svg('dn',11)+' โหลด</button>')+
      '</div>'+
    '</div>'
  }).join('');
  w.innerHTML='<div class="mo"><div class="modal">'+
    '<div class="modal-head"><span class="modal-title">'+svg('save',15)+' ประวัติเวอร์ชันก่อนหน้า</span>'+
    '<button class="btn btn-ghost xs btn-icon ml-auto" data-action="closeModal">'+svg('x',14)+'</button></div>'+
    '<div class="modal-body files-list-modal" style="max-height:60vh;overflow-y:auto"><div class="files-list">'+rows+'</div></div>'+
  '</div></div>'
}

async function showFwdModal(docId){
  var w=$e('mwrap'); if(!w)return;
  // กรองเฉพาะ เจ้าหน้าที่ (ROLE-STF) และ อาจารย์ที่ปรึกษาชมรม (ROLE-ADV) เท่านั้น
  var allUsers=dirUsableList(await dg('user_directory','?is_active=eq.true&approval_status=eq.approved&role_code=in.(ROLE-STF,ROLE-ADV)&order=full_name'));
  var doc=(await dg('documents','?id=eq.'+safeId(docId)))[0]||{};
  var uOpts=allUsers.map(function(u){
    return '<option value="'+u.id+'"'+(doc.forwarded_to_id===u.id?' selected':'')+'>'+esc(u.full_name)+' ('+RTH[u.role_code]+')</option>'
  }).join('');
  w.innerHTML=[
    '<div class="mo"><div class="modal">',
    '<div class="modal-head"><span class="modal-title">'+svg('sign',15)+' ส่งต่อเอกสารให้เจ้าหน้าที่</span>',
    '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>',
    '<div class="modal-body">',
    '<div class="al al-in" style="margin-bottom:14px"><span class="al-icon">'+svg('info',13)+'</span>',
    '<span>ส่งเอกสารให้ <strong>เจ้าหน้าที่กิจการนิสิต / อาจารย์ที่ปรึกษาชมรม</strong> รับทราบและอนุมัติ ระบบจะแจ้งเตือนทางอีเมล</span></div>',
    '<div class="fg"><label class="fl">ส่งเอกสารถึง <span class="req">*</span></label>',
    '<select class="fi" id="fwd-to"><option value="">— เลือกผู้รับ —</option>'+uOpts+'</select></div>',
    '<div class="fg"><label class="fl">หมายเหตุ / วัตถุประสงค์</label>',
    '<textarea class="fi" id="fwd-note" rows="2" placeholder="เช่น เพื่อพิจารณา / เพื่อทราบ / สำหรับเก็บเข้าแฟ้ม..."></textarea></div>',
    '</div>',
    '<div class="modal-foot">',
    '<button class="btn btn-soft" data-action="closeModal">ยกเลิก</button>',
    '<button class="btn btn-primary" data-action="doForward" data-id="'+docId+'">'+svg('sign',13)+' ส่งต่อเอกสาร</button>',
    '</div></div></div>'
  ].join('');
}

async function doForward(docId){
  var toId=gv('fwd-to'), note=gv('fwd-note');
  if(!toId){showAlert('กรุณาเลือกผู้รับ','wa');return}
  var btn=document.querySelector('[data-action="doForward"]');
  if(btn){btn.disabled=true;btn.innerHTML='<span class="sp"></span>'}
  try{
    await dpa('documents',docId,{forwarded_to_id:toId,forwarded_at:new Date().toISOString()});
    await dp('document_history',{document_id:docId,action:'ส่งต่อเอกสาร',performed_by:CU.id,note:note||'ส่งต่อเอกสาร'});
    // Notify recipient — always log in-app, email only for non-gnk.student
    var toUser=(await dg('user_directory','?id=eq.'+safeId(toId)))[0];
    var doc2=(await dg('documents','?id=eq.'+docId))[0]||{};
    var recipEmail=toUser?(toUser.contact_email||toUser.email):'';
    var emailSubj=(SETT.email_prefix||'[กนค.]')+' ส่งต่อเอกสาร: '+(doc2.title||'');
    var emailBody='เรียน '+(toUser?toUser.full_name:'')+', ท่านได้รับเอกสารเรื่อง "'+(doc2.title||'')+'" ที่ผ่านการอนุมัติเรียบร้อยแล้ว'+(note?' หมายเหตุ: '+note:'');
    var fwdStatus='skipped';
    try{
      if(recipEmail&&!recipEmail.includes('@gnk.student')){
        var fwdResp=await sendEmailEdge({to:recipEmail,subject:emailSubj,html:emailBody,documentId:docId,recipientUserId:toId});
        fwdStatus=fwdResp.ok?'sent':'failed';
        if(fwdResp.ok) showEmailToast(recipEmail,emailSubj);
      }
      await logNotifRow({document_id:docId,recipient_id:toId,recipient_email:recipEmail||'',subject:emailSubj,body:emailBody,notification_type:'forward',status:fwdStatus,sent_at:new Date().toISOString()});
    }catch(fe){console.warn('Forward notify failed:',fe)}
    // LINE: ส่งต่อถึงคนที่ระบุชื่อ = ถึงคิวเขากดรับ → แจ้ง (2026-10-04, ดู _shouldSendLineForTurn)
    try{
      if(typeof sendLineWithLog==='function'){
        await sendLineWithLog(docId,toId,recipEmail||'',emailSubj,
          (SETT.email_prefix||'[กนค.]')+' 📥 ส่งต่อเอกสารถึงท่าน — รอกดรับ\nเรียน '+(toUser?toUser.full_name:'')+'\nเรื่อง: '+(doc2.title||'')+
          (doc2.doc_number?'\nเลขที่: '+doc2.doc_number:'')+(note?'\nหมายเหตุ: '+note:'')+
          (SETT.app_url?'\n\nเข้าสู่ระบบ: '+SETT.app_url:''),'forward',null);
      }
    }catch(le){console.warn('Forward LINE failed:',le)}
    $e('mwrap').innerHTML='';
    var a=$e('dal');if(a)a.innerHTML=alrtH('ok','ส่งต่อเอกสารเรียบร้อยแล้ว และแจ้งเตือนทางอีเมลแล้ว');
    setTimeout(function(){nav('det',docId)},900)
  }catch(e){showAlert('เกิดข้อผิดพลาด: '+e.message,'er');if(btn)btn.disabled=false}
}

/* ─── FORWARD REVIEW (เจ้าหน้าที่/อาจารย์ที่ปรึกษาชมรม อนุมัติ / ไม่อนุมัติ) ─── */

function doAcceptFwd(docId){
  showConfirm(
    'รับเรื่องเอกสารนี้?',
    'ยืนยันรับเรื่อง — สถานะจะเปลี่ยนเป็น «รอเจ้าหน้าที่ยื่นในระบบ» จากนั้นเมื่ออัปโหลดฉบับประทับจากมหาวิทยาลัยกลับมา จะเป็น «เสร็จสมบูรณ์»',
    function(){_doAcceptFwdConfirmed(docId)},
    {confirmLabel:'รับเรื่อง',confirmClass:'btn-success',icon:'ok',iconBg:'#D1FAE5',iconColor:'#16A34A'}
  );
}

async function _doAcceptFwdConfirmed(docId){
  try{
    await acceptForwardedDoc(docId);
    // แจ้งผู้จัดทำว่ารับแล้ว = เพื่อทราบ — ส่งเฉพาะเมื่อเปิด notify_fyi (2026-10-04); ปุ่ม "แจ้งผู้จัดทำอีกครั้ง" ยังส่งได้เสมอ
    var _accTold=false;
    if(settOn('notify_fyi',false)){try{_accTold=await notifyDocAccepted(docId,CU.id,CU.full_name)}catch(ne){console.warn('Accept notify failed:',ne)}}
    var a=$e('dal');if(a)a.innerHTML=alrtH('ok','รับเอกสารแล้ว'+(_accTold?' — แจ้งผู้จัดทำแล้ว':'')+' · สถานะ: รอเจ้าหน้าที่ยื่นในระบบ');
    if(CV==='docs'){try{fDocs();}catch(e){nav('docs')}}
    else setTimeout(function(){nav('det',docId)},900);
  }catch(e){showAlert('เกิดข้อผิดพลาด: '+e.message,'er')}
}

/* แจ้งผู้จัดทำว่าเจ้าหน้าที่รับเอกสารแล้ว — อีเมล + LINE (ทั้งคู่ fail-open ไม่บล็อกการรับเอกสาร)
   ใช้ทั้งตอนกดรับจริง และตอนแอดมินกด "แจ้งผู้จัดทำอีกครั้ง" กับเอกสารที่รับไปแล้ว */
async function notifyDocAccepted(docId, staffId, staffName){
  var doc=(await dg('documents','?id=eq.'+safeId(docId)))[0]; if(!doc||!doc.created_by) return false;
  var cr=(await dg('user_directory','?id=eq.'+safeId(doc.created_by)+'&select=id,full_name,email,contact_email&limit=1'))[0];
  if(!cr) return false;
  var who=staffName||'เจ้าหน้าที่';
  var whenStr=fdTime(doc.accepted_at||new Date().toISOString());
  var subj=(SETT.email_prefix||'[กนค.]')+' เจ้าหน้าที่รับเอกสารแล้ว: '+(doc.title||'');
  var bodyTxt='เรียน '+cr.full_name+', เอกสารเรื่อง "'+(doc.title||'')+'"'+(doc.doc_number?' เลขที่ '+doc.doc_number:'')+
    ' ได้รับการรับเอกสารโดย '+who+' เมื่อ '+whenStr+
    ' — ขณะนี้อยู่ระหว่างรอเจ้าหน้าที่ยื่นในระบบมหาวิทยาลัย เมื่อยื่นเสร็จและอัปโหลดฉบับประทับกลับมา สถานะจะเปลี่ยนเป็นเสร็จสมบูรณ์';
  var em=cr.contact_email||cr.email||'';
  var emailOk=!!em&&em.indexOf('@gnk.student')<0;
  var st='skipped';
  try{
    if(emailOk){
      var r=await sendEmailEdge({to:em,subject:subj,html:bodyTxt,documentId:docId,recipientUserId:cr.id});
      st=r.ok?'sent':'failed';
      if(r.ok&&typeof showEmailToast==='function') showEmailToast(em,subj);
    }
    if(emailOk) await logNotifRow({document_id:docId,recipient_id:cr.id,recipient_email:em,subject:subj,body:bodyTxt,notification_type:'accepted',status:st,sent_at:new Date().toISOString()});
  }catch(e){console.warn('Accept email failed:',e)}
  // ไม่ส่ง LINE — "เจ้าหน้าที่รับเอกสารแล้ว" เป็นข้อความเพื่อทราบ LINE ส่งเฉพาะถึงคิว (2026-10-04, ดู _shouldSendLineForTurn)
  return true;
}

/* ปุ่มสำหรับ จนท./แอดมิน — ส่งข้อความ "เจ้าหน้าที่รับเอกสารแล้ว" ให้ผู้จัดทำอีกครั้ง */
async function doNotifyAccepted(docId){
  var btn=document.querySelector('[data-action="notifyAccepted"]');
  if(btn){btn.disabled=true;btn.innerHTML='<span class="sp"></span>'}
  try{
    var ok=await notifyDocAccepted(docId,CU.id,CU.full_name);
    var a=$e('dal');
    if(a)a.innerHTML=alrtH(ok?'ok':'wa',ok?'แจ้งผู้จัดทำแล้วว่าเจ้าหน้าที่รับเอกสารแล้ว':'ไม่พบผู้จัดทำเอกสาร — ไม่ได้ส่งแจ้งเตือน');
  }catch(e){showAlert('ส่งแจ้งเตือนไม่สำเร็จ: '+e.message,'er')}
  if(btn){btn.disabled=false;btn.innerHTML=svg('bell',13)+' แจ้งผู้จัดทำ'}
}

/* เจ้าหน้าที่ส่งคืนแก้ไข — ได้ทั้งก่อนกดรับเรื่อง (completed + รอรับ) และระหว่างยื่นในระบบ (awaiting_submit)
   หลังรัน 63 ลายเซ็นและเลขหนังสือเดิมอยู่ครบ ผู้จัดทำแก้แล้วส่งกลับมาที่คิวเจ้าหน้าที่ในเลขเดิม
   ก่อนรัน 63 ใช้ forward_decline เดิม (ล้างขั้นตอน ทุกคนลงนามใหม่ และต้องออกเลขใหม่) */
async function showDeclineFwdModal(docId){
  var mw=$e('mwrap'); if(!mw)return;
  var doc=(await dg('documents','?id=eq.'+safeId(docId)))[0]||{};
  var keep=revisionReady(doc);
  var during=doc.status==='awaiting_submit';
  var info=keep
    ?'<span>เอกสารจะกลับไปให้ผู้จัดทำแก้ไข <strong>ลายเซ็นที่ได้แล้ว'+(isIssuedDocNum(doc)?' และเลขหนังสือ '+esc(doc.doc_number)+' (วันที่เดิม)':'')+'ยังคงใช้ต่อ</strong> — เมื่อผู้จัดทำส่งฉบับแก้ไข เอกสารจะกลับมาที่คิวเจ้าหน้าที่ และระบบจะแจ้งท่านทางอีเมล</span>'
    :'<span>เอกสารจะถูกส่งคืนผู้จัดทำและต้องเริ่มกระบวนการอนุมัติใหม่ทั้งหมดตั้งแต่ต้น</span>';
  var restartBox=keep
    ?'<label class="flex items-start gap-2 mt-3 text-[13px] cursor-pointer"><input type="checkbox" id="decline-fwd-restart" class="mt-1">'+
      '<span><strong>ต้องให้ลงนามใหม่ทั้งหมด</strong><span class="block text-xs text-[#a89e99]">เลือกเมื่อสิ่งที่ต้องแก้กระทบเนื้อหาที่ผู้ลงนามอนุมัติไปแล้ว — ผู้จัดทำจะส่งกลับมาที่ท่านโดยไม่ผ่านผู้ลงนามไม่ได้</span></span></label>'
    :'';
  mw.innerHTML=[
    '<div class="mo"><div class="modal">',
    '<div class="modal-head"><span class="modal-title">'+svg('undo',14)+' '+(during?'ส่งคืนแก้ไข':'ไม่อนุมัติ — ส่งคืนให้แก้ไข')+'</span>',
    '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>',
    '<div class="modal-body">',
    '<div class="al '+(keep?'al-wa':'al-er')+'" style="margin-bottom:14px"><span class="al-icon">'+svg('warn',13)+'</span>',
    info+'</div>',
    '<div class="fg"><label class="fl">สิ่งที่ต้องแก้ไข <span class="req">*</span></label>',
    '<textarea class="fi" id="decline-fwd-note" rows="3" placeholder="ระบุให้ชัดว่าต้องแก้ส่วนไหน เช่น งบประมาณหน้า 2 ไม่ตรงกับตาราง..."></textarea></div>',
    restartBox,
    '</div>',
    '<div class="modal-foot">',
    '<button class="btn btn-soft" data-action="closeModal">ยกเลิก</button>',
    '<button class="btn btn-danger" data-action="doDeclineFwd" data-id="'+docId+'">'+svg('undo',13)+' ส่งคืนผู้จัดทำ</button>',
    '</div></div></div>'
  ].join('');
}

var _declineFwdBusy=false;
async function doDeclineFwd(docId){
  if(_declineFwdBusy)return;
  // อ่านค่าฟอร์มก่อนเปลี่ยน mwrap เป็นสปินเนอร์
  var note=(gv('decline-fwd-note')||'').trim();
  var rb=$e('decline-fwd-restart'), restart=!!(rb&&rb.checked);
  if(!note){showAlert('กรุณาระบุสิ่งที่ต้องแก้ไข','wa');return}
  _declineFwdBusy=true;
  var mw=$e('mwrap');
  if(mw)mw.innerHTML='<div class="mo"><div class="modal"><div class="modal-body text-center py-10"><div class="sp sp-dark w-8 h-8 border-[3px] mx-auto"></div><p class="mt-4 text-[#a89e99]">กำลังดำเนินการ...</p></div></div></div>';
  try{
    await declineForwardedDoc(docId,note,restart);
    try{await sendNotifEmail(docId,'reject','rejected',note)}catch(ne){console.warn('Notify failed:',ne)}
    if(mw)mw.innerHTML='';
    var _a=$e('dal');
    if(_a)_a.innerHTML=alrtH('ok','ส่งคืนเรียบร้อย ผู้จัดทำจะได้รับแจ้งให้แก้ไข — เมื่อส่งฉบับแก้ไข ระบบจะแจ้งท่าน');
    _declineFwdBusy=false;
    setTimeout(function(){nav('docs')},1200);
  }catch(e){
    _declineFwdBusy=false;
    if(mw)mw.innerHTML='';
    var em=String(e&&e.message||e);
    showAlert(/not the holder/.test(em)?'ส่งคืนไม่ได้: เอกสารนี้อยู่กับเจ้าหน้าที่ท่านอื่น'
      :/document not returnable|already accepted/.test(em)?'ส่งคืนไม่ได้: สถานะเอกสารเปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่'
      :'เกิดข้อผิดพลาด: '+em,'er');
  }
}

async function loadNotifLog(docId){
  var wrap=$e('d-notif-list'); if(!wrap)return;
  try{
    var logs=await dg('notifications','?document_id=eq.'+docId+'&order=sent_at.desc&limit=10');
    wrap.innerHTML=logs.length?logs.map(function(n){
      var dt=new Date(n.sent_at);
      var dtStr=dt.toLocaleDateString('th-TH',{day:'numeric',month:'short',year:'2-digit'})+' '+dt.toLocaleTimeString('th-TH',{hour:'2-digit',minute:'2-digit'});
      return '<div class="flex gap-2.5 py-[9px] border-b border-[#F5F5F5] items-start">'+
        '<div class="w-7 h-7 rounded-full bg-[#EFF6FF] flex items-center justify-center shrink-0">'+svg('bell',14)+'</div>'+
        '<div><div class="text-xs font-semibold text-[#18120E]">'+esc((n.subject||'').replace(/<[^>]*>/g,''))+'</div>'+
        '<div class="text-[11px] text-[#a89e99]">ถึง: '+esc(n.recipient_email)+'</div>'+
        '<div class="text-[11px] text-[#a89e99]">'+dtStr+'</div></div></div>'
    }).join(''):'<div class="text-[#a89e99] text-[13px]">ยังไม่มีการส่งอีเมล</div>';
  }catch(e){if(wrap)wrap.innerHTML='<div class="text-[#a89e99] text-[13px]">โหลดล้มเหลว</div>'}
}

var _actBusy=false;

/* [self-heal] ซ่อมสถานะเอกสารที่ค้างจาก write ข้ามตารางที่พังกลางทาง (เช่น step เปลี่ยนแล้วแต่ doc.status ไม่ขยับ)
   อ่าน workflow_steps แล้ว re-assert สถานะ canonical ของเอกสาร:
   - มี step active → ควรเป็น 'pending' (current_step = step นั้น)
   - มี step rejected → ควรเป็น 'rejected'
   กรณี "ครบทุก step แล้ว" ปล่อยให้ flow ปกติ/การกดซ้ำจัดการ (เลี่ยงออกเลข/ส่งต่อซ้ำ)
   ทำงานเฉพาะเอกสารที่ยังอยู่ในช่วง workflow (pending/active/rejected) เท่านั้น ไม่แตะ numbering/completed */
async function _reconcileDocState(docId){
  try{
    var st=await dg('workflow_steps','?document_id=eq.'+safeId(docId)+'&order=step_number');
    if(!Array.isArray(st)||!st.length) return;
    var d=(await dg('documents','?id=eq.'+safeId(docId)+'&select=status,current_step'))[0];
    if(!d||['pending','active','rejected'].indexOf(d.status)<0) return;
    var active=st.filter(function(s){return s.status==='active'})[0];
    var want=null,wantStep=null;
    if(active){want='pending';wantStep=active.step_number;}
    else if(st.some(function(s){return s.status==='rejected'})){want='rejected';}
    if(want&&d.status!==want){
      var patch={status:want,updated_at:new Date().toISOString()};
      if(wantStep) patch.current_step=wantStep;
      await dpa('documents',docId,patch);
      await dp('document_history',{document_id:docId,action:'ซ่อมสถานะอัตโนมัติ (self-heal): '+want,performed_by:CU.id,note:'สถานะเอกสารไม่ตรงกับขั้นตอน ระบบปรับให้สอดคล้อง'});
    }
  }catch(e){console.warn('reconcileDocState failed',e)}
}

/* ── ลายเซ็นผู้อนุมัติ: ประทับและอัปโหลด "ก่อน" บันทึกการอนุมัติ ──
   เดิม doAct() เรียก workflow_action (อนุมัติ) ก่อน แล้วค่อยโหลด PDF/ประทับ/อัปโหลด (หลายวินาที)
   และค่อยแจ้งคนถัดไปหลังสุด — ผู้อนุมัติที่ปิดแท็บหรือเน็ตหลุดในช่วงนั้น (พบบ่อยในเบราว์เซอร์ของ LINE)
   ทำให้ขั้นตอนผ่านไปโดยไม่มีลายเซ็นในไฟล์ ไม่มีบันทึก "ฝังลายเซ็นไม่สำเร็จ" และคนถัดไปไม่ได้รับแจ้ง
   ตอนนี้งานหนักทั้งหมดอยู่ใน _prepareApproveSig() ซึ่งอัปโหลดไปที่ path ใหม่ที่ยังไม่มีแถวไหนชี้
     → อนุมัติสำเร็จ: _commitApproveSig() ชี้แถวไฟล์ไปที่ path ใหม่ (เขียน DB ครั้งเดียว — ช่วงเสี่ยงเหลือเสี้ยววินาที)
     → อนุมัติไม่สำเร็จ: _abortApproveSig() ลบไฟล์ทิ้ง
     → แท็บปิดก่อนอนุมัติ: ยังไม่มีอะไรถูกอนุมัติ ไฟล์ค้างถูกเก็บกวาดโดย _sweepStalePendingUploads() (workflow.js)
       ซึ่งตรวจ document_files ก่อนลบเสมอ
   กติกาเดิมทุกข้อยังอยู่: _signPdfWorkingCopy() เลือกไฟล์, path ใหม่ทุกครั้ง, cache:'reload', uploaded_at ต้องขยับ */
async function _prepareApproveSig(docId,sigSrc,marks){
  var allPdfs=await dg('document_files','?document_id=eq.'+safeId(docId)+'&file_type=like.application%2Fpdf');
  var _sp=_signPdfWorkingCopy(Array.isArray(allPdfs)?allPdfs:[]);
  if(!_sp||!_sp.working) return null; // ไม่มี PDF ให้เซ็น — เหมือนเดิม: อนุมัติได้โดยไม่ฝัง
  var sourceFile=_sp.working, baseName=_sp.baseName, signedRow=_sp.signedRow;
  if(!window.PDFLib) await loadSc('https://cdnjs.cloudflare.com/ajax/libs/pdf-lib/1.17.1/pdf-lib.min.js');
  if(sourceFile.file_size&&sourceFile.file_size>20*1024*1024)
    throw new Error('ไฟล์ PDF ขนาด '+Math.round(sourceFile.file_size/1024/1024)+'MB ใหญ่เกินไป กรุณาใช้ตัวแก้ไข PDF แนบลายเซ็นด้วยตนเอง');
  // cache:'reload' — บังคับดึงไบต์ล่าสุดจาก Storage เสมอ กันเบราว์เซอร์คืนฉบับก่อนเซ็นจากแคช
  // (ทำให้ลายเซ็นของคนก่อนหน้าถูกเขียนทับหาย) — ใช้คู่กับ path ที่ไม่ซ้ำเดิมใน _signedStablePath
  var pdfResp=await fetch(await resolveFileUrl(sourceFile.file_path),{cache:'reload'});
  if(!pdfResp.ok) throw new Error('โหลดไฟล์ PDF ต้นฉบับไม่สำเร็จ (HTTP '+pdfResp.status+')');
  var pdfDoc=await PDFLib.PDFDocument.load(new Uint8Array(await pdfResp.arrayBuffer()),{ignoreEncryption:true});
  // ห้ามเปลี่ยนกลับไปใช้ fetch(sigSrc) — sigSrc เป็น data: URL เสมอ และ CSP บล็อก (ดู imgSrcToBytes)
  var imgBytes=await imgSrcToBytes(sigSrc);
  var emb;
  if(sigSrc.startsWith('data:image/jpeg')||sigSrc.startsWith('data:image/jpg')) emb=await pdfDoc.embedJpg(imgBytes);
  else if(sigSrc.startsWith('data:image/png')) emb=await pdfDoc.embedPng(imgBytes);
  else throw new Error('รองรับเฉพาะไฟล์ PNG หรือ JPEG สำหรับลายเซ็น กรุณาแปลงไฟล์ก่อน');
  // guard ใน doAct() รับประกันว่ามีจุดวางแล้วอย่างน้อย 1 จุด — ไม่มี fallback มุมขวาล่างอีกต่อไป
  var _pgN=pdfDoc.getPageCount();
  for(var _mi=0;_mi<marks.length;_mi++){
    var _mk=marks[_mi];
    var _pg=pdfDoc.getPage(Math.min(Math.max((_mk?_mk.page:1),1),_pgN)-1);
    var pw=_pg.getWidth(),ph=_pg.getHeight();
    var _w=180,_h=60,_sx=pw-220,_sy=40;
    if(_mk&&typeof _mk.xFrac==='number'){
      _w=(_mk.wFrac||180/pw)*pw;
      _h=_mk.hFrac!=null?_mk.hFrac*ph:_w/3;
      _sx=_mk.xFrac*pw;
      _sy=(1-_mk.yFrac)*ph-_h;
    }
    _sx=Math.max(0,Math.min(pw-_w,_sx));
    _sy=Math.max(0,Math.min(ph-_h,_sy));
    var _fit=fitImgInBox(emb.width,emb.height,_w,_h);
    _pg.drawImage(emb,{x:_sx+_fit.ox,y:_sy+_fit.oy,width:_fit.dw,height:_fit.dh});
  }
  var newBytes=await pdfDoc.save();
  /* เซ็นทับแถว [ลงนาม] เดิมเฉพาะเมื่อไฟล์ที่เซ็นคือแถวนั้นเอง — ถ้าไฟล์ใหม่สุดในกลุ่มเป็นฉบับแก้ไข
     ที่อัปโหลดหลังจากนั้น (รอบแก้ไข: [แก้ไข] จากตัวแก้ไข PDF หรือ "อัปโหลดฉบับแก้ไข") ให้สร้างแถว
     [ลงนาม] ใหม่แทน ฉบับลงนามก่อนถูกส่งคืนจะได้ยังอยู่ในประวัติไฟล์ ไม่ถูกลบทิ้ง */
  var patchSigned=!!(signedRow&&sourceFile.id===signedRow.id);
  var newVer=Math.max(signedRow?(signedRow.version||1):0,sourceFile.version||1)+1;
  var stablePath=_signedStablePath(docId,baseName,newVer);
  var newBlob=new Blob([newBytes],{type:'application/pdf'});
  _notePendingUpload(stablePath); // จดไว้ก่อนอัปโหลด — แท็บปิดกลางทางก็ยังเก็บกวาดได้
  await upFile(stablePath,newBlob);
  return {stablePath:stablePath,size:newBlob.size,patchSigned:patchSigned,signedRow:signedRow,
          baseName:baseName,newVer:newVer,oldPath:patchSigned?signedRow.file_path:null,markCount:marks.length};
}
/* ชี้แถวไฟล์ไปที่ฉบับที่ประทับแล้ว — เรียกหลังอนุมัติสำเร็จเท่านั้น
   ข้อความ 'ฝังลายเซ็นในเอกสาร…' เป็นตัวระบุที่ระบบใช้ค้น ห้ามเปลี่ยนถ้อยคำ (ดู Key Constraints ใน CLAUDE.md) */
async function _commitApproveSig(docId,pre){
  _invalidateFileUrl(pre.oldPath); // ทิ้ง signed URL เดิมใน _furlCache กันหน้าอื่นในแท็บนี้เปิดฉบับก่อนเซ็น
  if(pre.patchSigned){
    // uploaded_at ต้องขยับทุกครั้งที่เซ็นทับ — คอลัมน์นี้ default now() ตอน insert เท่านั้น ไม่มี trigger
    // ถ้าไม่เซ็ต แถวฉบับลงนามจะค้างเวลาของ "การเซ็นครั้งแรก" ตลอด แล้วไฟล์ที่อัปทีหลัง
    // (เช่น [แก้ไข] จากตัวแก้ไข PDF) จะกลายเป็นฉบับใหม่สุดในกลุ่ม → ผู้เซ็นคนถัดไปเซ็นทับฉบับเปล่า
    await dpa('document_files',pre.signedRow.id,{file_path:pre.stablePath,file_size:pre.size,uploaded_by:CU.id,version:pre.newVer,uploaded_at:new Date().toISOString()});
  }else{
    await dp('document_files',{document_id:docId,file_name:'[ลงนาม] '+pre.baseName,file_path:pre.stablePath,file_size:pre.size,file_type:'application/pdf',uploaded_by:CU.id,version:pre.newVer});
  }
  _forgetPendingUpload(pre.stablePath);
  if(pre.patchSigned&&pre.oldPath&&pre.oldPath!==pre.stablePath) await _deleteStorage(pre.oldPath);
  await dp('document_history',{document_id:docId,action:'ฝังลายเซ็นในเอกสาร'+(pre.markCount>1?' ('+pre.markCount+' จุด)':'')+(pre.patchSigned?' (ซ้อนทับฉบับเดิม)':pre.signedRow?' (ฉบับแก้ไข)':''),performed_by:CU.id});
}
/* อนุมัติไม่สำเร็จ — ทิ้งไฟล์ที่ประทับไว้ล่วงหน้า (ยังไม่มีแถวไหนชี้ถึง) */
async function _abortApproveSig(pre){
  if(!pre) return;
  try{ await _deleteStorage(pre.stablePath); _forgetPendingUpload(pre.stablePath); }catch(e){}
}
/* กำลังบันทึกการอนุมัติ — เตือนก่อนปิดแท็บ/ออกจากหน้า (มือถือบางเบราว์เซอร์ไม่แสดง แต่เดสก์ท็อปแสดง) */
var _actBusySince=0;
window.addEventListener('beforeunload',function(e){
  // จำกัด 2 นาที: ถ้า doAct() ล้มด้วย error ที่ไม่ได้ดัก _actBusy จะค้าง — ห้ามให้กลายเป็นหน้าต่างถามทุกครั้งที่รีเฟรช
  if(_actBusy&&_actBusySince&&Date.now()-_actBusySince<120000){ e.preventDefault(); e.returnValue=''; return ''; }
});

async function doAct(action,docId){
  if(_actBusy)return;
  _actBusy=true;
  var note=gv('anote');
  var revSection=action==='reject'?(gv('rev-section')||''):'';
  if(action==='reject'&&!revSection){showAlert('กรุณาเลือกส่วนที่ต้องแก้ไข','wa');_actBusy=false;return}
  var fullNote=revSection?(revSection+(note?' — '+note:'')):(note||'');
  note=fullNote;
  // อ่านค่าจากหน้าต่างตีกลับให้ครบก่อนเปลี่ยน mwrap เป็นสปินเนอร์ — เดิมอ่าน #rej-file หลังจากนั้น
  // จึงได้ null ทุกครั้ง ไฟล์วงแก้ไขที่แนบไม่เคยถูกอัปโหลดเลย
  var _rejFileEl=action==='reject'?$e('rej-file'):null;
  var _rejUpFile=_rejFileEl&&_rejFileEl.files&&_rejFileEl.files.length?_rejFileEl.files[0]:null;
  var _rrEl=action==='reject'?$e('rej-restart'):null;
  var _rejRestart=!!(_rrEl&&_rrEl.checked);
  // Capture signature before closing modal
  var sigSrc=action==='approve'?getActSigSrc():null;
  var docs=await dg('documents','?id=eq.'+docId); var doc=docs[0]; if(!doc){_actBusy=false;return}
  // เอกสารที่มีขั้นตอนอนุมัติต้องมีลายเซ็น (สลับ 2026-07-22: outgoing=มีขั้นตอนอนุมัติ)
  if(action==='approve'&&doc.doc_type==='outgoing'&&!sigSrc){
    showAlert('กรุณาวาดหรืออัปโหลดลายเซ็นก่อนยืนยัน','wa');_actBusy=false;return
  }
  // ผู้ใช้ที่บันทึกลายเซ็นไว้แล้วแต่หยิบมาไม่ได้ (โหลดรูปไม่สำเร็จ/แท็บลายเซ็นว่าง) — เดิมอนุมัติผ่านไปเงียบ ๆ
  // โดยไม่มีลายเซ็น ต้องเตือนก่อน ไม่ปล่อยให้เอกสารผ่านแบบไม่มีลายเซ็นโดยที่ผู้ใช้ไม่รู้ตัว
  if(action==='approve'&&!sigSrc&&CU&&CU.signature_path){
    showAlert('ยังไม่ได้เลือกลายเซ็น — โหลดลายเซ็นที่บันทึกไว้ไม่สำเร็จ กรุณาเลือกแท็บลายเซ็น แล้ววาดหรืออัปโหลดใหม่อีกครั้ง','wa');
    _actBusy=false;return
  }
  // ต้องวางตำแหน่งลายเซ็นเองทุกครั้ง — ไม่มีค่าเริ่มต้นให้แล้ว เพราะจุดเริ่มต้นตายตัวเดิม
  // ทำให้ผู้ลงนามทุกคนเซ็นทับกันจนเหลือเห็นลายเดียว (ดูหมายเหตุใน docSign.js)
  if(action==='approve'&&sigSrc&&(!window._actSigMarks||!_actSigMarks.length)){
    showAlert(window._sigPreviewFailed
      ?'ยังลงนามไม่ได้: โหลดตัวอย่างเอกสารไม่สำเร็จจึงวางตำแหน่งลายเซ็นไม่ได้ กรุณารีเฟรชหน้าแล้วลองใหม่'
      :'กรุณาคลิกบนเอกสารเพื่อวางตำแหน่งลายเซ็นก่อนยืนยัน','wa');
    _actBusy=false;return
  }
  var _spinHtml=function(t){return '<div class="mo"><div class="modal"><div class="modal-body text-center py-10"><div class="sp sp-dark w-8 h-8 border-[3px] mx-auto"></div><p class="mt-4 text-[#a89e99]">'+t+'</p><p class="mt-1 text-[12px] text-[#a89e99]">กรุณาอย่าปิดหน้านี้จนกว่าจะเสร็จ</p></div></div></div>'};
  var mw=$e('mwrap'); if(mw) mw.innerHTML=_spinHtml('กำลังดำเนินการ...');
  _actBusySince=Date.now();
  /* ประทับลายเซ็นก่อนบันทึกการอนุมัติ (ดู _prepareApproveSig) — ถ้าประทับไม่ได้ ยังไม่มีอะไรถูกอนุมัติ
     ให้ผู้ใช้เลือกเองว่าจะลองใหม่ หรืออนุมัติต่อโดยไม่มีลายเซ็นในไฟล์ (เดิมระบบอนุมัติต่อให้เงียบ ๆ เสมอ) */
  var _sigFailMsg=null,_preSig=null;
  if(sigSrc&&action==='approve'){
    if(mw) mw.innerHTML=_spinHtml('กำลังประทับลายเซ็นลงเอกสาร...');
    try{ _preSig=await _prepareApproveSig(docId,sigSrc,_actSigMarks.slice()); }
    catch(sigErr){
      console.warn('Signature embed failed:',sigErr&&sigErr.message);
      _sigFailMsg=(sigErr&&sigErr.message)||'ไม่ทราบสาเหตุ';
    }
    if(_sigFailMsg){
      var _go=await new Promise(function(res){
        showConfirm('ประทับลายเซ็นลงไฟล์ไม่สำเร็จ',_sigFailMsg,function(){res(true)},{
          detail:'ยังไม่ได้บันทึกการอนุมัติ — กด "ยกเลิก" แล้วลองใหม่อีกครั้ง หรืออนุมัติต่อโดยไม่มีลายเซ็นในไฟล์ (ต้องแนบไฟล์ที่ลงนามด้วยตนเองภายหลัง และระบบจะบันทึกไว้ในประวัติเอกสาร)',
          confirmLabel:'อนุมัติโดยไม่ฝังลายเซ็น',confirmClass:'btn-soft',onCancel:function(){res(false)}});
      });
      if(!_go){_actBusy=false;return}
      mw=$e('mwrap'); if(mw) mw.innerHTML=_spinHtml('กำลังดำเนินการ...');
    }else if(mw) mw.innerHTML=_spinHtml('กำลังบันทึกการอนุมัติ...');
  }
  var wf,cur,ns,nst;
  var usedRpc=false;
  // [atomic RPC] อนุมัติ/ตีกลับแบบ transaction เดียว — fallback เป็น write แยกถ้า SQL ยังไม่ deploy
  try{
    var rpcRes=await drpc('workflow_action',{p_doc:docId,p_action:action,p_note:note,p_revision_section:revSection||null});
    if(rpcRes&&typeof rpcRes==='object'){
      nst=rpcRes.status;
      ns=rpcRes.current_step;
      usedRpc=true;
      wf=await dg('workflow_steps','?document_id=eq.'+safeId(docId)+'&order=step_number');
      cur=wf.filter(function(s){return s.step_number===(rpcRes.cur_step_number||1)})[0]||wf[0];
    }
  }catch(_rpcE){
    if(!rpcFnMissing(_rpcE)){
      await _abortApproveSig(_preSig);
      await _reconcileDocState(docId);
      _actBusy=false;
      if(mw) mw.innerHTML='';
      showAlert('ดำเนินการไม่สำเร็จ ระบบได้ตรวจซ่อมสถานะเอกสารให้แล้ว กรุณาลองใหม่อีกครั้ง','er');
      return;
    }
    // fallback: write แยกตาราง (เดิม)
    try{
      wf=await dg('workflow_steps','?document_id=eq.'+docId+'&order=step_number');
      cur=wf.filter(function(s){return s.status==='active'})[0]||wf[0];
      if(cur){
        await dpa('workflow_steps',cur.id,{status:action==='approve'?'done':'rejected',action_taken:action,note:note,revision_section:revSection||null,action_at:new Date().toISOString(),completed_at:action==='approve'?new Date().toISOString():null,rejected_by:action==='reject'?CU.id:null});
        if(action==='approve'){
          var nx=wf.find(function(s){return s.step_number>cur.step_number&&s.status!=='done'});
          if(nx){
            var _nxUpd={status:'active',deadline_datetime:stepDeadline(nx.deadline_days)};
            if(nx.status==='rejected'){
              Object.assign(_nxUpd,{action_taken:null,note:null,revision_section:null,action_at:null,completed_at:null,rejected_by:null});
            }
            await dpa('workflow_steps',nx.id,_nxUpd);
          }
        }
      }
      ns=Math.min((doc.current_step||1)+1,doc.total_steps||1);
      var allDone=action==='approve'&&!wf.some(function(s){return s.step_number>cur.step_number&&s.status!=='done'});
      nst=action==='approve'?(allDone?(doc.doc_type==='outgoing'?'numbering':'completed'):'pending'):'rejected';
      await dpa('documents',docId,{status:nst,current_step:ns,updated_at:new Date().toISOString()});
    }catch(_te){
      await _abortApproveSig(_preSig);
      await _reconcileDocState(docId);
      _actBusy=false;
      if(mw) mw.innerHTML='';
      showAlert('ดำเนินการไม่สำเร็จ ระบบได้ตรวจซ่อมสถานะเอกสารให้แล้ว กรุณาลองใหม่อีกครั้ง','er');
      return;
    }
  }

  if(!usedRpc){
    var _histAct=action==='approve'?'อนุมัติ / ลงนาม':'ส่งคืนแก้ไขไปยังผู้จัดทำ';
    await dp('document_history',{document_id:docId,action:_histAct,performed_by:CU.id,note:note});
  }
  // อนุมัติแล้ว — ชี้แถวไฟล์ไปที่ฉบับที่ประทับไว้ทันที ก่อนงานอื่น (เขียน DB ครั้งเดียว)
  if(_preSig){
    try{ await _commitApproveSig(docId,_preSig); }
    catch(_ce){
      // ไฟล์ที่ประทับแล้วยังอยู่ใน Storage — จด path ไว้ในประวัติให้ผู้ดูแลแนบคืนได้ และไม่ให้ตัวเก็บกวาดลบทิ้ง
      _forgetPendingUpload(_preSig.stablePath);
      _sigFailMsg='บันทึกไฟล์ที่ลงนามไม่สำเร็จ ('+((_ce&&_ce.message)||'ไม่ทราบสาเหตุ')+') — ไฟล์อยู่ที่ '+_preSig.stablePath;
    }
  }
  if(_sigFailMsg){
    try{ await dp('document_history',{document_id:docId,action:'ฝังลายเซ็นไม่สำเร็จ',performed_by:CU.id,note:_sigFailMsg}); }catch(_he){}
  }
  if(action==='reject'){
    // แจ้งเตือน (เพื่อทราบเท่านั้น) ผู้ที่อนุมัติ/ลงนามไปแล้วก่อนหน้า step ที่ตีกลับ
    var _priorApproved=wf.filter(function(s){return s.step_number>1&&s.step_number<cur.step_number&&s.status==='done'&&s.assigned_to});
    if(_priorApproved.length&&settOn('notify_fyi',false)){   // เพื่อทราบ — ปิดเป็นค่าเริ่มต้น (2026-10-04)
      try{
        var _paIds=_priorApproved.map(function(s){return s.assigned_to});
        var _paUsers=await dg('user_directory','?id=in.('+_paIds.map(safeId).join(',')+')'+'&select=id,full_name,contact_email,email');
        if(Array.isArray(_paUsers)&&_paUsers.length){
          await dp('document_history',{document_id:docId,action:'แจ้งเตือนผู้อนุมัติก่อนหน้า (เพื่อทราบ): '+_paUsers.map(function(u){return u.full_name}).join(', '),performed_by:CU.id,note:note});
          for(var _pi=0;_pi<_paUsers.length;_pi++){
            try{ await sendRejectFyiEmail(docId,_paUsers[_pi],cur.step_name,note); }catch(_fe){console.warn('FYI email failed:',_fe)}
          }
        }
      }catch(_pae){console.warn('Prior-approver lookup failed:',_pae)}
    }
    // รอบแก้ไข (63): จดว่าใครตีกลับ ที่ขั้นไหน และบังคับลงนามใหม่หรือไม่ — ใช้ตอนผู้จัดทำส่งฉบับแก้ไข
    // DB ที่ยังไม่รัน 63 ไม่มีฟังก์ชันนี้ → ข้ามเงียบ ๆ (ส่งใหม่ = ลงนามใหม่ทั้งหมดแบบเดิม)
    if(revisionReady(doc)){
      try{await drpc('mark_revision',{p_doc:docId,p_restart:_rejRestart})}
      catch(_mre){if(!rpcFnMissing(_mre)) console.warn('mark_revision failed:',_mre)}
    }
    if(_rejUpFile){
      try{
        var _rf=_rejUpFile;
        var _rvEx=await dg('document_files','?document_id=eq.'+safeId(docId)+'&select=version&order=version.desc&limit=1');
        var _rvNext=(_rvEx.length&&_rvEx[0].version?_rvEx[0].version:0)+1;
        var _rfSafe=_rf.name.replace(/[^a-zA-Z0-9._-]/g,'_');
        var _rfPath='reject_'+Date.now()+'_'+_rfSafe;
        await upFile(_rfPath,_rf);
        await dp('document_files',{document_id:docId,file_name:'[ตีกลับ] '+_rf.name,file_path:_rfPath,file_size:_rf.size,file_type:_rf.type,uploaded_by:CU.id,version:_rvNext});
        await dp('document_history',{document_id:docId,action:'แนบไฟล์วงแก้ไข: '+_rf.name,performed_by:CU.id});
      }catch(_rfe){console.warn('Reject file upload failed:',_rfe)}
    }
  }
  if(nst==='numbering'){
    // ส่งคืนผู้จัดทำเพื่อออกเลขหนังสือ
    await dpa('documents',docId,{forwarded_to_id:doc.created_by,forwarded_at:new Date().toISOString()});
    await dp('document_history',{document_id:docId,action:'ส่งคืนผู้จัดทำเพื่อออกเลขหนังสือ',performed_by:CU.id,note:'ลายเซ็นครบทุกขั้นตอนแล้ว'})
  }
  // When completed (outgoing): forward to final_recipient or back to creator
  if(nst==='completed'){
    var _finalRecId=doc.final_recipient_id||doc.created_by;
    if(_finalRecId){
      await dpa('documents',docId,{forwarded_to_id:_finalRecId,forwarded_at:new Date().toISOString()});
      await dp('document_history',{document_id:docId,action:'ส่งเอกสารคืนผู้รับเอกสาร',performed_by:CU.id,note:doc.final_recipient_note||'เอกสารเสร็จสิ้น ส่งคืนผู้รับผิดชอบ'})
    }
  }
  // Send email notification
  try{ await sendNotifEmail(docId, action, nst, note); }catch(ne){console.warn('Email notif failed:',ne)}
  if(mw) mw.innerHTML='';
  var a=$e('dal');
  var _slaD=SETT.sla_cascade_days||3;
  var _okMsg=nst==='numbering'?'ลายเซ็นครบทุกขั้นตอนแล้ว! ระบบส่งคืนผู้จัดทำเพื่อออกเลขที่หนังสือ':nst==='completed'?'เอกสารผ่านทุกขั้นตอนแล้ว! สถานะเปลี่ยนเป็น "เสร็จสิ้น" และส่งอีเมลแจ้งทุกคนแล้ว':action==='approve'?'อนุมัติเรียบร้อยแล้ว และส่งอีเมลแจ้งผู้รับผิดชอบขั้นตอนถัดไปแล้ว':'ส่งคืนพร้อมระบุส่วนที่แก้ไขแล้ว — แจ้งผู้จัดทำทางอีเมลแล้ว (SLA '+_slaD+' วัน)';
  if(_sigFailMsg){
    // ฝังลายเซ็นไม่สำเร็จ — ต้องบอกให้ชัด และไม่เด้งหน้าอัตโนมัติ เพื่อให้อ่านข้อความทัน
    if(a) a.innerHTML=alrtH('wa','บันทึกผลการอนุมัติแล้ว แต่<strong>ฝังลายเซ็นลงไฟล์ไม่สำเร็จ</strong>: '+esc(_sigFailMsg)+
      ' — กรุณาแนบไฟล์ที่ลงนามด้วยตนเอง หรือแจ้งผู้ดูแลระบบ (บันทึกไว้ในประวัติเอกสารแล้ว)');
    _actBusy=false;
    return;
  }
  if(a) a.innerHTML=alrtH('ok',_okMsg);
  _actBusy=false;
  setTimeout(function(){nav('det',docId)},1200)
}

var _resubBusy=false;
/* ── RE-SUBMIT หลัง reject ── */
/* [UX] แทน confirm() ดิบด้วย showConfirm ของระบบ */
async function doReSubmit(docId){ // async: events.js เรียก .catch() กับค่าที่คืน
  if(_resubBusy)return;
  showConfirm(
    'ส่งเอกสารเข้าระบบอีกครั้ง?',
    'เอกสารจะเริ่มขั้นตอนอนุมัติใหม่ตั้งแต่ต้น (รวมผู้ที่เคยอนุมัติไปแล้วต้องอนุมัติใหม่) กรุณาแน่ใจว่าแก้ไขครบถ้วนแล้ว',
    function(){_doReSubmitConfirmed(docId);},
    {confirmLabel:'ส่งเข้าระบบ',confirmClass:'btn-primary',icon:'up',iconBg:'#EFF6FF',iconColor:'#2563EB'}
  );
}
async function _doReSubmitConfirmed(docId){
  if(_resubBusy)return;
  _resubBusy=true;
  try{
    var doc=(await dg('documents','?id=eq.'+safeId(docId)))[0];
    if(!doc||doc.created_by!==CU.id||!['draft','rejected'].includes(doc.status)){
      showAlert('ส่งใหม่ไม่ได้: สถานะเอกสารเปลี่ยนไปแล้ว','wa');_resubBusy=false;nav('det',docId);return;
    }
    var _rs=await restartDocWorkflow(docId);
    if(!_rs.ok){showAlert('ไม่พบขั้นตอนที่ต้องอนุมัติ','wa');_resubBusy=false;return;}
    var _note=doc.status==='rejected'?'ผู้จัดทำส่งเอกสารใหม่หลังแก้ไขแล้ว — เริ่มขั้นตอนอนุมัติใหม่ทั้งหมด':'ผู้จัดทำส่งเอกสารเข้าระบบอีกครั้ง — เริ่มขั้นตอนอนุมัติใหม่ทั้งหมด';
    await dp('document_history',{document_id:docId,action:'ส่งใหม่อีกครั้ง',performed_by:CU.id,note:_note});
    try{
      if(_rs.singleStep) await sendNotifEmail(docId,'create',_rs.status,'');
      else await sendNotifEmail(docId,'resubmit','pending','');
    }catch(ne){console.warn('Email notif failed:',ne)}
    nav('det',docId);
  }catch(e){
    showAlert('เกิดข้อผิดพลาด: '+e.message,'er');
  }finally{
    _resubBusy=false;
  }
}

/* ══ รอบแก้ไข: ส่งคืน → แก้ไข → ส่งฉบับแก้ไขในเลขเดิม (supabase/63_revision_resubmit.sql) ══ */

/* ข้อความ "ใครส่งคืน จากไหน ทำไม" — ใช้ทั้งแผงในหน้ารายละเอียดและหน้าต่างส่งฉบับแก้ไข */
function _revWhere(doc,rev,hist,aMap){
  var who=rev.by&&aMap&&aMap[rev.by]?aMap[rev.by].full_name:'';
  var o={who:who,title:'',note:''};
  if(rev.from==='recall'){
    o.title='ผู้จัดทำดึงกลับมาแก้ไข';
  }else if(rev.from==='staff'){
    o.title='เจ้าหน้าที่ส่งคืนแก้ไข'+(who?' — '+who:'');
    var h=(hist||[]).filter(function(x){return (x.action||'').indexOf('ไม่อนุมัติ — ส่งคืน')===0})[0];
    if(h&&h.note) o.note=h.note;
  }else{
    var rs=rev.rejStep;
    o.title='ส่งคืนจากขั้นตอน “'+(rs?rs.step_name:'—')+'”'+(who?' — '+who:'');
    if(rs&&rs.note) o.note=rs.note;   // doAct เก็บ "ส่วนที่ต้องแก้ — รายละเอียด" ไว้ใน note แล้ว
  }
  return o;
}

/* ไฟล์ PDF ที่จะถูกลงนาม/ประทับเลขต่อ และแก้ไขหลังถูกส่งคืนแล้วหรือยัง */
function _revFileState(files,rev){
  var pdfs=(files||[]).filter(function(f){return String(f.file_type||'').indexOf('pdf')>=0||/\.pdf$/i.test(f.file_name||'')});
  var sp=_signPdfWorkingCopy(pdfs);
  var w=sp&&sp.working;
  var fresh=!!(w&&rev&&rev.at&&w.uploaded_at&&new Date(w.uploaded_at)>new Date(rev.at));
  return {sp:sp,working:w,fresh:fresh,hasPdf:!!pdfs.length,signed:!!(w&&_isSignedFile(w))};
}

function _rRevisionPanel(doc,rev,wf,files,hist,aMap){
  var wh=_revWhere(doc,rev,hist,aMap);
  var when=rev.at?' · '+fdTime(rev.at):'';
  var noteHtml=wh.note?'<div class="rev-note">“'+esc(wh.note)+'”</div>':'';
  if(doc.created_by!==CU.id){
    var mine=rev.by&&rev.by===CU.id;
    return '<div class="al al-wa"><span class="al-icon">'+svg('undo',13)+'</span><div>'+
      '<strong>อยู่ระหว่างผู้จัดทำแก้ไข</strong> — '+esc(wh.title)+when+noteHtml+
      (mine?'<div style="margin-top:4px">เมื่อผู้จัดทำส่งฉบับแก้ไข ระบบจะแจ้งท่านทางอีเมล</div>':'')+
      '</div></div>';
  }
  var fs=_revFileState(files,rev);
  var fileLine;
  if(!fs.hasPdf) fileLine='<span class="rev-file-warn">ยังไม่มีไฟล์ PDF — อัปโหลดฉบับแก้ไขก่อนส่ง</span>';
  else if(!fs.working) fileLine='<span class="rev-file-warn">ไฟล์ PDF อยู่ในคลังเอกสาร — อัปโหลดฉบับแก้ไขเพื่อใช้ลงนามต่อ</span>';
  else fileLine='ไฟล์ที่จะใช้ต่อ: <strong>'+esc(_fileBaseName(fs.working))+'</strong> '+
    (fs.fresh?'<span class="badge b-completed">'+svg('ok',10)+' แก้แล้ว '+fdTime(fs.working.uploaded_at)+'</span>'
             :'<span class="badge badge-muted">ยังเป็นฉบับก่อนส่งคืน</span>');
  var editBtn='';
  if(fs.working&&fs.signed){
    editBtn='<button class="btn btn-soft sm" data-action="openEditor" data-path="'+esc(fs.working.file_path)+'" data-name="'+esc(fs.sp.baseName)+'" data-fid="'+fs.working.id+'" data-did="'+doc.id+'">'+svg('edit',13)+' แก้บนไฟล์ที่ลงนามแล้ว</button>';
  }
  var backTo=rev.resume===0?'ขั้นออกเลขหนังสือ':(rev.resumeStep?(' “'+esc(rev.resumeStep.step_name)+'”'):'ผู้ส่งคืน');
  return '<div class="al al-wa rev-panel"><span class="al-icon">'+svg('undo',13)+'</span><div>'+
    '<strong>เอกสารถูกส่งกลับมาให้แก้ไข</strong> — '+esc(wh.title)+when+noteHtml+
    (rev.restartRequired?'<div class="rev-flag">'+svg('warn',12)+' ผู้ส่งคืนกำหนดให้ทุกคนลงนามใหม่หลังแก้ไข</div>':'')+
    (rev.issued?'<div class="rev-flag">'+svg('pen',12)+' ใช้เลขหนังสือเดิม <strong>'+esc(doc.doc_number)+'</strong> ต่อ ไม่ต้องออกเลขใหม่</div>':'')+
    '<ol class="rev-steps">'+
      '<li><strong>แก้ไฟล์เอกสาร</strong> <span class="rev-file">'+fileLine+'</span>'+
        '<div class="rev-actions">'+
          '<button class="btn btn-soft sm" data-action="revUp">'+svg('up',13)+' อัปโหลดฉบับแก้ไข (PDF)</button>'+editBtn+
          '<button class="btn btn-soft sm" data-action="nav" data-view="edit" data-id="'+doc.id+'">'+svg('doc',13)+' แก้ข้อมูลเอกสาร</button>'+
        '</div>'+
        '<div class="rev-hint">'+
          (rev.canResume
            ?(editBtn?'<strong>แก้บนไฟล์ที่ลงนามแล้ว</strong> ลายเซ็นเดิมยังอยู่ ส่งกลับไปที่'+backTo+'ได้เลย · ':'')+
              '<strong>อัปโหลดไฟล์ใหม่ทั้งไฟล์</strong> ไฟล์ใหม่ไม่มีลายเซ็นเดิม ทุกคนต้องลงนามใหม่'
            :'ฉบับแก้ไขต้องผ่านการลงนามใหม่ตั้งแต่ขั้นที่ 2'+(rev.restartRequired?' ตามที่ผู้ส่งคืนกำหนด':'')+
              ' — อัปโหลดเป็น PDF ระบบจะใช้ไฟล์นี้ให้ทุกคนลงนาม'+(rev.issued?' แล้วประทับเลขเดิม':''))+
        '</div>'+
        '<input type="file" id="rev-up" class="hidden" accept=".pdf,application/pdf">'+
      '</li>'+
      '<li><strong>กด “ส่งฉบับแก้ไข”</strong> ที่ด้านบน'+(rev.canResume?' แล้วเลือกว่าจะส่งกลับไปที่'+backTo+' หรือให้ลงนามใหม่ทั้งหมด':'')+
        (rev.from==='recall'?'':' — ระบบแจ้ง'+(wh.who?esc(wh.who):'ผู้ส่งคืน')+'ว่าแก้ไขแล้ว')+'</li>'+
    '</ol>'+
    '</div></div>';
}

/* อัปโหลดฉบับแก้ไข — ตั้งชื่อเป็น "[แก้ไข] <ชื่อไฟล์หลัก>" ให้เข้ากลุ่มเดียวกับไฟล์ที่ลงนามอยู่
   _signPdfWorkingCopy() จึงหยิบฉบับนี้ไปลงนาม/ประทับเลขต่อ (ใหม่สุดในกลุ่ม) และหน้าไฟล์แนบแสดงเป็นฉบับปัจจุบัน
   — ปุ่ม "อัปโหลด" ปกติไม่รับไฟล์ชื่อซ้ำ ผู้ใช้จึงเคยเปลี่ยนชื่อไฟล์ก่อนอัป แล้วระบบยังลงนามบนไฟล์เก่า */
var _revUpBusy=false;
async function doRevUpload(docId,file){
  if(_revUpBusy||!file) return;
  var a=$e('dal');
  var isPdf=file.type==='application/pdf'||/\.pdf$/i.test(file.name||'');
  if(!isPdf){showAlert('ฉบับแก้ไขต้องเป็นไฟล์ PDF — ไฟล์ Word ให้บันทึกเป็น PDF ก่อน','wa');return}
  var max=(SETT.max_file_size_mb||10)*1024*1024;
  if(file.size>max){showAlert('ไฟล์ใหญ่เกิน '+(SETT.max_file_size_mb||10)+' MB ('+fsz(file.size)+')','wa');return}
  _revUpBusy=true;
  if(a) a.innerHTML='<div class="al al-busy"><span class="sp sp-dark"></span><span> กำลังอัปโหลดฉบับแก้ไข: '+esc(file.name)+'</span></div>';
  try{
    var pdfs=await dg('document_files','?document_id=eq.'+safeId(docId)+'&file_type=like.application%2Fpdf');
    if(!Array.isArray(pdfs)) pdfs=[];
    var sp=_signPdfWorkingCopy(pdfs);
    var base=sp?sp.baseName:file.name;
    var grp=pdfs.filter(function(f){return _signFileBaseName(f)===base});
    var ver=grp.reduce(function(m,f){return Math.max(m,f.version||1)},0)+1;
    var path='revised_'+Date.now()+'_'+file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
    await upFile(path,file);
    await dp('document_files',{document_id:docId,file_name:'[แก้ไข] '+base,file_path:path,file_size:file.size,file_type:'application/pdf',uploaded_by:CU.id,version:ver});
    await dp('document_history',{document_id:docId,action:'อัปโหลดฉบับแก้ไข: '+file.name,performed_by:CU.id,note:'ใช้แทน '+base+' ในการลงนามต่อ'});
    _revUpBusy=false;
    nav('det',docId).then(function(){var b=$e('dal');if(b)b.innerHTML=alrtH('ok','อัปโหลดฉบับแก้ไขแล้ว — ตรวจไฟล์ แล้วกด “ส่งฉบับแก้ไข”')}).catch(function(){});
  }catch(e){
    _revUpBusy=false;
    if(a) a.innerHTML=alrtH('er','อัปโหลดฉบับแก้ไขไม่สำเร็จ: '+esc(e.message||String(e)));
  }
}

/* หน้าต่างส่งฉบับแก้ไข — ผู้จัดทำเลือกเองว่าจะกลับไปที่ผู้ส่งคืน (ลายเซ็นเดิมคงอยู่) หรือให้ลงนามใหม่ทั้งหมด
   ไม่เลือกให้ล่วงหน้าเมื่อเลือกได้ทั้งสองทาง: ถ้าอัปไฟล์ใหม่ทั้งไฟล์แต่เลือกกลับไปที่ผู้ส่งคืน
   ฉบับสุดท้ายจะขาดลายเซ็นของคนก่อนหน้า — ต้องให้ผู้จัดทำตัดสินจากวิธีที่ตัวเองแก้จริง */
var _rsbCtx=null;
async function showResubmitModal(docId){
  var mw=$e('mwrap'); if(!mw) return;
  var rs=await Promise.all([
    dg('documents','?id=eq.'+safeId(docId)),
    dg('workflow_steps','?document_id=eq.'+safeId(docId)+'&order=step_number'),
    dg('document_files','?document_id=eq.'+safeId(docId)),
    dg('document_history','?document_id=eq.'+safeId(docId)+'&order=performed_at.desc&limit=30')
  ]);
  var doc=(rs[0]||[])[0], wf=Array.isArray(rs[1])?rs[1]:[], files=Array.isArray(rs[2])?rs[2]:[], hist=Array.isArray(rs[3])?rs[3]:[];
  if(!doc||doc.created_by!==CU.id||['draft','rejected'].indexOf(doc.status)<0){
    showAlert('ส่งฉบับแก้ไขไม่ได้: สถานะเอกสารเปลี่ยนไปแล้ว','wa');nav('det',docId);return;
  }
  var rev=revisionInfo(doc,wf);
  if(!rev) return doReSubmit(docId);   // ฉบับร่างธรรมดา → ส่งเข้าระบบแบบเดิม
  var ids=[rev.by,rev.resumeStep&&rev.resumeStep.assigned_to].filter(Boolean);
  var um={};
  if(ids.length){
    var us=await dg('user_directory','?id=in.('+ids.map(safeId).join(',')+')&select=id,full_name');
    (Array.isArray(us)?us:[]).forEach(function(u){um[u.id]=u});
  }
  var wh=_revWhere(doc,rev,hist,um);
  var fs=_revFileState(files,rev);
  _rsbCtx={by:rev.by,from:rev.from,resume:rev.resume};

  var resumeTitle, resumeDesc;
  if(rev.resume===0){
    resumeTitle='ลายเซ็นครบแล้ว — '+(rev.issued?'ประทับเลขเดิม '+esc(doc.doc_number):'ไปขั้นออกเลขหนังสือ')+' แล้วส่งเข้าคิวเจ้าหน้าที่';
    resumeDesc='ไม่ต้องมีใครลงนามซ้ำ · เลือกข้อนี้เมื่อแก้บนไฟล์ที่ลงนามแล้ว (ลายเซ็นทุกคนยังอยู่ในไฟล์)';
  }else{
    var rsName=rev.resumeStep&&um[rev.resumeStep.assigned_to]?um[rev.resumeStep.assigned_to].full_name:'';
    resumeTitle='ส่งกลับไปที่ “'+esc(rev.resumeStep?rev.resumeStep.step_name:'')+'”'+(rsName?' ('+esc(rsName)+')':'');
    resumeDesc='ผู้ที่ลงนามแล้ว '+rev.signedCount+' คนไม่ต้องลงนามซ้ำ · เลือกข้อนี้เมื่อแก้บนไฟล์ที่ลงนามแล้ว (ลายเซ็นเดิมยังอยู่ในไฟล์)';
  }
  /* ไฟล์ล่าสุดมาจาก "อัปโหลดฉบับแก้ไข" (ไม่ใช่ตัวแก้ไข PDF บนไฟล์ที่ลงนามแล้ว) — ส่วนใหญ่คือไฟล์ใหม่ทั้งไฟล์
     ที่ไม่มีลายเซ็นเดิม ถ้ายังเลือกกลับไปต่อ ฉบับสุดท้ายจะขาดลายเซ็นคนก่อนหน้า จึงเตือนในตัวเลือกนั้นเอง
     (ไม่ห้าม — ผู้ใช้อาจแก้ไฟล์ที่ลงนามแล้วในโปรแกรมอื่นแล้วอัปกลับมา ลายเซ็นยังอยู่ครบ) */
  if(rev.canResume&&fs.fresh&&/^revised_/.test((fs.working&&fs.working.file_path)||'')){
    resumeDesc+='<span class="rsb-opt-warn">'+svg('warn',11)+' ไฟล์ล่าสุดเป็นไฟล์ที่อัปโหลดใหม่ — เลือกข้อนี้เฉพาะเมื่อไฟล์นั้นมีลายเซ็นเดิมครบทุกคน</span>';
  }
  var showResume=rev.canResume||(rev.restartRequired&&rev.resume!==null);
  var resumeOpt=showResume?
    '<label class="rsb-opt'+(rev.canResume?'':' rsb-opt-off')+'">'+
      '<input type="radio" name="rsb-mode" value="resume" onchange="_rsbPick()"'+(rev.canResume?'':' disabled')+'>'+
      '<span><span class="rsb-opt-title">'+resumeTitle+'</span>'+
      '<span class="rsb-opt-desc">'+(rev.canResume?resumeDesc:'เลือกไม่ได้ — ผู้ส่งคืนกำหนดให้ทุกคนลงนามใหม่')+'</span></span></label>':'';
  var restartOpt=
    '<label class="rsb-opt">'+
      '<input type="radio" name="rsb-mode" value="restart" onchange="_rsbPick()"'+(rev.canResume?'':' checked')+'>'+
      '<span><span class="rsb-opt-title">ให้ลงนามใหม่ทั้งหมดตั้งแต่ขั้นที่ 2</span>'+
      '<span class="rsb-opt-desc">เลือกข้อนี้เมื่ออัปโหลดไฟล์ใหม่ทั้งไฟล์ — ทุกคนลงนามบนฉบับแก้ไข'+(rev.issued?' แล้วประทับเลขเดิม '+esc(doc.doc_number):'')+'</span></span></label>';
  var fileWarn='';
  if(!fs.hasPdf||!fs.working) fileWarn='<div class="al al-er al-sm"><span class="al-icon">'+svg('warn',12)+'</span><span>ยังไม่มีไฟล์ PDF ที่ใช้ลงนามต่อได้ — ปิดหน้าต่างนี้แล้วกด “อัปโหลดฉบับแก้ไข” ก่อน</span></div>';
  else if(!fs.fresh&&rev.from!=='recall') fileWarn='<div class="al al-wa al-sm"><span class="al-icon">'+svg('warn',12)+'</span><span>ยังไม่ได้อัปโหลดหรือแก้ไฟล์หลังถูกส่งคืน — ไฟล์ที่จะใช้ต่อยังเป็นฉบับเดิม ('+esc(_fileBaseName(fs.working))+')</span></div>';
  mw.innerHTML=[
    '<div class="mo"><div class="modal" style="max-width:560px">',
    '<div class="modal-head"><span class="modal-title">'+svg('up',14)+' ส่งฉบับแก้ไข</span>',
    '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>',
    '<div class="modal-body">',
    '<div class="rsb-from">'+svg('undo',12)+' '+esc(wh.title)+(wh.note?'<div class="rev-note">“'+esc(wh.note)+'”</div>':'')+'</div>',
    fileWarn,
    '<div class="fl" style="margin:12px 0 8px">ส่งฉบับแก้ไขต่ออย่างไร <span class="req">*</span></div>',
    resumeOpt+restartOpt,
    '<div class="fg" style="margin-top:14px"><label class="fl">สิ่งที่แก้ไข'+(wh.who?' (แจ้ง '+esc(wh.who)+')':'')+'</label>',
    '<textarea class="fi" id="rsb-note" rows="2" placeholder="เช่น แก้ชื่อโครงการในย่อหน้าแรก และวันที่จัดกิจกรรม"></textarea></div>',
    '</div>',
    '<div class="modal-foot">',
    '<button class="btn btn-soft" data-action="closeModal">ยกเลิก</button>',
    '<button class="btn btn-primary" id="rsb-go" data-action="doResubmitRevision" data-id="'+docId+'"'+(rev.canResume||!fs.working?' disabled':'')+'>'+svg('up',13)+' ส่งฉบับแก้ไข</button>',
    '</div></div></div>'
  ].join('');
  _rsbPick();
}
function _rsbPick(){
  var b=$e('rsb-go'); if(!b) return;
  b.disabled=!document.querySelector('input[name="rsb-mode"]:checked');
}

var _rsbBusy=false;
async function doResubmitRevision(docId){
  if(_rsbBusy) return;
  var m=document.querySelector('input[name="rsb-mode"]:checked');
  if(!m){showAlert('กรุณาเลือกว่าจะส่งฉบับแก้ไขต่ออย่างไร','wa');return}
  // อ่านค่าฟอร์มก่อนเปลี่ยน mwrap เป็นสปินเนอร์ (ดู showConfirm ใน CLAUDE.md)
  var mode=m.value, note=(gv('rsb-note')||'').trim(), ctx=_rsbCtx||{};
  _rsbBusy=true;
  var mw=$e('mwrap');
  if(mw) mw.innerHTML='<div class="mo"><div class="modal"><div class="modal-body text-center py-10"><div class="sp sp-dark w-8 h-8 border-[3px] mx-auto"></div><p class="mt-4 text-[#a89e99]">กำลังส่งฉบับแก้ไข...</p></div></div></div>';
  try{
    var res=await resubmitRevision(docId,mode,note);
    var told=false;
    try{told=await _notifyRevisionResubmitted(docId,res,note,ctx)}catch(ne){console.warn('Revision notify failed:',ne)}
    if(mw) mw.innerHTML='';
    var msg=res.status==='numbering'
      ?'ส่งฉบับแก้ไขแล้ว — ลายเซ็นครบ กด “'+(res.mode==='resume'?'ประทับเลขเดิม':'ออกเลขหนังสือ')+'” เพื่อส่งเข้าคิวเจ้าหน้าที่'
      :res.mode==='resume'?'ส่งฉบับแก้ไขกลับไปที่ผู้ส่งคืนแล้ว — ผู้ที่ลงนามแล้วไม่ต้องลงนามซ้ำ'
      :'ส่งฉบับแก้ไขแล้ว — เริ่มลงนามใหม่ตั้งแต่ขั้นที่ 2';
    if(told) msg+=' · แจ้งผู้ส่งคืนแล้ว';
    nav('det',docId).then(function(){var a=$e('dal');if(a)a.innerHTML=alrtH('ok',msg)}).catch(function(){});
  }catch(e){
    if(mw) mw.innerHTML='';
    var em=String(e&&e.message||e);
    var th=/restart required/.test(em)?'ผู้ส่งคืนกำหนดให้ทุกคนลงนามใหม่ — กรุณาเลือก “ให้ลงนามใหม่ทั้งหมด”'
      :/earlier steps not signed|no resume point/.test(em)?'ส่งกลับไปที่ผู้ส่งคืนไม่ได้ เพราะขั้นตอนก่อนหน้าลงนามไม่ครบ (อาจแก้รายชื่อผู้ลงนามไปแล้ว) — กรุณาเลือก “ให้ลงนามใหม่ทั้งหมด”'
      :/not in revision|only creator/.test(em)?'ส่งฉบับแก้ไขไม่ได้: สถานะเอกสารเปลี่ยนไปแล้ว กรุณาโหลดหน้าใหม่'
      :'ส่งฉบับแก้ไขไม่สำเร็จ: '+em;
    showAlert(th,'er');
  }finally{
    _rsbBusy=false;
  }
}

/* แจ้งเตือนหลังส่งฉบับแก้ไข
   - เอกสารกลับเข้าขั้นลงนาม → แจ้ง "ถึงคิว" ผู้ถือขั้นที่เปิด (อีเมล + LINE) ระบุว่าเป็นฉบับแก้ไขพร้อมสิ่งที่แก้
   - ผู้ส่งคืนได้อีเมลแจ้งกลับเสมอ เว้นแต่เอกสารกลับไปถึงคิวเขาเอง (ได้แจ้งถึงคิวข้างบนแล้ว) หรือเป็นผู้จัดทำเอง (ดึงกลับ)
   - กลับไปขั้นออกเลข = คิวของผู้จัดทำเอง (คนที่กดอยู่) ไม่ต้องแจ้ง · คืน true ถ้าแจ้งผู้ส่งคืนสำเร็จ */
async function _notifyRevisionResubmitted(docId,res,note,ctx){
  var by=res.returned_by||ctx.by||null;
  var act=null;
  if(res.status==='pending'){
    try{await sendNotifEmail(docId,'resubmit','pending',note,{revised:true})}catch(e){console.warn('Turn notify failed:',e)}
    var st=await dg('workflow_steps','?document_id=eq.'+safeId(docId)+'&status=eq.active&order=step_number&limit=1');
    act=Array.isArray(st)?st[0]:null;
  }else if(res.status==='numbering'&&by===null){
    return false;
  }
  if(!by||by===CU.id) return false;
  if(act&&act.assigned_to===by) return true;   // กลับไปถึงคิวผู้ส่งคืน — แจ้งถึงคิวไปแล้ว
  var nextText=res.status==='numbering'
    ?'ลายเซ็นครบแล้ว — ผู้จัดทำกำลังประทับเลขหนังสือและจะส่งเข้าคิวเจ้าหน้าที่อีกครั้ง'
    :res.mode==='restart'?'เริ่มลงนามใหม่ทั้งหมด'+(act?' — ขณะนี้อยู่ที่ขั้นตอน “'+act.step_name+'”':'')+' · เมื่อถึงคิวท่านจะได้รับแจ้งอีกครั้ง'
    :(act?'ขณะนี้อยู่ที่ขั้นตอน “'+act.step_name+'”':'กลับเข้าขั้นตอนลงนาม');
  return await sendRevisedNotice(docId,by,{note:note,nextText:nextText,status:res.status});
}

var _recallBusy=false;
/* ── RECALL — ผู้จัดทำดึงเอกสารกลับมาแก้ไข ──
   ก่อนรัน 63: ดึงได้เฉพาะตอนรอลงนาม และล้างขั้นตอนทั้งหมด (ทุกคนลงนามใหม่)
   หลังรัน 63 (recall_for_revision): ลายเซ็นที่ได้แล้วอยู่ครบ ดึงได้ตั้งแต่รอลงนาม รอออกเลข
   จนถึงหลังออกเลขแต่เจ้าหน้าที่ยังไม่กดรับเรื่อง (เลขเดิมคงอยู่) — ตอนส่งฉบับแก้ไขค่อยเลือกว่าจะให้ลงนามใหม่หรือไม่ */
async function _recallAcceptedNow(doc){
  if(!doc||doc.status!=='completed') return false;
  if(doc.accepted_at&&acceptIsCurrent(doc.accepted_at,doc.forwarded_at)) return true;
  var h=await dg('document_history','?document_id=eq.'+safeId(doc.id)+'&action=eq.'+encodeURIComponent('เจ้าหน้าที่รับเอกสาร')+'&order=performed_at.desc&limit=1');
  return Array.isArray(h)&&!!h[0]&&acceptIsCurrent(h[0].performed_at,doc.forwarded_at);
}
async function doRecall(docId){
  if(_recallBusy)return;
  var doc=(await dg('documents','?id=eq.'+safeId(docId)))[0]||{};
  var keep=revisionReady(doc);
  var msg;
  if(!keep){
    msg='เอกสารจะกลับเป็นฉบับร่างและรีเซ็ตขั้นตอนอนุมัติทั้งหมด ผู้ที่เคยอนุมัติหรือถืองานอยู่จะไม่เห็นงานนี้จนกว่าจะส่งเข้าระบบอีกครั้ง';
  }else if(doc.status==='numbering'){
    msg='เอกสารจะกลับมาให้ท่านแก้ไขก่อนออกเลข — ลายเซ็นที่ได้แล้วยังอยู่ครบ เมื่อแก้เสร็จกด “ส่งฉบับแก้ไข” แล้วเลือกได้ว่าจะไปออกเลขต่อเลย หรือให้ลงนามใหม่ทั้งหมด';
  }else if(doc.status==='completed'){
    msg='เอกสารจะถูกดึงออกจากคิวเจ้าหน้าที่กลับมาให้ท่านแก้ไข — เลขหนังสือ '+(doc.doc_number||'')+' และวันที่เดิมยังคงใช้ต่อ ลายเซ็นที่ได้แล้วยังอยู่ครบ เมื่อแก้เสร็จกด “ส่งฉบับแก้ไข”';
  }else{
    msg='เอกสารจะกลับมาให้ท่านแก้ไข ผู้ที่ถืองานอยู่จะไม่เห็นงานนี้จนกว่าจะส่งฉบับแก้ไข — ผู้ที่ลงนามไปแล้วไม่ต้องลงนามซ้ำ ถ้าท่านแก้บนไฟล์ที่ลงนามแล้ว (เลือกตอนส่งฉบับแก้ไข)';
  }
  showConfirm(
    'ดึงเอกสารกลับมาแก้ไข?',
    msg,
    function(){_doRecallConfirmed(docId);},
    {confirmLabel:'ดึงกลับมาแก้ไข',confirmClass:'btn-danger',icon:'undo',iconBg:'#FFFBEB',iconColor:'#D97706'}
  );
}
async function _doRecallConfirmed(docId){
  if(_recallBusy)return;
  _recallBusy=true;
  try{
    // อ่านสถานะสด ๆ อีกรอบ — ระหว่างหน้าเปิดค้าง อาจมีคนอนุมัติ/ออกเลข/เจ้าหน้าที่กดรับไปแล้ว
    var doc=(await dg('documents','?id=eq.'+safeId(docId)))[0];
    var wf=doc?await dg('workflow_steps','?document_id=eq.'+safeId(docId)+'&order=step_number'):[];
    var acc=doc?await _recallAcceptedNow(doc):false;
    if(!doc||!canRecallDoc(doc,wf,acc)){
      showAlert(acc?'ดึงกลับไม่ได้: เจ้าหน้าที่รับเรื่องไปแล้ว — ขอให้เจ้าหน้าที่ “ส่งคืนแก้ไข” แทน':'ดึงกลับไม่ได้: สถานะเอกสารเปลี่ยนไปแล้ว','wa');
      _recallBusy=false;nav('det',docId);return
    }
    var rpcRes=await recallDocumentRpc(docId);
    var _notifyIds={};
    (rpcRes.notify_ids||[]).forEach(function(uid){_notifyIds[uid]=true});
    if(doc.notify_step!==false&&settOn('notify_fyi',false)){   // แจ้งดึงกลับ = เพื่อทราบ (2026-10-04)
      for(var uid in _notifyIds){
        try{
          var _ru=await dg('user_directory','?id=eq.'+safeId(uid)+'&select=id,full_name,contact_email,email');
          var _u=Array.isArray(_ru)?_ru[0]:null;
          var _em=_u?(_u.contact_email||_u.email):'';
          var _subj=(SETT.email_prefix||'[กนค.]')+' ↩ ผู้จัดทำดึงเอกสารกลับ: '+(doc.title||'');
          if(_u&&_em&&_em.includes('@')&&!_em.includes('@gnk.student')){
            var _body='เรียน '+esc(_u.full_name)+',<br><br>เอกสารเรื่อง "'+esc(doc.title||'')+'" ถูกผู้จัดทำดึงกลับไปแก้ไขแล้ว ไม่ต้องดำเนินการใด ๆ หากส่งเข้าระบบใหม่จะมีอีเมลแจ้งอีกครั้ง';
            var _er=await sendEmailEdge({to:_em,subject:_subj,html:_body,documentId:docId,recipientUserId:_u.id});
            if(_er.ok&&typeof showEmailToast==='function') showEmailToast(_em,_subj);
            await logNotifRow({document_id:docId,recipient_id:_u.id,recipient_email:_em,subject:_subj,body:_body,notification_type:'recall',status:_er.ok?'sent':'failed',sent_at:new Date().toISOString()});
          }
        }catch(ne){console.warn('Recall notify failed:',ne)}
      }
    }
    var _okMsg=revisionReady(doc)
      ?'ดึงเอกสารกลับมาแก้ไขแล้ว — แก้ไฟล์ตามขั้นตอนในกรอบสีเหลือง แล้วกด “ส่งฉบับแก้ไข”'
      :'ดึงเอกสารกลับเรียบร้อยแล้ว กด "ส่งเข้าระบบอีกครั้ง" เพื่อเริ่ม Flow ใหม่ได้เลย';
    nav('det',docId).then(function(){var a=$e('dal');if(a)a.innerHTML=alrtH('ok',_okMsg)}).catch(function(){});
  }catch(e){
    var em=String(e&&e.message||e);
    showAlert(/already accepted/.test(em)?'ดึงกลับไม่ได้: เจ้าหน้าที่รับเรื่องไปแล้ว — ขอให้เจ้าหน้าที่ “ส่งคืนแก้ไข” แทน':'เกิดข้อผิดพลาด: '+em,'er');
  }finally{
    _recallBusy=false;
  }
}

/* ─── ยกเลิกเอกสาร ───────────────────────────────────────────────────────────
   ใช้เมื่อโครงการไม่ได้จัด/ไม่ต้องเสนอแล้ว — ต่างจาก "ลบเอกสาร" (แอดมินเท่านั้น) ตรงที่
   เก็บเอกสารและลายเซ็นที่ผ่านมาไว้เป็นหลักฐาน ไม่ทำลายประวัติ
   ทำได้เฉพาะก่อนออกเลขหนังสือจริง จึงไม่มีปัญหาเลขที่หายจากลำดับ (ดู CANCELLABLE_ST) */
async function showCancelDocModal(docId){
  var mw=$e('mwrap'); if(!mw)return;
  var doc=(await dg('documents','?id=eq.'+safeId(docId)))[0]||{};
  // เอกสารที่ยื่นเข้าคณะไปแล้วต้องเตือนแรงกว่า — ระบบนี้ดึงเอกสารกลับจากคณะให้ไม่ได้
  var posted=POSTED_ST.indexOf(doc.status)!==-1;
  // เอกสารที่ยกเลิกแล้วถูกลบทิ้งถาวรโดยงานกลางคืน (supabase/54_purge_cancelled_docs.mjs) หลัง
  // SETT.cancel_purge_days วัน — บอกเลขเดียวกับที่สคริปต์ใช้ ผู้ใช้จะได้รู้ว่ามีเวลาเปลี่ยนใจแค่ไหน
  var _purgeDays=+SETT.cancel_purge_days; if(isNaN(_purgeDays)) _purgeDays=3;
  var _postedWarn=posted
    ? '<div class="al al-er" style="margin-bottom:10px"><span class="al-icon">'+svg('warn',13)+'</span>'
      +'<span><strong>เอกสารนี้ออกเลขหนังสือและนำส่งออกไปแล้ว</strong>'
      +'<div style="margin-top:3px">การกดยกเลิกที่นี่เปลี่ยนแค่สถานะในระบบนี้ <strong>ไม่ได้ดึงเอกสารกลับจากคณะ/มหาวิทยาลัย</strong> — ต้องแจ้งยกเลิกกับเจ้าหน้าที่ที่รับเรื่องด้วยตนเองอีกทางหนึ่ง</div>'
      +'<div style="margin-top:3px">เลขที่ '+esc(doc.doc_number||'—')+' จะไม่ถูกนำไปใช้ซ้ำ แม้เอกสารจะถูกลบไปแล้ว</div></span></div>'
    : '';
  var _purgeNote=_purgeDays>0
    ? '<strong>ระบบจะลบเอกสารนี้ทิ้งถาวรโดยอัตโนมัติหลังจากยกเลิกครบ '+_purgeDays+' วัน</strong> (ไฟล์ ลายเซ็น และประวัติทั้งหมด) · ภายใน '+_purgeDays+' วันนี้ ผู้ดูแลระบบยังเปลี่ยนสถานะกลับมาเดินเรื่องต่อได้'
    : 'ลายเซ็นและประวัติทั้งหมดจะถูกเก็บไว้เป็นหลักฐาน · หากต้องการนำกลับมาใช้ ผู้ดูแลระบบเปลี่ยนสถานะกลับได้';
  mw.innerHTML=[
    '<div class="mo"><div class="modal">',
    '<div class="modal-head"><span class="modal-title">'+svg('x',14)+' ยกเลิกเอกสาร</span>',
    '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>',
    '<div class="modal-body">',
    _postedWarn,
    '<div class="al al-wa" style="margin-bottom:10px"><span class="al-icon">'+svg('warn',13)+'</span>',
    '<span>เอกสารจะถูกปิดถาวรและไม่สามารถเดินเรื่องต่อได้ ผู้ที่ยังค้างงานอยู่จะไม่เห็นงานนี้อีก</span></div>',
    '<div class="al '+(_purgeDays>0?'al-er':'al-in')+'" style="margin-bottom:14px;font-size:12px"><span class="al-icon">'+svg(_purgeDays>0?'trash':'info',13)+'</span>',
    '<span>'+_purgeNote+'</span></div>',
    '<div class="fg"><label class="fl">เหตุผลที่ยกเลิก <span class="req">*</span></label>',
    '<textarea class="fi" id="cancel-doc-note" rows="3" placeholder="เช่น โครงการไม่ได้จัด / เปลี่ยนแผนการดำเนินงาน..."></textarea></div>',
    '</div>',
    '<div class="modal-foot">',
    '<button class="btn btn-soft" data-action="closeModal">ไม่ยกเลิก</button>',
    '<button class="btn btn-danger" data-action="doCancelDoc" data-id="'+docId+'">'+svg('x',13)+' ยืนยันยกเลิกเอกสาร</button>',
    '</div></div></div>'
  ].join('');
}

var _cancelDocBusy=false;
/* ── เปลี่ยนผู้ลงนาม — เจ้าหน้าที่/แอดมิน/นักพัฒนา ──
   ผู้ลงนามลาออก บัญชีหมดอายุ (กนค. หมดอายุพร้อมกันทั้งชุด) หรือถูกลบ → ขั้นตอนค้างโดยไม่มีใครกดได้
   เดิมแก้ได้เฉพาะเครื่องมือใน Dev Panel · ใช้ reassign_workflow_step (67) ถ้ามี ไม่งั้น PATCH ตรง
   (RLS workflow_steps_update ให้ is_admin()/is_dev() แก้ได้อยู่แล้ว) · ข้อความ 'เปลี่ยนผู้ลงนาม' ตรงกับฝั่ง SQL */
var REASSIGN_DOC_ST=['draft','pending','rejected'];
function _canReassignSteps(){return !!CU&&['ROLE-STF','ROLE-SYS','ROLE-DEV'].includes(CU.role_code)}
function _canReassignStep(doc,s){
  return _canReassignSteps()&&!!doc&&REASSIGN_DOC_ST.indexOf(doc.status)>=0&&!!s&&s.step_number>1&&(s.status==='pending'||s.status==='active');
}
async function showReassignStep(stepId){
  var w=$e('mwrap'); if(!w) return;
  var st=(await dg('workflow_steps','?id=eq.'+safeId(stepId)))[0];
  var doc=st?(await dg('documents','?id=eq.'+safeId(st.document_id)))[0]:null;
  if(!_canReassignStep(doc,st)){showAlert('เปลี่ยนผู้ลงนามขั้นตอนนี้ไม่ได้แล้ว — สถานะเอกสารหรือขั้นตอนเปลี่ยนไป','wa');return}
  var users=dirUsableList(await dg('user_directory','?is_active=eq.true&approval_status=eq.approved&order=full_name'))
    .filter(function(u){return u.id!==st.assigned_to});
  var cur=st.assigned_to?((await dg('user_directory','?id=eq.'+safeId(st.assigned_to)+'&select=*'))[0]||null):null;
  var why=st.assigned_to?dirUnusableWhy(cur):'ไม่มีผู้รับผิดชอบ';
  w.innerHTML='<div class="mo"><div class="modal" style="max-width:460px">'+
    '<div class="modal-head"><span class="modal-title">'+svg('users',14)+' เปลี่ยนผู้ลงนาม</span>'+
    '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>'+
    '<div class="modal-body">'+
      '<div class="text-[13px] leading-relaxed mb-3">ขั้นตอนที่ '+st.step_number+': <strong>'+esc(st.step_name||'')+'</strong><br>'+
      'ผู้ลงนามปัจจุบัน: <strong>'+esc(cur?cur.full_name:'—')+'</strong>'+(why?' <span class="text-[#B91C1C]">('+esc(why)+')</span>':'')+'</div>'+
      '<div class="fg"><label class="fl">ผู้ลงนามคนใหม่ *</label><select class="fi" id="rs-user">'+
        _wfPersonOptsHtml('','— เลือกผู้ลงนามคนใหม่ —',{list:users,keepSelf:true})+'</select></div>'+
      '<div class="fg"><label class="fl">เหตุผล *</label><textarea class="fi" id="rs-note" rows="2" placeholder="เช่น ลาออก / บัญชีหมดอายุ / มอบหมายผู้รักษาการ"></textarea></div>'+
      '<div class="al al-in text-xs"><span class="al-icon">'+svg('info',13)+'</span><span>'+
        (st.status==='active'?'ขั้นตอนนี้กำลังรออยู่ — ผู้ลงนามคนใหม่จะได้รับแจ้งทันที และได้กำหนดเวลาใหม่นับจากวันนี้':'ผู้ลงนามคนใหม่จะได้รับแจ้งเมื่อเอกสารถึงขั้นตอนนี้')+
        ' · บันทึกไว้ในประวัติเอกสาร</span></div>'+
      '<div id="rs-al"></div>'+
    '</div>'+
    '<div class="modal-foot"><button class="btn btn-soft" data-action="closeModal">ยกเลิก</button>'+
    '<button class="btn btn-primary" data-action="doReassignStep" data-id="'+stepId+'">'+svg('ok',13)+' บันทึก</button></div>'+
  '</div></div>';
  _lcr();
}
var _reassignBusy=false;
async function doReassignStep(stepId){
  if(_reassignBusy) return;
  var uid=gv('rs-user'), note=(gv('rs-note')||'').trim(), al=$e('rs-al');
  if(!uid){ if(al) al.innerHTML=alrtH('er','กรุณาเลือกผู้ลงนามคนใหม่'); return }
  if(!note){ if(al) al.innerHTML=alrtH('er','กรุณาระบุเหตุผล'); return }
  _reassignBusy=true;
  var w=$e('mwrap');
  if(w) w.innerHTML='<div class="mo"><div class="modal"><div class="modal-body text-center py-10"><div class="sp sp-dark w-8 h-8 border-[3px] mx-auto"></div><p class="mt-4 text-[#a89e99]">กำลังเปลี่ยนผู้ลงนาม...</p></div></div></div>';
  var docId=null;
  try{
    var st=(await dg('workflow_steps','?id=eq.'+safeId(stepId)))[0];
    if(!st) throw new Error('ไม่พบขั้นตอนนี้');
    docId=st.document_id;
    var isActive=st.status==='active', viaRpc=false;
    try{
      var rr=await drpc('reassign_workflow_step',{p_step:stepId,p_user:uid,p_note:note});
      viaRpc=true; isActive=!!(rr&&rr.active);
    }catch(e){
      if(!rpcFnMissing(e)){
        var m=e.message||'';
        if(/not usable/i.test(m)) throw new Error('บัญชีผู้ลงนามคนใหม่ใช้งานไม่ได้ (ปิดอยู่/หมดอายุ/ยังไม่อนุมัติ)');
        if(/finished|status/i.test(m)) throw new Error('สถานะเอกสารหรือขั้นตอนเปลี่ยนไปแล้ว กรุณาเปิดเอกสารใหม่');
        throw e;
      }
    }
    if(!viaRpc){   // ยังไม่ได้รัน 67
      var doc=(await dg('documents','?id=eq.'+safeId(docId)))[0];
      if(!_canReassignStep(doc,st)) throw new Error('สถานะเอกสารหรือขั้นตอนเปลี่ยนไปแล้ว กรุณาเปิดเอกสารใหม่');
      var nu=(await dg('user_directory','?id=eq.'+safeId(uid)+'&select=*'))[0];
      if(!dirUsable(nu)) throw new Error('บัญชีผู้ลงนามคนใหม่ใช้งานไม่ได้ (ปิดอยู่/หมดอายุ/ยังไม่อนุมัติ)');
      var ou=st.assigned_to?((await dg('user_directory','?id=eq.'+safeId(st.assigned_to)+'&select=full_name'))[0]||null):null;
      var b={assigned_to:uid}; if(isActive) b.deadline_datetime=stepDeadline(st.deadline_days);
      await dpa('workflow_steps',stepId,b);
      await dp('document_history',{document_id:docId,action:'เปลี่ยนผู้ลงนาม',performed_by:CU.id,
        note:'ขั้นตอนที่ '+st.step_number+' ('+(st.step_name||'')+'): '+(ou?ou.full_name:'ไม่มีผู้รับผิดชอบ')+' → '+nu.full_name+' — '+note});
    }
    // ขั้นที่กำลังรอ → แจ้ง "ถึงคิวท่านแล้ว" ผู้ลงนามคนใหม่ (อีเมล + LINE ตามกติกา _shouldSendLineForTurn)
    if(isActive){ try{ await sendNotifEmail(docId,'approve','pending','เปลี่ยนผู้ลงนาม: '+note); }catch(ne){console.warn('reassign notify failed:',ne)} }
    if(w) w.innerHTML='';
    nav('det',docId).then(function(){showAlert('เปลี่ยนผู้ลงนามเรียบร้อยแล้ว'+(isActive?' — แจ้งผู้ลงนามคนใหม่แล้ว':''),'ok')}).catch(function(){});
  }catch(e){
    if(w) w.innerHTML='';
    showAlert('เปลี่ยนผู้ลงนามไม่สำเร็จ: '+(e.message||e),'er');
  }finally{ _reassignBusy=false; }
}

async function doCancelDoc(docId){
  if(_cancelDocBusy)return;
  var note=(gv('cancel-doc-note')||'').trim();
  if(!note){showAlert('กรุณาระบุเหตุผลที่ยกเลิก','wa');return}
  _cancelDocBusy=true;
  var mw=$e('mwrap');
  if(mw)mw.innerHTML='<div class="mo"><div class="modal"><div class="modal-body text-center py-10"><div class="sp sp-dark w-8 h-8 border-[3px] mx-auto"></div><p class="mt-4 text-[#a89e99]">กำลังยกเลิกเอกสาร...</p></div></div></div>';
  try{
    // อ่านสถานะสดก่อนเสมอ — กันกรณีมีคนอนุมัติ/ออกเลขไปแล้วระหว่างที่หน้านี้เปิดค้าง
    var doc=(await dg('documents','?id=eq.'+safeId(docId)))[0];
    if(!doc||!canCancelDoc(doc)){
      if(mw)mw.innerHTML='';
      showAlert('ยกเลิกไม่ได้: สถานะเอกสารเปลี่ยนไปแล้ว','wa');
      _cancelDocBusy=false;nav('det',docId);return;
    }
    var wf=await dg('workflow_steps','?document_id=eq.'+safeId(docId)+'&order=step_number');
    if(!Array.isArray(wf)) wf=[];
    // ปิดเฉพาะขั้นตอนที่ยัง "เปิดค้าง" อยู่จริง (pending/active) เท่านั้น
    // done กับ rejected เป็นผลลัพธ์ที่จบแล้ว ต้องคงไว้เป็นหลักฐานว่าใครเซ็น/ใครตีกลับ
    // และต้องเคลียร์ active ให้หมด ไม่งั้นงานยังค้างในกระดิ่ง/หน้า "งานของฉัน" ซึ่งกรองด้วย step status ล้วน
    var _openSteps=wf.filter(function(s){return s.status==='pending'||s.status==='active'});
    /* ทำใน transaction เดียวด้วย cancel_document (67_workflow_safety.sql) — เดิม PATCH ทีละขั้น แล้วเอกสาร แล้วประวัติ
       ล้มกลางทาง = ขั้นตอนถูกยกเลิกบางส่วนแต่เอกสารยังรอลงนาม (งานหายจากกระดิ่งของบางคน) */
    var _cxRpc=false;
    try{ await drpc('cancel_document',{p_doc:docId,p_note:note}); _cxRpc=true; }
    catch(_ce){
      if(!rpcFnMissing(_ce)){
        if(/status changed/i.test(_ce.message||'')) throw new Error('สถานะเอกสารเปลี่ยนไปแล้ว กรุณาเปิดเอกสารใหม่อีกครั้ง');
        if(/not allowed/i.test(_ce.message||'')) throw new Error('คุณไม่มีสิทธิ์ยกเลิกเอกสารนี้');
        throw _ce;
      }
    }
    if(!_cxRpc){   // ยังไม่ได้รัน 67 — วิธีเดิม
      for(var i=0;i<_openSteps.length;i++){
        await dpa('workflow_steps',_openSteps[i].id,{status:'cancelled'});
      }
      await dpa('documents',docId,{status:'cancelled',updated_at:new Date().toISOString()});
      await dp('document_history',{document_id:docId,action:'ยกเลิกเอกสาร',performed_by:CU.id,note:note});
    }

    /* แจ้งคนที่เกี่ยวข้อง — ค่าเริ่มต้นคือ "เฉพาะคนที่ยังมีงานค้าง" (_openSteps) + ผู้จัดทำ
       คนที่ลงนามจบไปแล้วไม่ได้รับ เพราะไม่มีอะไรต้องหยุดทำ และเห็นสถานะได้ในระบบอยู่แล้ว
       — แอดมินเปิดคืนเป็น "แจ้งผู้เซ็นทุกคน" ได้ที่ "ตั้งค่าระบบ" → ลดอีเมลรบกวน
       ไม่ใช้ sendNotifEmail: routing ผู้รับของมันไม่มีเคส cancel เช่นเดียวกับ recall */
    var _ids={};
    var _cancelTargets=settOn('notify_signers_on_cancel',false)?wf:_openSteps;
    _cancelTargets.forEach(function(s){if(s.assigned_to&&s.assigned_to!==CU.id)_ids[s.assigned_to]=true});
    if(doc.created_by&&doc.created_by!==CU.id) _ids[doc.created_by]=true;
    if(doc.notify_step!==false&&settOn('notify_fyi',false)){   // แจ้งยกเลิก = เพื่อทราบ (2026-10-04)
      for(var uid in _ids){
        try{
          var _ru=await dg('user_directory','?id=eq.'+safeId(uid)+'&select=id,full_name,contact_email,email');
          var _u=Array.isArray(_ru)?_ru[0]:null; if(!_u) continue;
          var _em=_u.contact_email||_u.email||'';
          var _subj=(SETT.email_prefix||'[กนค.]')+' ✕ ยกเลิกเอกสาร: '+(doc.title||'');
          var _body='เรียน '+esc(_u.full_name)+',<br><br>เอกสารเรื่อง "'+esc(doc.title||'')+'" ถูกยกเลิกแล้ว ไม่ต้องดำเนินการใด ๆ ต่อ<br><br>เหตุผล: '+esc(note);
          if(_em&&_em.includes('@')&&!_em.includes('@gnk.student')){
            var _er=await sendEmailEdge({to:_em,subject:_subj,html:_body,documentId:docId,recipientUserId:_u.id});
            if(_er.ok&&typeof showEmailToast==='function') showEmailToast(_em,_subj);
            await logNotifRow({document_id:docId,recipient_id:_u.id,recipient_email:_em,subject:_subj,body:_body,notification_type:'cancel',status:_er.ok?'sent':'failed',sent_at:new Date().toISOString()});
          }
          // ไม่ส่ง LINE แจ้งยกเลิก — เป็นข้อความเพื่อทราบ (2026-10-04)
        }catch(ne){console.warn('Cancel notify failed:',ne)}
      }
    }
    if(mw)mw.innerHTML='';
    nav('det',docId).then(function(){showAlert('ยกเลิกเอกสารเรียบร้อยแล้ว','ok')}).catch(function(){});
  }catch(e){
    if(mw)mw.innerHTML='';
    showAlert('เกิดข้อผิดพลาด: '+e.message,'er');
  }finally{
    _cancelDocBusy=false;
  }
}

/* ─── เปลี่ยนความเร่งด่วน (เจ้าหน้าที่ / แอดมิน เท่านั้น — ผู้สร้างเลือกเองตอนสร้าง แต่เจ้าหน้าที่มีสิทธิ์ทบทวน/ปรับให้ตรงจริง) ─── */
async function showChgUrgency(docId){
  var w=$e('mwrap'); if(!w)return;
  var doc=(await dg('documents','?id=eq.'+safeId(docId)))[0]||{};
  var _udot={normal:'#16A34A',urgent:'#D97706'};
  var opts=Object.entries(URG).map(function(e){
    var on=urgNorm(doc.urgency)===e[0];
    return '<button class="btn '+(on?'btn-primary':'btn-soft')+' fw" style="text-align:left;justify-content:flex-start;gap:9px;margin-bottom:8px" data-action="doChgUrgency" data-id="'+docId+'" data-act="'+e[0]+'"><span style="width:9px;height:9px;border-radius:50%;flex-shrink:0;background:'+_udot[e[0]]+'"></span>'+e[1]+(on?' '+svg('ok',13):'')+'</button>';
  }).join('');
  w.innerHTML=
    '<div class="mo"><div class="modal">'+
    '<div class="modal-head"><span class="modal-title">'+svg('warn',14)+' แก้ไขความเร่งด่วน</span>'+
    '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>'+
    '<div class="modal-body">'+
    '<div class="al al-in" style="margin-bottom:14px"><span class="al-icon">'+svg('info',13)+'</span><span>ผู้สร้างเอกสารเลือกความเร่งด่วนไว้ตอนสร้าง เจ้าหน้าที่สามารถทบทวนและปรับให้ตรงกับความเป็นจริงได้</span></div>'+
    opts+
    '</div></div></div>';
}
function doChgUrgency(docId,val){
  showConfirm(
    'เปลี่ยนความเร่งด่วน?',
    'เปลี่ยนเป็น "'+(URG[val]||val)+'"',
    function(){_doChgUrgencyConfirmed(docId,val);},
    {confirmLabel:'บันทึก',confirmClass:'btn-primary',icon:'warn',iconBg:'#FFFBEB',iconColor:'#D97706'}
  );
}
async function _doChgUrgencyConfirmed(docId,val){
  try{
    await dpa('documents',docId,{urgency:val});
    await dp('document_history',{document_id:docId,action:'เปลี่ยนความเร่งด่วน',performed_by:CU.id,note:'ปรับเป็น: '+(URG[val]||val)});
    var mw=$e('mwrap');if(mw)mw.innerHTML='';
    nav('det',docId);
  }catch(e){
    showAlert('เกิดข้อผิดพลาด: '+e.message,'er');
  }
}

