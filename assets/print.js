/* ระบบทะเบียนครุภัณฑ์ — พิมพ์ทะเบียน รายงาน ป้าย QR และส่งออก Excel */
'use strict';
const PRINT=(()=>{
// ทะเบียน/รายการ/ป้าย = เลขอารบิก (ฟอนต์ PSK) · บันทึกข้อความตามแบบหนังสือราชการ = เลขไทย (ฟอนต์ IT๙)
// ฟอนต์ Sarabun ฝังมากับระบบ (OFL) — ตัวเลขเป็นอารบิกแน่นอน ไม่ขึ้นกับฟอนต์ในเครื่อง (บางเครื่องติดตั้ง TH SarabunPSK ที่แสดงเลขไทย)
const FONT_DIR=location.origin+location.pathname.replace(/[^/]*$/,'')+'fonts/';
const UR_TH='U+02D7,U+0303,U+0331,U+0E01-0E5B,U+200C-200D,U+25CC', UR_LAT='U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD';
const FACES=[400,700].map(wt=>[['thai',UR_TH],['latin',UR_LAT]].map(([sub,ur])=>`@font-face{font-family:"SarabunReg";font-style:normal;font-weight:${wt};font-display:block;size-adjust:76%;src:url(${FONT_DIR}sarabun-${sub}-${wt}-normal.woff2) format("woff2");unicode-range:${ur}}`).join('')).join('');
const FONT='"SarabunReg","TH Sarabun New","Tahoma",sans-serif';
const FONT_IT='"TH SarabunIT๙","TH SarabunIT9","TH SarabunPSK","TH Sarabun New",sans-serif';
const T=C.thaiNum;
const BASE=FACES+`*{box-sizing:border-box}body{font-family:${FONT};font-size:15pt;line-height:1.2;margin:0;color:#000}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #000;padding:1px 4px;vertical-align:top}th{font-weight:700;text-align:center;vertical-align:middle}
.num{text-align:right;white-space:nowrap}.c{text-align:center}.pb{page-break-after:always}.nob td,.nob th{border:0}
h1,h2{margin:0;text-align:center}h1{font-size:20pt}h2{font-size:17pt}.dot{border-bottom:1px dotted #000;display:inline-block;min-width:60px;padding:0 4px}
thead{display:table-header-group}tfoot{display:table-footer-group}tr{page-break-inside:avoid}
.box{display:inline-block;width:12px;height:12px;border:1px solid #000;margin:0 3px 0 10px;text-align:center;line-height:11px;font-size:11pt}
.sig{text-align:center;margin-top:18px}.bar{border:1px solid #000;padding:2px 6px;font-size:13pt;margin:4px 0}
@media screen{body{background:#eee}.page{background:#fff;margin:10px auto;padding:12mm;max-width:210mm}.land .page{max-width:297mm}.tools{position:sticky;top:0;background:#1f4f6b;color:#fff;padding:6px 10px;font-family:sans-serif;font-size:14px}}
@media print{.tools{display:none}.page{padding:0}}`;
function win(title,body,landscape,extraCss,thai,w0){
  const w=w0||window.open('','_blank'); if(!w){ alert('เบราว์เซอร์บล็อกหน้าต่างใหม่ — อนุญาต pop-up สำหรับเว็บนี้'); return; }
  w.document.open(); w.document.write(`<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><title>${E(title)}</title><style>@page{size:A4 ${landscape?'landscape':'portrait'};margin:12mm 10mm}${BASE}${thai?`body{font-family:${FONT_IT}}`:''}${extraCss||''}</style></head><body class="${landscape?'land':''}"><div class="tools">${E(title)} · กด Ctrl+P เพื่อพิมพ์/บันทึกเป็น PDF (เลือกขนาด A4${landscape?' แนวนอน':''}) <button onclick="print()">พิมพ์</button></div>${body}</body></html>`);
  w.document.close();
  // บันทึกข้อความตามแบบหนังสือราชการ: แปลงเป็นเลขไทยทุกตัว (แม้เครื่องไม่มีฟอนต์ IT๙)
  if(thai&&w.document.createTreeWalker){ const tw=w.document.createTreeWalker(w.document.body,4); const ns=[]; while(tw.nextNode()) ns.push(tw.currentNode);
    ns.forEach(n=>{ if(n.parentNode.closest&&n.parentNode.closest('.tools')) return; if(/[0-9]/.test(n.nodeValue)) n.nodeValue=T(n.nodeValue); }); }
  return w;
}
const D=iso=>C.dTH(iso)||'';
const pct=a=>num(a.life)>0?(Math.round(10000/num(a.life))/100):'';
function fundBoxes(a){ const L=['เงินงบประมาณ','เงินนอกงบประมาณ','เงินบริจาค / เงินช่วยเหลือ','อื่น ๆ']; const sel=new Set(); const other=[];
  const all=(a.funds&&a.funds.length?a.funds:[]).concat(a.fund?[a.fund]:[]);
  all.forEach(f=>{ if(L.includes(f)) sel.add(f); else if(/บริจาค|ช่วยเหลือ/.test(f)) sel.add(L[2]); else if(/^เงินงบประมาณ|^งบประมาณ/.test(f)) sel.add(L[0]); else if(/นอกงบ/.test(f)) sel.add(L[1]); else if(f&&f!=='-'){ sel.add(L[3]); other.push(f); } });
  return L.map(l=>`<span class="box">${sel.has(l)?'✓':''}</span>${l}${l==='อื่น ๆ'&&other.length?' ('+E([...new Set(other)].join(', '))+')':''}`).join(''); }
function methBoxes(a){ const L=['ตกลงราคา','สอบราคา','ประกวดราคา','วิธีพิเศษ','รับบริจาค']; const sel=new Set(); const other=[];
  const all=(a.methods&&a.methods.length?a.methods:[]).concat(a.method?[a.method]:[]).concat(a.methodOther?[a.methodOther]:[]);
  all.forEach(m=>{ if(L.includes(m)) sel.add(m); else if(/ตกลงราคา/.test(m)) sel.add(L[0]); else if(/สอบราคา/.test(m)) sel.add(L[1]); else if(/ประกวดราคา|อีอ๊อกชั่น|auction/i.test(m)) sel.add(L[2]); else if(/วิธีพิเศษ/.test(m)) sel.add(L[3]); else if(/บริจาค/.test(m)) sel.add(L[4]); else if(m&&m!=='-') other.push(m); });
  return L.map(l=>`<span class="box">${sel.has(l)?'✓':''}</span>${l}`).join('')+`<span class="box">${other.length?'✓':''}</span>อื่น ๆ ${other.length?'('+E([...new Set(other)].join(', '))+')':''}`; }

/* ---------- ทะเบียนคุมทรัพย์สิน (1 แผ่นต่อ 1 รายการ) ---------- */
function pendN(as){ return as.filter(a=>a&&a.review&&a.review.st&&a.review.st!=='ok').length; }
function pendOk(as){ const n=pendN(as); return !n||confirm('มี '+n+' รายการยังรอตรวจ/ส่งกลับให้แก้ พิมพ์ต่อหรือไม่?\n(ทะเบียนที่พิมพ์จะมีคำว่า "รอตรวจ" กำกับ)'); }
function pendMark(a){ return a&&a.review&&a.review.st&&a.review.st!=='ok'?'<div class="bar" style="border-color:#c2410c;color:#c2410c">รอตรวจ — ยังไม่ผ่านการตรวจของผู้ดูแลสูงสุด</div>':''; }
function controlFront(a,depFy){
  const st=S(), fin=C.isFinanceAsset(a,st.thresholds), cost=C.totalCost(a);
  const sch=C.depSchedule(a).filter(x=>x.fy<=depFy);
  const rows=[`<tr><td class="c">${E(D(a.acq))}</td><td>${E(a.docNo||a.poNo||'')}</td><td>${E([a.name,a.brand,a.model].filter(Boolean).join(' '))}${a.serial?'<br>S/N '+E(a.serial):''}</td><td class="c">${E(a.qty||1)}</td><td class="num">${money(a.price)}</td><td class="num">${money(cost)}</td><td class="c">${E(a.life||'')}</td><td class="c">${pct(a)}</td><td></td><td></td><td class="num">${money(cost)}</td><td>${E(a.gfmis&&a.gfmis[0]?'สินทรัพย์ '+a.gfmis[0].no:'')}</td></tr>`];
  sch.forEach(x=>{ if(a.dispose&&C.fyOf(a.dispose.date)&&x.fy>C.fyOf(a.dispose.date)) return; rows.push(`<tr><td class="c">30 ก.ย. ${x.fy}</td><td></td><td>ค่าเสื่อมราคาปีงบประมาณ ${x.fy}${x.months<12?` (${x.months} เดือน)`:''}</td><td></td><td></td><td></td><td></td><td></td><td class="num">${money(x.dep)}</td><td class="num">${money(x.acc)}</td><td class="num">${money(x.net)}</td><td></td></tr>`); });
  if(a.dispose&&a.dispose.date) rows.push(`<tr><td class="c">${E(D(a.dispose.date))}</td><td>${E(a.dispose.no||'')}</td><td>จำหน่าย (${E(a.dispose.method||'')})</td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`);
  while(rows.length<14) rows.push('<tr>'+'<td>&nbsp;</td>'.repeat(12)+'</tr>');
  const g=(a.gfmis||[]).map(x=>x.no+(x.part?' ('+x.part+')':'')).join(', ');
  return `<div class="page"><h1>ทะเบียนคุมทรัพย์สิน</h1>${pendMark(a)}
  <table class="nob" style="margin-top:4px"><tr><td style="width:55%"></td><td>ส่วนราชการ <span class="dot">${E(st.org)}</span></td></tr><tr><td></td><td>หน่วยงาน <span class="dot">${E(st.dept)}</span></td></tr></table>
  ${fin?'':'<div class="bar">ครุภัณฑ์มูลค่าต่ำกว่าเกณฑ์ — ค่าเสื่อมราคาในทะเบียนนี้คำนวณเพื่อการบริหารพัสดุ ไม่บันทึกบัญชี</div>'}
  <table class="nob"><tr><td>ประเภท <span class="dot">ครุภัณฑ์${E(a.cat)}</span> รหัส <span class="dot">${E(a.code||'-')}</span></td><td>ลักษณะ / คุณสมบัติ <span class="dot">${E(a.spec||a.name)}</span> รุ่น / แบบ <span class="dot">${E([a.brand,a.model].filter(Boolean).join(' ')||'-')}</span></td></tr>
  <tr><td colspan="2">สถานที่ตั้ง / หน่วยงานที่รับผิดชอบ <span class="dot">${E([placeText(a),a.section,a.owner].filter(Boolean).join(' / ')||'-')}</span> ${g?`เลขที่สินทรัพย์ (GFMIS) <span class="dot">${E(g)}</span>`:''}</td></tr>
  <tr><td colspan="2">ชื่อผู้ขาย / ผู้รับจ้าง / ผู้บริจาค <span class="dot">${E(a.vendor||'-')}</span></td></tr>
  <tr><td colspan="2">ที่อยู่ <span class="dot" style="min-width:300px">${E(a.vendorAddr||'')}</span> โทรศัพท์ <span class="dot">${E(a.vendorTel||'')}</span></td></tr>
  <tr><td colspan="2">ประเภทเงิน ${fundBoxes(a)}</td></tr><tr><td colspan="2">วิธีการได้มา ${methBoxes(a)}</td></tr></table>
  <table style="margin-top:4px;font-size:13.5pt"><thead><tr><th style="width:11%">วัน เดือน ปี</th><th style="width:9%">ที่เอกสาร</th><th>รายการ</th><th style="width:6%">จำนวนหน่วย</th><th style="width:9%">ราคาต่อหน่วย / ชุด / กลุ่ม</th><th style="width:9%">มูลค่ารวม</th><th style="width:5%">อายุใช้งาน</th><th style="width:5%">อัตราค่าเสื่อมราคา</th><th style="width:9%">ค่าเสื่อมราคาประจำปี</th><th style="width:9%">ค่าเสื่อมราคาสะสม</th><th style="width:9%">มูลค่าสุทธิ</th><th style="width:8%">หมายเหตุ</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}
function repairPage(a){
  const rep=repairsOf(a); const rows=rep.map((x,i)=>`<tr><td class="c">${i+1}</td><td class="c">${E(D(x.date))}</td><td>${E(x.item)}</td><td class="num">${money(x.amount)}</td><td>${E(x.note||'')}</td></tr>`);
  while(rows.length<20) rows.push(`<tr><td>&nbsp;</td><td></td><td></td><td></td><td></td></tr>`);
  const tot=rep.reduce((s,x)=>s+num(x.amount),0), cost=C.totalCost(a);
  return `<div class="page"><h2>ประวัติการซ่อมบำรุงรักษาทรัพย์สิน</h2><p style="margin:4px 0">รหัส <span class="dot">${E(a.code||'-')}</span> รายการ <span class="dot">${E([a.name,a.brand,a.model].filter(Boolean).join(' '))}</span> S/N <span class="dot">${E(a.serial||'-')}</span> สถานที่ตั้ง <span class="dot">${E(placeText(a)||'-')}</span></p>
  <table><thead><tr><th style="width:8%">ครั้งที่</th><th style="width:16%">วัน เดือน ปี</th><th>รายการ</th><th style="width:14%">จำนวนเงิน</th><th style="width:20%">หมายเหตุ</th></tr></thead><tbody>${rows.join('')}
  <tr><td colspan="3" class="num"><b>รวมค่าซ่อมบำรุงสะสม</b>${cost?` (${(tot/cost*100).toFixed(1)}% ของราคาทุน ${money(cost)} บาท)`:''}</td><td class="num"><b>${money(tot)}</b></td><td></td></tr></tbody></table>
  ${/ยานพาหนะ/.test(a.cat||'')?'<p style="font-size:12pt">หมายเหตุ: รถราชการบันทึกประวัติการซ่อมบำรุงตามแบบ 6 ท้ายระเบียบว่าด้วยรถราชการด้วย</p>':''}</div>`;
}
/* ---------- ทะเบียนครุภัณฑ์ (แยกแผ่นตามประเภท) ---------- */
function registerSheets(as){
  const st=S(); const by={}; as.forEach(a=>{ (by[a.cat||'ไม่ระบุ']=by[a.cat||'ไม่ระบุ']||[]).push(a); });
  return Object.entries(by).map(([cat,xs],gi,arr)=>{ const names=[...new Set(xs.map(a=>a.name))];
    const rows=xs.map(a=>{ const p=C.r2(num(a.price)), baht=Math.floor(p), sat=Math.round((p-baht)*100);
      const ch=(a.history||[]).filter(h=>['move','dispose','insp','disp'].includes(h.type)).map(h=>D(h.at.slice(0,10))+' '+h.text);
      return `<tr><td class="c">${E(D(a.acq))}</td><td>${E(a.code||'')}</td><td>${[a.name,a.spec,a.brand?'ยี่ห้อ '+a.brand:'',a.model?'รุ่น '+a.model:''].filter(Boolean).map(E).join('<br>')}</td><td>${E(a.serial||'')}</td><td class="num">${baht.toLocaleString('en-US')}</td><td class="c">${String(sat).padStart(2,'0')}</td>
      <td>${E((a.methods&&a.methods.length?a.methods.join(', '):a.method)||'')}</td><td>${E(a.docNo||a.poNo||'')}</td><td>${E(placeText(a))}${a.owner?'<br>'+E(a.owner):''}</td><td>${E(a.payDoc||'')}</td><td style="font-size:12pt">${ch.map(E).join('<br>')}</td><td>${E(a.dispose&&a.dispose.no||'')}</td><td style="font-size:12pt">${E(a.note||'')}</td></tr>`; }).join('');
    return `<div class="page ${gi<arr.length-1?'pb':''}"><table><thead><tr class="nob"><th colspan="13" style="border:0"><h1>ทะเบียนครุภัณฑ์</h1>
      <div style="text-align:right;font-weight:400">ส่วนราชการ <span class="dot">${E(st.org)}</span><br>หน่วยงาน <span class="dot">${E(st.dept)}</span></div>
      <div style="text-align:left;font-weight:400">ประเภท <span class="dot">ครุภัณฑ์${E(cat)}</span> &nbsp; ชื่อหรือชนิดครุภัณฑ์ <span class="dot">${E(names.length===1?names[0]:'')}</span></div></th></tr>
      <tr><th rowspan="2" style="width:8%">วัน เดือน ปี</th><th rowspan="2" style="width:12%">เลขที่หรือรหัส</th><th rowspan="2">ยี่ห้อ ชนิด แบบ<br>ขนาดและลักษณะ</th><th rowspan="2" style="width:8%">หมายเลขและทะเบียน</th><th colspan="2">ราคาต่อหน่วย</th><th rowspan="2" style="width:7%">วิธีการได้มา</th><th rowspan="2" style="width:7%">เลขที่เอกสาร</th><th rowspan="2" style="width:10%">ใช้ประจำที่</th><th rowspan="2" style="width:6%">หลักฐานการจ่าย</th><th rowspan="2" style="width:9%">รายการเปลี่ยนแปลง</th><th rowspan="2" style="width:6%">เลขที่เอกสาร</th><th rowspan="2" style="width:7%">หมายเหตุ</th></tr>
      <tr><th style="width:6%">บาท</th><th style="width:3%">สต.</th></tr></thead><tbody>${rows}</tbody></table></div>`; }).join('');
}
function forms(ids,type,depFy){
  depFy=depFy||curFY(); const as=ids.map(id=>A(id)).filter(Boolean); if(!pendOk(as)) return;
  let body='';
  if(type==='register') return win('ทะเบียนครุภัณฑ์',registerSheets(as),true);
  if(type==='repair') body=as.map(repairPage).join('<div class="pb"></div>');
  if(type==='control'||type==='controlFront') body=as.map(a=>controlFront(a,depFy)+(type==='control'?'<div class="pb"></div>'+repairPage(a):'')).join('<div class="pb"></div>');
  if(type==='all') return win('ทะเบียนครุภัณฑ์ + ทะเบียนคุมทรัพย์สิน + ประวัติการซ่อม',registerSheets(as)+'<div class="pb"></div>'+as.map(a=>controlFront(a,depFy)+'<div class="pb"></div>'+repairPage(a)).join('<div class="pb"></div>'),true);
  win(type==='repair'?'ประวัติการซ่อมบำรุงรักษาทรัพย์สิน':'ทะเบียนคุมทรัพย์สิน',body,true);
}
/* ---------- ป้าย QR ---------- */
// ป้าย QR 3 ขนาดต่อกระดาษ A4: QR อยู่บน ข้อความ 3 บรรทัดอยู่ใต้ QR (เลขครุภัณฑ์ / ชื่อ / ยี่ห้อ รุ่น S/N)
const LABEL_SIZES={
  L:{t:'ใหญ่',cols:3,rows:5,qr:38,fs:[13,11.5,10.5]},
  M:{t:'กลาง',cols:4,rows:7,qr:23,fs:[10.5,9.5,8.5]},
  S:{t:'เล็ก',cols:6,rows:10,qr:15,fs:[7,6.5,6]}};
function labelLine3(a){ return [a.brand?'ยี่ห้อ '+a.brand:'',a.model?'รุ่น '+a.model:'',a.serial?'S/N '+a.serial:''].filter(Boolean).join(' '); }
function labels(ids,size,start,w0){
  size=LABEL_SIZES[size]?size:(LABEL_SIZES[S().labelSize]?S().labelSize:'M'); const Z=LABEL_SIZES[size], per=Z.cols*Z.rows;
  start=Math.min(Math.max(1,parseInt(start)||1),per);
  const as=ids.map(id=>({id,a:A(id)})).filter(x=>x.a); if(!w0&&!pendOk(as.map(x=>x.a))) return;
  const base=location.origin+location.pathname.replace(/[^/]*$/,'');
  const cell=({id,a})=>{ const key=a.code&&!a.legacyDup?a.code:id; const q=qrcode(0,size==='S'?'L':'M'); q.addData(base+'q.html?c='+encodeURIComponent(key),'Byte'); q.make();
    return `<div class="lb"><div class="qr">${q.createSvgTag({cellSize:2,margin:0,scalable:true})}</div><div class="l1">${E(a.code||'(รอกำหนดเลข)')}</div><div class="l2">${E(a.name)}</div><div class="l3">${E(labelLine3(a))}</div></div>`; };
  const cells=Array(start-1).fill('<div class="lb ghost"></div>').concat(as.map(cell));
  while(cells.length%per) cells.push('<div class="lb ghost"></div>');
  const pages=cells.length/per; let sheets=''; for(let i=0;i<cells.length;i+=per) sheets+=`<div class="sheet ${i+per<cells.length?'pb':''}">${cells.slice(i,i+per).join('')}</div>`;
  const opts=Object.entries(LABEL_SIZES).map(([k,z])=>`<label style="margin-right:12px"><input type="radio" name="sz" value="${k}" ${k===size?'checked':''} onchange="opener.PRINT._relabel(window,this.value,1)"> ${z.t}: ${z.cols*z.rows} ป้าย/หน้า (${z.cols}×${z.rows}, QR ${z.qr/10} ซม.)</label>`).join('');
  const startSel=`<select onchange="opener.PRINT._relabel(window,'${size}',this.value)">${Array.from({length:per},(_,i)=>`<option ${i+1===start?'selected':''}>${i+1}</option>`).join('')}</select>`;
  const panel=`<div class="lbtools"><div><b>เลือกขนาดป้าย:</b> ${opts}</div>
    <div style="margin-top:4px">เริ่มพิมพ์ที่ช่องที่ ${startSel} <span style="opacity:.8">(ใช้กระดาษสติกเกอร์ที่เหลือจากครั้งก่อน — ช่องก่อนหน้าเว้นว่าง)</span> · รวม <b>${as.length}</b> ป้าย = <b>${pages}</b> หน้า · ช่องจางคือช่องว่าง ไม่พิมพ์</div></div>`;
  const w=win('ป้าย QR ครุภัณฑ์ ขนาด'+Z.t+' ('+as.length+' ป้าย, '+per+' ป้าย/หน้า)',panel+sheets,false,`@page{size:A4 portrait;margin:8mm}
.lbtools{background:#fff8e1;border-bottom:1px solid #e0c97a;padding:6px 10px;font-family:Tahoma,sans-serif;font-size:13px}
.sheet{display:grid;grid-template-columns:repeat(${Z.cols},${(194/Z.cols).toFixed(2)}mm);grid-auto-rows:${(281/Z.rows).toFixed(2)}mm;width:194mm}
.lb{border:1px dashed #bbb;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:1mm;overflow:hidden;text-align:center;line-height:1.15}
.lb.ghost{background:repeating-linear-gradient(45deg,#fafafa,#fafafa 6px,#f0f0f0 6px,#f0f0f0 12px);border-color:#ddd}
.qr{width:${Z.qr}mm;height:${Z.qr}mm;margin-bottom:.8mm}.qr svg{width:100%;height:100%;display:block}
.l1,.l2,.l3{width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.l1{font-weight:700;font-size:${Z.fs[0]}pt;white-space:normal;word-break:break-all;overflow:visible}.l2{font-size:${Z.fs[1]}pt}.l3{font-size:${Z.fs[2]}pt}
@media screen{.sheet{background:#fff;margin:12mm auto;box-shadow:0 0 0 8mm #fff,0 0 0 calc(8mm + 1px) #ccc}}
@media print{.lbtools{display:none}.lb.ghost{background:none;border-color:transparent}}`,false,w0);
  if(w) w.__lblIds=ids; return w;
}
/* ---------- Excel (ไฟล์ .xls แบบตาราง ใช้ฟอนต์ TH SarabunPSK) ---------- */
function xls(name,tables){
  const html=`<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel"><head><meta charset="utf-8"><style>td,th{font-family:"TH SarabunPSK";font-size:16pt;border:.5pt solid #000;mso-number-format:"\\@"}td.n{mso-number-format:"#,##0.00"}th{background:#eee}</style></head><body>${tables}</body></html>`;
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['\ufeff'+html],{type:'application/vnd.ms-excel'})); a.download=name.replace(/[\\/:*?"<>|]/g,'-')+'.xls'; a.click(); }
const td=v=>`<td>${E(v??'')}</td>`, tn=v=>`<td class="n">${C.r2(v)}</td>`;
function exportList(as,title){
  const fy=curFY();
  xls(title+'_'+todayISO(),`<table><tr><th>ลำดับ</th><th>เลขครุภัณฑ์</th><th>รายการ</th><th>ประเภท</th><th>ยี่ห้อ</th><th>รุ่น</th><th>S/N</th><th>จำนวน</th><th>ราคาต่อหน่วย</th><th>วันที่ได้มา</th><th>ปีงบที่ได้มา</th><th>อายุ (ปี)</th><th>ประเภทเงิน</th><th>วิธีได้มา</th><th>อาคาร</th><th>ชั้น</th><th>ห้อง</th><th>ที่ตั้งเดิม</th><th>ผู้รับผิดชอบ</th><th>ส่วน/งาน</th><th>สถานะ</th><th>ถึงเกณฑ์</th><th>ค่าเสื่อมสะสม ${fy}</th><th>มูลค่าสุทธิ ${fy}</th><th>เลข GFMIS</th><th>ค่าซ่อมสะสม</th><th>หมายเหตุ</th></tr>
  ${as.map((a,i)=>{ const d=C.depAt(a,fy); return `<tr>${td(i+1)}${td(a.code)}${td(a.name)}${td(a.cat)}${td(a.brand)}${td(a.model)}${td(a.serial)}${td(a.qty)}${tn(a.price)}${td(D(a.acq))}${td(C.fyOf(a.acq))}${td(a.life)}${td((a.funds&&a.funds.length?a.funds.join(', '):a.fund)||'')}${td((a.methods&&a.methods.length?a.methods.join(', '):a.method)||'')}${td(a.building)}${td(a.floor)}${td(a.room)}${td(a.place)}${td(a.owner)}${td(a.section)}${td(STATUS[a.status||'use'])}${td(C.isFinanceAsset(a,S().thresholds)?'ถึงเกณฑ์':'ต่ำกว่าเกณฑ์')}${tn(d.acc)}${tn(d.net)}${td((a.gfmis||[]).map(g=>g.no).join(', '))}${tn(repairTotal(a))}${td(a.note)}</tr>`; }).join('')}</table>`); }
function depXls(rows,fy){
  xls('ค่าเสื่อมราคารายตัว_ปีงบ'+fy,`<table><tr><th colspan="12">ค่าเสื่อมราคารายตัว ปีงบประมาณ ${fy} (ณ 30 ก.ย. ${fy})</th></tr><tr><th>ลำดับ</th><th>เลขครุภัณฑ์</th><th>รายการ</th><th>ประเภท</th><th>วันที่ได้มา</th><th>ราคาทุน</th><th>อายุ</th><th>ค่าเสื่อมประจำปี</th><th>ค่าเสื่อมสะสม</th><th>มูลค่าสุทธิ</th><th>เกณฑ์</th><th>กลุ่ม</th></tr>
  ${rows.map((x,i)=>`<tr>${td(i+1)}${td(x.a.code)}${td(x.a.name)}${td(x.a.cat)}${td(D(x.a.acq))}${tn(C.totalCost(x.a))}${td(x.a.life)}${tn(x.dep)}${tn(x.acc)}${tn(x.net)}${td(x.fin?'ถึงเกณฑ์':'ต่ำกว่าเกณฑ์ (เพื่อการบริหารพัสดุ)')}${td(C.financeGroup(x.a)==='post2563'?'ตั้งแต่ปีงบ 2563':'ก่อนปีงบ 2563')}</tr>`).join('')}</table>`); }
/* ---------- รายงานค่าเสื่อมส่งการเงิน ---------- */
function financeData(fy){
  const th=S().thresholds; const G={pre2563:{},post2563:{}}; const items={pre2563:[],post2563:[]};
  list().forEach(r=>{ const a=r.data; if(!C.isFinanceAsset(a,th)) return; const fa=C.fyOf(a.acq); if(!fa||fa>fy) return;
    const inStart=C.inRegisterAt(a,fy-1), inEnd=C.inRegisterAt(a,fy); if(!inStart&&!inEnd&&fa!==fy) return;
    const g=C.financeGroup(a), c=a.cat||'ไม่ระบุ', o=G[g][c]=G[g][c]||{n:0,costStart:0,add:0,out:0,costEnd:0,accStart:0,dep:0,accOut:0,accEnd:0,net:0};
    const cost=C.totalCost(a), ds=C.depAt(a,fy-1), de=C.depAt(a,fy);
    if(inStart) { o.costStart+=cost; o.accStart+=ds.acc; }
    if(fa===fy) o.add+=cost;
    if(!inEnd){ o.out+=cost; o.accOut+=inStart?ds.acc:0; }
    else { o.n++; o.costEnd+=cost; o.dep+=de.dep; o.accEnd+=de.acc; o.net+=de.net; items[g].push({a,de}); }
  });
  return {G,items};
}
function financeReport(fy){
  const st=S(), {G,items}=financeData(fy);
  const tbl=(g,title)=>{ const rows=Object.entries(G[g]).sort(); const tot=rows.reduce((s,[k,o])=>{ Object.keys(o).forEach(x=>s[x]=(s[x]||0)+o[x]); return s; },{});
    return `<h2 style="margin-top:10px">${title}</h2><table style="font-size:13.5pt"><thead><tr><th>ประเภทครุภัณฑ์</th><th>จำนวน</th><th>ราคาทุนยกมา</th><th>เพิ่มระหว่างปี</th><th>จำหน่ายระหว่างปี</th><th>ราคาทุนคงเหลือ</th><th>ค่าเสื่อมสะสมยกมา</th><th>ค่าเสื่อมราคาปีนี้</th><th>ค่าเสื่อมสะสมของที่จำหน่าย</th><th>ค่าเสื่อมสะสมยกไป</th><th>มูลค่าสุทธิ</th></tr></thead><tbody>
    ${rows.map(([c,o])=>`<tr><td>ครุภัณฑ์${E(c)}</td><td class="num">${intc(o.n)}</td><td class="num">${money(o.costStart)}</td><td class="num">${money(o.add)}</td><td class="num">${money(o.out)}</td><td class="num">${money(o.costEnd)}</td><td class="num">${money(o.accStart)}</td><td class="num">${money(o.dep)}</td><td class="num">${money(o.accOut)}</td><td class="num">${money(o.accEnd)}</td><td class="num">${money(o.net)}</td></tr>`).join('')||'<tr><td colspan="11" class="c">ไม่มี</td></tr>'}
    <tr style="font-weight:700"><td>รวม</td><td class="num">${intc(tot.n||0)}</td><td class="num">${money(tot.costStart)}</td><td class="num">${money(tot.add)}</td><td class="num">${money(tot.out)}</td><td class="num">${money(tot.costEnd)}</td><td class="num">${money(tot.accStart)}</td><td class="num">${money(tot.dep)}</td><td class="num">${money(tot.accOut)}</td><td class="num">${money(tot.accEnd)}</td><td class="num">${money(tot.net)}</td></tr></tbody></table>`; };
  const detail=g=>`<table style="font-size:12.5pt;margin-top:6px"><thead><tr><th>ลำดับ</th><th>เลขครุภัณฑ์</th><th>รายการ</th><th>วันที่ได้มา</th><th>ราคาทุน</th><th>อายุ</th><th>ค่าเสื่อมปีนี้</th><th>ค่าเสื่อมสะสม</th><th>มูลค่าสุทธิ</th><th>เลข GFMIS</th></tr></thead><tbody>${items[g].sort((x,y)=>String(x.a.cat).localeCompare(String(y.a.cat),'th')||String(x.a.acq).localeCompare(String(y.a.acq))).map((x,i)=>`<tr><td class="c">${i+1}</td><td>${E(x.a.code)}</td><td>${E(x.a.name)}</td><td>${E(D(x.a.acq))}</td><td class="num">${money(C.totalCost(x.a))}</td><td class="c">${E(x.a.life)}</td><td class="num">${money(x.de.dep)}</td><td class="num">${money(x.de.acc)}</td><td class="num">${money(x.de.net)}</td><td>${E((x.a.gfmis||[]).map(g=>g.no).join(', '))}</td></tr>`).join('')}</tbody></table>`;
  const w=win('รายงานค่าเสื่อมราคาส่งการเงิน ปีงบ '+fy,`<div class="page"><h1>รายงานค่าเสื่อมราคาครุภัณฑ์ ประจำปีงบประมาณ พ.ศ. ${fy}</h1><h2>${E(st.org)} (ณ วันที่ 30 กันยายน ${fy})</h2>
    ${tbl('pre2563','1. ครุภัณฑ์ที่ได้มาก่อนปีงบประมาณ 2563 (ราคาต่อหน่วย/ชุด ตั้งแต่ 5,000 บาท; ปีงบ 2540–2545 ตั้งแต่ 30,000 บาท)')}
    ${tbl('post2563','2. ครุภัณฑ์ที่ได้มาตั้งแต่ปีงบประมาณ 2563 (ราคาต่อหน่วย/ชุด ตั้งแต่ 10,000 บาท)')}
    <p style="font-size:12.5pt">หมายเหตุ: คำนวณค่าเสื่อมราคาแบบเส้นตรง ณ 30 ก.ย. ของทุกปี ไม่กำหนดราคาซาก คงมูลค่าสุทธิ 1 บาทในปีสุดท้าย ได้รับวันที่ 1–15 นับเดือนนั้นเต็มเดือน วันที่ 16 ขึ้นไปนับเดือนถัดไป · ครุภัณฑ์ได้มาก่อนปีงบ 2540 ไม่คิดค่าเสื่อม · ครุภัณฑ์ที่จำหน่ายระหว่างปีไม่คิดค่าเสื่อมของปีที่จำหน่าย · อ้างอิง: หนังสือกรมบัญชีกลาง ที่ กค 0528.2/ว 33545 ลว. 16 พ.ย. 2544, ที่ กค 0410.3/ว 338 ลว. 5 พ.ย. 2546, ที่ กค 0410.3/ว 48 ลว. 13 ก.ย. 2549, ที่ กค 0410.3/ว 43 ลว. 29 ม.ค. 2562</p></div>
    <div class="pb"></div><div class="page"><h2>รายละเอียดรายตัว — 1. ก่อนปีงบประมาณ 2563</h2>${detail('pre2563')}</div><div class="pb"></div><div class="page"><h2>รายละเอียดรายตัว — 2. ตั้งแต่ปีงบประมาณ 2563</h2>${detail('post2563')}</div>`,true);
  if(w){ const b=w.document.createElement('button'); b.textContent='ส่งออก Excel'; b.onclick=()=>financeXls(fy); w.document.querySelector('.tools').appendChild(b); }
}
function financeXls(fy){ const {G,items}=financeData(fy); const part=(g,t)=>`<tr><th colspan="11">${t}</th></tr><tr><th>ประเภท</th><th>จำนวน</th><th>ราคาทุนยกมา</th><th>เพิ่มระหว่างปี</th><th>จำหน่ายระหว่างปี</th><th>ราคาทุนคงเหลือ</th><th>ค่าเสื่อมสะสมยกมา</th><th>ค่าเสื่อมปีนี้</th><th>ค่าเสื่อมสะสมของที่จำหน่าย</th><th>ค่าเสื่อมสะสมยกไป</th><th>มูลค่าสุทธิ</th></tr>${Object.entries(G[g]).sort().map(([c,o])=>`<tr>${td(c)}${td(o.n)}${tn(o.costStart)}${tn(o.add)}${tn(o.out)}${tn(o.costEnd)}${tn(o.accStart)}${tn(o.dep)}${tn(o.accOut)}${tn(o.accEnd)}${tn(o.net)}</tr>`).join('')}`;
  xls('รายงานค่าเสื่อมส่งการเงิน_ปีงบ'+fy,`<table>${part('pre2563','ก่อนปีงบประมาณ 2563')}${part('post2563','ตั้งแต่ปีงบประมาณ 2563')}</table><br><table><tr><th>กลุ่ม</th><th>เลขครุภัณฑ์</th><th>รายการ</th><th>ประเภท</th><th>วันที่ได้มา</th><th>ราคาทุน</th><th>อายุ</th><th>ค่าเสื่อมปีนี้</th><th>ค่าเสื่อมสะสม</th><th>มูลค่าสุทธิ</th><th>เลข GFMIS</th></tr>${['pre2563','post2563'].map(g=>items[g].map(x=>`<tr>${td(g==='pre2563'?'ก่อนปีงบ 2563':'ตั้งแต่ปีงบ 2563')}${td(x.a.code)}${td(x.a.name)}${td(x.a.cat)}${td(D(x.a.acq))}${tn(C.totalCost(x.a))}${td(x.a.life)}${tn(x.de.dep)}${tn(x.de.acc)}${tn(x.de.net)}${td((x.a.gfmis||[]).map(g=>g.no).join(', '))}</tr>`).join('')).join('')}</table>`); }
/* ---------- ตรวจสอบประจำปี ---------- */
function committeeSig(R,compact){ const c=R.committee||[]; const one=x=>`<div class="sig" style="${compact?'margin-top:6px':''}">(ลงชื่อ)........................................<br>(${E(x.name||'........................................')})<br>${E(x.pos||'')}<br>${E(x.role||'')}</div>`;
  return `<table class="nob"><tr><td colspan="2">${c[0]?one(c[0]):''}</td></tr><tr><td style="width:50%">${c[1]?one(c[1]):''}</td><td>${c[2]?one(c[2]):''}</td></tr></table>`; }
function committeeSig3(R){ return `<table class="nob"><tr>${(R.committee||[]).map(x=>`<td class="c" style="width:33%"><div class="sig" style="margin-top:6px">(ลงชื่อ)................................<br>(${E(x.name||'................................')})<br>${E(x.pos||'')}<br>${E(x.role||'')}</div></td>`).join('')}</tr></table>`; }
function inspSheet(R){
  const st=S(); const as=(R.assetIds||[]).map(id=>A(id)).filter(Boolean); const by={};
  as.forEach(a=>{ const k=[a.building||'ไม่ระบุอาคาร',a.floor?'ชั้น '+a.floor:'',a.room||(!a.building?a.place:'')].filter(Boolean).join(' '); (by[k]=by[k]||[]).push(a); });
  const body=Object.entries(by).sort((a,b)=>a[0].localeCompare(b[0],'th',{numeric:true})).map(([k,xs])=>`<div class="page pb"><h2>ใบตรวจนับครุภัณฑ์ ประจำปีงบประมาณ พ.ศ. ${R.fy}</h2><p style="margin:2px 0;text-align:center">${E(st.org)} · ที่ตั้ง: <b>${E(k)}</b> (${xs.length} รายการ)</p>
    <table style="font-size:13pt"><thead><tr><th>ที่</th><th>หมายเลขครุภัณฑ์</th><th>รายการ / ยี่ห้อ รุ่น</th><th>ใช้งานได้</th><th>ชำรุด</th><th>เสื่อมสภาพ</th><th>หมดความจำเป็น</th><th>ไม่พบ</th><th style="width:16%">หมายเหตุ</th></tr></thead>
    <tbody>${xs.map((a,i)=>`<tr><td class="c">${i+1}</td><td>${E(a.code)}</td><td>${E([a.name,a.brand,a.model].filter(Boolean).join(' '))}</td><td></td><td></td><td></td><td></td><td></td><td></td></tr>`).join('')}</tbody>
    <tfoot><tr class="nob"><td colspan="9" style="border:0">${committeeSig3(R)}</td></tr></tfoot></table></div>`).join('');
  win('ใบตรวจนับครุภัณฑ์ ปีงบ '+R.fy,body,true);
}
function inspReport(R){
  const st=S(), res=R.results||{}, ids=R.assetIds||[]; const todo=ids.filter(i=>!res[i]).length;
  if(todo&&!confirm(`ยังไม่ได้บันทึกผล ${todo} รายการ — รายงานจะนับเป็น "ยังไม่ตรวจ" แสดงแยก ดำเนินการต่อ?`)) return;
  const cats={}; ids.forEach(id=>{ const a=A(id); if(!a) return; const c=a.cat||'ไม่ระบุ', o=cats[c]=cats[c]||{n:0,ok:0,broken:0,deteriorated:0,unneeded:0,notfound:0,todo:0}; o.n++; const x=res[id]; o[x?x.st:'todo']++; });
  const sum=Object.values(cats).reduce((s,o)=>{ Object.keys(o).forEach(k=>s[k]=(s[k]||0)+o[k]); return s; },{});
  const bad=ids.filter(id=>res[id]&&res[id].st!=='ok').map(id=>({a:A(id),x:res[id]})).filter(y=>y.a);
  const fy=R.fy, f1=fy-1, org=st.org; const md=C.parseISO(R.memo.date);
  const memoDate=md?T(`${md.d} ${C.TH_MON[md.m-1]} ${md.y+543}`):'.......... '+C.TH_MON[9]+' '+T(fy);
  const facts=[]; let n=1; const lab={broken:'มีสถานะชำรุด ไม่สามารถใช้งานได้',deteriorated:'มีสถานะเสื่อมสภาพ',unneeded:'หมดความจำเป็นต้องใช้ในหน่วยงาน',notfound:'ไม่พบตัวพัสดุ'};
  facts.push(`${T(n++)}. การตรวจสอบการรับ-จ่าย ครุภัณฑ์จากทะเบียนคุมทรัพย์สิน จำนวน ${T(intc(sum.ok||0))} รายการ มีความถูกต้อง ครบถ้วน มีสถานะใช้งานได้`);
  ['broken','deteriorated','unneeded','notfound'].forEach(k=>{ if(sum[k]) facts.push(`${T(n++)}. การตรวจสอบการรับ-จ่าย ครุภัณฑ์จากทะเบียนคุมทรัพย์สิน จำนวน ${T(intc(sum[k]))} รายการ มีความถูกต้อง ครบถ้วน ${lab[k]} (ตามเอกสารแนบท้าย)`); });
  if(sum.todo) facts.push(`${T(n++)}. ยังไม่ได้ตรวจสอบ จำนวน ${T(intc(sum.todo))} รายการ`);
  const badNos=facts.map((f,i)=>i).filter(i=>i>0&&!/ยังไม่ได้ตรวจ/.test(facts[i])).map(i=>T(i+1));
  const P=t=>`<p style="text-indent:2.5cm;margin:0;text-align:justify">${t}</p>`;
  const memo=`<div class="page pb" style="font-size:16pt"><h1 style="font-size:29pt;margin-bottom:6px">บันทึกข้อความ</h1>
   <p style="margin:0"><b>ส่วนราชการ</b> <span class="dot">${E(st.govUnit)} โทรศัพท์ ${E(st.phone)}</span></p>
   <p style="margin:0"><b>ที่</b> <span class="dot" style="min-width:250px">${E(st.docPrefix)}${E(R.memo.no||'')}</span> <b>วันที่</b> <span class="dot" style="min-width:200px">${E(memoDate)}</span></p>
   <p style="margin:0 0 6px"><b>เรื่อง</b> <span class="dot">รายงานผลการตรวจสอบ การรับ-จ่าย และครุภัณฑ์คงเหลือ ประจำปีงบประมาณ พ.ศ. ${T(fy)}</span></p>
   <p style="margin:0">เรียน อธิการบดีสถาบันพระบรมราชชนก</p>
   <p style="margin:6px 0 0 1.5cm"><u>เรื่องเดิม</u></p>${P(`ตามคำสั่ง ${E(org)} ที่ ${E(R.order.no||'........')} เรื่อง แต่งตั้งคณะกรรมการตรวจสอบพัสดุประจำปีงบประมาณ พ.ศ. ${T(fy)} โดยให้คณะกรรมการตรวจสอบครุภัณฑ์ ทำการตรวจสอบการรับจ่ายพัสดุงวดตั้งแต่วันที่ ${T(1)} ตุลาคม ${T(f1)} ถึงวันที่ ${T(30)} กันยายน ${T(fy)} และตรวจนับพัสดุประเภทที่คงเหลืออยู่เพียงวันสิ้นงวดนั้น โดยเริ่มดำเนินการตรวจสอบพัสดุในวันเปิดทำการวันแรกของปีงบประมาณเป็นต้นไป ว่าการรับจ่ายถูกต้องหรือไม่ พัสดุคงเหลือมีตัวอยู่ตรงตามบัญชีหรือทะเบียนหรือไม่ มีพัสดุใดชำรุด เสื่อมสภาพหรือสูญไปเพราะเหตุใด หรือพัสดุใดไม่จำเป็นต้องใช้ในหน่วยงานของรัฐต่อไป แล้วเสนอรายงานผลการตรวจสอบต่อผู้แต่งตั้งภายใน ${T(30)} วันทำการ นับแต่วันเริ่มดำเนินการตรวจสอบพัสดุนั้น`)}
   <p style="margin:6px 0 0 1.5cm"><u>ข้อเท็จจริง</u></p>${P(`บัดนี้ คณะกรรมการตรวจสอบครุภัณฑ์ ได้ดำเนินการตรวจสอบพัสดุในงวด ${T(1)} ปีที่ผ่านมา และตรวจนับพัสดุประเภทที่คงเหลืออยู่เพียงวันสิ้นงวด เป็นที่เรียบร้อยแล้ว ปรากฏผลดังนี้`)}${facts.map(f=>`<p style="margin:0 0 0 3cm;text-align:justify">${f}</p>`).join('')}
   <p style="margin:6px 0 0 1.5cm"><u>ข้อกฎหมาย</u></p>
   <p style="margin:0 0 0 2.5cm">${T(1)}. พระราชบัญญัติการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. ${T(2560)} หมวด ${T(13)} การบริหารพัสดุ</p>${P(`มาตรา ${T(113)} การดำเนินการตามมาตรา ${T(112)} ซึ่งรวมถึงการเก็บ การบันทึก การเบิกจ่าย การยืม การตรวจสอบ การบำรุงรักษา และการจำหน่ายพัสดุ ให้เป็นไปตามระเบียบที่รัฐมนตรีกำหนด`)}
   <p style="margin:0 0 0 2.5cm">${T(2)}. ระเบียบกระทรวงการคลังว่าด้วยการจัดซื้อจัดจ้างและการบริหารพัสดุภาครัฐ พ.ศ. ${T(2560)} ส่วนที่ ${T(3)} การบำรุงรักษา การตรวจสอบ</p>${P(`ข้อ ${T(213)} วรรคสอง ในการตรวจสอบตามวรรคหนึ่ง ให้เริ่มดำเนินการตรวจสอบพัสดุในวันเปิดทำการแรกของปีงบประมาณเป็นต้นไป ว่าการรับจ่ายถูกต้องหรือไม่ พัสดุคงเหลือมีตัวอยู่ตรงตามบัญชีหรือทะเบียนหรือไม่ มีพัสดุใดชำรุด เสื่อมคุณภาพ หรือสูญไปเพราะเหตุใด หรือพัสดุใดไม่จำเป็นต้องใช้ในหน่วยงานของรัฐต่อไป แล้วให้เสนอรายงานผลการตรวจสอบดังกล่าวต่อผู้แต่งตั้งภายใน ${T(30)} วันทำการ นับแต่วันเริ่มดำเนินการตรวจสอบพัสดุนั้น`)}
   <p style="margin:0 0 0 2.5cm;text-align:justify">${T(3)}. ${E(st.delegation)}</p>
   <p style="margin:6px 0 0 1.5cm"><u>ข้อพิจารณา</u></p>${P(`จากการตรวจสอบข้างต้น คณะกรรมการฯ พิจารณาแล้ว เห็นควรรายงานให้ผู้อำนวยการ${E(org)} ทราบ${badNos.length?` และให้แต่งตั้งคณะกรรมการสอบข้อเท็จจริง กรณีตามข้อ ${badNos.join(', ')} เพื่อดำเนินการตามระเบียบที่เกี่ยวข้องต่อไป`:''}`)}
   <p style="margin:6px 0 0 1.5cm"><u>ข้อเสนอ</u></p>${P(`จึงเรียนมาเพื่อโปรดทราบ และมอบหมายให้${E(st.govUnit.split(' ').reverse().join(' '))} ดำเนินการในส่วนที่เกี่ยวข้องต่อไป`)}
   ${committeeSig(R)}
   <table class="nob" style="margin-top:10px"><tr><td style="width:50%">เรียน อธิการบดีสถาบันพระบรมราชชนก<br>&nbsp; - เพื่อโปรดทราบ<div class="sig">........................................<br>(${E(st.headOfficer.name||'........................................')})<br>${E(st.headOfficer.pos)}</div></td>
   <td><div class="sig" style="margin-top:40px">........................................<br>(${E(st.deputy.name||'........................................')})<br>${E(st.deputy.pos)}</div></td></tr>
   <tr><td colspan="2" class="c" style="padding-top:10px"><span class="box"></span>ทราบ<div class="sig">........................................<br>(${E(st.director.name||'........................................')})<br>${E(st.director.pos)}<br>${E(st.director.pos2)}</div></td></tr></table></div>`;
  const cols=[['ok','ใช้งานได้'],['broken','ชำรุด'],['deteriorated','เสื่อมสภาพ'],['unneeded','หมดความจำเป็น']].concat(sum.notfound?[['notfound','ไม่พบ/สูญไป']]:[]).concat(sum.todo?[['todo','ยังไม่ตรวจ']]:[]);
  const reason=o=>['broken','deteriorated','unneeded','notfound'].filter(k=>o[k]).map(k=>({broken:'ชำรุด',deteriorated:'เสื่อมสภาพ',unneeded:'หมดความจำเป็น',notfound:'สูญไป'})[k]).join(', ');
  const summary=`<div class="page pb"><h2>${E(org)}</h2><h2>สรุปรายละเอียดพัสดุ ตามทะเบียนครุภัณฑ์ จากการตรวจสอบพัสดุ ประจำปีงบประมาณ พ.ศ. ${fy}</h2>
    <table style="margin-top:6px"><thead><tr><th rowspan="2">ลำดับ</th><th rowspan="2">ประเภทครุภัณฑ์</th><th colspan="${cols.length+1}">จำนวนครุภัณฑ์</th><th rowspan="2">เหตุผลที่<br>ขอจำหน่าย</th></tr><tr><th>ตามทะเบียน</th>${cols.map(c=>`<th>${c[1]}</th>`).join('')}</tr></thead><tbody>
    ${Object.entries(cats).sort((a,b)=>b[1].n-a[1].n).map(([c,o],i)=>`<tr><td class="c">${i+1}</td><td>ครุภัณฑ์${E(c)}</td><td class="num">${intc(o.n)}</td>${cols.map(k=>`<td class="num">${o[k[0]]?intc(o[k[0]]):'-'}</td>`).join('')}<td class="c">${reason(o)}</td></tr>`).join('')}
    <tr style="font-weight:700"><td colspan="2" class="num">รวม</td><td class="num">${intc(sum.n||0)}</td>${cols.map(k=>`<td class="num">${sum[k[0]]?intc(sum[k[0]]):'-'}</td>`).join('')}<td></td></tr></tbody></table>${committeeSig(R,true)}</div>`;
  const byc={}; bad.forEach(y=>{ (byc[y.a.cat||'ไม่ระบุ']=byc[y.a.cat||'ไม่ระบุ']||[]).push(y); });
  let total=0,totalN=0;
  const listRows=Object.entries(byc).map(([c,ys],ci)=>{ const sumc=ys.reduce((s,y)=>s+C.totalCost(y.a),0); total+=sumc; totalN+=ys.length;
    return `<tr><td colspan="9"><b>${ci+1}) ครุภัณฑ์${E(c)}</b></td></tr>`+ys.map((y,i)=>{ const p=C.parseISO(y.a.acq)||{}; return `<tr><td class="c">${i+1}</td><td>${E([y.a.name,y.a.brand,y.a.model].filter(Boolean).join(' '))}${y.x.st!=='broken'?` (${E(RES[y.x.st])})`:''}${y.x.note?' — '+E(y.x.note):''}</td><td class="c">${E(y.a.qty||1)}</td><td class="c">${E(y.a.unit||'')}</td><td class="num">${money(y.a.price)}</td><td>${E((y.a.funds&&y.a.funds.length?y.a.funds.join(', '):y.a.fund)||'')}</td><td class="c">${p.d||''}</td><td class="c">${p.m?C.TH_MON_S[p.m-1]:''}</td><td class="c">${p.y?p.y+543:''}</td><td>${E(y.a.code)}</td></tr>`; }).join('')
      +`<tr style="font-weight:700"><td colspan="2" class="num">รวมครุภัณฑ์${E(c)}ที่${ys.every(y=>y.x.st==='broken')?'ชำรุด':'ต้องดำเนินการ'}</td><td class="c">${ys.length}</td><td></td><td class="num">${money(sumc)}</td><td>บาท</td><td colspan="4"></td></tr>`; }).join('');
  const listPage=bad.length?`<div class="page"><table style="font-size:13.5pt"><thead><tr class="nob"><th colspan="10" style="border:0"><h2>${E(org)}</h2><h2>รายการพัสดุชำรุด</h2></th></tr>
    <tr><th>ลำดับ</th><th>รายการ</th><th>จำนวน</th><th>หน่วยนับ</th><th>ราคา:หน่วย (บาท)</th><th>ประเภทเงิน</th><th colspan="3">วัน เดือน ปี ที่ได้มา</th><th>หมายเลขครุภัณฑ์</th></tr></thead>
    <tbody>${listRows.replace(/<tr><td colspan="9">/g,'<tr><td colspan="10">')}<tr style="font-weight:700"><td colspan="2" class="num">รวมครุภัณฑ์ที่ชำรุด</td><td class="c">${totalN}</td><td></td><td class="num">${money(total)}</td><td>บาท</td><td colspan="4"></td></tr></tbody>
    <tfoot><tr class="nob"><td colspan="10" style="border:0">${committeeSig3(R)}</td></tr></tfoot></table></div>`:'';
  win('รายงานผลการตรวจสอบพัสดุประจำปี '+fy,memo+summary+listPage,false,'.land .page{max-width:297mm}',true);
}
function disposalList(c){ const as=(c.assetIds||[]).map(id=>A(id)).filter(Boolean); const tot=as.reduce((s,a)=>s+C.totalCost(a),0);
  win('บัญชีรายการจำหน่าย',`<div class="page"><h2>${E(S().org)}</h2><h2>บัญชีรายละเอียดครุภัณฑ์ — ${E(c.title)}</h2><table style="margin-top:6px;font-size:13.5pt"><thead><tr><th>ลำดับ</th><th>หมายเลขครุภัณฑ์</th><th>รายการ</th><th>จำนวน</th><th>ราคาต่อหน่วย</th><th>วันที่ได้มา</th><th>ประเภทเงิน</th><th>มูลค่าสุทธิ ${curFY()}</th><th>สภาพ</th></tr></thead><tbody>
  ${as.map((a,i)=>`<tr><td class="c">${i+1}</td><td>${E(a.code)}</td><td>${E([a.name,a.brand,a.model].filter(Boolean).join(' '))}</td><td class="c">${E(a.qty||1)}</td><td class="num">${money(a.price)}</td><td>${E(D(a.acq))}</td><td>${E((a.funds&&a.funds.length?a.funds.join(', '):a.fund)||'')}</td><td class="num">${money(C.depAt(a,curFY()).net)}</td><td>${E(STATUS[a.status]||'')}</td></tr>`).join('')}
  <tr style="font-weight:700"><td colspan="4" class="num">รวม ${as.length} รายการ</td><td class="num">${money(tot)}</td><td colspan="4"></td></tr></tbody></table></div>`,true); }
function roomList(ids){ const as=ids.map(id=>A(id)).filter(Boolean); const by={}; as.forEach(a=>{ const k=placeText(a)||'ไม่ระบุที่ตั้ง'; (by[k]=by[k]||[]).push(a); });
  win('บัญชีครุภัณฑ์ประจำห้อง',Object.entries(by).sort((a,b)=>a[0].localeCompare(b[0],'th',{numeric:true})).map(([k,xs])=>`<div class="page pb"><h2>บัญชีครุภัณฑ์ประจำห้อง</h2><p class="c" style="margin:2px 0">${E(S().org)} · <b>${E(k)}</b></p><table style="font-size:14pt"><thead><tr><th>ที่</th><th>หมายเลขครุภัณฑ์</th><th>รายการ</th><th>ยี่ห้อ / รุ่น</th><th>จำนวน</th><th>ผู้รับผิดชอบ / ส่วนงาน</th></tr></thead><tbody>${xs.map((a,i)=>`<tr><td class="c">${i+1}</td><td>${E(a.code)}</td><td>${E(a.name)}</td><td>${E([a.brand,a.model].filter(Boolean).join(' '))}</td><td class="c">${E(a.qty||1)}</td><td>${E([a.owner,a.section].filter(Boolean).join(' / '))}</td></tr>`).join('')}</tbody></table>
  <p style="margin-top:20px">ผู้รับผิดชอบประจำห้อง ........................................ &nbsp; วันที่ ....................</p></div>`).join(''),false); }
return {LABEL_SIZES,forms,labels,_relabel:(w,size,start)=>labels(w.__lblIds||[],size,start,w),exportList,depXls,financeReport,financeXls,inspSheet,inspReport,disposalList,roomList,_controlFront:controlFront,_registerSheets:registerSheets,_financeData:financeData};
})();
window.PRINT=PRINT;
