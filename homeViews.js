/* ─── CALENDAR STATE ───
   ปฏิทินบนหน้าภาพรวมแสดงทีละ _CAL_SPAN วัน เริ่มที่ _calStart (วันอาทิตย์) · ‹ › เลื่อนทีละช่วง
   ตอนนี้ 7 วัน (สัปดาห์เดียว) — เคยลอง 14 วันสองแถว แล้วผู้ใช้ขอกลับเป็นสัปดาห์เดียว (2026-12-12)
   โค้ดรองรับหลายแถวอยู่แล้ว: เปลี่ยน _CAL_SPAN เป็น 14 ได้เลย (วงกลมเลื่อนข้ามแถวด้วย _CAL_ROW_PITCH)
   _calStart แยกจาก _calSel เพราะคลิกวันในแถวล่างต้องไม่ทำให้ช่วงที่แสดงเลื่อนตาม */
var _calSel='';          /* YYYY-MM-DD · ว่าง = วันนี้ */
var _calStart='';        /* YYYY-MM-DD วันอาทิตย์แรกของช่วง · ว่าง = สัปดาห์ของวันที่เลือก */
var _CAL_SPAN=7;
var _CAL_ROW_PITCH=56;   /* ความสูงแถววัน (ปุ่ม 38 + จุด 10) + ช่องไฟ 8 — ต้องตรงกับ .cal-wk-days/.cal-wk-cell ใน styles.css */
var _calDocs=[];
var _calEvts=[];
var _calAnimDir=0;       /* ทิศของแอนิเมชันรอบ render ถัดไป: 1 มาจากขวา · -1 มาจากซ้าย · 0 ไม่เล่น */

/* ─── PROJECT SUMMARY STATE ─── */
var _projYear=new Date().getFullYear()+543;
/* หน้าแรกแสดงแค่ไม่กี่โครงการแรก (เรียงตามจำนวนเอกสาร) — ทั้งปีมีหลายสิบโครงการ ตารางเต็มยาวจนดันการ์ดอื่นตกจอ
   ที่เหลือซ่อนไว้ในแถว data-proj-extra กด "แสดงทั้งหมด" เพื่อกางในที่เดิม ไม่ต้องโหลดใหม่ */
var _PROJ_ROWS=5;

async function _loadEvtsDB(){
  try{
    var _ev=await dg('calendar_events','?order=date');
    _calEvts=Array.isArray(_ev)?_ev:[];
  }catch(e){_calEvts=[];}
}
function _calShift(ymd,n){
  var dt=new Date(ymd+'T12:00:00'); dt.setDate(dt.getDate()+n); return _calYmd(dt);
}
function _calCur(){ return _calSel||_calYmd(); }
function _calSunday(ymd){ return _calShift(ymd,-new Date(ymd+'T12:00:00').getDay()); }
/* วันแรกของช่วงที่แสดง — ถ้าวันที่เลือกหลุดช่วง (เช่น เพิ่งเพิ่มกิจกรรมวันไกล ๆ) ให้เริ่มที่สัปดาห์ของวันนั้น */
function _calViewStart(){
  var sel=_calCur();
  if(!_calStart||sel<_calStart||sel>_calShift(_calStart,_CAL_SPAN-1)) _calStart=_calSunday(sel);
  return _calStart;
}
function _calInView(d){ var s=_calViewStart(); return d>=s&&d<=_calShift(s,_CAL_SPAN-1); }
/* ตำแหน่งวงกลมขาวของช่องที่ i (0–13): คอลัมน์ = ความกว้างตัวเอง × i%7 · แถว = _CAL_ROW_PITCH */
function _calPillTf(i){ return 'translate('+(i%7*100)+'%,'+(Math.floor(i/7)*_CAL_ROW_PITCH)+'px)'; }
/* เลื่อนทีละช่วง (dir = -1/1) — วันที่เลือกเลื่อนตามไปช่องเดิม */
function _calNav(dir){
  var n=dir*_CAL_SPAN;
  _calStart=_calShift(_calViewStart(),n); _calSel=_calShift(_calCur(),n);
  _calAnimDir=dir; _renderCal();
}
function _calToday(){
  var t=_calYmd(), cur=_calCur();
  if(t===cur) return;
  if(_calInView(t)){ _calPick(t); return; }
  _calAnimDir=t>cur?1:-1; _calSel=t; _calStart=_calSunday(t); _renderCal();
}
/* เลือกวัน — วันในช่วงที่แสดงอัปเดตในที่ (วงกลมเลื่อนไปหาวันใหม่ได้ทั้งแนวนอนและข้ามแถว) ไม่ render ทั้งการ์ด
   วันนอกช่วง (กดลูกศรเลยขอบ) เลื่อนช่วงไปทีละ _CAL_SPAN วัน */
function _calPick(d){
  var cur=_calCur(); if(d===cur) return;
  var dir=d>cur?1:-1;
  /* หาช่วงก่อนเปลี่ยน _calSel — ไม่งั้น _calViewStart() เห็นวันที่เลือกหลุดช่วงแล้วรีเซ็ตเป็นสัปดาห์ของวันนั้น
     ช่วงจะเลื่อนครั้งละ 1 สัปดาห์แทน 2 และตารางไม่ตรงกับปุ่ม ‹ › */
  var s=_calViewStart(), inView=_calInView(d);
  _calSel=d;
  var w=$e('cal-widget'), btn=inView&&w&&w.querySelector('.cal-wk-day[data-d="'+d+'"]');
  if(!btn){
    if(!inView){ while(d<s) s=_calShift(s,-_CAL_SPAN); while(d>_calShift(s,_CAL_SPAN-1)) s=_calShift(s,_CAL_SPAN); _calStart=s; }
    _calAnimDir=dir; _renderCal(); return;
  }
  w.querySelectorAll('.cal-wk-day').forEach(function(b){
    var on=b===btn;
    b.classList.toggle('is-sel',on); b.setAttribute('aria-selected',on?'true':'false'); b.tabIndex=on?0:-1;
    b.parentNode.classList.toggle('is-sel',on);
  });
  var pill=w.querySelector('.cal-wk-pill');
  if(pill) pill.style.transform=_calPillTf(+btn.getAttribute('data-i'));
  var panel=w.querySelector('.cal-panel');
  if(panel){ panel.innerHTML=_calPanelHtml(d,dir); panel.scrollTop=0; panel.setAttribute('aria-label',_calLongDate(d)); }
}
/* ลูกศรซ้าย/ขวา = วันก่อน/ถัดไป · ขึ้น/ลง = สัปดาห์ก่อน/ถัดไป (เลยขอบแล้วเลื่อนช่วง) · Home/End = ต้น/ท้ายสัปดาห์ */
function _calKey(e){
  var cur=_calCur(), wd=new Date(cur+'T12:00:00').getDay(), next=null;
  if(e.key==='ArrowRight') next=_calShift(cur,1);
  else if(e.key==='ArrowLeft') next=_calShift(cur,-1);
  else if(e.key==='ArrowDown') next=_calShift(cur,7);
  else if(e.key==='ArrowUp') next=_calShift(cur,-7);
  else if(e.key==='Home') next=_calShift(cur,-wd);
  else if(e.key==='End') next=_calShift(cur,6-wd);
  if(next===null) return;
  e.preventDefault();
  _calPick(next);
  var w=$e('cal-widget'), b=w&&w.querySelector('.cal-wk-day.is-sel'); if(b) b.focus();
}
/* เปิด popup เพิ่มกิจกรรม — โครงเดียวกับ showTmplUpload() ใน templates.js */
var _calNewEvtPrivate=false;
function showCalAddEvt(){
  var w=$e('mwrap'); if(!w) return;
  var defDate=_calSel||_calYmd();
  _calNewEvtPrivate=false;

  w.innerHTML=[
    '<div id="cal-evt-overlay" class="mo" style="position:fixed;inset:0;z-index:9999;background:rgba(24,18,14,0.4);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;">',

      '<div class="modal" style="max-width:440px;width:95%;border-radius:28px;background:#fff;box-shadow:0 40px 100px -20px rgba(232,58,0,.15);border:1px solid rgba(232,58,0,.05);overflow:hidden;position:relative;" onclick="event.stopPropagation()">',

        // HEADER
        '<div class="modal-head" style="padding:28px 32px 20px 32px;background:linear-gradient(to bottom, rgba(232,58,0,.05), #fff);border:none;display:flex;justify-content:space-between;align-items:flex-start;">',

          '<div class="flex flex-col gap-1">',
            '<div style="color:#E83A00;font-weight:800;font-size:10px;letter-spacing:.12em;text-transform:uppercase;display:flex;align-items:center;gap:6px;">',
              '<span style="width:10px;height:2px;background:#E83A00;border-radius:2px;"></span>',
              'ปฏิทินกิจกรรม',
            '</div>',

            '<span class="modal-title" style="font-size:19px;font-weight:850;color:#18120E;letter-spacing:-0.02em;">',
              'เพิ่มกิจกรรมใหม่',
            '</span>',
          '</div>',

          '<button type="button" id="btn-close-cal-evt" class="btn btn-soft sm btn-icon" style="cursor:pointer;background:rgba(232,58,0,.08);color:#E83A00;border-radius:12px;width:34px;height:34px;border:none;display:flex;align-items:center;justify-content:center;">',
            svg('x',14),
          '</button>',

        '</div>',

        // BODY
        '<div class="modal-body" style="padding:0 32px 24px 32px;">',

          '<div class="fg" style="margin-bottom:16px;">',
            '<label class="fl" style="display:block;font-size:11.5px;font-weight:700;color:#18120E;margin-bottom:6px;">',
              'ชื่อกิจกรรม <span class="req" style="color:#E83A00">*</span>',
            '</label>',
            '<input class="fi" id="cal-inp" type="text" placeholder="เช่น ประชุม กนค." style="width:100%;height:44px;padding:0 14px;font-size:12.5px;border-radius:12px;border:1.5px solid #F1F1F1;background:#FAFAFA;outline:none;" onkeydown="if(event.key===\'Enter\')_calSaveEvt()">',
          '</div>',

          '<div class="fg" style="margin:0">',
            '<label class="fl" style="display:block;font-size:11.5px;font-weight:700;color:#18120E;margin-bottom:6px;">',
              'วันที่ <span class="req" style="color:#E83A00">*</span>',
            '</label>',
            '<input class="fi" id="cal-date" type="date" value="'+defDate+'" style="width:100%;height:44px;padding:0 14px;font-size:12.5px;border-radius:12px;border:1.5px solid #F1F1F1;background:#FAFAFA;">',
          '</div>',

          '<div class="fg" style="margin:16px 0 0">',
            '<label class="fl" style="display:block;font-size:11.5px;font-weight:700;color:#18120E;margin-bottom:6px;">',
              'การมองเห็น',
            '</label>',
            '<div style="display:flex;gap:8px">',
              '<button type="button" id="cal-vis-pub" onclick="_calSetVis(false)" style="flex:1;height:40px;border-radius:12px;border:1.5px solid #E83A00;background:#FFF5F0;color:#E83A00;font-size:12px;font-weight:700;cursor:pointer;">สาธารณะ — ทุกคนเห็น</button>',
              '<button type="button" id="cal-vis-priv" onclick="_calSetVis(true)" style="flex:1;height:40px;border-radius:12px;border:1.5px solid #EBEBEB;background:#FAFAFA;color:#6b6560;font-size:12px;font-weight:700;cursor:pointer;">ส่วนตัว — เห็นแค่ฉัน</button>',
            '</div>',
          '</div>',

        '</div>',

        // FOOTER
        '<div class="modal-foot" style="padding:0 32px 32px 32px;border:none;background:none;display:flex;gap:10px;">',

          '<button type="button" id="btn-cancel-cal-evt" class="btn btn-soft" style="cursor:pointer;flex:1;height:46px;border-radius:14px;font-weight:600;font-size:12.5px;border:1px solid #EBEBEB;background:#fff;color:#6b6560;">',
            'ยกเลิก',
          '</button>',

          '<button type="button" id="btn-save-cal-evt" class="btn btn-primary" style="cursor:pointer;flex:1.8;height:46px;border-radius:14px;font-weight:700;font-size:12.5px;background:#E83A00;color:#fff;display:flex;align-items:center;justify-content:center;gap:8px;border:none;box-shadow:0 8px 16px -4px rgba(232,58,0,.3);">',
            'บันทึก',
          '</button>',

        '</div>',

      '</div>',
    '</div>'
  ].join('');

  var overlay=$e('cal-evt-overlay');
  var closeBtn=$e('btn-close-cal-evt');
  var cancelBtn=$e('btn-cancel-cal-evt');
  var saveBtn=$e('btn-save-cal-evt');

  function closeModal(){ w.innerHTML=''; }

  overlay.addEventListener('click',function(){ closeModal(); });
  closeBtn.addEventListener('click',function(e){ e.preventDefault();e.stopPropagation();closeModal(); });
  cancelBtn.addEventListener('click',function(e){ e.preventDefault();e.stopPropagation();closeModal(); });
  saveBtn.addEventListener('click',function(e){ e.preventDefault();e.stopPropagation();_calSaveEvt(); });

  setTimeout(function(){var i=$e('cal-inp');if(i)i.focus()},50);
}
function _calSetVis(priv){
  _calNewEvtPrivate=priv;
  var pub=$e('cal-vis-pub'), pv=$e('cal-vis-priv');
  if(!pub||!pv) return;
  function style(btn,on){
    btn.style.border=on?'1.5px solid #E83A00':'1.5px solid #EBEBEB';
    btn.style.background=on?'#FFF5F0':'#FAFAFA';
    btn.style.color=on?'#E83A00':'#6b6560';
  }
  style(pub,!priv); style(pv,priv);
}
async function _calSaveEvt(){
  var ti=$e('cal-inp'), da=$e('cal-date');
  if(!ti||!ti.value.trim()) return;
  var date=da&&da.value?da.value:(_calSel||_calYmd());
  await dp('calendar_events',{date:date,title:ti.value.trim(),color:'#B8860B',created_by:CU.id,is_private:!!_calNewEvtPrivate});
  _calSel=date; /* ไปที่วันของกิจกรรมที่เพิ่งเพิ่ม ให้เห็นทันที */
  var mw=$e('mwrap'); if(mw) mw.innerHTML='';
  await _loadEvtsDB(); _renderCal()
}
async function _calDelEvt(id){
  var ev=_calEvts.find(function(e){return e.id===id});
  if(ev&&ev.created_by!==CU.id&&CU.role_code!=='ROLE-SYS') return;
  await dd('calendar_events',id);
  await _loadEvtsDB(); _renderCal()
}
function _renderCal(){
  var w=$e('cal-widget'); if(w) w.innerHTML=_buildCal(); _calAnimDir=0;
}
/* วันที่ตามเวลาเครื่อง (YYYY-MM-DD) — toISOString() เป็น UTC ช่วง 00:00–06:59 น. เวลาไทยจึงได้วันของเมื่อวาน
   (ปฏิทินเคยไฮไลต์ "วันนี้" ผิดวัน และกิจกรรมที่เพิ่มตอนเช้ามืดลงวันก่อนหน้า) */
function _calYmd(dt){
  dt=dt||new Date();
  var m=dt.getMonth()+1, d=dt.getDate();
  return dt.getFullYear()+'-'+(m<10?'0':'')+m+'-'+(d<10?'0':'')+d;
}
var _CAL_MTHS=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
var _CAL_MTHS_S=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
function _calLongDate(ymd){
  return new Date(ymd+'T12:00:00').toLocaleDateString('th-TH',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
}
/* วันที่ → รายการของวันนั้น: กำหนดส่งเอกสาร (due_date) ก่อน แล้วกิจกรรมที่เพิ่มเอง */
function _calEventMap(){
  var m={};
  _calDocs.forEach(function(d){
    if(!d.due_date) return;
    var k=d.due_date.substring(0,10);
    (m[k]=m[k]||[]).push({type:'doc',title:d.title,id:d.id,status:d.status});
  });
  _calEvts.forEach(function(e){
    (m[e.date]=m[e.date]||[]).push({type:'cust',title:e.title,eid:e.id,priv:e.is_private,mine:CU&&(e.created_by===CU.id||CU.role_code==='ROLE-SYS')});
  });
  return m;
}
/* เนื้อในแผงสีขาวของวันที่เลือก */
function _calPanelHtml(ymd,dir){
  var evts=_calEventMap()[ymd]||[];
  var anim=dir>0?' is-from-r':dir<0?' is-from-l':'';
  var add='<button type="button" class="cal-add" onclick="showCalAddEvt()">'+svg('plus',13)+' เพิ่มกิจกรรม</button>';
  if(!evts.length){
    return '<div class="cal-panel-in'+anim+'"><div class="cal-empty">'+
      '<div class="cal-empty-t">ไม่มีกำหนดส่งหรือกิจกรรม</div>'+
      '<div class="cal-empty-s">เลือกวันที่มีจุดเพื่อดูรายการ</div>'+add+
    '</div></div>';
  }
  var li=evts.map(function(e){
    if(e.type==='doc'){
      var st=sBadge(e.status).replace(/<[^>]+>/g,''); /* ข้อความสถานะ (sBadge escape แล้ว) */
      return '<li><button type="button" class="cal-ev" onclick="nav(\'det\',\''+e.id+'\')">'+
        '<span class="cal-ev-main">'+
          '<span class="cal-ev-title">'+esc(e.title)+'</span>'+
          '<span class="cal-ev-sub"><i class="cal-tdot is-doc"></i>กำหนดส่ง · '+st+'</span>'+
        '</span>'+
        '<span class="cal-ev-chev" aria-hidden="true">'+svg('chevron-right',16)+'</span>'+
      '</button></li>';
    }
    return '<li><div class="cal-ev">'+
      '<span class="cal-ev-main">'+
        '<span class="cal-ev-title">'+esc(e.title)+'</span>'+
        '<span class="cal-ev-sub"><i class="cal-tdot is-evt"></i>กิจกรรม'+(e.priv?' · ส่วนตัว':'')+'</span>'+
      '</span>'+
      (e.mine?'<button type="button" class="cal-ev-del" onclick="_calDelEvt(\''+e.eid+'\')" title="ลบกิจกรรม" aria-label="ลบกิจกรรม '+esc(e.title)+'">'+svg('x',14)+'</button>':'')+
    '</div></li>';
  }).join('');
  return '<div class="cal-panel-in'+anim+'"><ul class="cal-ev-list">'+li+'</ul><div class="cal-ev-foot">'+add+'</div></div>';
}
/* ปฏิทินบนหน้าภาพรวม — การ์ดสีส้ม แถบ 7 วันของสัปดาห์ วงกลมสีขาวเลื่อนไปหาวันที่เลือก
   และแผงสีขาวด้านล่างแสดงรายการของวันนั้น (ผู้ใช้เลือกแบบนี้แทนตารางทั้งเดือน 2026-12-12)
   · จุดใต้วัน: ขาว = มีกำหนดส่งเอกสาร · เหลือง = มีกิจกรรม — ซ่อนเมื่อวันนั้นถูกเลือก เพราะแผงแสดงรายการอยู่แล้ว
   · วันนี้ = วงขอบขาว · แผงยืดเต็มความสูงที่เหลือเมื่อการ์ดเอกสารล่าสุดข้าง ๆ สูงกว่า */
function _buildCal(){
  var DAYS=['อา','จ','อ','พ','พฤ','ศ','ส'];
  var today=_calYmd(), sel=_calCur();
  var start=_calViewStart(), end=_calShift(start,_CAL_SPAN-1);
  var selI=Math.round((new Date(sel+'T12:00:00')-new Date(start+'T12:00:00'))/864e5);
  var eMap=_calEventMap();
  var sd=new Date(start+'T12:00:00'), ed=new Date(end+'T12:00:00');
  var label=sd.getMonth()===ed.getMonth()
    ? _CAL_MTHS[sd.getMonth()]+' '+(sd.getFullYear()+543)
    : sd.getFullYear()===ed.getFullYear()
      ? _CAL_MTHS_S[sd.getMonth()]+' – '+_CAL_MTHS_S[ed.getMonth()]+' '+(ed.getFullYear()+543)
      : _CAL_MTHS_S[sd.getMonth()]+' '+(sd.getFullYear()+543)+' – '+_CAL_MTHS_S[ed.getMonth()]+' '+(ed.getFullYear()+543);
  var todayInView=today>=start&&today<=end;
  var anim=_calAnimDir>0?' is-from-r':_calAnimDir<0?' is-from-l':'';
  var h=[];
  h.push('<section class="cal-card" aria-label="ปฏิทินกิจกรรม '+label+'">');
  h.push(
    '<header class="cal-hd">'+
      '<h2 class="cal-hd-month">'+label+'</h2>'+
      '<div class="cal-hd-nav">'+
        (todayInView?'':'<button type="button" class="cal-hd-btn is-today" onclick="_calToday()">วันนี้</button>')+
        '<button type="button" class="cal-hd-btn" onclick="_calNav(-1)" aria-label="สัปดาห์ก่อนหน้า">'+svg('chevron-left',16)+'</button>'+
        '<button type="button" class="cal-hd-btn" onclick="_calNav(1)" aria-label="สัปดาห์ถัดไป">'+svg('chevron-right',16)+'</button>'+
      '</div>'+
    '</header>'
  );
  h.push('<div class="cal-wk"><div class="cal-wk-dow" aria-hidden="true">'+DAYS.map(function(d){return '<span>'+d+'</span>'}).join('')+'</div>');
  h.push('<div class="cal-wk-days'+anim+'" role="tablist" aria-label="วันในสัปดาห์">');
  h.push('<span class="cal-wk-pill" aria-hidden="true" style="transform:'+_calPillTf(selI)+'"></span>');
  for(var i=0;i<_CAL_SPAN;i++){
    var p=_calShift(start,i), dt=new Date(p+'T12:00:00');
    var evts=eMap[p]||[];
    var hasDoc=evts.some(function(e){return e.type==='doc'});
    var hasCust=evts.some(function(e){return e.type==='cust'});
    var isSel=p===sel;
    h.push(
      '<div class="cal-wk-cell'+(isSel?' is-sel':'')+'">'+
        '<button type="button" role="tab" class="cal-wk-day'+(isSel?' is-sel':'')+(p===today?' is-today':'')+'"'+
          ' data-d="'+p+'" data-i="'+i+'" tabindex="'+(isSel?0:-1)+'" aria-selected="'+isSel+'"'+
          ' aria-label="'+_calLongDate(p)+(p===today?' (วันนี้)':'')+(evts.length?', '+evts.length+' รายการ':'')+'"'+
          ' onclick="_calPick(\''+p+'\')" onkeydown="_calKey(event)">'+dt.getDate()+'</button>'+
        '<span class="cal-wk-dots" aria-hidden="true">'+
          (hasDoc?'<i class="cal-wk-dot is-doc"></i>':'')+
          (hasCust?'<i class="cal-wk-dot is-evt"></i>':'')+
        '</span>'+
      '</div>'
    );
  }
  h.push('</div></div>');
  h.push('<div class="cal-panel" role="tabpanel" aria-label="'+_calLongDate(sel)+'">'+_calPanelHtml(sel,_calAnimDir)+'</div>');
  h.push('</section>');
  return h.join('');
}

/* ─── DASHBOARD ─── */
async function vDash(){
  var _ds=await Promise.all([
    // ทุกฉบับ ไม่ใช่ 500 ฉบับล่าสุด — ตัวเลขบนการ์ดนับจากชุดนี้ เอกสารเก่าที่ยังค้างต้องถูกนับด้วย (dgAll ใน utils.js)
    dgAll('documents','?order=created_at.desc,id.desc&select=id,title,doc_type,status,urgency,due_date,created_by,created_at,doc_number'),
    dg('workflow_steps','?assigned_to=eq.'+CU.id+'&select='+STEP_REACH_SEL),
    // บอร์ดประกาศ — ตารางอาจยังไม่ถูกสร้าง (supabase/18_create_announcements.sql) → ได้ error object → ซ่อนการ์ดเงียบ ๆ
    dg('announcements','?is_active=eq.true&order=pinned.desc,created_at.desc&limit=10').catch(function(){return null})
  ]);
  var _allD2=Array.isArray(_ds[0])?_ds[0]:[], _mySteps2=_ds[1];
  var _anns=Array.isArray(_ds[2])?_ds[2]:[];
  var _annAuthors={};
  if(_anns.length){
    try{
      var _aIds=Array.from(new Set(_anns.map(function(a){return a.created_by}).filter(Boolean)));
      if(_aIds.length){
        var _aUs=await dg('user_directory','?id=in.('+_aIds.map(safeId).join(',')+')&select=id,full_name');
        (Array.isArray(_aUs)?_aUs:[]).forEach(function(u){_annAuthors[u.id]=u.full_name;});
      }
    }catch(e){}
  }
  if(!Array.isArray(_mySteps2)) _mySteps2=[];
  var _myIds2=reachedStepDocIds(_mySteps2); // เฉพาะขั้นที่ถึงคิวแล้ว — ขั้นที่ยัง pending ไม่นับว่าเอกสารถึงฉัน
  var _myActiveIds2=_mySteps2.filter(function(s){return s.status==='active'}).map(function(s){return s.document_id});
  var _myActive=_myActiveIds2.length;
  var _canSeeAll=CU.role_code==='ROLE-SYS'||CU.role_code==='ROLE-STF'||CU.position_code==='GNK-SEC';
  var docs=_canSeeAll?_allD2:_allD2.filter(function(d){
    // ROLE-ADV เห็นเฉพาะเอกสารที่ตนมีรายชื่ออยู่ (สร้างเอง/ถูกส่งต่อมา/มี workflow step) ไม่เห็นภาพรวมทั้งหมด
    if(CU.role_code==='ROLE-ADV') return d.created_by===CU.id||d.forwarded_to_id===CU.id||_myIds2.indexOf(d.id)!==-1;
    if(CU.role_code==='ROLE-STF') return d.created_by===CU.id||d.forwarded_to_id===CU.id||d.status==='numbering'||_myIds2.indexOf(d.id)!==-1;
    return d.created_by===CU.id||_myIds2.indexOf(d.id)!==-1;
  });

  var cnt={total:docs.length,pnd:0,cplt:0,rej:0,draft:0};
  docs.forEach(function(d){
    if(d.status==='pending') cnt.pnd++;
    else if(d.status==='completed'||d.status==='signed') cnt.cplt++;
    else if(d.status==='rejected') cnt.rej++;
    else if(d.status==='draft') cnt.draft++;
  });

  /* [UX] เปลี่ยน greeting เป็นภาษาไทยให้ consistent กับ locale ของระบบ */
  var hr=new Date().getHours();
  var greet=hr<12?'สวัสดีตอนเช้า':(hr<17?'สวัสดีตอนบ่าย':'สวัสดีตอนเย็น');
  var today=new Date().toLocaleDateString('th-TH',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
  var html=[];

  /* ── Greeting row ── */
  html.push(
    '<div class="page-greet" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">'+
    '<div>'+
      '<div class="page-greet-title">'+greet+', '+esc(CU.full_name.split(' ')[0])+'</div>'+
      '<div class="page-greet-sub">'+today+' · '+(RTH[CU.role_code]||'')+'</div>'+
    '</div>'+
    '<div style="display:flex;gap:9px">'+
      (CAN.cr(CU.role_code)?'<button class="btn btn-primary" data-action="nav" data-view="new">'+svg('plus',14)+' สร้างเอกสารใหม่</button>':'')+
    '</div>'+
    '</div>'
  );

  // ── 4 Stat cards — gradient สีสัน ──
  html.push(rStatCards([
    {label:'เอกสารทั้งหมด', val:cnt.total, sub:'ร่าง '+cnt.draft+' · ส่งคืน '+cnt.rej,
     ico:'doc_f', grad:'linear-gradient(135deg,#1D4ED8 0%,#3B82F6 100%)', shadow:'rgba(29,78,216,.30)', navTarget:'docs'},
    {label:'รอลงนาม', val:cnt.pnd, sub:'รอการอนุมัติจากผู้รับผิดชอบ',
     ico:'pen_f', grad:'linear-gradient(135deg,#D97706 0%,#F59E0B 100%)', shadow:'rgba(217,119,6,.30)', navTarget:'docs'},
    {label:'เสร็จสมบูรณ์', val:cnt.cplt, sub:'ดำเนินการครบแล้ว',
     ico:'check_f', grad:'linear-gradient(135deg,#15803D 0%,#22C55E 100%)', shadow:'rgba(21,128,61,.30)', navTarget:'docs'},
    {label:'งานรอฉัน', val:_myActive, sub:'ขั้นตอนที่ต้องดำเนินการ',
     ico:'bell_f', grad:'linear-gradient(135deg,#7C3AED 0%,#A855F7 100%)', shadow:'rgba(124,58,237,.30)', navTarget:'todo'}
  ]));

  /* ── เฝ้าระวังงานอัตโนมัติบนเครื่องผู้ดูแล (เฉพาะ จนท./แอดมิน/dev · ซ่อนเมื่อทุกอย่างปกติ) ── */
  if(_OPS_ROLES.includes(CU.role_code)){
    try{ html.push(_rOpsWatch(await _opsWatchData())); }catch(e){}
  }

  /* ── บอร์ดประกาศ (ซ่อนทั้งการ์ดเมื่อไม่มีประกาศ active) ── */
  html.push(_rAnnounceBoard(_anns,_annAuthors));

  /* ── Main 2-col grid ── */

  html.push('<div class="dash-grid">');

  /* ── LEFT: Recent docs ── */
  html.push('<div style="min-width:0;display:flex;flex-direction:column">');
  /* หัวการ์ดอยู่ในการ์ดเดียวกับรายการ (เดิมลอยอยู่นอกการ์ด ไม่ตรงกับปฏิทินข้าง ๆ)
     แถว: ไอคอนตามประเภท · ชื่อเรื่อง + เลขที่/ประเภท/วันที่ · สถานะ — เลขที่ย้ายลงบรรทัดรอง
     เพราะชิปเลขที่กว้างไม่เท่ากันทำให้ชื่อเรื่องแต่ละแถวเริ่มไม่ตรงกัน */
  /* 5 แถวแรกแสดงเสมอ · แถวที่ 6–10 อยู่ใน .recent-more ซึ่งกินเฉพาะที่ว่างที่เหลือเมื่อปฏิทินข้าง ๆ สูงกว่า
     และแสดงเฉพาะแถวที่พอดีทั้งแถว (styles.css) — เดิมการ์ดถูกยืดให้สูงเท่าปฏิทิน ด้านล่างจึงเป็นพื้นขาวว่าง */
  var recent=docs.slice(0,5), recentMore=docs.slice(5,10);
  html.push('<div class="recent-card">');
  html.push(
    '<div class="recent-head">'+
      '<div style="min-width:0">'+
        '<div class="recent-title">เอกสารล่าสุด</div>'+
        '<div class="recent-sub">'+docs.length+' รายการที่คุณเกี่ยวข้อง</div>'+
      '</div>'+
      '<button type="button" class="btn-line" data-action="nav" data-view="docs">ดูทั้งหมด '+svg('chevron-right',14)+'</button>'+
    '</div>'
  );
  if(recent.length){
    html.push('<div class="recent-cols" aria-hidden="true"><span></span><span>เอกสาร</span><span>สถานะ</span><span>อัปเดตล่าสุด</span><span></span></div>');
    var _recentRow=function(d){
      var isMyTask=_myActiveIds2.indexOf(d.id)!==-1;
      var _ic=d.doc_type==='incoming'?'is-in':'is-out';
      return (
        '<div class="recent-row'+(isMyTask?' is-mine':'')+'" data-action="nav" data-view="det" data-id="'+d.id+'">'+
          '<div class="recent-ico '+_ic+'">'+svg('doc',18)+'</div>'+
          '<div class="recent-main">'+
            '<div class="recent-doc-title">'+esc(d.title)+'</div>'+
            '<div class="recent-meta">'+
              (isMyTask?'<span class="recent-turn">ถึงคิวคุณ</span>':'')+
              '<span class="recent-no">'+esc(d.doc_number||'—')+'</span>'+
              '<span class="recent-seg is-type"><span class="recent-dot">·</span>'+esc(d.doc_type==='incoming'?'ขาเข้า':'ขาออก')+'</span>'+
              '<span class="recent-seg is-date"><span class="recent-dot">·</span>'+fd(d.updated_at||d.created_at)+'</span>'+
            '</div>'+
          '</div>'+
          '<div class="recent-status">'+sBadge(d.status)+'<span class="recent-date-m">'+fd(d.updated_at||d.created_at)+'</span></div>'+
          '<div class="recent-date">'+fd(d.updated_at||d.created_at)+'</div>'+
          '<div class="recent-chev" aria-hidden="true">'+svg('chevron-right',18)+'</div>'+
        '</div>'
      );
    };
    html.push('<div class="recent-list">'+recent.map(_recentRow).join('')+'</div>');
    if(recentMore.length) html.push('<div class="recent-more"><span class="recent-more-pad"></span>'+recentMore.map(_recentRow).join('')+'</div>');
  } else {
    html.push(
      '<div style="padding:56px 24px;text-align:center;flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center">'+
        '<div style="width:64px;height:64px;border-radius:20px;background:#F5F3F0;display:flex;align-items:center;justify-content:center;margin:0 auto 16px;color:#a89e99">'+svg('doc',28)+'</div>'+
        '<div style="font-size:15px;font-weight:700;color:#6b6560;margin-bottom:6px;line-height:1.5">ยังไม่มีเอกสาร</div>'+
        '<div class="list-row-meta" style="margin-bottom:20px">เริ่มต้นด้วยการสร้างเอกสารแรกของคุณ</div>'+
        (CAN.cr(CU.role_code)?'<button class="btn btn-primary sm" data-action="nav" data-view="new">'+svg('plus',13)+' สร้างเอกสารใหม่</button>':'')+
      '</div>'
    );
  }
  html.push('</div>'); /* doc list card */
  html.push('</div>'); /* left col */

  /* ── RIGHT col: Calendar ── */
  _calDocs=docs;
  await _loadEvtsDB();
  _calSel=''; _calStart=''; _calAnimDir=0; /* เข้าหน้าภาพรวมทุกครั้งเริ่มที่สัปดาห์นี้ วันนี้ */
  html.push('<div id="cal-widget">'+_buildCal()+'</div>');

  html.push('</div>'); /* 2-col grid */

  /* ── Project Summary (เฉพาะ ROLE-STF, ROLE-SYS, ROLE-DEV) — ซ่อนจาก ROLE-ADV เพราะแสดงทุกโครงการ ไม่ใช่แค่ของอาจารย์ ── */
  if(CU&&['ROLE-STF','ROLE-SYS','ROLE-DEV'].includes(CU.role_code)){
    html.push('<div id="proj-summary-widget" style="margin-top:24px">');
    html.push(await _buildProjSummary());
    html.push('</div>');
  }

  return html.join('');
}

/* ─── PROJECT SUMMARY ─── */
function _projYearNav(delta){_projYear+=delta;_renderProjSummary();}
function _projMoreLbl(n,open){
  return open?'ย่อรายการ '+svg('chevron-up',15):'แสดงอีก '+(n-_PROJ_ROWS)+' โครงการ '+svg('chevron-down',15);
}
function _projToggleRows(n){
  var rows=document.querySelectorAll('#proj-summary-widget [data-proj-extra]');
  var open=rows.length&&rows[0].style.display==='none';
  rows.forEach(function(r){r.style.display=open?'':'none'});
  var b=$e('proj-more-btn');
  if(b){ b.innerHTML=_projMoreLbl(n,open); b.setAttribute('aria-expanded',open?'true':'false'); }
}
async function _renderProjSummary(){
  var el=$e('proj-summary-widget');
  if(el) el.innerHTML=await _buildProjSummary();
}

/* ปีที่กรองยึดตามวันที่ "สร้าง" เอกสาร (created_at) ให้ตรงกับหน้าสถิติ — ไม่ใช่ปีในเลขหนังสือ
   เพราะเอกสารที่ยังไม่ออกเลขหนังสือ (doc_number เป็น null) จะไม่ถูกนับเลยถ้ากรองด้วยเลขหนังสือ */
function _projYearRange(thYear){
  var gYear=thYear-543;
  return {start:gYear+'-01-01T00:00:00',end:(gYear+1)+'-01-01T00:00:00'};
}

async function _buildProjSummary(){
  // ขาเข้ารุ่นแรกเก็บชื่อโครงการไว้ใน description เท่านั้น — ดึงมาด้วย แล้วให้ docFacets ตัดสิน
  var raw=await dg('documents','?or=(project_name.not.is.null,and(doc_type.eq.incoming,description.not.is.null))&select=id,title,doc_type,doc_number,project_name,description,status,created_at,updated_at&order=created_at.desc');
  var all=(Array.isArray(raw)?raw:[]).filter(function(d){return docFacets(d).project});

  var _rng=_projYearRange(_projYear);
  var yearDocs=all.filter(function(d){
    return (d.created_at||'')>=_rng.start&&(d.created_at||'')<_rng.end;
  });

  /* group by โครงการ — รวมทั้งขาเข้า+ขาออก และรวมตัวสะกดต่างกันของโครงการเดียวกัน (projKey) */
  var projMap={}, _lbl=projLabels(yearDocs);
  yearDocs.forEach(function(d){
    var key=projKey(docFacets(d).project);
    if(!projMap[key]) projMap[key]={name:_lbl[key]||'(ไม่ระบุโครงการ)',docs:[],latestDate:null,latestStatus:''};
    projMap[key].docs.push(d);
    var dt=d.updated_at||d.created_at;
    if(!projMap[key].latestDate||dt>projMap[key].latestDate){
      projMap[key].latestDate=dt;
      projMap[key].latestStatus=d.status;
    }
  });
  var groups=Object.values(projMap).sort(function(a,b){return b.docs.length-a.docs.length;});
  var total=yearDocs.length;
  var totalDone=yearDocs.filter(function(d){return d.status==='completed';}).length;
  var pct=total>0?Math.round(totalDone/total*100):0;

  /* โครงเดียวกับการ์ด "เอกสารล่าสุด": หัวการ์ดสีขาว · ภาพรวมทั้งปีอยู่ใต้หัว (เดิมอยู่ท้ายการ์ด ต้องเลื่อนลงไปดู)
     · แถวเป็น grid สัดส่วนคงที่ — เดิมเป็นตารางที่ชื่อโครงการกินเกือบทั้งแถว ตัวเลข/สถานะ/วันที่อัดอยู่ขอบขวา
     · "เสร็จสิ้น/ทั้งหมด" แทนคอลัมน์ตัวเลขใหญ่ที่ซ้ำกับตัวหารของ "8/19 เสร็จสิ้น"
     · จัดตามความกว้างของการ์ด (container query ใน styles.css) */
  var h=[];
  h.push('<div class="proj-card">');
  h.push(
    '<div class="proj-head">'+
      '<div style="min-width:0">'+
        '<div class="recent-title">สรุปโครงการประจำปี</div>'+
        '<div class="recent-sub">'+(total>0?groups.length+' โครงการ · '+total+' เอกสาร':'ยังไม่มีข้อมูลโครงการ')+'</div>'+
      '</div>'+
      '<div class="proj-head-acts">'+
        '<div class="proj-year">'+
          '<button type="button" class="btn-line is-icon" onclick="_projYearNav(-1)" aria-label="ปีก่อนหน้า">'+svg('chevron-left',16)+'</button>'+
          '<span>พ.ศ. '+_projYear+'</span>'+
          '<button type="button" class="btn-line is-icon" onclick="_projYearNav(1)" aria-label="ปีถัดไป">'+svg('chevron-right',16)+'</button>'+
        '</div>'+
        (total>0?'<button type="button" id="proj-dl-btn" class="btn-line" onclick="_downloadStatProjPdf('+(_projYear-543)+',\'proj-dl-btn\')" title="รวมไฟล์ฉบับลงนามครบของทุกเอกสารที่เสร็จสิ้นในปีนี้ เป็น PDF ไฟล์เดียว">'+
          svg('dn',15)+' ดาวน์โหลดไฟล์ลงนาม (PDF รวม)</button>':'')+
      '</div>'+
    '</div>'
  );

  if(!yearDocs.length){
    h.push(
      '<div class="card-empty">'+
        '<div style="width:64px;height:64px;border-radius:16px;background:#F5F3F0;display:flex;align-items:center;justify-content:center;color:#6b6560;margin:0 auto 14px">'+svg('doc',30)+'</div>'+
        '<div class="card-empty-text" style="color:#8c8279">ไม่มีข้อมูลโครงการในปี พ.ศ. '+_projYear+'</div>'+
      '</div>'
    );
    h.push('</div>');
    return h.join('');
  }

  h.push(
    '<div class="proj-overall">'+
      '<span class="proj-overall-pct">'+pct+'%</span>'+
      '<div class="proj-bar" role="progressbar" aria-label="เอกสารเสร็จสิ้นทั้งปี" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+pct+'"><i style="width:'+pct+'%"></i></div>'+
      '<span class="proj-overall-txt">เสร็จสิ้น <b>'+totalDone+'</b> จาก '+total+' เอกสาร</span>'+
    '</div>'
  );
  h.push('<div class="proj-cols" aria-hidden="true"><span>#</span><span>โครงการ / กิจกรรม</span><span>เสร็จสิ้น / ทั้งหมด</span><span>สถานะล่าสุด</span><span>อัปเดตล่าสุด</span></div>');
  h.push('<div class="proj-list">');
  groups.forEach(function(g,i){
    var cntDone=g.docs.filter(function(d){return d.status==='completed';}).length;
    var allDone=cntDone===g.docs.length;
    var gPct=Math.round(cntDone/g.docs.length*100);
    h.push(
      '<div class="proj-row'+(allDone?' is-done':'')+'"'+(i>=_PROJ_ROWS?' data-proj-extra style="display:none"':'')+'>'+
        '<span class="proj-idx">'+(i+1)+'</span>'+
        '<div class="proj-name" title="'+esc(g.name)+'">'+esc(g.name)+'</div>'+
        '<div class="proj-prog">'+
          '<div class="proj-bar" aria-hidden="true"><i style="width:'+gPct+'%"></i></div>'+
          '<span class="proj-cnt"><span><b>'+cntDone+'</b>/'+g.docs.length+'</span>'+(allDone?svg('ok',14):'')+'</span>'+
        '</div>'+
        '<div class="proj-status">'+sBadge(g.latestStatus)+'</div>'+
        '<div class="proj-date">'+fd(g.latestDate)+'</div>'+
      '</div>'
    );
  });
  h.push('</div>');
  if(groups.length>_PROJ_ROWS){
    h.push('<button type="button" id="proj-more-btn" class="proj-more" aria-expanded="false" onclick="_projToggleRows('+groups.length+')">'+
      _projMoreLbl(groups.length,false)+'</button>');
  }
  h.push('</div>');
  return h.join('');
}

/* ─── รอฉันดำเนินการ ───
   รวมทุกงานที่ "ส่งมาถึงฉันแล้วและต้องลงมือ": ขั้นที่ถึงคิวลงนาม, เอกสารของฉันที่ถูกส่งคืนให้แก้ไข, รอออกเลข,
   เสนอให้รับทราบ, เอกสารที่ส่งต่อมาถึงฉัน (คิวรับเอกสาร) — ไม่รวมเอกสารที่ยังไม่ถึงคิว */
async function vTodo(){
  var _numAll=await dg('documents','?status=eq.numbering&select=id,title,doc_type,doc_number,from_department,created_by,updated_at,forwarded_at,created_at');
  // คิว "รออัพเข้าระบบ" = จนท.รับแล้วรอยื่น + ส่งถึง จนท.แล้วแต่ยังไม่มีใครกดรับ (ตรงกับ _isAwaitQueueDoc ใน docList.js)
  var _awaitAll=await dg('documents','?or=(status.eq.awaiting_submit,and(status.eq.completed,or(forwarded_to_staff.is.true,forwarded_to_id.not.is.null)))&select=id,title,doc_type,doc_number,from_department,created_by,updated_at,forwarded_at,created_at,status,accepted_by,forwarded_to_staff,forwarded_to_id');
  var mySteps=await dg('workflow_steps','?assigned_to=eq.'+CU.id+'&status=eq.active&order=created_at');
  if(!Array.isArray(mySteps)) mySteps=[];
  // เอกสารของฉันที่ถูกส่งคืนแก้ไข — ไม่มีขั้น active ค้าง (ตรวจแล้ว ต.ค. 2026: 0/19) จึงไม่เคยโผล่จากคิวลงนาม
  var _rejAll=await dg('documents','?status=eq.rejected&created_by=eq.'+safeId(CU.id)+'&select=id,title,doc_type,doc_number,from_department,addressed_to,updated_at,created_at,forwarded_at,status');
  var rejDocs=Array.isArray(_rejAll)?_rejAll:[];
  /* เอกสารที่ถูกเสนอให้เรารับทราบ (docAck.js) — นับรวมในกระดิ่งแล้ว จึงต้องมีที่ให้กดต่อที่นี่ด้วย
     ตาราง document_acks อาจยังไม่ถูกสร้าง → ข้ามทั้งบล็อกแบบเงียบ ๆ */
  var ackDocs=[];
  try{
    var _ackRows=await dg('document_acks','?user_id=eq.'+safeId(CU.id)+'&status=eq.pending&select=document_id');
    if(Array.isArray(_ackRows)&&_ackRows.length){
      var _ackIds=_ackRows.map(function(r){return safeId(r.document_id)}).join(',');
      var _ackDs=await dg('documents','?id=in.('+_ackIds+')&select=id,title,doc_type,doc_number,from_department,updated_at,created_at,forwarded_at,status');
      if(Array.isArray(_ackDs)) ackDocs=_ackDs.filter(function(d){return d.status!=='cancelled'});
    }
  }catch(e){}
  var numDocs=(Array.isArray(_numAll)?_numAll:[]).filter(function(d){
    return d.created_by===CU.id||CU.role_code==='ROLE-SYS'||CU.role_code==='ROLE-STF';
  });
  var awaitDocs=(Array.isArray(_awaitAll)?_awaitAll:[]).filter(function(d){
    if(['ROLE-STF','ROLE-SYS','ROLE-DEV'].includes(CU.role_code)) return true;
    // ส่งต่อถึงฉันโดยระบุชื่อ (ไม่ใช่เจ้าหน้าที่) และยังไม่กดรับ — เดิมคิวนี้เห็นเฉพาะเจ้าหน้าที่
    return d.status==='completed'&&d.forwarded_to_id===CU.id&&d.created_by!==CU.id;
  });
  var html=[];

  if(!mySteps.length&&!numDocs.length&&!awaitDocs.length&&!ackDocs.length&&!rejDocs.length){
    html.push(
      '<div style="display:flex;flex-direction:column;align-items:center;justify-content:center;padding:80px 24px;text-align:center">'+
        '<div style="width:72px;height:72px;border-radius:22px;background:#F0FDF4;display:flex;align-items:center;justify-content:center;margin-bottom:20px;color:#16A34A">'+svg('ok',32)+'</div>'+
        '<div style="font-size:18px;font-weight:800;letter-spacing:-0.3px;color:#18120E;margin-bottom:8px;line-height:1.4">ทำงานครบหมดแล้ว!</div>'+
        '<div style="font-size:13px;color:#a89e99;max-width:280px;line-height:1.7">เมื่อมีเอกสารส่งมาถึงคิวของคุณ จะปรากฏที่นี่</div>'+
      '</div>'
    );
    return html.join('');
  }

  var docIds=[...new Set(mySteps.map(function(s){return s.document_id}))];
  var docs=mySteps.length?await dg('documents','?id=in.('+docIds.join(',')+')'+'&select=id,title,doc_type,urgency,due_date,status,doc_number,from_department,created_by,created_at'):[];
  var docMap={};
  docs.forEach(function(d){docMap[d.id]=d});

  var todayMidnight=new Date(); todayMidnight.setHours(0,0,0,0);
  var overdue=[], todayList=[], soon=[], normal=[];
  // ความเร่งด่วนตัดสินจาก "กำหนดขั้นตอนของฉัน" หรือ "วันจัดกิจกรรม" อันไหนถึงก่อน (taskDueInfo ใน utils.js)
  // เดิมดูแค่ due_date — งานที่ดองค้างไว้เกินกำหนดขั้นตอนจึงไม่เคยโผล่กล่อง "เลยกำหนด" เลย
  mySteps.forEach(function(s){
    var d=docMap[s.document_id];
    if(!d) return;
    s._doc=d;
    s._due=taskDueInfo(s,d);
    var days=s._due.days;
    if(days===null) normal.push(s);
    else if(days<0) overdue.push(s);
    else if(days===0) todayList.push(s);
    else if(days<=3) soon.push(s);
    else normal.push(s);
  });

  var statCards=[
    {label:'รอลงนาม / ตรวจ', val:mySteps.length, ico:'clip_f',
     grad:'linear-gradient(135deg,#1D4ED8 0%,#3B82F6 100%)', shadow:'rgba(29,78,216,.28)'},
    {label:'เลยกำหนด', val:overdue.length, ico:'warn_f',
     grad:'linear-gradient(135deg,#DC2626 0%,#EF4444 100%)', shadow:'rgba(220,38,38,.28)'},
    {label:'ต้องทำวันนี้', val:todayList.length, ico:'bell_f',
     grad:'linear-gradient(135deg,#D97706 0%,#F59E0B 100%)', shadow:'rgba(217,119,6,.28)'},
    {label:'ภายใน 3 วัน', val:soon.length, ico:'cal_f',
     grad:'linear-gradient(135deg,#7C3AED 0%,#A855F7 100%)', shadow:'rgba(124,58,237,.28)'}
  ];
  if(numDocs.length) statCards.push(
    {label:'รอออกเลขหนังสือ', val:numDocs.length, ico:'doc_f', navTarget:'docs',
     grad:'linear-gradient(135deg,#2563EB 0%,#60A5FA 100%)', shadow:'rgba(37,99,235,.28)'}
  );
  if(awaitDocs.length) statCards.push(
    {label:'รออัพเข้าระบบ', val:awaitDocs.length, ico:'clip_f', navTarget:'docs',
     grad:'linear-gradient(135deg,#0F766E 0%,#14B8A6 100%)', shadow:'rgba(15,118,110,.28)'}
  );
  if(rejDocs.length) statCards.push(
    {label:'ส่งคืนให้แก้ไข', val:rejDocs.length, ico:'warn_f', navTarget:'docs',
     grad:'linear-gradient(135deg,#B45309 0%,#F59E0B 100%)', shadow:'rgba(180,83,9,.28)'}
  );
  if(ackDocs.length) statCards.push(
    {label:'รอคุณรับทราบ', val:ackDocs.length, ico:'doc_f', navTarget:'docs',
     grad:'linear-gradient(135deg,#7C3AED 0%,#A855F7 100%)', shadow:'rgba(124,58,237,.28)'}
  );
  html.push(rStatCards(statCards, {fit:true}));

  /* ── คิวงาน: การ์ดเดียว หัวอยู่ในการ์ด · แถว = [จำนวนวัน] [ชื่อเรื่อง + เลขที่/ประเภท/ข้อมูลรอง] [ปุ่มขอบ]
     เดิมทุกแถวมีปุ่มส้ม "ดำเนินการ" (13 แถว = 13 ปุ่มส้ม ขัด One Voice Rule) และป้าย "รอ N วัน" สีเดียวกันหมด
     ไม่ว่ารอ 2 หรือ 68 วัน — ตอนนี้ทั้งแถวกดได้ ปุ่มเป็น .btn-line บอกงานเฉพาะคิว ตัวเลขวันไล่สีตามความค้าง
     และเรียงจากค้างนานที่สุดก่อน  สไตล์ .q-* อยู่ใน styles.css ── */
  function qCard(label, accentColor, bgColor, svgIco, count, rowsHtml, sub){
    return '<section class="q-card">'+
      '<div class="q-head">'+
        '<div class="q-head-ico" style="background:'+bgColor+';color:'+accentColor+'">'+svg(svgIco,16)+'</div>'+
        '<div class="q-head-txt"><div class="q-title">'+label+'</div>'+(sub?'<div class="q-sub">'+sub+'</div>':'')+'</div>'+
        '<span class="q-count">'+count+' งาน</span>'+
      '</div>'+
      '<div class="q-list">'+rowsHtml+'</div>'+
    '</section>';
  }
  function qRow(d, age, metaHtml, actLabel){
    return '<div class="q-row" data-action="nav" data-view="det" data-id="'+d.id+'">'+
        '<div class="q-age '+age.tone+'"><span class="q-age-n'+(typeof age.n==='number'?'':' is-word')+'">'+age.n+'</span><span class="q-age-l">'+age.l+'</span></div>'+
        '<div class="q-main">'+
          '<div class="q-doc-title" title="'+esc(d.title||'')+'">'+esc(d.title||'(ไม่มีชื่อเรื่อง)')+'</div>'+
          '<div class="q-meta">'+
            '<span class="q-no">'+esc(d.doc_number||'—')+'</span>'+
            '<span class="q-seg"><span class="q-dot">·</span>'+(d.doc_type==='incoming'?'ขาเข้า':'ขาออก')+'</span>'+
            metaHtml+
          '</div>'+
        '</div>'+
        '<button type="button" class="btn-line q-act" data-action="nav" data-view="det" data-id="'+d.id+'">'+actLabel+'</button>'+
        '<div class="q-chev" aria-hidden="true">'+svg('chevron-right',18)+'</div>'+
      '</div>';
  }
  function qSeg(txt, cls){
    return txt?'<span class="q-seg'+(cls?' '+cls:'')+'"><span class="q-dot">·</span>'+txt+'</span>':'';
  }

  /* ── renderDocQueue: doc-level staff queues (ack / numbering / awaiting_submit) ── */
  function renderDocQueue(label, accentColor, bgColor, svgIco, docs, actLabel){
    if(!docs.length) return '';
    var list=docs.map(function(d){
      var since=d.forwarded_at||d.updated_at||d.created_at, days=null;
      if(since){var m=new Date(since); m.setHours(0,0,0,0); days=Math.max(0,Math.round((todayMidnight-m)/86400000));}
      return {d:d, days:days};
    }).sort(function(x,y){return (y.days===null?-1:y.days)-(x.days===null?-1:x.days)});
    var rows=list.map(function(it){
      var d=it.d, days=it.days;
      var age=days===null?{n:'—',l:'',tone:'is-muted'}
        :days===0?{n:'ใหม่',l:'วันนี้',tone:'is-calm'}
        :{n:days,l:'วันที่รอ',tone:days<=3?'is-calm':days<=14?'is-warn':'is-late'};
      // คิวรออัพเข้าระบบมี 2 ระยะ — แยกให้เห็นว่าต้องกดรับก่อน หรือรับแล้วรอยื่น
      var stage=d.status==='completed'&&(d.forwarded_to_staff||d.forwarded_to_id)?'<span class="q-flag is-amber">รอกดรับเอกสาร</span>'
        :d.status==='awaiting_submit'?'<span class="q-flag is-teal">รับแล้ว รอยื่นในระบบ</span>':'';
      var act=actLabel;
      if(stage) act=d.status==='awaiting_submit'?'ยื่นในระบบ':'รับเอกสาร';
      // ขาเข้าเก็บรหัสชมรม ('26') ใน from_department — แปลงผ่าน docFacets ไม่งั้นคิวโชว์ตัวเลข
      var _fc=docFacets(d), _from=_fc.senderName||_fc.senderUnit;
      return qRow(d, age, qSeg(_from?esc(_from):'','is-from')+stage, act);
    }).join('');
    return qCard(label, accentColor, bgColor, svgIco, docs.length, rows, 'เรียงจากรอนานที่สุด');
  }

  html.push(renderDocQueue('ส่งคืนให้แก้ไข',  '#B45309','#FFFBEB','edit', rejDocs,   'แก้ไข'));
  html.push(renderDocQueue('รอคุณรับทราบ',    '#7C3AED','#F5F3FF','eye', ackDocs,   'รับทราบ'));
  html.push(renderDocQueue('รอออกเลขหนังสือ', '#2563EB','#EFF6FF','doc', numDocs,   'ออกเลข'));
  html.push(renderDocQueue('รออัพเข้าระบบ',   '#0F766E','#F0FDFA','up',  awaitDocs, 'ดำเนินการ'));

  /* ── renderGroup: ขั้นตอนที่รอฉันลงนาม/ตรวจ แยกตามความเร่งด่วน ── */
  function renderGroup(label, accentColor, bgColor, svgIco, steps){
    if(!steps.length) return '';
    steps=steps.slice().sort(function(x,y){
      var a=(x._due||{}).days, b=(y._due||{}).days;
      return (a===null||a===undefined?1e9:a)-(b===null||b===undefined?1e9:b);
    });
    var rows=steps.map(function(s){
      var d=s._doc;
      var _di=s._due||taskDueInfo(s,d);
      var dl=_di.days;
      var age=dl===null?{n:'—',l:'ไม่มีกำหนด',tone:'is-muted'}
        :dl<0?{n:Math.abs(dl),l:'วันที่เกิน',tone:'is-late'}
        :dl===0?{n:'วันนี้',l:'ครบกำหนด',tone:'is-warn'}
        :dl===1?{n:'พรุ่งนี้',l:'ครบกำหนด',tone:'is-warn'}
        :{n:dl,l:'วันที่เหลือ',tone:dl<=3?'is-warn':'is-calm'};
      // บอกให้ชัดว่าตัวเลขวันมาจากกำหนดไหน — ไม่งั้น "เกิน 5 วัน" ชวนเข้าใจผิดว่ากิจกรรมผ่านไปแล้ว
      var dueSrc=_di.src==='step'?qSeg('ครบกำหนดลงนาม '+fd(_di.ts),'is-from')
        :_di.src==='event'?qSeg('วันจัดกิจกรรม '+fd(_di.ts),'is-from'):'';
      return qRow(d, age, '<span class="q-flag is-brand">'+esc(s.step_name||'ขั้นตอน')+'</span>'+dueSrc, 'ดำเนินการ');
    }).join('');
    return qCard(label, accentColor, bgColor, svgIco, steps.length, rows, '');
  }

  html.push(renderGroup('เลยกำหนดแล้ว',  '#DC2626','#FEF2F2','x',     overdue));
  html.push(renderGroup('ต้องทำวันนี้',   '#EA580C','#FFF7ED','bell',  todayList));
  html.push(renderGroup('ภายใน 3 วัน',   '#D97706','#FFFBEB','doc',   soon));
  html.push(renderGroup('งานอื่น ๆ',     'var(--text-2)','var(--border)','ok', normal));

  return html.join('');
}

/* ─── เฝ้าระวังงานอัตโนมัติ (supabase/archive-nightly.sh · backup-weekly.sh) ───
   งานย้ายไฟล์ไปคลังและงานสำรองข้อมูลรันด้วย launchd บน Mac ของผู้ดูแลเครื่องเดียว — ถ้าเครื่องนั้น
   ปิดอยู่ (ปิดเทอม, เครื่องเสีย) ไม่มีอะไรบอกใครจน Supabase เต็มอีกรอบ (เคยเกิด 2026-08 และ 09)
   สคริปต์ทั้งสองจึงเขียน heartbeat ลง app_settings (ops-heartbeat.sh) ทุกครั้งที่จบ:
     ops_archive_last_ok / ops_backup_last_ok / ops_mirror_last_ok = ISO เวลาที่สำเร็จล่าสุด
     ops_<งาน>_last_fail = "ISO|สาเหตุ" เมื่อล้มเหลว (ถ้าใหม่กว่า last_ok = รอบล่าสุดพัง)
   loadAppSettings() โหลดค่าเหล่านี้เข้า SETT อยู่แล้ว — ที่นี่แค่เทียบกับเวลาปัจจุบัน
   พื้นที่ Storage ประเมินจากผลรวม file_size ของแถวที่ยังไม่ได้ย้ายไปคลัง + แบบฟอร์ม (ไม่มี API
   ให้อ่านตัวเลขจริงจากฝั่ง client — คลาดเคลื่อนได้เล็กน้อยจากไฟล์กำพร้า แต่พอเตือนได้)
   เมื่อมีเรื่องต้องเตือน: แบนเนอร์บนหน้า Home + LINE เข้ากลุ่ม จนท. วันละครั้ง (dedup ด้วย localStorage
   ต่อเบราว์เซอร์ — ยิงจาก session ของ จนท./แอดมิน/dev ซึ่ง send-line ยอมโดยไม่ต้องมี documentId) */
var _OPS_ROLES=['ROLE-SYS','ROLE-STF','ROLE-DEV'];
var _OPS_STALE_DAYS={archive:4, backup:10, mirror:10};
var _OPS_LABEL={archive:'ย้ายไฟล์เอกสารที่จบแล้วไปคลัง (ทุกคืน)', backup:'สำรองฐานข้อมูลขึ้น Drive (รายสัปดาห์)', mirror:'สำเนาคลังไป OneDrive (รายสัปดาห์)'};
var _OPS_STORAGE_WARN_MB=850, _OPS_STORAGE_ERR_MB=950, _OPS_STORAGE_CAP_MB=1000;
var _OPS_EXPIRE_WARN_DAYS=30;
var _OPS_NOTIF_FAIL_DAYS=7;    // อีเมลที่ส่งไม่สำเร็จ (notifications.status='failed') — ปกติเงียบสนิท ไม่มีใครเห็นจนกว่าจะมาเปิดตารางดู   // บัญชี กนค. ทั้งรุ่นหมดอายุพร้อมกัน (users.expires_at) — เตือนล่วงหน้าให้รันสคริปต์ต่ออายุรุ่นใหม่
async function _opsWatchData(){
  var d={now:Date.now(), jobs:{}, storageMb:null, expiring:null};
  Object.keys(_OPS_STALE_DAYS).forEach(function(k){
    var ok=Date.parse(SETT['ops_'+k+'_last_ok']||'')||0;
    var failRaw=String(SETT['ops_'+k+'_last_fail']||''), failAt=0, failMsg='';
    if(failRaw){ var p=failRaw.indexOf('|'); failAt=Date.parse(p>0?failRaw.slice(0,p):failRaw)||0; failMsg=p>0?failRaw.slice(p+1):''; }
    d.jobs[k]={ok:ok, failAt:failAt, failMsg:failMsg};
  });
  try{
    var rs=await Promise.all([
      dg('document_files','?archive_url=is.null&select=file_size'),
      dg('form_templates','?select=file_size').catch(function(){return []})
    ]);
    var sum=0, okAll=true;
    rs.forEach(function(r){ if(!Array.isArray(r)){okAll=false;return;} r.forEach(function(f){sum+=(+f.file_size||0)}); });
    if(okAll) d.storageMb=Math.round(sum/1048576);
  }catch(e){}
  // users อ่านได้ทั้งตารางเฉพาะ is_admin()/is_dev() — บทบาทที่เรียกฟังก์ชันนี้พอดี (คนอื่นจะได้ [] ไม่ใช่ error)
  try{
    var us=await dg('users','?user_type=eq.gnk&is_active=eq.true&expires_at=not.is.null&select=expires_at');
    if(Array.isArray(us)){
      var lim=d.now+_OPS_EXPIRE_WARN_DAYS*86400000, soon=us.filter(function(u){var t=Date.parse(u.expires_at); return t&&t>=d.now&&t<=lim});
      if(soon.length){ d.expiring={count:soon.length, first:Math.min.apply(null,soon.map(function(u){return Date.parse(u.expires_at)}))}; }
    }
  }catch(e){}
  // อีเมลล้มเหลว — Brevo ตอบ error (เช่น Authorised IPs บล็อก IP ของ Edge Function, โควตา, sender ไม่ยืนยัน)
  // แถว [LINE] ไม่นับ: LINE ล้มเหลวเพราะผู้รับบล็อก OA เป็นเรื่องรายคน ไม่ใช่ระบบ
  try{
    var since=new Date(d.now-_OPS_NOTIF_FAIL_DAYS*86400000).toISOString();
    var nf=await dg('notifications','?status=eq.failed&sent_at=gte.'+encodeURIComponent(since)+'&select=subject,sent_at&order=sent_at.desc&limit=200');
    if(Array.isArray(nf)){
      var em=nf.filter(function(n){return !/^\[LINE\]/.test(n.subject||'')});
      if(em.length) d.notifFail={count:em.length, last:Date.parse(em[0].sent_at)||0};
    }
  }catch(e){}
  // โควตา LINE/อีเมล — Edge Function message-quota (แคช 30 นาทีใน sysAdmin.js) · รอไม่เกิน 4 วิ ไม่ให้หน้า Home ค้าง
  // ยังไม่ deploy / อ่านไม่ได้ = เงียบ เหมือนงานที่ยังไม่เคยมี heartbeat
  try{
    if(typeof _fetchMsgQuota==='function'){
      var q=await Promise.race([_fetchMsgQuota(false), new Promise(function(_,rj){setTimeout(function(){rj(new Error('timeout'))},4000)})]);
      d.quota=_msgQuotaSummary(q);
    }
  }catch(e){}
  return d;
}
function _rOpsWatch(d){
  if(!d) return '';
  var lines=[], level='wa', macIssue=false;
  var days=function(t){return Math.floor((d.now-t)/86400000)};
  Object.keys(_OPS_STALE_DAYS).forEach(function(k){
    var j=d.jobs[k], lim=_OPS_STALE_DAYS[k];
    if(!j.ok&&!j.failAt) return;                       // ไม่เคยมี heartbeat เลย — ยังไม่ได้ตั้งงานนี้ ไม่นับ
    if(j.failAt>j.ok){
      macIssue=true;
      lines.push('<b>'+_OPS_LABEL[k]+'</b> — รอบล่าสุดล้มเหลว'+(j.failMsg?': '+esc(j.failMsg):'')+' ('+days(j.failAt)+' วันก่อน)');
    }else if(days(j.ok)>lim){
      macIssue=true;
      lines.push('<b>'+_OPS_LABEL[k]+'</b> — สำเร็จล่าสุด '+days(j.ok)+' วันก่อน (เกินกำหนด '+lim+' วัน)');
    }
  });
  if(d.storageMb!==null&&d.storageMb>=_OPS_STORAGE_WARN_MB){
    if(d.storageMb>=_OPS_STORAGE_ERR_MB) level='er';
    lines.push('<b>พื้นที่ Supabase Storage</b> — ใช้ไปประมาณ '+d.storageMb.toLocaleString()+' / '+_OPS_STORAGE_CAP_MB.toLocaleString()+' MB'+(d.storageMb>=_OPS_STORAGE_ERR_MB?' — ใกล้เต็ม อัปโหลดจะเริ่มล้มเหลว':''));
  }
  if(d.expiring){
    lines.push('<b>บัญชี กนค. '+d.expiring.count+' บัญชีจะหมดอายุภายใน '+_OPS_EXPIRE_WARN_DAYS+' วัน</b> (เร็วสุด '+fd(new Date(d.expiring.first).toISOString())+') — ถ้ารุ่นนี้ยังทำงานต่อ ให้ต่ออายุในหน้าจัดการผู้ใช้ หรือรันสคริปต์ต่ออายุทั้งรุ่น (แบบ supabase/32_set_gnk_expires_2026.sql ไฟล์ใหม่ปีถัดไป) ก่อนวันนั้น ไม่งั้นทั้งรุ่นล็อกอินไม่ได้พร้อมกัน');
  }
  if(d.notifFail){
    lines.push('<b>อีเมลแจ้งเตือนส่งไม่สำเร็จ '+d.notifFail.count+' ฉบับใน '+_OPS_NOTIF_FAIL_DAYS+' วัน</b> (ล่าสุด '+fdTime(new Date(d.notifFail.last).toISOString())+') — ผู้รับไม่ได้รับอีเมลนั้นและระบบไม่ส่งซ้ำ ตรวจใน Brevo: Security → Authorised IPs ต้องปิด (Edge Function ออกจาก IP ไม่คงที่), โควตารายวัน, และ sender ยืนยันแล้ว · รายละเอียดใน Dev Panel → บันทึกการแจ้งเตือน');
  }
  if(d.quota&&d.quota.line&&d.quota.line.limit){
    var L=d.quota.line;
    if(L.pct>=100){
      level='er';
      lines.push('<b>โควตา LINE เดือนนี้หมดแล้ว</b> ('+L.used.toLocaleString()+' / '+L.limit.toLocaleString()+') — ไม่มีใครได้รับแจ้งเตือนทาง LINE จนถึงต้นเดือนหน้า อีเมลยังส่งตามปกติ · ดูรายละเอียดที่ จัดการระบบ → โควตาการส่ง');
    }else if(L.pct>=80||(L.forecast!==null&&L.forecast>L.limit)){
      lines.push('<b>โควตา LINE ใช้ไป '+L.pct+'%</b> ('+L.used.toLocaleString()+' / '+L.limit.toLocaleString()+' ข้อความ)'+(L.forecast!==null?' — ด้วยอัตรานี้ทั้งเดือนจะได้ประมาณ '+L.forecast.toLocaleString():'')+' · ข้อความเข้ากลุ่มคิดตามจำนวนสมาชิก ปิดได้ที่ ตั้งค่าระบบ → กลุ่ม LINE เจ้าหน้าที่');
    }
  }
  // พื้นที่ Google Drive / OneDrive — Mac ของผู้ดูแลรายงานผ่าน app_settings.ops_space_<remote> (heartbeat_space)
  if(typeof _cloudSpaces==='function') _cloudSpaces().forEach(function(c){
    if((+c.free||0)>=1073741824) return;
    level='er';
    lines.push('<b>พื้นที่ '+(c.type==='drive'?'Google Drive':c.type==='onedrive'?'OneDrive':esc(c.remote))+' เหลือ '+_gbFmt(c.free)+'</b> — งานย้ายไฟล์/สำรองข้อมูลจะเริ่มล้มเหลว ลบไฟล์อื่นในบัญชีนั้นหรือเพิ่มพื้นที่ · ดูที่ จัดการระบบ → โควตา & พื้นที่');
  });
  if(d.quota&&d.quota.email&&d.quota.email.daily&&d.quota.email.remaining<=30){
    if(d.quota.email.remaining<=0) level='er';
    lines.push('<b>โควตาอีเมลวันนี้เหลือ '+d.quota.email.remaining+' ฉบับ</b> (Brevo แผนฟรี '+d.quota.email.limit+' ฉบับ/วัน) — ฉบับที่เกินจะส่งไม่สำเร็จและระบบไม่ส่งซ้ำ');
  }
  if(!lines.length) return '';
  // เคยยิงข้อความนี้เข้ากลุ่ม LINE จนท. วันละครั้ง — ยกเลิกการส่งเข้ากลุ่มทั้งหมด 2026-10-04 เหลือแบนเนอร์นี้อย่างเดียว
  return '<div class="al al-'+level+' mb-4" style="align-items:flex-start;line-height:1.7">'+
    '<span class="al-icon" style="margin-top:2px">'+svg('warn',14)+'</span>'+
    '<div><div style="font-weight:700;margin-bottom:4px">งานเบื้องหลังของระบบต้องการความสนใจ</div>'+
    '<ul style="margin:0;padding-left:18px">'+lines.map(function(l){return '<li>'+l+'</li>'}).join('')+'</ul>'+
    (macIssue?'<div style="font-size:12px;opacity:.85;margin-top:6px">งานเหล่านี้ทำงานบนเครื่อง Mac ของผู้ดูแลระบบเท่านั้น — กรุณาแจ้งผู้ดูแลระบบให้เปิดเครื่องและต่ออินเทอร์เน็ตทิ้งไว้ ระบบจะทำรอบที่ค้างให้เองโดยอัตโนมัติ</div>':'')+
    '</div></div>';
}

/* ─── บอร์ดประกาศหน้า Home ───
   ข้อมูลจากตาราง announcements (supabase/18_create_announcements.sql) — ทุกคนที่ล็อกอินเห็น
   แอดมิน/นักพัฒนาเห็นปุ่ม "จัดการประกาศ" ลัดไปหน้าจัดการ (การ์ดในแท็บตั้งค่าระบบ — dev.js) */
function _rAnnounceBoard(anns,authors){
  if(!Array.isArray(anns)||!anns.length) return '';
  var TH={
    info:   {bg:'#EFF6FF',cl:'#2563EB',ic:'info', label:'ข้อมูล'},
    warning:{bg:'#FFFBEB',cl:'#D97706',ic:'warn', label:'เตือน'},
    error:  {bg:'#FEF2F2',cl:'#DC2626',ic:'warn', label:'สำคัญ'}
  };
  var canManage=['ROLE-SYS','ROLE-DEV'].includes(CU.role_code);
  var rows=anns.map(function(a,i){
    var t=TH[a.level]||TH.info;
    return '<div style="display:flex;gap:12px;padding:13px 20px;'+(i?'border-top:1px solid #F5F3F0;':'')+'align-items:flex-start">'+
      '<div style="width:30px;height:30px;border-radius:9px;background:'+t.bg+';display:flex;align-items:center;justify-content:center;color:'+t.cl+';flex-shrink:0;margin-top:1px">'+svg(t.ic,14)+'</div>'+
      '<div style="flex:1;min-width:0">'+
        '<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">'+
          (a.pinned?'<span title="ปักหมุด" style="color:#E83A00;display:inline-flex">'+svg('pin',12)+'</span>':'')+
          '<span style="font-size:13.5px;font-weight:700;color:#18120E;line-height:1.55">'+esc(a.title)+'</span>'+
          '<span style="font-size:9.5px;font-weight:700;color:'+t.cl+';background:'+t.bg+';border-radius:99px;padding:1px 8px">'+t.label+'</span>'+
        '</div>'+
        (a.body?'<div style="font-size:13px;color:#6b6560;line-height:1.7;margin-top:5px;white-space:pre-wrap;word-break:break-word">'+esc(a.body)+'</div>':'')+
        '<div style="font-size:11px;color:#a89e99;margin-top:6px;line-height:1.65">'+fd(a.created_at)+(authors&&authors[a.created_by]?' · '+esc(authors[a.created_by]):'')+'</div>'+
      '</div>'+
    '</div>';
  }).join('');
  return '<div class="card" style="margin-bottom:28px">'+
    '<div class="card-head">'+
      '<div style="width:26px;height:26px;border-radius:7px;background:#FFF3EE;display:flex;align-items:center;justify-content:center;color:#E83A00">'+svg('megaphone',13)+'</div>'+
      '<span class="card-head-title">ประกาศ</span>'+
      '<span style="font-size:10px;color:#a89e99;margin-left:2px">'+anns.length+' รายการ</span>'+
      (canManage?'<button class="btn btn-soft sm ml-auto" onclick="_annbGoManage()">'+svg('edit',12)+' จัดการประกาศ</button>':'')+
    '</div>'+rows+'</div>';
}

/* ลัดไปหน้าจัดการประกาศ — แอดมินไปหน้าจัดการระบบ, นักพัฒนาไปแท็บจัดการระบบใน Dev Panel */
function _annbGoManage(){
  _sysTab='settings';
  if(CU.role_code==='ROLE-DEV'){_devTab='sysadmin';nav('dev');}else{nav('sys');}
}
