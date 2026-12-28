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
function grid(p) { var w = num(p.width_m), d = num(p.depth_m); return w && d ? Math.ceil(w / 2 - 1e-9) * Math.ceil(d / 2 - 1e-9) : null; }
function spotNeed(z1) { return z1 !== null && z1 >= 1000 ? 3 : 1; }
function ring(z1) { return z1 > 10000 ? [2000, 600] : z1 > 5000 ? [1000, 400] : z1 > 2000 ? [600, 300] : [300, 200]; }
var HEAT = { 'เบา': 34, 'ปานกลาง': 32, 'หนัก': 30 };

/* คืน {need, got, err, v1, v2, ok, why ...} — err ว่าง = พร้อมบันทึก */
function calc(p, i, std) {
  std = std || p; var s1 = num(std.std1), s2 = num(std.std2), r = { need: null, got: 0, err: '' };
  if (p.kind === 'light_area') {
    var v = (i.points || []).map(num), f = v.filter(function (x) { return x !== null; });
    r.need = i.method === 'grid' ? grid(p) : Math.max(1, v.length); r.got = f.length;
    if (f.length) { r.v1 = round(f.reduce(function (a, b) { return a + b; }, 0) / f.length, 2); r.v2 = Math.min.apply(null, f); }
    if (i.method === 'grid' && r.need === null) r.err = 'ใส่ขนาดห้องก่อน หรือเลือกจุดตัวแทน';
    else if (f.some(function (x) { return x <= 0 || x > 100000; })) r.err = 'ค่าลักซ์ต้องมากกว่า 0 และไม่เกิน 100,000';
    else if (r.got < r.need || r.got < v.length) r.err = 'ขาดอีก ' + (Math.max(r.need, v.length) - r.got) + ' ค่า';
    if (!r.err) { r.ok = r.v1 >= s1 && r.v2 >= s2; r.why = r.ok ? '' : r.v1 < s1 && r.v2 < s2 ? 'both' : r.v1 < s1 ? 'avg' : 'min'; }
  } else if (p.kind === 'light_spot') {
    var z = (i.z || []).map(num), a = z[0] === undefined ? null : z[0];
    r.need = spotNeed(a); r.got = z.slice(0, r.need).filter(function (x) { return x !== null && x !== undefined; }).length; r.v1 = a;
    if (z.some(function (x) { return x !== null && (x <= 0 || x > 100000); })) r.err = 'ค่าลักซ์ต้องมากกว่า 0 และไม่เกิน 100,000';
    else if (r.got < r.need) r.err = r.need === 3 ? 'พื้นที่ 1 ตั้งแต่ 1,000 ลักซ์ ต้องลงพื้นที่ 2 และ 3 ด้วย' : 'ยังไม่ได้ลงค่า';
    if (!r.err) { var q = ring(a); r.ok = a >= s1 && (r.need === 1 || (z[1] >= q[0] && z[2] >= q[1])); r.why = r.ok ? '' : a < s1 ? 'z1' : 'z23'; }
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
  if (p.kind === 'light_spot') return 'ต้องลง 1 ค่า (3 ค่า ถ้าถึง 1,000 ลักซ์)';
  if (p.kind === 'heat') return 'ต้องลง 4 ค่าต่อช่วงงาน รวม 120 นาที';
  return 'ต้องลง 2 ค่าต่อพื้นที่ทำงาน';
}
var ADV = { both: 'เพิ่ม/ปรับปรุงแสงสว่าง ตรวจสอบหลอดไฟและดวงโคม ทำความสะอาดหรือปรับตำแหน่งแหล่งกำเนิดแสง และตรวจวัดซ้ำหลังแก้ไข', avg: 'เพิ่มความเข้มของแสงสว่างโดยรวม เช่น เพิ่ม/เปลี่ยนหลอดหรือดวงโคม และตรวจวัดซ้ำหลังแก้ไข', min: 'ปรับตำแหน่งดวงโคมหรือเพิ่มแสงบริเวณจุดที่มีค่าต่ำ และตรวจวัดซ้ำหลังแก้ไข', z1: 'เพิ่มแสงสว่างที่จุดทำงาน เช่น ติดโคมไฟตั้งโต๊ะหรือปรับตำแหน่งโต๊ะ และตรวจวัดซ้ำหลังแก้ไข', z23: 'เพิ่มแสงสว่างบริเวณโดยรอบจุดทำงาน และตรวจวัดซ้ำหลังแก้ไข', heat: 'ลดความร้อนที่แหล่งกำเนิดหรือเพิ่มการระบายอากาศ จัดเวลาพักหรือลดภาระงาน ติดป้ายเตือน และตรวจวัดซ้ำหลังแก้ไข', twa: 'ลดเสียงที่แหล่งกำเนิดหรือทางผ่านของเสียง ลดเวลาสัมผัสเสียง ติดป้ายเตือน จัดอุปกรณ์ป้องกันการได้ยิน และตรวจวัดซ้ำหลังแก้ไข', peak: 'หยุดงานในจุดที่ดังเกิน 115 dBA จนกว่าจะแก้ไข ลดเสียงที่แหล่งกำเนิด และตรวจวัดซ้ำหลังแก้ไข' };

function esc(s) { return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function th(s) { return String(s).replace(/[0-9]/g, function (d) { return '๐๑๒๓๔๕๖๗๘๙'[d]; }); }
var MON = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
function dateTh(iso) { if (!iso) return ''; var a = String(iso).slice(0, 10).split('-'); return Number(a[2]) + ' ' + MON[a[1] - 1] + ' ' + (Number(a[0]) + 543); }
function bkk(iso) { var d = new Date(new Date(iso).getTime() + 7 * 3600000); return { date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16), h: d.getUTCHours() }; }
function n2(x, d) { return x === null || x === undefined || x === '' ? '' : th(Number(x).toFixed(d === undefined ? 2 : d)); }
function E(s) { return th(esc(s)); }

/* ผลล่าสุดของแต่ละจุดในรอบ */
function latest(results, rid) { var m = {}; results.forEach(function (r) { if (r.round_id === rid && (!m[r.point_id] || m[r.point_id].attempt < r.attempt)) m[r.point_id] = r; }); return m; }

/* ---------- รายงานตามแบบ รสส. ---------- */
var FORM = { 'ความร้อน': { n: '๑', t: 'ความร้อน' }, 'แสง': { n: '๒', t: 'แสงสว่าง' }, 'เสียง': { n: '๓', t: 'เสียง' } };
function report(topic, round, points, results, meters) {
  var F = FORM[topic], L = latest(results, round.id), m = meters.filter(function (x) { return x.id === round.meter_id; })[0] || {};
  var emp = E(round.employer_name || '........................................'), me = E(round.measurer_name || '........................................');
  var jp = round.measurer_type === 'จป.', dt = round.start_on ? 'วันที่ ' + dateTh(round.start_on) + (round.end_on && round.end_on !== round.start_on ? ' ถึง ' + dateTh(round.end_on) : '') : '';
  function dot(s) { return '<span class="dot">&nbsp;' + (s || '&nbsp;&nbsp;&nbsp;&nbsp;-&nbsp;&nbsp;&nbsp;&nbsp;') + '&nbsp;</span>'; }
  function list(tick) { return '<p>รายการผลการตรวจวัดและวิเคราะห์สภาวะการทำงาน</p>' + ['ความร้อน', 'แสง', 'เสียง'].map(function (k) { return '<p class="in">' + (tick && k === topic ? '☑' : '☐') + ' แบบรายงานผลการตรวจวัดและวิเคราะห์สภาวะการทำงานเกี่ยวกับ' + FORM[k].t + ' (แบบ รสส. ' + FORM[k].n + ')</p>'; }).join(''); }
  function sign() { return '<table class="sg"><tr><td>ลงชื่อ ........................................................<br>(' + me + ')<br>' + (jp ? 'ผู้ดำเนินการตรวจวัด' : 'บุคคลหรือนิติบุคคลผู้ดำเนินการตรวจวัด') + '<br>และวิเคราะห์สภาวะการทำงาน</td><td>ลงชื่อ ........................................................<br>(' + emp + ')<br>นายจ้าง/ผู้มีอำนาจกระทำการแทน</td></tr></table>'; }
  function who(on) { return [1, 2, 3].map(function (i) { return '<tr><td>' + th(i) + ') ' + (on && i === 1 ? me : '') + '</td><td class="c">' + (on && i === 1 ? E(round.measurer_reg_no && jp ? '' : round.measurer_reg_no) : '') + '</td><td class="c">' + (on && i === 1 ? E(jp ? round.measurer_reg_no : round.measurer_reg_period) : '') + '</td></tr>'; }).join(''); }
  var cover = '<div class="P"><p class="c"><b>แบบรายงานผลการตรวจวัดและวิเคราะห์สภาวะการทำงาน<br>เกี่ยวกับความร้อน แสงสว่าง และเสียงภายในสถานประกอบกิจการ</b><br>ตามข้อ ๑๕ แห่งกฎกระทรวงกำหนดมาตรฐานในการบริหาร จัดการ และดำเนินการด้านความปลอดภัย<br>อาชีวอนามัย และสภาพแวดล้อมในการทำงานเกี่ยวกับความร้อน แสงสว่าง และเสียง พ.ศ. ๒๕๕๙</p><p>&nbsp;</p>' +
    '<p>๑. ข้าพเจ้า (นาย/นาง/นางสาว) ' + dot(emp) + ' นายจ้าง/ผู้มีอำนาจกระทำแทน</p><p>๒. ชื่อสถานประกอบกิจการ ' + dot('วิทยาลัยพยาบาลบรมราชชนนี สุรินทร์ คณะพยาบาลศาสตร์ สถาบันพระบรมราชชนก') + '</p><p>เลขทะเบียนนิติบุคคล ' + dot('๐๙๙๔๐๐๐๓๒๕๒๐๗') + '</p><p>ประกอบกิจการ ' + dot('ด้านการศึกษา ระดับอุดมศึกษา สาขาพยาบาลศาสตร์') + '</p><p>ตั้งอยู่เลขที่ ' + dot('๓๒๐') + ' หมู่ที่ ' + dot() + ' ตรอก/ซอย ' + dot() + ' ถนน ' + dot('หลักเมือง') + '</p><p>ตำบล/แขวง ' + dot('ในเมือง') + ' อำเภอ/เขต ' + dot('เมืองสุรินทร์') + ' จังหวัด ' + dot('สุรินทร์') + ' รหัสไปรษณีย์ ' + dot('๓๒๐๐๐') + '</p><p>โทรศัพท์ ' + dot('๐ ๔๔๕๑ ๔๔๒๒') + ' โทรสาร ' + dot('๐ ๔๔๕๑ ๑๗๓๗') + ' โทรศัพท์มือถือ ' + dot() + '</p>' +
    '<p>๓. การดำเนินการตรวจวัดและวิเคราะห์สภาวะการทำงาน</p><p class="in">' + (jp ? '●' : '○') + ' บุคคลที่ขึ้นทะเบียนเจ้าหน้าที่ความปลอดภัยในการทำงานระดับวิชาชีพ หรือบุคคลผู้สำเร็จการศึกษาไม่ต่ำกว่าปริญญาตรีสาขาอาชีวอนามัยหรือเทียบเท่าที่ขึ้นทะเบียนเป็นเจ้าหน้าที่ความปลอดภัยในการทำงานของสถานประกอบกิจการ เป็นผู้ดำเนินการเอง (แนบสำเนาเอกสารการขึ้นทะเบียน และสำเนาวุฒิการศึกษา พร้อมรับรองความถูกต้อง)</p><table class="b"><tr><th width="34%">ชื่อ-นามสกุลผู้ดำเนินการตรวจวัดและวิเคราะห์สภาวะการทำงาน</th><th width="33%">ประเภทของเจ้าหน้าที่ความปลอดภัยในการทำงาน</th><th width="33%">เลขทะเบียนเจ้าหน้าที่ความปลอดภัยในการทำงาน</th></tr>' + who(jp) + '</table>' + list(jp) +
    '<p class="in">' + (jp ? '○' : '●') + ' บุคคลที่ได้รับใบขึ้นทะเบียนตามมาตรา ๙ หรือนิติบุคคลที่ได้รับใบอนุญาตตามมาตรา ๑๑ แห่งพระราชบัญญัติความปลอดภัย อาชีวอนามัย และสภาพแวดล้อมในการทำงาน พ.ศ. ๒๕๕๔ (แนบสำเนาเอกสารใบขึ้นทะเบียน/ใบอนุญาตตามมาตรา ๙ หรือมาตรา ๑๑ พร้อมรับรองความถูกต้อง)</p><table class="b"><tr><th width="34%">ชื่อ-นามสกุล บุคคลหรือนิติบุคคลผู้ดำเนินการตรวจวัดและวิเคราะห์สภาวะการทำงาน</th><th width="33%">เลขที่ใบขึ้นทะเบียน/เลขที่ใบอนุญาต</th><th width="33%">ระยะเวลาที่ได้รับการขึ้นทะเบียนและได้รับใบอนุญาต ตั้งแต่วันเดือนปี ถึง วันเดือนปี</th></tr>' + who(!jp) + '</table>' + (jp ? '' : list(true)) + sign() + '</div>';
  function T(cls, ws, head, rows) { return '<table class="b ' + cls + '"><thead>' + head(ws) + '</thead><tbody>' + rows + '</tbody></table>'; }
  function H(cells) { return function (ws) { return '<tr>' + cells.map(function (c, i) { return '<th width="' + ws[i] + '%">' + c + '</th>'; }).join('') + '</tr>'; }; }
  function pick(k) { return points.filter(function (p) { return p.kind === k && (p.active || L[p.id]); }).sort(function (a, b) { return a.no - b.no; }); }
  function at(r) { if (!r) return '☐ ช่วงกลางวัน<br>เวลา ............ น.'; var b = bkk(r.measured_at); return '☑ ช่วง' + (b.h >= 6 && b.h < 18 ? 'กลางวัน' : 'กลางคืน') + '<br>เวลา ' + th(b.time.replace(':', '.')) + ' น.'; }
  function s(p, r) { return r && r.snap && r.snap.name ? r.snap : p; }
  function res(r) { return !r ? '' : topic === 'แสง' ? (r.result === 'ผ่าน' ? 'เป็นไปตามเกณฑ์' : 'ไม่เป็นไปตามเกณฑ์') : (r.result === 'ผ่าน' ? 'ไม่เกินเกณฑ์' : 'เกินเกณฑ์'); }
  function notes(a) { return '<p class="nt">หมายเหตุ</p>' + a.map(function (x, i) { return '<p class="nt in">' + th(i + 1) + ') ' + x + '</p>'; }).join(''); }
  var h = '<div class="L"><p class="r"><b>แบบ รสส. ' + F.n + '</b></p><p class="c"><b>แบบรายงานผลการตรวจวัดและวิเคราะห์สภาวะการทำงานเกี่ยวกับ' + F.t + '</b></p><p>๑. วัน เดือน ปี ที่ตรวจวัด ' + dot(E(dt)) + '</p><p>๒. เครื่องมือที่ใช้ในการตรวจวัด</p>';
  var cal = m.calibrated_on ? E(dateTh(m.calibrated_on)) : m.received_on ? E('เครื่องใหม่ ตรวจรับ ' + dateTh(m.received_on) + (m.cal_due_on ? ' ครบกำหนดปรับเทียบ ' + dateTh(m.cal_due_on) : '')) : '', bm = esc([m.brand, m.model].filter(Boolean).join(' ')), sheet = '';
  if (topic === 'แสง') {
    h += T('', [22, 15, 14, 18, 13, 12, 6], H(['เครื่องตรวจวัดความเข้มของแสงสว่าง', 'ยี่ห้อ/รุ่น', 'หมายเลขเครื่อง (Serial Number)', 'มาตรฐานเครื่อง', 'ค่าการปรับศูนย์ (Zeroing) ณ วันที่ตรวจวัด (ลักซ์)', 'วัน/เดือน/ปี (ปรับเทียบความถูกต้อง)', 'หมายเหตุ']), '<tr><td>๑) เครื่องวัดแสง (Lux Light Meter)</td><td>' + bm + '</td><td>' + esc(m.serial_no) + '</td><td>' + esc(m.standard) + '</td><td class="c">' + n2(round.zero_value) + '</td><td class="c">' + cal + '</td><td></td></tr>');
    var A = pick('light_area'), S = pick('light_spot');
    if (A.length) h += '<p>๓. ผลการตรวจวัดสภาวะการทำงานเกี่ยวกับแสงสว่างแบบพื้นที่ (Area Measurement)</p>' + T('', [12, 19, 14, 10, 8, 14, 23], H(['เวลาตรวจวัด', 'พื้นที่ตรวจวัด', 'ลักษณะงาน', 'ค่าเฉลี่ยที่วัดได้ (ลักซ์)', 'ค่าต่ำสุด (ลักซ์)', 'ผลการประเมิน', 'ข้อเสนอแนะและวิธีการปรับปรุงแก้ไข']), A.map(function (p) { var r = L[p.id], x = s(p, r); return '<tr><td>' + at(r) + '</td><td>' + th(p.no) + ') ' + E(x.bld) + ' ชั้น ' + E(x.flr) + '<br>- ' + E(x.name) + '</td><td>' + E(x.work) + '</td><td class="c">' + (r ? n2(r.calc.v1) : '') + '</td><td class="c">' + (r ? n2(r.calc.v2) : '') + '</td><td class="c">' + res(r) + '</td><td>' + (r ? E(r.advice) : '') + '</td></tr>'; }).join(''));
    if (S.length) h += '<p class="brk">๔. ผลการตรวจวัดสภาวะการทำงานเกี่ยวกับแสงสว่างแบบใช้สายตามองเฉพาะจุด (Spot Measurement)</p>' + T('', [12, 21, 17, 8, 8, 8, 12, 14], H(['เวลาตรวจวัด', 'ชื่อ – นามสกุล ของลูกจ้าง', 'ลักษณะงาน/ลักษณะพื้นที่', 'พื้นที่ ๑ (ลักซ์)', 'พื้นที่ ๒ (ลักซ์)', 'พื้นที่ ๓ (ลักซ์)', 'ผลการประเมิน', 'ข้อเสนอแนะและวิธีการปรับปรุงแก้ไข']), S.map(function (p) { var r = L[p.id], x = s(p, r), z = r ? r.input.z : []; return '<tr><td>' + at(r) + '</td><td>' + th(p.no) + ') ' + E(x.name) + (x.place ? '<br>- ' + E(x.position) : '') + '</td><td>' + E(x.work) + (x.place ? '<br>- ' + E(x.place) : '') + '</td>' + [0, 1, 2].map(function (k) { return '<td class="c">' + n2(z[k]) + '</td>'; }).join('') + '<td class="c">' + res(r) + '</td><td>' + (r ? E(r.advice) : '') + '</td></tr>'; }).join(''));
    h += notes(['พื้นที่ตรวจวัดให้แนบแผนผังพื้นที่ที่ดำเนินการตรวจวัด ระบุตำแหน่งดวงไฟ แหล่งแสงธรรมชาติเป็นเอกสารแนบ', 'ผลการประเมินใช้เกณฑ์มาตรฐานความปลอดภัยตามประกาศกรมสวัสดิการและคุ้มครองแรงงาน เรื่อง มาตรฐานความเข้มของแสงสว่าง ลงวันที่ ๒๗ พฤศจิกายน พ.ศ. ๒๕๖๐ ข้อ ๔', 'พื้นที่ ๒ และ ๓ วัดเมื่อพื้นที่ ๑ มีความเข้มของแสงสว่างตั้งแต่ ๑,๐๐๐ ลักซ์', 'กรณีไม่เป็นไปตามเกณฑ์มาตรฐาน ให้ระบุข้อเสนอแนะและวิธีการปรับปรุงแก้ไข']);
  } else if (topic === 'ความร้อน') {
    h += T('', [26, 18, 16, 22, 12, 6], H(['เครื่องตรวจวัดระดับความร้อน (ชนิด/ประเภท)', 'ยี่ห้อ/รุ่น', 'หมายเลขเครื่อง (Serial Number)', 'มาตรฐานเครื่องตรวจวัด', 'วัน/เดือน/ปี (ปรับเทียบความถูกต้อง)', 'หมายเหตุ']), '<tr><td>๑) ' + E(m.type) + '</td><td>' + bm + '</td><td>' + esc(m.serial_no) + '</td><td>' + esc(m.standard) + '</td><td class="c">' + cal + '</td><td></td></tr>');
    h += '<p>๓. ผลการตรวจวัดสภาวะการทำงานเกี่ยวกับความร้อน</p><table class="b"><thead><tr><th rowspan="2" width="4%">ลำดับ SEG</th><th rowspan="2" width="12%">บริเวณที่ทำการตรวจวัด</th><th rowspan="2" width="12%">ชื่อ – นามสกุลของลูกจ้างในแต่ละ SEG</th><th rowspan="2" width="10%">เวลาตรวจวัด</th><th colspan="5" width="25%">อุณหภูมิในสภาวะการทำงาน (°C)</th><th colspan="3" width="15%">ภาระงาน (Work Load)</th><th rowspan="2" width="8%">ผลการประเมิน</th><th rowspan="2" width="14%">ข้อเสนอแนะและวิธีการปรับปรุงแก้ไข</th></tr><tr><th>TNWB</th><th>TDB</th><th>TGT</th><th>WBGT</th><th>WBGT เฉลี่ย</th><th>ลักษณะงาน</th><th>พลังงานเฉลี่ย (kcal/hr)</th><th>ระดับ</th></tr></thead><tbody>' + pick('heat').map(function (p) { var r = L[p.id], x = s(p, r), g = r ? r.input.segs : [{}], n = g.length; return g.map(function (e, i) { var w = !r ? '' : r.input.sun ? 0.7 * e.nwb + 0.2 * e.gt + 0.1 * e.db : 0.7 * e.nwb + 0.3 * e.gt, sp = ' rowspan="' + n + '"'; return '<tr>' + (i ? '' : '<td class="c"' + sp + '>' + th(p.no) + '</td><td' + sp + '>' + E(x.name) + '</td><td' + sp + '>' + E(x.people) + '</td>') + '<td>' + (r ? (i ? '' : at(r) + '<br>') + th(e.min) + ' นาที' : at(null)) + '</td><td class="c">' + n2(e.nwb, 1) + '</td><td class="c">' + n2(e.db, 1) + '</td><td class="c">' + n2(e.gt, 1) + '</td><td class="c">' + (r ? n2(round2(w)) + (r.input.sun ? ' (out)' : ' (in)') : '') + '</td>' + (i ? '' : '<td class="c"' + sp + '>' + (r ? n2(r.calc.v1) : '') + '</td><td' + sp + '>' + E(x.work) + '</td><td class="c"' + sp + '>' + (r && r.input.kcal ? th(r.input.kcal) : '') + '</td><td class="c"' + sp + '>' + (r ? E(r.calc.level) : '') + '</td><td class="c"' + sp + '>' + res(r) + '</td><td' + sp + '>' + (r ? E(r.advice) : '') + '</td>') + '</tr>'; }).join(''); }).join('') + '</tbody></table>';
    h += notes(['SEG หมายถึง กลุ่มผู้ปฏิบัติงานที่สัมผัสความร้อนเหมือนกัน', 'ให้แนบแผนผังพื้นที่ที่ตรวจวัด ระบุจุดตั้งเครื่องมือและแหล่งกำเนิดความร้อน', 'กรณีลักษณะงานแตกต่างกัน ให้แสดงวิธีคำนวณภาระงานเป็นเอกสารแนบ', 'ใช้เกณฑ์ตามกฎกระทรวงฯ พ.ศ. ๒๕๕๙ หมวด ๑ ข้อ ๒: งานเบา ๓๔ งานปานกลาง ๓๒ งานหนัก ๓๐ องศาเซลเซียส', 'กรณีเกินเกณฑ์ ให้ระบุข้อเสนอแนะและวิธีการปรับปรุงแก้ไข']);
  } else {
    h += T('', [24, 18, 16, 22, 14, 6], H(['ชนิด/ประเภทเครื่องตรวจวัดระดับความดังเสียง', 'ยี่ห้อ/รุ่น', 'หมายเลขเครื่อง (Serial Number)', 'มาตรฐานเครื่อง', 'วัน/เดือน/ปี (ปรับเทียบความถูกต้อง)', 'หมายเหตุ']), '<tr><td>๑) ' + E(m.type || 'Sound Level Meter') + '</td><td>' + bm + '</td><td>' + esc(m.serial_no) + '</td><td>' + esc(m.standard) + '</td><td class="c">' + cal + '</td><td></td></tr>') + '<p>๓. อุปกรณ์ที่ใช้ปรับเทียบความถูกต้อง: ' + dot(E(m.calibrator)) + '</p><p>๔. ผลการตรวจวัดด้วยเครื่องวัดเสียง (Sound Level Meter)</p>';
    h += '<table class="b"><thead><tr><th width="5%">ลำดับ SEG</th><th width="13%">บริเวณที่ทำการตรวจวัด</th><th width="14%">ชื่อ – นามสกุลของลูกจ้างในแต่ละ SEG</th><th width="9%">ระยะเวลาการปฏิบัติงาน (ชั่วโมง)</th><th width="14%">พื้นที่ทำงาน</th><th width="8%">ความดังเสียง (dBA)</th><th width="8%">ระยะเวลาสัมผัส (ชั่วโมง)</th><th width="9%">TWA ๘ ชั่วโมง (dBA)</th><th width="8%">ผลการประเมิน</th><th width="12%">ข้อเสนอแนะและวิธีการปรับปรุงแก้ไข</th></tr></thead><tbody>' + pick('noise').map(function (p) { var r = L[p.id], x = s(p, r), g = r ? r.input.segs : [{}], sp = ' rowspan="' + g.length + '"'; return g.map(function (e, i) { return '<tr>' + (i ? '' : '<td class="c"' + sp + '>' + th(p.no) + '</td><td' + sp + '>' + E(x.name) + '</td><td' + sp + '>' + E(x.people) + '</td><td class="c"' + sp + '>' + (r ? th(r.calc.hr) : '') + '</td>') + '<td>' + E(e.place) + '</td><td class="c">' + n2(e.dba, 1) + '</td><td class="c">' + (r ? th(e.hr) : '') + '</td>' + (i ? '' : '<td class="c"' + sp + '>' + (r ? n2(r.calc.v1, 1) : '') + '</td><td class="c"' + sp + '>' + res(r) + '</td><td' + sp + '>' + (r ? E(r.advice) : '') + '</td>') + '</tr>'; }).join(''); }).join('') + '</tbody></table>';
    h += notes(['SEG หมายถึง กลุ่มผู้ปฏิบัติงานที่สัมผัสเสียงเหมือนกัน', 'ให้แนบแผนผังพื้นที่ที่ตรวจวัดเสียง', 'TWA ๘ ชั่วโมง คำนวณก่อนหักค่าการลดเสียงจากอุปกรณ์คุ้มครองความปลอดภัยส่วนบุคคล', 'ใช้เกณฑ์ตามประกาศกรมสวัสดิการและคุ้มครองแรงงาน ลงวันที่ ๑๓ ธันวาคม พ.ศ. ๒๕๖๐ ข้อ ๓', 'กรณีเกินเกณฑ์ ให้ระบุข้อเสนอแนะและวิธีการปรับปรุงแก้ไข']);
  }
  return cover + h + sign() + '</div>';
}
function round2(x) { return round(x, 2); }
var CSS = "body,.doc{font-family:'TH SarabunPSK','TH Sarabun New',Sarabun,sans-serif;font-size:16pt;line-height:1.12;color:#000}.doc p{margin:0}.doc .c{text-align:center}.doc .r{text-align:right}.doc .in{margin-left:24pt}.doc .dot{border-bottom:1px dotted #000}.doc table{border-collapse:collapse;width:100%}.doc .b{margin:4pt 0 6pt}.doc .b td,.doc .b th{border:1px solid #000;padding:1pt 4pt;vertical-align:middle;font-size:15pt}.doc .b th{font-weight:normal;text-align:center}.doc .b thead{display:table-header-group}.doc tr{page-break-inside:avoid}.doc .sg{margin-top:22pt}.doc .sg td{text-align:center;width:50%;vertical-align:top}.doc .sg tr{page-break-inside:avoid}.doc .nt{font-size:14pt}.doc .brk{page-break-before:always}";
g.SafCore = { KINDS: KINDS, calc: calc, grid: grid, ring: ring, num: num, round: round, needText: needText, ADV: ADV, esc: esc, th: th, dateTh: dateTh, bkk: bkk, latest: latest, report: report, CSS: CSS, HEAT: HEAT };
if (typeof module !== 'undefined') module.exports = g.SafCore;
})(typeof window !== 'undefined' ? window : globalThis);
