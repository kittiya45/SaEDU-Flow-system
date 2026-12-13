/* ─── APPROVE MODAL & SIGNATURE PLACEMENT ─── */
/* แยกจาก docDetail.js — ต้องโหลดก่อน docDetail.js */

async function showActModal(action,docId){
  var w=$e('mwrap'); if(!w)return;
  var _doc=(await dg('documents','?id=eq.'+docId))[0]||{};
  var isIncoming=_doc.doc_type==='outgoing'; /* สลับ 2026-07-22: outgoing=มีขั้นตอนอนุมัติ ต้องมีลายเซ็น */
  var isApprove=action==='approve';

  _actSigMarks=[]; _actSigLastIdx=-1;
  _sigPreviewFailed=false;
  _actSigPgDims={}; _actSigDefW=null;
  _actSigPdf=null; _actSigPage=1; _actSigZoom=1.0;
  _actSigRenderGen++; // ยกเลิก render ค้างจาก modal รอบก่อน
  _actSigColor='#1C1C1E'; _actSigSz=2;
  var sigColors=['#1C1C1E','#D32F2F','#1565C0','#1B5E20','#7B1FA2'];

  if(isApprove){
    // ── โหมดอนุมัติ: 2-column layout (ซ้าย=form, ขวา=PDF preview) ──
    var html=[
      '<div class="mo"><div class="modal sig-act-modal">',
      '<div class="modal-head">',
      '<span class="modal-title">'+svg('ok',14)+' ยืนยันการอนุมัติ / ลงนาม</span>',
      '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button>',
      '</div>',
      '<div class="modal-body sig-act-body">',

      // ── คอลัมน์ซ้าย: form ──
      '<div class="sig-act-side">',
      '<div class="al al-ok" style="margin-bottom:12px"><span class="al-icon">'+svg('ok',13)+'</span>',
      '<span style="font-size:12px">คุณกำลังจะอนุมัติและลงนามในเอกสารนี้</span></div>',

      // ลายเซ็น
      '<div class="fg" style="margin-bottom:10px">',
      '<label class="fl">ลายเซ็น'+(isIncoming?' <span class="req">*</span>':'<span style="font-size:10px;color:#a89e99;margin-left:4px">(ไม่บังคับ)</span>')+'</label>',
      '<div class="itabs mb-2"><button class="itab" id="sig-tab-c" onclick="sigTabA(\'saved\')" style="display:none">ใช้ที่บันทึกไว้</button><button class="itab on" id="sig-tab-a" onclick="sigTabA(\'draw\')" data-t="draw">วาดลายเซ็น</button><button class="itab" id="sig-tab-b" onclick="sigTabA(\'upload\')" data-t="upload">อัปโหลดรูป</button></div>',
      '<div id="sig-panel-saved" style="display:none">',
      '<div id="sig-saved-empty" style="font-size:12px;color:#a89e99;line-height:1.7;padding:12px;background:#FAFAF8;border-radius:10px;border:1px dashed #EBEBEB">ยังไม่มีลายเซ็นที่บันทึก — ไปที่เมนู <strong>ลายเซ็นของฉัน</strong> เพื่อบันทึกก่อน</div>',
      '<div id="sig-saved-preview" class="hidden" style="border:1px solid #EBEBEB;border-radius:12px;padding:14px;background:#fff;text-align:center">',
      '<img id="sig-saved-img" alt="ลายเซ็นที่บันทึก" style="max-height:100px;max-width:100%;object-fit:contain">',
      '<div style="font-size:10px;color:#a89e99;margin-top:8px">ลายเซ็นจากโปรไฟล์ของคุณ</div>',
      '</div></div>',
      '<div id="sig-panel-draw">',
      '<canvas id="asgc" class="border-[1.5px] border-[#EBEBEB] rounded-[10px] bg-white block w-full cursor-crosshair touch-none" height="110"></canvas>',
      '<button class="btn btn-soft sm mt-1.5 w-full" onclick="clearASig()">ล้างลายเซ็น</button>',
      '<div style="margin-top:10px"><div class="fl" style="margin-bottom:6px">สีหมึก</div>',
      '<div style="display:flex;gap:6px;flex-wrap:wrap">',
      sigColors.map(function(c,i){return '<div class="csw'+(i===0?' on':'')+'" style="width:24px;height:24px;border-radius:50%;cursor:pointer;border:2px solid '+(i===0?'var(--text)':'transparent')+';background:'+c+'" onclick="actSigColor(\''+c+'\',this)"></div>'}).join(''),
      '</div></div>',
      '<div class="fl" style="margin:10px 0 6px">ความหนาเส้น</div>',
      '<input type="range" id="asig-sz" min="1" max="8" value="2" oninput="_actSigSz=+this.value">',
      '</div>',
      '<div id="sig-panel-upload" class="hidden">',
      '<label for="asig-file" class="upload-zone sm" id="asig-drop-zone">',
      uploadZoneInner('อัปโหลดรูปลายเซ็น','แนะนำ PNG พื้นหลังโปร่งใส'),
      '</label>',
      '<input type="file" id="asig-file" accept="image/*" class="hidden">',
      '<div id="asig-prev-wrap" class="hidden" style="margin-top:8px;display:flex;align-items:center;gap:10px;border:1px solid #EBEBEB;border-radius:12px;padding:10px;background:#fff">',
      '<img id="asig-prev" style="height:72px;max-width:150px;object-fit:contain">',
      '<button type="button" class="btn btn-soft sm" id="asig-change" style="margin-left:auto;flex-shrink:0">เปลี่ยนรูป</button>',
      '</div>',
      '</div></div>',

      // ตำแหน่งวางลายเซ็น (หลายจุด หลายหน้าได้)
      '<div class="fg sig-place-card">',
      '<label class="fl" style="display:flex;align-items:center;gap:6px">ตำแหน่งวางลายเซ็น <span class="req">*</span>',
      '<span id="sig-mark-count" class="sig-mark-count">0 จุด</span></label>',
      '<div id="sig-target-file" class="sig-target-file"></div>',
      '<div id="sig-place-req" class="al al-wa al-sm" style="margin:0 0 10px"><span class="al-icon">'+svg('warn',12)+'</span>',
      '<span>คลิกบนเอกสารทางขวาเพื่อวางตำแหน่งลายเซ็นก่อน จึงจะกดยืนยันอนุมัติได้</span></div>',
      '<div class="sig-size-row">',
      '<span class="sig-size-lbl">ขนาดลายเซ็น</span>',
      '<input type="range" id="sig-size" min="6" max="50" value="30" style="flex:1;min-width:0" oninput="_sigSizeAll(+this.value)">',
      '<span id="sig-size-val" class="sig-size-val">30%</span>',
      '</div>',
      '<div id="sig-mark-list" class="sig-mark-list"></div>',
      '<button type="button" class="sig-copy-btn" id="sig-all-pages" style="display:none" onclick="_sigStampAllPages()">'+svg('copy',12)+' วางตำแหน่งเดียวกันทุกหน้า</button>',
      '</div>',

      // หมายเหตุ
      '<div class="fg">',
      '<label class="fl">หมายเหตุ <span class="sig-act-opt">(ถ้ามี)</span></label>',
      '<textarea class="fi" id="anote" rows="2" placeholder="ระบุหมายเหตุเพิ่มเติม..."></textarea>',
      '</div>',

      // hint
      '<div class="sig-act-hint">',
      svg('info',12)+'<span>คลิกบนเอกสารเพื่อวางลายเซ็น · ลากกรอบเพื่อย้าย · ลากมุมส้มปรับขนาด · กด <strong>×</strong> ที่มุมกรอบเพื่อลบจุดนั้น</span>',
      '</div>',
      '</div>',

      // ── คอลัมน์ขวา: toolbar + PDF preview (เต็มพื้นที่) ──
      '<div class="sig-act-preview">',
      '<div id="sig-page-ctrl" class="sig-page-ctrl" style="display:none">',
        '<div id="sig-pg-nav" style="display:flex;align-items:center;gap:4px">',
        '<button id="sig-pg-prev" onclick="_sigPageNav(-1)" class="sig-tb-btn">'+svg('back',12)+'</button>',
        '<select id="sig-page-sel" onchange="_sigGoPage(+this.value)" title="เลือกหน้า" class="sig-tb-sel"><option>หน้า 1</option></select>',
        '<span id="sig-page-total" class="sig-tb-total">/ 1</span>',
        '<button id="sig-pg-next" onclick="_sigPageNav(1)" class="sig-tb-btn">'+svg('tri',12)+'</button>',
        '</div>',
        '<div class="sig-tb-zoom">',
        '<button onclick="_sigZoom(-0.25)" title="ซูมออก" class="sig-tb-btn">'+svg('zout',13)+'</button>',
        '<span id="sig-zoom-info" class="sig-tb-zoom-lbl">100%</span>',
        '<button onclick="_sigZoom(0.25)" title="ซูมเข้า" class="sig-tb-btn">'+svg('zin',13)+'</button>',
        '</div>',
      '</div>',
      '<div id="sig-scroll" onscroll="_sigScrollSync()" class="sig-scroll">',
      '<div id="sig-pos-wrap" class="sig-pos-wrap">',
      '<div class="sig-pos-loading">',
      '<span class="sp" style="border-color:rgba(255,255,255,.25);border-top-color:#fff;width:28px;height:28px;border-width:3px"></span>',
      '<span id="sig-pos-hint">กำลังโหลดเอกสาร...</span></div>',
      '</div></div>',
      '</div>',

      '</div>',
      '<div class="modal-foot">',
      '<button class="btn btn-soft" data-action="closeModal">ยกเลิก</button>',
      '<button class="btn btn-success" data-action="doAct" data-act="approve" data-id="'+docId+'">'+svg('ok',13)+' ยืนยันอนุมัติ</button>',
      '</div></div></div>'
    ];
    w.innerHTML=html.join('');
    setTimeout(function(){
      initActSig();
      _renderSigMarkList();
      _loadSavedSigForActModal().then(function(){_loadSigPosPreview(docId)});
    },80);
    return;
  }

  // ── โหมดส่งคืน: single-column ──
  // ตีกลับกลับไปหาผู้จัดทำเอกสารโดยตรงเสมอ (ไม่ cascade ทีละขั้นแล้ว — ดู doAct() ใน docDetail.js)
  var _cascadeTargetName='ผู้จัดทำ (เอกสารจะถูกส่งคืน)';
  var _cascadeSlaNote='ผู้จัดทำจะต้องแก้ไขและส่งใหม่ภายใน '+(SETT.sla_cascade_days||3)+' วัน (SLA)'+
    (revisionReady(_doc)?' · เมื่อส่งฉบับแก้ไข ระบบจะแจ้งท่าน':'');
  var html=[
    '<div class="mo"><div class="modal">',
    '<div class="modal-head">',
    '<span class="modal-title">'+svg('undo',14)+' ยืนยันการส่งคืน</span>',
    '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button>',
    '</div>',
    '<div class="modal-body">',
    '<div class="al al-er" style="margin-bottom:10px">',
    '<span class="al-icon">'+svg('warn',13)+'</span>',
    '<span>คุณกำลังจะส่งคืนเอกสารเพื่อให้แก้ไข</span></div>',
    '<div class="al al-wa" style="margin-bottom:14px;font-size:12px">',
    '<span class="al-icon">'+svg('undo',13)+'</span>',
    '<div><div>ส่งต่อไปยัง: <strong>'+_cascadeTargetName+'</strong></div>',
    '<div style="color:#a89e99;font-size:11px;margin-top:2px">'+_cascadeSlaNote+'</div></div></div>',
    '<div class="fg"><label class="fl">ส่วนที่ต้องแก้ไข <span class="req">*</span></label>',
    '<select class="fi" id="rev-section">',
    '<option value="">— เลือกส่วนที่ต้องแก้ไข —</option>',
    '<option value="ชื่อเรื่อง / หัวเรื่อง">ชื่อเรื่อง / หัวเรื่อง</option>',
    '<option value="เนื้อหาเอกสาร">เนื้อหาเอกสาร</option>',
    '<option value="รูปแบบเอกสาร / การจัดหน้า">รูปแบบเอกสาร / การจัดหน้า</option>',
    '<option value="ข้อมูลผู้ส่ง / ที่อยู่">ข้อมูลผู้ส่ง / ที่อยู่</option>',
    '<option value="ลายเซ็น / การอนุมัติ">ลายเซ็น / การอนุมัติ</option>',
    '<option value="ไฟล์แนบ">ไฟล์แนบ</option>',
    '<option value="อื่น ๆ (ระบุในหมายเหตุ)">อื่น ๆ (ระบุในหมายเหตุ)</option>',
    '</select></div>',
    '<div class="fg"><label class="fl">รายละเอียดที่ต้องแก้ไข</label>',
    '<textarea class="fi" id="anote" rows="3" placeholder="อธิบายรายละเอียดที่ต้องแก้ไขให้ชัดเจน..."></textarea></div>',
    '<div class="fg"><label class="fl">แนบไฟล์วงแก้ไข (ถ้ามี)</label>',
    '<label for="rej-file" class="upload-zone sm" id="rej-drop-zone">',
    uploadZoneInner('แนบไฟล์ที่วงจุดแก้ไข','PDF หรือรูปภาพที่วง/ไฮไลต์ส่วนที่ต้องแก้ไข'),
    '</label>',
    '<input type="file" id="rej-file" accept=".pdf,image/*" style="display:none" onchange="var n=this.files[0];var d=document.getElementById(\'rej-fname\');if(d&&n)d.textContent=\'✓ \'+n.name;">',
    '<div id="rej-fname" class="text-[11px] text-[#16A34A] font-semibold mt-1"></div></div>',
    // รอบแก้ไข (63): ผู้จัดทำส่งฉบับแก้ไขกลับมาที่ผู้ตีกลับได้เลย ผู้ที่ลงนามก่อนหน้าไม่ต้องเซ็นซ้ำ
    // เว้นแต่ผู้ตีกลับเห็นว่าสิ่งที่ต้องแก้กระทบสิ่งที่คนก่อนหน้าอนุมัติไปแล้ว → บังคับลงนามใหม่ทั้งหมด
    (revisionReady(_doc)?
      '<div class="rej-restart-box"><label class="flex items-start gap-2 text-[13px] cursor-pointer"><input type="checkbox" id="rej-restart" class="mt-1">'+
      '<span><strong>ต้องให้ลงนามใหม่ทั้งหมด</strong>'+
      '<span class="block text-xs text-[#a89e99]">ถ้าไม่เลือก ผู้จัดทำแก้แล้วส่งกลับมาที่ท่านได้เลย ผู้ที่ลงนามก่อนหน้าไม่ต้องลงนามซ้ำ · เลือกเมื่อสิ่งที่ต้องแก้กระทบเนื้อหาที่คนก่อนหน้าอนุมัติไปแล้ว</span></span></label></div>'
      :''),
    '</div>',
    '<div class="modal-foot">',
    '<button class="btn btn-soft" data-action="closeModal">ยกเลิก</button>',
    '<button class="btn btn-danger" data-action="doAct" data-act="reject" data-id="'+docId+'">'+svg('undo',13)+' ยืนยันส่งคืน</button>',
    '</div></div></div>'
  ];
  w.innerHTML=html.join('');
  _wireDropzone($e('rej-drop-zone'),$e('rej-file'),function(inp){inp.onchange&&inp.onchange()});
}

// ─── Signature state ───
var _actSigCtx=null, _actSigDrawing=false;
var _actSigColor='#1C1C1E', _actSigSz=2;
var _actSigMarks=[];   // จุดวางลายเซ็น {page,xFrac,yFrac,wFrac,hFrac} — สัดส่วนเทียบขนาดหน้านั้น
var _sigPreviewFailed=false; // preview โหลดไม่ได้ → วางจุดไม่ได้ → ต้องบล็อกการอนุมัติ ไม่ใช่วางให้อัตโนมัติ
var _actSigLastIdx=-1; // จุดที่แตะล่าสุด ใช้เป็นต้นแบบของ "วางตำแหน่งเดียวกันทุกหน้า"
var _actSigPgDims={};  // ขนาดหน้าแต่ละหน้า (pt) {p:{w,h}} — รองรับเอกสารที่หน้าไม่เท่ากัน
var _actSigDefW=null;  // ขนาดลายเซ็น (สัดส่วนความกว้างหน้า) จากแถบ "ขนาดลายเซ็น" — null = ค่าเริ่มต้น 180pt
var _actSigPdfW=595,_actSigPdfH=842;
var _actSigPdf=null, _actSigPage=1, _actSigZoom=1.0;
var _actSigRenderGen=0; // กัน render ซ้อนกันแล้วล้างกรอบลายเซ็นหาย

function sigTabA(tab){
  var tabA=$e('sig-tab-a'),tabB=$e('sig-tab-b'),tabC=$e('sig-tab-c');
  if(tabA) tabA.className='itab'+(tab==='draw'?' on':'');
  if(tabB) tabB.className='itab'+(tab==='upload'?' on':'');
  if(tabC) tabC.className='itab'+(tab==='saved'?' on':'');
  var dp=$e('sig-panel-draw'); if(dp) dp.style.display=tab==='draw'?'block':'none';
  var up=$e('sig-panel-upload'); if(up) up.style.display=tab==='upload'?'block':'none';
  var sv=$e('sig-panel-saved'); if(sv) sv.style.display=tab==='saved'?'block':'none';
  _updateSigPosIndicator();
}
async function _loadSavedSigForActModal(){
  window._actSigSavedSrc=null;
  var tabC=$e('sig-tab-c'), empty=$e('sig-saved-empty'), prev=$e('sig-saved-preview');
  var path=CU&&CU.signature_path;
  if(!path){
    if(tabC) tabC.style.display='none';
    return;
  }
  try{
    var url=await resolveUserSigPath(path);
    if(!url) return;
    var resp=await fetch(url);
    if(!resp.ok) return;
    var blob=await resp.blob();
    window._actSigSavedSrc=await new Promise(function(ok,no){
      var fr=new FileReader();
      fr.onload=function(){ok(fr.result)};
      fr.onerror=no;
      fr.readAsDataURL(blob);
    });
    if(tabC) tabC.style.display='';
    if(empty) empty.classList.add('hidden');
    if(prev){
      prev.classList.remove('hidden');
      var img=$e('sig-saved-img');
      if(img) img.src=window._actSigSavedSrc;
    }
    sigTabA('saved');
  }catch(e){console.warn('load saved signature failed',e)}
}
function initActSig(){
  var sc=$e('asgc'); if(!sc)return;
  sc.width=sc.offsetWidth||380;
  _actSigCtx=sc.getContext('2d');
  var af=$e('asig-file');
  if(af) af.onchange=function(){previewASig(af)};
  _wireDropzone($e('asig-drop-zone'),af,previewASig);
  var ach=$e('asig-change');
  if(ach) ach.onclick=function(){
    var w=$e('asig-prev-wrap');if(w)w.classList.add('hidden');
    var dz=$e('asig-drop-zone');if(dz)dz.classList.remove('hidden');
    if(af)af.value='';
    window._actSigSrc=null;
    _updateSigPosIndicator();
  };
  sc.onpointerdown=function(e){_actSigDrawing=true;var r=sc.getBoundingClientRect();_actSigCtx.beginPath();_actSigCtx.moveTo((e.clientX-r.left)*(sc.width/r.width),(e.clientY-r.top)*(sc.height/r.height))};
  sc.onpointermove=function(e){if(!_actSigDrawing)return;var r=sc.getBoundingClientRect();_actSigCtx.lineTo((e.clientX-r.left)*(sc.width/r.width),(e.clientY-r.top)*(sc.height/r.height));_actSigCtx.strokeStyle=_actSigColor;_actSigCtx.lineWidth=_actSigSz;_actSigCtx.lineCap='round';_actSigCtx.lineJoin='round';_actSigCtx.stroke()};
  sc.onpointerup=sc.onpointerleave=function(){if(_actSigDrawing){_actSigDrawing=false;_updateSigPosIndicator()}}
}
function actSigColor(c,el){
  _actSigColor=c;
  document.querySelectorAll('#sig-panel-draw .csw').forEach(function(s){s.classList.remove('on')});
  if(el)el.classList.add('on')
}
function clearASig(){var sc=$e('asgc');if(sc&&_actSigCtx)_actSigCtx.clearRect(0,0,sc.width,sc.height);_updateSigPosIndicator()}
function previewASig(inp){
  var f=inp.files[0];if(!f)return;
  var r=new FileReader();r.onload=function(e){
    var p=$e('asig-prev');if(p)p.src=e.target.result;
    var w=$e('asig-prev-wrap');if(w)w.classList.remove('hidden');
    var dz=$e('asig-drop-zone');if(dz)dz.classList.add('hidden');
    window._actSigSrc=e.target.result;
    _updateSigPosIndicator();
  };r.readAsDataURL(f)
}
function getActSigSrc(){
  var savedPanel=$e('sig-panel-saved');
  if(savedPanel&&savedPanel.style.display!=='none'){
    return window._actSigSavedSrc||null;
  }
  var drawPanel=$e('sig-panel-draw');
  if(drawPanel&&drawPanel.style.display!=='none'){
    var sc=$e('asgc');if(!sc)return null;
    return _cropSigCanvas(sc);
  }
  return window._actSigSrc||null;
}

/* ตัดขอบโปร่งใสรอบเส้นลายเซ็นที่วาดออกก่อนใช้งาน — ถ้าไม่ตัด พื้นที่ว่างรอบเส้นจะถูกนับ
   เป็นส่วนหนึ่งของรูป ทำให้ลายเซ็นที่ฝังจริงดูเล็กกว่ากรอบที่เห็นใน preview มาก */
function _cropSigCanvas(sc){
  var w=sc.width,h=sc.height; if(!w||!h)return null;
  var d=sc.getContext('2d').getImageData(0,0,w,h).data;
  var minX=w,minY=h,maxX=-1,maxY=-1;
  for(var y=0;y<h;y++){
    for(var x=0;x<w;x++){
      if(d[(y*w+x)*4+3]>10){
        if(x<minX)minX=x; if(x>maxX)maxX=x;
        if(y<minY)minY=y; if(y>maxY)maxY=y;
      }
    }
  }
  if(maxX<0)return null; // ยังไม่ได้วาดอะไร
  var pad=4;
  minX=Math.max(0,minX-pad);minY=Math.max(0,minY-pad);
  maxX=Math.min(w-1,maxX+pad);maxY=Math.min(h-1,maxY+pad);
  var cw=maxX-minX+1,ch=maxY-minY+1;
  var oc=document.createElement('canvas');oc.width=cw;oc.height=ch;
  oc.getContext('2d').drawImage(sc,minX,minY,cw,ch,0,0,cw,ch);
  return oc.toDataURL('image/png');
}

/* ครอบคำขอเครือข่ายด้วยเวลาจำกัด — เดิมไม่มี timeout สักจุดในเส้นทางนี้
   ขอ signed URL หรือดาวน์โหลด PDF ค้างเมื่อไร กล่องลงนามก็หมุนค้างตลอดกาล
   และเมื่อบังคับให้ต้องวางจุดก่อน ปุ่มยืนยันจะถูกล็อกถาวร = ลงนามไม่ได้เลย
   ล้มเหลวแบบมองเห็นได้พร้อมปุ่มลองใหม่ ดีกว่าหมุนค้างโดยไม่บอกอะไร */
function _sigWithTimeout(promise,ms,label){
  var t;
  return Promise.race([
    Promise.resolve(promise).then(function(v){clearTimeout(t);return v}),
    new Promise(function(_,rej){t=setTimeout(function(){rej(new Error('หมดเวลารอ: '+label))},ms)})
  ]);
}

var _sigPreviewDocId=null;
function _sigRetryPreview(){
  if(!_sigPreviewDocId)return;
  _sigPreviewFailed=false;
  _actSigPdf=null;
  var wrap=$e('sig-pos-wrap');
  if(wrap) wrap.innerHTML='<div class="sig-pos-loading">'+
    '<span class="sp" style="border-color:rgba(255,255,255,.25);border-top-color:#fff;width:28px;height:28px;border-width:3px"></span>'+
    '<span id="sig-pos-hint">กำลังโหลดเอกสาร...</span></div>';
  _loadSigPosPreview(_sigPreviewDocId);
}
function _sigPreviewError(msg){
  _sigPreviewFailed=true;
  var wrap=$e('sig-pos-wrap');
  if(wrap) wrap.innerHTML='<div class="sig-pos-loading" style="gap:14px;padding:28px 22px;text-align:center">'+
    '<span style="opacity:.5">'+svg('warn',30)+'</span>'+
    '<span style="max-width:34ch;line-height:1.75">'+esc(msg)+'</span>'+
    '<button type="button" class="btn btn-soft sm" onclick="_sigRetryPreview()">'+svg('refresh',13)+' ลองโหลดใหม่</button></div>';
  _sigSetPlaceState();
}

async function _loadSigPosPreview(docId){
  var wrap=$e('sig-pos-wrap'),hint=$e('sig-pos-hint');
  if(!wrap)return;
  _sigPreviewDocId=docId;
  try{
    var files=await _sigWithTimeout(dg('document_files','?document_id=eq.'+safeId(docId)+'&file_type=like.application%2Fpdf'),15000,'ดึงรายการไฟล์');
    var _sp=_signPdfWorkingCopy(files);
    if(!_sp||!_sp.working){
      // มี PDF แต่ทุกไฟล์อยู่ในคลัง Google Drive แล้ว (เอกสารเคยจบแล้วถูกส่งกลับมาเดินใหม่)
      // — บอกเหตุผลจริง ไม่ใช่ "ไม่พบไฟล์" ซึ่งจะทำให้คนไปไล่หาว่าไฟล์หายไปไหน
      var _allArchived=Array.isArray(files)&&files.length&&files.every(function(f){return _isArchivedPdfRow(f)});
      _sigPreviewError(_allArchived
        ?'ไฟล์ PDF ของเอกสารนี้ถูกย้ายไปคลัง Google Drive แล้ว จึงลงนามบนไฟล์ไม่ได้ — ให้ผู้จัดทำอัปโหลดไฟล์ PDF ฉบับที่แก้แล้วเข้ามาใหม่ หรือแจ้งผู้ดูแลระบบให้ดึงไฟล์คืนจากคลัง'
        :'ไม่พบไฟล์ PDF ในเอกสารนี้ — ต้องมีไฟล์ PDF อย่างน้อย 1 ไฟล์จึงจะลงนามได้');
      return;
    }
    _sigShowTargetFile(_sp,files);
    var fileUrl=await _sigWithTimeout(resolveFilePath(_sp.working.file_path),15000,'ขอลิงก์ไฟล์จาก Storage');
    if(!fileUrl) throw new Error('ขอลิงก์ไฟล์ไม่สำเร็จ');
    if(!window.pdfjsLib){
      await _sigWithTimeout(loadSc('https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js'),20000,'โหลดตัวอ่าน PDF');
      pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    } else if(!pdfjsLib.GlobalWorkerOptions.workerSrc){
      pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
    _actSigPdf=await _sigWithTimeout(pdfjsLib.getDocument({url:fileUrl,isEvalSupported:false}).promise,30000,'ดาวน์โหลดไฟล์เอกสาร');
    var N=_actSigPdf.numPages;
    _actSigPage=1;

    var ctrl=$e('sig-page-ctrl');
    if(ctrl) ctrl.style.display='flex';
    var nav=$e('sig-pg-nav');
    if(nav) nav.style.display=N>1?'flex':'none';
    var allBtn=$e('sig-all-pages');
    if(allBtn&&N>1) allBtn.style.display='';
    var sel=$e('sig-page-sel');
    if(sel){
      var opts='';for(var p=1;p<=N;p++)opts+='<option value="'+p+'">หน้า '+p+'</option>';
      sel.innerHTML=opts;
    }
    var tot=$e('sig-page-total'); if(tot)tot.textContent='/ '+N;

    // รอให้คอลัมน์ preview มีความกว้างจริงก่อนเรนเดอร์รอบเดียว — เลิก setTimeout ซ้อนที่ทำให้กรอบหาย
    await _waitSigPreviewWidth();
    await _renderSigDoc(true);
    // ตั้งค่าแถบ "ขนาดลายเซ็น" ตามค่าเริ่มต้นของหน้าแรก
    var defPct=Math.round(_sigDefaultWFrac(1)*100);
    var sl=$e('sig-size'); if(sl)sl.value=defPct;
    var slv=$e('sig-size-val'); if(slv)slv.textContent=defPct+'%';
    // ไม่วางจุดเริ่มต้นให้อัตโนมัติอีกต่อไป — เดิม _seedDefaultMark() วางมุมขวาล่างหน้าแรก
    // ด้วยพิกัดตายตัวเหมือนกันทุกคน ผู้ลงนามที่ไม่ลากย้ายจึงเซ็นทับกันหมดจนเหลือให้เห็นลายเดียว
    _sigSetPlaceState();
  }catch(e){
    console.warn('sig pos preview failed:',e);
    var _m=String((e&&e.message)||'');
    _sigPreviewError(
      _m.indexOf('หมดเวลารอ')===0
        ? 'โหลดเอกสารไม่สำเร็จ ('+_m+') — อาจเป็นเพราะอินเทอร์เน็ตช้าหรือหลุด ลองกดโหลดใหม่อีกครั้ง'
        : 'โหลดเอกสารไม่สำเร็จ จึงวางตำแหน่งลายเซ็นไม่ได้ — ลองกดโหลดใหม่ หากยังไม่ได้ให้รีเฟรชหน้า (Cmd+Shift+R) แล้วเปิดใหม่'
    );
  }
}

/* ชื่อไฟล์ที่ลายเซ็นจะลงจริง + เตือนเมื่อมี PDF แนบหลายไฟล์
   ระบบเซ็นได้ทีละไฟล์เท่านั้น (_primarySignPdf เลือกไฟล์ที่อัปโหลดเร็วที่สุด) ไฟล์แนบอื่น
   จะไม่ได้ลายเซ็นเลย — ถ้าไม่บอก ผู้ลงนามจะเข้าใจว่าเซ็นครบทุกไฟล์แล้ว */
function _sigShowTargetFile(sp,allPdfs){
  var box=$e('sig-target-file'); if(!box)return;
  if(!sp||!sp.working){box.innerHTML='';return}
  var others=(allPdfs||[]).filter(function(f){
    return _signFileBaseName(f)!==sp.baseName;
  });
  var oNames={};
  others.forEach(function(f){oNames[_signFileBaseName(f)]=true});
  var oList=Object.keys(oNames);
  box.innerHTML='<div class="sig-target-name">'+svg('pdf_ico',12)+' ลงนามในไฟล์: <strong>'+esc(sp.baseName)+'</strong></div>'+
    (oList.length?'<div class="sig-target-warn">'+svg('warn',12)+' ไฟล์แนบอีก '+oList.length+' ไฟล์จะไม่ได้ลายเซ็น: '+esc(oList.join(' · '))+'</div>':'');
}

/* เปิด/ปิดปุ่มยืนยันตามว่าวางจุดแล้วหรือยัง — บังคับวางเองทุกครั้ง ไม่มีค่าเริ่มต้นให้ */
function _sigSetPlaceState(){
  // ครอบทั้งปุ่มอนุมัติ และปุ่มยืนยันรับทราบ (docAck.js ใช้ markup/ตัววางตำแหน่งชุดเดียวกัน)
  var btn=document.querySelector('#mwrap [data-action="doAct"][data-act="approve"], #mwrap [data-action="doAckConfirm"]');
  var warn=$e('sig-place-req');
  var ok=_actSigMarks.length>0;
  if(btn){
    btn.disabled=!ok;
    btn.style.opacity=ok?'':'.5';
    btn.style.cursor=ok?'':'not-allowed';
    btn.title=ok?'':'กรุณาคลิกบนเอกสารเพื่อวางตำแหน่งลายเซ็นก่อน';
  }
  if(warn) warn.style.display=ok?'none':'';
}

/* รอจน #sig-scroll มีความกว้าง (modal layout นิ่ง) — กันเรนเดอร์ตอนกว้าง=0 */
function _waitSigPreviewWidth(){
  return new Promise(function(resolve){
    var tries=0;
    (function tick(){
      var sc=$e('sig-scroll');
      if(sc&&sc.clientWidth>40){resolve(sc.clientWidth);return}
      if(++tries>40){resolve(sc&&sc.clientWidth||480);return}
      requestAnimationFrame(tick);
    })();
  });
}

/* เลื่อนไปหน้าที่มีจุดเริ่มต้น + วาดกรอบซ้ำหลัง paint — กัน scroll ตอน layout ยังไม่พร้อม */
function _sigRevealDefaultMark(page){
  _sigGoPage(page,true);
  requestAnimationFrame(function(){
    _renderSigStamps();
    _sigGoPage(page,true);
    requestAnimationFrame(function(){
      _renderSigStamps();
      _sigGoPage(page,true);
    });
  });
}

/* เรนเดอร์ทุกหน้าเรียงต่อกันแนวตั้ง (เลื่อนดูได้เหมือน PDF viewer) — แต่ละหน้ามีเลเยอร์วางลายเซ็นของตัวเอง */
async function _renderSigDoc(keepPage){
  if(!_actSigPdf)return;
  var wrap=$e('sig-pos-wrap'); if(!wrap)return;
  var gen=++_actSigRenderGen;
  var N=_actSigPdf.numPages;
  var sc=$e('sig-scroll');
  var pad=24;
  var outerW=Math.max((sc&&sc.clientWidth?sc.clientWidth-pad:wrap.offsetWidth||480)-8,200);

  // สร้างนอก DOM แล้วค่อยสลับทีเดียว — render ซ้อนกันจะไม่ล้างกรอบที่เห็นอยู่กลางคัน
  var host=document.createElement('div');
  host.style.cssText='position:relative;line-height:0;display:flex;flex-direction:column;align-items:stretch;gap:10px;width:100%;min-height:0';
  for(var p=1;p<=N;p++){
    if(gen!==_actSigRenderGen)return;
    var page=await _actSigPdf.getPage(p);
    if(gen!==_actSigRenderGen)return;
    var vp0=page.getViewport({scale:1.0});
    _actSigPgDims[p]={w:vp0.width,h:vp0.height};
    if(p===1){_actSigPdfW=vp0.width;_actSigPdfH=vp0.height;}
    var baseScale=(outerW/vp0.width)*_actSigZoom;
    var sv=page.getViewport({scale:baseScale});
    var canvas=document.createElement('canvas');
    canvas.id='sig-canvas-p'+p;
    canvas.width=sv.width; canvas.height=sv.height;
    canvas.style.cssText='display:block;width:'+vp0.width+'px;height:'+vp0.height+'px;border-radius:2px';
    await page.render({canvasContext:canvas.getContext('2d'),viewport:sv}).promise;
    if(gen!==_actSigRenderGen)return;

    // เลเยอร์วางลายเซ็น: คลิกพื้นที่ว่าง = เพิ่มจุดใหม่บนหน้านั้น, ลากกรอบ = ย้ายตำแหน่ง
    var layer=document.createElement('div');
    layer.id='sig-layer-p'+p;
    layer.className='sig-layer';
    layer.dataset.page=p;
    layer.style.cssText='position:absolute;left:0;top:0;width:'+vp0.width+'px;height:'+vp0.height+'px;cursor:crosshair';
    layer.onclick=(function(pp,ly){return function(e){
      if(e.target!==ly)return;
      var lr=ly.getBoundingClientRect();
      _addSigMarkAt((e.clientX-lr.left)/lr.width,(e.clientY-lr.top)/lr.height,pp);
    }})(p,layer);

    var badge=document.createElement('div');
    badge.textContent=p+' / '+N;
    badge.style.cssText='position:absolute;left:6px;bottom:6px;background:rgba(0,0,0,.45);color:#fff;font-size:10px;font-weight:600;padding:2px 7px;border-radius:10px;pointer-events:none;line-height:1.5;z-index:3';

    var inner=document.createElement('div');
    inner.className='sig-pg-inner';
    inner.style.cssText='position:absolute;left:0;top:0;width:'+vp0.width+'px;height:'+vp0.height+'px;transform:scale('+baseScale+');transform-origin:top left';
    inner.appendChild(canvas); inner.appendChild(layer);

    var cont=document.createElement('div');
    cont.className='sig-pg-cont';
    cont.dataset.page=p;
    cont.dataset.scale=String(baseScale);
    cont.style.cssText='position:relative;flex-shrink:0;line-height:0;width:'+(vp0.width*baseScale)+'px;height:'+(vp0.height*baseScale)+'px;overflow:hidden;border-radius:2px;box-shadow:0 4px 16px rgba(0,0,0,.45);background:#fff';
    cont.appendChild(inner); cont.appendChild(badge);
    host.appendChild(cont);
  }
  if(gen!==_actSigRenderGen)return;

  wrap.style.cssText=host.style.cssText;
  wrap.innerHTML='';
  while(host.firstChild)wrap.appendChild(host.firstChild);

  _renderSigStamps();
  var zi=$e('sig-zoom-info'); if(zi) zi.textContent=Math.round(_actSigZoom*100)+'%';
  if(keepPage)_sigGoPage(_actSigPage,true);
  else _sigPageUI(_actSigPage);
  requestAnimationFrame(function(){
    if(gen!==_actSigRenderGen)return;
    _renderSigStamps();
    if(keepPage)_sigGoPage(_actSigPage,true);
  });
}

/* กระโดดไปหน้า p (จาก dropdown / ปุ่มลูกศร / chip) */
function _sigGoPage(p,instant){
  if(!_actSigPdf)return;
  p=Math.min(Math.max(+p||1,1),_actSigPdf.numPages);
  _actSigPage=p;
  var sc=$e('sig-scroll'),cont=document.querySelector('.sig-pg-cont[data-page="'+p+'"]');
  if(sc&&cont){
    var top=cont.getBoundingClientRect().top-sc.getBoundingClientRect().top+sc.scrollTop-12;
    sc.scrollTo({top:Math.max(0,top),behavior:instant?'auto':'smooth'});
  }
  _sigPageUI(p);
}

function _sigPageNav(dir){_sigGoPage(_actSigPage+dir)}

function _sigPageUI(p){
  var sel=$e('sig-page-sel'); if(sel&&+sel.value!==p)sel.value=p;
  var N=_actSigPdf?_actSigPdf.numPages:1;
  var bp=$e('sig-pg-prev'),bn=$e('sig-pg-next');
  if(bp){bp.disabled=p<=1;bp.style.opacity=p<=1?'0.35':'1';}
  if(bn){bn.disabled=p>=N;bn.style.opacity=p>=N?'0.35':'1';}
}

/* sync dropdown เลขหน้ากับตำแหน่ง scroll (หน้าที่อยู่กลางจอ) */
var _sigScrollTick=false;
function _sigScrollSync(){
  if(_sigScrollTick)return;
  _sigScrollTick=true;
  requestAnimationFrame(function(){
    _sigScrollTick=false;
    var sc=$e('sig-scroll'); if(!sc)return;
    var mid=sc.getBoundingClientRect().top+sc.clientHeight/2;
    var best=null,bd=1e9;
    document.querySelectorAll('.sig-pg-cont').forEach(function(c){
      var r=c.getBoundingClientRect();
      var d=Math.abs((r.top+r.height/2)-mid);
      if(d<bd){bd=d;best=c}
    });
    if(best){_actSigPage=+best.dataset.page;_sigPageUI(_actSigPage);}
  });
}

async function _sigZoom(delta){
  if(!_actSigPdf)return;
  var newZoom=Math.round(Math.min(3,Math.max(0.5,_actSigZoom+delta))*100)/100;
  if(newZoom===_actSigZoom)return;
  _actSigZoom=newZoom;
  await _renderSigDoc(true);
}

// ─── Multi-stamp placement ───
function _sigPgDim(p){return _actSigPgDims[p]||{w:_actSigPdfW,h:_actSigPdfH}}
function _sigDefaultWFrac(p){if(_actSigDefW)return _actSigDefW;var d=_sigPgDim(p);return Math.min(180/d.w,0.5)}
function _sigHFrac(wf,p){var d=_sigPgDim(p);return (wf*d.w/3)/d.h} // กรอบสัดส่วน 3:1 เทียบขนาดหน้านั้น

/* แถบ "ขนาดลายเซ็น" — ปรับทุกจุดพร้อมกัน (ลายเซ็นเดียวกันควรขนาดเท่ากันทุกจุด) และเป็นค่าเริ่มต้นของจุดใหม่ */
function _sigSizeAll(pct){
  var v=$e('sig-size-val'); if(v)v.textContent=pct+'%';
  _actSigDefW=pct/100;
  _actSigMarks.forEach(function(m){
    m.wFrac=_actSigDefW;
    m.hFrac=_sigHFrac(m.wFrac,m.page);
    m.xFrac=Math.min(m.xFrac,Math.max(0,1-m.wFrac));
    m.yFrac=Math.min(m.yFrac,Math.max(0,1-m.hFrac));
  });
  _renderSigStamps();
}

/* ⚠️ ห้ามเพิ่มการวางจุดเริ่มต้นอัตโนมัติกลับเข้ามา — เดิมมี _seedDefaultMark() ที่วางจุดแรก
   ไว้มุมขวาล่างหน้าแรกด้วยพิกัดตายตัว และ _actSigMarks ถูกล้างทุกครั้งที่เปิดกล่องลงนาม
   ผู้ลงนามทุกคนที่ไม่ลากย้ายจึงเซ็นทับตำแหน่งเดียวกันเป๊ะ เอกสารที่ผ่านมา 5 คนจึงเหลือ
   ลายเซ็นให้เห็นลายเดียว (รวมถึงกรณีคนเดียวต้องเซ็น 2 ขั้นตอนก็ทับตัวเอง)
   ตอนนี้บังคับให้วางเองทุกครั้ง — ดู _sigSetPlaceState() และ guard ใน doAct() */

function _addSigMarkAt(xf,yf,p){
  p=p||_actSigPage;
  var wf=_sigDefaultWFrac(p),hf=_sigHFrac(wf,p);
  _actSigMarks.push({page:p,wFrac:wf,hFrac:hf,
    xFrac:Math.max(0,Math.min(1-wf,xf-wf/2)),
    yFrac:Math.max(0,Math.min(1-hf,yf-hf/2))});
  _actSigLastIdx=_actSigMarks.length-1;
  _renderSigStamps();_renderSigMarkList();
}

function _rmSigMark(i){
  _actSigMarks.splice(i,1);
  if(_actSigLastIdx>=_actSigMarks.length)_actSigLastIdx=_actSigMarks.length-1;
  _renderSigStamps();_renderSigMarkList();
}

/* วางลายเซ็นตำแหน่งเดียวกันบนทุกหน้าที่ยังไม่มีจุด (ใช้จุดล่าสุดเป็นต้นแบบ) */
function _sigStampAllPages(){
  if(!_actSigPdf)return;
  var ref=_actSigMarks[_actSigLastIdx]||_actSigMarks[_actSigMarks.length-1]||null;
  var have={};_actSigMarks.forEach(function(m){have[m.page]=1});
  for(var p=1;p<=_actSigPdf.numPages;p++){
    if(have[p])continue;
    var wf=ref?ref.wFrac:_sigDefaultWFrac(p);
    var hf=_sigHFrac(wf,p),d=_sigPgDim(p);
    var xf=ref?Math.min(ref.xFrac,Math.max(0,1-wf)):Math.max(0,1-wf-40/d.w);
    var yf=ref?Math.min(ref.yFrac,Math.max(0,1-hf)):Math.max(0,1-hf-40/d.h);
    _actSigMarks.push({page:p,xFrac:xf,yFrac:yf,wFrac:wf,hFrac:hf});
  }
  _renderSigStamps();_renderSigMarkList();
}

/* วาดกรอบลายเซ็นทุกจุดลงบนเลเยอร์ของหน้าที่จุดนั้นอยู่ (ทุกหน้าแสดงพร้อมกันใน scroll viewer) */
function _renderSigStamps(){
  document.querySelectorAll('#sig-pos-wrap .sig-layer').forEach(function(l){l.innerHTML=''});
  _actSigMarks.forEach(function(m,i){
    var layer=$e('sig-layer-p'+m.page);
    if(!layer)return;
    var dim=_sigPgDim(m.page);
    layer.appendChild(_mkStampEl(m,i,dim.w,dim.h));
  });
}

function _mkStampEl(m,i,cw,ch){
  var hf=m.hFrac!=null?m.hFrac:_sigHFrac(m.wFrac,m.page);
  var w=m.wFrac*cw,h=hf*ch;
  var el=document.createElement('div');
  el.className='sig-stamp';
  el.dataset.idx=i;
  el.style.cssText='position:absolute;box-sizing:border-box;border:1.5px solid #E83A00;border-radius:4px;cursor:grab;touch-action:none;overflow:visible;left:'+(m.xFrac*cw)+'px;top:'+(m.yFrac*ch)+'px;width:'+w+'px;height:'+h+'px';

  var inner=document.createElement('div');
  inner.className='sig-stamp-inner';
  el.appendChild(inner);
  _paintStamp(el);

  var del=document.createElement('button');
  del.type='button';
  del.className='sig-stamp-del';
  del.innerHTML='&times;';
  del.title='ลบลายเซ็นจุดนี้';
  del.setAttribute('aria-label','ลบลายเซ็น');
  del.onpointerdown=function(e){e.stopPropagation()};
  del.onclick=function(e){e.stopPropagation();_rmSigMark(i)};
  el.appendChild(del);

  var rz=document.createElement('div');
  rz.className='sig-stamp-rz';
  rz.title='ลากเพื่อปรับขนาด';
  el.appendChild(rz);

  // ลากย้ายตำแหน่ง (pointer capture — รองรับทั้งเมาส์และนิ้ว)
  el.onpointerdown=function(e){
    if(e.target===rz||e.target===del)return;
    e.preventDefault();e.stopPropagation();
    var slot=el.closest('.sig-pg-cont');
    var s=slot?(parseFloat(slot.dataset.scale)||1):1;
    var sx=e.clientX,sy=e.clientY,ox=m.xFrac*cw,oy=m.yFrac*ch;
    el.setPointerCapture(e.pointerId);
    el.style.cursor='grabbing';
    el.style.boxShadow='0 0 0 3px rgba(232,58,0,.15),0 6px 16px rgba(0,0,0,.25)';
    _actSigLastIdx=i;
    el.onpointermove=function(ev){
      var nx=Math.max(0,Math.min(cw-w,ox+(ev.clientX-sx)/s));
      var ny=Math.max(0,Math.min(ch-h,oy+(ev.clientY-sy)/s));
      el.style.left=nx+'px';el.style.top=ny+'px';
      m.xFrac=nx/cw;m.yFrac=ny/ch;
    };
    el.onpointerup=el.onpointercancel=function(ev){
      el.onpointermove=el.onpointerup=el.onpointercancel=null;
      try{el.releasePointerCapture(ev.pointerId)}catch(_e){}
      el.style.cursor='grab';el.style.boxShadow='';
    };
  };

  // ลากมุมปรับขนาด (คงสัดส่วน 3:1)
  rz.onpointerdown=function(e){
    e.preventDefault();e.stopPropagation();
    var slot=el.closest('.sig-pg-cont');
    var s=slot?(parseFloat(slot.dataset.scale)||1):1;
    var sx=e.clientX,ow=w;
    rz.setPointerCapture(e.pointerId);
    _actSigLastIdx=i;
    rz.onpointermove=function(ev){
      var nw=Math.max(cw*0.05,Math.min(cw*0.6,ow+(ev.clientX-sx)/s));
      nw=Math.min(nw,cw-m.xFrac*cw);
      var nh=Math.max(ch*0.03,Math.min(ch*0.45,nw/3));
      nh=Math.min(nh,ch-m.yFrac*ch);
      nw=Math.min(nw,nh*3);
      w=nw;h=nh;
      el.style.width=w+'px';el.style.height=h+'px';
      m.wFrac=w/cw;
      m.hFrac=h/ch;
    };
    rz.onpointerup=rz.onpointercancel=function(ev){
      rz.onpointermove=rz.onpointerup=rz.onpointercancel=null;
      try{rz.releasePointerCapture(ev.pointerId)}catch(_e){}
      // sync แถบ "ขนาดลายเซ็น" กับขนาดที่เพิ่งลากปรับ — จุดที่เพิ่มใหม่จะใช้ขนาดนี้ด้วย
      _actSigDefW=m.wFrac;
      var s=$e('sig-size');if(s)s.value=Math.round(m.wFrac*100);
      var v=$e('sig-size-val');if(v)v.textContent=Math.round(m.wFrac*100)+'%';
    };
  };
  return el;
}

function _paintStamp(el){
  var src=getActSigSrc();
  var inner=el.querySelector('.sig-stamp-inner');
  if(!inner) return;
  inner.style.overflow='hidden';
  inner.style.position='absolute';
  inner.style.inset='0';
  inner.style.borderRadius='2px';
  var img=inner.querySelector('img.sig-stamp-img');
  if(!src){
    if(img) img.remove();
    inner.style.background='rgba(232,58,0,0.12)';
    return;
  }
  inner.style.background='rgba(255,255,255,.55)';
  if(!img){
    img=document.createElement('img');
    img.className='sig-stamp-img';
    img.draggable=false;
    img.alt='';
    img.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:contain;object-position:center;pointer-events:none;display:block';
    inner.appendChild(img);
  }
  if(img.src!==src) img.src=src;
}

/* รีเฟรชภาพลายเซ็นในทุกกรอบ — เรียกทุกครั้งที่วาด/ลบ/อัปโหลดลายเซ็นใหม่ */
function _updateSigPosIndicator(){
  document.querySelectorAll('#sig-pos-wrap .sig-stamp').forEach(function(el){_paintStamp(el)});
}

/* รายการจุดวางในคอลัมน์ซ้าย */
function _renderSigMarkList(){
  var list=$e('sig-mark-list'),cnt=$e('sig-mark-count');
  if(cnt)cnt.textContent=_actSigMarks.length+' จุด';
  // ทุกครั้งที่จำนวนจุดเปลี่ยน (เพิ่ม/ลบ) ต้องคำนวณสถานะปุ่มยืนยันใหม่
  if(typeof _sigSetPlaceState==='function') _sigSetPlaceState();
  if(!list)return;
  if(!_actSigMarks.length){
    list.innerHTML='<div class="sig-mark-empty">ยังไม่มีจุดวาง · คลิกบนเอกสารเพื่อวางลายเซ็น</div>';
    return;
  }
  list.innerHTML=_actSigMarks.map(function(m,i){
    return '<span class="sig-mark-chip">'
      +'<a href="javascript:void(0)" onclick="_sigGoMark('+i+')">หน้า '+m.page+'</a>'
      +'<button type="button" class="sig-mark-chip-del" title="ลบจุดนี้" onclick="_rmSigMark('+i+')">&times;</button></span>';
  }).join('');
}

/* คลิก chip → เลื่อนไปหน้านั้นแล้วกะพริบกรอบที่เลือก */
function _sigGoMark(i){
  var m=_actSigMarks[i]; if(!m||!_actSigPdf)return;
  _sigGoPage(m.page);
  var el=document.querySelector('#sig-pos-wrap .sig-stamp[data-idx="'+i+'"]');
  if(el){
    el.style.boxShadow='0 0 0 4px rgba(232,58,0,.3)';
    setTimeout(function(){el.style.boxShadow=''},700);
  }
}
