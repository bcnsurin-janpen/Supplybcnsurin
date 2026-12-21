/* ระบบทะเบียนครุภัณฑ์ (ออนไลน์) — วิทยาลัยพยาบาลบรมราชชนนี สุรินทร์
   ข้อมูลอยู่ที่ Supabase (ตาราง ast_*) · ไม่มีชื่อบุคคลฝังในหน้าเว็บ (repo สาธารณะ) */
'use strict';
const C=CORE;
const {money,num,intc,dTH,fyOf,curFY,todayISO,STATUS,CATS}=C;
const $=(s,r)=>(r||document).querySelector(s);
const $$=(s,r)=>[...(r||document).querySelectorAll(s)];
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid=()=>(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2));
function toast(t,ms){ const el=$('#toast'); el.textContent=t; el.style.display='block'; clearTimeout(el._t); el._t=setTimeout(()=>el.style.display='none',ms||3500); }

const APP={sb:null,me:'',role:'',canNum:false,started:false,tab:'home',lastSync:null};
const ASSETS=new Map();            // id -> {id,code,data,version}
const KV={settings:{},counter:{},insp:{},disp:{},ref:{},procdoc:{}};
const KVV={};                      // kind/id -> version
let REPAIRS=new Map();             // เลขครุภัณฑ์ -> [{date,item,amount,note,src}]
let FIXREQ=new Map();              // เลขครุภัณฑ์ -> [{no,date,item,cause,status,reason,completed}] จากระบบแจ้งซ่อมออนไลน์ (/fix/)
let REPCUSTOM=[];                  // ครุภัณฑ์ที่ระบบทะเบียนคุมการแจ้งซ่อมเพิ่มเอง (ยังไม่อยู่ในทะเบียนนี้)
let REPFLAG=new Map();             // เลขครุภัณฑ์ -> {nofix:'ข้อความ'} ช่างเห็นว่าซ่อมไม่ได้/แทงชำรุด
let PEOPLE=[];                     // [[ชื่อ,ตำแหน่ง]]

/* ตารางที่ 1 การกำหนดอายุการใช้งานและอัตราค่าเสื่อมราคาสินทรัพย์ถาวร สถาบันพระบรมราชชนก
   (บันทึก สธ 1101/2425 ลว. 31 ส.ค. 2564) — ประเภทที่แยก 2 แบบ ไม่มีค่าเริ่มต้น ให้เลือกตามชนิด */
const PI_LIFE_REF='สถาบันพระบรมราชชนก ที่ สธ 1101/2425 ลว. 31 ส.ค. 2564';
const PI_LIFE={'คอมพิวเตอร์':3,'สำนักงาน':3,'ไฟฟ้าและวิทยุ':5,'วิทยาศาสตร์และการแพทย์':5,'งานบ้านงานครัว':3,'ก่อสร้าง':null,'การเกษตร':null,'โฆษณาและเผยแพร่':5,'การศึกษา':3,'ยานพาหนะและขนส่ง':5,'ดนตรี':5,'โรงงาน':null,'กีฬา':5,'สนาม':2,'สำรวจ':8,'อื่น ๆ':5};
const PI_LIFE_NOTE={'ไฟฟ้าและวิทยุ':'ทั่วไป 5 ปี · เครื่องกำเนิดไฟฟ้า 15 ปี','ก่อสร้าง':'เครื่องมือและอุปกรณ์ 2 ปี · เครื่องจักรกล 5 ปี','การเกษตร':'เครื่องมือและอุปกรณ์ 2 ปี · เครื่องจักรกล 5 ปี','โรงงาน':'เครื่องมือและอุปกรณ์ 2 ปี · เครื่องจักรกล 5 ปี'};
function piLifeOk(a){ const v=PI_LIFE[a.cat]; if(v==null) return true; if(a.cat==='ไฟฟ้าและวิทยุ'&&num(a.life)===15) return true; return num(a.life)===v; }
const DEF_SETTINGS={ allPhotosDrive:true,
  org:'วิทยาลัยพยาบาลบรมราชชนนี สุรินทร์', dept:'ส่วนพัสดุและทรัพย์สิน',
  govUnit:'งานบริหารและยุทธศาสตร์ หน่วยบริหารทั่วไป ส่วนพัสดุและทรัพย์สิน', phone:'๔๑๐๖', docPrefix:'สธ ๑๑๐๓.๒๕.๐๑.๐๑/',
  buildings:['อาคาร 1','อาคาร 2','อาคาร 3','อาคาร 4','บ้านพักผู้อำนวยการ'],
  floors:{'อาคาร 1':3,'อาคาร 2':5,'อาคาร 3':3,'อาคาร 4':10},
  sections:[], funds:['เงินงบประมาณ','เงินนอกงบประมาณ','เงินบำรุงการศึกษา','เงินรายได้สถานศึกษา','เงินรายได้สถาบันพระบรมราชชนก','เงินทุนฯ','เงินบริจาค / เงินช่วยเหลือ','อื่น ๆ'],
  methods:['ตกลงราคา','สอบราคา','ประกวดราคา','วิธีพิเศษ','รับบริจาค','เฉพาะเจาะจง','คัดเลือก','ประกาศเชิญชวนทั่วไป (e-bidding)','e-market','รับโอน','อื่น ๆ'],
  cats:CATS.map(n=>({name:n,life:PI_LIFE[n]??null})), thresholds:C.DEF_THRESH,
  driveUrl:'', headOfficer:{name:'',pos:'หัวหน้าเจ้าหน้าที่'}, deputy:{name:'',pos:'รองผู้อำนวยการด้านบริหารและยุทธศาสตร์'},
  director:{name:'',pos:'ผู้อำนวยการวิทยาลัยพยาบาลบรมราชชนนี สุรินทร์',pos2:'ปฏิบัติราชการแทนอธิการบดีสถาบันพระบรมราชชนก'},
  delegation:'คำสั่งสถาบันพระบรมราชชนก ที่ ๖๒๔/๒๕๖๖ ลงวันที่ ๗ มีนาคม พ.ศ. ๒๕๖๖ เรื่อง มอบอำนาจการดำเนินการในเรื่องต่าง ๆ ให้ผู้อำนวยการวิทยาลัย ปฏิบัติราชการแทนอธิการบดีสถาบันพระบรมราชชนก ข้อ ๒ (๒.๑๙) การบริหารพัสดุ ตามกฎหมายว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ',
  labelSize:'M', photoMaxKB:50, repWarnCount:3, repWarnPct:50
};
const S=()=>Object.assign({},DEF_SETTINGS,KV.settings.main||{});

/* ======================= เข้าสู่ระบบ ======================= */
const DEF_PW='123456789';
function gate(html){ let el=$('#gate'); if(!el){ el=document.createElement('div'); el.id='gate'; document.body.appendChild(el); }
  el.innerHTML=`<div class="ov" style="z-index:200;background:#eef2f4"><div class="modal" style="max-width:440px;margin-top:8vh"><div class="mh"><h2>ระบบทะเบียนครุภัณฑ์</h2></div><div class="mb">${html}</div></div></div>`;
  $$('input[type=password]',el).forEach(addEye); }
function closeGate(){ const el=$('#gate'); if(el) el.remove(); }
function addEye(inp){ if(inp.dataset.eye) return; inp.dataset.eye=1; const b=document.createElement('button'); b.type='button'; b.className='b sm'; b.textContent='👁'; b.title='แสดง/ซ่อนรหัสผ่าน'; b.style.marginLeft='6px'; b.onclick=()=>{ inp.type=inp.type==='password'?'text':'password'; }; inp.style.width='calc(100% - 52px)'; inp.after(b); }
function loginView(msg){
  gate(`<p class="small muted" style="margin-top:0">สำหรับเจ้าหน้าที่ส่วนพัสดุและทรัพย์สินเท่านั้น · เข้าระบบด้วยอีเมลองค์กร</p>
    <label class="f">อีเมลองค์กร<input type="email" id="gEmail" autocomplete="username" placeholder="ชื่อ@bcnsurin.ac.th"></label>
    <label class="f" style="margin-top:8px">รหัสผ่าน<span><input type="password" id="gPw" autocomplete="current-password"></span></label>
    <div class="small err" id="gMsg" style="min-height:1.4em;margin-top:6px"></div>
    <div class="row"><button class="b p" id="gLogin">เข้าสู่ระบบ</button><span style="margin-left:auto"></span><a href="#" class="small" id="gForgot">ลืมรหัสผ่าน</a></div>`);
  if(msg) $('#gMsg').textContent=msg;
  const go=async()=>{ const email=$('#gEmail').value.trim().toLowerCase(), pw=$('#gPw').value; $('#gMsg').textContent='';
    if(!email||!pw){ $('#gMsg').textContent='กรอกอีเมลและรหัสผ่าน'; return; }
    $('#gLogin').disabled=true; const {error}=await APP.sb.auth.signInWithPassword({email,password:pw}); $('#gLogin').disabled=false;
    if(error){ $('#gMsg').textContent=/Invalid login/i.test(error.message)?'อีเมลหรือรหัสผ่านไม่ถูกต้อง':'เข้าสู่ระบบไม่สำเร็จ: '+error.message; return; }
    if(pw===DEF_PW){ try{ sessionStorage.setItem('mustChangePw','1'); }catch(e){} }
    afterLogin(); };
  $('#gLogin').onclick=go; $('#gPw').onkeydown=e=>{ if(e.key==='Enter') go(); };
  $('#gForgot').onclick=async e=>{ e.preventDefault(); const email=$('#gEmail').value.trim().toLowerCase(); const m=$('#gMsg');
    if(!email){ m.textContent='พิมพ์อีเมลองค์กรก่อน แล้วกด "ลืมรหัสผ่าน"'; return; }
    const {error}=await APP.sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});
    m.style.color=error?'':'#1f7a3f'; m.textContent=error?'ส่งลิงก์ไม่สำเร็จ: '+error.message:'ถ้าอีเมลนี้มีบัญชีในระบบ จะได้รับลิงก์ตั้งรหัสใหม่ทางอีเมลองค์กร (ตรวจกล่องจดหมายขยะด้วย)'; };
}
function pwView(forced,recovery){
  gate(`<h3 style="margin-top:0">${recovery?'ตั้งรหัสผ่านใหม่':forced?'กรุณาเปลี่ยนรหัสผ่านตั้งต้นก่อนใช้งาน':'เปลี่ยนรหัสผ่าน'}</h3>
    ${forced||recovery?'':`<label class="f">รหัสผ่านปัจจุบัน<span><input type="password" id="pCur"></span></label>`}
    <label class="f" style="margin-top:8px">รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)<span><input type="password" id="pNew" autocomplete="new-password"></span></label>
    <label class="f" style="margin-top:8px">ยืนยันรหัสผ่านใหม่<span><input type="password" id="pNew2" autocomplete="new-password"></span></label>
    <div class="small err" id="pMsg" style="min-height:1.4em;margin-top:6px"></div>
    <div class="row"><button class="b p" id="pSave">บันทึกรหัสผ่านใหม่</button><span style="margin-left:auto"></span>${forced||recovery?'<button class="b" id="pOut">ออกจากระบบ</button>':'<button class="b" id="pCancel">ยกเลิก</button>'}</div>`);
  if($('#pOut')) $('#pOut').onclick=logout; if($('#pCancel')) $('#pCancel').onclick=closeGate;
  $('#pSave').onclick=async()=>{ const n=$('#pNew').value,n2=$('#pNew2').value,msg=t=>$('#pMsg').textContent=t;
    if(n.length<8) return msg('รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัว'); if(n===DEF_PW) return msg('ห้ามใช้รหัสตั้งต้น'); if(n!==n2) return msg('ยืนยันรหัสผ่านไม่ตรงกัน');
    if($('#pCur')){ const cur=$('#pCur').value; if(cur===n) return msg('รหัสใหม่ต้องไม่ซ้ำรหัสเดิม'); const {error}=await APP.sb.auth.signInWithPassword({email:APP.me,password:cur}); if(error) return msg('รหัสผ่านปัจจุบันไม่ถูกต้อง'); }
    const {error}=await APP.sb.auth.updateUser({password:n}); if(error) return msg(/different from the old/i.test(error.message)?'รหัสใหม่ต้องไม่ซ้ำรหัสเดิม':'เปลี่ยนรหัสไม่สำเร็จ: '+error.message);
    try{ sessionStorage.removeItem('mustChangePw'); }catch(e){} closeGate(); toast('เปลี่ยนรหัสผ่านแล้ว'); if(!APP.started) afterLogin(); };
}
function privacyView(){
  gate(`<h3 style="margin-top:0">ประกาศความเป็นส่วนตัว (ย่อ)</h3><div class="small" style="line-height:1.7">
    ระบบนี้เก็บข้อมูลส่วนบุคคลเท่าที่จำเป็นต่องานทะเบียนครุภัณฑ์ ได้แก่ ชื่อ-สกุลและตำแหน่งของบุคลากรผู้รับผิดชอบครุภัณฑ์ กรรมการตรวจสอบพัสดุ และผู้ลงนามในเอกสาร ชื่อผู้ขาย/ผู้บริจาค และอีเมลองค์กรของเจ้าหน้าที่ผู้บันทึก
    เพื่อปฏิบัติภารกิจของรัฐและหน้าที่ตามกฎหมายว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ (พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล ม.24(4) และ (6))
    ข้อมูลเก็บที่ Supabase (ศูนย์ข้อมูลสิงคโปร์) หน้าเว็บให้บริการโดย Vercel รูปครุภัณฑ์และเอกสารจัดซื้อบางส่วนเก็บใน Google Drive ของวิทยาลัย เข้าถึงได้เฉพาะเจ้าหน้าที่ส่วนพัสดุและทรัพย์สินที่ได้รับสิทธิ์
    ทะเบียนครุภัณฑ์เก็บตลอดอายุครุภัณฑ์และตามระยะเวลาที่ระเบียบกำหนด · <b>ห้ามถ่ายรูปครุภัณฑ์ให้ติดใบหน้าบุคคล</b> · ผู้มีข้อมูลขอเข้าถึง แก้ไข หรือคัดค้านได้ที่ส่วนพัสดุและทรัพย์สิน</div>
    <div class="row" style="margin-top:12px"><button class="b p" id="pvOk">รับทราบ</button></div>`);
  $('#pvOk').onclick=()=>{ try{ localStorage.setItem('astPrivacyAck:'+APP.me,'1'); }catch(e){} closeGate(); afterLogin(); };
}
async function afterLogin(){
  const {data:{user}}=await APP.sb.auth.getUser(); if(!user) return loginView(); APP.me=(user.email||'').toLowerCase();
  let must=false; try{ must=sessionStorage.getItem('mustChangePw')==='1'; }catch(e){} if(must) return pwView(true);
  const r=await APP.sb.rpc('ast_me'); if(r.error||!r.data){ await APP.sb.auth.signOut(); return loginView(r.error?'ตรวจสิทธิ์ไม่ได้ ('+r.error.message+')':'บัญชี '+APP.me+' ยังไม่ได้รับสิทธิ์ใช้ระบบนี้ ติดต่อผู้ดูแลระบบ'); }
  APP.role=r.data.role; APP.canNum=!!r.data.can_number;
  let ack=false; try{ ack=localStorage.getItem('astPrivacyAck:'+APP.me)==='1'; }catch(e){} if(!ack) return privacyView();
  gate('<p>กำลังโหลดทะเบียนครุภัณฑ์…</p><div class="small muted" id="ldMsg"></div>');
  try{ await loadAll(m=>{ const el=$('#ldMsg'); if(el) el.textContent=m; }); }catch(e){ return loginView('โหลดข้อมูลไม่ได้ ('+(e.message||e)+')'); }
  closeGate(); APP.started=true; whoBox(); buildNav();
  const q=new URLSearchParams(location.search).get('a'); if(q){ APP.tab='list'; render(); openByScan(q); } else render();
  clearInterval(APP.pollT); APP.pollT=setInterval(poll,30000);
}
function whoBox(){ $('#cloudBox').innerHTML=`<span>${E(APP.me.split('@')[0])} (${APP.role==='admin'?'ผู้ดูแลสูงสุด':'เจ้าหน้าที่'})</span><span id="syncSt" class="small"></span><button class="b sm" id="cPw">เปลี่ยนรหัสผ่าน</button><button class="b sm" id="cOut">ออกจากระบบ</button>`;
  $('#cPw').onclick=()=>pwView(false); $('#cOut').onclick=logout; }
async function logout(){ clearInterval(APP.pollT); await APP.sb.auth.signOut(); APP.started=false; ASSETS.clear(); $('#main').innerHTML=''; $('#nav').innerHTML=''; $('#cloudBox').innerHTML=''; loginView(); }

/* ======================= โหลด/บันทึกข้อมูล ======================= */
async function loadAll(prog){
  ASSETS.clear(); let from=0; const step=1000;
  for(;;){ const {data,error}=await APP.sb.from('ast_assets').select('id,code,data,version,updated_at').order('id').range(from,from+step-1);
    if(error) throw error; data.forEach(r=>ASSETS.set(r.id,r)); prog&&prog(`ครุภัณฑ์ ${intc(ASSETS.size)} รายการ`); if(data.length<step) break; from+=step; }
  const k=await APP.sb.from('ast_kv').select('kind,id,data,version'); if(k.error) throw k.error;
  Object.keys(KV).forEach(x=>KV[x]={}); k.data.forEach(r=>{ (KV[r.kind]=KV[r.kind]||{})[r.id]=r.data; KVV[r.kind+'/'+r.id]=r.version; });
  APP.lastSync=new Date().toISOString();
  await loadRepairs(); await loadPeople();
}
async function loadRepairs(){
  REPAIRS=new Map(); REPFLAG=new Map(); REPCUSTOM=[];
  try{ const {data,error}=await APP.sb.from('repair_state').select('data').eq('id','main').maybeSingle(); if(error||!data||!data.data) return;
    REPCUSTOM=(data.data.customAssets||[]).filter(c=>c&&(c.code||c.name));
    (data.data.repairs||[]).forEach(r=>{ if(!r.assetNo||r.status==='cancelled') return;
      const amount=(r.parts||[]).reduce((s,p)=>s+Math.round(num(p.qty)*num(p.price)*100)/100,0);
      const items=(r.parts||[]).map(p=>p.name).filter(Boolean).join(', ');
      const it={date:r.doneDate||r.receiveDate||'',item:[r.fix||r.symptom||'',items].filter(Boolean).join(' — '),amount,note:'ระบบแจ้งซ่อม'+(r.regNo?' เลขรับ '+r.regNo:''),src:'repair'};
      const k=C.norm(r.assetNo); if(!REPAIRS.has(k)) REPAIRS.set(k,[]); REPAIRS.get(k).push(it);
      if(r.techVerdict==='nofix'&&(r.techCase==='dispose'||r.techCase==='replace')) REPFLAG.set(k,{nofix:'ระบบทะเบียนคุมการแจ้งซ่อม'+(r.regNo?' เลขรับ '+r.regNo:'')+': ช่างเห็นว่าซ่อมไม่ได้ ควรแทงชำรุด',date:it.date}); });
  }catch(e){}
  await loadFixHistory();
}
const FIX_ST={new:'รอส่วนกลางมอบหมาย',assigned:'มอบหมายแล้ว',writer_sent:'ส่งซ่อมแล้ว',tech_received:'ช่างรับเรื่องแล้ว',tech_inspected:'ช่างตรวจสอบแล้ว',tech_done:'ส่งพัสดุแล้ว',warehouse_in_progress:'พัสดุดำเนินการ',tech_final_repair:'ช่างซ่อมขั้นสุดท้าย',completed:'เสร็จสิ้น'};
async function loadFixHistory(){
  FIXREQ=new Map();
  try{ const {data,error}=await APP.sb.rpc('ast_fix_history'); if(error||!Array.isArray(data)) return;
    data.forEach(x=>{ const k=C.norm(x.assetNo); if(!k) return; if(!FIXREQ.has(k)) FIXREQ.set(k,[]); FIXREQ.get(k).push(x);
      if(/แทงชำรุด/.test(x.reason||'')) REPFLAG.set(k,{nofix:'ระบบแจ้งซ่อมออนไลน์ เลข '+x.no+': ช่างส่งพัสดุเงื่อนไข "'+x.reason+'"',date:x.date}); });
  }catch(e){}
}
function fixReqOf(a){ return FIXREQ.get(C.norm(a.code))||[]; }
/* ======================= ตรวจทาน (เจ้าหน้าที่ลง → ผู้ดูแลสูงสุดตรวจ) =======================
   data.review = {st:'pending'|'returned'|'ok', sub, subAt, by, at, note, changes:[{f,t,from,to}]}
   ไม่มี review = ตรวจแล้ว (รายการเดิมทั้งหมด) · บังคับซ้ำที่ฐานข้อมูล (SQL 22) */
const REVIEW_KEYS=[['code','เลข'],['name','ชื่อ'],['cat','ประเภท'],['qty','จำนวน'],['price','ราคา'],['acq','วันที่ได้มา'],['life','อายุการใช้งาน'],['poNo','เลขที่ใบสั่ง/สัญญา'],['vendor','ผู้ขาย'],['funds','ประเภทเงิน'],['methods','วิธีการได้มา']];
function rvNorm(v){ if(Array.isArray(v)) return [...v].map(x=>String(x).trim()).filter(Boolean).sort().join('|'); if(v==null) return ''; const t=String(v).trim(); return /^-?\d+(\.\d+)?$/.test(t)?String(Number(t)):t; }
function rvVal(o,k){ let v=o?o[k]:''; if(k==='funds'&&!(Array.isArray(v)&&v.length)) v=o&&o.fund?[o.fund]:[]; if(k==='methods'&&!(Array.isArray(v)&&v.length)) v=o&&o.method?[o.method]:[]; if(k==='qty'&&(v===''||v==null)) v=1; if(k==='price'&&(v===''||v==null)) v=0; return rvNorm(v); }
function rvShow(v){ return Array.isArray(v)?v.join(', '):(v==null?'':String(v)); }
function rvSt(a){ return (a&&a.review&&a.review.st)||'ok'; }
function rvTag(a){ const st=rvSt(a); return st==='pending'?'<span class="tag warn">รอตรวจ</span>':st==='returned'?'<span class="tag bad">ส่งกลับให้แก้</span>':''; }
function applyReview(id,old,n){
  const now=new Date().toISOString();
  if(APP.role==='admin'){ if(!id) n.review={st:'ok',sub:APP.me,subAt:now,by:APP.me,at:now,self:true}; return; }
  const prev=old&&old.review||null;
  if(!id){ n.review={st:'pending',sub:APP.me,subAt:now,changes:[]}; addHist(n,'review','ส่งตรวจ (ลงทะเบียนใหม่)'); return; }
  const ch=REVIEW_KEYS.filter(([k])=>rvVal(old,k)!==rvVal(n,k)).map(([k,t])=>({f:k,t,from:rvShow(old[k]),to:rvShow(n[k])}));
  const st=rvSt(old);
  if(st==='ok'&&!ch.length) return;
  const base=st==='ok'?[]:((prev&&prev.changes)||[]);
  const merged=base.slice(); ch.forEach(c=>{ const i=merged.findIndex(x=>x.f===c.f); if(i>=0) merged[i]=Object.assign({},merged[i],{to:c.to}); else merged.push(c); });
  n.review={st:'pending',sub:APP.me,subAt:now,changes:merged.filter(c=>rvNorm(c.from)!==rvNorm(c.to)||(prev&&prev.st!=='ok'&&!prev.changes))};
  if(st!=='pending') addHist(n,'review',st==='returned'?'แก้ไขแล้ว ส่งตรวจอีกครั้ง':'แก้ช่องสำคัญ ส่งตรวจ: '+ch.map(c=>c.t).join(', '));
}
function reviewBox(a,id){
  const r=a.review; if(!id||!r||r.st==='ok') return '';
  const who=E((r.sub||'').split('@')[0]), when=r.subAt?E(dTH(r.subAt.slice(0,10))):'';
  const chg=(r.changes||[]).length?`<table class="t" style="margin:6px 0;max-width:760px"><thead><tr><th>ช่อง</th><th>ค่าเดิม (ที่ตรวจแล้ว)</th><th>ค่าใหม่</th></tr></thead><tbody>${r.changes.map(c=>`<tr><td>${E(c.t)}</td><td>${E(c.from)||'<span class="muted">—</span>'}</td><td><b>${E(c.to)||'—'}</b></td></tr>`).join('')}</tbody></table>`:'<div class="small">ลงทะเบียนใหม่ — ตรวจทุกช่อง</div>';
  const chk=`<div class="small muted">ตรวจ: เลขไม่ซ้ำและถูกรูปแบบ · ชื่อ/ประเภทถูกต้อง · ราคาและวันที่ตรงใบสั่ง/ใบส่งของ · อายุตามตารางสถาบัน · ผู้ขาย ประเภทเงิน วิธีการได้มา · รูปและสำเนาเอกสาร</div>`;
  return `<div class="card" style="border:2px solid ${r.st==='returned'?'#e6b4b6':'#f0c36d'};background:${r.st==='returned'?'#fdf2f2':'#fffaf0'};margin-bottom:10px">
    <b>${r.st==='returned'?'ส่งกลับให้แก้':'รอตรวจ'}</b> <span class="small muted">ส่งโดย ${who} ${when}</span>
    ${r.st==='returned'&&r.note?`<div style="margin-top:4px">เหตุผล: <b>${E(r.note)}</b> <span class="small muted">(${E((r.by||'').split('@')[0])})</span></div><div class="small">แก้ไขแล้วกด "บันทึก" ระบบส่งตรวจอีกครั้ง</div>`:''}
    ${chg}${APP.role==='admin'&&r.st==='pending'?chk+`<div class="row" style="margin-top:6px"><button class="b p" id="rvOk">✓ ตรวจแล้ว ถูกต้อง</button><button class="b d" id="rvBack">ส่งกลับให้แก้…</button><span class="small muted">ถ้าแก้ข้อมูลในหน้านี้ ให้กด "บันทึก" ก่อนกดตรวจ</span></div>`:''}</div>`;
}
/* คำเตือนจากการซ่อม: ช่างเห็นว่าซ่อมไม่ได้ / ซ่อมบ่อย / ค่าซ่อมสูง — เตือนเท่านั้น ไม่เปลี่ยนสถานะเอง */
function repairWarns(a){
  if(!a||!a.code||C.OUT_STATUS[a.status]||['broken','deteriorated','unneeded','disposing'].includes(a.status)) return [];
  const st=S(), w=[], k=C.norm(a.code), f=REPFLAG.get(k); if(f) w.push({t:'ช่างเห็นว่าซ่อมไม่ได้',d:f.nofix});
  const since=new Date(Date.now()-365*86400000).toISOString().slice(0,10);
  const nFix=fixReqOf(a).filter(x=>String(x.date||'')>=since).length, nRep=repairsOf(a).filter(x=>String(x.date||'')>=since).length, n=Math.max(nFix,nRep), lim=num(st.repWarnCount)||3;
  if(n>=lim) w.push({t:'ซ่อมบ่อย',d:'แจ้งซ่อม/ซ่อม '+n+' ครั้งใน 12 เดือน (เกณฑ์ '+lim+' ครั้ง)'});
  const cost=C.totalCost(a), pct=num(st.repWarnPct)||50, tot=repairTotal(a);
  if(cost&&tot/cost*100>=pct) w.push({t:'ค่าซ่อมสูง',d:'ค่าซ่อมรวม '+money(tot)+' บาท = '+(tot/cost*100).toFixed(0)+'% ของราคาทุน (เกณฑ์ '+pct+'%)'});
  return w;
}
async function loadPeople(){
  PEOPLE=[]; const add=list=>(list||[]).forEach(x=>{ if(Array.isArray(x)&&x[0]) PEOPLE.push([x[0],x[1]||'']); else if(x&&x.name) PEOPLE.push([x.name,x.pos||'']); });
  try{ const {data}=await APP.sb.from('plan_state').select('data').eq('id','main').maybeSingle(); const st=data&&data.data&&data.data.settings; add(st&&(st.staff&&st.staff.length?st.staff:st.staffList)); }catch(e){}
  if(!PEOPLE.length){ try{ const {data}=await APP.sb.from('repair_ref').select('key,data').eq('key','staff').maybeSingle(); add(data&&data.data); }catch(e){} }
  if(KV.settings.people) add(KV.settings.people.list);
  const seen=new Set(); PEOPLE=PEOPLE.filter(p=>!seen.has(p[0])&&seen.add(p[0]));
}
async function poll(){
  if(!APP.started||APP.busy||document.hidden||$('.ov')) return;
  const since=APP.lastSync; APP.lastSync=new Date().toISOString();
  const a=await APP.sb.from('ast_assets').select('id,code,data,version,updated_at').gt('updated_at',since);
  const k=await APP.sb.from('ast_kv').select('kind,id,data,version,updated_at').gt('updated_at',since);
  /* ผลของ poll อาจตอบกลับช้ากว่าการบันทึกที่เพิ่งทำ → ข้ามแถวที่ version เก่ากว่าที่มีอยู่ (กันค่าเก่าเขียนทับค่าใหม่บนจอ) */
  let n=0; if(!a.error) a.data.forEach(r=>{ const cur=ASSETS.get(r.id); if(cur&&num(cur.version)>num(r.version)) return; ASSETS.set(r.id,r); n++; });
  if(!k.error) k.data.forEach(r=>{ const key=r.kind+'/'+r.id; if(num(KVV[key])>num(r.version)) return; (KV[r.kind]=KV[r.kind]||{})[r.id]=r.data; KVV[key]=r.version; n++; });
  if(n){ render(); }
}
function A(id){ const r=ASSETS.get(id); return r?r.data:null; }
async function saveAsset(id,data){
  data.code=(data.code||'').trim();
  if(id&&ASSETS.has(id)){
    const cur=ASSETS.get(id);
    const {data:row,error}=await APP.sb.from('ast_assets').update({data,version:cur.version+1}).eq('id',id).select('id,code,data,version,updated_at').single();
    if(error){ if(/conflict/i.test(error.message)){ await reloadAsset(id); throw new Error('มีผู้อื่นแก้รายการนี้ก่อน ระบบโหลดข้อมูลล่าสุดแล้ว กรุณาแก้ใหม่'); } throw error; }
    ASSETS.set(id,row); return row;
  }
  const {data:row,error}=await APP.sb.from('ast_assets').insert({data}).select('id,code,data,version,updated_at').single();
  if(error) throw error; ASSETS.set(row.id,row); return row;
}
async function reloadAsset(id){ const {data}=await APP.sb.from('ast_assets').select('id,code,data,version,updated_at').eq('id',id).maybeSingle(); if(data) ASSETS.set(id,data); }
async function saveKV(kind,id,data,mergeFn){
  for(let i=0;i<3;i++){
    const v=KVV[kind+'/'+id];
    let res;
    if(v) res=await APP.sb.from('ast_kv').update({data,version:v+1}).eq('kind',kind).eq('id',id).select('version').single();
    else res=await APP.sb.from('ast_kv').insert({kind,id,data}).select('version').single();
    if(!res.error){ (KV[kind]=KV[kind]||{})[id]=data; KVV[kind+'/'+id]=res.data.version; return data; }
    if(/conflict|duplicate/i.test(res.error.message)&&mergeFn){
      const {data:row}=await APP.sb.from('ast_kv').select('data,version').eq('kind',kind).eq('id',id).maybeSingle();
      if(row){ data=mergeFn(row.data,data); KVV[kind+'/'+id]=row.version; continue; }
    }
    throw res.error;
  }
  throw new Error('บันทึกไม่สำเร็จ (มีผู้อื่นบันทึกพร้อมกัน) กรุณาลองใหม่');
}
function addHist(a,type,text){ (a.history=a.history||[]).push({at:new Date().toISOString(),by:APP.me,type,text}); }
function repairsOf(a){ const sys=REPAIRS.get(C.norm(a.code))||[]; return sys.concat((a.repairsManual||[]).map(x=>Object.assign({src:'manual'},x))).sort((x,y)=>String(x.date).localeCompare(String(y.date))); }
function repairTotal(a){ return repairsOf(a).reduce((s,x)=>s+num(x.amount),0); }
function placeText(a){ return [a.building,a.floor?('ชั้น '+a.floor):'',a.room].filter(Boolean).join(' ')||a.place||''; }
function list(){ return [...ASSETS.values()].filter(r=>!r.data.voided); }
function searchText(r){ const a=r.data; return [a.code,a.name,a.brand,a.model,a.serial,placeText(a),a.place,a.owner,a.section,a.cat,a.fund,a.note,(a.gfmis||[]).map(g=>g.no).join(' '),(a.qrLinks||[]).map(q=>q.value).join(' ')].join(' '); }
function statusTag(a){ const s=a.status||'use'; const cls={use:'ok',broken:'warn',deteriorated:'warn',unneeded:'warn',disposing:'warn',lost:'bad',notfound:'bad',disposed:'',transferred:''}[s]; return `<span class="tag ${cls}">${E(STATUS[s]||s)}</span>`; }
function flags(a){ const t=[]; if(!a.code) t.push('<span class="tag warn">รอกำหนดเลข</span>'); if(a.legacyDup) t.push('<span class="tag bad">เลขซ้ำ</span>');
  t.push(C.isFinanceAsset(a,S().thresholds)?'<span class="tag info">สินทรัพย์</span>':'<span class="tag">ต่ำกว่าเกณฑ์</span>');
  if(C.isFinanceAsset(a,S().thresholds)&&C.financeGroup(a)==='post2563'&&C.unitPrice(a)>=10000&&!(a.gfmis||[]).length) t.push('<span class="tag warn">รอบันทึก GFMIS</span>');
  { const rt=rvTag(a); if(rt) t.unshift(rt); }
  repairWarns(a).forEach(x=>t.push(`<span class="tag bad" title="${E(x.d)}">⚠ ${E(x.t)}</span>`));
  return t.join(''); }

/* ======================= เมนู ======================= */
const TABS=[['home','ภาพรวม'],['list','ทะเบียนครุภัณฑ์'],['number','กำหนดเลข'],['dep','ค่าเสื่อมราคา'],['insp','ตรวจสอบประจำปี'],['disp','ชำรุด/จำหน่าย'],['gfmis','GFMIS'],['print','พิมพ์/ป้าย QR'],['scan','สแกน QR'],['refs','หนังสืออ้างอิง'],['manual','คู่มือ'],['settings','ตั้งค่า']];
function buildNav(){ $('#nav').innerHTML=TABS.map(([k,t])=>`<button data-t="${k}" class="${APP.tab===k?'on':''}">${t}</button>`).join('');
  $$('#nav button').forEach(b=>b.onclick=()=>{ APP.tab=b.dataset.t; stopScan(); buildNav(); render(); }); }
function render(){ if(!APP.started) return; const f=VIEWS[APP.tab]||VIEWS.home; f($('#main')); $('#syncSt').textContent=''; }
const VIEWS={};

/* ---------- ภาพรวม ---------- */
VIEWS.home=el=>{
  const fy=curFY(), th=S().thresholds, all=list(); const inReg=all.filter(r=>C.inRegisterAt(r.data,fy));
  const by={}; inReg.forEach(r=>{ const c=r.data.cat||'ไม่ระบุ'; (by[c]=by[c]||{n:0,v:0,fin:0,broken:0}); by[c].n++; by[c].v+=C.totalCost(r.data); if(C.isFinanceAsset(r.data,th)) by[c].fin++; if(['broken','deteriorated','disposing'].includes(r.data.status)) by[c].broken++; });
  const cnt=f=>all.filter(r=>f(r.data)).length;
  el.innerHTML=`<div class="kpi">
    <div>ในทะเบียน (ปีงบ ${fy})<b>${intc(inReg.length)}</b><span class="small muted">รายการ</span></div>
    <div>มูลค่าตามทะเบียน<b>${money(inReg.reduce((s,r)=>s+C.totalCost(r.data),0))}</b><span class="small muted">บาท</span></div>
    <div>ถึงเกณฑ์ส่งการเงิน<b>${intc(inReg.filter(r=>C.isFinanceAsset(r.data,th)).length)}</b></div>
    <div>รอกำหนดเลข<b>${intc(cnt(a=>!a.code))}</b></div>
    <div>เลขซ้ำ (จากทะเบียนเดิม)<b>${intc(cnt(a=>a.legacyDup))}</b></div>
    <div>รอบันทึก GFMIS<b>${intc(all.filter(r=>/รอบันทึก GFMIS/.test(flags(r.data))).length)}</b></div>
    <div>ชำรุด/รอจำหน่าย<b>${intc(cnt(a=>['broken','deteriorated','disposing'].includes(a.status)))}</b></div>
    <div>ยังไม่มีรูป<b>${intc(cnt(a=>!(a.photos&&a.photos[1])))}</b></div>
    <div class="click" id="kReview" title="เจ้าหน้าที่ลงทะเบียน/แก้ช่องสำคัญ รอผู้ดูแลสูงสุดตรวจ">รอตรวจ<b>${intc(cnt(a=>rvSt(a)==='pending'))}</b><span class="small muted">${cnt(a=>rvSt(a)==='returned')?'ส่งกลับให้แก้ '+intc(cnt(a=>rvSt(a)==='returned'))+' · ':''}กดเพื่อดูรายการ</span></div>
    <div class="click" id="kRepWarn" title="ช่างเห็นว่าซ่อมไม่ได้ / ซ่อมบ่อย / ค่าซ่อมสูง">ควรพิจารณาแจ้งชำรุด<b>${intc(cnt(a=>repairWarns(a).length>0))}</b><span class="small muted">กดเพื่อดูรายการ</span></div>
  </div>
  <div class="card" style="margin-top:12px"><h3 style="margin-top:0">แยกตามประเภท (ในทะเบียน ณ ปีงบ ${fy})</h3>
  <table class="t"><thead><tr><th>ประเภทครุภัณฑ์</th><th class="num">จำนวน</th><th class="num">มูลค่า (บาท)</th><th class="num">ถึงเกณฑ์</th><th class="num">ชำรุด/รอจำหน่าย</th></tr></thead><tbody>
  ${Object.entries(by).sort((a,b)=>b[1].n-a[1].n).map(([c,x])=>`<tr class="click" data-c="${E(c)}"><td>ครุภัณฑ์${E(c)}</td><td class="num">${intc(x.n)}</td><td class="num">${money(x.v)}</td><td class="num">${intc(x.fin)}</td><td class="num">${intc(x.broken)}</td></tr>`).join('')}
  </tbody></table></div>
  ${ASSETS.size?'':`<div class="card"><b>ยังไม่มีข้อมูลครุภัณฑ์</b><p>ผู้ดูแลสูงสุด: ไปที่ "ตั้งค่า" → "นำเข้าทะเบียนครุภัณฑ์" เลือกไฟล์ import_assets.json</p></div>`}
  <p class="small muted">ข้อมูลซ่อมจากระบบทะเบียนคุมการแจ้งซ่อม: ${REPAIRS.size?intc(REPAIRS.size)+' หมายเลขครุภัณฑ์':'อ่านไม่ได้/ยังไม่มี (ต้องมีสิทธิ์ระบบนั้นด้วย)'} · จากระบบแจ้งซ่อมออนไลน์: ${FIXREQ.size?intc(FIXREQ.size)+' หมายเลขครุภัณฑ์':'ยังไม่มี/ยังไม่ได้รัน SQL 19'} · รายชื่อบุคลากร ${PEOPLE.length} คน</p>`;
  $$('tr[data-c]',el).forEach(tr=>tr.onclick=()=>{ LS.cat=tr.dataset.c; APP.tab='list'; buildNav(); render(); });
  $('#kReview',el).onclick=()=>{ Object.assign(LS,{q:'',cat:'',status:'all',fin:'',fy:'',flag:cnt(a=>rvSt(a)==='pending')||APP.role==='admin'?'review':'returned',page:0}); APP.tab='list'; buildNav(); render(); };
  $('#kRepWarn',el).onclick=()=>{ Object.assign(LS,{q:'',cat:'',status:'active',fin:'',fy:'',flag:'repwarn',page:0}); APP.tab='list'; buildNav(); render(); };
};

/* ---------- ทะเบียน (ค้นหา/กรอง/เลือก) ---------- */
const LS={q:'',cat:'',status:'active',fin:'',flag:'',fy:'',page:0,sel:new Set()};
function filtered(){
  const ts=C.terms(LS.q), th=S().thresholds;
  return list().filter(r=>{ const a=r.data;
    if(LS.cat&&(a.cat||'ไม่ระบุ')!==LS.cat) return false;
    if(LS.status==='active'&&C.OUT_STATUS[a.status]) return false;
    if(LS.status&&LS.status!=='active'&&LS.status!=='all'&&(a.status||'use')!==LS.status) return false;
    if(LS.fin==='fin'&&!C.isFinanceAsset(a,th)) return false;
    if(LS.fin==='low'&&C.isFinanceAsset(a,th)) return false;
    if(LS.fy&&String(fyOf(a.acq))!==LS.fy) return false;
    if(LS.flag==='review'&&rvSt(a)!=='pending') return false;
    if(LS.flag==='returned'&&rvSt(a)!=='returned') return false;
    if(LS.flag==='nocode'&&a.code) return false;
    if(LS.flag==='dup'&&!a.legacyDup) return false;
    if(LS.flag==='nophoto'&&a.photos&&a.photos[1]) return false;
    if(LS.flag==='nolabel'&&(a.labelPrinted||(a.qrLinks||[]).length)) return false;
    if(LS.flag==='gfmis'&&!/รอบันทึก GFMIS/.test(flags(a))) return false;
    if(LS.flag==='lifeflag'&&!(a.lifeFlag||!a.life)) return false;
    if(LS.flag==='lifepi'&&!(String(a.acq||'')>='2021-08-31'&&a.life!==''&&a.life!=null&&!piLifeOk(a))) return false;
    if(LS.flag==='repair'&&!repairsOf(a).length&&!fixReqOf(a).length) return false;
    if(LS.flag==='repwarn'&&!repairWarns(a).length) return false;
    if(LS.flag==='nogfmis'&&!(C.isFinanceAsset(a,th)&&!(a.gfmis||[]).length)) return false;
    if(ts.length&&!C.matchAll(searchText(r),ts)) return false;
    return true; }).sort((x,y)=>String(x.data.cat).localeCompare(String(y.data.cat),'th')||String(x.data.acq||'').localeCompare(String(y.data.acq||''))||String(x.data.code).localeCompare(String(y.data.code),'th',{numeric:true}));
}
VIEWS.list=el=>{
  const cats=[...new Set(list().map(r=>r.data.cat||'ไม่ระบุ'))].sort((a,b)=>a.localeCompare(b,'th'));
  const fys=[...new Set(list().map(r=>fyOf(r.data.acq)).filter(Boolean))].sort((a,b)=>b-a);
  el.innerHTML=`<div class="card"><div class="row">
    <input id="lq" placeholder="ค้นหา: เลข ชื่อ ยี่ห้อ รุ่น S/N ที่ตั้ง ผู้รับผิดชอบ เลข GFMIS" style="flex:1;min-width:240px" value="${E(LS.q)}">
    <select id="lcat"><option value="">ทุกประเภท</option>${cats.map(c=>`<option ${LS.cat===c?'selected':''}>${E(c)}</option>`).join('')}</select>
    <select id="lst"><option value="active">ในทะเบียน (ยังไม่จำหน่าย)</option><option value="all">ทั้งหมด (รวมจำหน่ายแล้ว)</option>${Object.entries(STATUS).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select>
    <select id="lfin"><option value="">ถึงเกณฑ์ + ต่ำกว่าเกณฑ์</option><option value="fin">ถึงเกณฑ์ส่งการเงิน</option><option value="low">ต่ำกว่าเกณฑ์</option></select>
    <select id="lfy"><option value="">ทุกปีงบที่ได้มา</option>${fys.map(f=>`<option ${LS.fy==String(f)?'selected':''}>${f}</option>`).join('')}</select>
    <select id="lflag"><option value="">—</option><option value="review">รอตรวจ</option><option value="returned">ส่งกลับให้แก้</option><option value="nocode">รอกำหนดเลข</option><option value="dup">เลขซ้ำ</option><option value="nophoto">ยังไม่มีรูป</option><option value="nolabel">ยังไม่พิมพ์ป้าย</option><option value="gfmis">รอบันทึก GFMIS</option><option value="lifeflag">อายุใช้งานผิดปกติ/ไม่มี</option><option value="lifepi">อายุไม่ตรงตารางสถาบัน (ได้มาตั้งแต่ 31 ส.ค. 2564)</option><option value="repair">มีประวัติซ่อม/แจ้งซ่อม</option><option value="repwarn">⚠ ควรพิจารณาแจ้งชำรุด (จากการซ่อม)</option><option value="nogfmis">ถึงเกณฑ์แต่ยังไม่มีเลข GFMIS</option></select>
    <button class="b p" id="lnew">+ ลงทะเบียนครุภัณฑ์ใหม่</button></div>
    <div class="row small" style="margin-top:6px" id="lsum"></div></div><div id="lres"></div>`;
  $('#lst').value=LS.status; $('#lfin').value=LS.fin; $('#lflag').value=LS.flag;
  let t; $('#lq').oninput=e=>{ clearTimeout(t); t=setTimeout(()=>{ LS.q=e.target.value; LS.page=0; drawList(); },250); };
  [['lcat','cat'],['lst','status'],['lfin','fin'],['lfy','fy'],['lflag','flag']].forEach(([i,k])=>$('#'+i).onchange=e=>{ LS[k]=e.target.value; LS.page=0; drawList(); });
  $('#lnew').onclick=()=>openAsset(null);
  drawList();
};
function drawList(){
  const rows=filtered(), per=100, pages=Math.max(1,Math.ceil(rows.length/per)); if(LS.page>=pages) LS.page=pages-1;
  const pg=rows.slice(LS.page*per,LS.page*per+per), fy=curFY();
  $('#lsum').innerHTML=`พบ <b>${intc(rows.length)}</b> รายการ · มูลค่า ${money(rows.reduce((s,r)=>s+C.totalCost(r.data),0))} บาท · เลือกไว้ <b id="selN">${LS.sel.size}</b>
    <button class="b sm" id="selAll">เลือกทั้งหมดที่พบ</button><button class="b sm" id="selNone">ล้างที่เลือก</button>
    <button class="b sm" id="selPrint">พิมพ์รายการที่เลือก…</button><button class="b sm" id="selMove">ย้ายที่ตั้ง/ผู้รับผิดชอบ…</button><button class="b sm" id="selXls">ส่งออก Excel (ตามที่พบ)</button>`;
  $('#lres').innerHTML=`<div class="pager">${pages>1?`<button class="b sm" id="pp" ${LS.page?'':'disabled'}>‹ ก่อนหน้า</button> หน้า ${LS.page+1}/${pages} <button class="b sm" id="pn" ${LS.page<pages-1?'':'disabled'}>ถัดไป ›</button>`:''}</div>
  <table class="t"><thead><tr><th></th><th>เลขครุภัณฑ์</th><th>รายการ</th><th class="hide-m">ประเภท</th><th class="hide-m">ที่ตั้ง / ผู้รับผิดชอบ</th><th class="num">ราคา/หน่วย</th><th class="hide-m">ได้มา</th><th class="num hide-m">มูลค่าสุทธิ ${fy}</th><th>สถานะ</th></tr></thead><tbody>
  ${pg.map(r=>{ const a=r.data, d=C.depAt(a,fy); return `<tr class="click" data-id="${r.id}"><td><input type="checkbox" class="sel" data-id="${r.id}" ${LS.sel.has(r.id)?'checked':''}></td>
    <td>${E(a.code)||'<span class="muted">—</span>'}</td><td>${E(a.name)}${a.brand||a.model?`<div class="small muted">${E([a.brand,a.model].filter(Boolean).join(' '))}</div>`:''}<div>${flags(a)}</div></td>
    <td class="hide-m">${E(a.cat)}</td><td class="hide-m small">${E(placeText(a))}${a.owner||a.section?`<div class="muted">${E([a.owner,a.section].filter(Boolean).join(' · '))}</div>`:''}</td>
    <td class="num">${money(a.price)}</td><td class="hide-m small">${E(dTH(a.acq))}</td><td class="num hide-m">${money(d.net)}</td><td>${statusTag(a)}</td></tr>`; }).join('')||'<tr><td colspan="9" class="muted">ไม่พบรายการ</td></tr>'}</tbody></table>`;
  if($('#pp')) $('#pp').onclick=()=>{ LS.page--; drawList(); }; if($('#pn')) $('#pn').onclick=()=>{ LS.page++; drawList(); };
  $$('#lres tr.click').forEach(tr=>tr.onclick=e=>{ if(e.target.classList.contains('sel')) return; openAsset(tr.dataset.id); });
  $$('#lres .sel').forEach(c=>c.onchange=()=>{ c.checked?LS.sel.add(c.dataset.id):LS.sel.delete(c.dataset.id); $('#selN').textContent=LS.sel.size; });
  $('#selAll').onclick=()=>{ rows.forEach(r=>LS.sel.add(r.id)); drawList(); }; $('#selNone').onclick=()=>{ LS.sel.clear(); drawList(); };
  $('#selPrint').onclick=()=>{ if(!LS.sel.size) return toast('ยังไม่ได้เลือกรายการ'); APP.tab='print'; PS.src='sel'; buildNav(); render(); };
  $('#selMove').onclick=()=>{ if(!LS.sel.size) return toast('ยังไม่ได้เลือกรายการ'); moveDialog([...LS.sel]); };
  $('#selXls').onclick=()=>PRINT.exportList(rows.map(r=>r.data),'ทะเบียนครุภัณฑ์');
}

/* ---------- ฟอร์มครุภัณฑ์ ---------- */
function ov(title,body,foot,wide){ const el=document.createElement('div'); el.className='ov'; el.innerHTML=`<div class="modal" style="${wide?'max-width:1150px':''}"><div class="mh"><h2>${title}</h2><span style="margin-left:auto"></span><button class="b sm" data-x>✕ ปิด</button></div><div class="mb">${body}</div>${foot?`<div class="mf">${foot}</div>`:''}</div>`; document.body.appendChild(el); $('[data-x]',el).onclick=()=>el.remove(); return el; }
function opt(list,cur,blank){ return (blank!==false?`<option value="">${blank||''}</option>`:'')+list.map(x=>`<option ${String(cur)===String(x)?'selected':''}>${E(x)}</option>`).join(''); }
function peopleList(){ return `<datalist id="dlPeople">${PEOPLE.map(p=>`<option value="${E(p[0])}">${E(p[1])}</option>`).join('')}</datalist>`; }
let PREFILL=null;
function blankAsset(){ const p=PREFILL; PREFILL=null; return Object.assign({code:'',name:'',cat:'',qty:1,unit:'',price:'',acq:todayISO(),life:'',fund:'',funds:[],method:'',methods:[],status:'use',photos:{},gfmis:[],qrLinks:[],history:[],repairsManual:[]},p||{}); }
function lifeDefault(cat){ const c=(S().cats||[]).find(x=>x.name===cat); return c&&c.life?c.life:''; }

function openAsset(id){
  const r=id?ASSETS.get(id):null; const a=JSON.parse(JSON.stringify(r?r.data:blankAsset()));
  a.funds=a.funds||(a.fund?[a.fund]:[]); a.methods=a.methods||(a.method?[a.method]:[]); a.photos=a.photos||{};
  const st=S(), fy=curFY(), canCode=APP.canNum;
  const sched=C.depSchedule(a), rep=repairsOf(a);
  const docs=Object.entries(KV.procdoc||{}).filter(([k,d])=>!d.deleted&&(d.assetIds||[]).includes(id));
  const body=`${reviewBox(a,id)}${peopleList()}
  <div class="sec">เลขและรายละเอียด</div>
  <div class="grid">
    <label class="f w2">หมายเลขครุภัณฑ์ ${canCode?'':'<span class="small">(กำหนดได้เฉพาะผู้มีสิทธิ์กำหนดเลข)</span>'}<span class="row"><input id="fCode" value="${E(a.code)}" style="flex:1" ${canCode?'':'readonly'}>${canCode?'<button class="b sm" id="fNext">เสนอเลขถัดไป</button>':''}</span><span class="small muted" id="fCodeHint"></span></label>
    ${canCode?'<div class="cfind" id="fFind"><span>ค้นหารหัสจากชื่อ <span class="small muted">(พิมพ์ชื่อ ยี่ห้อ รุ่น หรือประเภท อย่างน้อย 2 ตัวอักษร · กดเลือกเพื่อใส่เลขถัดไปของปีงบนี้)</span></span><input id="fFindQ" autocomplete="off" placeholder="เช่น เครื่องปรับอากาศ, โน้ตบุ๊ก"><div class="cfind-r" id="fFindR"></div></div>':''}
    <label class="f w2">ชื่อหรือชนิดครุภัณฑ์ *<input id="fName" value="${E(a.name)}"></label>
    <label class="f">ประเภท *<select id="fCat">${opt(st.cats.map(c=>c.name),a.cat,'เลือก')}</select></label>
    <label class="f">ยี่ห้อ<input id="fBrand" value="${E(a.brand)}"></label>
    <label class="f">รุ่น / แบบ<input id="fModel" value="${E(a.model)}"></label>
    <label class="f">หมายเลขเครื่อง / S/N / ทะเบียน<input id="fSerial" value="${E(a.serial)}"></label>
    <label class="f w2">ลักษณะ / คุณสมบัติ / ขนาด<input id="fSpec" value="${E(a.spec)}"></label>
    <label class="f">จำนวน<input id="fQty" type="number" min="1" value="${E(a.qty||1)}"></label>
    <label class="f">หน่วยนับ<input id="fUnit" value="${E(a.unit)}" placeholder="เครื่อง/ตัว/ชุด"></label>
  </div>
  <div class="sec">การได้มา</div>
  <div class="grid">
    <label class="f">วันที่ได้มา (วันตรวจรับ) *<input id="fAcq" type="date" value="${E(a.acq)}"></label>
    <label class="f">ราคาต่อหน่วย/ชุด (บาท) *<input id="fPrice" value="${E(a.price)}" inputmode="decimal"></label>
    <label class="f">อายุการใช้งาน (ปี)<input id="fLife" type="number" min="0" step="1" value="${E(a.life)}"><span class="small muted" id="fLifeHint">${a.cat&&PI_LIFE[a.cat]!==undefined?'ตารางสถาบัน: '+E(PI_LIFE_NOTE[a.cat]||(PI_LIFE[a.cat]+' ปี')):''}</span>${a.lifeFlag?`<span class="small err">ทะเบียนเดิมระบุ ${E(a.lifeFlag)} ปี — ตรวจแก้</span>`:''}</label>
    <label class="f">เลขที่ใบสั่ง/สัญญา<input id="fPo" value="${E(a.poNo)}"></label>
    <label class="f">เลขที่เอกสาร (ใบส่งของ/หลักฐาน)<input id="fDoc" value="${E(a.docNo)}"></label>
    <label class="f">หลักฐานการจ่าย<input id="fPay" value="${E(a.payDoc)}"></label>
    <label class="f w2">ชื่อผู้ขาย / ผู้รับจ้าง / ผู้บริจาค<input id="fVendor" value="${E(a.vendor)}"></label>
    <label class="f w2">ที่อยู่ผู้ขาย<input id="fVAddr" value="${E(a.vendorAddr)}"></label>
    <label class="f">โทรศัพท์ผู้ขาย<input id="fVTel" value="${E(a.vendorTel)}"></label>
    <label class="f">วันสิ้นสุดรับประกัน<input id="fWarr" type="date" value="${E(a.warrantyEnd)}"></label>
    <label class="f w4">ประเภทเงิน (ติ๊กได้หลายช่อง)<span class="row">${st.funds.map(x=>`<label class="small"><input type="checkbox" class="fFund" value="${E(x)}" ${a.funds.includes(x)?'checked':''}> ${E(x)}</label>`).join('')}</span>${a.fund&&!st.funds.includes(a.fund)?`<span class="small muted">ทะเบียนเดิม: ${E(a.fund)}</span>`:''}</label>
    <label class="f w4">วิธีการได้มา (ติ๊กได้หลายช่อง)<span class="row">${st.methods.map(x=>`<label class="small"><input type="checkbox" class="fMeth" value="${E(x)}" ${a.methods.includes(x)?'checked':''}> ${E(x)}</label>`).join('')}</span>${a.method&&!st.methods.includes(a.method)?`<span class="small muted">ทะเบียนเดิม: ${E(a.method)}</span>`:''}<input id="fMethOther" placeholder="อื่น ๆ (ระบุ)" value="${E(a.methodOther)}"></label>
  </div>
  <div class="sec">ที่ตั้งและผู้รับผิดชอบ</div>
  <div class="grid">
    <label class="f">อาคาร<input id="fBld" list="dlBld" value="${E(a.building)}"><datalist id="dlBld">${st.buildings.map(b=>`<option>${E(b)}</option>`).join('')}</datalist></label>
    <label class="f">ชั้น<input id="fFloor" value="${E(a.floor)}"></label>
    <label class="f">ห้อง / บริเวณ (ประจำห้อง)<input id="fRoom" value="${E(a.room)}"></label>
    <label class="f w2">ที่ตั้งตามทะเบียนเดิม<input id="fPlace" value="${E(a.place)}"></label>
    <label class="f">ผู้รับผิดชอบ (บุคคล)<input id="fOwner" list="dlPeople" value="${E(a.owner)}"></label>
    <label class="f">ส่วน / งาน ที่รับผิดชอบ<input id="fSection" list="dlSec" value="${E(a.section)}"><datalist id="dlSec">${(st.sections||[]).map(b=>`<option>${E(b)}</option>`).join('')}</datalist></label>
    <label class="f">สถานะ<select id="fStatus">${Object.entries(STATUS).map(([k,v])=>`<option value="${k}" ${a.status===k?'selected':''}>${v}</option>`).join('')}</select></label>
    <label class="f w4">หมายเหตุ<textarea id="fNote">${E(a.note)}</textarea></label>
  </div>
  <div class="sec">รูปครุภัณฑ์ (ห้ามติดใบหน้าบุคคล)</div>
  <div class="photos">${[1,2,3].map(s=>`<div class="slot"><div class="photo" id="ph${s}">${a.photos[s]?'กำลังโหลด…':'ยังไม่มีรูป'}</div><span>${['','รูปที่ 1 ภาพรวม','รูปที่ 2 ป้ายเลขครุภัณฑ์','รูปที่ 3 ป้ายรุ่น/S-N'][s]} (${(a.photos[s]?a.photos[s].storage!=='drive':(s===1&&!S().allPhotosDrive))?'ในระบบ':'ไดรฟ์'})</span><div><label class="b sm">ถ่าย/เลือกรูป<input type="file" accept="image/*" capture="environment" data-slot="${s}" class="phIn" style="display:none"></label>${a.photos[s]&&id?` <button class="b sm d" data-phdel="${s}">ลบ</button>`:''}</div></div>`).join('')}</div>
  ${id?'':'<p class="small muted">บันทึกครุภัณฑ์ก่อน แล้วจึงเพิ่มรูปได้</p>'}
  <div class="sec">New GFMIS Thai (เลขที่สินทรัพย์จาก สท.01)</div>
  <div id="gfBox"></div><button class="b sm" id="gfAdd">+ เพิ่มเลขสินทรัพย์</button> <span class="small muted">ครุภัณฑ์ชุด: ใส่ 1 เลขที่ตัวหลักก่อน ถ้าต้องแยก เพิ่มแถวและระบุชิ้นย่อย</span>
  <div class="sec">QR / ลิงก์ป้ายเดิมของระบบอื่น</div>
  <div id="qrBox"></div><button class="b sm" id="qrAdd">+ ผูก QR ป้ายเดิม</button>
  <div class="sec">สำเนาเอกสารการจัดซื้อ (เก็บในไดรฟ์ dura@ · เปิดดูจากระบบได้)</div>
  <div>${docs.map(([k,d])=>`<div class="small">📄 <a href="#" data-doc="${E(k)}">${E(d.name)}</a> <span class="muted">${E(d.type||'')} ${E(d.poNo||'')}</span> <button class="b sm d" data-docdel="${E(k)}">ลบ</button></div>`).join('')}<div id="pendDocs"></div>${docs.length?'':'<span class="small muted" id="noDocs">ยังไม่มี</span>'}</div>
  <div class="row" style="margin-top:4px"><select id="docType">${DOC_TYPES.map(t=>`<option>${E(t)}</option>`).join('')}</select>
  <label class="b sm">+ แนบสำเนาเอกสาร (PDF/JPG/PNG เลือกได้หลายไฟล์)<input type="file" id="docIn" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" multiple style="display:none"></label>
  <span class="small muted">${id?'ส่งเข้าไดรฟ์ทันที':'ไฟล์จะส่งเข้าไดรฟ์หลังกด "บันทึก"'} · ไม่เกิน 15 MB ต่อไฟล์</span></div>
  <div class="sec">ค่าเสื่อมราคา (ค่าเสื่อมรายตัว — ${C.isFinanceAsset(a,st.thresholds)?'<span class="tag info">ถึงเกณฑ์ส่งการเงิน</span>':'<span class="tag">ต่ำกว่าเกณฑ์: เพื่อการบริหารพัสดุ ไม่บันทึกบัญชี</span>'})</div>
  ${sched.length?`<table class="t" style="max-width:640px"><thead><tr><th>ปีงบ</th><th class="num">เดือน</th><th class="num">ค่าเสื่อมประจำปี</th><th class="num">ค่าเสื่อมสะสม</th><th class="num">มูลค่าสุทธิ</th></tr></thead><tbody>${sched.map(x=>`<tr${x.fy===fy?' style="font-weight:700"':''}><td>${x.fy}</td><td class="num">${x.months}</td><td class="num">${money(x.dep)}</td><td class="num">${money(x.acc)}</td><td class="num">${money(x.net)}</td></tr>`).join('')}</tbody></table>`:'<span class="small muted">ยังคำนวณไม่ได้ (ต้องมีวันที่ได้มา ราคา และอายุการใช้งาน)</span>'}
  <div class="sec">ประวัติการซ่อมบำรุง (รวม ${money(repairTotal(a))} บาท${C.totalCost(a)?` = ${(repairTotal(a)/C.totalCost(a)*100).toFixed(1)}% ของราคาทุน`:''})</div>
  <table class="t"><thead><tr><th class="num" style="width:56px">ครั้งที่</th><th>วันที่</th><th>รายการ</th><th class="num">จำนวนเงิน</th><th>หมายเหตุ</th><th></th></tr></thead><tbody id="repBody">${rep.map((x,i)=>`<tr><td class="num">${i+1}</td><td>${E(dTH(x.date))}</td><td>${E(x.item)}</td><td class="num">${money(x.amount)}</td><td class="small">${E(x.note)}</td><td>${x.src==='manual'?`<button class="b sm d" data-delrep="${(a.repairsManual||[]).indexOf((a.repairsManual||[]).find(m=>m.date===x.date&&m.item===x.item))}">ลบ</button>`:''}</td></tr>`).join('')||'<tr><td colspan="6" class="muted">ไม่มี</td></tr>'}</tbody></table>
  <button class="b sm" id="repAdd">+ เพิ่มประวัติซ่อม (ก่อนมีระบบ/นอกระบบ)</button>
  ${(()=>{ const fr=fixReqOf(a); return fr.length?`<div class="sec">การแจ้งซ่อมจากระบบแจ้งซ่อมออนไลน์ (${fr.length} ครั้ง)</div><table class="t"><thead><tr><th class="num" style="width:56px">ครั้งที่</th><th>วันที่แจ้ง</th><th>เลขแจ้งซ่อม</th><th>รายการ / อาการ</th><th>สถานะ</th><th>เสร็จ</th></tr></thead><tbody>${fr.map((x,i)=>`<tr><td class="num">${i+1}</td><td>${E(dTH(x.date))}</td><td><a href="../fix/?no=${encodeURIComponent(x.no)}" target="_blank" rel="noopener">${E(x.no)}</a></td><td>${E(x.item)}${x.cause?`<div class="small muted">${E(x.cause)}</div>`:''}</td><td class="small">${E(FIX_ST[x.status]||x.status)}${x.reason?`<div class="muted">${E(x.reason)}</div>`:''}</td><td class="small">${E(dTH(x.completed||''))}</td></tr>`).join('')}</tbody></table><div class="small muted">ค่าใช้จ่ายของงานที่ส่งพัสดุบันทึกในระบบทะเบียนคุมการแจ้งซ่อม (ตารางด้านบน)</div>`:''; })()}
  ${a.history&&a.history.length?`<div class="sec">ประวัติการเปลี่ยนแปลง</div><div class="small" style="max-height:160px;overflow:auto">${a.history.slice().reverse().map(h=>`<div>${E(dTH(h.at.slice(0,10)))} ${E(h.at.slice(11,16))} · ${E((h.by||'').split('@')[0])} · ${E(h.text)}</div>`).join('')}</div>`:''}
  ${a.src?`<p class="small muted">นำเข้าจาก ${E(a.src)}</p>`:''}`;
  const foot=`<button class="b p" id="fSave">บันทึก</button>${id?`<button class="b" id="fPrint">พิมพ์ทะเบียน…</button><span class="small" style="align-self:center">ป้าย QR:</span>${Object.entries(PRINT.LABEL_SIZES).map(([k,z])=>`<button class="b sm fLabel" data-sz="${k}">${z.t}</button>`).join('')}<button class="b" id="fDisp">แจ้งชำรุด/เสนอจำหน่าย</button>`:''}${id&&APP.role==='admin'&&!a.voided?'<button class="b d" id="fVoid" style="margin-left:auto">ยกเลิกรายการที่ลงผิด</button>':''}`;
  const el=ov(id?'ครุภัณฑ์ '+E(a.code||a.name):'ลงทะเบียนครุภัณฑ์ใหม่',body,foot,true);
  const gfDraw=()=>{ $('#gfBox',el).innerHTML=(a.gfmis||[]).map((g,i)=>`<div class="row small" style="margin:3px 0"><input placeholder="เลขที่สินทรัพย์ (12 หลัก)" value="${E(g.no)}" data-gf="${i}" data-k="no"><input placeholder="เลขที่เอกสาร" value="${E(g.docNo)}" data-gf="${i}" data-k="docNo"><input type="date" value="${E(g.date)}" data-gf="${i}" data-k="date"><input placeholder="ชิ้นย่อย (ถ้าแยก)" value="${E(g.part)}" data-gf="${i}" data-k="part"><button class="b sm d" data-gfdel="${i}">ลบ</button></div>`).join('')||'<span class="small muted">ยังไม่มี</span>';
    $$('[data-gf]',el).forEach(i=>i.oninput=()=>{ a.gfmis[+i.dataset.gf][i.dataset.k]=i.value.trim(); }); $$('[data-gfdel]',el).forEach(b=>b.onclick=()=>{ a.gfmis.splice(+b.dataset.gfdel,1); gfDraw(); }); };
  const qrDraw=()=>{ $('#qrBox',el).innerHTML=(a.qrLinks||[]).map((q,i)=>`<div class="row small" style="margin:3px 0"><input placeholder="ค่าที่อ่านได้จาก QR / ลิงก์" value="${E(q.value)}" data-qr="${i}" data-k="value" style="flex:1"><input placeholder="ระบบ (เช่น ตรวจถังดับเพลิง)" value="${E(q.system)}" data-qr="${i}" data-k="system">${/^https?:/.test(q.value||'')?`<a href="${E(q.value)}" target="_blank" rel="noopener">เปิด</a>`:''}<button class="b sm d" data-qrdel="${i}">ลบ</button></div>`).join('')||'<span class="small muted">ยังไม่มี</span>';
    $$('[data-qr]',el).forEach(i=>i.oninput=()=>{ a.qrLinks[+i.dataset.qr][i.dataset.k]=i.value.trim(); }); $$('[data-qrdel]',el).forEach(b=>b.onclick=()=>{ a.qrLinks.splice(+b.dataset.qrdel,1); qrDraw(); }); };
  gfDraw(); qrDraw();
  $('#gfAdd',el).onclick=()=>{ (a.gfmis=a.gfmis||[]).push({no:'',docNo:'',date:'',part:''}); gfDraw(); };
  $('#qrAdd',el).onclick=()=>{ (a.qrLinks=a.qrLinks||[]).push({value:'',system:''}); qrDraw(); };
  $('#fCat',el).onchange=e=>{ const c=e.target.value; if(!$('#fLife',el).value) $('#fLife',el).value=lifeDefault(c); const h=$('#fLifeHint',el); if(h) h.textContent=PI_LIFE[c]!==undefined?'ตารางสถาบัน: '+(PI_LIFE_NOTE[c]||(PI_LIFE[c]+' ปี')):''; };
  if($('#fNext',el)) $('#fNext',el).onclick=()=>suggestCode(el,a);
  $('#fCode',el).oninput=()=>codeHint(el,id);
  codeHint(el,id);
  codeFindBox(el,id);
  $('#repAdd',el).onclick=()=>{ const d=prompt('วันที่ซ่อม (เช่น 13/7/2566)'); if(d==null) return; const iso=C.parseDateInput(d); if(iso===undefined) return alert('รูปแบบวันที่ไม่ถูกต้อง');
    const item=prompt('รายการซ่อม'); if(!item) return; const amt=prompt('จำนวนเงิน (บาท)','0'); (a.repairsManual=a.repairsManual||[]).push({date:iso||'',item,amount:num(amt),note:prompt('หมายเหตุ','')||''}); toast('เพิ่มแล้ว — กด "บันทึก" เพื่อเก็บ'); };
  $$('[data-delrep]',el).forEach(b=>b.onclick=()=>{ const i=+b.dataset.delrep; if(i>=0&&confirm('ลบประวัติซ่อมรายการนี้?')){ a.repairsManual.splice(i,1); b.closest('tr').remove(); } });
  if(id){ [1,2,3].forEach(s=>{ if(a.photos[s]) showPhoto(a.photos[s],$('#ph'+s,el)); });
    $$('.phIn',el).forEach(inp=>inp.onchange=async()=>{ const f=inp.files[0]; if(!f) return; const s=+inp.dataset.slot; try{ toast('กำลังส่งรูป…',20000); const ph=await uploadPhoto(id,a,s,f); a.photos[s]=ph; showPhoto(ph,$('#ph'+s,el)); const cur=JSON.parse(JSON.stringify(ASSETS.get(id).data)); cur.photos=Object.assign({},cur.photos,{[s]:ph}); addHist(cur,'photo','เพิ่ม/เปลี่ยนรูปที่ '+s); await saveAsset(id,cur); toast('บันทึกรูปแล้ว'); }catch(e){ alert('ส่งรูปไม่สำเร็จ: '+(e.message||e)); } });
    $$('[data-doc]',el).forEach(x=>x.onclick=async e=>{ e.preventDefault(); openDriveFile(KV.procdoc[x.dataset.doc].fileId,KV.procdoc[x.dataset.doc].mime); });
    $$('[data-docdel]',el).forEach(b=>b.onclick=async()=>{ const k=b.dataset.docdel, d=KV.procdoc[k]; const others=(d.assetIds||[]).filter(x=>x!==id);
      if(!confirm(others.length?`เอาเอกสาร "${d.name}" ออกจากครุภัณฑ์นี้?\n(เอกสารยังผูกกับครุภัณฑ์อื่นอีก ${others.length} รายการ ไฟล์ในไดรฟ์ไม่ถูกลบ)`:`ลบเอกสาร "${d.name}"?\nไฟล์ในไดรฟ์จะย้ายไปถังขยะ (กู้คืนได้ภายใน 30 วัน)`)) return;
      try{ if(!others.length) await driveCall({action:'trash',id:d.fileId});
        await saveKV('procdoc',k,Object.assign({},d,others.length?{assetIds:others}:{deleted:true,deletedAt:new Date().toISOString(),deletedBy:APP.me}));
        const cur=JSON.parse(JSON.stringify(ASSETS.get(id).data)); addHist(cur,'doc','ลบเอกสารจัดซื้อ '+d.name); await saveAsset(id,cur); el.remove(); openAsset(id); toast('ลบเอกสารแล้ว'); }catch(e){ alert('ลบไม่สำเร็จ: '+(e.message||e)); } });
    $$('[data-phdel]',el).forEach(b=>b.onclick=async()=>{ const s=+b.dataset.phdel, ph=ASSETS.get(id).data.photos[s]; if(!ph) return;
      if(!confirm(`ลบรูปที่ ${s}?\n${ph.storage==='drive'?'ไฟล์ในไดรฟ์จะย้ายไปถังขยะ (กู้คืนได้ภายใน 30 วัน)':'ไฟล์ในระบบจะถูกลบ'}`)) return;
      try{ if(ph.storage==='drive') await driveCall({action:'trash',id:ph.fileId}); else if(ph.bucket==='ast-photo'){ const {error}=await APP.sb.storage.from('ast-photo').remove([ph.path]); if(error) throw error; }
        const cur=JSON.parse(JSON.stringify(ASSETS.get(id).data)); cur.photos=Object.assign({},cur.photos); delete cur.photos[s]; addHist(cur,'photo','ลบรูปที่ '+s); await saveAsset(id,cur); el.remove(); openAsset(id); toast('ลบรูปแล้ว'); }catch(e){ alert('ลบไม่สำเร็จ: '+(e.message||e)); } });
    if($('#docIn',el)) $('#docIn',el).onchange=async()=>{ const fs=[...$('#docIn',el).files]; if(!fs.length) return; const type=$('#docType',el).value; const err=[];
      for(const f of fs){ try{ await attachProcDoc([id],f,ASSETS.get(id).data,type); }catch(e){ err.push(f.name+': '+(e.message||e)); } }
      if(err.length) alert('แนบไม่สำเร็จ:\n'+err.join('\n')); el.remove(); openAsset(id); };
  } else $$('.phIn',el).forEach(i=>i.disabled=true);
  const pend=[];
  if(!id){ const drawPend=()=>{ $('#pendDocs',el).innerHTML=pend.map((p,i)=>`<div class="small">📎 ${E(p.file.name)} <span class="muted">${E(p.type)} · รอส่งเมื่อบันทึก</span> <button class="b sm" data-pdx="${i}">เอาออก</button></div>`).join(''); if($('#noDocs',el)) $('#noDocs',el).style.display=pend.length?'none':''; $$('[data-pdx]',el).forEach(b=>b.onclick=()=>{ pend.splice(+b.dataset.pdx,1); drawPend(); }); };
    $('#docIn',el).onchange=()=>{ const type=$('#docType',el).value; for(const f of $('#docIn',el).files){ if(f.size>15*1024*1024){ alert(f.name+' ใหญ่เกิน 15 MB'); continue; } pend.push({file:f,type}); } $('#docIn',el).value=''; drawPend(); }; }
  $('#fSave',el).onclick=async()=>{
    const g=i=>$('#'+i,el).value.trim();
    const n=Object.assign({},a,{code:g('fCode'),name:g('fName'),cat:g('fCat'),brand:g('fBrand'),model:g('fModel'),serial:g('fSerial'),spec:g('fSpec'),qty:num(g('fQty'))||1,unit:g('fUnit'),
      acq:g('fAcq'),price:num(g('fPrice')),life:g('fLife')?num(g('fLife')):'',poNo:g('fPo'),docNo:g('fDoc'),payDoc:g('fPay'),vendor:g('fVendor'),vendorAddr:g('fVAddr'),vendorTel:g('fVTel'),warrantyEnd:g('fWarr'),
      funds:$$('.fFund:checked',el).map(c=>c.value),methods:$$('.fMeth:checked',el).map(c=>c.value),methodOther:g('fMethOther'),
      building:g('fBld'),floor:g('fFloor'),room:g('fRoom'),place:g('fPlace'),owner:g('fOwner'),section:g('fSection'),status:g('fStatus'),note:g('fNote'),
      gfmis:(a.gfmis||[]).filter(x=>x.no||x.docNo),qrLinks:(a.qrLinks||[]).filter(x=>x.value)});
    if(!n.name) return alert('กรอกชื่อครุภัณฑ์'); if(!n.cat) return alert('เลือกประเภท'); if(!n.acq) return alert('กรอกวันที่ได้มา');
    if(n.code){ const dup=list().find(r=>r.id!==id&&C.norm(r.data.code)===C.norm(n.code)); if(dup&&!(n.legacyDup&&a.code===n.code)) return alert('เลขครุภัณฑ์นี้มีอยู่แล้ว: '+dup.data.name); if(n.legacyDup&&a.code!==n.code) delete n.legacyDup; }
    if(n.lifeFlag&&n.life!==a.life) delete n.lifeFlag;
    applyReview(id,a,n);
    const old=a; const ch=[];
    [['code','เลข'],['building','อาคาร'],['floor','ชั้น'],['room','ห้อง'],['owner','ผู้รับผิดชอบ'],['section','ส่วน/งาน'],['status','สถานะ'],['price','ราคา'],['acq','วันที่ได้มา'],['life','อายุ']].forEach(([k,t])=>{ if(id&&String(old[k]??'')!==String(n[k]??'')) ch.push(`${t}: ${old[k]??''} → ${n[k]??''}`); });
    if(!id) addHist(n,'create','ลงทะเบียนใหม่'); else if(ch.length) addHist(n,'edit',ch.join(' · '));
    $('#fSave',el).disabled=true;
    try{ const row=await saveAsset(id,n); if(n.code&&n.code!==old.code) await bumpCounter(n.code); toast('บันทึกแล้ว');
      if(!id&&pend.length){ const err=[]; for(const p of pend){ try{ await attachProcDoc([row.id],p.file,n,p.type); }catch(e){ err.push(p.file.name+': '+(e.message||e)); } }
        if(err.length) alert('บันทึกครุภัณฑ์แล้ว แต่ส่งเอกสารไม่สำเร็จ '+err.length+' ไฟล์ (แนบใหม่ได้ในหน้าครุภัณฑ์):\n'+err.join('\n')); }
      el.remove(); if(APP.tab==='list'||APP.tab==='number') render(); if(!id) openAsset(row.id); }
    catch(e){ $('#fSave',el).disabled=false; alert('บันทึกไม่สำเร็จ: '+(e.message||e)); }
  };
  if($('#fPrint',el)) $('#fPrint',el).onclick=()=>printMenu([id]);
  $$('.fLabel',el).forEach(b=>b.onclick=()=>PRINT.labels([id],b.dataset.sz));
  if($('#rvOk',el)) $('#rvOk',el).onclick=async()=>{ const cur=JSON.parse(JSON.stringify(A(id))); cur.review=Object.assign({},cur.review,{st:'ok',by:APP.me,at:new Date().toISOString(),note:''}); addHist(cur,'review','ตรวจแล้ว ถูกต้อง'); try{ await saveAsset(id,cur); toast('ตรวจแล้ว'); el.remove(); render(); }catch(e){ alert(e.message); } };
  if($('#rvBack',el)) $('#rvBack',el).onclick=async()=>{ const why=prompt('เหตุผลที่ส่งกลับให้แก้ (เจ้าหน้าที่จะเห็นข้อความนี้)'); if(!why) return; const cur=JSON.parse(JSON.stringify(A(id))); cur.review=Object.assign({},cur.review,{st:'returned',by:APP.me,at:new Date().toISOString(),note:why.trim()}); addHist(cur,'review','ส่งกลับให้แก้: '+why.trim()); try{ await saveAsset(id,cur); toast('ส่งกลับแล้ว'); el.remove(); render(); }catch(e){ alert(e.message); } };
  if($('#fDisp',el)) $('#fDisp',el).onclick=()=>{ el.remove(); newDisposal([id]); };
  if($('#fVoid',el)) $('#fVoid',el).onclick=async()=>{ const why=prompt('เหตุผลที่ยกเลิก (เช่น ลงซ้ำ/ลงผิด) — รายการจะถูกซ่อน ไม่ถูกลบจริง'); if(!why) return; const cur=JSON.parse(JSON.stringify(a)); cur.voided=true; addHist(cur,'void','ยกเลิกรายการ: '+why); try{ await saveAsset(id,cur); el.remove(); render(); }catch(e){ alert(e.message); } };
}
function printMenu(ids){ const el=ov('พิมพ์ทะเบียน',`<p>${ids.length} รายการ</p><div class="row"><button class="b" data-p="control">ทะเบียนคุมทรัพย์สิน (หน้า+หลัง)</button><button class="b" data-p="controlFront">ทะเบียนคุมทรัพย์สิน (เฉพาะด้านหน้า)</button><button class="b" data-p="register">ทะเบียนครุภัณฑ์</button><button class="b" data-p="repair">ประวัติการซ่อมบำรุง</button><button class="b" data-p="all">ทั้ง 3 แบบต่อกัน</button></div>`);
  $$('[data-p]',el).forEach(b=>b.onclick=()=>{ PRINT.forms(ids,b.dataset.p); }); }
function codeHint(el,id){ const c=$('#fCode',el).value.trim(); const h=$('#fCodeHint',el); if(!c){ h.textContent='ยังไม่มีเลข → บันทึกเป็น "รอกำหนดเลข" ได้'; return; }
  const dup=list().find(r=>r.id!==id&&C.norm(r.data.code)===C.norm(c)); h.innerHTML=dup?`<span class="err">ซ้ำกับ: ${E(dup.data.name)}</span>`:'ไม่ซ้ำ'; }
/* ===== ค้นหารหัสจากชื่อ (หน้าแก้ไขครุภัณฑ์ · เฉพาะผู้มีสิทธิ์กำหนดเลข) =====
   รูปแบบ วพบ.สร.0000-000-0000-NN/YY  (NN = ลำดับของรหัสนั้นในปีงบ, YY = ปีงบ 2 หลัก)
   ระยะที่ 1: รหัสจากครุภัณฑ์ในทะเบียน จัดกลุ่มด้วยรหัส 11 หลัก 0000-000-0000 ที่ดึงจากเลขทุกรูปแบบ
     (เลขเก่า เช่น "50 วพบ.สร.7440-001-0001", "วพบ.สร.7440-001-0001/214", "4 วพ.สร.4110-001-0001")
     เลขที่ไม่มีรหัสครบ 11 หลักไม่แสดง · เสนอเสมอเป็น วพบ.สร.รหัส11หลัก-NN/YY
     NN นับเฉพาะเลขแบบใหม่ของรหัสนั้นในปีงบปัจจุบัน (counterInfo กับ prefix แบบใหม่)
   ระยะที่ 2: เพิ่มไฟล์ assets/fsn-catalog.js (โหลดหลัง app.js ใน index.html) ที่กำหนด
     FSN_CATALOG=[{code:'7440-001-0001', name:'ชื่อตามคู่มือ', cat:'ประเภท (ถ้ามี)'}, ...]
     หรือระบุ prefix เต็ม {prefix:'วพบ.สร.7440-001-0001-', name:'...'} — ระบบรวมกับรหัสในทะเบียนให้เอง */
const CF_MIN=2, CF_MAX=10, CF_PRE='วพบ.สร.';
const cfNs=s=>C.norm(s).replace(/\s+/g,'');           // ตัดช่องว่างทั้งหมด (ภาษาไทยมักเว้นวรรคไม่ตรงกัน)
function cfCatalog(){ const c=typeof FSN_CATALOG!=='undefined'?FSN_CATALOG:globalThis.FSN_CATALOG; return Array.isArray(c)?c:[]; }
const CF_RE=/(\d{4}-\d{3}-\d{4})/;
const cfKey=code=>{ const m=CF_RE.exec(String(code||'')); return m?m[1]:''; };      // รหัส 11 หลัก หรือ '' ถ้าไม่ครบ
const cfPrefixOf=k=>CF_PRE+k+'-';                                                   // prefix แบบใหม่ วพบ.สร.0000-000-0000-
function cfPrefix(c){ const k=cfKey(c.code)||cfKey(c.prefix); return k?cfPrefixOf(k):''; }
function codeGroups(){ const m=new Map();
  const grp=p=>{ let g=m.get(p); if(!g) m.set(p,g={prefix:p,count:0,names:new Map(),words:new Set([p,p.slice(CF_PRE.length,-1)]),catName:''}); return g; };
  list().forEach(r=>{ const a=r.data, k=cfKey(a.code); if(!k) return; const g=grp(cfPrefixOf(k)); g.count++;
    const nm=String(a.name||'').trim(); if(nm) g.names.set(nm,(g.names.get(nm)||0)+1);
    [a.name,a.brand,a.model,a.cat].forEach(w=>{ w=String(w||'').trim(); if(w) g.words.add(w); }); });
  cfCatalog().forEach(c=>{ if(!c) return; const p=cfPrefix(c); if(!p) return; const g=grp(p); const nm=String(c.name||'').trim();
    if(nm){ g.catName=g.catName||nm; g.words.add(nm); } if(c.cat) g.words.add(String(c.cat)); });
  return [...m.values()].map(g=>({prefix:g.prefix,count:g.count,catName:g.catName,
    samples:[...g.names.entries()].sort((x,y)=>y[1]-x[1]||x[0].localeCompare(y[0],'th')).slice(0,2).map(x=>x[0]),
    text:[...g.words].join(' ')})); }
function codeMatch(text,q){ const ts=C.terms(q); if(!ts.length) return false; if(C.matchAll(text,ts)) return true;
  const t=cfNs(text); return ts.every(x=>t.includes(cfNs(x)))||t.includes(cfNs(q)); }
function codeSearch(groups,q){ if(cfNs(q).length<CF_MIN) return [];
  return groups.filter(g=>codeMatch(g.text,q)).sort((a,b)=>b.count-a.count||a.prefix.localeCompare(b.prefix,'th',{numeric:true})).slice(0,CF_MAX); }
function codeNextFor(prefix){ const yy=String(curFY()).slice(-2); const ctr=counterInfo(prefix,yy); return C.nextCode(prefix,yy,ctr.last,ctr.width); }
function codeFindBox(el,id){ const inp=$('#fFindQ',el), out=$('#fFindR',el); if(!inp||!out||!APP.canNum) return; let groups=null, t;
  const mk=(tag,cls,txt)=>{ const n=document.createElement(tag); if(cls) n.className=cls; if(txt!=null) n.textContent=txt; return n; };
  const draw=()=>{ out.textContent=''; const q=inp.value; if(cfNs(q).length<CF_MIN) return; groups=groups||codeGroups(); const rs=codeSearch(groups,q);
    if(!rs.length){ out.appendChild(mk('div','small muted','ไม่พบรหัสที่ตรงกับคำค้น — พิมพ์เลขเองหรือกด "เสนอเลขถัดไป"')); return; }
    rs.forEach(g=>{ const next=codeNextFor(g.prefix); const b=mk('button','b sm cfind-i'); b.type='button';
      const l1=mk('div'); l1.appendChild(mk('b',null,g.prefix)); l1.appendChild(document.createTextNode(' · '+(g.count?'ใช้แล้ว '+intc(g.count)+' รายการ':'ยังไม่มีในทะเบียน')));
      const l2=mk('div','muted',(g.samples.length?g.samples.join(' / '):(g.catName||'')));
      const l3=mk('div'); l3.appendChild(document.createTextNode('เลขถัดไปปีงบนี้: ')); l3.appendChild(mk('b',null,next));
      b.appendChild(l1); if(l2.textContent) b.appendChild(l2); b.appendChild(l3);
      b.onclick=()=>{ const v=codeNextFor(g.prefix); $('#fCode',el).value=v; codeHint(el,id); inp.value=''; out.textContent=''; toast('ใส่เลข '+v+' แล้ว — ตรวจแล้วกด "บันทึก"'); };
      out.appendChild(b); }); };
  inp.oninput=()=>{ clearTimeout(t); t=setTimeout(draw,150); };
  inp.onkeydown=e=>{ if(e.key==='Escape'){ inp.value=''; out.textContent=''; } };
}
function suggestCode(el,a){
  const cur=$('#fCode',el).value.trim(); let sp=C.splitCode(cur); const yy=String(curFY()).slice(-2);
  let prefix=sp?sp.prefix:'', year=sp&&sp.year?sp.year:yy;
  const pf=prompt('รหัสหน้า (ทุกอย่างก่อนเลขลำดับ) เช่น วพบ.สร.7440-001-0001-',prefix||'วพบ.สร.'); if(pf==null) return; prefix=pf;
  const y=prompt('ปี (2 หลัก ท้าย /)',year); if(y==null) return; year=y.trim();
  const ctr=counterInfo(prefix,year); $('#fCode',el).value=C.nextCode(prefix,year,ctr.last,ctr.width); codeHint(el,null);
}
function counterInfo(prefix,year){ const k=C.counterKey(prefix,year), c=KV.counter[k]; const m=C.maxRunFrom(list().map(r=>r.data.code),prefix,year);
  const last=Math.max(c?num(c.last):0,c&&c.manual?0:m.max); return {key:k,last:c&&c.manual?num(c.last):last,width:c?c.width||m.width:m.width,saved:c,maxInData:m.max}; }
async function bumpCounter(code){ const s=C.splitCode(code); if(!s||!APP.canNum) return; const k=C.counterKey(s.prefix,s.year); const c=KV.counter[k]||{prefix:s.prefix,year:s.year,last:0,width:s.width,history:[]};
  const n=parseInt(s.run,10); if(n>num(c.last)){ const d=Object.assign({},c,{last:n,width:s.width}); try{ await saveKV('counter',k,d,(t,m)=>Object.assign({},t,{last:Math.max(num(t.last),num(m.last))})); }catch(e){} } }
function moveDialog(ids){
  const st=S(); const el=ov('ย้ายที่ตั้ง / เปลี่ยนผู้รับผิดชอบ ('+ids.length+' รายการ)',`${peopleList()}<p class="small muted">เว้นว่างช่องที่ไม่ต้องการเปลี่ยน</p><div class="grid">
    <label class="f">อาคาร<input id="mB" list="dlB2"><datalist id="dlB2">${st.buildings.map(b=>`<option>${E(b)}</option>`).join('')}</datalist></label><label class="f">ชั้น<input id="mF"></label><label class="f">ห้อง / บริเวณ<input id="mR"></label>
    <label class="f">ผู้รับผิดชอบ<input id="mO" list="dlPeople"></label><label class="f">ส่วน / งาน<input id="mS"></label><label class="f w2">เหตุผล / เลขที่เอกสาร<input id="mWhy"></label></div>`,`<button class="b p" id="mGo">บันทึก</button>`);
  $('#mGo',el).onclick=async()=>{ const v={building:$('#mB',el).value.trim(),floor:$('#mF',el).value.trim(),room:$('#mR',el).value.trim(),owner:$('#mO',el).value.trim(),section:$('#mS',el).value.trim()}; const why=$('#mWhy',el).value.trim();
    if(!Object.values(v).some(Boolean)) return alert('ยังไม่ได้กรอกค่าที่จะเปลี่ยน'); $('#mGo',el).disabled=true; let ok=0,bad=0;
    for(const id of ids){ const a=JSON.parse(JSON.stringify(A(id))); const ch=[]; Object.entries(v).forEach(([k,x])=>{ if(x&&a[k]!==x){ ch.push(`${k==='owner'?'ผู้รับผิดชอบ':k==='section'?'ส่วน/งาน':k==='building'?'อาคาร':k==='floor'?'ชั้น':'ห้อง'}: ${a[k]||'-'} → ${x}`); a[k]=x; } });
      if(!ch.length) continue; addHist(a,'move',ch.join(' · ')+(why?' ('+why+')':'')); try{ await saveAsset(id,a); ok++; }catch(e){ bad++; } }
    el.remove(); toast(`บันทึก ${ok} รายการ${bad?` ไม่สำเร็จ ${bad}`:''}`); render(); };
}

/* ---------- รูปและไฟล์ ---------- */
function resizeImage(file,maxSide,maxKB){ return new Promise((res,rej)=>{ const img=new Image(); img.onload=()=>{ let w=img.width,h=img.height,s=Math.min(1,maxSide/Math.max(w,h)); w=Math.round(w*s); h=Math.round(h*s);
  const cv=document.createElement('canvas'); cv.width=w; cv.height=h; cv.getContext('2d').drawImage(img,0,0,w,h); let q=.8;
  const tryQ=()=>cv.toBlob(b=>{ if(b.size/1024>maxKB&&q>.35){ q-=.1; tryQ(); } else res(b); },'image/jpeg',q); tryQ(); URL.revokeObjectURL(img.src); }; img.onerror=()=>rej(new Error('อ่านรูปไม่ได้')); img.src=URL.createObjectURL(file); }); }
const readText=f=>new Promise((r,j)=>{ const fr=new FileReader(); fr.onload=()=>r(String(fr.result)); fr.onerror=()=>j(new Error('อ่านไฟล์ไม่ได้')); fr.readAsText(f,'utf-8'); });
const blobToB64=b=>new Promise(r=>{ const fr=new FileReader(); fr.onload=()=>r(String(fr.result).split(',')[1]); fr.readAsDataURL(b); });
function safeName(s){ return String(s||'ไม่มีเลข').replace(/[\\/:*?"<>|#%&{}$!'@+`=]/g,'-').replace(/\s+/g,' ').trim(); }
async function driveCall(payload){
  const url=S().driveUrl; if(!url) throw new Error('ยังไม่ได้ตั้งค่าลิงก์สคริปต์ Google Drive (เมนูตั้งค่า)');
  const {data:{session}}=await APP.sb.auth.getSession(); payload.token=session&&session.access_token;
  const r=await fetch(url,{method:'POST',body:JSON.stringify(payload),headers:{'Content-Type':'text/plain;charset=utf-8'}});
  const j=await r.json(); if(!j.ok) throw new Error(j.error||'สคริปต์ไดรฟ์ตอบผิดพลาด'); return j; }
async function uploadPhoto(id,a,slot,file){
  const st=S(); const usesDrive=slot>1||(a.photos&&a.photos[slot]&&a.photos[slot].storage==='drive')||st.allPhotosDrive;
  if(!usesDrive){ const b=await resizeImage(file,640,st.photoMaxKB||50); return await putPhoto1(id,b); }
  const b=await resizeImage(file,1600,500);
  const j=await driveCall({action:'upload',kind:'photo',folder:['รูปครุภัณฑ์',a.cat||'ไม่ระบุประเภท'],name:`${safeName(a.code)}_${slot}.jpg`,mime:'image/jpeg',data:await blobToB64(b)});
  return {storage:'drive',fileId:j.id,at:todayISO()};
}
async function putPhoto1(id,blob){ const path=`${id}_1.jpg`;
  const {error}=await APP.sb.storage.from('ast-photo').upload(path,blob,{upsert:true,contentType:'image/jpeg'}); if(error) throw error; return {storage:'supabase',bucket:'ast-photo',path,at:new Date().toISOString()}; }
const PHCACHE={};
async function photoURL(ph){ if(!ph) return null; const k=ph.path||ph.fileId; if(PHCACHE[k]) return PHCACHE[k];
  if(ph.storage==='supabase'&&ph.bucket==='ast-photo'){ return PHCACHE[k]=APP.sb.storage.from('ast-photo').getPublicUrl(ph.path).data.publicUrl+'?t='+encodeURIComponent(ph.at||''); }
  if(ph.storage==='supabase'){ const {data,error}=await APP.sb.storage.from('ast-files').createSignedUrl(ph.path,3600); if(error) throw error; return PHCACHE[k]=data.signedUrl+'&t='+(ph.at||''); }
  const j=await driveCall({action:'get',id:ph.fileId}); return PHCACHE[k]='data:'+(j.mime||'image/jpeg')+';base64,'+j.data; }
async function showPhoto(ph,box){ try{ const u=await photoURL(ph); box.outerHTML=`<img class="photo" src="${E(u)}" alt="รูปครุภัณฑ์" id="${box.id}">`; }catch(e){ box.textContent='โหลดรูปไม่ได้'; } }
async function openDriveFile(fileId,mime){ try{ toast('กำลังเปิดไฟล์…'); const j=await driveCall({action:'get',id:fileId}); const bin=atob(j.data); const u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
  const url=URL.createObjectURL(new Blob([u8],{type:j.mime||mime||'application/pdf'})); window.open(url,'_blank'); }catch(e){ alert('เปิดไฟล์ไม่ได้: '+e.message); } }
const DOC_TYPES=['ใบสั่งซื้อ/สัญญา','ใบเสนอราคา','ใบส่งของ/ใบแจ้งหนี้','ใบตรวจรับพัสดุ','บันทึกขออนุมัติ/รายงานขอซื้อ','ใบสำคัญ/หลักฐานการจ่าย','เอกสารอื่น'];
async function attachProcDoc(ids,file,a,type){
  type=type||'เอกสารอื่น'; const ext=(file.name.split('.').pop()||'').toLowerCase();
  const mime=file.type||({pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png'})[ext]||'';
  if(!/^(application\/pdf|image\/jpeg|image\/png)$/.test(mime)) throw new Error('รับเฉพาะไฟล์ PDF/JPG/PNG');
  const fy=fyOf(a.acq)||curFY(); const po=a.poNo||'ไม่มีเลขที่ใบสั่ง';
  if(file.size>15*1024*1024) throw new Error('ไฟล์ใหญ่เกิน 15 MB');
  toast('กำลังส่งเอกสาร…',30000);
  const j=await driveCall({action:'upload',kind:'doc',folder:['เอกสารจัดซื้อครุภัณฑ์','ปีงบ '+fy,safeName(po)],name:safeName(type.replace(/\//g,'-')+' '+(a.code||a.name)+' '+file.name.replace(/\.[^.]+$/,''))+'.'+(ext||'pdf'),mime,data:await blobToB64(file)});
  const id=uid(); await saveKV('procdoc',id,{name:file.name,type,poNo:a.poNo||'',fy,fileId:j.id,mime,assetIds:ids,at:new Date().toISOString(),by:APP.me}); toast('แนบเอกสารแล้ว');
}

/* ---------- กำหนดเลข ---------- */
VIEWS.number=el=>{
  const yy=String(curFY()).slice(-2);
  const keys=new Map(); Object.values(KV.counter||{}).forEach(c=>keys.set(C.counterKey(c.prefix,c.year),{prefix:c.prefix,year:c.year}));
  list().forEach(r=>{ const s=C.splitCode(r.data.code); if(s&&s.year&&(s.year===yy||s.year===String(+yy-1).padStart(2,'0'))) keys.set(C.counterKey(s.prefix,s.year),{prefix:s.prefix,year:s.year}); });
  const rows=[...keys.values()].map(k=>Object.assign(k,counterInfo(k.prefix,k.year))).sort((a,b)=>b.year.localeCompare(a.year)||a.prefix.localeCompare(b.prefix,'th',{numeric:true}));
  const pend=list().filter(r=>!r.data.code&&!C.OUT_STATUS[r.data.status]);
  el.innerHTML=`<div class="card"><h3 style="margin-top:0">เลขครุภัณฑ์ล่าสุด (ปีงบ 25${yy} และปีก่อน)</h3>
  <p class="small muted">เลขถัดไป = เลขท้ายสุดก่อน /ปี เพิ่มขึ้น 1 · แก้ "เลขล่าสุด" ได้เมื่อมีเอกสารแทรก/ข้ามเลข (บันทึกเหตุผล) ${APP.canNum?'':'· <b>บัญชีนี้ดูได้อย่างเดียว</b>'}</p>
  <table class="t"><thead><tr><th>รหัสหน้า</th><th>ปี</th><th class="num">เลขล่าสุด</th><th>เลขถัดไป</th><th class="num">เลขสูงสุดในทะเบียน</th><th></th></tr></thead><tbody>
  ${rows.map(r=>`<tr><td>${E(r.prefix)}</td><td>${E(r.year)}</td><td class="num"><b>${r.last}</b>${r.saved&&r.saved.manual?' <span class="tag warn">แก้เอง</span>':''}</td><td>${E(C.nextCode(r.prefix,r.year,r.last,r.width))}</td><td class="num">${r.maxInData}</td><td>${APP.canNum?`<button class="b sm" data-ed="${E(r.key)}">แก้เลขล่าสุด</button>`:''}</td></tr>`).join('')||'<tr><td colspan="6" class="muted">ยังไม่มีเลขรูปแบบ …/ปี</td></tr>'}
  </tbody></table>${APP.canNum?'<button class="b sm" id="nAdd" style="margin-top:8px">+ เพิ่มรหัสหน้าใหม่</button>':''}</div>
  <div class="card"><h3 style="margin-top:0">ครุภัณฑ์รอกำหนดเลข (${pend.length})</h3>
  <table class="t"><thead><tr><th>รายการ</th><th>ประเภท</th><th>ได้มา</th><th class="num">ราคา</th><th>เลขที่ใบสั่ง</th></tr></thead><tbody>
  ${pend.map(r=>`<tr class="click" data-id="${r.id}"><td>${E(r.data.name)}</td><td>${E(r.data.cat)}</td><td>${E(dTH(r.data.acq))}</td><td class="num">${money(r.data.price)}</td><td>${E(r.data.poNo)}</td></tr>`).join('')||'<tr><td colspan="5" class="muted">ไม่มี</td></tr>'}</tbody></table></div>
  ${(()=>{ const have=new Set(list().map(r=>C.norm(r.data.code))); const cu=REPCUSTOM.filter(c=>!c.code||!have.has(C.norm(c.code)));
    return `<div class="card"><h3 style="margin-top:0">ครุภัณฑ์ที่ระบบทะเบียนคุมการแจ้งซ่อมเพิ่มเอง แต่ยังไม่อยู่ในทะเบียนนี้ (${cu.length})</h3>
    <p class="small muted">ตรวจว่าควรลงทะเบียนหรือไม่ · กด "ลงทะเบียน" ระบบเปิดแบบฟอร์มพร้อมข้อมูลที่มี (ตรวจและแก้ก่อนบันทึก) · ${REPAIRS.size||REPCUSTOM.length?'':'อ่านระบบแจ้งซ่อมไม่ได้ (ต้องมีสิทธิ์ระบบนั้นด้วย)'}</p>
    <table class="t"><thead><tr><th>เลขที่ระบบแจ้งซ่อมบันทึก</th><th>รายการ</th><th>ยี่ห้อ / รุ่น / S/N</th><th>ที่ตั้ง</th><th class="num">ราคา</th><th></th></tr></thead><tbody>
    ${cu.map((c,i)=>`<tr><td>${E(c.code||'—')}</td><td>${E(c.name)}${c.disposed?' <span class="tag warn">ระบบแจ้งซ่อมบันทึกว่าแทงชำรุด</span>':''}${c.note?`<div class="small muted">${E(c.note)}</div>`:''}</td><td class="small">${E([c.brand,c.model,c.serial?'S/N '+c.serial:''].filter(Boolean).join(' '))}</td><td class="small">${E([c.building,c.floor?'ชั้น '+c.floor:'',c.room].filter(Boolean).join(' '))}</td><td class="num">${money(c.price)}</td><td>${APP.role==='backup'?'':`<button class="b sm" data-cureg="${i}">ลงทะเบียน</button>`}</td></tr>`).join('')||'<tr><td colspan="6" class="muted">ไม่มี</td></tr>'}</tbody></table></div>`; })()}`;
  $$('[data-cureg]',el).forEach(b=>b.onclick=()=>{ const have=new Set(list().map(r=>C.norm(r.data.code))); const c=REPCUSTOM.filter(c=>!c.code||!have.has(C.norm(c.code)))[+b.dataset.cureg]; if(!c) return;
    PREFILL={code:'',codeOrig:c.code||'',name:c.name||'',brand:c.brand||'',model:c.model||'',serial:c.serial||'',cat:c.cat&&CATS.includes(c.cat)?c.cat:'',price:c.price===''||c.price==null?'':c.price,acq:c.acqDate||'',building:c.building||'',floor:c.floor||'',room:c.room||'',note:[c.note,'ลงทะเบียนจากรายการที่ระบบทะเบียนคุมการแจ้งซ่อมเพิ่มเอง'+(c.code?' (เลขเดิม '+c.code+')':'')].filter(Boolean).join(' · ')};
    openAsset(null); });
  $$('tr[data-id]',el).forEach(tr=>tr.onclick=()=>openAsset(tr.dataset.id));
  $$('[data-ed]',el).forEach(b=>b.onclick=async()=>{ const r=rows.find(x=>x.key===b.dataset.ed); const v=prompt(`เลขล่าสุดของ ${r.prefix}…/${r.year} (ตอนนี้ ${r.last})`,r.last); if(v==null) return; const why=prompt('เหตุผล (เช่น มีเอกสารแทรก/ข้ามเลข)'); if(!why) return;
    const c=Object.assign({prefix:r.prefix,year:r.year,width:r.width,history:[]},KV.counter[r.key]||{}); c.history=(c.history||[]).concat([{at:new Date().toISOString(),by:APP.me,from:r.last,to:num(v),why}]); c.last=num(v); c.manual=true;
    try{ await saveKV('counter',r.key,c); render(); }catch(e){ alert(e.message); } });
  if($('#nAdd',el)) $('#nAdd',el).onclick=async()=>{ const p=prompt('รหัสหน้า (ทุกอย่างก่อนเลขลำดับ) เช่น วพบ.สร.7440-001-0001-'); if(!p) return; const y=prompt('ปี (2 หลัก)',yy); if(!y) return; const l=prompt('เลขล่าสุดที่ใช้ไปแล้ว','0'); const w=prompt('จำนวนหลักของเลขลำดับ','2');
    try{ await saveKV('counter',C.counterKey(p,y),{prefix:p,year:y,last:num(l),width:num(w)||2,manual:true,history:[{at:new Date().toISOString(),by:APP.me,to:num(l),why:'เพิ่มรหัสหน้าใหม่'}]}); render(); }catch(e){ alert(e.message); } };
};

/* ---------- ค่าเสื่อมราคา ---------- */
const DS={fy:null,grp:'all',cat:''};
VIEWS.dep=el=>{
  const fys=[]; for(let f=curFY();f>=2540;f--) fys.push(f); if(!DS.fy) DS.fy=curFY()-(new Date().getMonth()+1>=10&&new Date().getMonth()+1<=12?1:0);
  const cats=[...new Set(list().map(r=>r.data.cat||'ไม่ระบุ'))].sort((a,b)=>a.localeCompare(b,'th'));
  el.innerHTML=`<div class="card"><div class="row">ปีงบประมาณ <select id="dFy">${fys.map(f=>`<option ${f===DS.fy?'selected':''}>${f}</option>`).join('')}</select>
    <select id="dGrp"><option value="all">ทั้งหมด (ค่าเสื่อมรายตัว — พัสดุ)</option><option value="fin">ถึงเกณฑ์ (ส่งการเงิน)</option><option value="low">ต่ำกว่าเกณฑ์</option></select>
    <select id="dCat"><option value="">ทุกประเภท</option>${cats.map(c=>`<option ${DS.cat===c?'selected':''}>${E(c)}</option>`).join('')}</select>
    <button class="b p" id="dFin">รายงานค่าเสื่อมส่งการเงิน (ก่อน/ตั้งแต่ปีงบ 2563)</button><button class="b" id="dXls">ส่งออก Excel รายตัว</button><button class="b" id="dPrint">พิมพ์ทะเบียนคุมทรัพย์สินตามที่กรอง</button></div>
    <p class="small muted">ค่าเสื่อมคิด ณ 30 ก.ย. ของปีงบที่เลือก · เส้นตรง · ได้รับวันที่ 1–15 นับเดือนนั้นเต็มเดือน 16 ขึ้นไปนับเดือนถัดไป · ปีสุดท้ายคงมูลค่า 1 บาท · เกณฑ์ส่งการเงินตามปีงบที่ได้มา (ตั้งค่า) · ต่ำกว่าเกณฑ์: ค่าเสื่อมทางบัญชีไม่คิด แต่พัสดุคิด</p></div><div id="dRes"></div>`;
  $('#dGrp').value=DS.grp;
  $('#dFy').onchange=e=>{ DS.fy=+e.target.value; drawDep(); }; $('#dGrp').onchange=e=>{ DS.grp=e.target.value; drawDep(); }; $('#dCat').onchange=e=>{ DS.cat=e.target.value; drawDep(); };
  $('#dFin').onclick=()=>PRINT.financeReport(DS.fy); $('#dXls').onclick=()=>PRINT.depXls(depRows(),DS.fy); $('#dPrint').onclick=()=>{ const ids=depRows().map(x=>x.id); if(ids.length>300&&!confirm(`พิมพ์ ${ids.length} แผ่น? (แนะนำให้กรองประเภทก่อน)`)) return; PRINT.forms(ids,'control',DS.fy); };
  drawDep();
};
function depRows(){ const th=S().thresholds; return list().filter(r=>C.inRegisterAt(r.data,DS.fy)).filter(r=>{ const fin=C.isFinanceAsset(r.data,th); return DS.grp==='all'||(DS.grp==='fin'?fin:!fin); }).filter(r=>!DS.cat||(r.data.cat||'ไม่ระบุ')===DS.cat)
  .map(r=>Object.assign({id:r.id,a:r.data,fin:C.isFinanceAsset(r.data,th)},C.depAt(r.data,DS.fy))); }
function drawDep(){
  const rows=depRows(); const by={}; rows.forEach(x=>{ const c=x.a.cat||'ไม่ระบุ'; const o=by[c]=by[c]||{n:0,cost:0,dep:0,acc:0,net:0}; o.n++; o.cost+=C.totalCost(x.a); o.dep+=x.dep; o.acc+=x.acc; o.net+=x.net; });
  const tot=Object.values(by).reduce((s,o)=>({n:s.n+o.n,cost:s.cost+o.cost,dep:s.dep+o.dep,acc:s.acc+o.acc,net:s.net+o.net}),{n:0,cost:0,dep:0,acc:0,net:0});
  const noLife=rows.filter(x=>x.none).length;
  $('#dRes').innerHTML=`<div class="card"><h3 style="margin-top:0">สรุปปีงบ ${DS.fy} (${{all:'ทั้งหมด',fin:'ถึงเกณฑ์',low:'ต่ำกว่าเกณฑ์'}[DS.grp]})</h3>
  <table class="t"><thead><tr><th>ประเภท</th><th class="num">จำนวน</th><th class="num">ราคาทุน</th><th class="num">ค่าเสื่อมประจำปี</th><th class="num">ค่าเสื่อมสะสม</th><th class="num">มูลค่าสุทธิ</th></tr></thead><tbody>
  ${Object.entries(by).sort().map(([c,o])=>`<tr><td>${E(c)}</td><td class="num">${intc(o.n)}</td><td class="num">${money(o.cost)}</td><td class="num">${money(o.dep)}</td><td class="num">${money(o.acc)}</td><td class="num">${money(o.net)}</td></tr>`).join('')}
  <tr style="font-weight:700"><td>รวม</td><td class="num">${intc(tot.n)}</td><td class="num">${money(tot.cost)}</td><td class="num">${money(tot.dep)}</td><td class="num">${money(tot.acc)}</td><td class="num">${money(tot.net)}</td></tr></tbody></table>
  ${noLife?`<p class="small err">คำนวณไม่ได้ ${noLife} รายการ (ไม่มีวันที่ได้มา/ราคา/อายุการใช้งาน) — ดูในทะเบียน ตัวกรอง "อายุใช้งานผิดปกติ/ไม่มี"</p>`:''}</div>
  <div class="card"><h3 style="margin-top:0">รายตัว (แสดง 300 รายการแรก — ส่งออก Excel ได้ครบ)</h3><table class="t"><thead><tr><th>เลขครุภัณฑ์</th><th>รายการ</th><th>ได้มา</th><th class="num">ราคาทุน</th><th class="num">อายุ</th><th class="num">ค่าเสื่อมปีนี้</th><th class="num">สะสม</th><th class="num">สุทธิ</th><th></th></tr></thead><tbody>
  ${rows.slice(0,300).map(x=>`<tr class="click" data-id="${x.id}"><td>${E(x.a.code)}</td><td>${E(x.a.name)}</td><td>${E(dTH(x.a.acq))}</td><td class="num">${money(C.totalCost(x.a))}</td><td class="num">${E(x.a.life)}</td><td class="num">${money(x.dep)}</td><td class="num">${money(x.acc)}</td><td class="num">${money(x.net)}</td><td>${x.fin?'<span class="tag info">สินทรัพย์</span>':'<span class="tag">ต่ำกว่าเกณฑ์</span>'}</td></tr>`).join('')}</tbody></table></div>`;
  $$('#dRes tr[data-id]').forEach(tr=>tr.onclick=()=>openAsset(tr.dataset.id));
}

/* ---------- ตรวจสอบพัสดุประจำปี ---------- */
const RES={ok:'ใช้งานได้',broken:'ชำรุด',deteriorated:'เสื่อมสภาพ',unneeded:'หมดความจำเป็น',notfound:'ไม่พบ'};
let IS={id:null,q:'',show:'all'};
VIEWS.insp=el=>{
  const rounds=Object.entries(KV.insp||{}).sort((a,b)=>b[0].localeCompare(a[0]));
  if(!IS.id&&rounds.length) IS.id=rounds[0][0];
  const R=IS.id?KV.insp[IS.id]:null;
  el.innerHTML=`<div class="card"><div class="row">รอบตรวจ <select id="iSel">${rounds.map(([k,d])=>`<option value="${E(k)}" ${k===IS.id?'selected':''}>ปีงบ ${E(d.fy)}${d.closed?' (ปิดแล้ว)':''}</option>`).join('')||'<option>— ยังไม่มี —</option>'}</select>
    <button class="b" id="iNew">+ เปิดรอบตรวจใหม่</button></div></div><div id="iBody"></div>`;
  $('#iSel').onchange=e=>{ IS.id=e.target.value; render(); };
  $('#iNew').onclick=newInspection;
  if(R) drawInspection(R);
};
async function newInspection(){
  const fy=+prompt('ตรวจสอบพัสดุของปีงบประมาณ (ข้อมูล ณ 30 ก.ย. ของปีงบนี้)',curFY()-1); if(!fy) return;
  const id='FY'+fy; if(KV.insp[id]) return alert('มีรอบตรวจปีงบนี้แล้ว');
  const ids=list().filter(r=>C.inRegisterAt(r.data,fy)).map(r=>r.id);
  try{ await saveKV('insp',id,{fy,assetIds:ids,results:{},order:{no:'',date:''},committee:[{name:'',pos:'',role:'ประธานกรรมการ'},{name:'',pos:'',role:'กรรมการ'},{name:'',pos:'',role:'กรรมการ'}],memo:{no:'',date:''},createdAt:new Date().toISOString(),by:APP.me}); IS.id=id; render(); toast(`เปิดรอบตรวจปีงบ ${fy}: ${ids.length} รายการ`); }catch(e){ alert(e.message); }
}
function mergeInsp(theirs,mine){ const o=Object.assign({},theirs,mine); o.results=Object.assign({},theirs.results||{},mine.results||{}); Object.keys(o.results).forEach(k=>{ const a=(theirs.results||{})[k],b=(mine.results||{})[k]; if(a&&b) o.results[k]=(a.at||'')>(b.at||'')?a:b; }); return o; }
function drawInspection(R){
  const ids=R.assetIds||[], res=R.results||{}; const cnt={}; Object.values(res).forEach(x=>cnt[x.st]=(cnt[x.st]||0)+1); const done=Object.keys(res).filter(k=>ids.includes(k)).length;
  const byPlace={}; ids.forEach(id=>{ const a=A(id); if(!a) return; const p=a.building||'(ไม่ระบุอาคาร)'; const o=byPlace[p]=byPlace[p]||{n:0,d:0}; o.n++; if(res[id]) o.d++; });
  $('#iBody').innerHTML=`<div class="card"><h3 style="margin-top:0">รอบตรวจปีงบ ${R.fy} — ตรวจแล้ว ${intc(done)}/${intc(ids.length)}</h3>
  <div class="kpi">${Object.entries(RES).map(([k,v])=>`<div>${v}<b>${intc(cnt[k]||0)}</b></div>`).join('')}<div>ยังไม่ตรวจ<b>${intc(ids.length-done)}</b></div></div>
  <div class="grid" style="margin-top:10px">${peopleList()}
    <label class="f">คำสั่งแต่งตั้ง ที่<input id="iOno" value="${E(R.order.no)}" placeholder="๕๔/๒๕๖๙"></label><label class="f">ลงวันที่<input id="iOdate" type="date" value="${E(R.order.date)}"></label>
    <label class="f">บันทึกรายงาน ที่<input id="iMno" value="${E(R.memo.no)}"></label><label class="f">ลงวันที่<input id="iMdate" type="date" value="${E(R.memo.date)}"></label>
    ${R.committee.map((c,i)=>`<label class="f">${E(c.role)}<input data-cm="${i}" data-k="name" list="dlPeople" value="${E(c.name)}" placeholder="ชื่อ-สกุล"><input data-cm="${i}" data-k="pos" value="${E(c.pos)}" placeholder="ตำแหน่ง"></label>`).join('')}
  </div><div class="row" style="margin-top:8px"><button class="b" id="iSaveH">บันทึกข้อมูลรอบตรวจ</button>
    <button class="b" id="iSheet">พิมพ์ใบตรวจนับ (ตามอาคาร/ห้อง)</button><button class="b p" id="iReport">พิมพ์รายงานผลการตรวจสอบ</button>
    <button class="b" id="iAllOk">ตั้ง "ใช้งานได้" ให้รายการที่ยังไม่ตรวจ…</button>${R.closed?'<span class="tag">ปิดรอบแล้ว</span>':'<button class="b" id="iClose">ปิดรอบ</button>'}
    <label class="b">แนบรายงานที่ลงนามแล้ว (PDF)<input type="file" id="iScan" accept="application/pdf,image/*" style="display:none"></label>${R.signed?`<a href="#" id="iScanOpen">เปิดรายงานที่ลงนาม</a>`:''}</div>
  <p class="small muted">อาคาร: ${Object.entries(byPlace).map(([p,o])=>`${E(p)} ${o.d}/${o.n}`).join(' · ')}</p></div>
  <div class="card"><div class="row"><input id="iQ" placeholder="ค้นหา/สแกนเลข" value="${E(IS.q)}" style="flex:1"><select id="iShow"><option value="all">ทั้งหมด</option><option value="todo">ยังไม่ตรวจ</option><option value="bad">ชำรุด/เสื่อม/ไม่พบ/หมดความจำเป็น</option></select></div><div id="iList"></div></div>`;
  $('#iShow').value=IS.show;
  const cm=R.committee.map(c=>Object.assign({},c));
  $$('[data-cm]').forEach(i=>i.oninput=()=>{ cm[+i.dataset.cm][i.dataset.k]=i.value.trim(); if(i.dataset.k==='name'){ const p=PEOPLE.find(x=>x[0]===i.value.trim()); if(p){ const pos=$(`[data-cm="${i.dataset.cm}"][data-k="pos"]`); if(!pos.value){ pos.value=p[1]; cm[+i.dataset.cm].pos=p[1]; } } } });
  const saveHead=async()=>{ const d=Object.assign({},KV.insp[IS.id],{order:{no:$('#iOno').value.trim(),date:$('#iOdate').value},memo:{no:$('#iMno').value.trim(),date:$('#iMdate').value},committee:cm}); await saveKV('insp',IS.id,d,mergeInsp); };
  $('#iSaveH').onclick=async()=>{ try{ await saveHead(); toast('บันทึกแล้ว'); }catch(e){ alert(e.message); } };
  $('#iSheet').onclick=()=>PRINT.inspSheet(KV.insp[IS.id]);
  $('#iReport').onclick=async()=>{ try{ await saveHead(); }catch(e){} PRINT.inspReport(KV.insp[IS.id]); };
  $('#iAllOk').onclick=async()=>{ const todo=ids.filter(i=>!res[i]); if(!todo.length) return toast('ไม่มีรายการที่ยังไม่ตรวจ'); if(!confirm(`ตั้งผล "ใช้งานได้" ให้ ${todo.length} รายการที่ยังไม่ตรวจ?\n(ใช้เมื่อกรรมการตรวจครบแล้วและพบใช้งานได้ตามใบตรวจนับ)`)) return;
    const d=JSON.parse(JSON.stringify(KV.insp[IS.id])); const at=new Date().toISOString(); todo.forEach(i=>d.results[i]={st:'ok',at,by:APP.me}); try{ await saveKV('insp',IS.id,d,mergeInsp); render(); }catch(e){ alert(e.message); } };
  if($('#iClose')) $('#iClose').onclick=async()=>{ if(!confirm('ปิดรอบตรวจ? (ยังแก้ผลได้โดยผู้ดูแลสูงสุด) และปรับสถานะครุภัณฑ์ที่ชำรุด/เสื่อม/ไม่พบ/หมดความจำเป็นตามผลตรวจ')) return;
    const d=Object.assign({},KV.insp[IS.id],{closed:true,closedAt:new Date().toISOString()}); try{ await saveKV('insp',IS.id,d,mergeInsp);
      for(const [aid,x] of Object.entries(d.results)){ if(x.st==='ok') continue; const a=A(aid); if(!a||C.OUT_STATUS[a.status]) continue; const st={broken:'broken',deteriorated:'deteriorated',unneeded:'unneeded',notfound:'notfound'}[x.st]; if(st&&a.status!==st){ const n=JSON.parse(JSON.stringify(a)); n.status=st; addHist(n,'insp',`ผลตรวจสอบประจำปี ${R.fy}: ${RES[x.st]}${x.note?' ('+x.note+')':''}`); try{ await saveAsset(aid,n); }catch(e){} } }
      render(); }catch(e){ alert(e.message); } };
  $('#iScan').onchange=async()=>{ const f=$('#iScan').files[0]; if(!f) return; const path=`insp/${IS.id}_signed.${f.name.split('.').pop()}`; const {error}=await APP.sb.storage.from('ast-files').upload(path,f,{upsert:true,contentType:f.type}); if(error) return alert(error.message);
    try{ await saveKV('insp',IS.id,Object.assign({},KV.insp[IS.id],{signed:path}),mergeInsp); toast('แนบแล้ว'); render(); }catch(e){ alert(e.message); } };
  if($('#iScanOpen')) $('#iScanOpen').onclick=async e=>{ e.preventDefault(); const {data}=await APP.sb.storage.from('ast-files').createSignedUrl(KV.insp[IS.id].signed,600); if(data) window.open(data.signedUrl,'_blank'); };
  let t; $('#iQ').oninput=e=>{ clearTimeout(t); t=setTimeout(()=>{ IS.q=e.target.value; drawInspList(); },250); }; $('#iQ').onkeydown=e=>{ if(e.key==='Enter'){ const v=e.target.value.trim(); const r=findByScan(v); if(r) inspDialog(r.id); } };
  $('#iShow').onchange=e=>{ IS.show=e.target.value; drawInspList(); };
  drawInspList();
}
function drawInspList(){
  const R=KV.insp[IS.id], res=R.results||{}, ts=C.terms(IS.q);
  const rows=(R.assetIds||[]).map(id=>ASSETS.get(id)).filter(Boolean).filter(r=>{ const x=res[r.id]; if(IS.show==='todo'&&x) return false; if(IS.show==='bad'&&!(x&&x.st!=='ok')) return false; return !ts.length||C.matchAll(searchText(r),ts); });
  $('#iList').innerHTML=`<p class="small muted">พบ ${intc(rows.length)} (แสดง 200 รายการแรก) — คลิกเพื่อบันทึกผล</p><table class="t"><thead><tr><th>เลข</th><th>รายการ</th><th>ที่ตั้งตามทะเบียน</th><th>ผลตรวจ</th></tr></thead><tbody>
  ${rows.slice(0,200).map(r=>{ const x=res[r.id]; return `<tr class="click" data-id="${r.id}"><td>${E(r.data.code)}</td><td>${E(r.data.name)}</td><td class="small">${E(placeText(r.data))}</td><td>${x?`<span class="tag ${x.st==='ok'?'ok':'bad'}">${RES[x.st]}</span> ${E(x.note||'')}`:'<span class="muted">—</span>'}</td></tr>`; }).join('')}</tbody></table>`;
  $$('#iList tr[data-id]').forEach(tr=>tr.onclick=()=>inspDialog(tr.dataset.id));
}
function inspDialog(aid){
  const R=KV.insp[IS.id]; if(!R) return; if(!(R.assetIds||[]).includes(aid)) return alert('รายการนี้ไม่อยู่ในรอบตรวจนี้');
  const a=A(aid), x=(R.results||{})[aid]||{};
  const el=ov('ผลตรวจ: '+E(a.code),`<p><b>${E(a.name)}</b> ${E([a.brand,a.model].filter(Boolean).join(' '))}<br><span class="small">ที่ตั้งตามทะเบียน: ${E(placeText(a))||'-'}</span></p>
    <div class="row">${Object.entries(RES).map(([k,v])=>`<button class="b ${x.st===k?'p':''}" data-st="${k}">${v}</button>`).join('')}</div>
    <div class="grid" style="margin-top:8px"><label class="f w2">หมายเหตุ / เหตุผล<input id="xNote" value="${E(x.note)}"></label><label class="f w2">ที่ตั้งที่พบ (ถ้าไม่ตรงทะเบียน)<input id="xPlace" value="${E(x.place)}"></label></div>`);
  $$('[data-st]',el).forEach(b=>b.onclick=async()=>{ const d=JSON.parse(JSON.stringify(KV.insp[IS.id])); d.results[aid]={st:b.dataset.st,note:$('#xNote',el).value.trim(),place:$('#xPlace',el).value.trim(),at:new Date().toISOString(),by:APP.me};
    try{ await saveKV('insp',IS.id,d,mergeInsp); el.remove(); drawInspection(KV.insp[IS.id]); }catch(e){ alert(e.message); } });
}

/* ---------- ชำรุด / จำหน่าย ---------- */
const DSTEP=[['report','1. รายงานชำรุด/สูญหาย'],['fact','2. สอบหาข้อเท็จจริง (ข้อ 214)'],['approve','3. อนุมัติจำหน่าย (ข้อ 215/217)'],['act','4. ดำเนินการจำหน่าย'],['writeoff','5. ลงจ่ายออกจากทะเบียน (ข้อ 218)'],['sao','6. แจ้ง สตง. (ภายใน 30 วัน)']];
const DMETH=['ขายทอดตลาด','ขายโดยวิธีเฉพาะเจาะจง','แลกเปลี่ยน','โอน','แปรสภาพหรือทำลาย','จำหน่ายเป็นสูญ'];
VIEWS.disp=el=>{
  const cases=Object.entries(KV.disp||{}).sort((a,b)=>String(b[1].createdAt).localeCompare(String(a[1].createdAt)));
  const waiting=list().filter(r=>['broken','deteriorated','unneeded','lost','notfound'].includes(r.data.status)&&!cases.some(([k,c])=>!c.done&&(c.assetIds||[]).includes(r.id)));
  el.innerHTML=`<div class="card"><h3 style="margin-top:0">รอพิจารณาจำหน่าย (${waiting.length})</h3><p class="small muted">ครุภัณฑ์สถานะ ชำรุด/เสื่อมสภาพ/หมดความจำเป็น/สูญหาย/ไม่พบ ที่ยังไม่อยู่ในเรื่องจำหน่าย</p>
  <table class="t"><thead><tr><th><input type="checkbox" id="wAll"></th><th>เลข</th><th>รายการ</th><th>สถานะ</th><th class="num">ราคา</th><th class="num">ค่าซ่อมสะสม</th></tr></thead><tbody>
  ${waiting.map(r=>`<tr><td><input type="checkbox" class="wSel" value="${r.id}"></td><td>${E(r.data.code)}</td><td>${E(r.data.name)}</td><td>${statusTag(r.data)}</td><td class="num">${money(r.data.price)}</td><td class="num">${money(repairTotal(r.data))}</td></tr>`).join('')||'<tr><td colspan="6" class="muted">ไม่มี</td></tr>'}</tbody></table>
  <div class="row" style="margin-top:8px"><button class="b p" id="wNew">สร้างเรื่องจำหน่ายจากรายการที่เลือก</button><button class="b" id="wPaste">วางเลขครุภัณฑ์หลายเลข</button></div></div>
  <div class="card"><h3 style="margin-top:0">เรื่องจำหน่าย</h3><table class="t"><thead><tr><th>เรื่อง</th><th class="num">รายการ</th><th>ขั้นล่าสุด</th><th>เตือน</th></tr></thead><tbody>
  ${cases.map(([k,c])=>{ const last=[...DSTEP].reverse().find(([s])=>c.steps&&c.steps[s]&&(c.steps[s].date||c.steps[s].skip)); return `<tr class="click" data-k="${E(k)}"><td>${E(c.title)}</td><td class="num">${(c.assetIds||[]).length}</td><td>${last?E(last[1]):'—'}${c.done?' <span class="tag ok">เสร็จ</span>':''}</td><td>${dispWarn(c)}</td></tr>`; }).join('')||'<tr><td colspan="4" class="muted">ยังไม่มี</td></tr>'}</tbody></table></div>`;
  $('#wAll').onchange=e=>$$('.wSel').forEach(c=>c.checked=e.target.checked);
  $('#wNew').onclick=()=>{ const ids=$$('.wSel:checked').map(c=>c.value); if(!ids.length) return toast('ยังไม่ได้เลือก'); newDisposal(ids); };
  $('#wPaste').onclick=()=>pasteCodesDialog();
  $$('tr[data-k]',el).forEach(tr=>tr.onclick=()=>dispDialog(tr.dataset.k));
};
function daysBetween(a,b){ return Math.round((new Date(b)-new Date(a))/86400000); }
function dispWarn(c){ const s=c.steps||{}, w=[];
  if(s.approve&&s.approve.date&&!(s.act&&s.act.date)&&daysBetween(s.approve.date,todayISO())>60) w.push('<span class="tag bad">เกิน 60 วันหลังสั่งการ</span>');
  if(s.writeoff&&s.writeoff.date&&!(s.sao&&s.sao.date)){ const d=30-daysBetween(s.writeoff.date,todayISO()); w.push(`<span class="tag ${d<7?'bad':'warn'}">แจ้ง สตง. ${d>=0?'เหลือ '+d+' วัน':'เลยกำหนด '+(-d)+' วัน'}</span>`); }
  if(s.writeoff&&s.writeoff.date&&(c.assetIds||[]).some(id=>{ const a=A(id); return a&&C.unitPrice(a)>=10000&&(a.gfmis||[]).length&&!c.gfmisCut; })) w.push('<span class="tag warn">รอตัดสินทรัพย์ใน GFMIS</span>');
  return w.join(''); }
/* วางเลขครุภัณฑ์หลายเลข → พบ / ไม่พบ / พบมากกว่า 1 รายการ → ยืนยัน → "ใช้งาน" เปลี่ยนเป็น "ชำรุด" (บันทึกประวัติ) → newDisposal(ids)
   จับคู่กับ data.code แบบไม่สนช่องว่าง · ไม่ลบ/ไม่แก้ข้อมูลอื่น · แสดงข้อความด้วย textContent */
const pcKey=s=>C.norm(s).replace(/\s+/g,'');
function pasteMatch(text,rows,openIds){
  const idx=new Map(); rows.forEach(r=>{ const k=pcKey(r.data.code); if(!k) return; (idx.get(k)||idx.set(k,[]).get(k)).push(r); });
  const seen=new Set(), found=[], missing=[], multi=[];
  String(text||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean).forEach(line=>{ const k=pcKey(line); if(seen.has(k)) return; seen.add(k);
    const hit=idx.get(k)||[]; const why=r=>C.OUT_STATUS[r.data.status]?'จำหน่าย/โอนออกแล้ว':(openIds.has(r.id)?'อยู่ในเรื่องจำหน่ายที่ยังไม่เสร็จแล้ว':'');
    if(!hit.length) missing.push(line); else if(hit.length===1) found.push({line,r:hit[0],skip:why(hit[0])}); else multi.push({line,rs:hit.map(r=>({r,skip:why(r)}))}); });
  return {found,missing,multi}; }
function pasteCodesDialog(){
  const openIds=new Set(); Object.values(KV.disp||{}).forEach(c=>{ if(!c.done) (c.assetIds||[]).forEach(id=>openIds.add(id)); });
  const el=ov('วางเลขครุภัณฑ์หลายเลข',`<p class="small muted">วางเลขครุภัณฑ์ทีละบรรทัด (คัดลอกจาก Excel ได้) ระบบเทียบกับเลขในทะเบียนโดยไม่สนช่องว่าง</p>
    <textarea id="pcText" style="width:100%;min-height:140px" placeholder="วพบ.สร.7440-001-0001-01/69"></textarea>
    <div class="row" style="margin-top:6px"><button class="b" id="pcCheck">ตรวจเลข</button><span class="small muted" id="pcSum"></span></div><div id="pcRes"></div>`,
    `<button class="b p" id="pcOk" disabled>ยืนยัน: เปลี่ยน "ใช้งาน" เป็น "ชำรุด" และสร้างเรื่องจำหน่าย</button>`,true);
  const out=$('#pcRes',el), mk=(tag,cls,txt)=>{ const n=document.createElement(tag); if(cls) n.className=cls; if(txt!=null) n.textContent=txt; return n; };
  const itemText=r=>[r.data.code,r.data.name,STATUS[r.data.status||'use']||r.data.status,placeText(r.data)].filter(Boolean).join(' · ');
  const pick=(name,value,label,checked,disabled,type)=>{ const l=mk('label','small'); l.style.display='block'; const i=mk('input'); i.type=type||'checkbox'; i.name=name; i.value=value; i.checked=!!checked; i.disabled=!!disabled; l.appendChild(i); l.appendChild(document.createTextNode(' '+label)); return l; };
  const chosen=()=>[...new Set($$('#pcRes input:checked',el).map(i=>i.value).filter(v=>v&&ASSETS.has(v)))];
  const upd=()=>{ const n=chosen().length; $('#pcOk',el).disabled=!n; $('#pcSum',el).textContent=n?'เลือกแล้ว '+n+' รายการ':''; };
  $('#pcCheck',el).onclick=()=>{ out.textContent=''; const R=pasteMatch($('#pcText',el).value,list(),openIds);
    const sec=(t,n)=>{ const d=mk('div'); d.appendChild(mk('div','sec',t+' ('+n+')')); out.appendChild(d); return d; };
    const f=sec('พบ',R.found.length); R.found.forEach(x=>f.appendChild(pick('pcF',x.r.id,itemText(x.r)+(x.skip?' — '+x.skip:''),!x.skip,!!x.skip)));
    const m=sec('พบมากกว่า 1 รายการ — เลือกเอง',R.multi.length); R.multi.forEach((x,i)=>{ const g=mk('div'); g.style.margin='4px 0 6px'; g.appendChild(mk('div',null,x.line));
      x.rs.forEach(y=>g.appendChild(pick('pcM'+i,y.r.id,itemText(y.r)+(y.skip?' — '+y.skip:''),false,!!y.skip,'radio'))); g.appendChild(pick('pcM'+i,'','ไม่เลือก',true,false,'radio')); m.appendChild(g); });
    const s=sec('ไม่พบ',R.missing.length); R.missing.forEach(x=>s.appendChild(mk('div','small',x)));
    if(!R.found.length&&!R.multi.length&&!R.missing.length) out.appendChild(mk('p','muted','ยังไม่ได้วางเลข'));
    upd(); };
  out.addEventListener('change',upd);
  $('#pcOk',el).onclick=async()=>{ const ids=chosen(); if(!ids.length) return; const use=ids.filter(id=>(A(id).status||'use')==='use');
    if(!confirm(`สร้างเรื่องจำหน่าย ${ids.length} รายการ\nรายการที่สถานะ "ใช้งาน" ${use.length} รายการ จะเปลี่ยนเป็น "ชำรุด" ก่อน (บันทึกประวัติ)`)) return;
    $('#pcOk',el).disabled=true; const fail=[];
    for(const id of use){ const n=JSON.parse(JSON.stringify(A(id))); n.status='broken'; addHist(n,'status','เปลี่ยนสถานะ ใช้งาน → ชำรุด (วางเลขหลายเลขเพื่อจำหน่าย)');
      try{ await saveAsset(id,n); }catch(e){ fail.push((n.code||id)+': '+e.message); } }
    if(fail.length){ upd(); return alert('เปลี่ยนสถานะไม่สำเร็จ '+fail.length+' รายการ (ยังไม่ได้สร้างเรื่องจำหน่าย):\n'+fail.join('\n')); }
    el.remove(); newDisposal(ids); };
}
async function newDisposal(ids){
  const title=prompt('ชื่อเรื่อง (เช่น จำหน่ายครุภัณฑ์ชำรุดจากการตรวจสอบประจำปี 2569)','จำหน่ายครุภัณฑ์ชำรุด'); if(!title) return;
  const k=uid(); try{ await saveKV('disp',k,{title,assetIds:ids,steps:{},createdAt:new Date().toISOString(),by:APP.me});
    for(const id of ids){ const a=JSON.parse(JSON.stringify(A(id))); if(!['lost','notfound'].includes(a.status)){ a.status='disposing'; } addHist(a,'disp','เข้าเรื่องจำหน่าย: '+title); try{ await saveAsset(id,a); }catch(e){} }
    APP.tab='disp'; buildNav(); render(); dispDialog(k); }catch(e){ alert(e.message); }
}
/* หน้าต่างเรื่องจำหน่าย: บันทึกได้หลายรอบโดยไม่ปิดหน้าต่าง · หลังบันทึกอ่านค่าจากฐานข้อมูลกลับมาแสดง
   บันทึกเฉพาะเมื่อ version ในฐานข้อมูลยังเท่ากับตอนเปิด/บันทึกล่าสุด (กันค่าเก่าเขียนทับค่าใหม่) · ขั้น 5 ทำงานเหมือนเดิม */
function dispBody(c){ return `<table class="t"><thead><tr><th>ขั้นตอน</th><th>เลขที่หนังสือ</th><th>วันที่</th><th>รายละเอียด</th></tr></thead><tbody>
    ${DSTEP.map(([s,t])=>{ const x=c.steps[s]||{}; return `<tr><td>${t}${s==='fact'?`<div class="small"><label><input type="checkbox" data-s="${s}" data-k="skip" ${x.skip?'checked':''}> ข้าม (เสื่อมสภาพจากการใช้งานปกติ)</label></div>`:''}</td>
      <td><input data-s="${s}" data-k="no" value="${E(x.no)}"></td><td><input type="date" data-s="${s}" data-k="date" value="${E(x.date)}"></td>
      <td>${s==='approve'?`<select data-s="${s}" data-k="method">${opt(DMETH,x.method,'วิธีจำหน่าย')}</select>`:s==='act'?`<input data-s="${s}" data-k="party" placeholder="ผู้ซื้อ/ผู้รับโอน" value="${E(x.party)}"><input data-s="${s}" data-k="amount" placeholder="เงินที่ได้ (บาท)" value="${E(x.amount)}">`:`<input data-s="${s}" data-k="note" value="${E(x.note)}">`}</td></tr>`; }).join('')}</tbody></table>
    <p><label><input type="checkbox" id="dCut" ${c.gfmisCut?'checked':''}> ตัดสินทรัพย์ใน New GFMIS Thai แล้ว</label></p>
    <div class="sec">รายการ (${(c.assetIds||[]).length})</div><table class="t"><thead><tr><th>เลข</th><th>รายการ</th><th class="num">ราคา</th><th>ได้มา</th><th>สถานะ</th></tr></thead><tbody>${(c.assetIds||[]).map(id=>{ const a=A(id)||{}; return `<tr><td>${E(a.code)}</td><td>${E(a.name)}</td><td class="num">${money(a.price)}</td><td>${E(dTH(a.acq))}</td><td>${statusTag(a)}</td></tr>`; }).join('')}</tbody></table>`; }
/* เทียบค่าแบบไม่สนลำดับ key (Postgres jsonb เรียง key ใหม่) · ค่าว่าง ""/null/ไม่มี key ถือว่าเท่ากัน */
function canonVal(v){ if(Array.isArray(v)) return v.map(canonVal); if(v&&typeof v==='object'){ const o={}; Object.keys(v).sort().forEach(k=>{ const x=canonVal(v[k]); if(x===undefined||x===null||x==='') return; if(x&&typeof x==='object'&&!Array.isArray(x)&&!Object.keys(x).length) return; o[k]=x; }); return o; } return v; }
function sameVal(a,b){ return JSON.stringify(canonVal(a===undefined?{}:a))===JSON.stringify(canonVal(b===undefined?{}:b)); }
async function dispRead(k){ const {data,error}=await APP.sb.from('ast_kv').select('data,version').eq('kind','disp').eq('id',k).maybeSingle(); if(error) throw error; return data; }
function dispDialog(k){
  const opened=$$('.ov').find(o=>o.dataset.disp===k); if(opened){ opened.scrollTop=0; return; }   // เปิดเรื่องเดียวกันซ้อนไม่ได้
  let c=JSON.parse(JSON.stringify(KV.disp[k])); c.steps=c.steps||{}; let base=num(KVV['disp/'+k]); let dirty=false, busy=false;
  const el=ov('เรื่องจำหน่าย: '+E(c.title),dispBody(c),
    `<button class="b p" id="dSave">บันทึก</button><button class="b" id="dReload" style="display:none">โหลดข้อมูลล่าสุด</button><button class="b" id="dList">พิมพ์บัญชีรายการ</button><span id="dMsg" class="small" role="status"></span><span class="small muted">เมื่อกรอกวันที่ขั้น 5 แล้วบันทึก ระบบลงจ่ายครุภัณฑ์ออกจากทะเบียน (สถานะ "จำหน่ายแล้ว")</span>`,true);
  el.dataset.disp=k;
  const msg=(t,kind)=>{ const m=$('#dMsg',el); m.textContent=t; m.style.color=kind==='bad'?'var(--bad)':kind==='ok'?'var(--ok)':''; m.style.fontWeight=kind?'700':''; };
  const hhmm=()=>{ const d=new Date(); return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0'); };
  const bind=()=>{ $$('[data-s]',el).forEach(i=>i.onchange=i.oninput=()=>{ const s=i.dataset.s; c.steps[s]=c.steps[s]||{}; c.steps[s][i.dataset.k]=i.type==='checkbox'?i.checked:i.value.trim(); dirty=true; msg('ยังไม่ได้บันทึก'); });
    $('#dCut',el).onchange=()=>{ dirty=true; msg('ยังไม่ได้บันทึก'); }; };
  const show=row=>{ c=JSON.parse(JSON.stringify(row.data)); c.steps=c.steps||{}; base=num(row.version); KV.disp[k]=row.data; KVV['disp/'+k]=row.version; $('.mb',el).innerHTML=dispBody(c); bind(); dirty=false; };
  bind();
  // อ่านค่าล่าสุดจากฐานข้อมูลทุกครั้งที่เปิด (ค่าบนเครื่องอาจยังไม่ทันอัปเดต)
  dispRead(k).then(row=>{ if(row&&el.isConnected&&!dirty&&!busy&&num(row.version)!==base) show(row); }).catch(()=>{});
  $('#dReload',el).onclick=async()=>{ if(busy) return; if(dirty&&!confirm('ข้อมูลที่กรอกแต่ยังไม่ได้บันทึกจะหายไป และแสดงตามฐานข้อมูลล่าสุด ดำเนินการต่อ?')) return;
    try{ const row=await dispRead(k); if(!row) return msg('ไม่พบเรื่องนี้ในฐานข้อมูล','bad'); show(row); $('#dReload',el).style.display='none'; msg('แสดงข้อมูลล่าสุดจากฐานข้อมูลแล้ว'); }catch(e){ msg('โหลดข้อมูลไม่สำเร็จ: '+((e&&e.message)||e),'bad'); } };
  $('[data-x]',el).onclick=()=>{ if(busy) return msg('กำลังบันทึก กรุณารอสักครู่','bad'); if(dirty&&!confirm('มีข้อมูลที่ยังไม่ได้บันทึก ต้องการปิดหน้าต่างโดยไม่บันทึกหรือไม่?')) return; el.remove(); render(); };
  $('#dList',el).onclick=()=>PRINT.disposalList(c);
  $('#dSave',el).onclick=async()=>{ if(busy) return; busy=true; $('#dSave',el).disabled=true; msg('กำลังบันทึก…');
    try{
      c.gfmisCut=$('#dCut',el).checked; const wo=c.steps.writeoff&&c.steps.writeoff.date; c.done=!!(wo&&c.steps.sao&&c.steps.sao.date);
      const {data:upd,error}=await APP.sb.from('ast_kv').update({data:c,version:base+1}).eq('kind','disp').eq('id',k).eq('version',base).select('version').single();
      if(error){ let cur=null; try{ cur=await dispRead(k); }catch(e2){}
        if(cur&&num(cur.version)!==base){ $('#dReload',el).style.display=''; msg('บันทึกไม่สำเร็จ: เรื่องนี้ถูกแก้ไขจากหน้าต่างอื่นหรือผู้ใช้อื่นหลังจากเปิดหน้าต่างนี้ ระบบไม่ได้บันทึกทับ — กด "โหลดข้อมูลล่าสุด" แล้วกรอกส่วนที่ต้องการอีกครั้ง','bad'); return; }
        throw error; }
      KVV['disp/'+k]=upd.version; KV.disp[k]=JSON.parse(JSON.stringify(c)); base=num(upd.version);
      let bad=0; if(wo){ for(const id of c.assetIds||[]){ const a=A(id); if(!a||a.status==='disposed') continue; const n=JSON.parse(JSON.stringify(a)); n.status=(c.steps.approve&&c.steps.approve.method==='โอน')?'transferred':'disposed'; n.outDate=wo; n.dispose={caseId:k,date:wo,method:(c.steps.approve||{}).method||'',no:(c.steps.writeoff||{}).no||''}; addHist(n,'dispose',`ลงจ่ายออกจากทะเบียน ${dTH(wo)} (${n.dispose.method})`); try{ await saveAsset(id,n); }catch(e){ bad++; } } }
      let row=null; try{ row=await dispRead(k); }catch(e){}
      if(!row){ dirty=false; render(); msg('บันทึกแล้ว เวลา '+hhmm()+' แต่อ่านค่ากลับจากฐานข้อมูลไม่ได้ — กด F5 เพื่อตรวจ','bad'); return; }
      const same=sameVal(row.data.steps,c.steps)&&!!row.data.gfmisCut===!!c.gfmisCut;
      show(row); render();
      if(!same) msg('บันทึกแล้ว แต่ค่าที่อ่านกลับจากฐานข้อมูลไม่ตรงกับที่กรอก — ตรวจข้อมูลบนจอ (แสดงตามฐานข้อมูล)','bad');
      else if(bad) msg('บันทึกขั้นตอนแล้ว เวลา '+hhmm()+' (ตรวจกับฐานข้อมูลแล้ว) แต่ลงจ่ายครุภัณฑ์ไม่สำเร็จ '+bad+' รายการ — กดบันทึกอีกครั้ง','bad');
      else msg('บันทึกแล้ว เวลา '+hhmm()+' (ตรวจกับฐานข้อมูลแล้ว)','ok');
    }catch(e){ msg('บันทึกไม่สำเร็จ: '+((e&&e.message)||e)+' — ข้อมูลบนจอยังอยู่ ลองกด "บันทึก" อีกครั้ง','bad'); }
    finally{ busy=false; $('#dSave',el).disabled=false; } };
}

/* ---------- GFMIS: จับคู่เลขสินทรัพย์กับครุภัณฑ์ ---------- */
const GS={q:'',show:'unlinked'};
function gfLinkedMap(){ const m=new Map(); list().forEach(r=>(r.data.gfmis||[]).forEach(g=>{ if(g.no) m.set(g.no,r); })); return m; }
VIEWS.gfmis=el=>{
  const R=(KV.gfmis||{}).report2566, rows=R?R.rows.filter(g=>g.sub==='0000'):[], lm=gfLinkedMap();
  const th=S().thresholds; const need=list().filter(r=>C.isFinanceAsset(r.data,th)&&C.inRegisterAt(r.data,curFY())&&!(r.data.gfmis||[]).length);
  el.innerHTML=`<div class="card"><h3 style="margin-top:0">เลขที่สินทรัพย์ GFMIS</h3><div class="kpi">
    <div>ครุภัณฑ์ที่มีเลข GFMIS<b>${intc(list().filter(r=>(r.data.gfmis||[]).length).length)}</b></div>
    <div>ถึงเกณฑ์แต่ยังไม่มีเลข<b>${intc(need.length)}</b></div>
    <div>แถวในรายงาน GFMIS<b>${intc(rows.length)}</b></div><div>จับคู่แล้ว<b>${intc(rows.filter(g=>lm.has(g.no)).length)}</b></div></div>
    <p class="small muted">${R?E(R.title):'ยังไม่มีรายงาน GFMIS (นำเข้าพร้อมไฟล์ import_assets.json)'} · คลิก "จับคู่" แล้วเลือกครุภัณฑ์ — ระบบเสนอรายการที่ชื่อคล้ายและราคาใกล้เคียงให้ก่อน</p>
    <div class="row"><input id="gQ" placeholder="ค้นเลขสินทรัพย์/คำอธิบาย" value="${E(GS.q)}" style="flex:1"><select id="gShow"><option value="unlinked">ยังไม่จับคู่</option><option value="linked">จับคู่แล้ว</option><option value="all">ทั้งหมด</option></select>
    <button class="b" id="gNeed">ส่งออก Excel: ถึงเกณฑ์แต่ยังไม่มีเลข</button></div></div><div id="gRes"></div>`;
  $('#gShow').value=GS.show; let t; $('#gQ').oninput=e=>{ clearTimeout(t); t=setTimeout(()=>{ GS.q=e.target.value; drawGf(); },250); }; $('#gShow').onchange=e=>{ GS.show=e.target.value; drawGf(); };
  $('#gNeed').onclick=()=>PRINT.exportList(need.map(r=>r.data),'ถึงเกณฑ์แต่ยังไม่มีเลข GFMIS'); drawGf();
};
function drawGf(){ const R=(KV.gfmis||{}).report2566; if(!R){ $('#gRes').innerHTML=''; return; } const lm=gfLinkedMap(), ts=C.terms(GS.q);
  const rows=R.rows.filter(g=>g.sub==='0000').filter(g=>GS.show==='all'||(GS.show==='linked'?lm.has(g.no):!lm.has(g.no))).filter(g=>!ts.length||C.matchAll(g.no+' '+g.desc,ts));
  $('#gRes').innerHTML=`<div class="card"><p class="small muted">${intc(rows.length)} แถว (แสดง 300)</p><table class="t"><thead><tr><th>เลขที่สินทรัพย์</th><th>คำอธิบาย (GFMIS)</th><th>วันเริ่มคิดค่าเสื่อม</th><th class="num">ค่าได้มา</th><th class="num">มูลค่าตามบัญชี</th><th>ครุภัณฑ์ในทะเบียน</th></tr></thead><tbody>
  ${rows.slice(0,300).map(g=>{ const r=lm.get(g.no); return `<tr><td>${E(g.no)}</td><td>${E(g.desc)}</td><td>${E(dTH(g.start))}</td><td class="num">${money(g.cost)}</td><td class="num">${money(g.book)}</td><td>${r?`<a href="#" data-open="${r.id}">${E(r.data.code)}</a> ${E(r.data.name)}`:`<button class="b sm" data-link="${E(g.no)}">จับคู่</button>`}</td></tr>`; }).join('')}</tbody></table></div>`;
  $$('#gRes [data-open]').forEach(a=>a.onclick=e=>{ e.preventDefault(); openAsset(a.dataset.open); });
  $$('#gRes [data-link]').forEach(b=>b.onclick=()=>gfLinkDialog(R.rows.find(g=>g.no===b.dataset.link))); }
function gfCandidates(g){ const words=C.norm(g.desc).replace(/วพ.?บ?.?สร.\S+/,'').split(/[\s,()]+/).filter(w=>w.length>1); const cost=num(g.cost);
  return list().filter(r=>!(r.data.gfmis||[]).length).map(r=>{ const n=C.norm(r.data.name+' '+(r.data.spec||'')); let sc=words.filter(w=>n.includes(w)).length*2; const c=C.totalCost(r.data);
    if(cost>1&&Math.abs(c-cost)<=1) sc+=5; else if(cost>1&&c&&Math.abs(c-cost)/cost<0.08) sc+=2; if(g.start&&r.data.acq&&Math.abs(new Date(g.start)-new Date(r.data.acq))<40*86400000) sc+=3; return {r,sc}; })
    .filter(x=>x.sc>=3).sort((a,b)=>b.sc-a.sc).slice(0,15); }
function gfLinkDialog(g){ const cand=gfCandidates(g);
  const el=ov('จับคู่เลขสินทรัพย์ '+E(g.no),`<p><b>${E(g.desc)}</b><br><span class="small">เริ่มคิดค่าเสื่อม ${E(dTH(g.start))} · ค่าได้มา ${money(g.cost)} · อายุ ${E(g.life)}</span></p>
    <div class="sec">รายการที่ระบบเสนอ</div><div id="glC">${cand.map(x=>`<div class="row small" style="margin:3px 0"><button class="b sm p" data-id="${x.r.id}">เลือก</button> ${E(x.r.data.code)} · ${E(x.r.data.name)} · ${money(C.totalCost(x.r.data))} · ${E(dTH(x.r.data.acq))} · ${E(placeText(x.r.data))}</div>`).join('')||'<span class="small muted">ไม่มีรายการที่คล้าย</span>'}</div>
    <div class="sec">หรือค้นหาเอง</div><input id="glQ" style="width:100%" placeholder="เลข/ชื่อ"><div id="glR"></div>`);
  const pick=async id=>{ const a=JSON.parse(JSON.stringify(A(id))); (a.gfmis=a.gfmis||[]).push({no:g.no,docNo:'',date:g.start||'',part:'',src:'จับคู่จากรายงาน GFMIS'}); addHist(a,'gfmis','ผูกเลขสินทรัพย์ GFMIS '+g.no); try{ await saveAsset(id,a); el.remove(); toast('จับคู่แล้ว'); drawGf(); }catch(e){ alert(e.message); } };
  $$('#glC [data-id]',el).forEach(b=>b.onclick=()=>pick(b.dataset.id));
  $('#glQ',el).oninput=e=>{ const ts=C.terms(e.target.value); const rs=ts.length?list().filter(r=>C.matchAll(searchText(r),ts)).slice(0,20):[]; $('#glR',el).innerHTML=rs.map(r=>`<div class="row small" style="margin:3px 0"><button class="b sm" data-id="${r.id}">เลือก</button> ${E(r.data.code)} · ${E(r.data.name)} · ${money(C.totalCost(r.data))}</div>`).join(''); $$('#glR [data-id]',el).forEach(b=>b.onclick=()=>pick(b.dataset.id)); }; }

/* ---------- พิมพ์/ป้าย ---------- */
const PS={src:'sel',cat:'',bld:'',room:'',fy:'',labelMode:'notyet',labelSize:''};
VIEWS.print=el=>{
  const st=S(); const cats=[...new Set(list().map(r=>r.data.cat||'ไม่ระบุ'))].sort((a,b)=>a.localeCompare(b,'th'));
  el.innerHTML=`<div class="card"><h3 style="margin-top:0">เลือกรายการที่จะพิมพ์</h3><div class="row">
    <label><input type="radio" name="psrc" value="sel" ${PS.src==='sel'?'checked':''}> รายการที่เลือกไว้ในหน้าทะเบียน (${LS.sel.size})</label>
    <label><input type="radio" name="psrc" value="filter" ${PS.src==='filter'?'checked':''}> ตามเงื่อนไข:</label>
    <select id="pCat"><option value="">ทุกประเภท</option>${cats.map(c=>`<option ${PS.cat===c?'selected':''}>${E(c)}</option>`).join('')}</select>
    <input id="pBld" placeholder="อาคาร" value="${E(PS.bld)}" style="width:110px"><input id="pRoom" placeholder="ห้อง/บริเวณ" value="${E(PS.room)}" style="width:120px"><input id="pFy" placeholder="ปีงบที่ได้มา" value="${E(PS.fy)}" style="width:100px"></div>
    <p class="small" id="pN"></p></div>
  <div class="card"><h3 style="margin-top:0">ทะเบียน (ฟอนต์ TH SarabunIT๙)</h3><div class="row">
    <button class="b" data-f="control">ทะเบียนคุมทรัพย์สิน (หน้า+หลัง)</button><button class="b" data-f="controlFront">ทะเบียนคุมทรัพย์สิน (ด้านหน้า)</button>
    <button class="b" data-f="register">ทะเบียนครุภัณฑ์</button><button class="b" data-f="repair">ประวัติการซ่อมบำรุง</button><button class="b" data-f="all">ทั้ง 3 แบบต่อกัน</button>
    <button class="b" id="pRoomList">บัญชีครุภัณฑ์ประจำห้อง</button></div>
    <p class="small muted">ค่าเสื่อมในทะเบียนคุมทรัพย์สินพิมพ์ถึงปีงบ <input id="pDepFy" style="width:70px" value="${curFY()}"> (ต่ำกว่าเกณฑ์พิมพ์ค่าเสื่อมรายตัว พร้อมหมายเหตุ "เพื่อการบริหารพัสดุ")</p></div>
  <div class="card"><h3 style="margin-top:0">ป้าย QR</h3><div class="row">
    <label><input type="radio" name="lm" value="notyet" ${PS.labelMode==='notyet'?'checked':''}> เฉพาะที่ยังไม่ได้พิมพ์ (และไม่มีป้าย QR เดิม)</label><label><input type="radio" name="lm" value="all" ${PS.labelMode==='all'?'checked':''}> ทั้งหมดในรายการ</label>
    <span>ขนาด</span>${Object.entries(PRINT.LABEL_SIZES).map(([k,z])=>`<label><input type="radio" name="lsz" value="${k}" ${(PS.labelSize||st.labelSize||'M')===k?'checked':''}> ${z.t} (${z.cols*z.rows} ป้าย/A4, QR ${z.qr} มม.)</label>`).join('')}
    <button class="b p" id="pLabel">พิมพ์ป้าย</button><button class="b" id="pMark">ทำเครื่องหมาย "พิมพ์ป้ายแล้ว"</button></div>
    <p class="small muted">ป้าย: QR อยู่บน ใต้ QR 3 บรรทัด = เลขครุภัณฑ์ / ชื่อ / ยี่ห้อ รุ่น S/N · ป้ายเล็กใช้กับครุภัณฑ์ขนาดเล็ก (ควรลองสแกนก่อนพิมพ์จำนวนมาก) · สแกนแล้วเปิดหน้าข้อมูลครุภัณฑ์ (q.html) — เจ้าหน้าที่กด "เปิดในระบบ" เพื่อแก้ไข</p></div>`;
  const ids=()=>{ if(PS.src==='sel') return [...LS.sel].filter(id=>ASSETS.has(id)); const ts=C.terms([PS.bld,PS.room].join(' '));
    return list().filter(r=>!C.OUT_STATUS[r.data.status]&&(!PS.cat||(r.data.cat||'ไม่ระบุ')===PS.cat)&&(!PS.fy||String(fyOf(r.data.acq))===PS.fy)&&(!ts.length||C.matchAll(placeText(r.data)+' '+(r.data.place||''),ts))).sort((a,b)=>String(a.data.code).localeCompare(String(b.data.code),'th',{numeric:true})).map(r=>r.id); };
  const upd=()=>{ $('#pN').textContent=`จำนวน ${intc(ids().length)} รายการ`; };
  $$('[name=psrc]').forEach(r=>r.onchange=()=>{ PS.src=r.value; upd(); }); $$('[name=lm]').forEach(r=>r.onchange=()=>{ PS.labelMode=r.value; }); $$('[name=lsz]').forEach(r=>r.onchange=()=>{ PS.labelSize=r.value; });
  [['pCat','cat'],['pBld','bld'],['pRoom','room'],['pFy','fy']].forEach(([i,k])=>$('#'+i).oninput=e=>{ PS[k]=e.target.value.trim(); PS.src='filter'; $$('[name=psrc]')[1].checked=true; upd(); });
  upd();
  $$('[data-f]',el).forEach(b=>b.onclick=()=>{ const x=ids(); if(!x.length) return toast('ไม่มีรายการ'); if(x.length>400&&!confirm(`พิมพ์ ${x.length} รายการ อาจใช้เวลานาน ดำเนินการต่อ?`)) return; PRINT.forms(x,b.dataset.f,+$('#pDepFy').value||curFY()); });
  $('#pRoomList').onclick=()=>{ const x=ids(); if(!x.length) return toast('ไม่มีรายการ'); PRINT.roomList(x); };
  const labelIds=()=>ids().filter(id=>{ const a=A(id); return PS.labelMode==='all'||(!a.labelPrinted&&!(a.qrLinks||[]).length); });
  $('#pLabel').onclick=()=>{ const x=labelIds(); if(!x.length) return toast('ไม่มีรายการที่ต้องพิมพ์ป้าย'); PRINT.labels(x,PS.labelSize||S().labelSize); };
  $('#pMark').onclick=async()=>{ const x=labelIds(); if(!x.length) return toast('ไม่มีรายการ'); if(!confirm(`ทำเครื่องหมายพิมพ์ป้ายแล้ว ${x.length} รายการ?`)) return; let n=0; for(const id of x){ const a=JSON.parse(JSON.stringify(A(id))); a.labelPrinted=todayISO(); try{ await saveAsset(id,a); n++; }catch(e){} } toast('บันทึก '+n+' รายการ'); };
};

/* ---------- สแกน QR ---------- */
let SCAN=null;
function findByScan(v){ v=String(v||'').trim(); if(!v) return null;
  try{ const u=new URL(v); const a=u.searchParams.get('a')||u.searchParams.get('c'); if(a&&/\/assets\/(q\.html|index\.html)?$/.test(u.pathname)) v=a; }catch(e){}
  if(ASSETS.has(v)) return ASSETS.get(v);
  const n=C.norm(v); const all=list();
  return all.find(r=>C.norm(r.data.code)===n)||all.find(r=>(r.data.qrLinks||[]).some(q=>C.norm(q.value)===n))||all.find(r=>(r.data.qrLinks||[]).some(q=>q.value&&n.includes(C.norm(q.value))))||null; }
function openByScan(v){ const r=findByScan(v); if(r) openAsset(r.id); else { toast('ไม่พบครุภัณฑ์ที่ผูกกับ QR นี้'); linkUnknown(v); } }
function linkUnknown(v){ const el=ov('QR ยังไม่ผูกกับครุภัณฑ์',`<p class="small">ค่าที่อ่านได้: <code>${E(v)}</code></p><p>ค้นหาครุภัณฑ์เพื่อผูก QR นี้ (ป้ายเดิม):</p><input id="luQ" style="width:100%" placeholder="เลข/ชื่อ/ที่ตั้ง"><div id="luR"></div>`);
  $('#luQ',el).oninput=e=>{ const ts=C.terms(e.target.value); const rs=ts.length?list().filter(r=>C.matchAll(searchText(r),ts)).slice(0,20):[]; $('#luR',el).innerHTML=rs.map(r=>`<div class="row small" style="margin:3px 0"><button class="b sm" data-id="${r.id}">ผูก</button> ${E(r.data.code)} ${E(r.data.name)} · ${E(placeText(r.data))}</div>`).join('');
    $$('[data-id]',el).forEach(b=>b.onclick=async()=>{ const a=JSON.parse(JSON.stringify(A(b.dataset.id))); (a.qrLinks=a.qrLinks||[]).push({value:v,system:prompt('ชื่อระบบเดิม (ถ้ามี)','')||''}); addHist(a,'qr','ผูก QR ป้ายเดิม'); try{ await saveAsset(b.dataset.id,a); el.remove(); toast('ผูกแล้ว'); openAsset(b.dataset.id); }catch(e){ alert(e.message); } }); }; }
VIEWS.scan=el=>{
  el.innerHTML=`<div class="card"><h3 style="margin-top:0">สแกน QR ครุภัณฑ์ (ป้ายใหม่หรือป้ายเดิมที่ผูกไว้)</h3>
  <div class="row"><button class="b p" id="sStart">เปิดกล้อง</button><button class="b" id="sStop">ปิดกล้อง</button><label class="row small"><input type="checkbox" id="sInsp"> บันทึกผลตรวจสอบประจำปี (รอบล่าสุด)</label></div>
  <video id="scanVideo" playsinline muted style="margin-top:8px;display:none"></video><p class="small muted" id="sMsg"></p>
  <div class="row"><input id="sManual" placeholder="หรือพิมพ์/วางเลขครุภัณฑ์ / ค่าจากเครื่องอ่าน" style="flex:1"><button class="b" id="sGo">ค้นหา</button></div></div>`;
  $('#sStart').onclick=startScan; $('#sStop').onclick=stopScan;
  const go=()=>handleScan($('#sManual').value); $('#sGo').onclick=go; $('#sManual').onkeydown=e=>{ if(e.key==='Enter') go(); };
};
function handleScan(v){ const r=findByScan(v); if($('#sInsp')&&$('#sInsp').checked){ const k=Object.keys(KV.insp||{}).sort().pop(); if(!k) return toast('ยังไม่มีรอบตรวจ'); IS.id=k; if(r) return inspDialog(r.id); } if(r) openAsset(r.id); else linkUnknown(v); }
async function startScan(){
  const msg=$('#sMsg'), v=$('#scanVideo');
  if(!('BarcodeDetector' in window)){ msg.textContent='เบราว์เซอร์นี้สแกนในหน้าเว็บไม่ได้ — ใช้แอปกล้องของโทรศัพท์สแกนป้ายใหม่ (เปิดลิงก์ได้เลย) หรือพิมพ์เลขในช่องด้านล่าง'; return; }
  try{ const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'}}); v.srcObject=stream; v.style.display='block'; await v.play();
    const det=new BarcodeDetector({formats:['qr_code','code_128','ean_13']}); let busy=false, last='';
    SCAN={stream,timer:setInterval(async()=>{ if(busy||$('.ov')) return; busy=true; try{ const c=await det.detect(v); if(c.length&&c[0].rawValue!==last){ last=c[0].rawValue; handleScan(last); setTimeout(()=>last='',4000); } }catch(e){} busy=false; },400)};
    msg.textContent='หันกล้องไปที่ป้าย QR'; }catch(e){ msg.textContent='เปิดกล้องไม่ได้: '+e.message; } }
function stopScan(){ if(SCAN){ clearInterval(SCAN.timer); SCAN.stream.getTracks().forEach(t=>t.stop()); SCAN=null; } const v=$('#scanVideo'); if(v) v.style.display='none'; }

/* ---------- หนังสืออ้างอิง ---------- */
// หนังสืออ้างอิง: date = วันที่หนังสือ (ค.ศ. ISO) ใช้เรียงจากปัจจุบันไปอดีต · file = ชื่อไฟล์มาตรฐาน (ใช้จับคู่ตอนแนบหลายไฟล์พร้อมกัน)
const REF_SEED=[
 {k:'pbri',date:'2021-08-31',title:'บันทึกข้อความ สถาบันพระบรมราชชนก ที่ สธ 1101/2425 ลงวันที่ 31 สิงหาคม 2564 เรื่อง หลักเกณฑ์การคำนวณค่าเสื่อมราคาสินทรัพย์ถาวรสถาบันพระบรมราชชนก (ตารางที่ 1 อายุการใช้งาน ตารางที่ 2 ตัวอย่างการจัดประเภท)',use:'อายุการใช้งานรายประเภทของวิทยาลัย (ตั้งค่า > ประเภทครุภัณฑ์และอายุการใช้งาน)',file:'2564-08-31 สธ 1101-2425 หลักเกณฑ์การคำนวณค่าเสื่อมราคา สถาบันพระบรมราชชนก.pdf'},
 {k:'prd',date:'2019-06-01',title:'คู่มือการบันทึกทะเบียนคุมทรัพย์สินและการคำนวณค่าเสื่อมราคาสินทรัพย์ถาวร (กองคลัง กรมประชาสัมพันธ์ มิถุนายน 2562)',use:'ตัวอย่างวิธีปฏิบัติและตัวอย่างคำนวณ — เอกสารของหน่วยงานอื่น ใช้เป็นแนวทาง',file:'2562-06 คู่มือทะเบียนคุมทรัพย์สินและค่าเสื่อมราคา กรมประชาสัมพันธ์.pdf'},
 {k:'v43',date:'2019-01-29',title:'หนังสือกรมบัญชีกลาง ด่วนที่สุด ที่ กค 0410.3/ว 43 ลงวันที่ 29 มกราคม 2562 เรื่อง คู่มือการบัญชีภาครัฐ เรื่อง ที่ดิน อาคาร และอุปกรณ์',use:'เกณฑ์ 10,000 บาท ตั้งแต่ปีงบ 2563 · ต่ำกว่าเกณฑ์ไม่คิดค่าเสื่อม',file:'2562-01-29 กค 0410.3 ว 43 คู่มือการบัญชีภาครัฐ ที่ดิน อาคาร และอุปกรณ์.pdf'},
 {k:'law',date:'2017-08-23',title:'พระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. 2560 และระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. 2560 (หมวด 9 ข้อ 202–219)',use:'ทะเบียน ตรวจสอบประจำปี จำหน่าย'},
 {k:'nr37',date:'2016-01-06',title:'หนังสือสำนักงบประมาณ ที่ นร 0704/ว 37 ลงวันที่ 6 มกราคม 2559 เรื่อง แนวทางการพิจารณาสิ่งของที่จัดเป็นวัสดุและครุภัณฑ์ตามหลักการจำแนกประเภทรายจ่ายตามงบประมาณ',use:'แยกวัสดุ/ครุภัณฑ์',file:'2559-01-06 นร 0704 ว 37 แนวทางพิจารณาสิ่งของที่จัดเป็นวัสดุและครุภัณฑ์.pdf'},
 {k:'v238',date:'2014-09-09',title:'หนังสือกรมบัญชีกลาง ที่ กค 0423.3/ว 238 ลงวันที่ 9 กันยายน 2557 เรื่อง หลักเกณฑ์การคำนวณค่าเสื่อมราคาสินทรัพย์ถาวรสำหรับหน่วยงานภาครัฐ',use:'วิธีคิดค่าเสื่อม (เส้นตรง) + ตารางอายุการใช้งาน หน่วยงานใช้ดุลพินิจกำหนดอายุ',file:'2557-09-09 กค 0423.3 ว 238 หลักเกณฑ์การคำนวณค่าเสื่อมราคาสินทรัพย์ถาวร.pdf'},
 {k:'v284',date:'2012-07-24',title:'หนังสือกรมบัญชีกลาง ที่ กค 0423.2/ว 284 ลงวันที่ 24 กรกฎาคม 2555 เรื่อง อายุการใช้งานเพื่อการคำนวณค่าเสื่อมราคาสินทรัพย์',use:'ครุภัณฑ์ยานพาหนะและขนส่ง อายุ 5–30 ปี',file:'2555-07-24 กค 0423.2 ว 284 อายุการใช้งานเพื่อคำนวณค่าเสื่อมราคา.pdf'},
 {k:'v153',date:'2011-05-09',title:'หนังสือกรมบัญชีกลาง ที่ กค 0423.2/ว 153 ลงวันที่ 9 พฤษภาคม 2554 เรื่อง อายุการใช้งานเพื่อการคำนวณค่าเสื่อมราคาสินทรัพย์',use:'ครุภัณฑ์สำนักงาน อายุ 3–12 ปี',file:'2554-05-09 กค 0423.2 ว 153 อายุการใช้งานเพื่อคำนวณค่าเสื่อมราคา.pdf'},
 {k:'nr33',date:'2010-01-18',title:'หนังสือสำนักงบประมาณ ที่ นร 0704/ว 33 ลงวันที่ 18 มกราคม 2553 เรื่อง การปรับปรุงหลักการจำแนกประเภทรายจ่ายตามงบประมาณ',use:'จำแนกประเภทครุภัณฑ์ (แยกทะเบียนตามประเภท)',file:'2553-01-18 นร 0704 ว 33 ปรับปรุงหลักการจำแนกประเภทรายจ่าย.pdf'},
 {k:'v129',date:'2006-10-20',title:'หนังสือกรมบัญชีกลาง ด่วนที่สุด ที่ กค (กวพ) 0408.4/ว 129 ลงวันที่ 20 ตุลาคม 2549 เรื่อง การลงทะเบียนควบคุมพัสดุของทางราชการ',use:'ยกเลิกตัวอย่างทะเบียนครุภัณฑ์ของ กวพ. ให้ใช้รูปแบบทะเบียนคุมทรัพย์สินของกรมบัญชีกลาง',file:'2549-10-20 กค กวพ 0408.4 ว 129 การลงทะเบียนควบคุมพัสดุ.pdf'},
 {k:'v48',date:'2006-09-13',title:'หนังสือกรมบัญชีกลาง ที่ กค 0410.3/ว 48 ลงวันที่ 13 กันยายน 2549 เรื่อง การบันทึกบัญชีวัสดุหรือครุภัณฑ์',use:'ต่ำกว่าเกณฑ์: คุมในทะเบียน ไม่คิดค่าเสื่อม',file:'2549-09-13 กค 0410.3 ว 48 การบันทึกบัญชีวัสดุหรือครุภัณฑ์.pdf'},
 {k:'v338',date:'2003-11-05',title:'หนังสือกรมบัญชีกลาง ที่ กค 0410.3/ว 338 ลงวันที่ 5 พฤศจิกายน 2546 เรื่อง การจัดทำทะเบียนทรัพย์สินและการรายงานทรัพย์สิน',use:'ทะเบียนคุมทรัพย์สินแบบเดียว เฉพาะทรัพย์สินที่ได้มาตั้งแต่ปีงบ 2547',file:'2546-11-05 กค 0410.3 ว 338 การจัดทำทะเบียนทรัพย์สินและรายงานทรัพย์สิน.pdf'},
 {k:'v33545',date:'2001-11-16',title:'หนังสือกรมบัญชีกลาง ด่วนที่สุด ที่ กค 0528.2/ว 33545 ลงวันที่ 16 พฤศจิกายน 2544 เรื่อง การตีราคาทรัพย์สิน',use:'สิ่งที่ส่งมาด้วย: ตารางอายุการใช้งาน, รูปแบบทะเบียนคุมทรัพย์สิน (ใช้แทนทะเบียนคุมครุภัณฑ์เดิม); ก่อนปี 2540 ไม่ต้องตีราคาแต่ต้องคุมในทะเบียน',file:'2544-11-16 กค 0528.2 ว 33545 การตีราคาทรัพย์สิน.pdf'},
 {k:'nrct',date:'',title:'แนวทางคู่มือการปฏิบัติงานการบริหารพัสดุ (การบันทึก การเบิกจ่าย การยืม การบำรุงรักษา การตรวจสอบและการจำหน่ายพัสดุ) — สำนักงานการวิจัยแห่งชาติ (วช.) ไม่ระบุวันที่',use:'ตัวอย่างวิธีปฏิบัติ — เอกสารของหน่วยงานอื่น ใช้เป็นแนวทาง',file:'ไม่ระบุวันที่ คู่มือการบริหารพัสดุ สำนักงานการวิจัยแห่งชาติ.pdf'}];
function allRefs(){ const m={}; REF_SEED.forEach(r=>m[r.k]=Object.assign({},r)); Object.entries(KV.ref||{}).forEach(([k,v])=>m[k]=Object.assign({k},m[k]||{},v)); return Object.values(m).sort((a,b)=>(b.date?1:0)-(a.date?1:0)||String(b.date||'').localeCompare(String(a.date||''))); }
async function uploadRef(r,f){ const path=`refs/${r.k}_${Date.now()}.pdf`; const {error}=await APP.sb.storage.from('ast-files').upload(path,f,{contentType:'application/pdf'}); if(error) throw error;
  const saved=(KV.ref||{})[r.k]||{}; await saveKV('ref',r.k,{title:r.title,use:r.use,date:r.date||'',file:r.file||'',path,fileName:r.file||f.name,prev:(saved.prev||[]).concat(saved.path?[saved.path]:[]),at:new Date().toISOString()}); }
VIEWS.refs=el=>{
  const refs=allRefs(), admin=APP.role==='admin';
  el.innerHTML=`<div class="card"><h3 style="margin-top:0">หนังสืออ้างอิง <span class="small muted">(เรียงจากปัจจุบันไปอดีต)</span></h3>
  ${admin?`<div class="row" style="margin-bottom:8px"><label class="b p">แนบหลายไฟล์พร้อมกัน (จับคู่ตามชื่อไฟล์)<input type="file" id="rBulk" accept="application/pdf" multiple style="display:none"></label><span class="small muted" id="rMsg"></span></div>`:''}
  <table class="t"><thead><tr><th>วันที่</th><th>หนังสือ</th><th>ใช้กับ</th><th>ไฟล์</th>${admin?'<th></th>':''}</tr></thead><tbody>
  ${refs.map(r=>`<tr><td class="small" style="white-space:nowrap">${r.date?E(dTH(r.date)):'<span class="muted">ไม่ระบุ</span>'}</td><td>${E(r.title)}</td><td class="small">${E(r.use)}</td><td>${r.path?`<a href="#" data-open="${E(r.k)}">เปิด</a>`:'<span class="muted small">ยังไม่มีไฟล์</span>'}</td>${admin?`<td><label class="b sm">แนบ/แทนไฟล์<input type="file" accept="application/pdf" data-up="${E(r.k)}" style="display:none"></label></td>`:''}</tr>`).join('')}
  </tbody></table>${admin?'<button class="b sm" id="rAdd" style="margin-top:8px">+ เพิ่มหนังสือ</button>':''}</div>`;
  const byK=k=>refs.find(r=>r.k===k);
  $$('[data-open]',el).forEach(a=>a.onclick=async e=>{ e.preventDefault(); const {data,error}=await APP.sb.storage.from('ast-files').createSignedUrl(byK(a.dataset.open).path,600); if(error) return alert(error.message); window.open(data.signedUrl,'_blank'); });
  $$('[data-up]',el).forEach(i=>i.onchange=async()=>{ const f=i.files[0]; if(!f) return; try{ await uploadRef(byK(i.dataset.up),f); toast('แนบแล้ว'); render(); }catch(e){ alert(e.message||e); } });
  if($('#rBulk',el)) $('#rBulk',el).onchange=async e=>{ const files=[...e.target.files]; let ok=0; const miss=[];
    for(const f of files){ const nm=f.name.normalize('NFC'); const r=refs.find(x=>x.file&&x.file.normalize('NFC')===nm)||refs.find(x=>x.date&&nm.startsWith(String(+x.date.slice(0,4)+543)+x.date.slice(4,10))); if(!r){ miss.push(f.name); continue; }
      try{ $('#rMsg').textContent=`กำลังแนบ ${ok+1}/${files.length}…`; await uploadRef(r,f); ok++; }catch(err){ miss.push(f.name+' ('+(err.message||err)+')'); } }
    toast(`แนบแล้ว ${ok} ไฟล์`); render(); if(miss.length) alert('จับคู่ไม่ได้/ไม่สำเร็จ:\n'+miss.join('\n')); };
  if($('#rAdd',el)) $('#rAdd',el).onclick=async()=>{ const t=prompt('เลขที่ วันที่ และเรื่องของหนังสือ'); if(!t) return; const d=C.parseDateInput(prompt('วันที่หนังสือ (เช่น 29/1/2562) — เว้นว่างถ้าไม่ระบุ','')||''); const u=prompt('ใช้กับส่วนไหน','')||''; try{ await saveKV('ref','x'+Date.now(),{title:t,use:u,date:d||''}); render(); }catch(e){ alert(e.message); } };
};

/* ---------- ตั้งค่า ---------- */
VIEWS.settings=el=>{
  const st=S(), admin=APP.role==='admin';
  el.innerHTML=`<div class="card"><h3 style="margin-top:0">ตั้งค่าทั่วไป ${admin?'':'<span class="small muted">(ดูอย่างเดียว — แก้ได้เฉพาะผู้ดูแลสูงสุด)</span>'}</h3>${peopleList()}<div class="grid">
    <label class="f w2">ชื่อหน่วยงาน (หัวทะเบียน)<input id="sOrg" value="${E(st.org)}"></label><label class="f w2">ส่วนราชการ (บันทึกข้อความ)<input id="sGov" value="${E(st.govUnit)}"></label>
    <label class="f">โทรศัพท์<input id="sPhone" value="${E(st.phone)}"></label><label class="f">ที่ (คำนำหน้าเลขที่หนังสือ)<input id="sDocP" value="${E(st.docPrefix)}"></label>
    <label class="f">หัวหน้าเจ้าหน้าที่<input id="sHO" list="dlPeople" value="${E(st.headOfficer.name)}"><input id="sHOp" value="${E(st.headOfficer.pos)}"></label>
    <label class="f">รองผู้อำนวยการ<input id="sDP" list="dlPeople" value="${E(st.deputy.name)}"><input id="sDPp" value="${E(st.deputy.pos)}"></label>
    <label class="f w2">ผู้อำนวยการ<input id="sDR" list="dlPeople" value="${E(st.director.name)}"><input id="sDRp" value="${E(st.director.pos)}"><input id="sDRp2" value="${E(st.director.pos2)}"></label>
    <label class="f w4">คำสั่งมอบอำนาจ (ข้อกฎหมายในรายงานตรวจสอบประจำปี)<textarea id="sDel">${E(st.delegation)}</textarea></label>
    <label class="f w2">อาคาร (คั่นด้วย ,)<input id="sBld" value="${E(st.buildings.join(', '))}"></label><label class="f w2">ส่วน/งาน (คั่นด้วย ,)<input id="sSec" value="${E((st.sections||[]).join(', '))}"></label>
    <label class="f w2">ประเภทเงิน (ช่องติ๊ก คั่นด้วย ,)<input id="sFund" value="${E(st.funds.join(', '))}"></label><label class="f w2">วิธีการได้มา (ช่องติ๊ก คั่นด้วย ,)<input id="sMeth" value="${E(st.methods.join(', '))}"></label>
    <label class="f w4">ลิงก์สคริปต์ Google Drive (เว็บแอป Apps Script ของ dura@)<input id="sDrive" value="${E(st.driveUrl)}" placeholder="https://script.google.com/macros/s/…/exec"></label>
    <label class="f">ขนาดป้าย QR เริ่มต้น<select id="sLsz">${Object.entries(PRINT.LABEL_SIZES).map(([k,z])=>`<option value="${k}" ${(st.labelSize||'M')===k?'selected':''}>${z.t} (${z.cols*z.rows} ป้าย/A4)</option>`).join('')}</select></label>
    <label class="f">รูปที่ 1 ขนาดสูงสุด (KB)<input id="sPkb" type="number" value="${E(st.photoMaxKB)}"></label>
    <label class="f">เตือน "ซ่อมบ่อย" เมื่อซ่อมใน 12 เดือน ตั้งแต่ (ครั้ง)<input id="sRwN" type="number" min="1" value="${E(st.repWarnCount)}"></label>
    <label class="f">เตือน "ค่าซ่อมสูง" เมื่อค่าซ่อมรวม ตั้งแต่ (% ของราคาทุน)<input id="sRwP" type="number" min="1" value="${E(st.repWarnPct)}"></label>
    <label class="f"><span><input type="checkbox" id="sAllDrive" ${st.allPhotosDrive?'checked':''}> เก็บรูปทั้ง 3 รูปในไดรฟ์ dura@ (ประหยัดพื้นที่ระบบ — แนะนำ) (เมื่อพื้นที่ระบบไม่พอ)</span></label>
    <label class="f w2"><span><input type="checkbox" id="sPubQr" ${st.publicQr!==false?'checked':''}> สแกน QR แล้วคนทั่วไปเห็นข้อมูลครุภัณฑ์ได้โดยไม่ต้องเข้าสู่ระบบ (ไม่แสดงชื่อผู้รับผิดชอบรายบุคคล)</span></label>
    <label class="f w2"><span><input type="checkbox" id="sPubV" ${st.publicVendor!==false?'checked':''}> แสดงชื่อ ที่อยู่ โทรศัพท์ผู้ขาย ในหน้าสแกน QR</span></label>
  </div>
  <div class="sec">ประเภทครุภัณฑ์และอายุการใช้งานเริ่มต้น (ปี) — ตามตารางของ${E(PI_LIFE_REF)} ${admin?'<button class="b sm" id="sPiLife">ใส่จำนวนปีตามตารางสถาบัน</button>':''}</div><p class="small muted" style="margin:0 0 6px">ประเภทที่ตารางแยก 2 แบบ (ก่อสร้าง การเกษตร โรงงาน: เครื่องมือ 2 ปี / เครื่องจักรกล 5 ปี) เว้นว่าง ให้เลือกตามชนิดตอนลงทะเบียน · ไฟฟ้าและวิทยุ 5 ปี (เครื่องกำเนิดไฟฟ้า 15 ปี)</p>
  <div class="grid">${st.cats.map((c,i)=>`<label class="f">${E(c.name)}<input data-cat="${i}" type="number" value="${E(c.life??'')}"></label>`).join('')}</div>
  <div class="sec">เกณฑ์ขึ้นบัญชีสินทรัพย์ (ส่งการเงิน) ตามปีงบที่ได้มา</div>
  <table class="t" style="max-width:780px"><thead><tr><th>ปีงบ ตั้งแต่</th><th>ถึง</th><th>ตั้งแต่ (บาท) — ว่าง = ไม่คิดค่าเสื่อม</th><th>อ้างอิง</th></tr></thead><tbody>${st.thresholds.map((t,i)=>`<tr><td>${t.from||'-'}</td><td>${t.to>=9999?'ปัจจุบัน':t.to}</td><td><input data-th="${i}" value="${t.min??''}"></td><td class="small">${E(t.note)}</td></tr>`).join('')}</tbody></table>
  ${admin?'<button class="b p" id="sSave" style="margin-top:10px">บันทึกตั้งค่า</button>':''}</div>
  <div class="card"><h3 style="margin-top:0">ผู้ใช้ระบบ</h3><div id="mem">กำลังโหลด…</div>${admin?`<div class="row" style="margin-top:8px"><input id="mE" placeholder="อีเมล @bcnsurin.ac.th"><select id="mR"><option value="staff">เจ้าหน้าที่</option><option value="admin">ผู้ดูแลสูงสุด</option></select><label class="small"><input type="checkbox" id="mN"> กำหนดเลขได้</label><button class="b" id="mAdd">เพิ่ม/แก้สิทธิ์</button></div><p class="small muted">ผู้ใช้ใหม่ต้องมีบัญชีเข้าสู่ระบบของเว็บพัสดุก่อน (ผู้ดูแลสร้างใน Supabase → Authentication)</p>`:''}</div>
  ${admin?`<div class="card"><h3 style="margin-top:0">ข้อมูล</h3><div class="row">
    <label class="b">นำเข้าทะเบียนครุภัณฑ์ (import_assets.json)<input type="file" id="imp" accept=".json" style="display:none"></label>
    <label class="b">นำเข้าการผูก QR ป้ายเดิม (CSV: เลขครุภัณฑ์,ค่า QR,ระบบ)<input type="file" id="impQr" accept=".csv,.txt" style="display:none"></label>
    <button class="b" id="mvPh">ย้ายรูปที่ 1 ที่เก็บในระบบไปไดรฟ์</button>
    <label class="b">นำเข้ารูปครุภัณฑ์ (import_photos.json)<input type="file" id="impPh" accept=".json" style="display:none"></label>
    <button class="b" id="exp">สำรองข้อมูลทั้งหมด (JSON)</button>
    <label class="b d">กู้คืนจากไฟล์สำรอง<input type="file" id="restore" accept=".json" style="display:none"></label></div>
    <p class="small muted" style="margin:6px 0 0">ไฟล์สำรองอัตโนมัติทุกคืนอยู่ในไดรฟ์ dura@ → สำรองข้อมูลเว็บพัสดุ (ห้ามแชร์) → 07 ระบบทะเบียนครุภัณฑ์ (assets) → สำรองข้อมูล · กู้คืนจะแสดงจำนวนรายการที่ต่างจากปัจจุบันให้ยืนยันก่อน</p>
    <div class="small" id="impMsg" style="margin-top:6px"></div></div>`:`<div class="card"><button class="b" id="exp">สำรองข้อมูลทั้งหมด (JSON)</button></div>`}`;
  loadMembers();
  if(!admin) $$('#main .card:first-child input, #main .card:first-child textarea').forEach(i=>i.disabled=true);
  if($('#sPiLife')) $('#sPiLife').onclick=()=>{ st.cats.forEach((c,i)=>{ const v=PI_LIFE[c.name]; const inp=$(`[data-cat="${i}"]`); if(inp&&v!==undefined) inp.value=v==null?'':v; }); toast('ใส่จำนวนปีแล้ว กด "บันทึกตั้งค่า" เพื่อบันทึก'); };
  if($('#sSave')) $('#sSave').onclick=async()=>{ const sp=s=>s.split(',').map(x=>x.trim()).filter(Boolean);
    const d=Object.assign({},KV.settings.main||{},{org:$('#sOrg').value.trim(),govUnit:$('#sGov').value.trim(),phone:$('#sPhone').value.trim(),docPrefix:$('#sDocP').value.trim(),
      headOfficer:{name:$('#sHO').value.trim(),pos:$('#sHOp').value.trim()},deputy:{name:$('#sDP').value.trim(),pos:$('#sDPp').value.trim()},director:{name:$('#sDR').value.trim(),pos:$('#sDRp').value.trim(),pos2:$('#sDRp2').value.trim()},
      delegation:$('#sDel').value.trim(),buildings:sp($('#sBld').value),sections:sp($('#sSec').value),funds:sp($('#sFund').value),methods:sp($('#sMeth').value),driveUrl:$('#sDrive').value.trim(),
      labelSize:$('#sLsz').value||'M',photoMaxKB:num($('#sPkb').value)||50,repWarnCount:num($('#sRwN').value)||3,repWarnPct:num($('#sRwP').value)||50,allPhotosDrive:$('#sAllDrive').checked,publicQr:$('#sPubQr').checked,publicVendor:$('#sPubV').checked,
      cats:st.cats.map((c,i)=>({name:c.name,life:$(`[data-cat="${i}"]`).value?num($(`[data-cat="${i}"]`).value):null})),
      thresholds:st.thresholds.map((t,i)=>Object.assign({},t,{min:$(`[data-th="${i}"]`).value===''?null:num($(`[data-th="${i}"]`).value)}))});
    try{ await saveKV('settings','main',d); toast('บันทึกตั้งค่าแล้ว'); }catch(e){ alert(e.message); } };
  if($('#mAdd')) $('#mAdd').onclick=async()=>{ const {error}=await APP.sb.rpc('ast_set_member',{p_email:$('#mE').value.trim(),p_role:$('#mR').value,p_can_number:$('#mN').checked,p_remove:false}); if(error) return alert(error.message); loadMembers(); };
  $('#exp').onclick=()=>{ const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),by:APP.me,assets:[...ASSETS.values()],kv:KV},null,0)],{type:'application/json'}); const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=`สำรองทะเบียนครุภัณฑ์_${todayISO()}.json`; a.click(); };
  if($('#imp')) $('#imp').onchange=e=>importAssets(e.target.files[0]);
  if($('#impQr')) $('#impQr').onchange=e=>importQr(e.target.files[0]);
  if($('#impPh')) $('#impPh').onchange=e=>importPhotos(e.target.files[0]);
  if($('#mvPh')) $('#mvPh').onclick=movePhotosToDrive;
  if($('#restore')) $('#restore').onchange=e=>restoreBackup(e.target.files[0]);
};
async function loadMembers(){ const {data,error}=await APP.sb.from('ast_members').select('email,role,can_number').order('role'); const box=$('#mem'); if(!box) return;
  if(error) return box.textContent=error.message;
  box.innerHTML=`<table class="t" style="max-width:640px"><thead><tr><th>อีเมล</th><th>สิทธิ์</th><th>กำหนดเลข</th>${APP.role==='admin'?'<th></th>':''}</tr></thead><tbody>${data.map(m=>`<tr><td>${E(m.email)}</td><td>${m.role==='admin'?'ผู้ดูแลสูงสุด':'เจ้าหน้าที่'}</td><td>${m.role==='admin'||m.can_number?'✓':''}</td>${APP.role==='admin'?`<td><button class="b sm d" data-rm="${E(m.email)}">ถอนสิทธิ์</button></td>`:''}</tr>`).join('')}</tbody></table>`;
  $$('[data-rm]',box).forEach(b=>b.onclick=async()=>{ if(!confirm('ถอนสิทธิ์ '+b.dataset.rm+'?')) return; const {error}=await APP.sb.rpc('ast_set_member',{p_email:b.dataset.rm,p_role:'staff',p_can_number:false,p_remove:true}); if(error) return alert(error.message); loadMembers(); }); }
async function importAssets(file){
  if(!file) return; const msg=$('#impMsg'); let j; try{ j=JSON.parse(await readText(file)); }catch(e){ return alert('อ่านไฟล์ไม่ได้'); }
  const rows=j.assets||[]; if(!rows.length) return alert('ไม่มีรายการในไฟล์');
  const existing=new Set(list().map(r=>r.data.src).filter(Boolean));
  const todo=rows.filter(r=>!existing.has(r.src)); if(!confirm(`นำเข้า ${todo.length} รายการ (ข้ามที่เคยนำเข้าแล้ว ${rows.length-todo.length})?`)) return;
  const batch='import-'+todayISO(); let ok=0;
  for(let i=0;i<todo.length;i+=400){
    const chunk=todo.slice(i,i+400).map(r=>{ const d=Object.assign(blankAsset(),r,{importBatch:batch,status:'use'}); d.funds=[]; d.methods=[]; if(r.dupCode){ d.legacyDup=true; delete d.dupCode; } d.history=[{at:new Date().toISOString(),by:APP.me,type:'import',text:'นำเข้าจาก '+(j.source||'ไฟล์')+' ('+r.src+')'}]; return {data:d}; });
    const {data,error}=await APP.sb.from('ast_assets').insert(chunk).select('id,code,data,version,updated_at');
    if(error){ msg.innerHTML=`<span class="err">หยุดที่รายการ ${i+1}: ${E(error.message)}</span> (นำเข้าแล้ว ${ok}) — กดนำเข้าซ้ำได้ ระบบข้ามรายการที่นำเข้าแล้ว`; return; }
    data.forEach(r=>ASSETS.set(r.id,r)); ok+=data.length; msg.textContent=`นำเข้าแล้ว ${ok}/${todo.length}`;
  }
  if(j.gfmisReport&&j.gfmisReport.rows){ try{ await saveKV('gfmis','report2566',j.gfmisReport); }catch(e){ msg.textContent+=' · บันทึกรายงาน GFMIS ไม่สำเร็จ: '+e.message; } }
  msg.textContent=`นำเข้าเสร็จ ${ok} รายการ${j.gfmisReport?' + รายงาน GFMIS '+j.gfmisReport.rows.length+' แถว':''}`; toast('นำเข้าเสร็จ'); }
async function importPhotos(file){ if(!file) return; const msg={set textContent(t){ const m=$('#impMsg'); if(m) m.textContent=t; }, get textContent(){ const m=$('#impMsg'); return m?m.textContent:''; }}; let j; try{ j=JSON.parse(await readText(file)); }catch(e){ return alert('อ่านไฟล์ไม่ได้'); }
  let ok=0; const miss=[]; APP.busy=true; try{
  for(const p of j.photos||[]){ const r=list().find(x=>C.norm(x.data.code)===C.norm(p.code)); if(!r){ miss.push(p.code+' (ไม่พบเลข)'); continue; }
    try{ const bin=atob(p.data); const u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i); const blob=new Blob([u8],{type:p.mime||'image/jpeg'});
      let ph; if(p.slot===1&&!S().allPhotosDrive) ph=await putPhoto1(r.id,blob);
      else { const a0=r.data; const jj=await driveCall({action:'upload',kind:'photo',folder:['รูปครุภัณฑ์',a0.cat||'ไม่ระบุประเภท'],name:`${safeName(a0.code)}_${p.slot}.jpg`,mime:'image/jpeg',data:p.data}); ph={storage:'drive',fileId:jj.id,at:todayISO()}; }
      const a=JSON.parse(JSON.stringify(A(r.id))); a.photos=Object.assign({},a.photos,{[p.slot]:ph}); addHist(a,'photo','นำเข้ารูปที่ '+p.slot); await saveAsset(r.id,a); ok++; msg.textContent=`นำเข้ารูป ${ok}/${j.photos.length}`;
    }catch(e){ miss.push(p.code+' รูปที่ '+p.slot+': '+(e.message||e)); } }
  }finally{ APP.busy=false; }
  const sum=`นำเข้ารูปแล้ว ${ok} รูป`+(miss.length?` · ไม่สำเร็จ ${miss.length}: ${miss.join(' ; ')}`:''); msg.textContent=sum; alert(sum); }
// ย้ายรูปที่ 1 จากที่เก็บในระบบ (ast-photo) ไปไดรฟ์ — สำเนาเดิมในระบบไม่ลบ (เจ้าหน้าที่ลบเองได้ภายหลัง)
async function movePhotosToDrive(){ const todo=list().filter(r=>{ const p=(r.data.photos||{})[1]; return p&&p.storage==='supabase'&&p.bucket==='ast-photo'; });
  if(!todo.length) return alert('ไม่มีรูปที่ 1 ที่เก็บในระบบ — รูปทั้งหมดอยู่ในไดรฟ์แล้ว');
  if(!confirm(`ย้ายรูปที่ 1 จำนวน ${todo.length} รูป ไปเก็บในไดรฟ์?\n(สำเนาในระบบยังเก็บไว้ ไม่ลบ)`)) return;
  const msg={set textContent(t){ const m=$('#impMsg'); if(m) m.textContent=t; }}; let ok=0; const err=[]; APP.busy=true;
  try{ for(const r of todo){ try{ const p=r.data.photos[1]; const res=await fetch(APP.sb.storage.from('ast-photo').getPublicUrl(p.path).data.publicUrl+'?t='+Date.now()); if(!res.ok) throw new Error('อ่านรูปเดิมไม่ได้');
      const j=await driveCall({action:'upload',kind:'photo',folder:['รูปครุภัณฑ์',r.data.cat||'ไม่ระบุประเภท'],name:`${safeName(r.data.code)}_1.jpg`,mime:'image/jpeg',data:await blobToB64(await res.blob())});
      const cur=JSON.parse(JSON.stringify(A(r.id))); cur.photos=Object.assign({},cur.photos,{1:{storage:'drive',fileId:j.id,at:todayISO(),movedFrom:p.path}}); addHist(cur,'photo','ย้ายรูปที่ 1 ไปไดรฟ์'); await saveAsset(r.id,cur); ok++; msg.textContent=`ย้ายรูป ${ok}/${todo.length}`;
    }catch(e){ err.push((r.data.code||r.id)+': '+(e.message||e)); } } }finally{ APP.busy=false; }
  const sum=`ย้ายรูปที่ 1 ไปไดรฟ์แล้ว ${ok} รูป`+(err.length?` · ไม่สำเร็จ ${err.length}: ${err.slice(0,10).join(' ; ')}`:''); msg.textContent=sum; alert(sum); }
// กู้คืน: ใช้ไฟล์จากปุ่ม "สำรองข้อมูลทั้งหมด" หรือไฟล์สำรองอัตโนมัติ (รูปแบบเดียวกัน)
// เขียนทับเฉพาะรายการที่ต่างจากปัจจุบัน + เพิ่มรายการที่หายไป · รายการที่มีอยู่แต่ไม่อยู่ในไฟล์ไม่แตะ (ลบครุภัณฑ์ไม่ได้)
async function restoreBackup(file){ if(!file) return; if(APP.role!=='admin') return alert('เฉพาะผู้ดูแลสูงสุด');
  let j; try{ j=JSON.parse(await readText(file)); }catch(e){ return alert('อ่านไฟล์ไม่ได้'); }
  if(!Array.isArray(j.assets)||!j.kv) return alert('ไฟล์นี้ไม่ใช่ไฟล์สำรองของระบบทะเบียนครุภัณฑ์');
  const same=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
  const chg=[], add=[]; j.assets.forEach(r=>{ if(!r||!r.id||!r.data) return; const cur=ASSETS.get(r.id); if(!cur) add.push(r); else if(!same(cur.data,r.data)) chg.push(r); });
  const kchg=[]; Object.entries(j.kv).forEach(([kind,o])=>Object.entries(o||{}).forEach(([id,data])=>{ if(!same((KV[kind]||{})[id],data)) kchg.push({kind,id,data}); }));
  const extra=[...ASSETS.keys()].filter(id=>!j.assets.some(r=>r.id===id)).length;
  if(!chg.length&&!add.length&&!kchg.length) return alert('ข้อมูลในไฟล์ตรงกับข้อมูลปัจจุบันทุกรายการ ไม่ต้องกู้คืน');
  if(!confirm(`กู้คืนจากไฟล์สำรองวันที่ ${dTH((j.exportedAt||'').slice(0,10))||'?'}\n\n• ครุภัณฑ์ที่ข้อมูลต่างจากปัจจุบัน ${chg.length} รายการ (จะถูกเขียนทับด้วยข้อมูลในไฟล์)\n• ครุภัณฑ์ที่หายไป ${add.length} รายการ (จะเพิ่มกลับ)\n• ข้อมูลอื่น (ตั้งค่า เลขล่าสุด รอบตรวจ ฯลฯ) ${kchg.length} รายการ\n• รายการที่มีในระบบแต่ไม่มีในไฟล์ ${extra} รายการ (ไม่แตะ)\n\nแนะนำ: กด "สำรองข้อมูลทั้งหมด" เก็บข้อมูลปัจจุบันไว้ก่อน\nยืนยันกู้คืน?`)) return;
  const msg=$('#impMsg'); APP.busy=true; let ok=0; const err=[];
  try{
    for(const r of chg){ try{ const d=JSON.parse(JSON.stringify(r.data)); await saveAsset(r.id,d); ok++; }catch(e){ err.push((r.data.code||r.id)+': '+e.message); } if(msg&&ok%50===0) msg.textContent=`กู้คืน ${ok}/${chg.length+add.length}`; }
    for(const r of add){ try{ const {data:row,error}=await APP.sb.from('ast_assets').insert({id:r.id,data:r.data}).select('id,code,data,version,updated_at').single(); if(error) throw error; ASSETS.set(row.id,row); ok++; }catch(e){ err.push((r.data.code||r.id)+': '+e.message); } }
    for(const k of kchg){ try{ await saveKV(k.kind,k.id,k.data); ok++; }catch(e){ err.push(k.kind+'/'+k.id+': '+e.message); } }
  }finally{ APP.busy=false; }
  const sum=`กู้คืนแล้ว ${ok} รายการ`+(err.length?` · ไม่สำเร็จ ${err.length}: ${err.slice(0,10).join(' ; ')}`:''); if($('#impMsg')) $('#impMsg').textContent=sum; alert(sum); render(); }
async function importQr(file){ if(!file) return; const lines=(await readText(file)).split(/\r?\n/).map(l=>l.split(',')).filter(x=>x[0]&&x[1]); let ok=0,miss=[];
  for(const [code,val,sys] of lines){ const r=list().find(x=>C.norm(x.data.code)===C.norm(code)); if(!r){ miss.push(code); continue; } const a=JSON.parse(JSON.stringify(r.data)); if((a.qrLinks||[]).some(q=>q.value===val.trim())) continue; (a.qrLinks=a.qrLinks||[]).push({value:val.trim(),system:(sys||'').trim()}); try{ await saveAsset(r.id,a); ok++; }catch(e){ miss.push(code); } }
  $('#impMsg').textContent=`ผูก QR ${ok} รายการ${miss.length?` · ไม่พบ ${miss.length}: ${miss.slice(0,10).join(', ')}`:''}`; }

/* ======================= เริ่ม ======================= */
(async function boot(){
  if(typeof SUPABASE_URL==='undefined'){ document.body.innerHTML='<p style="padding:20px">ไม่พบการตั้งค่า Supabase</p>'; return; }
  APP.sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);
  APP.sb.auth.onAuthStateChange(ev=>{ if(ev==='PASSWORD_RECOVERY') pwView(false,true); });
  if(/type=recovery/.test(location.hash)) return;
  const {data:{session}}=await APP.sb.auth.getSession(); if(session) afterLogin(); else loginView();
})();
