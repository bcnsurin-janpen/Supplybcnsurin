/* คำนวณและสร้างรายงาน — ใช้สูตรเดียวกับฐานข้อมูล (saf_calc) */
(function (g) {
'use strict';
var KINDS = {
  light_area: { topic: 'แสง', name: 'แสงแบบพื้นที่', short: 'แสง (ห้อง)', unit: 'ลักซ์' },
  light_spot: { topic: 'แสง', name: 'แสงเฉพาะจุด', short: 'แสง (บุคคล)', unit: 'ลักซ์' },
  heat: { topic: 'ความร้อน', name: 'ความร้อน', short: 'ความร้อน', unit: '°C' },
  noise: { topic: 'เสียง', name: 'เสียง', short: 'เสียง', unit: 'dBA' }
};
function num(x) { if (x === '' || x === null || x === undefined) return null; var n = Number(x); return isFinite(n) ? n : null; }
/* ปัดแบบเดียวกับ numeric ของ PostgreSQL (ครึ่งปัดออกจากศูนย์) */
function round(x, d) { var p = Math.pow(10, d); return (x < 0 ? -1 : 1) * Math.round((Math.abs(x) + 1e-10) * p) / p; }
function grid(p) { var w = num(p.width_m), d = num(p.depth_m); return w && d ? Math.max(2, Math.ceil(w / 2 - 1e-9) * Math.ceil(d / 2 - 1e-9)) : null; } // อย่างน้อย 2 จุดทุกพื้นที่
function ring(z1) { return z1 > 10000 ? [2000, 600] : z1 > 5000 ? [1000, 400] : z1 > 2000 ? [600, 300] : [300, 200]; }
var HEAT = { 'เบา': 34, 'ปานกลาง': 32, 'หนัก': 30 };

/* คืน {need, got, err, v1, v2, ok, why ...} — err ว่าง = พร้อมบันทึก */
function calc(p, i, std) {
  std = std || p; var s1 = num(std.std1), s2 = num(std.std2), r = { need: null, got: 0, err: '' };
  if (p.kind === 'light_area') {
    var v = (i.points || []).map(num), f = v.filter(function (x) { return x !== null; });
    r.need = i.method === 'grid' ? grid(p) : Math.max(2, v.length); r.got = f.length;
    if (f.length) { r.v1 = round(f.reduce(function (a, b) { return a + b; }, 0) / f.length, 2); r.v2 = Math.min.apply(null, f); }
    if (i.method === 'grid' && r.need === null) r.err = 'ใส่ขนาดห้องก่อน หรือเลือกจุดตัวแทน';
    else if (f.some(function (x) { return x <= 0 || x > 100000; })) r.err = 'ค่าลักซ์ต้องมากกว่า 0 และไม่เกิน 100,000';
    else if (r.got < r.need || r.got < v.length) r.err = 'ขาดอีก ' + (Math.max(r.need, v.length) - r.got) + ' ค่า';
    if (!r.err) { r.ok = r.v1 >= s1 && r.v2 >= s2; r.why = r.ok ? '' : r.v1 < s1 && r.v2 < s2 ? 'both' : r.v1 < s1 ? 'avg' : 'min'; }
  } else if (p.kind === 'light_spot') {
    /* z = จุดที่ 1, y = จุดที่ 2 ตัดสินจากค่าเฉลี่ยของสองจุด */
    var sp = [i.z, i.y].map(function (q) { return [0, 1, 2].map(function (k) { return num((q || [])[k]); }); }), a = sp[0][0], b = sp[1][0], hi = [];
    r.v1 = a; r.v2 = b; r.need = 2; r.got = (a !== null) + (b !== null);
    if (a !== null && b !== null) { r.avg = round((a + b) / 2, 2); if (r.avg >= 1000) hi = sp.filter(function (z) { return z[0] >= 1000; }); }
    r.need += hi.length * 2; hi.forEach(function (z) { r.got += (z[1] !== null) + (z[2] !== null); });
    if (sp.some(function (z) { return z.some(function (x) { return x !== null && (x <= 0 || x > 100000); }); })) r.err = 'ค่าลักซ์ต้องมากกว่า 0 และไม่เกิน 100,000';
    else if (r.avg === undefined) r.err = 'ยังไม่ได้ลงจุดที่ ' + (a === null ? 1 : 2);
    else if (r.got < r.need) r.err = 'ค่าเฉลี่ยถึง 1,000 ลักซ์ ต้องลงพื้นที่ 2 และ 3 ด้วย';
    if (!r.err) { var t = ring(r.avg), me = function (k) { return round(hi.reduce(function (x, z) { return x + z[k]; }, 0) / hi.length, 2); }; r.ok = r.avg >= s1 && (!hi.length || me(1) >= t[0] && me(2) >= t[1]); r.why = r.ok ? '' : r.avg < s1 ? 'z1' : 'z23'; }
  } else if (p.kind === 'heat') {
    var st = 0, sw = 0, bad = false, miss = 0; r.need = (i.segs || []).length * 4;
    (i.segs || []).forEach(function (e) {
      var x = [num(e.min), num(e.nwb), num(e.gt), num(e.db)], c = x.filter(function (y) { return y !== null; }).length; r.got += c; miss += 4 - c;
      if (c === 4) { var w = i.sun ? 0.7 * x[1] + 0.2 * x[2] + 0.1 * x[3] : 0.7 * x[1] + 0.3 * x[2]; st += x[0]; sw += w * x[0]; if (x[0] <= 0 || Math.min(x[1], x[2], x[3]) < 0 || Math.max(x[1], x[2], x[3]) > 100) bad = true; }
    });
    var kc = num(i.kcal); r.level = kc !== null && kc > 0 ? (kc <= 200 ? 'เบา' : kc <= 350 ? 'ปานกลาง' : 'หนัก') : (i.level || ''); r.lim = HEAT[r.level] || null;
    if (st > 0) r.v1 = round(sw / st, 2);
    if (!r.need) r.err = 'ยังไม่มีช่วงงาน'; else if (miss) r.err = 'ขาดอีก ' + miss + ' ค่า'; else if (bad) r.err = 'อุณหภูมิต้องอยู่ระหว่าง 0–100 °C และเวลาต้องมากกว่า 0';
    else if (st !== 120) r.err = 'เวลารวมต้องเท่ากับ 120 นาที (ตอนนี้ ' + st + ' นาที)'; else if (kc !== null && kc <= 0) r.err = 'พลังงานต้องมากกว่า 0'; else if (!r.lim) r.err = 'เลือกภาระงาน';
    if (!r.err) { r.ok = r.v1 <= r.lim; r.why = r.ok ? '' : 'heat'; }
  } else if (p.kind === 'noise') {
    var dose = 0, hh = 0, mx = 0, ms = 0, bd = false; r.need = (i.segs || []).length * 2;
    (i.segs || []).forEach(function (e) { var L = num(e.dba), h = num(e.hr); r.got += (L !== null) + (h !== null); ms += (L === null) + (h === null);
      if (L !== null && h !== null) { if (L < 20 || L > 160 || h <= 0) bd = true; hh += h; mx = Math.max(mx, L); dose += h / (8 / Math.pow(2, (L - 85) / 3)) * 100; } });
    if (!r.need) r.err = 'ยังไม่มีพื้นที่ทำงาน'; else if (ms) r.err = 'ขาดอีก ' + ms + ' ค่า'; else if (bd) r.err = 'ระดับเสียงต้องอยู่ระหว่าง 20–160 dBA และเวลาต้องมากกว่า 0'; else if (hh > 24) r.err = 'ชั่วโมงทำงานรวมเกิน 24 ชั่วโมง';
    if (dose > 0) { r.v1 = round(10 * Math.log(dose / 100) / Math.LN10 + 85, 1); r.v2 = mx; r.dose = round(dose, 1); r.hr = hh; }
    if (!r.err) { r.ok = r.v1 <= 85 && mx <= 115; r.why = r.ok ? '' : mx > 115 ? 'peak' : 'twa'; }
  }
  return r;
}
/* ข้อความบอกจำนวนค่าที่ต้องลง ก่อนเริ่มกรอก */
function needText(p) {
  if (p.kind === 'light_area') { var n = grid(p); return n ? 'ต้องลง ' + n + ' ค่า' : 'ใส่ขนาดห้องเพื่อดูจำนวนค่า'; }
  if (p.kind === 'light_spot') return 'ต้องวัด 2 จุด ใช้ค่าเฉลี่ยตัดสิน';
  if (p.kind === 'heat') return 'ต้องลง 4 ค่าต่อช่วงงาน รวม 120 นาที';
  return 'ต้องลง 2 ค่าต่อพื้นที่ทำงาน';
}
var ADV = { both: 'เพิ่ม/ปรับปรุงแสงสว่าง ตรวจสอบหลอดไฟและดวงโคม ทำความสะอาดหรือปรับตำแหน่งแหล่งกำเนิดแสง และตรวจวัดซ้ำหลังแก้ไข', avg: 'เพิ่มความเข้มของแสงสว่างโดยรวม เช่น เพิ่ม/เปลี่ยนหลอดหรือดวงโคม และตรวจวัดซ้ำหลังแก้ไข', min: 'ปรับตำแหน่งดวงโคมหรือเพิ่มแสงบริเวณจุดที่มีค่าต่ำ และตรวจวัดซ้ำหลังแก้ไข', z1: 'เพิ่มแสงสว่างที่จุดทำงาน เช่น ติดโคมไฟตั้งโต๊ะหรือปรับตำแหน่งโต๊ะ และตรวจวัดซ้ำหลังแก้ไข', z23: 'เพิ่มแสงสว่างบริเวณโดยรอบจุดทำงาน และตรวจวัดซ้ำหลังแก้ไข', heat: 'ลดความร้อนที่แหล่งกำเนิดหรือเพิ่มการระบายอากาศ จัดเวลาพักหรือลดภาระงาน ติดป้ายเตือน และตรวจวัดซ้ำหลังแก้ไข', twa: 'ลดเสียงที่แหล่งกำเนิดหรือทางผ่านของเสียง ลดเวลาสัมผัสเสียง ติดป้ายเตือน จัดอุปกรณ์ป้องกันการได้ยิน และตรวจวัดซ้ำหลังแก้ไข', peak: 'หยุดงานในจุดที่ดังเกิน 115 dBA จนกว่าจะแก้ไข ลดเสียงที่แหล่งกำเนิด และตรวจวัดซ้ำหลังแก้ไข' };

function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function th(s) { return String(s).replace(/[0-9]/g, function (d) { return '๐๑๒๓๔๕๖๗๘๙'[d]; }); }
var MON = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
function dateTh(iso) { if (!iso) return ''; var a = String(iso).slice(0, 10).split('-'); return Number(a[2]) + ' ' + MON[a[1] - 1] + ' ' + (Number(a[0]) + 543); }
var MS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
function shortTh(iso) { var a = String(iso).split('-'); return Number(a[2]) + ' ' + MS[a[1] - 1] + ' ' + (Number(a[0]) + 543); }
function bkk(iso) { var d = new Date(new Date(iso).getTime() + 7 * 3600000); return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16), h: d.getUTCHours() }; }
function n2(x, d) { return x === null || x === undefined || x === '' ? '' : th(Number(x).toFixed(d === undefined ? 2 : d)); }
function E(s) { return th(esc(s)); }

/* ผลล่าสุดของแต่ละจุดในรอบ */
function lacks(p, r) { return !!r && (p.kind === 'light_spot' ? !r.input.y : p.kind === 'light_area' && (r.input.points || []).length < 2); }
function latest(results, rid) { var m = {}; results.forEach(function (r) { if (r.round_id === rid && (!m[r.point_id] || m[r.point_id].attempt < r.attempt)) m[r.point_id] = r; }); return m; }

/* ---------- รายงานตามแบบ รสส. ---------- */
var FORM = { 'ความร้อน': { n: '๑', t: 'ความร้อน' }, 'แสง': { n: '๒', t: 'แสงสว่าง' }, 'เสียง': { n: '๓', t: 'เสียง' } };
/* only = ออกเฉพาะจุดที่วัดครบแล้ว */
function report(topic, round, points, results, meters, only) {
  var F = FORM[topic], L = latest(results, round.id), m = meters.filter(function (x) { return x.id === round.meter_id; })[0] || {};
  var emp = E(round.employer_name || '........................................'), me = E(round.measurer_name || '........................................');
  var jp = round.measurer_type === 'จป.', days = Object.keys(L).map(function (k) { return bkk(L[k].measured_at).date; }).sort(), d1 = days[0] || round.start_on, d2 = days.length ? days[days.length - 1] : round.end_on, dt = d1 ? 'วันที่ ' + dateTh(d1) + (d2 && d2 !== d1 ? ' ถึง ' + dateTh(d2) : '') : ''; // วันที่จริงจากผลวัด
  function dot(s) { return '<span class="dot">&nbsp;' + (s || '&nbsp;&nbsp;&nbsp;&nbsp;-&nbsp;&nbsp;&nbsp;&nbsp;') + '&nbsp;</span>'; }
  function list(tick) { return '<p>รายการผลการตรวจวัดและวิเคราะห์สภาวะการทำงาน</p>' + ['ความร้อน', 'แสง', 'เสียง'].map(function (k) { return '<p class="in">' + (tick && k === topic ? '☑' : '☐') + ' แบบรายงานผลการตรวจวัดและวิเคราะห์สภาวะการทำงานเกี่ยวกับ' + FORM[k].t + ' (แบบ รสส. ' + FORM[k].n + ')</p>'; }).join(''); }
  function sign() { return '<table class="sg"><tr><td>ลงชื่อ ........................................................<br>(' + me + ')<br>' + 'บุคคลหรือนิติบุคคลผู้ดำเนินการตรวจวัด' + '<br>และวิเคราะห์สภาวะการทำงาน</td><td>ลงชื่อ ........................................................<br>(' + emp + ')<br>นายจ้าง/ผู้มีอำนาจกระทำการแทน</td></tr></table>'; }
  function who(on) { return [1, 2, 3].map(function (i) { return '<tr><td>' + th(i) + ') ' + (on && i === 1 ? me : '') + '</td><td class="c">' + (on && i === 1 ? E(round.measurer_reg_no && jp ? '' : round.measurer_reg_no) : '') + '</td><td class="c">' + (on && i === 1 ? E(jp ? round.measurer_reg_no : round.measurer_reg_period) : '') + '</td></tr>'; }).join(''); }
  var cover = '<div class="P"><p class="c"><b>แบบรายงานผลการตรวจวัดและวิเคราะห์สภาวะการทำงาน<br>เกี่ยวกับความร้อน แสงสว่าง และเสียงภายในสถานประกอบกิจการ</b><br>ตามข้อ ๑๕ แห่งกฎกระทรวงกำหนดมาตรฐานในการบริหาร จัดการ และดำเนินการด้านความปลอดภัย<br>อาชีวอนามัย และสภาพแวดล้อมในการทำงานเกี่ยวกับความร้อน แสงสว่าง และเสียง พ.ศ. ๒๕๕๙</p>' +
    '<p>๑. ข้าพเจ้า (นาย/นาง/นางสาว) ' + dot(emp) + ' นายจ้าง/ผู้มีอำนาจกระทำแทน</p><p>๒. ชื่อสถานประกอบกิจการ ' + dot('วิทยาลัยพยาบาลบรมราชชนนี สุรินทร์ คณะพยาบาลศาสตร์ สถาบันพระบรมราชชนก') + '</p><p>เลขทะเบียนนิติบุคคล ' + dot('๐๙๙๔๐๐๐๓๒๕๒๐๗') + '</p><p>ประกอบกิจการ ' + dot('ด้านการศึกษา ระดับอุดมศึกษา สาขาพยาบาลศาสตร์') + '</p><p>ตั้งอยู่เลขที่ ' + dot('๓๒๐') + ' หมู่ที่ ' + dot() + ' ตรอก/ซอย ' + dot() + ' ถนน ' + dot('หลักเมือง') + '</p><p>ตำบล/แขวง ' + dot('ในเมือง') + ' อำเภอ/เขต ' + dot('เมืองสุรินทร์') + ' จังหวัด ' + dot('สุรินทร์') + ' รหัสไปรษณีย์ ' + dot('๓๒๐๐๐') + '</p><p>โทรศัพท์ ' + dot('๐ ๔๔๕๑ ๔๔๒๒') + ' โทรสาร ' + dot('๐ ๔๔๕๑ ๑๗๓๗') + ' โทรศัพท์มือถือ ' + dot() + '</p>' +
    '<p>๓. การดำเนินการตรวจวัดและวิเคราะห์สภาวะการทำงาน</p><p class="in">' + (jp ? '●' : '○') + ' บุคคลที่ขึ้นทะเบียนเจ้าหน้าที่ความปลอดภัยในการทำงานระดับวิชาชีพ หรือบุคคลผู้สำเร็จการศึกษาไม่ต่ำกว่าปริญญาตรีสาขาอาชีวอนามัยหรือเทียบเท่าที่ขึ้นทะเบียนเป็นเจ้าหน้าที่ความปลอดภัยในการทำงานของสถานประกอบกิจการ เป็นผู้ดำเนินการเอง (แนบสำเนาเอกสารการขึ้นทะเบียน และสำเนาวุฒิการศึกษา พร้อมรับรองความถูกต้อง)</p><table class="b"><tr><th width="34%">ชื่อ-นามสกุลผู้ดำเนินการตรวจวัดและวิเคราะห์สภาวะการทำงาน</th><th width="33%">ประเภทของเจ้าหน้าที่ความปลอดภัยในการทำงาน</th><th width="33%">เลขทะเบียนเจ้าหน้าที่ความปลอดภัยในการทำงาน</th></tr>' + who(jp) + '</table>' + list(jp) +
    '<p class="in">' + (jp ? '○' : '●') + ' บุคคลที่ได้รับใบขึ้นทะเบียนตามมาตรา ๙ หรือนิติบุคคลที่ได้รับใบอนุญาตตามมาตรา ๑๑ แห่งพระราชบัญญัติความปลอดภัย อาชีวอนามัย และสภาพแวดล้อมในการทำงาน พ.ศ. ๒๕๕๔ (แนบสำเนาเอกสารใบขึ้นทะเบียน/ใบอนุญาตตามมาตรา ๙ หรือมาตรา ๑๑ พร้อมรับรองความถูกต้อง)</p><table class="b"><tr><th width="34%">ชื่อ-นามสกุล บุคคลหรือนิติบุคคลผู้ดำเนินการตรวจวัดและวิเคราะห์สภาวะการทำงาน</th><th width="33%">เลขที่ใบขึ้นทะเบียน/เลขที่ใบอนุญาต</th><th width="33%">ระยะเวลาที่ได้รับการขึ้นทะเบียนและได้รับใบอนุญาต ตั้งแต่วันเดือนปี ถึง วันเดือนปี</th></tr>' + who(!jp) + '</table><p class="nt">หมายเหตุ: สามารถเพิ่มบุคคลหรือนิติบุคคลผู้ดำเนินการตรวจวัดและวิเคราะห์สภาวะการทำงานเป็นลำดับในตาราง</p>' + (jp ? '' : list(true)) + sign() + '</div>';
  function T(cls, ws, head, rows) { return '<table class="b ' + cls + '"><thead>' + head(ws) + '</thead><tbody>' + rows + '</tbody></table>'; }
  function H(cells) { return function (ws) { return '<tr>' + cells.map(function (c, i) { return '<th width="' + ws[i] + '%">' + c + '</th>'; }).join('') + '</tr>'; }; }
  function H2(cols) { return function (ws) { var i = 0, a = '', b = ''; cols.forEach(function (c) { if (c.length === 1) { a += '<th rowspan="2" width="' + ws[i] + '%">' + c[0] + '</th>'; i++; return; } var w = 0; c.slice(1).forEach(function (x) { b += '<th width="' + ws[i] + '%">' + x + '</th>'; w += ws[i++]; }); a += '<th colspan="' + (c.length - 1) + '" width="' + w + '%">' + c[0] + '</th>'; }); return '<tr>' + a + '</tr><tr>' + b + '</tr>'; }; }
  function pick(k) { return points.filter(function (p) { return p.kind === k && (!only || L[p.id] && !lacks(p, L[p.id])) && (round.status !== 'ปิดรอบ' && p.active || L[p.id]); }).sort(function (a, b) { return a.no - b.no; }); }
  function at(r) { if (!r) return '☐ ช่วงกลางวัน<br>เวลา ............ น.'; var b = bkk(r.measured_at); return '☑ ช่วง' + (b.h >= 6 && b.h < 18 ? 'กลางวัน' : 'กลางคืน') + '<br>' + E(shortTh(b.date)) + '<br>เวลา ' + th(b.time.replace(':', '.')) + ' น.'; }
  function s(p, r) { return r && r.snap && r.snap.name ? r.snap : p; }
  function res(r) { return !r ? '' : topic === 'แสง' ? (r.result === 'ผ่าน' ? 'เป็นไปตามเกณฑ์' : 'ไม่เป็นไปตามเกณฑ์') : (r.result === 'ผ่าน' ? 'ไม่เกินเกณฑ์' : 'เกินเกณฑ์'); }
  function notes(a) { return '<p class="nt">หมายเหตุ</p>' + a.map(function (x, i) { return '<p class="nt in">' + th(i + 1) + ') ' + x + '</p>'; }).join(''); }
  function part() {
    if (!only) return ''; var ks = topic === 'แสง' ? ['light_area', 'light_spot'] : topic === 'ความร้อน' ? ['heat'] : ['noise'], n = 0, all = 0, t = ks.map(function (k) { var a = pick(k).length, b = points.filter(function (p) { return p.kind === k && (round.status !== 'ปิดรอบ' && p.active || L[p.id]); }).length; n += a; all += b; return (k === 'light_area' ? 'แบบพื้นที่ ' : k === 'light_spot' ? 'แบบเฉพาะจุด ' : 'รวม ') + a + ' จาก ' + b + ' จุด'; }).join(' ');
    return n === all ? '' : '<p><b>รายงานฉบับนี้แสดงเฉพาะจุดที่ตรวจวัดแล้ว</b> ' + E(t) + ' ส่วนที่เหลือ ' + E(all - n) + ' จุด จะตรวจวัดเพิ่มเติมภายในวันที่ ........................................</p>';
  }
  var h = '<div class="L"><p class="r"><b>แบบ รสส. ' + F.n + '</b></p><p class="c"><b>แบบรายงานผลการตรวจวัดและวิเคราะห์สภาวะการทำงานเกี่ยวกับ' + F.t + '</b></p><p>๑. วัน เดือน ปี ที่ตรวจวัด ' + dot(E(dt)) + '</p>' + part() + '<p>๒. เครื่องมือที่ใช้ในการตรวจวัด (กรณีที่ใช้เครื่องตรวจวัดมากกว่า ๑ เครื่อง ให้เพิ่มข้อมูลเป็นลำดับในตาราง)</p>';
  var cal = m.calibrated_on ? E(dateTh(m.calibrated_on)) : m.received_on ? E('เครื่องใหม่ ตรวจรับ ' + dateTh(m.received_on) + (m.cal_due_on ? ' ครบกำหนดปรับเทียบ ' + dateTh(m.cal_due_on) : '')) : '', bm = esc([m.brand, m.model].filter(Boolean).join(' ')), sheet = '';
  if (topic === 'แสง') {
    h += T('', [22, 15, 14, 18, 13, 12, 6], H(['เครื่องตรวจวัดความเข้มของแสงสว่าง', 'ยี่ห้อ/รุ่น', 'หมายเลขเครื่อง (Serial Number)', 'มาตรฐานเครื่อง', 'ค่าการปรับศูนย์ (Zeroing) ณ วันที่ตรวจวัด (ลักซ์)', 'วัน/เดือน/ปี (ปรับเทียบความถูกต้อง)', 'หมายเหตุ']), '<tr><td>๑) เครื่องวัดแสง (Lux Light Meter)</td><td>' + bm + '</td><td>' + esc(m.serial_no) + '</td><td>' + esc(m.standard) + '</td><td class="c">' + n2(round.zero_value) + '</td><td class="c">' + cal + '</td><td></td></tr>');
    var N1 = 'พื้นที่ตรวจวัดให้แนบแผนผังพื้นที่ที่ดำเนินการตรวจวัด ระบุตำแหน่งดวงไฟ แหล่งแสงธรรมชาติเป็นเอกสารแนบ', N2 = 'ผลการประเมินใช้เกณฑ์มาตรฐานความปลอดภัยตามประกาศกรมสวัสดิการและคุ้มครองแรงงาน เรื่อง มาตรฐานความเข้มของแสงสว่าง ลงวันที่ ๒๗ พฤศจิกายน พ.ศ. ๒๕๖๐ ข้อ ๔', N4 = 'กรณีผลการประเมินเป็นไปตามเกณฑ์แต่แสงสว่างมีผลกระทบต่อการปฏิบัติงานของลูกจ้าง และกรณีไม่เป็นไปตามเกณฑ์มาตรฐาน ให้ระบุข้อเสนอแนะและวิธีการปรับปรุงแก้ไข โดยสามารถจัดทำเป็นเอกสารแนบได้';
    var A = pick('light_area'), S = pick('light_spot');
    if (A.length) h += '<p>๓. ผลการตรวจวัดสภาวะการทำงานเกี่ยวกับแสงสว่างแบบพื้นที่ (Area Measurement)</p>' + T('', [12, 19, 14, 10, 8, 14, 23], H2([['เวลาตรวจวัด'], ['พื้นที่ตรวจวัด<sup>๑</sup>'], ['ลักษณะงาน'], ['ผลการตรวจวัด (ลักซ์)', 'ค่าเฉลี่ยที่วัดได้', 'ค่าต่ำสุด'], ['ผลการประเมิน<sup>๒</sup><br>(ระบุว่าเป็นไปตามเกณฑ์/ไม่เป็นไปตามเกณฑ์)'], ['ข้อเสนอแนะ<br>และวิธีการปรับปรุงแก้ไข<sup>๓</sup>']]), A.map(function (p) { var r = L[p.id], x = s(p, r); return '<tr><td>' + at(r) + '</td><td>' + th(p.no) + ') ' + E(x.bld) + ' ชั้น ' + E(x.flr) + '<br>- ' + E(x.name) + '</td><td>' + E(x.work) + '</td><td class="c">' + (r ? n2(r.calc.v1) : '') + '</td><td class="c">' + (r ? n2(r.calc.v2) : '') + '</td><td class="c">' + res(r) + '</td><td>' + (r ? E(r.advice) : '') + '</td></tr>'; }).join(''));
    if (A.length) h += notes([N1, N2, N4]) + (S.length ? sign() : '');
    if (S.length) h += '<p class="brk">๔. ผลการตรวจวัดสภาวะการทำงานเกี่ยวกับแสงสว่างแบบใช้สายตามองเฉพาะจุด (Spot Measurement)</p>' + T('', [12, 21, 17, 8, 8, 8, 12, 14], H2([['เวลาตรวจวัด'], ['ชื่อ – นามสกุล ของลูกจ้าง'], ['ลักษณะงาน/ลักษณะพื้นที่<sup>๑</sup>'], ['ค่าที่วัดได้ (ลักซ์)', 'พื้นที่ ๑'], ['ค่าความเข้มของแสงสว่างบริเวณพื้นที่โดยรอบ<sup>๒</sup> (ลักซ์)', 'พื้นที่ ๒', 'พื้นที่ ๓'], ['ผลการประเมิน<sup>๓</sup><br>(ระบุว่าเป็นไปตามเกณฑ์/ไม่เป็นไปตามเกณฑ์)'], ['ข้อเสนอแนะ<br>และวิธีการปรับปรุงแก้ไข<sup>๔</sup>']]), S.map(function (p) { var r = L[p.id], x = s(p, r), z = r ? r.input.z : [], y = r && r.input.y; return '<tr><td>' + at(r) + '</td><td>' + th(p.no) + ') ' + E(x.name) + (x.place ? '<br>- ' + E(x.position) : '') + '</td><td>' + E(x.work) + (x.place ? '<br>- ' + E(x.place) : '') + '</td>' + [0, 1, 2].map(function (k) { var b = y && (!k || num(z[k]) !== null || num(y[k]) !== null); return '<td class="c">' + (b ? '(๑) ' + (n2(z[k]) || '-') + '<br>(๒) ' + (n2(y[k]) || '-') + (!k && r.calc.avg !== undefined ? '<br>เฉลี่ย ' + n2(r.calc.avg) : '') : n2(z[k])) + '</td>'; }).join('') + '<td class="c">' + res(r) + '</td><td>' + (r ? E(r.advice) : '') + '</td></tr>'; }).join('')) + notes([N1, 'ค่าความเข้มของแสงสว่างบริเวณพื้นที่โดยรอบ กรณีความเข้มของแสงสว่างในบริเวณใช้สายตามองเฉพาะจุด (พื้นที่ ๑) มีความเข้มของแสงสว่างตั้งแต่ ๑,๐๐๐ ลักซ์', N2, N4]);

  } else if (topic === 'ความร้อน') {
    h += T('', [26, 18, 16, 22, 12, 6], H(['เครื่องตรวจวัดระดับความร้อน (ชนิด/ประเภท)', 'ยี่ห้อ/รุ่น', 'หมายเลขเครื่อง (Serial Number)', 'มาตรฐานเครื่องตรวจวัด', 'วัน/เดือน/ปี (ปรับเทียบความถูกต้อง)', 'หมายเหตุ']), '<tr><td>๑) ' + E(m.type) + '</td><td>' + bm + '</td><td>' + esc(m.serial_no) + '</td><td>' + esc(m.standard) + '</td><td class="c">' + cal + '</td><td></td></tr>');
    h += '<p>๓. ผลการตรวจวัดสภาวะการทำงานเกี่ยวกับความร้อน</p>' + T('hs', [4, 9, 10, 8, 5, 5, 5, 6, 6, 8, 6, 6, 6, 6, 10], H2([['ลำดับของ SEG<sup>๑</sup>'], ['บริเวณที่ทำการตรวจวัด<sup>๒</sup>'], ['ชื่อ – นามสกุลของลูกจ้างในแต่ละ SEG'], ['เวลาตรวจวัด<br>.... น. - .... น.'], ['อุณหภูมิในสภาวะการทำงาน °C', 'T<sub>NWB</sub>', 'T<sub>DB</sub>', 'T<sub>GT</sub>', 'WBGT in/out', 'WBGT เฉลี่ย'], ['ลักษณะงาน'], ['ภาระงาน (Work Load, WL)<sup>๓</sup>', 'พลังงานที่ใช้ (Kcal/hr)', 'พลังงานที่ใช้เฉลี่ย (Kcal/hr)', 'ระดับภาระงาน (หนัก/ปานกลาง/เบา)'], ['ผลการประเมิน<sup>๔</sup><br>(ระบุว่าเกินเกณฑ์/ไม่เกินเกณฑ์)'], ['ข้อเสนอแนะและวิธีการปรับปรุงแก้ไข<sup>๕</sup>']]), pick('heat').map(function (p) {
      var r = L[p.id], x = s(p, r), g = r ? r.input.segs : [{}], sp = ' rowspan="' + g.length + '"', t0 = r ? new Date(r.measured_at).getTime() : 0;
      function hm(t) { return th(bkk(new Date(t).toISOString()).time.replace(':', '.')); }
      return g.map(function (q, i) {
        var w = !r ? '' : r.input.sun ? 0.7 * q.nwb + 0.2 * q.gt + 0.1 * q.db : 0.7 * q.nwb + 0.3 * q.gt, a = t0; t0 += (q.min || 0) * 6e4;
        return '<tr>' + (i ? '' : '<td class="c"' + sp + '>' + th(p.no) + '</td><td' + sp + '>' + E(x.name) + (r ? '<br>' + E(shortTh(bkk(r.measured_at).date)) : '') + '</td><td' + sp + '>' + E(x.people) + '</td>') + '<td class="c">' + (r ? hm(a) + ' น. - ' + hm(t0) + ' น.' : '.... น. - .... น.') + '</td><td class="c">' + n2(q.nwb, 1) + '</td><td class="c">' + n2(q.db, 1) + '</td><td class="c">' + n2(q.gt, 1) + '</td><td class="c">' + (r ? n2(round2(w)) + '<br>' + (r.input.sun ? '(out)' : '(in)') : '') + '</td>' + (i ? '' : '<td class="c"' + sp + '>' + (r ? n2(r.calc.v1) : '') + '</td><td' + sp + '>' + E(x.work) + '</td>') + '<td></td>' + (i ? '' : '<td class="c"' + sp + '>' + (r && r.input.kcal ? th(r.input.kcal) : '') + '</td><td class="c"' + sp + '>' + (r ? E(r.calc.level) : '') + '</td><td class="c"' + sp + '>' + res(r) + '</td><td' + sp + '>' + (r ? E(r.advice) : '') + '</td>') + '</tr>'; }).join(''); }).join(''));
    h += notes(['SEG หรือ Similar Exposure Group หมายถึง กลุ่มผู้ปฏิบัติงานซึ่งสัมผัสสภาวะการทำงานเกี่ยวกับความร้อนเหมือนกัน คือ ลักษณะงานที่ทำ พื้นที่การทำงานเกี่ยวกับปัจจัยเสี่ยงเหมือนกัน', 'บริเวณที่ทำการตรวจวัด ให้แนบแผนผังพื้นที่ที่ดำเนินการตรวจวัด ระบุจุดตั้งเครื่องมือและแหล่งกำเนิดความร้อนเป็นเอกสารแนบ', 'กรณีที่ลักษณะงานที่ลูกจ้างปฏิบัติมีความแตกต่างกันหรือผสมผสานให้แสดงวิธีคำนวณระดับภาระงาน (Work-Load Assessment) โดยสามารถจัดทำเป็นเอกสารแนบได้', 'ผลการประเมินใช้เกณฑ์มาตรฐานความปลอดภัยตามกฎกระทรวงกำหนดมาตรฐานในการบริหาร จัดการ และดำเนินการด้านความปลอดภัย อาชีวอนามัย และสภาพแวดล้อมในการทำงานเกี่ยวกับความร้อน แสงสว่าง และเสียง พ.ศ. ๒๕๕๙ หมวด ๑ ความร้อน ข้อ ๒', 'กรณีผลการประเมินเกินเกณฑ์มาตรฐานให้ระบุข้อเสนอแนะและวิธีการปรับปรุงแก้ไข โดยสามารถจัดทำเป็นเอกสารแนบได้']);
  } else {
    h += T('', [24, 18, 16, 22, 14, 6], H(['ชนิด/ประเภทเครื่องตรวจวัดระดับความดังเสียง (SLM/Noise Dosimeter)', 'ยี่ห้อ/รุ่น', 'หมายเลขเครื่อง (Serial Number)', 'มาตรฐานเครื่อง', 'วัน/เดือน/ปี (ปรับเทียบความถูกต้อง)', 'หมายเหตุ']), '<tr><td>๑) ' + E(m.type || 'Sound Level Meter') + '</td><td>' + bm + '</td><td>' + esc(m.serial_no) + '</td><td>' + esc(m.standard) + '</td><td class="c">' + cal + '</td><td></td></tr>') + '<p>๓. อุปกรณ์ที่ใช้ในการปรับเทียบความถูกต้องของเครื่องมือตรวจวัดระดับความดังเสียง</p>' + T('', [26, 18, 18, 22, 16], H(['อุปกรณ์ปรับเทียบความถูกต้อง', 'ยี่ห้อ/รุ่น', 'หมายเลขเครื่อง (Serial Number)', 'มาตรฐานเครื่อง', 'หมายเหตุ']), '<tr><td>๑) ' + esc(m.calibrator) + '</td><td></td><td></td><td></td><td></td></tr>') + '<p>๔. ผลการตรวจวัดและวิเคราะห์สภาวะการทำงานเกี่ยวกับเสียงด้วยเครื่องตรวจวัดระดับความดังเสียง Sound Level Meter (SLM)</p>';
    h += T('', [4, 11, 12, 9, 11, 7, 9, 8, 11, 18], H2([['ลำดับของ SEG<sup>๑</sup>'], ['บริเวณที่ทำการตรวจวัด<sup>๒</sup>'], ['ชื่อ – นามสกุลของลูกจ้างในแต่ละ SEG'], ['ระยะเวลาการปฏิบัติงานของพนักงาน (ชั่วโมง/นาที)'], ['พื้นที่ทำงาน<sup>๓</sup>'], ['ผลการตรวจวัดระดับความดังเสียง', 'ความดังเสียง (dBA)', 'ระยะเวลาการตรวจวัด (ชั่วโมง/นาที)'], ['ระดับเสียงเฉลี่ย TWA ๘ ชั่วโมง<sup>๔</sup> (dBA)'], ['ผลการประเมิน<sup>๕</sup><br>(ระบุว่าเกินเกณฑ์/ไม่เกินเกณฑ์)'], ['ข้อเสนอแนะและวิธีการปรับปรุงแก้ไข<sup>๖</sup>']]), pick('noise').map(function (p) { var r = L[p.id], x = s(p, r), g = r ? r.input.segs : [{}], sp = ' rowspan="' + g.length + '"'; return g.map(function (q, i) { return '<tr>' + (i ? '' : '<td class="c"' + sp + '>' + th(p.no) + '</td><td' + sp + '>' + E(x.name) + (r ? '<br>' + E(shortTh(bkk(r.measured_at).date)) : '') + '</td><td' + sp + '>' + E(x.people) + '</td>') + '<td class="c">' + (r ? dur(q.hr * 60) : '') + '</td><td>พื้นที่ทำงาน ' + th(i + 1) + (q.place ? '<br>' + E(q.place) : '') + '</td><td class="c">' + n2(q.dba, 1) + '</td><td class="c">' + (q.mt ? dur(q.mt) : '') + '</td>' + (i ? '' : '<td class="c"' + sp + '>' + (r ? n2(r.calc.v1, 1) : '') + '</td><td class="c"' + sp + '>' + res(r) + '</td><td' + sp + '>' + (r ? E(r.advice) : '') + '</td>') + '</tr>'; }).join(''); }).join(''));
    h += notes(['SEG หรือ Similar Exposure Group หมายถึง กลุ่มผู้ปฏิบัติงานซึ่งสัมผัสสภาวะการทำงานเกี่ยวกับระดับความดังเสียงเหมือนกัน คือ ลักษณะงานที่ทำ พื้นที่การทำงานเกี่ยวกับปัจจัยเสี่ยงเหมือนกัน', 'บริเวณที่ทำการตรวจวัด ให้จัดทำแผนผังพื้นที่ที่ดำเนินการตรวจวัดระดับความดังเสียงเป็นเอกสารแนบ', 'กรณีที่พนักงานสัมผัสเสียงดังในบริเวณตรวจวัดหลายจุดทำงาน (หลายสถานีงาน/พื้นที่ทำงาน) สามารถเพิ่มเติมพื้นที่ทำงานในตารางได้', 'ระดับเสียงเฉลี่ย TWA ๘ ชั่วโมง (dBA) ที่ผู้ปฏิบัติงานสัมผัสก่อนการคำนวณระดับเสียงที่สัมผัสในหูเมื่อสวมใส่อุปกรณ์คุ้มครองความปลอดภัยส่วนบุคคล', 'ผลการประเมินใช้เกณฑ์มาตรฐานความปลอดภัยตามประกาศกรมสวัสดิการและคุ้มครองแรงงาน เรื่อง มาตรฐานระดับเสียงที่ยอมให้ลูกจ้างได้รับเฉลี่ยตลอดระยะเวลาการทำงานในแต่ละวัน ลงวันที่ ๑๓ ธันวาคม พ.ศ. ๒๕๖๐ ข้อ ๓', 'กรณีผลการประเมินเกินเกณฑ์มาตรฐานให้ระบุข้อเสนอแนะและวิธีการปรับปรุงแก้ไข โดยสามารถจัดทำเป็นเอกสารแนบได้']);
  }
  return cover + h + sign() + '</div>';
}
/* เกณฑ์ที่เลือกได้ตอนเพิ่มจุดตรวจ (ค่าจริงกำหนดที่ฐานข้อมูล) */
var TYPES = {
  light_area: [['room', 'ห้องทำงาน ห้องเรียน ห้องประชุม โรงอาหาร', 300, 150], ['store', 'คลังสินค้า ห้องควบคุม ห้องสวิตช์', 200, 100], ['walk', 'ทางเดินหรือบันไดในอาคาร', 100, 50], ['wc', 'ห้องสุขา ห้องเก็บของ บริเวณต้อนรับ', 100, 50], ['out', 'ลานจอดรถ ทางเดินหรือบันไดนอกอาคาร', 50, 25], ['rest', 'ห้องพักผ่อน ห้องพักฟื้น', 50, 25]],
  light_spot: [['office', 'งานสำนักงาน งานคอมพิวเตอร์', 400], ['copy', 'งานคัดลอกข้อมูล หรือเตรียมปรุงอาหาร', 300], ['weld', 'งานเชื่อมเหล็ก งานหยาบ', 200], ['proof', 'งานพิสูจน์อักษร', 500], ['draw', 'งานออกแบบเขียนแบบด้วยมือ', 600]]
};
/* ที่มาของเกณฑ์แต่ละจุด ตามประกาศมาตรฐานความเข้มของแสงสว่าง 27 พ.ย. 2560 */
function basis(p) {
  var n = p.name, w = p.work || '', a = Number(p.std1), b = Number(p.std2);
  if (p.kind === 'light_spot') return a === 400 ? ['ตารางที่ ๒ งานประจำในสำนักงาน หรือออกแบบด้วยคอมพิวเตอร์ (๔๐๐ - ๕๐๐)', 0] : { 200: ['ตารางที่ ๒ งานเชื่อมเหล็ก งานหยาบ (๒๐๐ - ๓๐๐)', 0], 300: ['ตารางที่ ๒ งานบันทึกและคัดลอกข้อมูล หรือเตรียมปรุงอาหาร (๓๐๐ - ๔๐๐)', 0], 500: ['ตารางที่ ๒ งานพิสูจน์อักษร (๕๐๐ - ๖๐๐)', 0], 600: ['ตารางที่ ๒ งานออกแบบและเขียนแบบด้วยมือ (๖๐๐ - ๗๐๐)', 0] }[a] || ['กำหนดโดยผู้ดูแลระบบ', 1];
  if (/ทางเดิน|บันได/.test(n + w) && a === 100 && b === 50) return ['ตารางที่ ๑ ภายในอาคาร: ทางเดิน บันได', 0];
  if (a === 200 && b === 100) return ['ตารางที่ ๑ คลังสินค้า ห้องควบคุม ห้องสวิตช์', 0]; if (a === 100 && b === 50) return ['ตารางที่ ๑ ห้องสุขา ห้องเก็บของ บริเวณต้อนรับ', 0]; if (a === 50 && b === 25) return ['ตารางที่ ๑ ภายนอกอาคาร หรือห้องพักผ่อน', 0];
  if (a !== 300 || b !== 150) return ['กำหนดโดยผู้ดูแลระบบ', 1];
  if (/โรงอาหาร/.test(n)) return ['ตารางที่ ๑ โรงอาหาร', 0];
  if (/ตรวจรักษา/.test(w)) return ['ตารางที่ ๑ ห้องตรวจรักษา', 0];
  if (/ควบคุม/.test(n)) return ['เทียบเคียงห้องคอมพิวเตอร์', 1];
  if (/ซ่อมบำรุง/.test(n)) return ['เทียบเคียงบริเวณที่ทำงานกับเครื่องจักร', 1];
  if (/ปฏิบัติการพยาบาล/.test(w) || /นาฎศิลป์|ออกกำลังกาย|สโมสร/.test(n)) return ['เทียบเคียงห้องฝึกอบรม', 1];
  if (/^ห้อง \d+$/.test(n)) return ['เทียบเคียงห้องสำนักงาน หรือห้องบรรยาย', 1];
  if (/ประชุม/.test(w)) return ['ตารางที่ ๑ ห้องประชุม', 0];
  if (/เรียน/.test(w)) return ['ตารางที่ ๑ ห้องบรรยาย', 0];
  if (/คอมพิวเตอร์/.test(w)) return ['ตารางที่ ๑ ห้องคอมพิวเตอร์', 0];
  if (/สืบค้น|ห้องสมุด/.test(w)) return ['ตารางที่ ๑ ห้องสืบค้นหนังสือ/เอกสาร', 0];
  if (/สำนักงาน/.test(w) || /สาขาวิชา|หน่วย/.test(n)) return ['ตารางที่ ๑ ห้องสำนักงาน', 0];
  return ['เทียบเคียงห้องสำนักงาน', 1];
}
function criteria(points, today) {
  function of(k) { return points.filter(function (p) { return p.kind === k && p.active; }).sort(function (a, b) { return a.no - b.no; }); }
  function tb(hd, ws, rows) { return '<table class="b"><thead><tr>' + hd.map(function (h, i) { return '<th width="' + ws[i] + '%">' + h + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + r.map(function (c, i) { return '<td' + (c && c.c !== undefined ? ' class="c">' + c.c : '>' + c) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>'; }
  function c(x) { return { c: th(x) }; }
  function std(x) { return c(Number(x)); }
  var A = of('light_area'), S = of('light_spot'), H = of('heat'), N = of('noise'), h = '<div class="L"><p class="c"><b>เกณฑ์ผ่านของจุดตรวจวัดแสง ความร้อน และเสียง</b></p><p class="c">วิทยาลัยพยาบาลบรมราชชนนี สุรินทร์</p><p class="c">ข้อมูล ณ วันที่ ' + E(dateTh(today)) + '</p>';
  h += '<p><b>๑. แสงแบบพื้นที่ ' + th(A.length) + ' จุด</b> ต้องผ่านทั้งค่าเฉลี่ยและจุดต่ำสุด</p>' + tb(['ลำดับ', 'อาคาร ชั้น', 'ห้องหรือบริเวณ', 'ค่าเฉลี่ยไม่ต่ำกว่า<br>(ลักซ์)', 'จุดต่ำสุดไม่ต่ำกว่า<br>(ลักซ์)', 'ที่มาของเกณฑ์'], [6, 13, 32, 12, 12, 25], A.map(function (p) { var b = basis(p); return [c(p.no), E(p.bld + ' ชั้น ' + p.flr), E(p.name), std(p.std1), std(p.std2), E(b[0]) + (b[1] ? ' *' : '')]; }));
  h += '<p class="nt">* ประกาศไม่ได้ระบุชื่อห้องนี้ไว้ จึงใช้เกณฑ์ของห้องที่มีลักษณะงานใกล้เคียง</p>';
  h += '<p class="brk"><b>๒. แสงเฉพาะจุดทำงาน ' + th(S.length) + ' จุด</b> ตารางที่ ๒ กำหนดงานประจำในสำนักงาน และงานออกแบบด้วยคอมพิวเตอร์ ไว้ที่ ๔๐๐ - ๕๐๐ ลักซ์ จึงใช้ ๔๐๐ เป็นเกณฑ์ผ่าน</p>' + tb(['ลำดับ', 'ชื่อ', 'ตำแหน่ง', 'ลักษณะงาน', 'พื้นที่ ๑ ไม่ต่ำกว่า<br>(ลักซ์)', 'ที่มาของเกณฑ์'], [6, 25, 21, 26, 11, 11], S.map(function (p) { return [c(p.no), E(p.name), E(p.position), E(p.work) + (p.place ? '<br>- ' + E(p.place) : ''), std(p.std1), basis(p)[1] ? 'กำหนดเอง' : 'ตารางที่ ๒']; }));
  h += '<p class="brk"><b>๓. บริเวณโดยรอบจุดทำงาน</b> วัดเมื่อพื้นที่ ๑ มีค่าตั้งแต่ ๑,๐๐๐ ลักซ์ (ตารางที่ ๓)</p>' + tb(['พื้นที่ ๑ วัดได้ (ลักซ์)', 'พื้นที่ ๒ ไม่ต่ำกว่า (ลักซ์)', 'พื้นที่ ๓ ไม่ต่ำกว่า (ลักซ์)'], [40, 30, 30], [['1,000 - 2,000', '300', '200'], ['มากกว่า 2,000 - 5,000', '600', '300'], ['มากกว่า 5,000 - 10,000', '1,000', '400'], ['มากกว่า 10,000', '2,000', '600']].map(function (r) { return r.map(c); }));
  h += '<p>&nbsp;</p><p><b>๔. ความร้อนและเสียง ' + th(H.length + N.length) + ' จุด</b></p>' + tb(['ประเภท', 'บริเวณ', 'เกณฑ์ผ่าน', 'ที่มาของเกณฑ์'], [12, 28, 34, 26], H.map(function (p) { return ['ความร้อน', E(p.name), 'WBGT เฉลี่ยไม่เกิน ๓๔ °C (งานเบา) ๓๒ °C (งานปานกลาง) ๓๐ °C (งานหนัก)', 'กฎกระทรวงฯ พ.ศ. ๒๕๕๙ หมวด ๑ ข้อ ๒']; }).concat(N.map(function (p) { return ['เสียง', E(p.name), 'เฉลี่ย ๘ ชั่วโมงไม่เกิน ๘๕ dBA และเสียงดังต่อเนื่องไม่เกิน ๑๑๕ dBA', 'กฎกระทรวงฯ พ.ศ. ๒๕๕๙ และประกาศ ๑๓ ธ.ค. ๒๕๖๐']; })));
  return h + '<p class="nt">อ้างอิง: ประกาศกรมสวัสดิการและคุ้มครองแรงงาน เรื่อง มาตรฐานความเข้มของแสงสว่าง ลงวันที่ ๒๗ พฤศจิกายน พ.ศ. ๒๕๖๐ ตารางแนบท้าย</p></div>';
}
function dur(m) { m = Math.round(m); var a = Math.floor(m / 60), b = m % 60; return (a ? th(a) + ' ชั่วโมง' : '') + (a && b ? ' ' : '') + (b || !a ? th(b) + ' นาที' : ''); }
function round2(x) { return round(x, 2); }
var CSS = "body,.doc{font-family:'TH SarabunPSK','TH Sarabun New',Sarabun,sans-serif;font-size:16pt;line-height:1.12;color:#000}.doc p{margin:0}.doc .c{text-align:center}.doc .r{text-align:right}.doc .in{margin-left:24pt}.doc .dot{border-bottom:1px dotted #000}.doc table{border-collapse:collapse;width:100%}.doc .b{margin:4pt 0 6pt}.doc .b td,.doc .b th{border:1px solid #000;padding:1pt 4pt;vertical-align:middle;font-size:15pt}.doc .b th{font-weight:normal;text-align:center}.doc .b thead{display:table-header-group}.doc tr{page-break-inside:avoid}.doc .sg{margin-top:22pt}.doc .sg td{text-align:center;width:50%;vertical-align:top}.doc .sg tr{page-break-inside:avoid}.doc .nt{font-size:14pt}.doc .P{font-size:15pt}.doc .P .b td,.doc .P .b th{font-size:14pt}.doc .P .sg{margin-top:12pt}.doc sup,.doc sub{font-size:.65em;line-height:0}.doc .hs td,.doc .hs th{font-size:13pt;padding:1pt 2pt}.doc .brk{page-break-before:always}";
g.SafCore = { KINDS: KINDS, lacks: lacks, TYPES: TYPES, calc: calc, grid: grid, ring: ring, num: num, round: round, needText: needText, ADV: ADV, esc: esc, th: th, dateTh: dateTh, bkk: bkk, latest: latest, report: report, criteria: criteria, basis: basis, CSS: CSS, HEAT: HEAT };
if (typeof module !== 'undefined') module.exports = g.SafCore;
})(typeof window !== 'undefined' ? window : globalThis);
