/* ระบบทะเบียนครุภัณฑ์ — ฟังก์ชันคำนวณ (ไม่มีส่วนหน้าจอ ทดสอบได้ด้วย node) */
(function(root){
'use strict';
const TH_MON=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const TH_MON_S=['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
const CATS=['คอมพิวเตอร์','สำนักงาน','ไฟฟ้าและวิทยุ','วิทยาศาสตร์และการแพทย์','งานบ้านงานครัว','ก่อสร้าง','การเกษตร','โฆษณาและเผยแพร่','การศึกษา','ยานพาหนะและขนส่ง','ดนตรี','โรงงาน','กีฬา','สนาม','สำรวจ','อื่น ๆ'];
// เกณฑ์ขึ้นบัญชีสินทรัพย์ (ส่งการเงิน) ตามปีงบที่ได้มา — แก้ได้ในตั้งค่า
const DEF_THRESH=[
  {from:0,to:2539,min:null,note:'ก่อนปีงบ 2540 คุมในทะเบียนอย่างเดียว ไม่คิดค่าเสื่อม (ว 33545/2544)'},
  {from:2540,to:2545,min:30000,note:'ปีงบ 2540–2545 ตั้งแต่ 30,000 บาท'},
  {from:2546,to:2562,min:5000,note:'ปีงบ 2546–2562 ตั้งแต่ 5,000 บาท (ว 338/2546)'},
  {from:2563,to:9999,min:10000,note:'ปีงบ 2563 เป็นต้นไป ตั้งแต่ 10,000 บาท (ว 43/2562)'}];
const STATUS={use:'ใช้งาน',broken:'ชำรุด',deteriorated:'เสื่อมสภาพ',unneeded:'หมดความจำเป็น',lost:'สูญหาย',notfound:'ไม่พบ',disposing:'รอจำหน่าย',disposed:'จำหน่ายแล้ว',transferred:'โอนออก'};
const OUT_STATUS={disposed:1,transferred:1};

const r2=x=>Math.round((+x||0)*100)/100;
function num(x){ if(x==null||x==='') return 0; const n=parseFloat(String(x).replace(/,/g,'')); return isFinite(n)?n:0; }
function money(x){ return r2(x).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}); }
function intc(x){ return Math.round(+x||0).toLocaleString('en-US'); }
const TH_DIG='๐๑๒๓๔๕๖๗๘๙';
function thaiNum(s){ return String(s).replace(/[0-9]/g,d=>TH_DIG[d]); }
function parseISO(s){ const m=/^(\d{4})-(\d{2})-(\d{2})/.exec(s||''); return m?{y:+m[1],m:+m[2],d:+m[3]}:null; }
function fyOf(iso){ const p=parseISO(iso); if(!p) return null; return p.y+543+(p.m>=10?1:0); }
function dTH(iso,full){ const p=parseISO(iso); if(!p) return ''; return `${p.d} ${(full?TH_MON:TH_MON_S)[p.m-1]} ${p.y+543}`; }
function todayISO(){ const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function curFY(){ return fyOf(todayISO()); }
// รับวันที่ที่พิมพ์แบบไทย 25/4/2562 หรือ ISO
function parseDateInput(s){ s=String(s||'').trim(); if(!s) return null;
  if(/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m=/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/.exec(s); if(!m) return undefined;
  let y=+m[3]; if(y<100) y+=2500; if(y>2400) y-=543;
  const dd=+m[1], mm=+m[2]; if(mm<1||mm>12||dd<1||dd>31) return undefined;
  return `${y}-${String(mm).padStart(2,'0')}-${String(dd).padStart(2,'0')}`; }

function unitPrice(a){ return num(a.price); }
function totalCost(a){ return r2(num(a.price)*(num(a.qty)||1)); }

/* ค่าเสื่อมราคาแบบเส้นตรงรายเดือน
   - ได้รับวันที่ 1–15 นับเดือนนั้นเต็มเดือน, 16 ขึ้นไปเริ่มเดือนถัดไป
   - ค่าเสื่อมต่อปีงบ = ราคาทุน ÷ (อายุ×12) × จำนวนเดือนในปีงบนั้น (ปัด 2 ตำแหน่ง)
   - ปีสุดท้ายคงมูลค่าสุทธิ 1 บาท (ค่าเสื่อมปีสุดท้าย = ราคาทุน − 1 − ค่าเสื่อมสะสมก่อนหน้า)
   คืนค่า [{fy, months, dep, acc, net}] */
function depSchedule(a,opt){
  opt=opt||{};
  const cost=totalCost(a), life=num(a.life), p=parseISO(a.acq);
  if(!p||!(life>0)||!(cost>1)) return [];
  const half=opt.halfMonthRule!==false;
  let m0=(p.y)*12+(p.m-1); if(half&&p.d>15) m0+=1;   // เดือนแรกที่เริ่มนับ (นับเดือนแบบสัมบูรณ์ ค.ศ.)
  const N=Math.round(life*12), mEnd=m0+N;              // [m0, mEnd)
  const monthly=cost/N;
  const fyStartM=f=>(f-544)*12+9;                      // ต.ค. ของปีงบ f (ค.ศ. = f-544)
  const fyFirst=Math.floor((m0-9)/12)+544+0;           // ปีงบของเดือน m0
  const f0=(()=>{ let f=fyFirst; while(fyStartM(f+1)<=m0) f++; while(fyStartM(f)>m0) f--; return f; })();
  const out=[]; let acc=0;
  for(let f=f0; ; f++){
    const s=Math.max(m0,fyStartM(f)), e=Math.min(mEnd,fyStartM(f+1));
    if(e<=s){ if(fyStartM(f)>=mEnd) break; continue; }
    const months=e-s; let dep=r2(monthly*months);
    const last=e>=mEnd;
    if(last||acc+dep>cost-1) dep=r2(cost-1-acc);
    acc=r2(acc+dep);
    out.push({fy:f,months,dep,acc,net:r2(cost-acc)});
    if(last) break;
  }
  return out;
}
// ค่าเสื่อม ณ ปีงบ f: {dep, acc, net, months, fullyDep}
function depAt(a,f,opt){
  const s=depSchedule(a,opt), cost=totalCost(a);
  if(!s.length) return {dep:0,acc:0,net:cost,months:0,none:true};
  if(f<s[0].fy) return {dep:0,acc:0,net:cost,months:0,before:true};
  const row=s.find(x=>x.fy===f);
  if(row) return Object.assign({},row);
  const lastRow=s[s.length-1];
  return {dep:0,acc:lastRow.acc,net:lastRow.net,months:0,fullyDep:true};
}
function thresholdFor(fy,th){ th=th||DEF_THRESH; return th.find(t=>fy>=t.from&&fy<=t.to)||null; }
// ถึงเกณฑ์ส่งการเงินหรือไม่ (ใช้ราคาต่อหน่วย/ชุด และเกณฑ์ของปีงบที่ได้มา)
function isFinanceAsset(a,th){ const f=fyOf(a.acq); if(!f) return false; const t=thresholdFor(f,th); if(!t||t.min==null) return false; return unitPrice(a)>=t.min; }
function financeGroup(a){ const f=fyOf(a.acq); return f&&f>=2563?'post2563':'pre2563'; }
// ครุภัณฑ์ยังอยู่ในทะเบียน ณ สิ้นปีงบ f หรือไม่
function inRegisterAt(a,f){
  const fa=fyOf(a.acq); if(fa&&fa>f) return false;
  if(OUT_STATUS[a.status]){ const fd=fyOf(a.outDate||(a.dispose&&a.dispose.date)); if(!fd||fd<=f) return false; }
  return !a.voided;
}

/* เลขครุภัณฑ์: ส่วนท้ายสุดก่อน /ปี คือเลขลำดับ  เช่น วพบ.สร.4110-001-0001-01/69 → prefix "วพบ.สร.4110-001-0001-" run "01" year "69" */
function splitCode(code){
  const m=/^(.*?)(\d+)(\s*\/\s*(\d{2,4}))?$/.exec(String(code||'').trim());
  if(!m) return null;
  return {prefix:m[1], run:m[2], year:m[4]||'', width:m[2].length};
}
function counterKey(prefix,year){ return prefix+'|'+(year||''); }
function nextCode(prefix,year,last,width){
  const n=(parseInt(last,10)||0)+1; const w=Math.max(width||2,String(n).length);
  return prefix+String(n).padStart(w,'0')+(year?'/'+year:''); }
// หาเลขสูงสุดจากรายการที่มีอยู่ ต่อ prefix+ปี
function maxRunFrom(codes,prefix,year){
  let max=0,width=2;
  codes.forEach(c=>{ const s=splitCode(c); if(s&&s.prefix===prefix&&s.year===(year||'')){ const n=parseInt(s.run,10); if(n>max){max=n;width=s.width;} } });
  return {max,width};
}

function norm(s){ return String(s||'').toLowerCase().replace(/\s+/g,' ').trim(); }
// ค้นหาหลายคำ (ทุกคำต้องเจอ) "อาคาร 4" / "ชั้น 2" นับเป็นคำเดียว
function terms(q){ q=norm(q).replace(/(อาคาร|ตึก|ชั้น|ห้อง)\s+(\S+)/g,'$1 $2'); return q.split(' ').filter(Boolean).map(t=>t.replace(/ /g,' ')); }
function matchAll(text,ts){ const t=norm(text); return ts.every(x=>t.includes(x)); }

const api={TH_MON,TH_MON_S,CATS,DEF_THRESH,STATUS,OUT_STATUS,r2,num,money,intc,thaiNum,parseISO,fyOf,dTH,todayISO,curFY,parseDateInput,unitPrice,totalCost,depSchedule,depAt,thresholdFor,isFinanceAsset,financeGroup,inRegisterAt,splitCode,counterKey,nextCode,maxRunFrom,norm,terms,matchAll};
if(typeof module!=='undefined'&&module.exports) module.exports=api; else root.CORE=api;
})(this);
