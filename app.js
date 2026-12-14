'use strict';
const $=id=>document.getElementById(id), cfg=window.APP_CONFIG||{};
const configured=cfg.supabaseUrl?.startsWith('https://')&&!cfg.supabaseUrl.includes('YOUR-')&&cfg.supabaseKey&&!cfg.supabaseKey.includes('YOUR-')&&window.supabase;
const db=configured?window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseKey,{auth:{persistSession:false,autoRefreshToken:true,detectSessionInUrl:false}}):null;
let activeRoom="", reportGeneration=0, refreshGeneration=0;
let managedStudent=null, deleteInProgress=false, adminSessionGeneration=0;
const photoCache=new Map();
let selected=null, photoData='', photoGeneration=0, roster=[], filtered=[], currentPhoto=null, isAdmin=false, requireCode=true;
$('school').textContent=cfg.schoolName||'ระบบส่งข้อมูลนักเรียน';
$('configWarning').hidden=!!db;
function msg(id,text='',kind=''){const e=$(id);e.hidden=!text;e.className='notice '+kind;e.textContent=text;}
function showPage(admin){$('studentPage').hidden=admin;$('adminPage').hidden=!admin;$('studentNav').classList.toggle('active',!admin);$('adminNav').classList.toggle('active',admin);}
$('studentNav').onclick=()=>showPage(false);$('adminNav').onclick=()=>showPage(true);
async function rpc(name,args={},range=null){if(!db)throw Error('กรุณาตั้งค่า Supabase ใน config.js ก่อนใช้งาน');let q=db.rpc(name,args);if(range)q=q.range(range[0],range[1]);const {data,error}=await q;if(error)throw Error(error.message);return data;}
async function allRows(name){let out=[];for(let start=0;;start+=500){const rows=await rpc(name,{},[start,start+499]);out.push(...rows);if(rows.length<500)return out;}}
async function busy(button,fn,onError){button.disabled=true;try{await fn();}catch(e){onError(e);}finally{button.disabled=false;}}
function studentError(e){msg('studentMsg',e.message==='INVALID_STUDENT'?'ไม่สามารถยืนยันข้อมูลนักเรียนได้ กรุณาค้นหาใหม่':e.message==='INVALID_PHOTO'?'รูปภาพไม่ถูกต้อง กรุณาเลือกภาพใหม่':'ดำเนินการไม่สำเร็จ กรุณาตรวจสอบการเชื่อมต่อและลองใหม่','error');}
function adminError(e){msg('adminMsg',e.message==='ADMIN_REQUIRED'?'บัญชีนี้ไม่มีสิทธิ์ผู้ดูแล':'ดำเนินการไม่สำเร็จ: '+e.message,'error');}
function resetStudent(){selected=null;photoData='';photoGeneration++;$('submitBtn').disabled=false;$('profileCard').hidden=true;$('submitForm').reset();$('preview').hidden=true;$('preview').removeAttribute('src');$('uploadHint').hidden=false;msg('studentMsg');}
function showStudent(s){selected=s;$('profileCard').hidden=false;$('studentName').textContent=s.full_name;$('studentRoom').textContent='ห้อง '+s.room+' • รหัส '+s.student_id;$('studentStatus').textContent=s.submitted?'ส่งแล้ว':'ยังไม่ส่ง';$('studentStatus').className='pill'+(s.submitted?' done':'');$('sentPanel').hidden=!s.submitted;$('submitForm').hidden=s.submitted;}
$('studentId').addEventListener('input',resetStudent);$('studentCode').addEventListener('input',resetStudent);
async function init(){if(!db)return;try{const s=await rpc('sp_settings');requireCode=s?.require_code!==false;$('codeWrap').hidden=!requireCode;$('studentCode').required=requireCode;}catch(e){msg('studentMsg','ไม่สามารถโหลดการตั้งค่าได้ ตรวจสอบ schema.sql และการเชื่อมต่อ','error');}}
$('lookupForm').onsubmit=e=>{e.preventDefault();const id=$('studentId').value.trim(),code=$('studentCode').value.trim();resetStudent();busy($('lookupBtn'),async()=>{const s=await rpc('sp_lookup',{p_id:id,p_code:code});if(id!==$('studentId').value.trim()||code!==$('studentCode').value.trim())return;if(!s){msg('studentMsg',requireCode?'ไม่พบข้อมูล หรือรหัสยืนยันไม่ถูกต้อง':'ไม่พบเลขประจำตัวนักเรียน','error');return;}showStudent(s);$('profileCard').scrollIntoView({behavior:'smooth',block:'nearest'});},studentError);};
async function compress(file){if(!file||!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024)throw Error('กรุณาเลือก JPG, PNG หรือ WebP ขนาดไม่เกิน 20 MB');const url=URL.createObjectURL(file);try{const img=new Image();img.src=url;await img.decode();let ratio=Math.min(1,1000/Math.max(img.naturalWidth,img.naturalHeight));const canvas=document.createElement('canvas');for(let i=0;i<7;i++){canvas.width=Math.max(1,Math.round(img.naturalWidth*ratio));canvas.height=Math.max(1,Math.round(img.naturalHeight*ratio));const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);for(const quality of [.82,.65,.48]){const b64=canvas.toDataURL('image/jpeg',quality).split(',')[1];if(b64&&b64.length<=409600)return b64;}ratio*=.75;}throw Error('ไม่สามารถย่อภาพได้ กรุณาเลือกภาพขนาดเล็กกว่า');}finally{URL.revokeObjectURL(url);}}
$('photo').onchange=async()=>{const gen=++photoGeneration;photoData='';$('preview').hidden=true;$('preview').removeAttribute('src');$('uploadHint').hidden=false;const f=$('photo').files[0];if(!f)return;$('submitBtn').disabled=true;try{const b64=await compress(f);if(gen!==photoGeneration)return;photoData=b64;$('preview').src='data:image/jpeg;base64,'+b64;$('preview').hidden=false;$('uploadHint').hidden=true;msg('studentMsg');}catch(e){if(gen===photoGeneration){$('photo').value='';msg('studentMsg',e.message,'error');}}finally{if(gen===photoGeneration)$('submitBtn').disabled=false;}};
$('submitForm').onsubmit=e=>{e.preventDefault();if(!selected||!photoData){msg('studentMsg','กรุณาเลือกภาพและกรอกข้อมูลให้ครบ','error');return;}const s=selected,code=$('studentCode').value.trim(),nick=$('nickname').value.trim(),phone=$('phone').value.trim();if(!nick||!/^0\d{9}$/.test(phone)){msg('studentMsg','กรุณากรอกชื่อเล่นและเบอร์โทร 10 หลักให้ถูกต้อง','error');return;}busy($('submitBtn'),async()=>{const r=await rpc('sp_submit',{p_id:s.student_id,p_code:code,p_nickname:nick,p_phone:phone,p_photo:photoData});if(selected!==s)return;if(!r?.submitted)throw Error('SUBMIT_FAILED');photoData='';$('submitForm').reset();$('preview').removeAttribute('src');$('preview').hidden=true;$('uploadHint').hidden=false;showStudent({...s,submitted:true});msg('studentMsg',r.already?'ข้อมูลนี้ถูกส่งแล้ว':'บันทึกข้อมูลสำเร็จ','success');},studentError);};
function clearReport(){clearPrintReport();activeRoom='';reportGeneration++;photoCache.clear();filtered=[];$('reportBody').replaceChildren();$('reportResults').hidden=true;$('reportPlaceholder').hidden=false;$('statusFilter').value='';$('searchFilter').value='';$('photoProgress').textContent='';$('showReportBtn').disabled=!isAdmin||!$('roomFilter').value;updateStats(roster);}
function setAdmin(on){adminSessionGeneration++;isAdmin=on;$('dashboard').hidden=!on;$('loginCard').hidden=on;if(!on){if($('manageStudentDialog').open)$('manageStudentDialog').close();managedStudent=null;refreshGeneration++;roster=[];$('roomFilter').replaceChildren(new Option('— เลือกห้องเรียน —',''));clearReport();$('adminPhoto').removeAttribute('src');currentPhoto=null;if($('photoDialog').open)$('photoDialog').close();}}
$('loginForm').onsubmit=e=>{e.preventDefault();busy($('loginBtn'),async()=>{if(!db)throw Error('ยังไม่ได้ตั้งค่า Supabase');const password=$('password').value;$('password').value='';const {error}=await db.auth.signInWithPassword({email:cfg.adminEmail,password});if(error){const code=error.code||'';const explanations={invalid_credentials:'อีเมลบัญชีผู้ดูแลหรือรหัสผ่านไม่ตรงกับ Supabase',email_not_confirmed:'บัญชีผู้ดูแลยังไม่ได้ยืนยัน (ให้สร้างด้วย Auto Confirm User)',email_provider_disabled:'ยังไม่ได้เปิด Email provider ใน Supabase',over_request_rate_limit:'ลองเข้าสู่ระบบบ่อยเกินไป กรุณารอสักครู่',user_banned:'บัญชีผู้ดูแลถูกระงับ',unexpected_failure:'Supabase พบข้อผิดพลาดภายใน'};throw Error((explanations[code]||error.message||'ไม่สามารถเข้าสู่ระบบได้')+' ['+(code||error.status||'AUTH_ERROR')+']');}try{await rpc('sp_admin_check');}catch(e){await db.auth.signOut();throw e;}setAdmin(true);msg('adminMsg');await refresh();},adminError);};
$('logoutBtn').onclick=()=>busy($('logoutBtn'),async()=>{setAdmin(false);await db.auth.signOut();msg('adminMsg');},adminError);
async function refresh(){const gen=++refreshGeneration;const data=await allRows('sp_admin_report');if(!isAdmin||gen!==refreshGeneration)return;roster=data;const old=$('roomFilter').value,rooms=[...new Set(roster.map(x=>x.room))].sort((a,b)=>a.localeCompare(b,'th',{numeric:true}));$('roomFilter').replaceChildren(new Option('— เลือกห้องเรียน —',''),...rooms.map(r=>new Option(r,r)));$('roomFilter').value=rooms.includes(old)?old:'';$('showReportBtn').disabled=!$('roomFilter').value;reportGeneration++;photoCache.clear();if(activeRoom&&rooms.includes(activeRoom)&&activeRoom===$('roomFilter').value)render();else clearReport();}
$('refreshBtn').onclick=()=>busy($('refreshBtn'),refresh,adminError);
function updateStats(group){const sent=group.filter(r=>r.submitted_at).length,pct=group.length?Math.round(sent/group.length*100):0;$('overviewTitle').textContent=activeRoom?'ภาพรวมการส่งข้อมูล • ห้อง '+activeRoom:'ภาพรวมการส่งข้อมูลทุกห้อง';$('total').textContent=group.length;$('sent').textContent=sent;$('pending').textContent=group.length-sent;$('percent').textContent=pct+'%';$('progressBar').style.width=pct+'%';}
$('roomFilter').addEventListener('change',clearReport);
$('showReportBtn').onclick=()=>{if(!isAdmin||!$('roomFilter').value)return;activeRoom=$('roomFilter').value;$('reportResults').hidden=false;$('reportPlaceholder').hidden=true;$('reportTitle').textContent='รายงานนักเรียน • ห้อง '+activeRoom;render();};
function status(r){return r.submitted_at?'ส่งแล้ว':'ยังไม่ส่ง';}
function date(v){return v?new Date(v).toLocaleString('th-TH',{timeZone:'Asia/Bangkok',dateStyle:'short',timeStyle:'short'}):'—';}
function cell(tr,value){const td=document.createElement('td');td.textContent=value??'—';tr.append(td);return td;}
function action(text,handler,extra=''){const b=document.createElement('button');b.type='button';b.className='secondary '+extra;b.textContent=text;b.onclick=handler;return b;}
function render(){if(!isAdmin||!activeRoom)return;const generation=++reportGeneration,st=$('statusFilter').value,q=$('searchFilter').value.trim().toLowerCase();const group=roster.filter(r=>r.room===activeRoom);updateStats(group);filtered=group.filter(r=>(!st||(st==='sent')===!!r.submitted_at)&&(!q||(r.student_id+' '+r.full_name+' '+(r.nickname||'')).toLowerCase().includes(q)));$('reportCount').textContent='แสดง '+filtered.length+' จาก '+group.length+' คน';const frag=document.createDocumentFragment(),jobs=[];for(const r of filtered){const tr=document.createElement('tr');const pic=cell(tr,'');pic.className='photo-cell';const holder=document.createElement(r.submitted_at?'button':'span');holder.className='student-thumb';if(r.submitted_at){holder.type='button';holder.title='เปิดรูป '+r.full_name;holder.setAttribute('aria-label','เปิดรูป '+r.full_name);holder.onclick=()=>openPhoto(r);holder.textContent='กำลังโหลด';jobs.push({r,holder});}else{holder.textContent='—';holder.title='ยังไม่ส่งรูป';}pic.append(holder);for(const v of [r.seat_no,r.student_id])cell(tr,v);const nameCell=cell(tr,'');const nameWrap=document.createElement('div');nameWrap.className='student-name-actions';const nameText=document.createElement('span');nameText.textContent=r.full_name;const manageBtn=action('จัดการนักเรียน',()=>openManageStudent(r),'manage-student-btn noPrint');manageBtn.setAttribute('aria-label','จัดการนักเรียน '+r.full_name);nameWrap.append(nameText,manageBtn);nameCell.append(nameWrap);for(const v of [r.room,r.nickname,r.phone])cell(tr,v);const td=cell(tr,'');const badge=document.createElement('span');badge.className='pill'+(r.submitted_at?' done':'');badge.textContent=status(r);td.append(badge);cell(tr,date(r.submitted_at));const a=cell(tr,'');a.className='noPrint';if(r.submitted_at){a.append(action('ดูรูป',()=>openPhoto(r)),action('เปิดให้ส่งใหม่',()=>resetSubmission(r),'danger'));}else a.textContent='—';frag.append(tr);}if(!filtered.length){const tr=document.createElement('tr');const td=cell(tr,'ไม่พบข้อมูลนักเรียน');td.colSpan=10;frag.append(tr);}$('reportBody').replaceChildren(frag);loadReportPhotos(jobs,generation);}
async function loadReportPhotos(jobs,generation){let next=0,finished=0,failed=0;const valid=()=>isAdmin&&generation===reportGeneration;const progress=()=>{if(!valid())return;$('photoProgress').textContent=jobs.length?(finished===jobs.length?'โหลดรูปแล้ว '+(finished-failed)+'/'+jobs.length+(failed?' • โหลดไม่สำเร็จ '+failed+' รูป (กดดูรูปเพื่อลองใหม่)':''):'กำลังโหลดรูป '+finished+'/'+jobs.length):'ไม่มีรูปที่ส่ง';$('printBtn').disabled=finished<jobs.length;};progress();async function worker(){while(valid()&&next<jobs.length){const {r,holder}=jobs[next++];try{let data=photoCache.get(r.student_id);if(!data)data=await rpc('sp_admin_photo',{p_id:r.student_id});if(!valid())return;if(!data)throw Error('NO_PHOTO');const img=document.createElement('img');img.alt='รูป '+r.full_name;img.src='data:image/jpeg;base64,'+data;await img.decode();if(!valid())return;photoCache.set(r.student_id,data);holder.replaceChildren(img);}catch(e){if(!valid())return;failed++;holder.textContent='ดูรูป';holder.classList.add('photo-failed');}finished++;progress();}}await Promise.all(Array.from({length:Math.min(4,jobs.length)},worker));}
for(const id of ['statusFilter','searchFilter'])$(id).addEventListener('input',render);
async function openPhoto(r){try{const gen=reportGeneration;const data=photoCache.get(r.student_id)||await rpc('sp_admin_photo',{p_id:r.student_id});if(!isAdmin||gen!==reportGeneration)return;if(!data)throw Error('ไม่พบรูป');photoCache.set(r.student_id,data);currentPhoto={id:r.student_id,data};$('photoTitle').textContent=r.full_name;$('adminPhoto').src='data:image/jpeg;base64,'+data;$('photoDialog').showModal();}catch(e){adminError(e);}}
$('closePhoto').onclick=()=>$('photoDialog').close();$('photoDialog').onclose=()=>{currentPhoto=null;$('adminPhoto').removeAttribute('src');};
function download(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('downloadPhoto').onclick=()=>{if(!currentPhoto||!isAdmin)return;const b=Uint8Array.from(atob(currentPhoto.data),c=>c.charCodeAt(0));download(new Blob([b],{type:'image/jpeg'}),currentPhoto.id+'.jpg');};
async function resetSubmission(r){if(!confirm('ลบข้อมูลและรูปที่ส่งของ '+r.full_name+' เพื่อเปิดให้ส่งใหม่หรือไม่?'))return;try{await rpc('sp_admin_reset',{p_id:r.student_id});await refresh();msg('adminMsg','เปิดให้ส่งใหม่แล้ว','success');}catch(e){adminError(e);}}
// V2.2 — admin-only permanent student deletion, with explicit confirmation.
function openManageStudent(r){
  if(!isAdmin||deleteInProgress||!roster.some(x=>x.student_id===r.student_id))return;
  managedStudent=r;
  $('manageStudentName').textContent=r.full_name;
  $('manageStudentDetails').textContent='รหัส '+r.student_id+' • ห้อง '+r.room+' • '+status(r);
  msg('manageStudentMsg');
  $('manageStudentDialog').showModal();
  $('cancelManageStudent').focus();
}
function closeManageStudent(){if(!deleteInProgress)$('manageStudentDialog').close();}
$('closeManageStudent').onclick=closeManageStudent;
$('cancelManageStudent').onclick=closeManageStudent;
$('manageStudentDialog').addEventListener('cancel',e=>{if(deleteInProgress)e.preventDefault();});
$('manageStudentDialog').addEventListener('close',()=>{managedStudent=null;msg('manageStudentMsg');});
$('deleteStudentBtn').onclick=async()=>{
  if(!isAdmin||!managedStudent||deleteInProgress)return;
  const r=managedStudent,session=adminSessionGeneration;
  const valid=()=>isAdmin&&session===adminSessionGeneration;
  deleteInProgress=true;
  const buttons=['closeManageStudent','cancelManageStudent','deleteStudentBtn'];
  buttons.forEach(id=>$(id).disabled=true);
  $('deleteStudentBtn').textContent='กำลังลบ...';msg('manageStudentMsg');
  try{
    const removed=await rpc('sp_admin_delete_student',{p_id:r.student_id,p_room:r.room,p_name:r.full_name});
    if(!valid())return;
    if(removed!==true){msg('manageStudentMsg','ไม่พบข้อมูลเดิม หรือมีการเปลี่ยนชื่อ/ห้อง กรุณาปิดหน้าต่างและรีเฟรชรายชื่อก่อนลองใหม่','error');return;}
    // Drop stale local data immediately even if the subsequent refresh fails.
    refreshGeneration++;
    roster=roster.filter(x=>x.student_id!==r.student_id);
    photoCache.delete(r.student_id);
    clearPrintReport();
    if(selected?.student_id===r.student_id)resetStudent();
    $('manageStudentDialog').close();managedStudent=null;
    const room=r.room;
    if(!roster.some(x=>x.room===room)){
      for(const o of [...$('roomFilter').options])if(o.value===room)o.remove();
      if(activeRoom===room)clearReport();else if(activeRoom)render();else updateStats(roster);
    }else if(activeRoom)render();else updateStats(roster);
    try{await refresh();if(valid())msg('adminMsg','ลบนักเรียน '+r.full_name+' ออกจากระบบแล้ว','success');}
    catch(e){if(valid())msg('adminMsg','ลบนักเรียนแล้ว แต่โหลดรายชื่อใหม่ไม่สำเร็จ กรุณากดรีเฟรชรายชื่อ','error');}
  }catch(e){if(valid())msg('manageStudentMsg',e.message==='ADMIN_REQUIRED'?'บัญชีนี้ไม่มีสิทธิ์ลบนักเรียน':'ลบนักเรียนไม่สำเร็จ: '+e.message,'error');}
  finally{deleteInProgress=false;buttons.forEach(id=>$(id).disabled=false);$('deleteStudentBtn').textContent='ยืนยันลบนักเรียน';}
};
function csv(rows,name){const quote=v=>{let s=String(v??'');if(/^[\s]*[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};download(new Blob(['\ufeff'+rows.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),name);}
$('exportBtn').onclick=()=>{if(isAdmin&&activeRoom)csv([['เลขที่','เลขประจำตัว','ชื่อ-สกุล','ห้อง','ชื่อเล่น','เบอร์โทร','สถานะ','วันที่ส่ง'],...filtered.map(r=>[r.seat_no,r.student_id,r.full_name,r.room,r.nickname,r.phone,status(r),date(r.submitted_at)])],'student-report-'+activeRoom.replace(/[^\wก-๙-]/g,'_')+'.csv');};
// Dedicated print layout: 10 horizontal student rows per A4 portrait sheet.
function printElement(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
function clearPrintReport(){document.getElementById('printReport')?.remove();document.body.classList.remove('report-printing');}
function buildPrintReport(rows,room){
  clearPrintReport();
  const root=printElement('div','print-report');root.id='printReport';
  const pages=Math.max(1,Math.ceil(rows.length/10));
  const group=roster.filter(r=>r.room===room);
  const sent=group.filter(r=>r.submitted_at).length;
  for(let i=0;i<pages;i++){
    const page=printElement('section','print-sheet');
    const heading=printElement('div','print-sheet-heading');
    const left=printElement('div','print-heading-left');
    left.append(printElement('h1','','รายงานข้อมูลนักเรียน • ห้อง '+room),printElement('div','print-school',cfg.schoolName||'ระบบส่งข้อมูลนักเรียน'));
    const right=printElement('div','print-heading-right');
    right.append(printElement('strong','','หน้า '+(i+1)+' / '+pages),printElement('div','','แสดง '+rows.length+' คน จาก '+group.length+' คน'));
    heading.append(left,right);page.append(heading);
    page.append(printElement('div','print-summary','ทั้งห้อง '+group.length+' คน  •  ส่งแล้ว '+sent+' คน  •  ยังไม่ส่ง '+(group.length-sent)+' คน'));
    const list=printElement('div','print-list');
    for(const r of rows.slice(i*10,i*10+10)){
      const row=printElement('div','print-student');
      const picture=printElement('div','print-picture');
      const data=photoCache.get(r.student_id);
      if(r.submitted_at&&data){const img=printElement('img');img.alt='รูปนักเรียน';img.src='data:image/jpeg;base64,'+data;picture.append(img);img.addEventListener('error',()=>picture.replaceChildren(printElement('span','','โหลดรูปไม่สำเร็จ')),{once:true});}
      else picture.append(printElement('span','',r.submitted_at?'โหลดรูปไม่สำเร็จ':'ยังไม่ส่งรูป'));
      const details=printElement('div','print-details');
      details.append(printElement('div','print-name',r.full_name||'—'),printElement('div','print-meta','เลขที่ '+(r.seat_no??'—')+'  •  รหัส '+r.student_id+'  •  ห้อง '+r.room),printElement('div','print-meta','ชื่อเล่น: '+(r.nickname||'—')+'  •  โทร: '+(r.phone||'—')));
      const state=printElement('div','print-state');
      state.append(printElement('strong','print-state-label'+(r.submitted_at?' print-done':''),status(r)),printElement('div','print-date',r.submitted_at?'วันที่ส่ง '+date(r.submitted_at):'—'));
      row.append(picture,details,state);list.append(row);
    }
    if(!rows.length)list.append(printElement('div','print-empty','ไม่พบข้อมูลนักเรียนตามตัวกรองที่เลือก'));
    page.append(list,printElement('div','print-sheet-footer','Student Profile • รายงานสำหรับผู้ดูแลระบบ | ข้อมูลส่วนบุคคล'));
    root.append(page);
  }
  document.body.append(root);document.body.classList.add('report-printing');return root;
}
$('printBtn').onclick=async()=>{
  if(!isAdmin||!activeRoom||$('printBtn').disabled)return;
  const generation=reportGeneration,room=activeRoom;
  $('printBtn').disabled=true;
  try{
    const root=buildPrintReport([...filtered],room);
    await Promise.all([...root.querySelectorAll('img')].map(img=>img.decode().catch(()=>{})));
    if(!isAdmin||generation!==reportGeneration||room!==activeRoom){clearPrintReport();return;}
    window.print();
  }catch(e){clearPrintReport();adminError(e);}
  finally{if(generation===reportGeneration)$('printBtn').disabled=false;}
};
window.addEventListener('afterprint',clearPrintReport);

$('templateBtn').onclick=()=>csv([['student_id','full_name','room','seat_no'],['12345','เด็กชายตัวอย่าง ทดสอบ','401','1'],['12346','เด็กหญิงตัวอย่าง ทดสอบ','401','2']],'student-template.csv');
$('codesBtn').onclick=()=>busy($('codesBtn'),async()=>{if(!isAdmin)return;const rows=await allRows('sp_admin_codes');if(!isAdmin)return;const room=$('roomFilter').value;csv([['student_id','full_name','room','seat_no','access_code'],...rows.filter(r=>!room||r.room===room).map(r=>[r.student_id,r.full_name,r.room,r.seat_no,r.access_code])],'PRIVATE-student-codes.csv');},adminError);
function parseCSV(text){text=text.replace(/^\ufeff/,'');let rows=[],row=[],field='',quoted=false;for(let i=0;i<text.length;i++){let c=text[i];if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else quoted=false;}else field+=c;}else if(c==='"'&&field===''){quoted=true;}else if(c===','){row.push(field);field='';}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);rows.push(row);row=[];field='';}else field+=c;}if(quoted)throw Error('ไฟล์ CSV มีเครื่องหมายคำพูดไม่ครบ');if(field||row.length){row.push(field);rows.push(row);}return rows.filter(r=>r.some(x=>x.trim()));}
$('importBtn').onclick=()=>busy($('importBtn'),async()=>{if(!isAdmin)return;const f=$('csvFile').files[0];if(!f)throw Error('กรุณาเลือกไฟล์ CSV');if(f.size>2*1024*1024)throw Error('ไฟล์ใหญ่เกิน 2 MB');const rows=parseCSV(await f.text()),header=(rows.shift()||[]).map(x=>x.trim().toLowerCase());const ix=k=>header.indexOf(k);if(['student_id','full_name','room'].some(k=>ix(k)<0))throw Error('หัวตารางต้องมี student_id, full_name, room');const seen=new Set();const data=rows.map((r,i)=>{const get=k=>(r[ix(k)]||'').trim();const student_id=get('student_id'),full_name=get('full_name'),room=get('room'),seat=get('seat_no');if(!/^\d{1,20}$/.test(student_id)||!full_name||full_name.length>200||!room||room.length>40||(seat&&(!/^\d{1,3}$/.test(seat)||+seat<1))||seen.has(student_id))throw Error('ข้อมูลไม่ถูกต้องหรือรหัสซ้ำ แถว '+(i+2));seen.add(student_id);return {student_id,full_name,room,seat_no:seat?+seat:null};});if(!data.length||data.length>5000)throw Error('นำเข้าได้ 1–5,000 รายชื่อต่อไฟล์');if(!confirm('นำเข้า/ปรับปรุงรายชื่อ '+data.length+' คน?'))return;const n=await rpc('sp_admin_import',{p_rows:data});$('csvFile').value='';await refresh();msg('adminMsg','นำเข้ารายชื่อสำเร็จ '+n+' คน','success');},adminError);
init();
