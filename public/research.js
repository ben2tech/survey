/* หน้าสถิติเพื่อการวิจัย: คำนวณฝั่งเบราว์เซอร์จากข้อมูลรอบที่เลือก (ใช้ตัวช่วยจาก admin.html) */
const R = {rows: [], qs: [], ready: false};
const MEAN = a => a.reduce((x, y) => x + y, 0) / a.length;
const SDV = a => { if (a.length < 2) return NaN; const m = MEAN(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); };
const MEDN = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n % 2 ? b[(n - 1) / 2] : (b[n / 2 - 1] + b[n / 2]) / 2; };
const n2 = (v, d = 2) => v == null || !isFinite(v) ? "-" : v.toFixed(d);
const pfmt = p => p == null || !isFinite(p) ? "-" : p < 0.001 ? "<.001" : p.toFixed(3).replace(/^0/, "");
const PAL = ["#1D4ED8", "#F59E0B", "#10B981", "#8B5CF6", "#EF4444", "#06B6D4", "#84CC16", "#EC4899"];

/* --- การแจกแจง t / F ผ่าน incomplete beta (Numerical Recipes) --- */
function lgam(x) { const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5]; let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const k of c) s += k / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
function betacf(a, b, x) { const T = 1e-30; let c = 1, d = 1 - (a + b) * x / (a + 1); if (Math.abs(d) < T) d = T; d = 1 / d; let h = d;
  for (let m = 1; m <= 300; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((a + m2 - 1) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < T) d = T; c = 1 + aa / c; if (Math.abs(c) < T) c = T; d = 1 / d; h *= d * c;
    aa = -(a + m) * (a + b + m) * x / ((a + m2) * (a + m2 + 1)); d = 1 + aa * d; if (Math.abs(d) < T) d = T; c = 1 + aa / c; if (Math.abs(c) < T) c = T; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-12) break; } return h; }
function ibeta(x, a, b) { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(lgam(a + b) - lgam(a) - lgam(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; }
const pT = (t, df) => ibeta(df / (df + t * t), df / 2, 0.5);
const pF = (F, d1, d2) => ibeta(d2 / (d2 + d1 * F), d2 / 2, d1 / 2);

/* --- ความเชื่อมั่น Cronbach's alpha (เฉพาะผู้ที่ตอบครบทุกข้อในกลุ่มข้อนั้น) --- */
function alpha(rows, ids) {   // เลือกกลุ่มผู้ตอบที่ตอบชุดข้อเดียวกันครบมากที่สุด (กันกรณีต่างกลุ่มตอบคนละชุดข้อ)
  const sig = {};
  rows.forEach(r => { const a = ids.filter(i => r.a[i] >= 1); if (a.length >= 2) (sig[a.join(",")] = sig[a.join(",")] || []).push(r); });
  const best = Object.entries(sig).sort((x, y) => y[1].length - x[1].length)[0];
  if (!best || best[1].length < 3) return null;
  const use = best[0].split(",").map(Number), M = best[1].map(r => use.map(i => r.a[i]));
  const k = use.length, vi = use.map((_, j) => { const c = M.map(v => v[j]), m = MEAN(c); return c.reduce((s, x) => s + (x - m) ** 2, 0) / (c.length - 1); });
  const t = M.map(v => v.reduce((x, y) => x + y, 0)), mt = MEAN(t), vt = t.reduce((s, x) => s + (x - mt) ** 2, 0) / (t.length - 1);
  return vt > 0 ? {a: k / (k - 1) * (1 - vi.reduce((x, y) => x + y, 0) / vt), n: M.length, k} : null;
}
const alphaTxt = o => o == null ? "-" : o.a.toFixed(2) + (o.a >= .9 ? " (ดีมาก)" : o.a >= .8 ? " (ดี)" : o.a >= .7 ? " (ยอมรับได้)" : " (ต่ำ)") + ` · ${o.k} ข้อ, n=${o.n}`;

/* --- สถิติเปรียบเทียบกลุ่ม --- */
function compare(groups) {   // groups: {ชื่อ: [คะแนน]}
  const g = Object.entries(groups).filter(([, v]) => v.length >= 2); if (g.length < 2) return null;
  if (g.length === 2) {
    const [[, a], [, b]] = g, ma = MEAN(a), mb = MEAN(b), va = SDV(a) ** 2, vb = SDV(b) ** 2, se = Math.sqrt(va / a.length + vb / b.length);
    if (!se) return null; const t = (ma - mb) / se, df = (va / a.length + vb / b.length) ** 2 / ((va / a.length) ** 2 / (a.length - 1) + (vb / b.length) ** 2 / (b.length - 1));
    const sp = Math.sqrt(((a.length - 1) * va + (b.length - 1) * vb) / (a.length + b.length - 2));
    return {test: "Welch t", stat: t, df: df.toFixed(1), p: pT(t, df), eff: sp ? (ma - mb) / sp : NaN, effName: "Cohen's d"};
  }
  const all = g.flatMap(x => x[1]), gm = MEAN(all), N = all.length, k = g.length;
  const ssb = g.reduce((s, [, v]) => s + v.length * (MEAN(v) - gm) ** 2, 0), ssw = g.reduce((s, [, v]) => s + v.reduce((q, x) => q + (x - MEAN(v)) ** 2, 0), 0);
  if (!ssw) return null; const F = (ssb / (k - 1)) / (ssw / (N - k));
  return {test: "ANOVA F", stat: F, df: (k - 1) + ", " + (N - k), p: pF(F, k - 1, N - k), eff: ssb / (ssb + ssw), effName: "η²"};
}

/* --- กราฟ SVG --- */
function hbar(items, {max = 5, label = 250} = {}) {   // items: [{label, val, sd}]
  const W = 760, rh = 24, H = items.length * rh + 28, pw = W - label - 60, x = v => label + (v / max) * pw;
  let o = `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;font:12px system-ui,sans-serif">`;
  for (let t = 0; t <= max; t++) o += `<line x1="${x(t)}" x2="${x(t)}" y1="0" y2="${H - 20}" stroke="#d6def0"/><text x="${x(t)}" y="${H - 6}" text-anchor="middle" fill="#64748b">${t}</text>`;
  items.forEach((it, i) => { const y = i * rh + 4, v = it.val;
    o += `<text x="${label - 6}" y="${y + 14}" text-anchor="end" fill="#0B1F4D">${esc(String(it.label).slice(0, 38))}</text>`;
    if (isFinite(v)) { o += `<rect x="${x(0)}" y="${y}" width="${Math.max(0, x(v) - x(0))}" height="16" rx="3" fill="#1D4ED8"/>`;
      if (isFinite(it.sd)) o += `<line x1="${x(Math.max(0, v - it.sd))}" x2="${x(Math.min(max, v + it.sd))}" y1="${y + 8}" y2="${y + 8}" stroke="#F59E0B" stroke-width="3"/>`;
      o += `<text x="${x(Math.min(max, v + (isFinite(it.sd) ? it.sd : 0))) + 6}" y="${y + 13}" fill="#0B1F4D">${v.toFixed(2)}</text>`; } });
  return o + `</svg>`;
}
function gbar(cats, groups, val) {   // กราฟแท่งจัดกลุ่ม: ด้าน × กลุ่ม
  const W = 760, H = 300, L = 36, B = 80, pw = W - L - 10, ph = H - B - 14, cw = pw / Math.max(1, cats.length), bw = Math.min(26, (cw - 10) / Math.max(1, groups.length));
  let o = `<svg viewBox="0 0 ${W} ${H + 20}" style="width:100%;height:auto;font:12px system-ui,sans-serif">`;
  for (let t = 0; t <= 5; t++) { const y = 14 + ph - (t / 5) * ph; o += `<line x1="${L}" x2="${W - 10}" y1="${y}" y2="${y}" stroke="#d6def0"/><text x="${L - 6}" y="${y + 4}" text-anchor="end" fill="#64748b">${t}</text>`; }
  cats.forEach((c, i) => { const cx = L + i * cw + cw / 2;
    groups.forEach((g, j) => { const v = val(c, g); if (!isFinite(v)) return; const h = (v / 5) * ph, x = cx - (groups.length * bw) / 2 + j * bw;
      o += `<rect x="${x}" y="${14 + ph - h}" width="${bw - 2}" height="${h}" fill="${PAL[j % PAL.length]}"><title>${esc(g)}: ${v.toFixed(2)}</title></rect>`; });
    o += `<text transform="translate(${cx},${14 + ph + 14}) rotate(28)" fill="#0B1F4D">${esc(String(c).slice(0, 24))}</text>`; });
  groups.forEach((g, j) => { o += `<rect x="${L + j * 150}" y="${H + 2}" width="12" height="12" fill="${PAL[j % PAL.length]}"/><text x="${L + j * 150 + 17}" y="${H + 12}" fill="#0B1F4D">${esc(String(g).slice(0, 18))}</text>`; });
  return o + `</svg>`;
}
function hist(vals) {
  const bins = Array(8).fill(0); vals.forEach(v => { bins[Math.min(7, Math.max(0, Math.floor((v - 1) / 0.5)))]++; });
  const mx = Math.max(1, ...bins), W = 760, H = 200, bw = (W - 50) / 8;
  let o = `<svg viewBox="0 0 ${W} ${H + 30}" style="width:100%;height:auto;font:12px system-ui,sans-serif">`;
  bins.forEach((n, i) => { const h = n / mx * (H - 30), x = 40 + i * bw; o += `<rect x="${x + 4}" y="${H - h}" width="${bw - 8}" height="${h}" fill="#1D4ED8"/><text x="${x + bw / 2}" y="${H - h - 4}" text-anchor="middle" fill="#0B1F4D">${n}</text><text x="${x + bw / 2}" y="${H + 16}" text-anchor="middle" fill="#64748b">${(1 + i * .5).toFixed(1)}–${(i === 7 ? 5 : 1.49 + i * .5).toFixed(2).replace(/0$/, "")}</text>`; });
  return o + `</svg>`;
}
const stack = d => { const t = d.reduce((a, b) => a + b, 0) || 1; return `<div style="display:flex;height:14px;min-width:150px;border-radius:5px;overflow:hidden;background:#e2e8f0">${d.map((n, i) => `<div title="${i + 1}: ${n} (${(n / t * 100).toFixed(0)}%)" style="width:${n / t * 100}%;background:${COL[i]}"></div>`).join("")}</div>`; };

/* --- ส่วนหลัก --- */
const statusQ = () => R.qs.find(q => q.qtype === "single" && /สถานะผู้ตอบ/.test(q.text));
const statusOf = r => { const q = statusQ(); let v = q ? r.a[q.id] : null; if (v == null) return "ไม่ระบุ"; v = String(v); const o = (q.options || []).find(o => o.startsWith("*") && v.startsWith(o.slice(1) + ": ")); return o ? o.slice(1) + " (ระบุเอง)" : v; };
const FACT = {role: ["กลุ่มผู้ตอบ", r => gname(r.role)], grade: ["ชั้น", r => r.grade ? "ม." + r.grade : "ไม่ระบุ"], plan: ["สาย/แผนการเรียน", r => r.plan_name || "ไม่ระบุ"], gender: ["เพศ", r => r.gender || "ไม่ระบุ"], status: ["สถานะผู้ตอบ (ครู/ผู้บริหาร/กรรมการ ฯลฯ)", statusOf], code: ["กลุ่มย่อย (รหัสเข้าร่วม)", r => r.code_label || "ไม่ระบุ"]};
let RES_OUT = {};
async function loadRes() {
  const box = $("#resbody");
  if (!R.ready) {
    box.innerHTML = `<div class="card"><h2>สถิติเพื่อการวิจัย</h2><p class="mu">คำนวณจากข้อมูลรอบที่เลือกด้านบน · ข้อแบบ "ระดับ 1–5" (ไม่นับ "ไม่ทราบ") · เลือกกรองกลุ่มตัวอย่างและปัจจัยที่ต้องการเปรียบเทียบได้</p>
      <div class="bar"><select id="rf-g"></select><select id="rf-gr"><option value="">ทุกชั้น</option>${[1, 2, 3, 4, 5, 6].map(n => `<option value="${n}">ม.${n}</option>`).join("")}</select><select id="rf-p"></select><select id="rf-st"></select><select id="rf-sub"></select><select id="rf-q"></select><select id="rf-qv"></select><select id="rf-s"><option value="">ทุกเพศ</option><option>ชาย</option><option>หญิง</option></select>
      <b>เปรียบเทียบตาม:</b><select id="rf-f">${Object.entries(FACT).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join("")}</select>
      <button id="rf-go">คำนวณ</button><button class="sec" id="rf-print">พิมพ์รายงาน</button></div>
      <div class="bar"><button class="sec" id="rx-item">ตารางรายข้อ (CSV)</button><button class="sec" id="rx-cat">ตารางรายด้าน (CSV)</button><button class="sec" id="rx-cmp">ตารางเปรียบเทียบ (CSV)</button></div></div>
      <div id="rbody"></div>`;
    ["#rf-g", "#rf-gr", "#rf-p", "#rf-s", "#rf-st", "#rf-sub", "#rf-qv", "#rf-f"].forEach(s => $(s).onchange = renderRes);
    $("#rf-q").onchange = () => { fillQV(); renderRes(); };
    $("#rf-go").onclick = loadRes; $("#rf-print").onclick = () => print();
    $("#rx-item").onclick = () => dlRows("research-items.csv", RES_OUT.items || []); $("#rx-cat").onclick = () => dlRows("research-categories.csv", RES_OUT.cats || []); $("#rx-cmp").onclick = () => dlRows("research-compare.csv", RES_OUT.cmp || []);
    R.ready = true;
  }
  $("#rbody").innerHTML = `<div class="card"><p class="mu">กำลังโหลดข้อมูล...</p></div>`;
  if (!GROUPS.length) await loadGroups();
  const [q, r] = await Promise.all([api("questions"), api("responses", {round: $("#rid").value})]);
  R.qs = q.questions.filter(x => x.active); R.rn = $("#rid").selectedOptions[0].text.replace(" (ปัจจุบัน)", "").replace(" (ปิด)", "");
  R.rows = r.rows.map(x => { let a = {}; try { a = JSON.parse(x.answers); } catch {} return {...x, a}; });
  const kg = $("#rf-g").value, kp = $("#rf-p").value;
  $("#rf-g").innerHTML = `<option value="">ทุกกลุ่มผู้ตอบ</option>` + GROUPS.map(g => `<option value="${esc(g.gkey)}">${esc(g.name)}</option>`).join("");
  const uniq = a => [...new Set(a)];
  $("#rf-p").innerHTML = `<option value="">ทุกสาย</option>` + uniq([...(typeof PLANS !== "undefined" ? PLANS : []).map(p => p.name), ...R.rows.map(x => x.plan_name)].filter(Boolean)).sort(cmpTh).map(x => `<option>${esc(x)}</option>`).join("");
  const kst = $("#rf-st").value, kq = $("#rf-q").value, kqv = $("#rf-qv").value;
  const sq = statusQ(), stOpts = sq ? (sq.options || []).map(o => o.startsWith("*") ? o.slice(1) + " (ระบุเอง)" : o) : [];
  $("#rf-st").innerHTML = `<option value="">ทุกสถานะ (ครู/ผู้บริหาร/กรรมการ ฯลฯ)</option>` + uniq([...stOpts, ...R.rows.filter(x => x.role !== "student" && x.role !== "parent").map(statusOf).filter(x => x !== "ไม่ระบุ")]).map(x => `<option>${esc(x)}</option>`).join("");
  const bq = subQ(), ksub = $("#rf-sub").value;
  $("#rf-sub").innerHTML = `<option value="">ทุกกลุ่มสาระฯ ที่สอน</option>` + (bq ? uniq([...(bq.options || []).filter(o => !o.startsWith("*")), "ผู้บริหาร", "กรรมการสถานศึกษา"]).map(o => `<option>${esc(o)}</option>`).join("") : "");
  $("#rf-sub").style.display = bq ? "" : "none"; $("#rf-sub").value = ksub;
  $("#rf-q").innerHTML = `<option value="">กรองตามคำถามอื่น (ไม่เลือก)</option>` + R.qs.filter(q => (q.qtype === "single" || q.qtype === "multi") && !(sq && q.id === sq.id) && !(bq && q.id === bq.id)).map(q => `<option value="${q.id}">#${q.id} ${esc(q.text.length > 40 ? q.text.slice(0, 40) + "..." : q.text)}</option>`).join("");
  $("#rf-q").value = kq; fillQV(); $("#rf-qv").value = kqv;
  $("#rf-g").value = kg; $("#rf-p").value = kp; $("#rf-st").value = kst; renderRes();
}
const subQ = () => R.qs.find(q => q.qtype === "multi" && /^กลุ่มสาระการเรียนรู้ที่สอน/.test(q.text));
const optLabel = o => o.startsWith("*") ? o.slice(1) : o;
function fillQV() {
  const q = R.qs.find(x => String(x.id) === $("#rf-q").value);
  $("#rf-qv").style.display = q ? "" : "none";
  $("#rf-qv").innerHTML = q ? `<option value="">ทุกตัวเลือก</option>` + (q.options || []).map(o => `<option value="${esc(optLabel(o))}">${esc(optLabel(o))}</option>`).join("") : "";
}
const hasAns = (r, qid, opt) => { const v = r.a[qid]; if (v == null) return false; return (Array.isArray(v) ? v : [v]).some(x => { x = String(x); return x === opt || x.startsWith(opt + ": "); }); };
function renderRes() {
  const fg = $("#rf-g").value, fgr = $("#rf-gr").value, fp = $("#rf-p").value, fs = $("#rf-s").value, fst = $("#rf-st").value, fk = $("#rf-f").value, fsub = $("#rf-sub").value, fq = $("#rf-q").value, fqv = $("#rf-qv").value;
  const rows = R.rows.filter(r => (!fg || r.role === fg) && (!fgr || String(r.grade) === fgr) && (!fp || r.plan_name === fp) && (!fs || r.gender === fs) && (!fst || statusOf(r) === fst) && (!fsub || !subQ() || hasAns(r, subQ().id, fsub)) && (!fq || !fqv || hasAns(r, fq, fqv)));
  const sc = R.qs.filter(q => q.qtype === "scale"), top = id => { const c = CATS.find(x => x.id === id); return c ? (c.parent_id || c.id) : 0; };
  const cn = id => (CATS.find(x => x.id === id) || {}).name || "ไม่ระบุด้าน";
  const out = {items: [["รหัส", "ด้าน", "ข้อความ", "N", "Mean", "SD", "Median", "Min", "Max", "% ระดับ 4-5", "ระดับ", "n1", "n2", "n3", "n4", "n5"]], cats: [["ด้าน", "จำนวนข้อ", "N", "Mean", "SD", "Median", "Min", "Max", "ระดับ", "Cronbach alpha", "ข้อ/จำนวนที่ใช้คำนวณ α"]], cmp: []};
  if (!rows.length) { $("#rbody").innerHTML = `<div class="card"><p class="mu">ไม่มีข้อมูลตามเงื่อนไขที่เลือก</p></div>`; RES_OUT = out; return; }

  /* 1) กลุ่มตัวอย่าง */
  const tab = f => { const c = {}; rows.forEach(r => { const k = FACT[f][1](r); c[k] = (c[k] || 0) + 1; }); return Object.entries(c).sort((a, b) => cmpTh(a[0], b[0])); };
  const smp = Object.keys(FACT).map(f => `<div style="flex:1;min-width:260px"><b>${FACT[f][0]}</b>${hbar(tab(f).map(([k, n]) => ({label: k + " (" + (n / rows.length * 100).toFixed(1) + "%)", val: n})), {max: Math.max(...tab(f).map(x => x[1])), label: 190}).replace(/<text x="(\d+(?:\.\d+)?)" y="(\d+)" fill="#0B1F4D">(\d+)\.\d+<\/text>/g, '<text x="$1" y="$2" fill="#0B1F4D">$3</text>')}</div>`).join("");
  let html = `<div class="card"><h2>1. ข้อมูลกลุ่มตัวอย่าง</h2><p>รอบ <b>${esc(R.rn)}</b> · จำนวนผู้ตอบตามเงื่อนไข <b>${rows.length}</b> จากทั้งหมด ${R.rows.length} คน</p><div style="display:flex;gap:18px;flex-wrap:wrap">${smp}</div></div>`;

  /* 2) รายด้าน */
  const nodes = [];   // {name, ids, sub}
  const topIds = [...new Set(sc.map(q => top(q.category_id)))].sort((a, b) => (CATS.find(x => x.id === a)?.sort ?? 0) - (CATS.find(x => x.id === b)?.sort ?? 0) || a - b);
  topIds.forEach(t => { nodes.push({name: cn(t), ids: sc.filter(q => top(q.category_id) === t).map(q => q.id), sub: false, t});
    CATS.filter(c => c.parent_id === t).forEach(s => { const ids = sc.filter(q => q.category_id === s.id).map(q => q.id); if (ids.length) nodes.push({name: s.name, ids, sub: true, t}); }); });
  const score = (r, ids) => { const v = ids.map(i => r.a[i]).filter(x => x >= 1); return v.length ? MEAN(v) : null; };
  const allIds = sc.map(q => q.id), overall = rows.map(r => score(r, allIds)).filter(x => x != null);
  const stat = (name, ids, sub) => { const s = rows.map(r => score(r, ids)).filter(x => x != null); if (!s.length) return null; const m = MEAN(s), a = alpha(rows, ids);
    return {name, k: ids.length, n: s.length, m, sd: SDV(s), med: MEDN(s), min: Math.min(...s), max: Math.max(...s), a, sub}; };
  const cs = nodes.map(n => stat(n.name, n.ids, n.sub)).filter(Boolean), ov = stat("ภาพรวมทุกข้อ", allIds, false);
  const crow = c => `<tr style="${c.sub ? "" : "font-weight:600"}"><td>${c.sub ? "&nbsp;&nbsp;↳ " : ""}${esc(c.name)}</td><td>${c.k}</td><td>${c.n}</td><td>${n2(c.m)}</td><td>${n2(c.sd)}</td><td>${n2(c.med)}</td><td>${n2(c.min, 1)}</td><td>${n2(c.max, 1)}</td><td>${lvl(c.m)}</td><td>${alphaTxt(c.a)}</td></tr>`;
  [ov, ...cs].filter(Boolean).forEach(c => out.cats.push([c.name, c.k, c.n, n2(c.m, 3), n2(c.sd, 3), n2(c.med, 2), n2(c.min, 2), n2(c.max, 2), lvl(c.m), c.a == null ? "" : c.a.a.toFixed(3), c.a == null ? "" : c.a.k + " ข้อ n=" + c.a.n]));
  html += `<div class="card"><h2>2. สถิติเชิงพรรณนารายด้าน</h2><p class="mu">คะแนนของแต่ละคน = ค่าเฉลี่ยของข้อระดับ 1–5 ในด้านนั้น · α คำนวณจากกลุ่มผู้ตอบที่ตอบชุดข้อเดียวกันครบมากที่สุด (แสดงจำนวนข้อและ n) · เกณฑ์แปลผล 4.51–5.00 มากที่สุด / 3.51–4.50 มาก / 2.51–3.50 ปานกลาง / 1.51–2.50 น้อย / 1.00–1.50 น้อยที่สุด</p>
    <div class="wide"><table><tr><th>ด้าน</th><th>ข้อ</th><th>N</th><th>Mean</th><th>S.D.</th><th>Median</th><th>Min</th><th>Max</th><th>ระดับ</th><th>Cronbach's α</th></tr>${ov ? crow(ov) : ""}${cs.map(crow).join("")}</table></div>
    <h3>ค่าเฉลี่ยรายด้าน (แท่ง = Mean, เส้นเหลือง = ±1 S.D.)</h3>${hbar(cs.filter(c => !c.sub).map(c => ({label: c.name, val: c.m, sd: c.sd})))}
    <h3>การกระจายของคะแนนรวมรายบุคคล</h3>${overall.length ? hist(overall) : ""}</div>`;

  /* 3) เปรียบเทียบ */
  const lv = [...new Set(rows.map(FACT[fk][1]))].sort(cmpTh);
  const comp = nodes.filter(n => !n.sub).map(n => { const g = {}; lv.forEach(l => { const s = rows.filter(r => FACT[fk][1](r) === l).map(r => score(r, n.ids)).filter(x => x != null); if (s.length) g[l] = s; }); return {n, g, t: compare(g)}; }).filter(x => Object.keys(x.g).length);
  const lvUsed = lv.filter(l => comp.some(c => c.g[l]));
  out.cmp.push(["ด้าน", ...lvUsed.map(l => l + " (Mean)"), ...lvUsed.map(l => l + " (SD)"), ...lvUsed.map(l => l + " (n)"), "สถิติทดสอบ", "ค่าสถิติ", "df", "p", "ขนาดอิทธิพล"]);
  comp.forEach(c => out.cmp.push([c.n.name, ...lvUsed.map(l => c.g[l] ? n2(MEAN(c.g[l]), 3) : ""), ...lvUsed.map(l => c.g[l] ? n2(SDV(c.g[l]), 3) : ""), ...lvUsed.map(l => c.g[l] ? c.g[l].length : ""), c.t ? c.t.test : "", c.t ? n2(c.t.stat, 3) : "", c.t ? c.t.df : "", c.t ? pfmt(c.t.p) : "", c.t ? c.t.effName + " = " + n2(c.t.eff, 3) : ""]));
  html += `<div class="card"><h2>3. เปรียบเทียบตาม "${FACT[fk][0]}"</h2><p class="mu">ค่าเฉลี่ย (S.D.) รายด้านของแต่ละกลุ่ม · 2 กลุ่ม ใช้ Welch t-test (ขนาดอิทธิพล Cohen's d) · ตั้งแต่ 3 กลุ่ม ใช้ One-way ANOVA (η²) · ✱ = มีนัยสำคัญที่ .05 ·
    <b>ข้อควรระวัง:</b> กลุ่มผู้ตอบที่ต่างกัน (นักเรียน/ผู้ปกครอง/ครู) ตอบแบบสอบถามคนละชุดข้อ ใช้เทียบเชิงเปรียบเทียบอย่างระมัดระวัง และควรตรวจเงื่อนไขการใช้สถิติ (การแจกแจง ความแปรปรวน) ก่อนรายงาน</p>
    ${lvUsed.length < 2 ? `<p class="mu">ต้องมีอย่างน้อย 2 กลุ่มจึงจะเปรียบเทียบได้ (ตอนนี้มี ${lvUsed.length} กลุ่ม)</p>` :
    `<div class="wide"><table><tr><th>ด้าน</th>${lvUsed.map(l => `<th>${esc(l)}<br><span class="mu">Mean (SD), n</span></th>`).join("")}<th>ผลทดสอบ</th></tr>` +
    comp.map(c => `<tr><td>${esc(c.n.name)}</td>${lvUsed.map(l => `<td>${c.g[l] ? n2(MEAN(c.g[l])) + " (" + n2(SDV(c.g[l])) + "), " + c.g[l].length : "-"}</td>`).join("")}<td>${c.t ? `${c.t.test} = ${n2(c.t.stat)} (df ${c.t.df}), p = ${pfmt(c.t.p)} ${c.t.p < .05 ? "✱" : ""}<br><span class="mu">${c.t.effName} = ${n2(c.t.eff)}</span>` : "-"}</td></tr>`).join("") + `</table></div>
    <h3>กราฟเปรียบเทียบ</h3>${gbar(comp.map(c => c.n.name), lvUsed, (cat, g) => { const c = comp.find(x => x.n.name === cat); return c.g[g] ? MEAN(c.g[g]) : NaN; })}`}</div>`;

  /* 4) รายข้อ */
  const items = sc.map(q => { const v = rows.map(r => r.a[q.id]).filter(x => x >= 1); if (!v.length) return null; const d = [1, 2, 3, 4, 5].map(i => v.filter(x => x === i).length);
    return {q, n: v.length, m: MEAN(v), sd: SDV(v), med: MEDN(v), min: Math.min(...v), max: Math.max(...v), agree: (d[3] + d[4]) / v.length * 100, d}; }).filter(Boolean);
  items.forEach(i => out.items.push(["Q" + i.q.id, cn(top(i.q.category_id)), i.q.text, i.n, n2(i.m, 3), n2(i.sd, 3), n2(i.med, 2), i.min, i.max, i.agree.toFixed(1), lvl(i.m), ...i.d]));
  html += `<div class="card"><h2>4. สถิติรายข้อ (ข้อระดับ 1–5)</h2><div class="wide"><table><tr><th>ข้อ</th><th>ข้อความ</th><th>N</th><th>Mean</th><th>S.D.</th><th>Median</th><th>Min–Max</th><th>% ระดับ 4–5</th><th>ระดับ</th><th>การกระจาย 1→5</th></tr>` +
    items.map(i => `<tr><td>Q${i.q.id}</td><td>${esc(i.q.text)}</td><td>${i.n}</td><td><b>${n2(i.m)}</b></td><td>${n2(i.sd)}</td><td>${n2(i.med, 1)}</td><td>${i.min}–${i.max}</td><td>${i.agree.toFixed(0)}%</td><td>${lvl(i.m)}</td><td>${stack(i.d)}</td></tr>`).join("") + `</table></div>
    <h3>ค่าเฉลี่ยรายข้อ</h3>${hbar(items.map(i => ({label: "Q" + i.q.id + " " + i.q.text, val: i.m, sd: i.sd})), {label: 330})}</div>`;

  /* 5) ข้อเลือกตอบ */
  const ch = R.qs.filter(q => ["single", "multi", "plan"].includes(q.qtype)).map(q => { const rr = rows.filter(r => r.a[q.id] != null); if (!rr.length) return ""; const c = {};
    rr.forEach(r => (Array.isArray(r.a[q.id]) ? r.a[q.id] : [r.a[q.id]]).forEach(x => { let k = q.qtype === "plan" ? ((PLANS.find(p => p.id === Number(x)) || {}).name || x) : String(x); const o = (q.options || []).find(o => o.startsWith("*") && k.startsWith(o.slice(1) + ": ")); if (o) k = o.slice(1) + " (ระบุเอง)"; c[k] = (c[k] || 0) + 1; }));
    const e = Object.entries(c).sort((a, b) => b[1] - a[1]); return `<div style="margin:14px 0"><b>Q${q.id} ${esc(q.text)}</b> <span class="mu">${QT[q.qtype]} · ตอบ ${rr.length} คน</span>${hbar(e.map(([k, n]) => ({label: k + " (" + (n / rr.length * 100).toFixed(0) + "%)", val: n})), {max: Math.max(...e.map(x => x[1])), label: 300}).replace(/<text x="(\d+(?:\.\d+)?)" y="(\d+)" fill="#0B1F4D">(\d+)\.\d+<\/text>/g, '<text x="$1" y="$2" fill="#0B1F4D">$3</text>')}</div>`; }).join("");
  html += `<div class="card"><h2>5. ข้อมูลข้อเลือกตอบ</h2>${ch || '<p class="mu">ไม่มีข้อมูล</p>'}<p class="mu">ข้อเขียนตอบอิสระ ดูและส่งออกได้ที่แท็บ "สรุปผล" และ "ข้อมูลผู้ตอบ"</p></div>`;
  $("#rbody").innerHTML = html; RES_OUT = out;
}
