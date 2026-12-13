function _resolveFileFromEl(el){
  return resolveFileUrl(el.dataset.path||el.dataset.url||'');
}
/* All dynamic clicks handled via data-action */
document.addEventListener('click', function(e){
  var el = e.target.closest('[data-action]');
  if(!el) return;
  e.preventDefault();
  var a = el.dataset.action;
  var id = el.dataset.id;
  var tab = el.dataset.tab;
  var view = el.dataset.view;
  var action = el.dataset.act;
  var type = el.dataset.type;

  /* [UX] ถ้า navigate ออกจากฟอร์มที่กรอกอยู่ ให้เตือนก่อน */
  if(a==='nav'){
    if((CV==='new'||CV==='edit')&&_formDirty&&(view!=='new'&&view!=='edit')){
      confirmLeaveForm(function(){nav(view,id);});
    } else {
      nav(view,id);
    }
    return;
  }
  else if(a==='auth') showAuth();
  else if(a==='login') doLogin();
  else if(a==='regG') doRegG();
  else if(a==='regS') doRegS();
  else if(a==='logout') doLogout();
  else if(a==='toggleUserMenu') toggleUserMenu();
  else if(a==='acctEdit') acctEdit(action);
  else if(a==='acctSave') acctSave();
  else if(a==='acctAvatarDel') acctAvatarDel();
  else if(a==='setChangePw') setChangePw();
  else if(a==='setSignOutAll') setSignOutAll();
  else if(a==='mfaEnroll') mfaEnroll();
  else if(a==='mfaEnrollConfirm') mfaEnrollConfirm(id);
  else if(a==='mfaEnrollCancel') mfaEnrollCancel(id);
  else if(a==='mfaDisable') mfaDisable(id);
  else if(a==='mfaDisableConfirm') mfaDisableConfirm(id);
  else if(a==='setDT') setDT(tab);
  else if(a==='docPagePrev') docPageNav(-1);
  else if(a==='docPageNext') docPageNav(1);
  else if(a==='setAT') setAT(tab);
  else if(a==='exportCSV') exportCSV();
  else if(a==='exportDocPDF') exportDocPDF(id);
  else if(a==='addWfPerson') addWfPerson();
  else if(a==='addAdvisorStep') addAdvisorStep();
  else if(a==='rmWfPerson') rmWfPerson(+id);
  else if(a==='moveWf') moveWfPerson(+id, el.dataset.dir==='up'?-1:1);
  else if(a==='changePw') showChangePw();
  else if(a==='doChangePw') doChangePw();
  else if(a==='showLineLink') showLineLink();
  else if(a==='doLineLinkCode') doLineLinkCode();
  else if(a==='lineLinkRefresh') lineLinkRefresh();
  else if(a==='doLineUnlink') doLineUnlink();
  else if(a==='saveUserSig') saveUserSig();
  else if(a==='deleteUserSig') deleteUserSig();
  else if(a==='showChangePwPopup') showChangePwPopup();
  else if(a==='closeChangePwPopup') closeChangePwPopup();
  else if(a==='showRegGnkPopup') showRegGnkPopup();
  else if(a==='showRegStaffPopup') showRegStaffPopup();
  else if(a==='closeRegPopup') closeRegPopup();
  else if(a==='saveDraft') saveDoc('draft');
  else if(a==='saveSend') saveDoc('pending');
  else if(a==='delFF') delFF(id, +el.dataset.idx);
  else if(a==='detUp') $e('dup').click();
  else if(a==='openViewer') previewFile(el.dataset.path||el.dataset.url, el.dataset.name, el.dataset.ext);
  else if(a==='openEditor') _resolveFileFromEl(el).then(function(u){openEditor(u,el.dataset.name,el.dataset.fid,el.dataset.did)}).catch(function(){if(el.dataset.url)openEditor(el.dataset.url,el.dataset.name,el.dataset.fid,el.dataset.did)});
  else if(a==='showActModal') showActModal(action, id);
  else if(a==='doAct') doAct(action, id).catch(function(){_actBusy=false;});
  else if(a==='closeModal'){var mw=$e('mwrap');if(mw)mw.innerHTML=''}
  else if(a==='showVerHist') showVerHist(id);
  else if(a==='showFwdModal') showFwdModal(id);
  else if(a==='doForward') doForward(id);
  else if(a==='showNumModal') showNumModal(id);
  else if(a==='doSetDocNumber') doSetDocNumber(id);
  else if(a==='showTmplUpload') showTmplUpload();
  else if(a==='doTmplUpload') doTmplUpload();
  else if(a==='doTmplDelete') doTmplDelete(id);
  else if(a==='showTmplEdit') showTmplEdit(id, el.dataset.name, el.dataset.cat, el.dataset.desc);
  else if(a==='tmplPreview') tmplPreview(el.dataset.path||el.dataset.url, el.dataset.name, el.dataset.ext);
  else if(a==='admApv') admApv(id);
  else if(a==='admRej') admRej(id);
  else if(a==='admDel') admDel(id);
  else if(a==='admToggle') admToggle(id, el.dataset.active==='1');
  else if(a==='admResetPw') admResetPw(id);
  else if(a==='admRenew') admRenew(id);
  else if(a==='doAdmResetPw') doAdmResetPw(el.dataset.uid);
  else if(a==='doReSubmit') doReSubmit(id).catch(function(e){_resubBusy=false;console.error('doReSubmit error:',e)});
  else if(a==='doRecall') doRecall(id).catch(function(e){_recallBusy=false;showAlert('เกิดข้อผิดพลาด: '+e.message,'er')});
  else if(a==='showResubmitModal') showResubmitModal(id).catch(function(e){showAlert('เปิดหน้าต่างส่งฉบับแก้ไขไม่สำเร็จ: '+e.message,'er')});
  else if(a==='doResubmitRevision') doResubmitRevision(id).catch(function(e){_rsbBusy=false;console.error('doResubmitRevision error:',e)});
  else if(a==='revUp'){var _ru=$e('rev-up');if(_ru)_ru.click()}
  else if(a==='showCancelDocModal') showCancelDocModal(id);
  else if(a==='doCancelDoc') doCancelDoc(id);
  else if(a==='showReassignStep') showReassignStep(id);
  else if(a==='doReassignStep') doReassignStep(id);
  else if(a==='admDelDoc') admDelDoc(id);
  else if(a==='admChgStatus') admChgStatus(id);
  else if(a==='doAdmChgStatus') doAdmChgStatus(id, el.dataset.status);
  else if(a==='showChgUrgency') showChgUrgency(id);
  else if(a==='doChgUrgency') doChgUrgency(id, action);
  else if(a==='showEU') showEU(id);
  else if(a==='saveEU') saveEU(el.dataset.uid, el.dataset.utype);
  else if(a==='showAddAdvisor') showAddAdvisor();
  else if(a==='showImport') showImport();
  else if(a==='doImport') doImport();
  else if(a==='saveAddAdvisor') saveAddAdvisor();
  else if(a==='showDocNumModal') showDocNumModal();
  else if(a==='saveDocNumSetting') saveDocNumSetting();
  else if(a==='confirmResetDocNumSeq') confirmResetDocNumSeq();
  else if(a==='showDocTypeModal') showDocTypeModal(id);
  else if(a==='saveDocType') saveDocType();
  else if(a==='deleteDocType') deleteDocType(id, el.dataset.code);
  else if(a==='saveAppSettings') saveAppSettings();
  else if(a==='saveEmailTemplates') saveEmailTemplates();
  else if(a==='showWfTemplateModal') showWfTemplateModal(id, el.dataset.doctype);
  else if(a==='saveWfTemplate') saveWfTemplate(el.dataset.tmplid);
  else if(a==='deleteWfTemplate') deleteWfTemplate(id);
  else if(a==='setDefaultWfTemplate') setDefaultWfTemplate(id, el.dataset.doctype);
  else if(a==='addWfTplStep') addWfTplStep();
  else if(a==='rmWfTplStep') rmWfTplStep(+id);
  else if(a==='pedTool') pedTool(type);
  else if(a==='sigTab') sigTab(tab);
  else if(a==='pedAddSig') pedAddSig();
  else if(a==='pedAddSigImg') pedAddSigImg();
  else if(a==='pedAddInsImg') pedAddInsImg();
  else if(a==='pedAddTxt') pedAddTxt();
  else if(a==='pedUndo') pedUndo();
  else if(a==='pedClear') pedClear();
  else if(a==='pedSave') pedSave();
  else if(a==='pedChangePg') pedPg(+el.dataset.dir);
  else if(a==='pedZoom') pedZoom(+el.dataset.dir);
  else if(a==='pedZoomFit') pedZoomFit();
  else if(a==='toggleTxtStyle') toggleTxtStyle(el.dataset.sty);
  else if(a==='trigFile') $e(el.dataset.target).click();
  else if(a==='sigClear') sigClear();
  else if(a==='sigColor'){pedSigColor(el.dataset.color);document.querySelectorAll('#sp-draw .csw').forEach(function(s){s.classList.remove('on')});el.classList.add('on')}
  else if(a==='txtColor'){PED.txtColor=el.dataset.color;document.querySelectorAll('#ps-txt .csw').forEach(function(s){s.classList.remove('on')});el.classList.add('on')}
  else if(a==='uploadLocal') $e('ped-local').click();
  else if(a==='dlFile') _resolveFileFromEl(el).then(function(u){dlFile(u,el.dataset.name)}).catch(function(){
    var p=el.dataset.path||el.dataset.url;
    if(p) dlFile(p,el.dataset.name);
  });
  // เสนอเอกสารเพื่อรับทราบ (docAck.js) — ใช้กับหนังสือขาเข้า
  else if(a==='showAckProposeModal') showAckProposeModal(id);
  else if(a==='doAckPropose') doAckPropose(id);
  else if(a==='showAckModal') showAckModal(id);
  else if(a==='doAckConfirm') doAckConfirm(id);
  else if(a==='rmAckRow') rmAckRow(id, el.dataset.docid);
  else if(a==='acceptFwd') doAcceptFwd(id);
  else if(a==='notifyAccepted') doNotifyAccepted(id);
  else if(a==='showDeclineFwdModal') showDeclineFwdModal(id).catch(function(e){showAlert('เกิดข้อผิดพลาด: '+e.message,'er')});
  else if(a==='doDeclineFwd') doDeclineFwd(id).catch(function(e){_declineFwdBusy=false;console.error('doDeclineFwd error:',e)});
});


