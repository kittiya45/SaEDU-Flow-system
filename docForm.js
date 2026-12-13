/* ─── DOC FORM ─── */
/* [UX] flag ติดตามว่า user เริ่มกรอกฟอร์มแล้วหรือยัง */
var _formDirty=false;
/* โหมดแก้ไข "ฉบับร่าง" (รวมที่ดึงกลับมา) — เปิดการ์ดจัดการขั้นตอนให้แก้ลำดับ/ผู้ลงนามได้ */
var _editDraftMode=false;
/* แก้ไขเอกสารที่อยู่ในรอบแก้ไข (ถูกส่งคืน/ดึงกลับ — supabase/63_revision_resubmit.sql)
   ฟอร์มนี้แก้ได้แค่ข้อมูล ไม่เปลี่ยนสถานะ ไม่รีเซ็ตขั้นตอนที่ลงนามแล้ว และไม่เปลี่ยนวันที่ของเลขที่ออกแล้ว
   การส่งต่อทำผ่านหน้าต่าง "ส่งฉบับแก้ไข" ในหน้ารายละเอียด (ที่ผู้จัดทำเลือกว่าจะให้ลงนามใหม่หรือไม่) */
var _revEdit=null;
function _wfSig(steps){
  return JSON.stringify((steps||[]).map(function(s){return [s.step_name||'',s.assigned_to||'',s.role_required||'']}));
}

async function vForm(editId){
  _saveBusy=false; // reset ทุกครั้งที่ render form ใหม่
  _editDraftMode=false;
  _revEdit=null;
  var doc={title:'',doc_type:'outgoing',urgency:'normal',description:'',doc_date:new Date().toISOString().slice(0,10),due_date:''};
  FS=[{step_name:'ผู้จัดทำ',role_required:'ROLE-CRT',assigned_to:CU.id,deadline_days:1}];
  FF=[]; FDI=editId||null; PF=[];
  if(editId){
    var rs=await Promise.all([dg('documents','?id=eq.'+editId),dg('workflow_steps','?document_id=eq.'+editId+'&order=step_number'),dg('document_files','?document_id=eq.'+editId+'&order=uploaded_at')]);
    if(rs[0][0]) Object.assign(doc,rs[0][0]);
    if(rs[1].length) FS=rs[1];
    FF=rs[2];
    // ฉบับร่างที่ไม่ใช่ขาออก → แก้ไขลำดับขั้นตอนได้ ทำเครื่องหมาย locked ให้ทุกขั้น (ยกเว้นผู้จัดทำ)
    // เพื่อให้ rWfPeople แสดง dropdown เปลี่ยนตัวบุคคล + ลบได้ (locked = "ระบบจัดการ/แก้ได้" ไม่ได้แปลว่าห้ามลบ)
    _editDraftMode=(doc.status==='draft'&&doc.doc_type!=='incoming'); /* สลับ 2026-07-22: outgoing=มีอนุมัติ, incoming=ฟอร์มง่าย */
    if(_editDraftMode){
      FS=FS.map(function(s,idx){return idx===0?s:Object.assign({},s,{locked:true})});
    }
    var _ri=revisionReady(rs[0][0])?revisionInfo(doc,rs[1]):null;
    if(_ri) _revEdit={status:doc.status,docDate:doc.doc_date||null,issued:_ri.issued,sig:_wfSig(FS),canResume:_ri.canResume};
  }
  // dirUsableList: ตัดบัญชีที่หมดอายุออกด้วย — กันระบบเลือกหัวหน้านิสิต/เหรัญญิกชุดเก่าเป็นค่าเริ่มต้น (ดู utils.js)
  FU=dirUsableList(await dg('user_directory','?is_active=eq.true&approval_status=eq.approved&order=full_name'));
  // GNK-PRE auto-add จัดการใน selectDocType() ตามประเภทเอกสาร

  var tOpts=Object.entries(DTYPES).map(function(e){
    var cfg=DTYPE_CFG[e[0]]||{};
    return '<option value="'+e[0]+'"'+(doc.doc_type===e[0]?' selected':'')+'>'+e[1]+'</option>'
  }).join('');
  var uOpts=Object.entries(URG).map(function(e){return '<option value="'+e[0]+'"'+(doc.urgency===e[0]?' selected':'')+'>'+e[1]+'</option>'}).join('');
  var wfPersonOpts=_wfPersonOptsHtml('','— เลือกผู้ดำเนินการ —'); // จัดกลุ่มตามตำแหน่ง (helper ใน workflow.js — ใช้ร่วมกับ dropdown ของขั้นที่ล็อก)
  var _ico=function(i,bg,cl){return '<div style="width:28px;height:28px;border-radius:9px;background:'+bg+';display:flex;align-items:center;justify-content:center;color:'+cl+'">'+svg(i,14)+'</div>'};

  var html=[
    '<div class="flex items-center gap-2.5 mb-[18px]">',
    '<button class="btn btn-soft sm" data-action="nav" data-view="docs">'+svg('back',13)+' ย้อนกลับ</button>',
    '<span class="text-[#a89e99] text-[13px]">'+(editId?'แก้ไขเอกสาร':'สร้างเอกสารใหม่')+'</span>',
    '</div>',
    '<div id="fal"></div>'
  ];
  if(_revEdit){
    html.push('<div class="al al-wa" style="margin-bottom:14px"><span class="al-icon">'+svg('undo',13)+'</span><span>'+
      '<strong>เอกสารอยู่ระหว่างแก้ไข</strong> — หน้านี้แก้ข้อมูลเอกสาร'+(_revEdit.issued?' (เลขที่และวันที่หนังสือเดิมคงไว้)':'')+
      ' · ไฟล์ฉบับแก้ไขให้อัปโหลดที่หน้าเอกสาร ปุ่ม <strong>“อัปโหลดฉบับแก้ไข”</strong> ระบบจึงจะใช้ไฟล์นั้นลงนาม/ประทับเลขต่อ'+
      (_editDraftMode&&_revEdit.canResume?' · <strong>ถ้าเปลี่ยนผู้ลงนามหรือลำดับ ทุกคนต้องลงนามใหม่</strong>':'')+
      '</span></div>');
  }

  // ── Step 1: เลือกประเภทเอกสาร — Dropdown ──
  // สิทธิ์เข้าถึงแต่ละประเภทกำหนดผ่าน CAN.ci/CAN.co (ตั้งค่าระบบ → สิทธิ์การใช้งาน) — ค่าเริ่มต้นเปิดให้ทุก role
  // (ยกเว้นกำลังแก้ไขฉบับที่เป็นประเภทนั้นอยู่แล้ว — ไม่ซ่อนออกจากผู้สร้างเดิมแม้สิทธิ์จะถูกถอนภายหลัง)
  var _DTYPE_META={
    incoming:{ico:'dn'},
    outgoing:{ico:'up'}
  };
  var dtCards=Object.entries(DTYPES).filter(function(e){
    if(e[0]==='incoming') return CAN.ci(CU.role_code,CU.position_code)||(editId&&doc.doc_type==='incoming');
    if(e[0]==='outgoing') return CAN.co(CU.role_code,CU.position_code)||(editId&&doc.doc_type==='outgoing');
    return true;
  }).map(function(e){
    var meta=_DTYPE_META[e[0]]||{ico:'doc'};
    var on=editId&&doc.doc_type===e[0];
    return '<button type="button" class="dtype-opt'+(on?' on':'')+'" data-dtype="'+e[0]+'" onclick="selectDocType(\''+e[0]+'\')">'+
      '<span class="dtype-opt-head">'+
        '<span class="dtype-opt-ico">'+svg(meta.ico,20)+'</span>'+
        '<span class="dtype-check">'+svg('check',12)+'</span>'+
      '</span>'+
      '<span class="dtype-opt-title">'+esc(e[1])+'</span>'+
    '</button>';
  }).join('');
  html.push('<div class="card" style="margin-bottom:16px"><div class="card-head">'+_ico('doc','#FFF3EE','#E83A00')+'<span class="card-head-title">ประเภทเอกสาร <span class="req">*</span></span></div><div class="card-body">');
  html.push('<div class="dtype-grid">'+dtCards+'</div>');
  html.push('<input type="hidden" id="ftype" value="'+(editId?doc.doc_type||'':'')+'" >');
  if(!editId) html.push('<div id="ftype-hint" class="dtype-hint">เลือกประเภทเอกสารเพื่อเริ่มกรอกแบบฟอร์ม</div>');
  html.push('</div></div>');

  // ── Step 2: ฟอร์มทั้งหมด (ซ่อนไว้จนกว่าจะเลือกประเภท) ──
  html.push('<div id="form-rest" style="display:'+(editId?'block':'none')+'">');
  html.push('<div class="two-col"><div>');

  // Info card
  html.push('<div class="card"><div class="card-head">'+_ico('doc','#FFF3EE','#E83A00')+'<span class="card-head-title">ข้อมูลเอกสาร</span></div><div class="card-body">');
  html.push('<div class="fg"><label class="fl">ความเร่งด่วน</label><select class="fi" id="furg">'+uOpts+'</select></div>');
  html.push('<div class="fg"><label class="fl">ชื่อเรื่อง / หัวข้อ <span class="req">*</span></label><input class="fi" id="ftit" value="'+esc(doc.title||'')+'" placeholder="ระบุชื่อเรื่องเอกสาร"></div>');
  html.push('<div id="dtype-fields">'+(editId?renderTypeFields(doc.doc_type||'outgoing',doc):'')+'</div>');
  html.push('</div></div>');

// Files card — หัวการ์ด / กล่องลากวาง / รายการไฟล์ที่อัปโหลดแล้วอยู่ล่างสุด (แบบการ์ดอัปโหลดไฟล์)
html.push('<div class="card upl-card">');
html.push('<div class="upl-head"><div class="upl-head-ico">'+svg('cloud-upload',22)+'</div>'+
  '<div class="upl-head-txt"><div class="upl-head-title">อัปโหลดไฟล์เอกสาร</div>'+
  '<div class="upl-head-sub">เลือกและอัปโหลดไฟล์ที่ต้องการแนบกับเอกสารนี้</div></div>'+
  '<span class="files-count-chip" id="ffcount">'+_rFormFileCountHtml(FF)+'</span></div>');
html.push('<div class="upl-body">');
html.push(`
  <div class="upload-zone" id="fzone">
    ${uploadZoneInner('อัปโหลดไฟล์เอกสาร','รองรับ PDF, DOCX, PNG, JPG สูงสุด '+(SETT.max_file_size_mb||10)+' MB · ชื่อไฟล์ซ้ำจะถูกข้าม · อัปโหลดให้ครบก่อนบันทึก','fzone-hint')}
  </div>
`);
html.push('<input type="file" id="finp" class="hidden" multiple accept=".pdf,.doc,.docx,.png,.jpg">');
html.push('<div id="fprog"></div>');
html.push('</div>');
html.push('<div id="fflist" class="upl-list">'+buildFileList(FF, editId||'')+'</div>');
html.push('</div>');
  // Action buttons
  html.push('<div class="flex gap-2.5 justify-end mt-1">');
  html.push('<button class="btn btn-soft" data-action="saveDraft">'+svg('save',14)+(_revEdit?' บันทึกการแก้ไข':' บันทึกร่าง')+'</button>');
  html.push('<button class="btn btn-primary" id="fsub" data-action="saveSend">'+(_revEdit?svg('up',14)+' บันทึกแล้วส่งฉบับแก้ไข':svg('sign',14)+' ส่งเข้าขั้นตอนอนุมัติ')+'</button>');
  html.push('</div></div>'); // close left col

  // Right col
  html.push('<div>');
    if(!editId || _editDraftMode){
    var _wfHide=_editDraftMode&&doc.doc_type==='incoming';
    html.push('<div class="card" id="wf-card"'+(_wfHide?' style="display:none"':'')+'><div class="card-head">'+_ico('user','#FFF1E8','#E83A00')+'<span class="card-head-title">ผู้ดำเนินการตามลำดับ</span></div>');
    html.push('<div class="card-body">');
    var _draftFixed=_editDraftMode&&doc.doc_type==='outgoing'&&CU.role_code!=='ROLE-STF'&&CU.role_code!=='ROLE-SYS';
    html.push('<div class="al al-in"><span class="al-icon">'+svg('info',14)+'</span><span id="wf-info">'+(_draftFixed?'ระบบเติมลำดับขั้นตอนให้ตามประเภทหนังสือ — เปลี่ยนตัวผู้ลงนาม เพิ่ม ลบ หรือสลับลำดับได้':'เลือกผู้ที่ต้องอนุมัติ / ตรวจสอบเอกสารตามลำดับ')+'</span></div>');
    html.push('<div id="wfadd-row" style="display:flex;gap:8px;margin:14px 0 20px">');
    html.push('<select class="fi" style="flex:1" id="wfadd">'+wfPersonOpts+'</select>');
    html.push('<button class="btn btn-primary sm" data-action="addWfPerson">'+svg('plus',12)+' เพิ่ม</button>');
    html.push('</div>');
    html.push('<div id="wfwrap">'+(_editDraftMode?rWfPeople():'')+'</div>');
    html.push('</div></div>');
  }
  // Info card สำหรับขาออก (ซ่อนสำหรับประเภทอื่น)
  html.push('<div class="card" id="out-info-card" style="display:none;border:1.5px solid #D1FAE5;background:#F0FDF4">');
  html.push('<div class="card-body py-3">');
  html.push('<div class="flex items-start gap-2.5"><div class="w-8 h-8 rounded-lg bg-[#DCFCE7] flex items-center justify-center shrink-0 text-[#16A34A]">'+svg('up',16)+'</div>');
  html.push('<div><div class="text-[12px] font-bold text-[#15803D] mb-1">ไม่มีขั้นตอนอนุมัติ — รอออกเลขหนังสือ</div>');
  html.push('<div class="text-[11px] text-[#166534] leading-[1.7]">หนังสือขาเข้าไม่ต้องผ่านขั้นตอนอนุมัติ แต่หลังกด "อัปโหลดและแชร์ไฟล์" ผู้จัดทำต้องกด "ออกเลขหนังสือ" อีกครั้งเพื่อกำหนดเลขที่และเผยแพร่ให้ผู้รับดาวน์โหลด</div>');
  html.push('</div></div></div></div>');

  html.push('<div class="card" id="notif-card"><div class="card-head">'+_ico('bell','#FFF3EE','#E83A00')+'<span class="card-head-title">การแจ้งเตือน</span></div>');
  html.push('<div class="card-body flex flex-col gap-[11px]">');
  var _ns=doc&&doc.notify_step===false?'':'checked';
  var _no=doc&&doc.notify_overdue===false?'':'checked';
  html.push('<label class="flex items-center gap-[9px] cursor-pointer text-[13px] text-[#6b6560]"><input type="checkbox" id="fnotifystep" '+_ns+' class="accent-[#E83A00] w-[15px] h-[15px]"> แจ้งเตือนผู้รับผิดชอบแต่ละขั้นตอนทางอีเมล</label>');
  html.push('<label class="flex items-center gap-[9px] cursor-pointer text-[13px] text-[#6b6560]"><input type="checkbox" id="fnotifyoverdue" '+_no+' class="accent-[#E83A00] w-[15px] h-[15px]"> แจ้งเตือนเมื่อเกินกำหนดส่ง</label>');
  html.push('</div></div>');
  var _staffOpts='<option value="">— ส่งคืนผู้จัดทำเอกสาร (ค่าเริ่มต้น) —</option>'+(FU||[]).filter(function(u){return u.id!==CU.id}).map(function(u){
    return '<option value="'+u.id+'"'+(doc.final_recipient_id===u.id?' selected':'')+'>'+esc(u.full_name)+' ('+RTH[u.role_code]+')</option>'
  }).join('');
  html.push('<div class="card" id="final-card"><div class="card-head">'+_ico('sign','#FFF3EE','#E83A00')+
    '<span class="card-head-title" id="final-card-title">ผู้รับเอกสารเมื่อเสร็จสิ้น</span></div>');
  html.push('<div class="card-body">');
  html.push('<div class="al al-in text-xs mb-3"><span class="al-icon">'+svg('info',13)+'</span>'+
    '<span id="final-card-desc">เมื่อทุกขั้นตอนอนุมัติครบ ระบบจะส่งเอกสารกลับให้บุคคลนี้ พร้อมแจ้งเตือนทางอีเมล</span></div>');
  html.push('<div class="fg"><label class="fl">ส่งไฟล์ให้ดาวน์โหลด</label><select class="fi" id="ffinalrec">'+_staffOpts+'</select></div>');
  html.push('<div class="fg"><label class="fl">หมายเหตุ</label><input class="fi" id="ffinalnote" value="'+esc(doc.final_recipient_note||'')+'" placeholder="เช่น สำหรับเก็บเข้าแฟ้ม / ส่งอาจารย์ที่ปรึกษา"></div>');
  html.push('</div></div>'); // close final recipient card-body + card
  html.push('</div>'); // close right col
  html.push('</div>'); // close two-col
  html.push('</div>'); // close form-rest

  /* [UX] ตั้ง unsaved changes flag — เตือนก่อน navigate ออกจากฟอร์มที่กรอกค้างไว้ */
  setTimeout(function(){
    attachFormEvents();
    calcDeadline();
    if(editId) _populateProjectList(doc.doc_type==='incoming'?(doc.from_department||''):undefined); // ฟอร์มแก้ไข render ฟิลด์ตรง ไม่ผ่านการเลือกประเภท
    _formDirty=false;
    // ติด listener ทุก input/select/textarea ในฟอร์ม
    document.querySelectorAll('#form-rest input,#form-rest select,#form-rest textarea').forEach(function(el){
      el.addEventListener('input',function(){_formDirty=true},{once:false});
      el.addEventListener('change',function(){_formDirty=true},{once:false});
    });
  }, 100);
  return html.join('')
}

/* ─── TYPE-SPECIFIC FIELDS ─── */
function renderTypeFields(type, doc){
  var cfg=DTYPE_CFG[type]||DTYPE_CFG.outgoing||{};
  var html=[];

  /* ── ฟอร์มง่าย อัปโหลดและแขวนไฟล์ให้ดาวน์โหลด (สลับ 2026-07-22: ตอนนี้เป็นของ incoming) ──  */
  if(type==='incoming'){
    var _curDesc2=(doc&&doc.description)||'';
    var _curTo2=(doc&&doc.addressed_to)||'';
    var _curDate2=(doc&&doc.doc_date)||new Date().toISOString().slice(0,10);
    var _curEv2=(doc&&doc.due_date)||'';
    var _curLt2=(doc&&doc.subject_line)||'';
    var _curClub2=(doc&&doc.from_department)||'';

    // 1. ชมรม — เลือกก่อน เพื่อ auto-filter โครงการ
    var _clubOpts='<option value="">— กนค. (ไม่ใช่ชมรม) —</option>'+Object.keys(CLUBS).map(function(code){
      return '<option value="'+code+'"'+(_curClub2===code?' selected':'')+'>'+esc(CLUBS[code])+'</option>';
    }).join('');

    // 2. ประเภทจดหมาย
    var _lt2Opts='<option value="">— กรุณาเลือกประเภท —</option>'+OUT_LTYPES.slice(1).map(function(l,i){
      var code=String(i+1);
      return '<option value="'+code+'"'+(_curLt2===code?' selected':'')+'>'+esc(l)+'</option>';
    }).join('');

    // 3. ตำแหน่งผู้รับ
    var _posOpts='<option value="">— เลือกตำแหน่งที่ส่งถึง —</option>'+POSS.map(function(p){
      return '<option value="'+esc(p)+'"'+(_curTo2===p?' selected':'')+'>'+esc(PTH[p]||p)+'</option>'
    }).join('');

    // layout: ชมรม → โครงการ → ประเภท → ผู้รับ → วันที่
    html.push(
      '<div class="al al-in" style="margin-bottom:14px"><span class="al-icon">'+svg('up',13)+'</span>'+
      '<span class="text-[12px]">หนังสือขาเข้าไม่ต้องผ่านขั้นตอนอนุมัติ — หลังบันทึกแล้วกด “ลงทะเบียนรับ” เพื่อออกเลขรับ (เรียงต่อเนื่องทั้งปี) และประทับตรารับ ระบบจะเสนอให้ตำแหน่งที่ส่งถึงรับทราบอัตโนมัติ</span></div>'
    );
    html.push('<div class="fg"><label class="fl">สังกัด / ชมรม</label>'+
      '<select class="fi" id="fclub" onchange="_populateProjectList(this.value);_PROJ_FILTER_CLUB=this.value">'+_clubOpts+'</select></div>');
    html.push('<div class="fg"><label class="fl">โครงการ / กิจกรรม <span class="req">*</span></label>');
    var _projInList=PROJS.some(function(p){return p.name===_curDesc2});
    var _projOpts='<option value="">— กรุณาเลือกโครงการ —</option>';
    _projOpts+=PROJS.map(function(p){
      return '<option value="'+esc(p.name)+'"'+(_curDesc2===p.name?' selected':'')+'>'+esc(p.name)+'</option>';
    }).join('');
    _projOpts+='<option value="__other__"'+(!_projInList&&_curDesc2?' selected':'')+'>อื่น ๆ (ระบุเอง)</option>';
    html.push('<select class="fi" id="fdsc-sel" onchange="_onProjSelChange(this.value)">'+_projOpts+'</select>');
    var _showOther=!_projInList&&_curDesc2;
    html.push('<input class="fi" id="fdsc" list="project-list" autocomplete="off" style="margin-top:8px;display:'+(_showOther?'block':'none')+'" value="'+esc(_curDesc2)+'" placeholder="พิมพ์เพื่อเลือกโครงการที่มีอยู่ หรือระบุชื่อใหม่"><datalist id="project-list"></datalist>');
    html.push('</div>');
    html.push('<div class="fg"><label class="fl">ประเภทจดหมาย <span class="req">*</span></label><select class="fi" id="foutltype">'+_lt2Opts+'</select></div>');
    html.push('<div class="fg"><label class="fl">ส่งถึงตำแหน่ง <span class="req">*</span></label><select class="fi" id="fto">'+_posOpts+'</select></div>');
    /* "ที่" ของหนังสือต้นทาง (received_number) — เก็บไว้อ้างอิงกลับไปยังหนังสือต้นเรื่อง
       คนละเลขกับ "เลขรับที่" ที่ระบบออกตอนลงทะเบียนรับ ไม่บังคับ และแก้ได้อีกครั้งในโมดัลลงทะเบียนรับ */
    html.push('<div class="two-col-sm"><div class="fg"><label class="fl">ที่ (เลขที่หนังสือต้นทาง)</label>'+
      '<input class="fi" id="frecvno" value="'+esc((doc&&doc.received_number)||'')+'" placeholder="เช่น อว 64.6(2790.04)/0422"></div>');
    html.push('<div class="fg"><label class="fl">ลงวันที่ (หนังสือต้นทาง)</label>'+
      '<input type="date" class="fi" id="frecvdate" value="'+esc((doc&&doc.received_date)||'')+'"></div></div>');
    html.push('<div class="two-col-sm"><div class="fg"><label class="fl">วันที่หนังสือ</label><input type="date" class="fi" id="fdate" value="'+esc(_curDate2)+'"></div>');
    html.push('<div class="fg"><label class="fl">วันที่กิจกรรม / ต้องใช้เอกสาร</label><input type="date" class="fi" id="feventdate" value="'+esc(_curEv2)+'" oninput="calcDeadline()"></div></div>');
    html.push('<div id="deadline-info"></div>');
    html.push('<input type="hidden" id="ffromdept" value=""><input type="hidden" id="fsubject" value="">');
    return html.join('');
  }

  /* ── ฟอร์มขั้นตอนอนุมัติ custom layout (สลับ 2026-07-22: ตอนนี้เป็นของ outgoing) ── */
  if(type==='outgoing'){
    var _curDesc=(doc&&doc.description)||'';
    var _curFrom=(doc&&doc.from_department)||'';
    var _curTo=(doc&&doc.addressed_to)||'';
    var _curSubj=(doc&&doc.subject_line)||'';
    var _curDate=(doc&&doc.doc_date)||new Date().toISOString().slice(0,10);
    var _curEv=(doc&&doc.due_date)||'';
    var _curProj=(doc&&doc.project_name)||'';
    var _ltOpts='<option value="">— เลือกประเภทหนังสือ —</option>'+LETTER_TYPES.map(function(t){
      return '<option value="'+esc(t)+'"'+(_curDesc===t?' selected':'')+'>'+esc(t)+'</option>'
    }).join('');
    var _curLtHint=LT_LEADTIME[_curDesc]||'';
    // โครงการ/กิจกรรม — เก็บแยกใน project_name เพื่อให้สรุปรายงานประจำปีรวมกับแบบขาเข้าได้
    var _projInList2=PROJS.some(function(p){return p.name===_curProj});
    var _projOpts2='<option value="">— กรุณาเลือกโครงการ —</option>';
    _projOpts2+=PROJS.map(function(p){
      return '<option value="'+esc(p.name)+'"'+(_curProj===p.name?' selected':'')+'>'+esc(p.name)+'</option>';
    }).join('');
    _projOpts2+='<option value="__other__"'+(!_projInList2&&_curProj?' selected':'')+'>อื่น ๆ (ระบุเอง)</option>';
    var _showOther2=!_projInList2&&_curProj;
    var _spGnk=SENDER_POS.filter(function(p){return !p.isClub&&parseInt(p.code,10)<=14;});
    var _spDept=SENDER_POS.filter(function(p){return !p.isClub&&parseInt(p.code,10)>=15;});
    var _spClub=SENDER_POS.filter(function(p){return p.isClub;});
    var _spGrp=function(label,arr){
      if(!arr.length) return '';
      return '<optgroup label="'+label+'">'+arr.map(function(p){
        return '<option value="'+esc(p.name)+'"'+(_curTo===p.name?' selected':'')+'>'+esc(p.name)+'</option>';
      }).join('')+'</optgroup>';
    };
    var _spOpts='<option value="">— เลือกตำแหน่ง / สังกัด —</option>'+
      _spGrp('กนค.',_spGnk)+_spGrp('แผนก',_spDept)+_spGrp('ชมรม',_spClub);
    html.push('<div class="fg"><label class="fl">ประเภทหนังสือ <span class="req">*</span></label><select class="fi" id="fdsc" onchange="_updateLtHint()">'+_ltOpts+'</select>'+
      '<div id="lt-hint" style="margin-top:6px">'+(_curLtHint?alrtH('in',_curLtHint):'')+'</div></div>');
    html.push('<div class="fg" id="fsubject-wrap" style="display:'+(_curDesc==='เรื่องอื่น ๆ'?'block':'none')+'"><label class="fl">ระบุว่าเป็นเรื่องอะไร <span class="req">*</span></label><input class="fi" id="fsubject" value="'+esc(_curSubj)+'" placeholder="ระบุเรื่อง"></div>');
    html.push('<div class="fg"><label class="fl">โครงการ / กิจกรรม</label>');
    html.push('<select class="fi" id="fproj-sel" onchange="_onProj2SelChange(this.value)">'+_projOpts2+'</select>');
    html.push('<input class="fi" id="fproj" list="project-list" autocomplete="off" style="margin-top:8px;display:'+(_showOther2?'block':'none')+'" value="'+esc(_curProj)+'" placeholder="พิมพ์เพื่อเลือกโครงการที่มีอยู่ หรือระบุชื่อใหม่"><datalist id="project-list"></datalist>');
    html.push('</div>');
    html.push('<div class="fg"><label class="fl">ชื่อผู้ส่งเอกสาร <span class="req">*</span></label><input class="fi" id="ffromdept" value="'+esc(_curFrom)+'" placeholder="ระบุชื่อผู้ส่งหรือหน่วยงาน"></div>');
    html.push('<div class="fg"><label class="fl">ตำแหน่ง / สังกัด</label><select class="fi" id="fto">'+_spOpts+'</select></div>');
    html.push('<div class="two-col-sm"><div class="fg"><label class="fl">วันที่รับเอกสาร</label><input type="date" class="fi" id="fdate" value="'+esc(_curDate)+'"></div>');
    html.push('<div class="fg"><label class="fl">วันที่ต้องดำเนินการเสร็จ</label><input type="date" class="fi" id="feventdate" value="'+esc(_curEv)+'" oninput="calcDeadline()"></div></div>');
    html.push('<div id="deadline-info"></div>');
    return html.join('');
  }

  var _colToId={from_department:'ffromdept',addressed_to:'fto',subject_line:'fsubject',doc_date:'fdate',description:'fdsc'};
  var _colToVal={
    from_department:(doc&&doc.from_department)||CU.department||'',
    addressed_to:(doc&&doc.addressed_to)||'',
    subject_line:(doc&&doc.subject_line)||'',
    doc_date:(doc&&doc.doc_date)||new Date().toISOString().slice(0,10),
    description:(doc&&doc.description)||''
  };

  if(cfg.fields&&cfg.fields.length){
    var shownCols={};
    cfg.fields.forEach(function(f){
      var fid=_colToId[f.db_column]||f.db_column;
      var val=_colToVal[f.db_column]||'';
      shownCols[f.db_column]=true;
      if(f.field_type==='date'){
        html.push('<div class="fg"><label class="fl">'+esc(f.label)+(f.required?' <span class="req">*</span>':'')+'</label>');
        html.push('<input type="date" class="fi" id="'+fid+'" value="'+esc(val||new Date().toISOString().slice(0,10))+'"></div>');
      }else if(f.field_type==='textarea'){
        html.push('<div class="fg"><label class="fl">'+esc(f.label)+(f.required?' <span class="req">*</span>':'')+'</label>');
        html.push('<textarea class="fi" id="'+fid+'" rows="3" placeholder="'+esc(f.placeholder||'')+'">'+esc(val)+'</textarea></div>');
      }else{
        html.push('<div class="fg"><label class="fl">'+esc(f.label)+(f.required?' <span class="req">*</span>':'')+'</label>');
        html.push('<input class="fi" id="'+fid+'" value="'+esc(val)+'" placeholder="'+esc(f.placeholder||'')+'"></div>');
      }
    });
    Object.keys(_colToId).forEach(function(col){
      if(!shownCols[col]) html.push('<input type="hidden" id="'+_colToId[col]+'" value="'+esc(_colToVal[col])+'">');
    });
  }else{
    // Legacy fallback
    if(cfg.showFrom){
      html.push('<div class="fg"><label class="fl">'+esc(cfg.fromLabel)+' <span class="req">*</span></label>');
      html.push('<input class="fi" id="ffromdept" value="'+esc(_colToVal.from_department)+'" placeholder="เช่น ฝ่ายวิชาการ, กนค."></div>');
    }else{html.push('<input type="hidden" id="ffromdept" value="'+esc(_colToVal.from_department)+'">');}
    if(cfg.showTo){
      html.push('<div class="fg"><label class="fl">'+esc(cfg.toLabel)+' <span class="req">*</span></label>');
      html.push('<input class="fi" id="fto" value="'+esc(_colToVal.addressed_to)+'" placeholder="ระบุผู้รับเอกสาร"></div>');
    }else{html.push('<input type="hidden" id="fto" value="'+esc(_colToVal.addressed_to)+'">');}
    if(cfg.showRef){
      html.push('<div class="fg"><label class="fl">'+esc(cfg.refLabel)+'</label>');
      html.push('<input class="fi" id="fsubject" value="'+esc(_colToVal.subject_line)+'" placeholder="—"></div>');
    }else{html.push('<input type="hidden" id="fsubject" value="'+esc(_colToVal.subject_line)+'">');}
    if(cfg.showDocDate){
      html.push('<div class="fg"><label class="fl">'+esc(cfg.docDateLabel)+'</label>');
      html.push('<input type="date" class="fi" id="fdate" value="'+esc(_colToVal.doc_date)+'"></div>');
    }else{html.push('<input type="hidden" id="fdate" value="'+esc(_colToVal.doc_date)+'">');}
    html.push('<div class="fg"><label class="fl">รายละเอียดเพิ่มเติม</label>');
    html.push('<textarea class="fi" id="fdsc" rows="3" placeholder="รายละเอียด...">'+esc(_colToVal.description)+'</textarea></div>');
  }

  if(cfg.enableDeadline!==false){
    html.push('<div class="fg"><label class="fl">'+esc(cfg.eventLabel||'วันกำหนดส่ง')+(cfg.eventRequired?' <span class="req">*</span>':'')+'</label>');
    html.push('<input type="date" class="fi" id="feventdate" value="'+esc((doc&&doc.due_date)||'')+'" oninput="calcDeadline()"></div>');
  }else{
    html.push('<input type="hidden" id="feventdate" value="'+esc((doc&&doc.due_date)||'')+'">');
  }
  html.push('<div id="deadline-info"></div>');

  return html.join('')
}

/* เมื่อเลือกประเภทเอกสาร (dropdown) */
function selectDocType(type){
  if(!type) return;
  var fi=$e('ftype'); if(fi) fi.value=type;
  document.querySelectorAll('.dtype-opt').forEach(function(b){b.classList.toggle('on',b.getAttribute('data-dtype')===type)});
  var hint=$e('ftype-hint'); if(hint) hint.style.display='none';
  var fr=$e('form-rest');
  if(fr){
    /* [UX] animate form reveal แทน pop ทันที */
    fr.style.display='block';
    fr.style.opacity='0';
    fr.style.transform='translateY(8px)';
    requestAnimationFrame(function(){
      fr.style.transition='opacity .22s ease,transform .22s ease';
      fr.style.opacity='1';
      fr.style.transform='translateY(0)';
    });
    var tf=$e('dtype-fields');
    if(tf){
      var curDoc={from_department:gv('ffromdept'),addressed_to:gv('fto'),subject_line:gv('fsubject'),doc_date:gv('fdate'),due_date:gv('feventdate'),description:gv('fdsc')};
      tf.innerHTML=renderTypeFields(type,curDoc);
    }
    // Default Flow — ระบบเติมลำดับขั้นให้ตามประเภทหนังสือ แต่ผู้ใช้ยัง เพิ่ม/ลบ/สลับ/เปลี่ยนตัวบุคคล ได้ทุกขั้น
    // ROLE-STF และ ROLE-SYS ไม่เติมให้ (จัดขั้นตอนเองอิสระ + workflow template ทำงานเฉพาะกลุ่มนี้)
    var _staffBypass=CU.role_code==='ROLE-STF'||CU.role_code==='ROLE-SYS';
    var _fixedFlow=(type==='outgoing'&&!_staffBypass); /* สลับ 2026-07-22: outgoing=มีอนุมัติ */
    var _addRow=$e('wfadd-row');
    if(_addRow) _addRow.style.display='flex';
    var _wfInfo=$e('wf-info');
    if(_wfInfo) _wfInfo.innerHTML=_fixedFlow?'ระบบเติมขั้นตอนให้ตามประเภทหนังสือ (ปรับอัตโนมัติเมื่อเลือกเรื่องเกี่ยวกับงบประมาณ) — เพิ่ม ลบ สลับลำดับ หรือเปลี่ยนตัวบุคคลได้':'เลือกผู้ที่ต้องอนุมัติ / ตรวจสอบเอกสารตามลำดับ';
    // แก้ไขฉบับร่าง: คงขั้นตอนที่โหลดมาไว้ ไม่ล้าง/ไม่เติม default — กันการกดการ์ดประเภทซ้ำแล้วขั้นตอนหาย
    if(!_editDraftMode){
      // เอา step ที่ระบบเคยเติมอัตโนมัติออกก่อน กันซ้ำเมื่อสลับประเภทเอกสาร (ขั้น extra ที่ user เพิ่มเองรอด)
      FS=FS.filter(function(s){return !s.locked||s.extra});
      if(_fixedFlow) _applyFixedFlow();
    }
    var wfc=$e('wf-card');
    var fsub=$e('fsub');
    var _notifCard=$e('notif-card');
    var _finalCard=$e('final-card');
    var _outInfoCard=$e('out-info-card');
    if(type==='incoming'){
      if(wfc) wfc.style.display='none';
      if(_notifCard) _notifCard.style.display='none';
      if(_outInfoCard) _outInfoCard.style.display='';
      if(_finalCard) _finalCard.style.display='';
      if(fsub) fsub.innerHTML=svg('up',14)+' อัปโหลดและแชร์ไฟล์';
    }else{
      if(wfc) wfc.style.display='';
      if(_notifCard) _notifCard.style.display='';
      if(_outInfoCard) _outInfoCard.style.display='none';
      if(_finalCard) _finalCard.style.display='';
      if(fsub) fsub.innerHTML=_revEdit?svg('up',14)+' บันทึกแล้วส่งฉบับแก้ไข':svg('sign',14)+' ส่งเข้าขั้นตอนอนุมัติ';
    }
    var ww=$e('wfwrap'); if(ww) ww.innerHTML=rWfPeople();
    _populateProjectList(type==='incoming'?'':undefined);
    if(type!=='incoming'&&!_fixedFlow) _applyWfTemplate(type); // ขาเข้าแบบล็อกใช้ fixed flow — ไม่โหลด template ทับ
    calcDeadline();
    attachFormEvents();
  }
}

/* โหลด Workflow Template default สำหรับประเภทเอกสารที่เลือก (ถ้ามี) */
async function _applyWfTemplate(docType){
  try{
    var tmpls=await dg('workflow_templates','?doc_type=eq.'+encodeURIComponent(docType)+'&is_default=eq.true&limit=1');
    if(!tmpls||!tmpls.length) return;
    var tmpl=tmpls[0];
    var steps=await dg('workflow_template_steps','?template_id=eq.'+tmpl.id+'&order=step_number');
    if(!steps||!steps.length) return;
    // เก็บ step แรก (ผู้จัดทำ) ไว้, เพิ่ม template steps ถัดไป
    var creatorStep=FS.find(function(s){return s.step_name==='ผู้จัดทำ'||s.assigned_to===CU.id})||FS[0]||{step_name:'ผู้จัดทำ',role_required:'ROLE-CRT',assigned_to:CU.id,deadline_days:1};
    FS=[creatorStep];
    steps.forEach(function(s){
      FS.push({step_name:s.step_name,role_required:s.role_required||'',assigned_to:s.assigned_to||null,deadline_days:s.deadline_days||stepDaysFor(s.role_required),locked:!!s.locked});
    });
    var ww=$e('wfwrap'); if(ww) ww.innerHTML=rWfPeople();
    showAlert('โหลด Template "'+esc(tmpl.name)+'" แล้ว','ok');
  }catch(e){}
}

/* ขั้นตอนเริ่มต้น (default flow) สำหรับหนังสือขาเข้า — เลือกชุดตามประเภทหนังสือที่เลือกในฟอร์ม
   (BUDGET_LTYPES → สายตรวจงบประมาณ 7 ขั้น, อื่น ๆ → สายทั่วไป 4 ขั้น — นิยามใน config.js)
   ล็อกโครงลำดับ (ลบ/เพิ่ม/สลับไม่ได้) แต่เปลี่ยนตัวบุคคลในแต่ละขั้นได้
   เรียกซ้ำได้ทุกครั้งที่เปลี่ยนประเภทหนังสือ: จำตัวบุคคลที่เคยเลือกไว้ต่อชื่อขั้นตอนเดิม */
function _applyFixedFlow(){
  if(FDI) return; // โหมดแก้ไข: step จริงอยู่ใน DB แล้ว — ไม่ rebuild ทับ
  var isBudget=BUDGET_LTYPES.indexOf(gv('fdsc')||'')>=0;
  var flow=isBudget?FLOW_STEPS_BUDGET:FLOW_STEPS_GENERAL;
  var creatorStep=FS.find(function(s){return s.step_name==='ผู้จัดทำ'&&s.assigned_to===CU.id})||{step_name:'ผู้จัดทำ',role_required:'ROLE-CRT',assigned_to:CU.id,deadline_days:1};
  // จำคนที่เคยเลือกไว้ เมื่อสลับสาย + คงขั้น extra (เช่น อาจารย์ที่ปรึกษาท่านที่ 2)
  var prevPick={}, kept=FS.filter(function(s){return s!==creatorStep&&s.extra});
  FS.forEach(function(s){if(s.locked&&!s.extra&&s.assigned_to)prevPick[s.step_name]=s.assigned_to});
  FS=[creatorStep];
  flow.forEach(function(f){
    var uid=prevPick[f.step_name]||null;
    if(f.self) uid=CU.id;
    else if(!uid){
      var u=(FU||[]).find(function(x){return x.id!==CU.id&&(f.pos?x.position_code===f.pos:(f.role?x.role_code===f.role:false))});
      uid=u?u.id:null;
    }
    FS.push({step_name:f.step_name,role_required:f.role_required,assigned_to:uid,deadline_days:stepDaysFor(f.role_required),locked:true,fixSelf:!!f.self});
  });
  kept.forEach(function(s){FS.push(s)});
  var ww=$e('wfwrap'); if(ww) ww.innerHTML=rWfPeople();
  calcDeadline();
}

function _onProjSelChange(val){
  var inp=$e('fdsc');
  if(!inp) return;
  if(val==='__other__'){
    inp.style.display='block';
    inp.value='';
    inp.focus();
  } else {
    inp.style.display='none';
    inp.value=val;
  }
}

/* แสดงระยะเวลาที่ต้องยื่นล่วงหน้า ตามประเภทหนังสือขาเข้าที่เลือก (LT_LEADTIME)
   และเปิดช่องให้ระบุเรื่อง เมื่อเลือก "เรื่องอื่น ๆ" */
function _updateLtHint(){
  var hint=$e('lt-hint'); if(!hint) return;
  var val=gv('fdsc')||'';
  var msg=LT_LEADTIME[val]||'';
  hint.innerHTML=msg?alrtH('in',msg):'';
  var wrap=$e('fsubject-wrap');
  if(wrap) wrap.style.display=(val==='เรื่องอื่น ๆ')?'block':'none';
  // เรื่องเกี่ยวกับงบประมาณสลับเป็นสาย 7 ขั้นอัตโนมัติ (เฉพาะขาเข้าแบบล็อก — staff จัดเอง)
  var _staffBypass=CU&&(CU.role_code==='ROLE-STF'||CU.role_code==='ROLE-SYS');
  if(!FDI&&!_staffBypass&&gv('ftype')==='outgoing') _applyFixedFlow(); /* สลับ 2026-07-22 */
}

function _getProjValue(){
  var sel=$e('fdsc-sel');
  var inp=$e('fdsc');
  if(!sel) return (inp?inp.value:'');
  if(sel.value==='__other__') return inp?inp.value.trim():'';
  return sel.value;
}

/* โครงการ/กิจกรรม สำหรับฟอร์มขั้นตอนอนุมัติ (id ต่างจาก _onProjSelChange/_getProjValue เพราะ fdsc ถูกใช้กับ "ประเภทหนังสือ" ในฟอร์มนี้แล้ว) */
function _onProj2SelChange(val){
  var inp=$e('fproj');
  if(!inp) return;
  if(val==='__other__'){
    inp.style.display='block';
    inp.value='';
    inp.focus();
  } else {
    inp.style.display='none';
    inp.value=val;
  }
}
function _getProjValue2(){
  var sel=$e('fproj-sel');
  var inp=$e('fproj');
  if(!sel) return (inp?inp.value:'');
  if(sel.value==='__other__') return inp?inp.value.trim():'';
  return sel.value;
}

var _PROJ_FILTER_CLUB=''; // รหัสชมรมที่เลือกอยู่ในฟอร์มขาเข้า — โครงการของชมรมนั้นขึ้นก่อนในรายการแนะนำ
var _KNOWN_PROJ={};       // {projKey: ตัวสะกดหลัก} ของโครงการที่มีในระบบแล้ว — ใช้ตอนบันทึกให้ชื่อตรงกับของเดิม
/* รายการแนะนำชื่อโครงการ (datalist #project-list) จากโครงการที่มีในเอกสารจริงทั้งสองประเภท
   ชื่อโครงการเป็นข้อความพิมพ์เอง จึงเกิดตัวสะกดหลายแบบของโครงการเดียวกัน ("Born to Speak" / "โครงการBorn to speak")
   ซึ่งทำให้ตัวกรองและรายงานโครงการแตกเป็นหลายกลุ่ม — การแนะนำชื่อเดิมคือด่านแรก _canonProjName() ตอนบันทึกคือด่านที่สอง */
async function _populateProjectList(clubCode){
  if(clubCode!==undefined) _PROJ_FILTER_CLUB=clubCode||'';
  try{
    var rows=await dgAll('documents','?or=(project_name.not.is.null,and(doc_type.eq.incoming,description.not.is.null))&select=doc_type,project_name,description,from_department&order=created_at.desc,id.desc');
    if(!Array.isArray(rows)) return;
    _KNOWN_PROJ=projLabels(rows);
    var mine={};
    if(_PROJ_FILTER_CLUB) rows.forEach(function(r){if(r.doc_type==='incoming'&&r.from_department===_PROJ_FILTER_CLUB) mine[projKey(docFacets(r).project)]=1});
    var keys=Object.keys(_KNOWN_PROJ).sort(function(a,b){return (mine[b]||0)-(mine[a]||0)||_KNOWN_PROJ[a].localeCompare(_KNOWN_PROJ[b],'th')});
    var dl=$e('project-list');
    if(dl) dl.innerHTML=keys.map(function(k){return '<option value="'+esc(_KNOWN_PROJ[k])+'"></option>'}).join('');
  }catch(e){}
}
/* ตัดเว้นวรรคเกิน และถ้าเป็นโครงการที่มีอยู่แล้ว (สะกดต่างแค่เว้นวรรค/ตัวพิมพ์/คำนำหน้า "โครงการ") ใช้ตัวสะกดเดิม */
function _canonProjName(name){
  var n=normText(name);
  if(!n) return '';
  return _KNOWN_PROJ[projKey(n)]||n;
}

function onTypeChange(){
  var type=gv('ftype');
  var tf=$e('dtype-fields');
  if(!tf) return;
  var curDoc={from_department:gv('ffromdept'),addressed_to:gv('fto'),subject_line:gv('fsubject'),doc_date:gv('fdate'),due_date:gv('feventdate'),description:gv('fdsc')};
  tf.innerHTML=renderTypeFields(type,curDoc);
  calcDeadline()
}

function calcDeadline(){
  var ev=gv('feventdate'), di=$e('deadline-info');
  if(!di) return;
  if(!ev){di.innerHTML='';return}
  var type=gv('ftype')||'outgoing';
  var cfg=DTYPE_CFG[type]||{};
  if(cfg.enableDeadline===false){di.innerHTML='';return}
  var totalDays=FS.reduce(function(s,step){return s+(step.deadline_days||1)},0)+(cfg.minDays||0);
  var eventDate=new Date(ev+' 00:00:00');
  var startBy=new Date(ev+' 00:00:00');
  startBy.setDate(startBy.getDate()-totalDays);
  var today=new Date(); today.setHours(0,0,0,0);
  var daysLeft=Math.ceil((startBy-today)/86400000);
  var eventStr=eventDate.toLocaleDateString('th-TH',{day:'numeric',month:'long',year:'2-digit'});
  var startStr=startBy.toLocaleDateString('th-TH',{day:'numeric',month:'long',year:'2-digit'});
  var msg='';
  if(totalDays===0){di.innerHTML='';return}
  if(startBy<today){
    var overDays=Math.abs(daysLeft);
    msg='<div class="al al-er mb-2"><span class="al-icon">'+svg('warn',13)+'</span><span>'+
      '<strong>เกินระยะเวลาที่ดำเนินการได้!</strong><br>'+
      'กิจกรรม/Deadline วันที่ '+eventStr+' — ต้องการ <strong>'+totalDays+' วัน</strong> ดำเนินการ<br>'+
      'ควรเริ่มตั้งแต่ '+startStr+' (เลยกำหนดมาแล้ว '+overDays+' วัน)'+
      '</span></div>';
  } else if(daysLeft<=3){
    msg='<div class="al al-wa mb-2"><span class="al-icon">'+svg('warn',13)+'</span><span>'+
      'กิจกรรม/Deadline วันที่ '+eventStr+' — ต้องการ <strong>'+totalDays+' วัน</strong><br>'+
      '<strong>ใกล้ถึงกำหนด!</strong> ควรเริ่มดำเนินการภายในวันที่ '+startStr+' (อีก '+daysLeft+' วัน)'+
      '</span></div>';
  } else {
    msg='<div class="al al-ok mb-2"><span class="al-icon">'+svg('ok',13)+'</span><span>'+
      'กิจกรรม/Deadline วันที่ '+eventStr+' — ต้องการ <strong>'+totalDays+' วัน</strong> ดำเนินการ<br>'+
      'ควรเริ่มดำเนินการภายในวันที่ '+startStr+' (อีก '+daysLeft+' วัน)'+
      '</span></div>';
  }
  di.innerHTML=msg
}

function _rFormFileCountHtml(files){
  var n=(files&&files.length)||0;
  if(!n) return 'ยังไม่มีไฟล์';
  var seen={}, dupExtra=0;
  files.forEach(function(f){
    var k=_fileNameKey(f.file_name);
    if(!k) return;
    if(seen[k]) dupExtra++; else seen[k]=1;
  });
  var s='แนบแล้ว '+n+' ไฟล์';
  if(dupExtra) s+=' · ชื่อซ้ำ '+dupExtra;
  return s;
}
function _formFileHint(files, docId){
  var n=(files&&files.length)||0;
  var base='PDF, DOCX, PNG, JPG สูงสุด '+(SETT.max_file_size_mb||10)+' MB · ชื่อไฟล์ซ้ำจะถูกข้าม';
  if(!n) return base+' · อัปโหลดให้ครบก่อนบันทึก';
  if(!docId) return 'รอบันทึก · '+n+' ไฟล์จะผูกกับเอกสารเมื่อกดบันทึก · '+base;
  return 'แนบแล้ว '+n+' ไฟล์ · '+base;
}
function _setFormFileUi(files, docId){
  var list=files||[];
  var fl=$e('fflist'); if(fl) fl.innerHTML=buildFileList(list, docId||'');
  var fc=$e('ffcount'); if(fc) fc.innerHTML=_rFormFileCountHtml(list);
  var hint=$e('fzone-hint'); if(hint) hint.textContent=_formFileHint(list, docId||'');
}
function buildFileList(files, docId){
  if(!files||!files.length) return '';
  var seen={};
  return files.map(function(f,i){
    var ft=fType(f);
    var _ext=(f.file_name||'').split('.').pop().toLowerCase();
    var k=_fileNameKey(f.file_name);
    var isDup=!!seen[k];
    if(k) seen[k]=true;
    // class file-item คงไว้ — delFF (workflow.js) ใช้ closest('.file-item') ลบแถวออก
    return '<div class="upl-item file-item'+(isDup?' file-item-dup':'')+'">' +
      '<div class="upl-item-ext" style="color:'+ft.cl+'">'+esc(ft.label)+'</div>' +
      '<div class="file-info"><div class="file-name">'+esc(f.file_name)+(isDup?' <span class="badge badge-muted">ชื่อซ้ำ</span>':'')+'</div>' +
      '<div class="upl-item-meta">'+fsz(f.file_size)+'<span class="upl-dot">•</span><span class="upl-done">อัปโหลดแล้ว</span></div></div>' +
      '<span class="upl-item-ok" title="อัปโหลดแล้ว">'+svg('circle-check',18)+'</span>' +
      '<button class="upl-act" data-action="openViewer" data-path="'+esc(f.file_path)+'" data-name="'+esc(f.file_name)+'" data-ext="'+esc(_ext)+'" title="ดูไฟล์">'+svg('eye',16)+'</button>' +
      (docId?'<button class="upl-act" data-action="openEditor" data-path="'+esc(f.file_path)+'" data-name="'+esc(f.file_name)+'" data-fid="'+f.id+'" data-did="'+docId+'" title="แก้ไขไฟล์">'+svg('edit',16)+'</button>':'')+
      '<button class="upl-act upl-act-del" data-action="delFF" data-id="'+(f.id||'')+'" data-idx="'+i+'" data-path="'+esc(f.file_path||'')+'" title="ลบไฟล์">'+svg('trash',16)+'</button>' +
      '</div>';
  }).join('');
}

function attachFormEvents(){
  var fz=$e('fzone');
  if(fz){
    fz.onclick=function(){$e('finp')&&$e('finp').click()};
    fz.ondragover=function(e){e.preventDefault();fz.classList.add('dragover')};
    fz.ondragleave=function(){fz.classList.remove('dragover')};
    fz.ondrop=function(e){e.preventDefault();fz.classList.remove('dragover');_formDirty=true;doUp(Array.from(e.dataTransfer.files))}
  }
  var fi=$e('finp');
  if(fi) fi.onchange=function(){_formDirty=true;doUp(Array.from(fi.files))}
  // sync hint + count กับรายการไฟล์ตอนเปิดฟอร์ม (แก้ไขมี FF / สร้างใหม่ใช้ PF)
  _setFormFileUi(FDI?FF:PF, FDI||'');
}

/* เขียน workflow_steps ใหม่ทั้งชุดตาม FS (ใช้เมื่อแก้ไขลำดับขั้นของฉบับร่าง) — ลบของเดิมก่อนแล้วใส่ใหม่ */
/* เขียนขั้นตอนใหม่ทั้งชุดจาก FS แล้วตั้งสถานะเอกสาร (docStatus) + current_step (curStep) ไปพร้อมกัน
   finalStatus = 'pending' (ส่งเลย: ขั้น 1 done, ขั้น 2 active) หรืออื่น ๆ (ร่าง: ขั้น 1 active)
   ใช้ replace_workflow_steps (67_workflow_safety.sql) — transaction เดียว ล้มตรงไหนก็ย้อนกลับทั้งหมด
   ยังไม่ได้รัน 67 → วิธีเดิม: ลบทีละแถว ยืนยันว่าลบหมด แล้วใส่ใหม่ทีละแถว (ล้มกลางทาง = ขั้นตอนไม่ครบ) */
async function _rebuildDraftSteps(docId,finalStatus,docStatus,curStep){
  var _now=new Date().toISOString();
  var rows=[];
  for(var i=0;i<FS.length;i++){
    var stepSt,extraSt={};
    if(finalStatus==='pending'&&i===0){
      stepSt='done';extraSt={action_taken:'approve',action_at:_now,completed_at:_now};
    }else if(finalStatus==='pending'&&i===1){
      stepSt='active';extraSt={deadline_datetime:stepDeadline(FS[i].deadline_days)};
    }else{
      stepSt=i===0?'active':'pending';
      if(stepSt==='active') extraSt={deadline_datetime:stepDeadline(FS[i].deadline_days)};
    }
    rows.push(Object.assign({
      step_number:i+1,status:stepSt,
      step_name:FS[i].step_name,role_required:FS[i].role_required||null,
      assigned_to:FS[i].assigned_to||null,deadline_days:FS[i].deadline_days||2
    },extraSt));
  }
  try{
    await drpc('replace_workflow_steps',{p_doc:docId,p_steps:rows,p_status:docStatus,p_current_step:curStep});
    return;
  }catch(e){
    if(!rpcFnMissing(e)){
      if(/status changed/i.test(e.message||'')) throw new Error('สถานะเอกสารเปลี่ยนไปแล้ว (มีผู้ดำเนินการระหว่างที่แก้ไข) — กรุณาเปิดเอกสารใหม่อีกครั้ง');
      throw e;
    }
  }
  var old=await dg('workflow_steps','?document_id=eq.'+safeId(docId)+'&select=id');
  if(Array.isArray(old)&&old.length){
    // ⚠️ ห้ามกลืน error ตรงนี้เด็ดขาด — เดิมเป็น try{...}catch(e){} ที่ไม่ทำอะไรเลย
    // พอ RLS ปฏิเสธการลบ (workflow_steps เคยมีแต่ policy ของ dev) โค้ดก็เดินหน้าใส่ชุดใหม่
    // ทับลงไป เอกสารจึงมีขั้นตอน 2 ชุดซ้อนและ active พร้อมกัน 2 จุด แก้ซ้ำยิ่งทวีคูณ
    for(var k=0;k<old.length;k++){ await dd('workflow_steps',old[k].id); }
    // ยืนยันจากฐานข้อมูลว่าลบหมดจริง ไม่เชื่อค่าที่ dd() คืนอย่างเดียว
    var left=await dg('workflow_steps','?document_id=eq.'+safeId(docId)+'&select=id');
    if(Array.isArray(left)&&left.length){
      throw new Error('ลบขั้นตอนเดิมไม่สำเร็จ ('+left.length+' ขั้นตอนยังค้างอยู่) — ยกเลิกการบันทึกเพื่อไม่ให้ขั้นตอนซ้ำซ้อน กรุณาแจ้งผู้ดูแลระบบ');
    }
  }
  for(var k2=0;k2<rows.length;k2++){
    await dp('workflow_steps',Object.assign({document_id:docId},rows[k2]));
  }
  await dpa('documents',docId,{status:docStatus,current_step:curStep});
}

/* ─── DOC NUMBER GENERATOR ─── */
async function genDocNumber(){
  var thYear=new Date().getFullYear()+543;
  var orgPrefix='GNK';
  try{
    var cfg=await dg('doc_number_settings','?year=eq.'+thYear+'&select=prefix&limit=1');
    if(cfg&&cfg.length&&cfg[0].prefix) orgPrefix=cfg[0].prefix;
  }catch(e){}
  var prefix=orgPrefix+'-'+thYear+'-';
  try{
    var docs=await dg('documents','?doc_number=like.'+encodeURIComponent(prefix)+'*&select=doc_number&order=doc_number.desc&limit=500');
    var maxSeq=0;
    (docs||[]).forEach(function(d){
      if(d.doc_number&&d.doc_number.startsWith(prefix)){
        var seq=parseInt(d.doc_number.replace(prefix,''))||0;
        if(seq>maxSeq) maxSeq=seq;
      }
    });
    return prefix+String(maxSeq+1).padStart(3,'0')
  }catch(e){return prefix+'001'}
}

async function genOutDocNumber(){
  var thYear=new Date().getFullYear()+543;
  var startSeq=1, orgPrefix='กนค.';
  try{
    var cfg=await dg('doc_number_settings','?year=eq.'+thYear+'&select=out_start_seq,out_prefix&limit=1');
    if(cfg&&cfg.length){
      if(cfg[0].out_start_seq) startSeq=cfg[0].out_start_seq;
      if(cfg[0].out_prefix) orgPrefix=cfg[0].out_prefix;
    }
  }catch(e){}
  var prefix=orgPrefix+thYear+'.';
  try{
    var docs=await dg('documents','?doc_type=eq.incoming&doc_number=like.'+encodeURIComponent(prefix)+'*&select=doc_number&order=doc_number.desc&limit=500');
    var maxSeq=0;
    (docs||[]).forEach(function(d){
      if(d.doc_number&&d.doc_number.startsWith(prefix)){
        var seq=parseInt(d.doc_number.replace(prefix,''))||0;
        if(seq>maxSeq) maxSeq=seq;
      }
    });
    return prefix+String(Math.max(maxSeq+1,startSeq)).padStart(2,'0')
  }catch(e){return prefix+String(startSeq).padStart(2,'0')}
}

/* [UX] เรียกก่อน navigate ออกจากฟอร์ม — คืน true ถ้าไปได้, false ถ้า user ยกเลิก */
function confirmLeaveForm(onLeave){
  if(!_formDirty){onLeave();return;}
  showConfirm(
    'ออกจากฟอร์ม?',
    'ข้อมูลที่กรอกไว้จะหายหมด ยืนยันออกจากหน้านี้หรือไม่',
    function(){_formDirty=false;onLeave();},
    {confirmLabel:'ออก ไม่บันทึก',confirmClass:'btn-danger',cancelLabel:'อยู่ต่อ',icon:'warn',iconBg:'#FEF3C7',iconColor:'#D97706'}
  );
}

var _saveBusy=false;
async function saveDoc(status){
  if(_saveBusy)return;
  var a=$e('fal'), title=gv('ftit').trim();
  if(!title){a.innerHTML=alrtH('er','กรุณาระบุชื่อเรื่องเอกสาร');return}
  var _dtype=gv('ftype'), _dcfg=DTYPE_CFG[_dtype]||{};
  var _editDraftSteps=_editDraftMode&&_dtype!=='incoming'; // แก้ไขลำดับขั้นตอนของฉบับร่าง แล้วเขียน workflow ใหม่ (สลับ 2026-07-22)
  if(_dcfg.fields&&_dcfg.fields.length){
    var _fmap={from_department:'ffromdept',addressed_to:'fto',subject_line:'fsubject',doc_date:'fdate',description:'fdsc'};
    for(var _fi=0;_fi<_dcfg.fields.length;_fi++){
      var _rf=_dcfg.fields[_fi];
      if(_dtype==='incoming'&&_rf.db_column==='from_department') continue;
      if(_rf.required&&!( gv(_fmap[_rf.db_column]||_rf.db_column)||'' ).trim()){
        a.innerHTML=alrtH('er','กรุณากรอก: '+_rf.label);return;
      }
    }
  }
  if(_dtype==='outgoing'){
    if(!(gv('fdsc')||'').trim()){a.innerHTML=alrtH('er','กรุณาเลือกประเภทหนังสือ');return}
    if(gv('fdsc')==='เรื่องอื่น ๆ'&&!(gv('fsubject')||'').trim()){a.innerHTML=alrtH('er','กรุณาระบุว่าเป็นเรื่องอะไร');return}
    if(!(gv('ffromdept')||'').trim()){a.innerHTML=alrtH('er','กรุณาระบุชื่อผู้ส่งเอกสาร');return}
    // ขั้นตอนที่ระบบเติมให้และยังอยู่ในรายการ ต้องมีผู้รับผิดชอบครบก่อนบันทึก (ไม่ต้องการก็ลบขั้นนั้นออกได้)
    // — step แก้ไม่ได้อีกหลังสร้างเอกสาร (ฟอร์มแก้ไขไม่มีการ์ด workflow)
    var _missing=FS.filter(function(s){return s.locked&&!s.assigned_to}).map(function(s){return s.step_name});
    if((!FDI||_editDraftSteps)&&_missing.length){a.innerHTML=alrtH('er','กรุณาเลือกผู้ลงนามให้ครบทุกขั้นตอน หรือลบขั้นตอนที่ไม่ต้องการออก (ยังไม่ได้เลือก: '+_missing.join(', ')+')');return}
  }
  if(_dtype==='incoming'&&status!=='draft'){
    if(!_getProjValue()){a.innerHTML=alrtH('er','กรุณาระบุชื่อโครงการ / กิจกรรม');return}
    if(!(gv('fto')||'').trim()){a.innerHTML=alrtH('er','กรุณาเลือกตำแหน่งกนค. ที่รับเอกสาร');return}
  }
  _saveBusy=true;
  var btn=$e('fsub');
  if(btn){btn.disabled=true;btn.innerHTML='<span class="sp"></span> กำลังบันทึก...'}
  try{
    title=normText(title); // เว้นวรรคซ้อน/ท้ายข้อความทำให้ค้นหาและเทียบชื่อเรื่องไม่ตรง
    var fromdept=normText(gv('ffromdept'))||CU.department||'';
    var subj=gv('fsubject').trim();
    var addrto=gv('fto').trim();
    var finalRec=gv('ffinalrec')||null;
    var finalNote=gv('ffinalnote')||null;
    var eventDate=gv('feventdate')||null;
    var _ns=$e('fnotifystep'); var _no=$e('fnotifyoverdue');
    var _outLt=(_dtype==='incoming')?(gv('foutltype')||''):'';
    var _outClub=(_dtype==='incoming')?(gv('fclub')||''):'';
    // โครงการ/กิจกรรม — เก็บใน project_name เสมอ ไม่ว่าจะเป็นฟอร์มไหน เพื่อรวมในรายงานประจำปีได้
    var _projName=_canonProjName((_dtype==='incoming')?_getProjValue():_getProjValue2());
    /* เลขรับต้นทาง — เขียนแยกและกลืน error โดยตั้งใจ คอลัมน์มาจาก
       supabase/43_incoming_receive_no_and_ack.sql ที่อาจยังไม่ถูกรันบนโปรดักชัน
       ถ้ารวมลงใน body การสร้าง/แก้เอกสารทั้งใบจะล้มเพราะคอลัมน์ไม่มี */
    var _saveRecvNo=async function(id){
      var no=(gv('frecvno')||'').trim(), dt=gv('frecvdate')||'';
      if(!id||(!no&&!dt)) return;
      try{ await dpa('documents',id,{received_number:no||null,received_date:dt||null}); }
      catch(e){console.warn('บันทึกเลขรับไม่สำเร็จ (ยังไม่ได้รัน 43_incoming_receive_no_and_ack.sql?):',e)}
    };
    var body={title:title,doc_type:gv('ftype'),urgency:gv('furg'),description:(_dtype==='incoming'?_projName:gv('fdsc')),doc_date:gv('fdate')||new Date().toISOString().slice(0,10),due_date:eventDate,from_department:_dtype==='incoming'?_outClub:fromdept,addressed_to:addrto,subject_line:_dtype==='incoming'?_outLt:(subj||title),final_recipient_id:finalRec,final_recipient_note:finalNote,project_name:_projName||null,status:status,notify_step:_ns?_ns.checked:true,notify_overdue:_no?_no.checked:true};
    if(FDI&&_revEdit){
  // รอบแก้ไข — คงสถานะ (rejected/draft) และวันที่ของเลขที่ออกแล้ว; ไม่แตะขั้นตอนที่ลงนามแล้วถ้าไม่ได้เปลี่ยนผู้ลงนาม
  body.status=_revEdit.status;
  if(_revEdit.issued&&_revEdit.docDate) body.doc_date=_revEdit.docDate;
  await dpa('documents',FDI,Object.assign({},body,{total_steps:FS.length,updated_at:new Date().toISOString()}));
  await _saveRecvNo(FDI);
  var _stepsChanged=_editDraftSteps&&_wfSig(FS)!==_revEdit.sig;
  if(_stepsChanged){
    await _rebuildDraftSteps(FDI,'draft',_revEdit.status,1);   // ลำดับ/ผู้ลงนามเปลี่ยน → ลายเซ็นเดิมไม่ตรงกับขั้นตอนใหม่ ต้องลงนามใหม่ทั้งหมด
  }
  await dp('document_history',{document_id:FDI,action:'แก้ไขเอกสาร',performed_by:CU.id,note:_stepsChanged?'ปรับลำดับ/ผู้ลงนามระหว่างแก้ไข — ต้องลงนามใหม่ทั้งหมด':'แก้ไขข้อมูลเอกสารระหว่างรอบแก้ไข'});
  _formDirty=false;
  var _fid=FDI, _send=status==='pending';
  a.innerHTML=alrtH('ok','บันทึกการแก้ไขแล้ว'+(_send?' — เลือกวิธีส่งฉบับแก้ไขต่อ':''));
  setTimeout(function(){
    nav('det',_fid).then(function(){if(_send) showResubmitModal(_fid).catch(function(e){showAlert('เปิดหน้าต่างส่งฉบับแก้ไขไม่สำเร็จ: '+e.message,'er')})}).catch(function(){});
  },700);
    } else if(FDI){
  // แก้ลำดับขั้นตอนของฉบับร่าง: คงสถานะ draft ไว้ก่อน — _rebuildDraftSteps ตั้งสถานะสุดท้ายพร้อมกับเขียนขั้นตอน
  // (replace_workflow_steps รับเฉพาะเอกสารที่ยังเป็น draft/rejected — ถ้าตั้ง pending ก่อน RPC จะปฏิเสธ)
  await dpa('documents',FDI,Object.assign({},body,{total_steps:FS.length,updated_at:new Date().toISOString()},_editDraftSteps?{status:'draft'}:{}));
  await _saveRecvNo(FDI);
  if(_editDraftSteps){
    // แก้ไขลำดับ/ผู้ลงนามของฉบับร่าง → เขียน workflow_steps ใหม่ตาม FS ที่จัดเรียง
    var _fin=status;
    var _docSt='draft',_curSt=1;
    if(_fin==='pending'){
      if(FS.length===1){ _docSt=['incoming','outgoing'].indexOf(_dtype)>=0?'numbering':'completed'; _curSt=1; }
      else{ _docSt='pending'; _curSt=2; }
    }
    await _rebuildDraftSteps(FDI,_fin,_docSt,_curSt);
    if(_fin==='pending'){
      if(FS.length===1) _fin=_docSt;
      await dp('document_history',{document_id:FDI,action:'ส่งเข้าระบบอีกครั้ง',performed_by:CU.id,note:'แก้ไขลำดับ/ผู้ลงนามแล้วส่งใหม่'});
      try{
        if(FS.length===1) await sendNotifEmail(FDI,'create',_fin,'');
        else await sendNotifEmail(FDI,'resubmit','pending','');
      }catch(e2){}
    }else{
      await dp('document_history',{document_id:FDI,action:'แก้ไขเอกสาร',performed_by:CU.id,note:'ปรับลำดับ/ผู้ลงนามของฉบับร่าง'});
    }
    a.innerHTML=alrtH('ok',status==='pending'?'ส่งเข้าระบบเรียบร้อยแล้ว':'บันทึกร่างเรียบร้อยแล้ว');
    setTimeout(function(){nav('det',FDI)},900)
  } else if(status==='pending'){
    var _rs=await restartDocWorkflow(FDI);
    if(_rs.ok){
      await dp('document_history',{document_id:FDI,action:'ส่งใหม่อีกครั้ง',performed_by:CU.id,note:'ส่งจากฟอร์มแก้ไข — เริ่มขั้นตอนอนุมัติใหม่ทั้งหมด'});
      try{
        if(_rs.singleStep) await sendNotifEmail(FDI,'create',_rs.status,'');
        else await sendNotifEmail(FDI,'resubmit','pending','');
      }catch(e2){}
    }
    a.innerHTML=alrtH('ok','ส่งเข้าระบบเรียบร้อยแล้ว');
    setTimeout(function(){nav('det',FDI)},900)
  } else {
    await dp('document_history',{document_id:FDI,action:'แก้ไขเอกสาร',performed_by:CU.id});
    a.innerHTML=alrtH('ok','บันทึกเรียบร้อยแล้ว');
    setTimeout(function(){nav('det',FDI)},900)
  }

    } else {
      var docNum=(_dtype==='incoming')?await genOutDocNumber():await genDocNumber();
      var finalStatus=status;
      var res=await dp('documents',Object.assign({},body,{status:finalStatus,created_by:CU.id,current_step:1,total_steps:FS.length,doc_number:docNum}));
      if(!Array.isArray(res)||!res[0]||!res[0].id){
        console.error('saveDoc dp error:',res);
        throw new Error('ไม่สามารถสร้างเอกสารได้ กรุณาลองใหม่');
      }
      var did=res[0].id;
      await _saveRecvNo(did);
      try{
        var _now=new Date().toISOString();
        for(var i=0;i<FS.length;i++){
          var stepSt,extraSt={};
          if(finalStatus==='pending'&&i===0){
            stepSt='done';extraSt={action_taken:'approve',action_at:_now,completed_at:_now};
          }else if(finalStatus==='pending'&&i===1){
            stepSt='active';extraSt={deadline_datetime:stepDeadline(FS[i].deadline_days)};
          }else{
            stepSt=i===0?'active':'pending';
            if(stepSt==='active') extraSt={deadline_datetime:stepDeadline(FS[i].deadline_days)};
          }
          var _stRow=Object.assign({},FS[i],extraSt,{document_id:did,step_number:i+1,status:stepSt});
          delete _stRow.locked; delete _stRow.fixSelf; delete _stRow.extra; // flag เฉพาะฝั่ง UI — ตาราง workflow_steps ไม่มีคอลัมน์นี้ (มีแค่ workflow_template_steps)
          await dp('workflow_steps',_stRow);
        }
        if(finalStatus==='pending'){
          await dp('document_history',{document_id:did,action:'ผู้จัดทำยืนยันเอกสาร (อัตโนมัติ)',performed_by:CU.id});
          if(FS.length===1){
            // ทั้งขาเข้าและขาออกที่มี step เดียว (ผู้จัดทำ) ไปรอออกเลขหนังสือเสมอ — ไม่ข้ามไป completed
            var _autoSt=['incoming','outgoing'].indexOf(_dtype)>=0?'numbering':'completed';
            await dpa('documents',did,{status:_autoSt,current_step:1});
            finalStatus=_autoSt;
          }else{
            await dpa('documents',did,{current_step:2});
          }
        }
        for(var j=0;j<PF.length;j++) await dp('document_files',Object.assign({},PF[j],{document_id:did}));
      }catch(stepErr){
        try{await dd('documents',did);}catch(e){}
        throw new Error('สร้าง workflow ไม่สำเร็จ: '+stepErr.message);
      }
      // มีแถวใน document_files แล้ว ไม่ใช่ไฟล์ค้างอีกต่อไป — ถอดออกจากรายการรอเก็บกวาด
      PF.forEach(function(p){ if(typeof _forgetPendingUpload==='function') _forgetPendingUpload(p.file_path) });
      PF=[];
      await dp('document_history',{document_id:did,action:'สร้างเอกสาร',performed_by:CU.id});
      // Notify
      if(_dtype==='incoming'&&finalStatus==='numbering'){
        // แจ้งเตือนตำแหน่งกนค. ที่รับเอกสาร — แจ้งทันทีที่ส่ง ไม่ต้องรอออกเลขหนังสือ
        try{
          var _posCode=body.addressed_to;
          var _posUser=(FU||[]).find(function(u){return u.position_code===_posCode&&u.id!==CU.id});
          if(_posUser){
            var _posEmail=_posUser.contact_email||_posUser.email;
            if(_posEmail&&!_posEmail.includes('@gnk.student')){
              var _eSubj=(SETT.email_prefix||'[กนค.]')+' หนังสือขาเข้า: '+title;
              var _eBody='เรียน '+_posUser.full_name+', มีเอกสารขาเข้าสำหรับท่าน เรื่อง "'+title+'" โครงการ '+body.description;
              var _er=await sendEmailEdge({to:_posEmail,subject:_eSubj,html:_eBody,documentId:did,recipientUserId:_posUser.id});
              if(_er.ok&&typeof showEmailToast==='function') showEmailToast(_posEmail,_eSubj);
              await logNotifRow({document_id:did,recipient_id:_posUser.id,recipient_email:_posEmail,subject:_eSubj,body:_eBody,notification_type:'outgoing',status:_er.ok?'sent':'failed',sent_at:new Date().toISOString()});
            }
          }
        }catch(ne){console.warn('Outgoing notify failed:',ne)}
      } else if(finalStatus==='pending'){
        try{await sendNotifEmail(did,'create','pending','');}catch(e2){}
      }
      a.innerHTML=alrtH('ok',_dtype==='incoming'?'อัพโหลดเอกสารและส่งเรียบร้อยแล้ว':'สร้างเอกสารเรียบร้อยแล้ว');
      var _successMsg=finalStatus==='pending'?'ส่งเอกสารเข้าระบบเรียบร้อยแล้ว รอการอนุมัติตามขั้นตอน':
                      finalStatus==='numbering'?(_dtype==='incoming'?'บันทึกเรียบร้อยแล้ว รอลงทะเบียนรับ':'อัพโหลดและส่งเรียบร้อยแล้ว รอออกเลขที่หนังสือ'):
                      finalStatus==='completed'?'อัพโหลดและส่งเรียบร้อยแล้ว เอกสารถูกบันทึกในระบบ':
                      'บันทึกร่างเรียบร้อยแล้ว';
      setTimeout(function(){
        nav('det',did).then(function(){
          showAlert(_successMsg,'ok');
        }).catch(function(){});
      },600)
    }
  } catch(e){
    _saveBusy=false;
    a.innerHTML=alrtH('er','เกิดข้อผิดพลาด: '+e.message);
    if(btn){btn.disabled=false;btn.innerHTML=_dtype==='incoming'?svg('up',14)+' อัพโหลดและส่งเอกสาร':svg('sign',14)+' ส่งเข้าขั้นตอนอนุมัติ'}
  }
}


