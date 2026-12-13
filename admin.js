/* ─── ADMIN ─── */
var _ADM_DEV_MODE=false;

function _admNavBack(){
  if(_ADM_DEV_MODE||CV==='dev'){_devTab='users';nav('dev');}
  else nav('adm');
}

async function vAdm(){
  return rAdmUsersPage(false);
}

/** หน้าจัดการผู้ใช้ — forDev=true เมื่อฝังใน Dev Panel (ระยะ 3) */
async function rAdmUsersPage(forDev){
  _ADM_DEV_MODE=!!forDev;
  AUSERS=(await dg('users','?order=created_at.desc')).filter(function(u){return u.role_code!=='ROLE-SYS'});
  var cnt={
    total:AUSERS.length,
    pnd:AUSERS.filter(function(u){return u.approval_status==='pending'}).length,
    apv:AUSERS.filter(function(u){return u.approval_status==='approved'}).length
  };
  var tc={all:AUSERS.length,pending:cnt.pnd,gnk:0,advisor:0,staff:0};
  AUSERS.forEach(function(u){if(tc[u.user_type]!==undefined)tc[u.user_type]++});

  var html=[];

  if(forDev){
    html.push(
      '<div class="al al-in" style="margin-bottom:16px"><span class="al-icon">'+svg('info',13)+'</span>'+
      '<span><strong>โหมดนักพัฒนา</strong> — อนุมัติ/ปฏิเสธ/เปิด-ปิดบัญชี/แก้ role/รีเซ็ตรหัสผ่านได้ (ห้ามตั้ง <code>ROLE-SYS</code>) · ลบผู้ใช้และเพิ่มอาจารย์ต้องใช้แอดมินหลัก</span></div>'
    );
  }

  /* ── User stat cards ── */
  html.push(rStatCards([
    {label:'ผู้ใช้ทั้งหมด', val:cnt.total, sub:'กนค. '+tc.gnk+' · อาจารย์ '+tc.advisor+' · เจ้าหน้าที่ '+tc.staff,
     ico:'users_f', grad:'linear-gradient(135deg,#1D4ED8 0%,#3B82F6 100%)', shadow:'rgba(29,78,216,.30)'},
    {label:'อนุมัติแล้ว', val:cnt.apv, sub:'บัญชีที่ใช้งานได้แล้ว',
     ico:'check_f', grad:'linear-gradient(135deg,#15803D 0%,#22C55E 100%)', shadow:'rgba(21,128,61,.30)'},
    {label:'รอการอนุมัติ', val:cnt.pnd, sub:'กรุณาตรวจสอบและดำเนินการ',
     ico:'bell_f', grad:'linear-gradient(135deg,#D97706 0%,#F59E0B 100%)', shadow:'rgba(217,119,6,.30)'}
  ], {cols:3}));

  /* ── Doc number settings card (SYS only) ── */

  /* ── Pending warning ── */
  if(cnt.pnd>0){
    html.push(
      '<div class="flex items-center gap-3 px-4 py-3 rounded-[12px] border border-[#FDE68A] bg-[#FFFBEB] mb-5">'+
        '<div class="w-8 h-8 rounded-[10px] bg-[#FEF3C7] flex items-center justify-center text-[#D97706] shrink-0">'+svg('bell',15)+'</div>'+
        '<div class="flex-1 text-[13px] text-[#92400E]">มี <strong class="font-bold">'+cnt.pnd+' คน</strong> รอการอนุมัติบัญชีผู้ใช้งาน กรุณาตรวจสอบและดำเนินการ</div>'+
        '<button class="btn btn-warn xs shrink-0" data-action="setAT" data-tab="pending">ดูรายการ →</button>'+
      '</div>'
    );
  }

  /* ── Toolbar: search + buttons ── */
  var _canAddAdv=!forDev&&(CU.role_code==='ROLE-SYS'||CU.role_code==='ROLE-STF');
  _admTab='all';
  html.push(
    '<div class="page-toolbar">'+
      '<div class="search-wrap flex-1 min-w-[180px]">'+
        '<div class="search-icon">'+svg('srch',15)+'</div>'+
        '<input class="fi" id="asrch" placeholder="ค้นหาชื่อ, รหัสนิสิต, อีเมล, ตำแหน่ง..." oninput="setAS()" style="padding-left:38px;height:38px;font-size:13px">'+
      '</div>'+
      (_canAddAdv?
       
      '<button class="btn btn-soft sm shrink-0" data-action="showImport">' +
        svg('dn', 14) + ' นำเข้า' +
      '</button>' +
      '<button class="btn btn-primary sm shrink-0" data-action="showAddAdvisor">' +
        svg('plus', 14) + ' เพิ่มอาจารย์' +
      '</button>'
      :'')+
    '</div>'+
    '<div id="atabs" class="page-tabs">'+
    [['all','ทั้งหมด'],['pending','รอการอนุมัติ'],['gnk','กนค.'],['advisor','อาจารย์'],['staff','เจ้าหน้าที่']].map(function(x){
      var cnt=tc[x[0]]||0;
      var chipMod=(x[0]==='pending'&&cnt>0)?' tab-count-action':(cnt===0?' tab-count-zero':'');
      return '<button class="ptab'+(x[0]==='all'?' on':'')+'" data-action="setAT" data-tab="'+x[0]+'">'+x[1]+
        '<span class="tab-count'+chipMod+'">'+cnt+'</span></button>';
    }).join('')+
    '</div>'
  );

  /* ── User table ── */
  html.push('<div class="card" id="atbl" style="margin-bottom:0">'+rAdmTbl(AUSERS)+'</div>');
  return html.join('');
}

function setAT(t){
  _admTab=t;
  document.querySelectorAll('#atabs .ptab').forEach(function(el){el.className='ptab'+(el.dataset.tab===t?' on':'')});
  applyAdmFilter();
}

function rAdmTbl(users){
  if(!users.length){
    return '<div class="flex flex-col items-center justify-center text-center py-20 px-4">'+
      '<div class="w-16 h-16 rounded-[18px] bg-[#F5F3F0] flex items-center justify-center mb-4 text-[#bcb4ad]">'+svg('users',36)+'</div>'+
      '<div class="text-[15px] font-semibold text-[#6b6560]">ไม่มีผู้ใช้งานในหมวดนี้</div>'+
      '<div class="text-[13px] text-[#a89e99] mt-1.5">ลองสลับแท็บอื่น หรือปรับคำค้นหา</div>'+
    '</div>';
  }

  function avGrad(ut,rc){
    if(rc==='ROLE-SYS') return 'linear-gradient(135deg,#3A332E,#5C4F45)';
    if(rc==='ROLE-SGN') return 'linear-gradient(135deg,#C42800,#E83A00)';
    if(rc==='ROLE-REV') return 'linear-gradient(135deg,#8B6914,#B8860B)';
    if(rc==='ROLE-ADV') return 'linear-gradient(135deg,#5B4B6E,#6B5B7A)';
    if(rc==='ROLE-STF') return 'linear-gradient(135deg,#3D4F4A,#4A5C56)';
    if(rc==='ROLE-CRT') return 'linear-gradient(135deg,#5C534A,#6B6157)';
    if(rc==='ROLE-DEV') return 'linear-gradient(135deg,#18120E,#3A332E)';
    if(ut==='gnk')    return 'linear-gradient(135deg,#C42800,#E83A00)';
    if(ut==='advisor')return 'linear-gradient(135deg,#5B4B6E,#6B5B7A)';
    return 'linear-gradient(135deg,#5C534A,#6B6157)';
  }
  function avDot(rc){
    var m={'ROLE-SYS':'#D97706','ROLE-SGN':'#E83A00','ROLE-REV':'#B45309','ROLE-CRT':'#6B6157','ROLE-STF':'#0F766E','ROLE-ADV':'#7C3AED','ROLE-DEV':'#5C534A'};
    return m[rc]||'#a89e99';
  }
  function roleColor(rc){
    var m={'ROLE-SYS':'#D97706','ROLE-SGN':'#E83A00','ROLE-REV':'#B45309','ROLE-CRT':'#6B6157','ROLE-STF':'#0F766E','ROLE-ADV':'#7C3AED','ROLE-DEV':'#5C534A'};
    return m[rc]||'#a89e99';
  }
  var personSVG='<span style="color:#fff;display:inline-flex">'+svg('user',20)+'</span>';

  var html=[
    '<div class="tbl-wrap"><table>',
    '<thead><tr>',
      '<th>ผู้ใช้งาน</th>',
      '<th>รหัส / อีเมล</th>',
      '<th>ประเภท</th>',
      '<th>ตำแหน่ง</th>',
      '<th>สถานะ</th>',
      '<th>สมัครเมื่อ</th>',
      '<th style="text-align:center">จัดการ</th>',
    '</tr></thead><tbody>'
  ];

  users.forEach(function(u){
    var apB=u.approval_status==='pending'
      ? '<span class="badge b-pending"><span class="bdot"></span>รอการอนุมัติ</span>'
      : u.approval_status==='approved'
        ? '<span class="badge b-signed"><span class="bdot"></span>อนุมัติแล้ว</span>'
        : '<span class="badge b-rejected"><span class="bdot"></span>ปฏิเสธ</span>';

    var activeRow='';
    if(u.approval_status==='approved'){
      var _isExp=u.user_type==='gnk'&&u.expires_at&&new Date(u.expires_at)<new Date();
      activeRow=_isExp
        ? '<span class="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#DC2626]"><span class="w-1.5 h-1.5 rounded-full bg-[#DC2626] inline-block"></span>หมดอายุ</span>'
        : u.is_active
          ? '<span class="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#15803D]"><span class="w-1.5 h-1.5 rounded-full bg-[#15803D] inline-block"></span>ใช้งาน</span>'
          : '<span class="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#DC2626]"><span class="w-1.5 h-1.5 rounded-full bg-[#DC2626] inline-block"></span>ปิดบัญชี</span>';
      if(u.user_type==='gnk'&&u.expires_at) activeRow+='<span class="mt-0.5 text-[10px] text-[#a89e99]">หมดอายุ '+fd(u.expires_at)+'</span>';
    }

    var dropItems=[];
    if(u.approval_status==='pending'){
      dropItems.push('<button class="am-item am-ok" data-action="admApv" data-id="'+u.id+'">'+svg('ok',13)+' อนุมัติบัญชี</button>');
      dropItems.push('<button class="am-item am-danger" data-action="admRej" data-id="'+u.id+'">'+svg('x',13)+' ปฏิเสธบัญชี</button>');
    } else if(u.approval_status==='approved'){
      dropItems.push('<button class="am-item" data-action="showEU" data-id="'+u.id+'">'+svg('edit',13)+' แก้ไขข้อมูล</button>');
      if(u.user_type==='gnk') dropItems.push('<button class="am-item am-ok" data-action="admRenew" data-id="'+u.id+'">'+svg('ok',13)+' ต่ออายุ (+1 ปี)</button>');
      if(u.is_active){
        dropItems.push('<button class="am-item" data-action="admToggle" data-id="'+u.id+'" data-active="1">'+svg('lock',13)+' ปิดบัญชี</button>');
      } else {
        dropItems.push('<button class="am-item am-ok" data-action="admToggle" data-id="'+u.id+'" data-active="0">'+svg('unlock',13)+' เปิดบัญชี</button>');
      }
      dropItems.push('<button class="am-item" data-action="admResetPw" data-id="'+u.id+'">'+svg('key',13)+' รีเซ็ตรหัสผ่าน</button>');
      if(!_ADM_DEV_MODE){
        dropItems.push('<div class="am-divider"></div>');
        dropItems.push('<button class="am-item am-danger" data-action="admDel" data-id="'+u.id+'">'+svg('trash',13)+' ลบผู้ใช้งาน</button>');
      }
    } else if(!_ADM_DEV_MODE){
      dropItems.push('<button class="am-item am-danger" data-action="admDel" data-id="'+u.id+'">'+svg('trash',13)+' ลบผู้ใช้งาน</button>');
    }
    var actB=dropItems.length
        ? '<div class="am-wrap"><button type="button" class="btn-line am-trig" onclick="toggleAM(\''+u.id+'\')" aria-haspopup="menu">จัดการ '+svg('chevron-down',14)+'</button><div class="am-drop" id="amd-'+u.id+'">'+dropItems.join('')+'</div></div>'
        : '<span class="text-[11px] text-[#a89e99]">—</span>';

    html.push('<tr>');
    html.push(
      '<td>'+
        '<div class="flex items-center gap-3">'+
          '<div style="position:relative;width:40px;height:40px;flex-shrink:0">'+
            '<div style="width:40px;height:40px;border-radius:50%;background:'+avGrad(u.user_type,u.role_code)+';display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,0,0,0.18)">'+personSVG+'</div>'+
            '<span style="position:absolute;bottom:0;right:0;width:12px;height:12px;border-radius:50%;background:'+avDot(u.role_code)+';border:2.5px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.18)"></span>'+
          '</div>'+
          '<div>'+
            '<div class="text-[13px] font-semibold text-[#18120E] leading-tight">'+esc(u.full_name)+'</div>'+
            '<div class="text-[11px] font-semibold mt-0.5" style="color:'+roleColor(u.role_code)+'">'+
              esc(u.user_type==='gnk'?(PTH[u.position_code]||u.department||RTH[u.role_code]||u.role_code||'—'):
               u.user_type==='advisor'?'อาจารย์ที่ปรึกษาชมรม':
               u.user_type==='staff'?(u.department||'เจ้าหน้าที่กิจการนิสิต'):
               (RTH[u.role_code]||u.role_code||'—'))+
            '</div>'+
          '</div>'+
        '</div>'+
      '</td>'
    );
    html.push('<td class="text-[12px] text-[#6b6560]" style="font-family:\'IBM Plex Mono\',monospace">'+esc(u.student_id||u.email||'—')+'</td>');
    html.push('<td><span class="badge b-'+(u.user_type||'staff')+'">'+(UTH[u.user_type]||u.user_type||'—')+'</span></td>');
    html.push('<td>'+(u.position_code?
      '<div class="text-[12px] font-semibold text-[#18120E]">'+esc(PTH[u.position_code]||u.position_code)+'</div>'+
      '<div class="text-[11px] text-[#a89e99] mono">'+esc(u.position_code)+'</div>'
      :u.department?'<div class="text-[12px] font-semibold text-[#18120E]">'+esc(u.department)+'</div>'
      :'<span class="text-[#a89e99]">—</span>')+'</td>');
    html.push('<td><div class="flex flex-col gap-0.5">'+apB+activeRow+'</div></td>');
    html.push('<td class="text-[12px] text-[#a89e99] whitespace-nowrap">'+fd(u.created_at)+'</td>');
    html.push('<td><div class="flex gap-1.5 justify-center flex-wrap items-center">'+actB+'</div></td>');
    html.push('</tr>');
  });

  html.push('</tbody></table></div>');
  return html.join('');
}

/* [UX] แทน confirm() ดิบด้วย showConfirm ของระบบ */
function admApv(uid){
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0];
  var uType=u?(UTH[u.user_type]||u.user_type):'';
  var uPos=u&&u.position_code?(PTH[u.position_code]||u.position_code):'';
  showConfirm(
    'อนุมัติบัญชีผู้ใช้?',
    (u?u.full_name:'')+(uPos?' — '+uPos:'')+(uType?' ('+uType+')':''),
    function(){_admApvConfirmed(uid);},
    {confirmLabel:'อนุมัติ',confirmClass:'btn-primary',icon:'ok',iconBg:'#ECFDF5',iconColor:'#16A34A'}
  );
}
async function _admApvConfirmed(uid){
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0];
  // กนค.: อายุ 1 ปี เริ่ม 20 พ.ค. 2569 → หมดอายุ 20 พ.ค. 2570 (ไม่นับจากวันอนุมัติ)
  var _exp=u&&u.user_type==='gnk'?gnkDefaultExpiresAt():null;
  var _patch={approval_status:'approved',is_active:true,approved_at:new Date().toISOString()};
  if(_exp) _patch.expires_at=_exp;
  try{
    await dpa('users',uid,_patch);
    try{await dp('document_history',{action:'อนุมัติบัญชีผู้ใช้',performed_by:CU.id,note:'อนุมัติ: '+(u?u.full_name:uid)+(_exp?' (หมดอายุ '+new Date(_exp).toLocaleDateString('th-TH')+')':'')});}catch(e){}
    _admNavBack()
  }catch(e){
    showAlert('อนุมัติบัญชีไม่สำเร็จ — '+(e.message||''),'er');
  }
}

function admRenew(uid){
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0];
  var _preview=gnkRenewExpiresAt(u&&u.expires_at);
  showConfirm(
    'ต่ออายุบัญชี?',
    (u?u.full_name:uid)+' — ต่ออายุอีก 1 ปี จนถึง '+new Date(_preview).toLocaleDateString('th-TH'),
    function(){_admRenewConfirmed(uid);},
    {confirmLabel:'ต่ออายุ',confirmClass:'btn-primary',icon:'refresh',iconBg:'#EFF6FF',iconColor:'#2563EB'}
  );
}
async function _admRenewConfirmed(uid){
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0];
  var _exp=gnkRenewExpiresAt(u&&u.expires_at);
  try{
    await dpa('users',uid,{expires_at:_exp,is_active:true});
    try{await dp('document_history',{action:'ต่ออายุบัญชีผู้ใช้',performed_by:CU.id,note:'ต่ออายุ: '+(u?u.full_name:uid)+' จนถึง '+new Date(_exp).toLocaleDateString('th-TH')});}catch(e){}
    _admNavBack()
  }catch(e){
    showAlert('ต่ออายุบัญชีไม่สำเร็จ — '+(e.message||''),'er');
  }
}
/* [UX] admRej: ใช้ modal แทน prompt() ดิบ */
function admRej(uid){
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0];
  var mw=$e('mwrap'); if(!mw) return;
  mw.innerHTML=
    '<div class="mo"><div class="modal" style="max-width:400px">'+
    '<div class="modal-head"><span class="modal-title">'+svg('x',14)+' ปฏิเสธบัญชีผู้ใช้</span>'+
    '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>'+
    '<div class="modal-body">'+
    '<div class="text-[13.5px] font-semibold mb-3">'+esc(u?u.full_name:uid)+'</div>'+
    '<div class="fg"><label class="fl">เหตุผล (ถ้ามี)</label>'+
    '<input class="fi" id="rej-reason" placeholder="ระบุเหตุผล..."></div>'+
    '</div>'+
    '<div class="modal-foot">'+
    '<button class="btn btn-soft" data-action="closeModal">ยกเลิก</button>'+
    '<button class="btn btn-danger" onclick="_admRejConfirmed(\''+uid+'\')">ปฏิเสธบัญชี</button>'+
    '</div></div></div>';
}
async function _admRejConfirmed(uid){
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0];
  var r=gv('rej-reason')||'';
  try{
    await dpa('users',uid,{approval_status:'rejected',is_active:false,reject_reason:r||''});
    try{await dp('document_history',{action:'ปฏิเสธบัญชีผู้ใช้',performed_by:CU.id,note:'ปฏิเสธ: '+(u?u.full_name:uid)+(r?' — เหตุผล: '+r:'')});}catch(e){}
    var mw=$e('mwrap');if(mw)mw.innerHTML='';
    _admNavBack()
  }catch(e){
    showAlert('ปฏิเสธบัญชีไม่สำเร็จ — '+(e.message||''),'er');
  }
}
/* [UX] admDel: แทน confirm() ด้วย showConfirm — destructive action ต้องชัดเจน */
async function admDel(uid){
  if(_ADM_DEV_MODE){showAlert('การลบผู้ใช้ต้องทำโดยแอดมินหลัก (ROLE-SYS/ROLE-STF) เท่านั้น','wa');return;}
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0];
  var wf=[],dcCreated=[],openDocs=[];
  try{
    wf=await dg('workflow_steps','?assigned_to=eq.'+safeId(uid)+'&select=id,status,document_id');
    var _allDc=await dg('documents','?or=(created_by.eq.'+safeId(uid)+',forwarded_to_id.eq.'+safeId(uid)+',final_recipient_id.eq.'+safeId(uid)+')&select=id,created_by,forwarded_to_id,final_recipient_id,status,title,doc_number,doc_type');
    if(!Array.isArray(wf)||!Array.isArray(_allDc)) throw new Error('ตรวจข้อมูลที่อ้างถึงผู้ใช้นี้ไม่สำเร็จ');
    dcCreated=_allDc.filter(function(d){return d.created_by===uid});
    // เอกสารที่ยังเดินอยู่และผู้ใช้นี้ถือขั้นตอนที่ยังไม่ได้ลงนาม
    var _openIds=wf.filter(function(s){return s.status==='pending'||s.status==='active'}).map(function(s){return s.document_id});
    if(_openIds.length){
      var _od=await dg('documents','?id=in.('+_openIds.filter(function(v,i,a){return a.indexOf(v)===i}).map(safeId).join(',')+')&status=in.(draft,pending,rejected)&select=id,title,doc_number,status,doc_type');
      openDocs=Array.isArray(_od)?_od:[];
    }
  }catch(e){showAlert('ลบผู้ใช้ไม่ได้: '+(e.message||e),'er');return;}

  /* ห้ามลบ 2 กรณี (เดิมลบได้ แล้วเกิดความเสียหายที่ย้อนคืนไม่ได้):
     1) ผู้ใช้สร้างเอกสารจริงไว้ — _admDelConfirmed ลบเอกสารที่ผู้ใช้สร้างทั้งหมด (พร้อมประวัติ ไฟล์ และเลขหนังสือ
        ซึ่งทำให้เลขนั้นถูกออกซ้ำได้) — บัญชี กนค. ชุดเก่าที่หมดอายุต้อง "ปิดการใช้งาน" ไม่ใช่ลบ
     2) ผู้ใช้ถือขั้นตอนที่ยังไม่ได้ลงนามในเอกสารที่ยังเดินอยู่ — ระบบล้างชื่อออก (assigned_to = null)
        เอกสารจึงค้างโดยไม่มีผู้รับผิดชอบ (ข้อความเดิมเขียนว่า "จะถูกยกเลิก" ซึ่งไม่จริง)
     ฉบับร่าง/เอกสารที่ยกเลิกแล้วลบไปพร้อมบัญชีได้ตามเดิม (บัญชีทดสอบ) */
  var realDocs=dcCreated.filter(function(d){return ['draft','cancelled'].indexOf(d.status)<0});
  if(realDocs.length||openDocs.length){
    var _li=function(d){return '<li>'+esc(isIssuedDocNum(d)?d.doc_number:(d.title||'—'))+' <span class="text-[#a89e99]">('+esc(STTH[d.status]||d.status)+')</span></li>'};
    var _more=function(arr){return arr.length>6?'<li class="text-[#a89e99]">และอีก '+(arr.length-6)+' รายการ</li>':''};
    var mw=$e('mwrap');
    if(mw) mw.innerHTML='<div class="mo"><div class="modal" style="max-width:460px">'+
      '<div class="modal-head"><span class="modal-title">'+svg('warn',14)+' ลบบัญชีนี้ไม่ได้</span><button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>'+
      '<div class="modal-body text-[13px] leading-relaxed">'+
        (realDocs.length?'<p><strong>'+esc(u?u.full_name:'ผู้ใช้นี้')+'</strong> สร้างเอกสาร '+realDocs.length+' ฉบับ — การลบบัญชีจะลบเอกสารเหล่านี้ทั้งหมด รวมประวัติ ไฟล์ และเลขหนังสือ</p>'+
          '<ul class="list-disc pl-5 my-2">'+realDocs.slice(0,6).map(_li).join('')+_more(realDocs)+'</ul>'+
          '<p>ให้ใช้ <strong>ปิดการใช้งาน</strong> แทน — ผู้ใช้เข้าระบบไม่ได้ แต่เอกสารและประวัติยังอยู่ครบ</p>':'')+
        (openDocs.length?'<p class="'+(realDocs.length?'mt-3':'')+'">เป็นผู้ลงนามที่ยังไม่ได้ลงนามใน '+openDocs.length+' เอกสารที่ยังดำเนินการอยู่ — ถ้าลบ เอกสารจะค้างโดยไม่มีผู้รับผิดชอบ</p>'+
          '<ul class="list-disc pl-5 my-2">'+openDocs.slice(0,6).map(_li).join('')+_more(openDocs)+'</ul>'+
          '<p>เปิดเอกสารแล้วกด <strong>เปลี่ยนผู้ลงนาม</strong> ที่ขั้นตอนนั้นก่อน</p>':'')+
      '</div><div class="modal-foot"><button class="btn btn-primary" data-action="closeModal">เข้าใจแล้ว</button></div></div></div>';
    _lcr();
    return;
  }

  var detail=(dcCreated.length?'ฉบับร่าง/เอกสารที่ยกเลิกแล้วที่ผู้ใช้นี้สร้าง '+dcCreated.length+' รายการจะถูกลบด้วย':'')
            +(wf.length?(dcCreated.length?' · ':'')+'ชื่อในขั้นตอนที่ลงนามไปแล้ว '+wf.length+' รายการจะถูกล้างออก (ประวัติการลงนามยังอยู่)':'');
  showConfirm(
    'ลบผู้ใช้งาน?',
    'ลบ '+(u?'"'+u.full_name+'"':uid)+' ออกจากระบบ — ไม่สามารถเรียกคืนได้',
    function(){_admDelConfirmed(uid,dcCreated,wf);},
    {confirmLabel:'ลบถาวร',confirmClass:'btn-danger',icon:'trash',iconBg:'#FEF2F2',iconColor:'#DC2626',
     detail:detail||undefined}
  );
}
/* ตั้งคอลัมน์ที่อ้างถึงผู้ใช้ให้เป็น null ก่อนลบแถว users (กัน FK violation)
   เดิมแต่ละจุดโยนแค่ "ไม่สามารถ unlink … ได้" ทิ้งคำตอบของเซิร์ฟเวอร์ไป เลยวินิจฉัยไม่ได้ว่าล้มเพราะอะไร
   ตอนนี้แนบ HTTP status + code/message/details ของ PostgREST มาในข้อความด้วย */
async function _admUnlink(table,col,uid){
  var body={};body[col]=null;
  var r=await fetch(SU+'/rest/v1/'+table+'?'+col+'=eq.'+safeId(uid),
    {method:'PATCH',headers:{apikey:SK,'Authorization':H.Authorization,'Content-Type':'application/json','Prefer':'return=minimal'},body:JSON.stringify(body)});
  if(r.ok) return;
  var t='';try{t=await r.text()}catch(_){}
  var j=null;try{j=JSON.parse(t)}catch(_){}
  var why=j?[j.code,j.message,j.details,j.hint].filter(Boolean).join(' · '):(t||'').slice(0,300);
  throw new Error('ไม่สามารถล้างการอ้างอิง '+table+'.'+col+' ได้ (HTTP '+r.status+')'+(why?' — '+why:''));
}
async function _admDelConfirmed(uid,dcCreated,wf){
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0];
  var dcRef=[];
  try{
    var _allDc=await dg('documents','?or=(forwarded_to_id.eq.'+uid+',final_recipient_id.eq.'+uid+')&select=id,created_by,forwarded_to_id,final_recipient_id');
    dcRef=(_allDc||[]).filter(function(d){return d.created_by!==uid});
  }catch(e){}

  try{
    // ลบเอกสารที่ user นี้สร้าง
    for(var i=0;i<dcCreated.length;i++){
      try{await dd('documents',dcCreated[i].id);}catch(e){console.warn('ลบเอกสาร '+dcCreated[i].id+' ไม่สำเร็จ:',e)}
    }
    // Unlink workflow steps ที่มอบหมายให้ user นี้
    if(wf&&wf.length) await _admUnlink('workflow_steps','assigned_to',uid);
    // Unlink เอกสารที่อ้างถึง user นี้แต่ไม่ใช่ผู้สร้าง
    if(dcRef.length){
      if(dcRef.some(function(d){return d.forwarded_to_id===uid})) await _admUnlink('documents','forwarded_to_id',uid);
      if(dcRef.some(function(d){return d.final_recipient_id===uid})) await _admUnlink('documents','final_recipient_id',uid);
    }
    // Unlink ไฟล์ที่ user นี้อัปโหลด (document_files.uploaded_by) บนเอกสารของคนอื่น
    await _admUnlink('document_files','uploaded_by',uid);
    // Unlink เทมเพลตฟอร์มที่ user นี้อัปโหลด (form_templates.uploaded_by)
    await _admUnlink('form_templates','uploaded_by',uid);
    // Unlink workflow steps ที่ user นี้เคยกดไม่อนุมัติ (workflow_steps.rejected_by)
    await _admUnlink('workflow_steps','rejected_by',uid);
  }catch(e){showAlert(e.message||String(e),'er');return;}

  try{await dp('document_history',{action:'ลบบัญชีผู้ใช้',performed_by:CU.id,note:'ลบ: '+(u?u.full_name+' ('+u.email+')':uid)+(dcCreated.length?' พร้อมเอกสาร '+dcCreated.length+' รายการ':'')});}catch(e){}
  try{
    // ลบ auth.users จริงต้องผ่าน Edge Function (ใช้ service-role key ฝั่งเซิร์ฟเวอร์ ทำใน browser ตรงๆไม่ได้)
    // [ห้ามใช้ H ตรงๆ] header 'Prefer' ของ H เป็นของ PostgREST เท่านั้น Edge Function ไม่อนุญาต header นี้ใน CORS เลยพังเงียบๆ
    if(u&&u.auth_uid){
      var _dr=await fetch(SU+'/functions/v1/admin-delete-user',{method:'POST',headers:{apikey:SK,'Authorization':H.Authorization,'Content-Type':'application/json'},body:JSON.stringify({targetAuthUid:u.auth_uid})});
      if(!_dr.ok){
        var _de=await _dr.json().catch(function(){return{}});
        var _dm=String(_de.error||'').trim();
        /* supabase-js รุ่นใหม่แปลงทุก 5xx จาก GoTrue เป็น error ที่ message = "{}" (JSON.stringify ของ Response)
           ข้อความจริงคือ "Database error deleting user" — มักเป็น trigger/FK บน public.users ขวาง (ดู 65_allow_auth_user_unlink.sql) */
        if(!_dm||_dm==='{}') _dm='ระบบ Auth ตอบข้อผิดพลาดฝั่งฐานข้อมูลขณะลบบัญชี (มักเกิดจาก trigger/FK บนตาราง users — ตรวจว่ารัน 65_allow_auth_user_unlink.sql แล้ว)';
        throw new Error(_dm+' [HTTP '+_dr.status+']');
      }
    }
    await dd('users',uid);
    _admNavBack();
  }catch(e){
    showAlert('ไม่สามารถลบผู้ใช้ได้ — '+(e.message||''),'er');
  }
}

function showEU(uid){
  var u=AUSERS.filter(function(u){return u.id===uid})[0]; if(!u)return;
  var w=$e('mwrap'); if(!w)return;
  var po='<option value="">— ไม่มีตำแหน่ง —</option>'+POSS.map(function(p){return '<option value="'+p+'"'+(u.position_code===p?' selected':'')+'>'+p+' — '+PTH[p]+'</option>'}).join('');
  var roleEntries=Object.entries(RTH).filter(function(e){return _ADM_DEV_MODE?e[0]!=='ROLE-SYS':true;});
  var ro=roleEntries.map(function(e){return '<option value="'+e[0]+'"'+(u.role_code===e[0]?' selected':'')+'>'+e[1]+' ('+e[0]+')</option>'}).join('');
  var html=[
    '<div class="mo"><div class="modal">',
    '<div class="modal-head"><span class="modal-title">'+svg('edit',14)+' แก้ไขข้อมูลผู้ใช้</span><button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>',
    '<div class="modal-body">',
    '<div class="fr"><div class="fg"><label class="fl">ชื่อ-นามสกุล</label><input class="fi" id="enm" value="'+esc(u.full_name)+'"></div>',
    '<div class="fg"><label class="fl">Role ในระบบ</label><select class="fi" id="erl">'+ro+'</select></div></div>',
    (u.user_type==='gnk'?'<div class="fg"><label class="fl">ตำแหน่งใน กนค.</label><select class="fi" id="epos">'+po+'</select></div>':''),
    '<div class="fg"><label class="fl">ฝ่าย / หน่วยงาน</label><input class="fi" id="edp" value="'+esc(u.department||'')+'"></div>',
    '</div>',
    '<div class="modal-foot"><button class="btn btn-soft" data-action="closeModal">ยกเลิก</button>',
    '<button class="btn btn-primary" data-action="saveEU" data-uid="'+uid+'" data-utype="'+u.user_type+'">บันทึกการเปลี่ยนแปลง</button></div>',
    '</div></div>'
  ];
  w.innerHTML=html.join('')
}

async function saveEU(uid,ut){
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0];
  var b={full_name:gv('enm'),role_code:gv('erl'),department:gv('edp')};
  if(_ADM_DEV_MODE&&b.role_code==='ROLE-SYS'){showAlert('นักพัฒนาไม่สามารถตั้งบทบาทผู้ดูแลระบบ (ROLE-SYS) ได้','er');return;}
  if(ut==='gnk') b.position_code=gv('epos')||null;
  try{
    await dpa('users',uid,b);
    try{await dp('document_history',{action:'แก้ไขข้อมูลผู้ใช้',performed_by:CU.id,note:'แก้ไข: '+(u?u.full_name:uid)+' → role='+b.role_code});}catch(e){}
    $e('mwrap').innerHTML=''; _admNavBack()
  }catch(e){
    showAlert('บันทึกการเปลี่ยนแปลงไม่สำเร็จ — '+(e.message||''),'er');
  }
}

function admToggle(uid, isActive){
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0];
  var label=isActive?'ปิดการใช้งาน':'เปิดการใช้งาน';
  showConfirm(
    label+'บัญชีผู้ใช้?',
    (u?u.full_name:uid),
    function(){_admToggleConfirmed(uid,isActive,label);},
    {confirmLabel:label,confirmClass:isActive?'btn-danger':'btn-primary',icon:isActive?'lock':'unlock',
     iconBg:isActive?'#FEF2F2':'#ECFDF5',iconColor:isActive?'#DC2626':'#16A34A'}
  );
}
async function _admToggleConfirmed(uid,isActive,label){
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0];
  try{
    await dpa('users',uid,{is_active:!isActive});
    try{await dp('document_history',{action:label+'บัญชี',performed_by:CU.id,note:label+': '+(u?u.full_name:uid)});}catch(e){}
    _admNavBack();
  }catch(e){
    showAlert(label+'บัญชีไม่สำเร็จ — '+(e.message||''),'er');
  }
}

function admResetPw(uid){
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0]; if(!u)return;
  var w=$e('mwrap'); if(!w)return;
  w.innerHTML=
    '<div class="mo"><div class="modal">'+
    '<div class="modal-head"><span class="modal-title">'+svg('key',14)+' รีเซ็ตรหัสผ่าน — '+esc(u.full_name)+'</span>'+
    '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>'+
    '<div class="modal-body">'+
    '<div class="al al-wa" style="margin-bottom:16px"><span class="al-icon">'+svg('warn',13)+'</span><span>รหัสผ่านใหม่จะถูกบันทึกทันที ผู้ใช้จะต้องใช้รหัสนี้ในการเข้าสู่ระบบครั้งถัดไป</span></div>'+
    '<div id="rpal"></div>'+
    '<div class="fg"><label class="fl">รหัสผ่านใหม่ <span class="req">*</span></label>'+
    '<div style="position:relative">'+
    '<input id="rpnew" class="fi" type="password" placeholder="อย่างน้อย 6 ตัวอักษร" style="padding-right:44px">'+
    '<button type="button" id="rpnew-eye" onclick="_togglePwVis(\'rpnew\',\'rpnew-eye\')" style="position:absolute;right:12px;top:50%;transform:translateY(-50%);background:none;border:none;padding:4px;cursor:pointer;color:#a89e99;display:flex;align-items:center;line-height:1;border-radius:6px" title="แสดง/ซ่อนรหัสผ่าน">'+svg('eye',16)+'</button>'+
    '</div></div>'+
    '<div class="fg"><label class="fl">ยืนยันรหัสผ่านใหม่ <span class="req">*</span></label>'+
    '<div style="position:relative">'+
    '<input id="rpnew2" class="fi" type="password" placeholder="ยืนยัน" style="padding-right:44px">'+
    '<button type="button" id="rpnew2-eye" onclick="_togglePwVis(\'rpnew2\',\'rpnew2-eye\')" style="position:absolute;right:12px;top:50%;transform:translateY(-50%);background:none;border:none;padding:4px;cursor:pointer;color:#a89e99;display:flex;align-items:center;line-height:1;border-radius:6px" title="แสดง/ซ่อนรหัสผ่าน">'+svg('eye',16)+'</button>'+
    '</div></div>'+
    '</div>'+
    '<div class="modal-foot">'+
    '<button class="btn btn-soft" data-action="closeModal">ยกเลิก</button>'+
    '<button class="btn btn-primary" data-action="doAdmResetPw" data-uid="'+uid+'">บันทึกรหัสผ่านใหม่</button>'+
    '</div></div></div>';
}

async function doAdmResetPw(uid){
  var pw=gv('rpnew'),pw2=gv('rpnew2'),al=$e('rpal'); if(!al)return;
  if(!pw||pw.length<6){al.innerHTML=alrtH('er','รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');return}
  if(pw!==pw2){al.innerHTML=alrtH('er','รหัสผ่านทั้งสองช่องไม่ตรงกัน');return}
  al.innerHTML='<div class="al al-busy"><span class="sp sp-dark"></span><span> กำลังบันทึก...</span></div>';
  var u=(AUSERS||[]).filter(function(x){return x.id===uid})[0];
  if(!u||!u.auth_uid){al.innerHTML=alrtH('er','ไม่พบบัญชีเข้าสู่ระบบของผู้ใช้นี้');return}
  // เซ็ตรหัสผ่านให้คนอื่นตรงๆต้องใช้ service-role key ฝั่งเซิร์ฟเวอร์ ทำใน browser ไม่ได้ จึงต้องผ่าน Edge Function
  // [ห้ามใช้ H ตรงๆ] header 'Prefer' ของ H เป็นของ PostgREST เท่านั้น Edge Function ไม่อนุญาต header นี้ใน CORS เลยพังเงียบๆ
  try{
    var r=await fetch(SU+'/functions/v1/admin-set-password',{method:'POST',headers:{apikey:SK,'Authorization':H.Authorization,'Content-Type':'application/json'},body:JSON.stringify({targetAuthUid:u.auth_uid,newPassword:pw})});
    if(!r.ok){var e=await r.json().catch(function(){return{}});al.innerHTML=alrtH('er',e.error||'รีเซ็ตรหัสผ่านไม่สำเร็จ');return}
  }catch(e){al.innerHTML=alrtH('er','เกิดข้อผิดพลาด กรุณาลองใหม่');return}
  try{await dp('document_history',{action:'รีเซ็ตรหัสผ่าน',performed_by:CU.id,note:'รีเซ็ตรหัสผ่าน: '+(u?u.full_name:uid)});}catch(e){}
  al.innerHTML=alrtH('ok','รีเซ็ตรหัสผ่านสำเร็จ');
  setTimeout(function(){var mw=$e('mwrap');if(mw)mw.innerHTML='';},1400);
}

/* [UX] admDelDoc: แทน confirm() ด้วย showConfirm */
function admDelDoc(docId){
  showConfirm(
    'ลบเอกสาร?',
    'ลบเอกสารนี้ออกจากระบบถาวร — ไม่สามารถเรียกคืนได้',
    function(){_admDelDocConfirmed(docId);},
    {confirmLabel:'ลบถาวร',confirmClass:'btn-danger',icon:'trash',iconBg:'#FEF2F2',iconColor:'#DC2626'}
  );
}
async function _admDelDocConfirmed(docId){
  try{
    var _d=(await dg('documents','?id=eq.'+docId))[0];
    await dp('document_history',{document_id:docId,action:'ลบเอกสาร',performed_by:CU.id,note:'ลบเอกสาร: '+(_d?_d.doc_number+' — '+_d.title:docId)});
  }catch(e){}
  await dd('documents',docId);
  nav('docs');
}

function admChgStatus(docId){
  var w=$e('mwrap'); if(!w)return;
  var opts=Object.entries(STTH).map(function(e){
    return '<button class="btn btn-soft fw" style="text-align:left;justify-content:flex-start;margin-bottom:8px" data-action="doAdmChgStatus" data-id="'+docId+'" data-status="'+e[0]+'">'+e[1]+'</button>';
  }).join('');
  w.innerHTML=
    '<div class="mo"><div class="modal">'+
    '<div class="modal-head"><span class="modal-title">'+svg('refresh',14)+' เปลี่ยนสถานะเอกสาร</span>'+
    '<button class="btn btn-soft sm btn-icon" data-action="closeModal">'+svg('x',14)+'</button></div>'+
    '<div class="modal-body">'+
    '<div class="al al-wa" style="margin-bottom:16px"><span class="al-icon">'+svg('warn',13)+'</span><span>การเปลี่ยนสถานะโดยตรงจะข้ามขั้นตอน Workflow โปรดใช้ด้วยความระมัดระวัง</span></div>'+
    opts+
    '</div></div></div>';
}

function doAdmChgStatus(docId,status){
  showConfirm(
    'เปลี่ยนสถานะ?',
    'เปลี่ยนเป็น "'+( STTH[status]||status)+'" — ข้ามขั้นตอน Workflow',
    function(){_doAdmChgStatusConfirmed(docId,status);},
    {confirmLabel:'เปลี่ยนสถานะ',confirmClass:'btn-danger',icon:'warn',iconBg:'#FFFBEB',iconColor:'#D97706'}
  );
}
async function _doAdmChgStatusConfirmed(docId,status){
  await dpa('documents',docId,{status:status,updated_at:new Date().toISOString()});
  try{await dp('document_history',{document_id:docId,action:'เปลี่ยนสถานะ (Admin)',performed_by:CU.id,note:'บังคับเปลี่ยนสถานะเป็น: '+(STTH[status]||status)});}catch(e){}
  var mw=$e('mwrap');if(mw)mw.innerHTML='';
  nav('det',docId);
}

function showAddAdvisor(){
  if(_ADM_DEV_MODE){showAlert('การเพิ่มอาจารย์ต้องทำโดยแอดมินหลัก (ROLE-SYS/ROLE-STF) เท่านั้น','wa');return;}
  _gnkOpen('add-advisor',
    '<div class="gnk-box" style="max-width:480px">'+
      '<div class="gnk-pop-head">'+
        '<div class="gnk-eyebrow">จัดการผู้ใช้งาน</div>'+
        '<div class="gnk-pop-title">เพิ่มอาจารย์ / เจ้าหน้าที่</div>'+
        '<div class="gnk-pop-sub">บัญชีจะถูกอนุมัติทันทีและสามารถเข้าสู่ระบบได้เลย</div>'+
        '<button class="gnk-xbtn" onclick="gnkClose(\'add-advisor\')">'+svg('x',14)+'</button>'+
      '</div>'+
      '<div class="gnk-divider"></div>'+
      '<div class="gnk-pop-body">'+
        '<div id="aa-alert" style="margin-bottom:8px"></div>'+
        '<div class="fg"><label class="fl">ชื่อ-นามสกุล <span class="req">*</span></label>'+
        '<input id="aa-name" class="fi" placeholder="ชื่อ นามสกุล"></div>'+
        '<div class="fg"><label class="fl">อีเมล (ใช้เข้าสู่ระบบ) <span class="req">*</span></label>'+
        '<input id="aa-email" class="fi" type="email" placeholder="name@chula.ac.th"></div>'+
        '<div class="fg"><label class="fl">อีเมลติดต่อ (รับการแจ้งเตือน)</label>'+
        '<input id="aa-cemail" class="fi" type="email" placeholder="เหมือนอีเมลด้านบนถ้าไม่ระบุ"></div>'+
        '<div class="fg"><label class="fl">ฝ่าย / หน่วยงาน</label>'+
        '<input id="aa-dept" class="fi" placeholder="เช่น สำนักกิจการนิสิต"></div>'+
        '<div class="fg"><label class="fl">รหัสผ่าน <span class="req">*</span></label>'+
        '<input id="aa-pw" class="fi" type="password" placeholder="อย่างน้อย 6 ตัวอักษร"></div>'+
      '</div>'+
      '<div class="gnk-pop-foot">'+
        '<button class="btn btn-soft" onclick="gnkClose(\'add-advisor\')">ยกเลิก</button>'+
        '<button class="btn btn-primary" onclick="saveAddAdvisor()">'+svg('plus',13)+' เพิ่มบัญชี</button>'+
      '</div>'+
    '</div>'
  );
  setTimeout(function(){var el=$e('aa-name');if(el)el.focus();},80);
}

async function saveAddAdvisor(){
  var nm=gv('aa-name'),em=gv('aa-email'),dept=gv('aa-dept'),pw=gv('aa-pw'),cemail=gv('aa-cemail');
  var _aaAlert=$e('aa-alert');
  if(!nm||!em||!pw){if(_aaAlert)_aaAlert.innerHTML=alrtH('er','กรุณากรอกชื่อ อีเมล และรหัสผ่าน');return}
  if(pw.length<6){if(_aaAlert)_aaAlert.innerHTML=alrtH('er','รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');return}
  var exist=await dg('users','?email=eq.'+encodeURIComponent(em));
  if(exist.length){if(_aaAlert)_aaAlert.innerHTML=alrtH('er','อีเมลนี้มีในระบบแล้ว');return}
  try{
    // สร้างบัญชีจริงต้องผ่าน Edge Function (ใช้ service-role สร้าง auth.users ทำใน browser ตรงๆไม่ได้)
    // [ห้ามใช้ H ตรงๆ] header 'Prefer' ของ H เป็นของ PostgREST เท่านั้น Edge Function ไม่อนุญาต header นี้ใน CORS เลยพังเงียบๆ
    var r=await fetch(SU+'/functions/v1/admin-create-user',{method:'POST',headers:{apikey:SK,'Authorization':H.Authorization,'Content-Type':'application/json'},body:JSON.stringify({
      email:em,password:pw,full_name:nm,role_code:'ROLE-ADV',department:dept||'สำนักกิจการนิสิต',
      user_type:'advisor',contact_email:cemail||em,approved_by:CU.full_name
    })});
    if(!r.ok){var e=await r.json().catch(function(){return{}});throw new Error(e.error||'สร้างบัญชีไม่สำเร็จ')}
  }catch(e){
    if(_aaAlert)_aaAlert.innerHTML=alrtH('er',e.message||'สร้างบัญชีไม่สำเร็จ');return;
  }
  $e('mwrap').innerHTML=''; _admNavBack()
}

/* ─── ADMIN FILTER + SEARCH ─── */
var _admTab='all';

function applyAdmFilter(){
  var q=($e('asrch')||{}).value||'';
  var f=AUSERS.filter(function(u){
    var tabOk=_admTab==='all'?true:_admTab==='pending'?u.approval_status==='pending':u.user_type===_admTab;
    if(!tabOk)return false;
    if(!q.trim())return true;
    var s=(u.full_name+' '+(u.student_id||'')+' '+(u.email||'')+' '+(u.position_code||'')).toLowerCase();
    return s.includes(q.trim().toLowerCase());
  });
  var w=$e('atbl');if(w)w.innerHTML=rAdmTbl(f);
}
function setAS(){applyAdmFilter()}

/* ─── ACTION DROPDOWN ─── */
function _closeAllAM(){document.querySelectorAll('.am-drop.open').forEach(function(x){x.classList.remove('open');x.classList.remove('am-up')})}
function toggleAM(uid){
  var d=$e('amd-'+uid);
  var was=d&&d.classList.contains('open');
  _closeAllAM();
  if(d&&!was){
    var trig=d.previousElementSibling;
    var r=(trig||d).getBoundingClientRect();
    var menuH=d.offsetHeight||220;
    var openUp=(window.innerHeight-r.bottom<menuH+12)&&r.top>=menuH;
    d.style.left='auto';
    d.style.right=(window.innerWidth-r.right)+'px';
    if(openUp){
      d.style.top='auto';
      d.style.bottom=(window.innerHeight-r.top+6)+'px';
      d.classList.add('am-up');
    }else{
      d.style.bottom='auto';
      d.style.top=(r.bottom+6)+'px';
    }
    d.classList.add('open');
  }
}
/* [UX] เลื่อนตารางแล้วเมนู (position:fixed) จะไม่ขยับตามแถว — ปิดทิ้งไปเลยกันเมนูลอยผิดที่ */
window.addEventListener('scroll',_closeAllAM,true);

/* ─── CLOSE MODAL (เดิม — ยังใช้กับ modal อื่นๆ) ─── */
function closeModal(){
  var w=document.getElementById('mwrap');
  if(w)w.innerHTML='';
}

/* ─── GLOBAL CLICK: close dropdown + close modal ─── */
document.addEventListener('click',function(e){
  if(!e.target.closest('.am-trig')){
    _closeAllAM();
  }
  var el=e.target;
  while(el){
    if(el.getAttribute&&el.getAttribute('data-action')==='closeModal'){closeModal();return}
    el=el.parentNode;
  }
});

/* ═══════════════════════════════════════════════════════════════
   POPUP SYSTEM — นำเข้า CSV + ตั้งค่าเลขที่เอกสาร
   ═══════════════════════════════════════════════════════════════ */

/* ─── Inject popup CSS (ครั้งเดียว) ─── */
(function injectPopupCSS(){
  if(document.getElementById('gnk-popup-style'))return;
  var s=document.createElement('style');
  s.id='gnk-popup-style';
  s.textContent=
    '@keyframes gnkBdIn{from{opacity:0}to{opacity:1}}'+
    '@keyframes gnkBdOut{from{opacity:1}to{opacity:0}}'+
    '@keyframes gnkBoxIn{from{opacity:0;transform:translateY(18px) scale(.97)}to{opacity:1;transform:translateY(0) scale(1)}}'+
    '@keyframes gnkBoxOut{from{opacity:1;transform:translateY(0) scale(1)}to{opacity:0;transform:translateY(12px) scale(.97)}}'+
    '@keyframes gnkSpin{to{transform:rotate(360deg)}}'+

    '.gnk-bd{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;padding:20px;'+
    'background:rgba(24,18,14,.52);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);animation:gnkBdIn .2s ease both}'+
    '.gnk-bd.closing{animation:gnkBdOut .18s ease both}'+
    '.gnk-bd.closing .gnk-box{animation:gnkBoxOut .18s ease both}'+

    '.gnk-box{background:#FEFCFA;border-radius:20px;'+
    'box-shadow:0 8px 40px rgba(24,18,14,.18),0 2px 8px rgba(24,18,14,.10),inset 0 1px 0 rgba(255,255,255,.9);'+
    'width:100%;max-height:88vh;overflow:hidden;display:flex;flex-direction:column;'+
    'animation:gnkBoxIn .22s cubic-bezier(.4,0,.2,1) both}'+

    '.gnk-pop-head{padding:22px 24px 0;flex-shrink:0;position:relative}'+
    '.gnk-eyebrow{font-size:10px;font-weight:700;letter-spacing:.8px;text-transform:uppercase;color:#C42800;margin-bottom:4px;display:flex;align-items:center;gap:6px}'+
    '.gnk-eyebrow::before{content:"";display:inline-block;width:18px;height:2px;background:linear-gradient(90deg,#C42800,#E83A00);border-radius:2px}'+
    '.gnk-pop-title{font-size:18px;font-weight:700;color:#18120E;letter-spacing:-.3px;line-height:1.2;margin-bottom:4px}'+
    '.gnk-pop-sub{font-size:12px;color:#a89e99;margin-bottom:16px}'+
    '.gnk-divider{height:1px;background:linear-gradient(90deg,#F0EBE6 0%,#E8E0D8 50%,transparent 100%);flex-shrink:0}'+
    '.gnk-pop-body{padding:20px 24px;overflow-y:auto;flex:1}'+
    '.gnk-pop-foot{padding:16px 24px;flex-shrink:0;display:flex;justify-content:flex-end;gap:10px;'+
    'background:linear-gradient(0deg,#FAF7F4 0%,#FEFCFA 100%);border-top:1px solid #F0EBE6;border-radius:0 0 20px 20px}'+

    '.gnk-xbtn{position:absolute;top:18px;right:20px;width:30px;height:30px;border-radius:50%;'+
    'border:1px solid #E8E0D8;background:#FFF;display:flex;align-items:center;justify-content:center;'+
    'cursor:pointer;color:#a89e99;transition:all .15s;line-height:1}'+
    '.gnk-xbtn:hover{background:#F5F0EB;color:#18120E;border-color:#C9BDB5}'+

    '.gnk-info{background:#FFF3EE;border:1px solid #FFCFBB;border-radius:12px;padding:12px 14px;margin-bottom:16px;'+
    'display:flex;gap:10px;align-items:flex-start;font-size:12px;line-height:1.6;color:#7A3010}'+

    '.gnk-file-btn{display:inline-flex;align-items:center;gap:7px;padding:0 16px;height:36px;border-radius:10px;'+
    'border:1.5px dashed #D0C5BC;background:#FAF7F4;font-size:12px;font-weight:600;color:#6b6560;cursor:pointer;transition:all .15s}'+
    '.gnk-file-btn:hover{border-color:#C42800;background:#FFF3EE;color:#C42800}'+
    '.gnk-dl-btn{display:inline-flex;align-items:center;gap:7px;padding:0 14px;height:36px;border-radius:10px;'+
    'border:1.5px solid #E8E0D8;background:#FFF;font-size:12px;font-weight:600;color:#6b6560;cursor:pointer;text-decoration:none;transition:all .15s}'+
    '.gnk-dl-btn:hover{border-color:#6b6560;color:#18120E}'+

    '.gnk-tbl-count{font-size:11px;font-weight:700;color:#6b6560;margin-bottom:8px;text-transform:uppercase;letter-spacing:.4px}'+
    '.gnk-tbl{border-radius:12px;border:1px solid #EDE6DF;overflow:hidden;max-height:220px;overflow-y:auto}'+
    '.gnk-tbl table{width:100%;border-collapse:collapse;font-size:12px}'+
    '.gnk-tbl thead tr{background:#FFF3EE}'+
    '.gnk-tbl th{padding:8px 10px;text-align:left;font-weight:700;font-size:11px;letter-spacing:.4px;color:#C42800;border-bottom:1px solid #EDE6DF}'+
    '.gnk-tbl td{padding:7px 10px;border-bottom:1px solid #F5F0EB;color:#18120E}'+
    '.gnk-tbl tr:last-child td{border-bottom:none}'+
    '.gnk-tbl tr:hover td{background:#FAF7F4}'+

    '.gnk-inp-grp{margin-bottom:14px}'+
    '.gnk-inp-grp label{display:block;font-size:11px;font-weight:700;letter-spacing:.4px;color:#6b6560;margin-bottom:5px;text-transform:uppercase}'+
    '.gnk-inp{width:100%;box-sizing:border-box;height:42px;padding:0 12px;border-radius:10px;border:1.5px solid #E8E0D8;'+
    'background:#FFF;font-size:14px;color:#18120E;font-family:"IBM Plex Mono",monospace;letter-spacing:.5px;transition:border-color .15s,box-shadow .15s;outline:none}'+
    '.gnk-inp:focus{border-color:#C42800;box-shadow:0 0 0 3px rgba(196,40,0,.10)}'+

    '.gnk-prev-box{background:linear-gradient(135deg,#FFF3EE 0%,#FAF7F4 100%);border:1.5px solid #FFCFBB;border-radius:14px;'+
    'padding:16px 18px;display:flex;align-items:center;gap:14px;margin-top:18px}'+
    '.gnk-prev-val{font-family:"IBM Plex Mono",monospace;font-size:20px;font-weight:700;color:#C42800;letter-spacing:-.5px}'+
    '.gnk-prev-tag{font-size:10px;background:#FFCFBB;color:#7A3010;padding:2px 8px;border-radius:20px;font-weight:700;margin-left:auto;white-space:nowrap}'+

    '.gnk-btn-c{height:38px;padding:0 18px;border-radius:10px;border:1.5px solid #E8E0D8;background:#FFF;'+
    'font-size:13px;font-weight:600;color:#6b6560;cursor:pointer;transition:all .15s}'+
    '.gnk-btn-c:hover{border-color:#C9BDB5;background:#FAF7F4;color:#18120E}'+
    '.gnk-btn-p{height:38px;padding:0 20px;border-radius:10px;border:none;'+
    'background:linear-gradient(135deg,#C42800 0%,#E83A00 100%);'+
    'font-size:13px;font-weight:700;color:#FFF;cursor:pointer;letter-spacing:.1px;'+
    'box-shadow:0 2px 8px rgba(196,40,0,.30);display:inline-flex;align-items:center;gap:6px;transition:all .15s}'+
    '.gnk-btn-p:hover{transform:translateY(-1px);box-shadow:0 4px 14px rgba(196,40,0,.38)}'+
    '.gnk-btn-p:active{transform:translateY(0);box-shadow:0 1px 4px rgba(196,40,0,.25)}'+
    '.gnk-btn-p:disabled{opacity:.55;cursor:not-allowed;transform:none;box-shadow:none}'+
    '.gnk-spin{animation:gnkSpin .8s linear infinite}';
  document.head.appendChild(s);
})();

/* ─── Popup core helpers ─── */
var _XSVG=svg('x',14);
var _ISVG='<span style="color:#C42800;display:inline-flex;flex-shrink:0;margin-top:1px">'+svg('info',14)+'</span>';
var _SPINSVG='<i data-lucide="loader-circle" width="13" height="13" stroke-width="2" class="gnk-spin" style="display:inline-flex;vertical-align:middle;flex-shrink:0"></i>';
var _DNSVG='<span style="color:#fff;display:inline-flex">'+svg('download',13)+'</span>';
var _OKSVG='<span style="color:#fff;display:inline-flex">'+svg('check',13)+'</span>';

function _gnkOpen(id,boxHtml){
  var w=$e('mwrap'); if(!w)return;
  w.innerHTML='<div class="gnk-bd" id="gnk-bd-'+id+'" onclick="_gnkBdClick(event,\''+id+'\')">'+boxHtml+'</div>';
}
function _gnkBdClick(ev,id){
  if(ev.target===ev.currentTarget) gnkClose(id);
}
function gnkClose(id){
  var bd=$e('gnk-bd-'+id); if(!bd)return;
  bd.classList.add('closing');
  bd.addEventListener('animationend',function(){var w=$e('mwrap');if(w)w.innerHTML='';},{once:true});
}

/* Doc number + doc type management functions → sysAdmin.js / docTypeAdmin.js */
