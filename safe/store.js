/* ที่เก็บข้อมูล: DemoStore = ทดลองในเครื่องนี้ · RestStore = Supabase จริง */
(function (g) {
'use strict';
var C = g.SafCore;
function mem(k, v) { try { if (v === undefined) return g.localStorage.getItem(k); if (v === null) g.localStorage.removeItem(k); else g.localStorage.setItem(k, v); } catch (e) { return null; } return null; }
function clone(x) { return JSON.parse(JSON.stringify(x)); }

function DemoStore(seed) {
  var KEY = 'saf-demo-2', db = null;
  var NEWM = [['แสง', 'Lux Light Meter', 'UT383'], ['เสียง', 'Sound Level Meter', 'UT353']].map(function (x, i) { return { id: i + 2, topic: x[0], type: x[1], brand: 'UNI-T', model: x[2], serial_no: '', standard: '', received_on: '2026-09-15', calibrated_on: null, cal_due_on: '2028-09-15', cert_url: '', calibrator: '', active: true }; });
  try { db = JSON.parse(mem(KEY) || 'null'); } catch (e) { db = null; }
  if (!db) db = first();
  NEWM.forEach(function (m) { var o = by(db.meters, m.id); if (o && o.model === m.model && !o.received_on && !o.calibrated_on && !o.cal_due_on) { o.received_on = m.received_on; o.cal_due_on = m.cal_due_on; } if (db.meters.some(function (x) { return x.id === m.id || x.model === m.model; })) return; db.meters.push(clone(m)); db.rounds.forEach(function (r) { if (r.topic === m.topic && r.status !== 'ปิดรอบ' && !r.meter_id) r.meter_id = m.id; }); });
  // ข้อมูลทดลองที่ค้างในเครื่อง: ใช้จุดความร้อน/เสียงชุดจริง โดยไม่ลบผลที่ลงไว้
  seed.points.forEach(function (p) { if (p.kind !== 'heat' && p.kind !== 'noise') return; var o = by(db.points, p.id); if (!o) db.points.push(clone(p)); else if (String(o.note).indexOf('รอยืนยัน') === 0) Object.keys(p).forEach(function (k) { o[k] = clone(p[k]); }); });
  function first() {
    var d = { points: clone(seed.points), meters: [{ id: 1, topic: 'แสง', type: 'Lux Light Meter', brand: 'FLUKE', model: '941', serial_no: '', standard: 'JIS C 1609:1993 Class A และ CNS 5119 Class A', active: false }].concat(clone(NEWM)), rounds: [], results: [], fixes: [], seq: 1000 };
    [['แสง', 'ปี 2568', 2568, '2025-05-13', '2025-05-13', 1, 'ปิดรอบ'], ['แสง', 'ปี 2569', 2570, '2026-12-30', null, 2, 'กำลังวัด'], ['ความร้อน', 'ปี 2570', 2570, '2027-04-01', null, null, 'กำลังวัด'], ['เสียง', 'ปี 2570', 2570, '2027-04-01', null, 3, 'กำลังวัด']].forEach(function (x, i) {
      var lt = x[0] === 'แสง'; d.rounds.push({ id: i + 1, topic: x[0], title: x[1], fiscal_year: x[2], start_on: x[3], end_on: x[4], meter_id: x[5], status: x[6], zero_value: null, measurer_type: 'ม.9/ม.11', measurer_name: lt ? seed.me : '', measurer_reg_no: '', measurer_reg_period: lt ? '13 กันยายน 2565 เป็นต้นไป' : '', employer_name: seed.emp, reg_url: '', plan_url: '', photo_url: '', report_url: '', report_sent_on: null });
    });
    var n = 0; d.points.forEach(function (p) { if (seed.r68[p.id]) { n++; var i = { method: 'rep', points: seed.r68[p.id] }, c = C.calc(p, i); d.results.push({ id: n, round_id: 1, point_id: p.id, attempt: 1, measured_at: '2025-05-13T06:00:00Z', input: i, calc: c, result: c.ok ? 'ผ่าน' : 'ไม่ผ่าน', advice: C.ADV[c.why] || '', snap: clone(p), by_name: '', version: 1, note: '' }); if (!c.ok) d.fixes.push({ id: n, result_id: n, cause: '', action: C.ADV[c.why], owner_name: '', due_on: null, fixed_on: null, status: 'รอวัดซ้ำ', note: 'แจ้ง 25 ธ.ค. 2569 ว่าแก้ไขไปส่วนใหญ่แล้ว ยังไม่ได้วัดหลังแก้ไข' }); } });
    return d;
  }
  function save() { mem(KEY, JSON.stringify(db)); }
  function by(a, id) { return a.filter(function (x) { return x.id === id; })[0]; }
  function ok(x) { return Promise.resolve(clone(x)); }
  return {
    demo: true,
    session: function () { return ok({ name: 'ผู้ทดลองใช้', role: 'admin' }); },
    logout: function () { return ok(null); },
    reset: function () { db = first(); save(); return ok(null); },
    load: function () { return ok(db); },
    saveResult: function (r) {
      var p = by(db.points, r.point_id), rd = by(db.rounds, r.round_id), old = r.id ? by(db.results, r.id) : null;
      if (rd.status === 'ปิดรอบ') return Promise.reject(new Error('รอบนี้ปิดแล้ว แก้ผลไม่ได้'));
      var c = C.calc(p, r.input, old && old.snap); if (c.err) return Promise.reject(new Error(c.err));
      var o = old || { id: ++db.seq, round_id: r.round_id, point_id: r.point_id, attempt: r.attempt, snap: clone(p), version: 0, by_name: 'ผู้ทดลองใช้' };
      o.input = clone(r.input); o.calc = c; o.measured_at = r.measured_at; o.note = r.note || ''; o.result = c.ok ? 'ผ่าน' : 'ไม่ผ่าน'; o.advice = C.ADV[c.why] || ''; o.version++;
      if (!old) db.results.push(o);
      if (c.ok) { db.fixes = db.fixes.filter(function (f) { return !(f.result_id === o.id && !f.cause && !f.owner_name); }); db.fixes.forEach(function (f) { var x = by(db.results, f.result_id); if (x.point_id === o.point_id && x.measured_at <= o.measured_at) f.status = 'ผ่านแล้ว'; }); }
      else { var f = db.fixes.filter(function (y) { return y.result_id === o.id; })[0]; if (!f) db.fixes.push({ id: ++db.seq, result_id: o.id, cause: '', action: o.advice, owner_name: '', due_on: null, fixed_on: null, status: 'รอดำเนินการ', note: '' }); else if (f.status === 'ผ่านแล้ว') f.status = 'รอดำเนินการ'; }
      save(); return ok(o);
    },
    removeResult: function (r) { db.results = db.results.filter(function (x) { return x.id !== r.id; }); db.fixes = db.fixes.filter(function (f) { return f.result_id !== r.id; }); save(); return ok(null); },
    savePoint: function (id, v) { var p = id ? by(db.points, id) : null, t = (C.TYPES[v.kind] || []).filter(function (x) { return x[0] === v.type; })[0]; if (!p) { var n = Math.max.apply(null, [0].concat(db.points.filter(function (x) { return x.kind === v.kind; }).map(function (x) { return x.no; }))) + 1; p = { id: { light_area: 'RM-X-', light_spot: 'SP-', heat: 'HT-', noise: 'NS-' }[v.kind] + ('00' + n).slice(-3), kind: v.kind, no: n, active: true, note: '', added_by: 'demo', std1: v.kind === 'noise' ? 85 : null, std2: null, rep_n: null }; db.points.push(p); } ['bld', 'flr', 'name', 'position', 'people', 'work', 'place'].forEach(function (k) { p[k] = v[k] || ''; }); p.width_m = v.w; p.depth_m = v.d; if (t) { p.std1 = t[2]; p.std2 = t[3] || null; } save(); return ok(p.id); },
    removePoint: function (id) { by(db.points, id).active = false; save(); return ok('hidden'); },
    updateFix: function (id, v) { var f = by(db.fixes, id); Object.keys(v).forEach(function (k) { f[k] = v[k]; }); save(); return ok(f); },
    evidence: { add: function (r) { if (!db.evidence) db.evidence = []; var o = clone(r); o.id = ++db.seq; o.by_name = 'ผู้ทดลองใช้'; o.by_email = ''; o.created_at = new Date().toISOString(); if (o.kind === 'image' || o.kind === 'pdf') o.path = 'demo'; db.evidence.push(o); save(); return ok(o); }, open: function (r) { return ok(r.url || r.thumb); }, remove: function (r) { db.evidence = db.evidence.filter(function (x) { return x.id !== r.id; }); save(); return ok(null); } },
    setSize: function (id, w, d) { var p = by(db.points, id); p.width_m = w; p.depth_m = d; save(); return ok(p); },
    upsert: function (t, row, isNew) { if (isNew) { if (t !== 'points') row.id = ++db.seq; db[t].push(clone(row)); } else { var x = by(db[t], row.id); Object.keys(row).forEach(function (k) { x[k] = row[k]; }); } save(); return ok(row); },
    publicRoom: function (id) { var p = by(db.points, id); if (!p || p.kind !== 'light_area') return ok(null); var L = db.results.filter(function (r) { return r.point_id === id && by(db.rounds, r.round_id).status === 'ปิดรอบ'; }).sort(function (a, b) { return a.measured_at < b.measured_at ? 1 : -1; })[0]; return ok({ bld: p.bld, flr: p.flr, name: p.name, std1: p.std1, std2: p.std2, last: L ? { date: L.measured_at.slice(0, 10), v1: L.calc.v1, v2: L.calc.v2, result: L.result } : null }); }
  };
}

function RestStore(cfg) {
  var who = null, S = null; try { S = JSON.parse(g.sessionStorage.getItem('saf-s') || 'null'); } catch (e) { S = null; }
  function keep(x) { S = x; try { if (x) g.sessionStorage.setItem('saf-s', JSON.stringify(x)); else g.sessionStorage.removeItem('saf-s'); } catch (e) { /* ไม่มีที่เก็บ ใช้ในหน่วยความจำ */ } }
  function msg(t) { t = String(t || ''); if (/Invalid login/i.test(t)) return 'อีเมลหรือรหัสผ่านไม่ถูกต้อง'; if (/row-level security/i.test(t)) return 'บัญชีนี้ไม่มีสิทธิ์ทำรายการนี้'; if (/Could not find the|schema cache/i.test(t)) return 'ฐานข้อมูลยังเป็นรุ่นเก่า ผู้ดูแลต้องติดตั้งรุ่นใหม่ใน Supabase ก่อน'; if (/duplicate key/i.test(t)) return 'มีผู้อื่นบันทึกรายการนี้ก่อนแล้ว กรุณาโหลดใหม่'; if (/foreign key/i.test(t)) return 'ลบไม่ได้ เพราะมีข้อมูลอื่นใช้อยู่'; if (/different from the old/i.test(t)) return 'รหัสใหม่ต้องไม่ซ้ำรหัสเดิม'; return t || 'เกิดข้อผิดพลาด'; }
  function raw(method, path, body, headers) {
    var h = { apikey: cfg.key }; if (body !== undefined) h['Content-Type'] = 'application/json'; if (S) h.Authorization = 'Bearer ' + S.access_token; Object.keys(headers || {}).forEach(function (k) { h[k] = headers[k]; });
    return fetch(cfg.url + path, { method: method, headers: h, body: body === undefined ? undefined : body instanceof g.Blob ? body : JSON.stringify(body) }).catch(function () { throw new Error('เชื่อมต่อไม่ได้ ตรวจสัญญาณอินเทอร์เน็ต ค่าที่กรอกยังอยู่ในเครื่องนี้'); });
  }
  function out(r) { return r.text().then(function (t) { var j = null; try { j = t ? JSON.parse(t) : null; } catch (e) { j = null; } if (!r.ok) { var e2 = new Error(msg(j && (j.message || j.msg || j.error_description || j.error))); e2.status = r.status; throw e2; } return j; }); }
  // Storage แจ้งโทเคนหมดอายุด้วยรหัสอื่นที่ไม่ใช่ 401 จึงต่ออายุก่อนเรียก
  function fresh() { var x = 0; try { x = JSON.parse(g.atob(S.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).exp; } catch (q) { x = 0; } if (!S || !S.refresh_token || x * 1000 > Date.now() + 60000) return Promise.resolve(); return raw('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: S.refresh_token }, { Authorization: 'Bearer ' + cfg.key }).then(function (r) { if (!r.ok) { keep(null); throw new Error('หมดเวลาใช้งาน กรุณาเข้าสู่ระบบใหม่'); } return r.json(); }).then(keep); }
  var BK = '/storage/v1/object/';
  function call(m, p, b, h) { return raw(m, p, b, h).then(function (r) { if (r.status === 401 && S && S.refresh_token) { return raw('POST', '/auth/v1/token?grant_type=refresh_token', { refresh_token: S.refresh_token }, { Authorization: 'Bearer ' + cfg.key }).then(function (q) { if (!q.ok) { keep(null); throw new Error('หมดเวลาใช้งาน กรุณาเข้าสู่ระบบใหม่'); } return q.json(); }).then(function (n) { keep(n); return raw(m, p, b, h); }); } return r; }).then(out); }
  function all(t, order) { var a = []; function page() { return call('GET', '/rest/v1/' + t + '?select=*&order=' + order + '&limit=1000&offset=' + a.length).then(function (x) { a = a.concat(x); return x.length === 1000 ? page() : a; }); } return page(); }
  var RET = { Prefer: 'return=representation' };
  function one(x) { if (!x || !x.length) throw new Error('ไม่มีสิทธิ์แก้รายการนี้ หรือรายการถูกลบแล้ว'); return x[0]; }
  function strip(r) { var o = clone(r); ['report_due_on', 'updated_at', 'updated_by'].forEach(function (k) { delete o[k]; }); return o; }
  return {
    demo: false,
    session: function () { return S ? call('POST', '/rest/v1/rpc/saf_me', {}).catch(function (x) { if (x.status !== 404) throw x; return call('POST', '/rest/v1/rpc/chk_me', {}); }).then(function (m) { who = m; return m; }) : Promise.resolve(null); },
    login: function (e, p) { return raw('POST', '/auth/v1/token?grant_type=password', { email: e, password: p }, { Authorization: 'Bearer ' + cfg.key }).then(out).then(function (s) { keep(s); }); },
    recover: function (e) { return raw('POST', '/auth/v1/recover', { email: e }, { Authorization: 'Bearer ' + cfg.key }).then(out); },
    setPassword: function (p) { return call('PUT', '/auth/v1/user', { password: p }); },
    logout: function () { return call('POST', '/auth/v1/logout', {}).catch(function () { return null; }).then(function () { keep(null); }); },
    load: function () { if (who && who.role === 'reader') return call('POST', '/rest/v1/rpc/saf_reader_data', {}); return Promise.all([all('saf_points', 'kind,no'), all('saf_meters', 'id'), all('saf_rounds', 'id'), all('saf_results', 'id'), all('saf_fixes', 'id'), all('saf_evidence', 'id').catch(function (x) { if (x.status !== 404) throw x; return null; })]).then(function (a) { return { points: a[0], meters: a[1], rounds: a[2], results: a[3], fixes: a[4], evidence: a[5], noEv: !a[5] }; }); },
    evidence: {
      add: function (r, blob) {
        var o = clone(r); if (blob) { var a = new Uint8Array(16); g.crypto.getRandomValues(a); o.path = (r.round_id ? 'r' + r.round_id : 'doc') + '/' + [].map.call(a, function (x) { return ('0' + x.toString(16)).slice(-2); }).join('') + (r.kind === 'pdf' ? '.pdf' : '.jpg'); }
        return call('POST', '/rest/v1/saf_evidence', o, RET).then(one).then(function (row) {
          if (!blob) return row;
          return fresh().then(function () { return call('POST', BK + 'saf-evidence/' + o.path, blob, { 'Content-Type': r.kind === 'pdf' ? 'application/pdf' : 'image/jpeg' }); }).then(function () { return row; }, function (x) { return call('DELETE', '/rest/v1/saf_evidence?id=eq.' + row.id).catch(function () { return null; }).then(function () { throw x; }); });
        });
      },
      open: function (r, dl) { if (r.kind === 'link') return Promise.resolve(r.url); return fresh().then(function () { return call('POST', BK + 'sign/saf-evidence/' + r.path, { expiresIn: 300 }); }).then(function (x) { return cfg.url + '/storage/v1' + x.signedURL + (dl ? '&download=' + encodeURIComponent(dl) : ''); }); },
      remove: function (r) { return fresh().then(function () { return r.path ? call('DELETE', BK + 'saf-evidence/' + r.path).catch(function (x) { if (!/not.?found/i.test(x.message)) throw x; }) : null; }).then(function () { return call('DELETE', '/rest/v1/saf_evidence?id=eq.' + r.id, undefined, RET).then(one); }); }
    },
    saveResult: function (r) { var b = { input: r.input, measured_at: r.measured_at, note: r.note || '' }; if (r.id) { b.version = r.version + 1; return call('PATCH', '/rest/v1/saf_results?id=eq.' + r.id, b, RET).then(one); } b.round_id = r.round_id; b.point_id = r.point_id; b.attempt = r.attempt; return call('POST', '/rest/v1/saf_results', b, RET).then(one); },
    removeResult: function (r) { return call('DELETE', '/rest/v1/saf_results?id=eq.' + r.id, undefined, RET).then(one); },
    savePoint: function (id, v) { return call('POST', '/rest/v1/rpc/saf_save_point', { p_id: id, p: v }); },
    removePoint: function (id) { return call('POST', '/rest/v1/rpc/saf_remove_point', { p_id: id }); },
    updateFix: function (id, v) { return call('PATCH', '/rest/v1/saf_fixes?id=eq.' + id, v, RET).then(one); },
    setSize: function (id, w, d) { return call('POST', '/rest/v1/rpc/saf_set_size', { p_id: id, p_w: w, p_d: d }); },
    upsert: function (t, row, isNew) { var o = strip(row); if (isNew) { if (t !== 'points') delete o.id; return call('POST', '/rest/v1/saf_' + t, o, RET).then(one); } var id = o.id; delete o.id; return call('PATCH', '/rest/v1/saf_' + t + '?id=eq.' + encodeURIComponent(id), o, RET).then(one); },
    publicRoom: function (id) { return raw('POST', '/rest/v1/rpc/saf_public', { p_id: id }).then(out); }
  };
}
g.SafStore = { DemoStore: DemoStore, RestStore: RestStore, mem: mem };
})(window);
