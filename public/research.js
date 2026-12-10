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

function gammp(a, x) { if (x <= 0) return 0; const g = lgam(a);
  if (x < a + 1) { let ap = a, sum = 1 / a, del = sum; for (let n = 0; n < 500; n++) { ap++; del *= x / ap; sum += del; if (Math.abs(del) < Math.abs(sum) * 3e-14) break; } return sum * Math.exp(-x + a * Math.log(x) - g); }
  let b = x + 1 - a, c = 1 / 1e-30, d = 1 / b, h = d; for (let i = 1; i < 500; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-30) d = 1e-30; c = b + an / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-14) break; }
  return 1 - Math.exp(-x + a * Math.log(x) - g) * h; }
const pChi = (x, df) => x <= 0 ? 1 : 1 - gammp(df / 2, x / 2);
function ranks(vals) {   // อันดับ (ค่าซ้ำใช้อันดับเฉลี่ย) + ผลรวม t^3-t ของค่าซ้ำ
  const idx = vals.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), r = new Array(vals.length); let tie = 0;
  for (let i = 0; i < idx.length;) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; const rk = (i + j) / 2 + 1, t = j - i + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = rk; tie += t ** 3 - t; i = j + 1; }
  return {r, tie}; }
function nonpar(g) {   // g: [[ชื่อ, [คะแนน]]]  Mann-Whitney U (2 กลุ่ม) / Kruskal-Wallis H (3 กลุ่มขึ้นไป)
  const all = g.flatMap(x => x[1]), N = all.length, {r, tie} = ranks(all); let pos = 0; const R = g.map(([, v]) => { const s = r.slice(pos, pos + v.length).reduce((a, b) => a + b, 0); pos += v.length; return s; });
  if (g.length === 2) { const n1 = g[0][1].length, n2_ = g[1][1].length, U = R[0] - n1 * (n1 + 1) / 2, mu = n1 * n2_ / 2, sg = Math.sqrt(n1 * n2_ / 12 * ((N + 1) - tie / (N * (N - 1))));
    if (!sg) return null; const z = (Math.abs(U - mu) - 0.5) / sg * Math.sign(U - mu || 1); return {test: "Mann-Whitney U", stat: z, statName: "z", p: pChi(z * z, 1), df: ""}; }
  const H0 = 12 / (N * (N + 1)) * g.reduce((s, [, v], i) => s + R[i] ** 2 / v.length, 0) - 3 * (N + 1), cf = 1 - tie / (N ** 3 - N); if (cf <= 0) return null;
  return {test: "Kruskal-Wallis", stat: H0 / cf, statName: "H", p: pChi(H0 / cf, g.length - 1), df: g.length - 1}; }
function posthoc(g) {   // เปรียบเทียบรายคู่ด้วย Welch t ปรับ p แบบ Bonferroni
  const out = [], m = g.length * (g.length - 1) / 2;
  for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const a = g[i][1], b = g[j][1], va = SDV(a) ** 2, vb = SDV(b) ** 2, se = Math.sqrt(va / a.length + vb / b.length); if (!se) continue;
    const t = (MEAN(a) - MEAN(b)) / se, df = (va / a.length + vb / b.length) ** 2 / ((va / a.length) ** 2 / (a.length - 1) + (vb / b.length) ** 2 / (b.length - 1)), p = pT(t, df);
    out.push({a: g[i][0], b: g[j][0], diff: MEAN(a) - MEAN(b), p, padj: Math.min(1, p * m)}); }
  return out; }

const tq = df => { let lo = 0, hi = 60; for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (pT(m, df) > .05) lo = m; else hi = m; } return (lo + hi) / 2; };
const ciTxt = (m, sd, n) => n > 1 && isFinite(sd) ? "[" + (m - tq(n - 1) * sd / Math.sqrt(n)).toFixed(2) + ", " + (m + tq(n - 1) * sd / Math.sqrt(n)).toFixed(2) + "]" : "-";
const skewK = a => { const n = a.length, m = MEAN(a), sd = SDV(a); if (n < 4 || !sd) return [NaN, NaN];
  const s3 = a.reduce((t, x) => t + ((x - m) / sd) ** 3, 0), s4 = a.reduce((t, x) => t + ((x - m) / sd) ** 4, 0);
  return [n / ((n - 1) * (n - 2)) * s3, n * (n + 1) / ((n - 1) * (n - 2) * (n - 3)) * s4 - 3 * (n - 1) ** 2 / ((n - 2) * (n - 3))]; };
const LVN = ["น้อยที่สุด", "น้อย", "ปานกลาง", "มาก", "มากที่สุด"];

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
    return {test: "Welch t", stat: t, df: df.toFixed(1), p: pT(t, df), eff: sp ? (ma - mb) / sp : NaN, effName: "Cohen's d", np: nonpar(g)};
  }
  const all = g.flatMap(x => x[1]), gm = MEAN(all), N = all.length, k = g.length;
  const ssb = g.reduce((s, [, v]) => s + v.length * (MEAN(v) - gm) ** 2, 0), ssw = g.reduce((s, [, v]) => s + v.reduce((q, x) => q + (x - MEAN(v)) ** 2, 0), 0);
  if (!ssw) return null; const F = (ssb / (k - 1)) / (ssw / (N - k));
  const pv = pF(F, k - 1, N - k);
  return {test: "ANOVA F", stat: F, df: (k - 1) + ", " + (N - k), p: pv, eff: ssb / (ssb + ssw), effName: "η²", np: nonpar(g), post: pv < .05 ? posthoc(g) : null};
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
      <select id="rf-xc"><option value="-1">ตารางไขว้: ด้านที่ใช้</option></select><button id="rf-go">คำนวณ</button><button class="sec" id="rf-print">พิมพ์รายงาน</button></div>
      <div class="bar"><button class="sec" id="rx-item">ตารางรายข้อ (CSV)</button><button class="sec" id="rx-cat">ตารางรายด้าน (CSV)</button><button class="sec" id="rx-cmp">ตารางเปรียบเทียบ (CSV)</button></div></div>
      <div id="rbody"></div>`;
    ["#rf-g", "#rf-gr", "#rf-p", "#rf-s", "#rf-st", "#rf-sub", "#rf-qv", "#rf-f", "#rf-xc"].forEach(s => $(s).onchange = renderRes);
    $("#rf-q").onchange = () => { fillQV(); renderRes(); };
    $("#rf-go").onclick = loadRes; $("#rf-print").onclick = () => print();
    $("#rx-item").onclick = () => dlRows("research-items.csv", RES_OUT.items || []); $("#rx-cat").onclick = () => dlRows("research-categories.csv", RES_OUT.cats || []); $("#rx-cmp").onclick = () => dlRows("research-compare.csv", RES_OUT.cmp || []);
    R.ready = true;
  }
  $("#rbody").innerHTML = `<div class="card"><p class="mu">กำลังโหลดข้อมูล...</p></div>`;
  if (!GROUPS.length) await loadGroups();
  const [q, r, st] = await Promise.all([api("questions"), api("responses", {round: $("#rid").value}), api("students", {round: $("#rid").value})]);
  R.stu = st.students;
  R.qs = q.questions.filter(x => x.active); R.rn = $("#rid").selectedOptions[0].text.replace(" (ปัจจุบัน)", "").replace(" (ปิด)", "");
  R.rows = r.rows.map(x => { let a = {}; try { a = JSON.parse(x.answers); } catch {} return {...x, a}; });
  let kg = $("#rf-g").value, kp = $("#rf-p").value;
  $("#rf-g").innerHTML = `<option value="">ทุกกลุ่มรวมกัน (ไม่แนะนำ)</option>` + GROUPS.map(g => `<option value="${esc(g.gkey)}">${esc(g.name)}</option>`).join("");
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
  if (!R.gset) { const c = {}; R.rows.forEach(x => c[x.role] = (c[x.role] || 0) + 1); const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; if (top) kg = top[0]; R.gset = true; }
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
  const out = {items: [["รหัส", "ด้าน", "ข้อความ", "N", "Mean", "SD", "Median", "Min", "Max", "% ระดับ 4-5", "ระดับ", "95% CI", "n1", "n2", "n3", "n4", "n5"]], cats: [["ด้าน", "จำนวนข้อ", "N", "Mean", "SD", "Median", "Min", "Max", "ระดับ", "Cronbach alpha", "ข้อ/จำนวนที่ใช้คำนวณ α", "95% CI ต่ำ", "95% CI สูง", "ความเบ้", "ความโด่ง"]], cmp: []};
  if (!rows.length) { $("#rbody").innerHTML = `<div class="card"><p class="mu">ไม่มีข้อมูลตามเงื่อนไขที่เลือก</p></div>`; RES_OUT = out; return; }

  const mixed = !fg && new Set(rows.map(r => r.role)).size > 1;
  /* 1) กลุ่มตัวอย่าง */
  const tab = f => { const c = {}; rows.forEach(r => { const k = FACT[f][1](r); c[k] = (c[k] || 0) + 1; }); return Object.entries(c).sort((a, b) => cmpTh(a[0], b[0])); };
  const smp = Object.keys(FACT).map(f => { const t = tab(f); if (t.length === 1 && t[0][0] === "ไม่ระบุ") return ""; return `<div style="flex:1;min-width:230px"><b>${FACT[f][0]}</b><table><tr><th>กลุ่ม</th><th>จำนวน</th><th>ร้อยละ</th></tr>${t.map(([k, n]) => `<tr><td>${esc(k)}</td><td>${n}</td><td>${(n / rows.length * 100).toFixed(1)}</td></tr>`).join("")}<tr style="font-weight:600"><td>รวม</td><td>${rows.length}</td><td>100.0</td></tr></table></div>`; }).join("");
  const sel = id => { const e = $(id); return e && e.value ? e.selectedOptions[0].text : ""; };
  const fdesc = [sel("#rf-g"), fgr ? "ม." + fgr : "", sel("#rf-p"), sel("#rf-st"), sel("#rf-s"), fsub ? "สอน: " + fsub : "", fq && fqv ? fqv : ""].filter(Boolean).join(" · ");
  let html = mixed ? `<div class="card" style="border-left:6px solid #F59E0B"><b>คำเตือน: ตอนนี้รวมหลายกลุ่มผู้ตอบ</b><p class="mu">นักเรียน ผู้ปกครอง และครูตอบคนละชุดข้อ จึงไม่แสดง "ภาพรวมทุกข้อ" และ α ของแต่ละด้านคำนวณจากกลุ่มที่ตอบครบมากที่สุดเท่านั้น แนะนำให้เลือกกลุ่มผู้ตอบทีละกลุ่มจากตัวกรองด้านบน</p></div>` : "";
  html += `<div class="card"><h2>1. ข้อมูลกลุ่มตัวอย่าง</h2><p>รอบ <b>${esc(R.rn)}</b>${fdesc ? " · เงื่อนไข: <b>" + esc(fdesc) + "</b>" : ""} · จำนวนผู้ตอบตามเงื่อนไข <b>${rows.length}</b> จากทั้งหมด ${R.rows.length} คน</p><div style="display:flex;gap:18px;flex-wrap:wrap">${smp}</div></div>`;

  /* 2) รายด้าน */
  const nodes = [];   // {name, ids, sub}
  const topIds = [...new Set(sc.map(q => top(q.category_id)))].sort((a, b) => (CATS.find(x => x.id === a)?.sort ?? 0) - (CATS.find(x => x.id === b)?.sort ?? 0) || a - b);
  topIds.forEach(t => { nodes.push({name: cn(t), ids: sc.filter(q => top(q.category_id) === t).map(q => q.id), sub: false, t});
    CATS.filter(c => c.parent_id === t).forEach(s => { const ids = sc.filter(q => q.category_id === s.id).map(q => q.id); if (ids.length) nodes.push({name: s.name, ids, sub: true, t}); }); });
  const score = (r, ids) => { const v = ids.map(i => r.a[i]).filter(x => x >= 1); return v.length ? MEAN(v) : null; };
  const allIds = sc.map(q => q.id), overall = mixed ? [] : rows.map(r => score(r, allIds)).filter(x => x != null);
  const stat = (name, ids, sub) => { const s = rows.map(r => score(r, ids)).filter(x => x != null); if (!s.length) return null; const m = MEAN(s), a = alpha(rows, ids);
    const sk = skewK(s); return {name, k: ids.length, n: s.length, m, sd: SDV(s), med: MEDN(s), min: Math.min(...s), max: Math.max(...s), a, sub, ci: ciTxt(m, SDV(s), s.length), sk: sk[0], ku: sk[1]}; };
  const cs = nodes.map(n => stat(n.name, n.ids, n.sub)).filter(Boolean), ov = mixed ? null : stat("ภาพรวมทุกข้อ", allIds, false);
  const crow = c => `<tr style="${c.sub ? "" : "font-weight:600"}"><td>${c.sub ? "&nbsp;&nbsp;↳ " : ""}${esc(c.name)}</td><td>${c.k}</td><td>${c.n}</td><td>${n2(c.m)}</td><td>${n2(c.sd)}</td><td>${c.ci}</td><td>${n2(c.med)}</td><td>${n2(c.min, 1)}</td><td>${n2(c.max, 1)}</td><td>${n2(c.sk)}</td><td>${n2(c.ku)}</td><td>${lvl(c.m)}</td><td>${alphaTxt(c.a)}</td></tr>`;
  [ov, ...cs].filter(Boolean).forEach(c => out.cats.push([c.name, c.k, c.n, n2(c.m, 3), n2(c.sd, 3), n2(c.med, 2), n2(c.min, 2), n2(c.max, 2), lvl(c.m), c.a == null ? "" : c.a.a.toFixed(3), c.a == null ? "" : c.a.k + " ข้อ n=" + c.a.n, ...(c.n > 1 ? [(c.m - tq(c.n - 1) * c.sd / Math.sqrt(c.n)).toFixed(3), (c.m + tq(c.n - 1) * c.sd / Math.sqrt(c.n)).toFixed(3)] : ["", ""]), n2(c.sk, 3), n2(c.ku, 3)]));
  html += `<div class="card"><h2>2. สถิติเชิงพรรณนารายด้าน</h2><p class="mu">คะแนนของแต่ละคน = ค่าเฉลี่ยของข้อระดับ 1–5 ในด้านนั้น · α คำนวณจากกลุ่มผู้ตอบที่ตอบชุดข้อเดียวกันครบมากที่สุด (แสดงจำนวนข้อและ n) · ความเบ้/ความโด่ง: ค่าที่อยู่ในช่วง ±1 ถือว่าใกล้เคียงการแจกแจงปกติ · เกณฑ์แปลผล 4.51–5.00 มากที่สุด / 3.51–4.50 มาก / 2.51–3.50 ปานกลาง / 1.51–2.50 น้อย / 1.00–1.50 น้อยที่สุด</p>
    <div class="wide"><table><tr><th>ด้าน</th><th>ข้อ</th><th>N</th><th>Mean</th><th>S.D.</th><th>95% CI ของ Mean</th><th>Median</th><th>Min</th><th>Max</th><th>ความเบ้</th><th>ความโด่ง</th><th>ระดับ</th><th>Cronbach's α</th></tr>${ov ? crow(ov) : ""}${cs.map(crow).join("")}</table></div>
    <h3>ค่าเฉลี่ยรายด้าน (แท่ง = Mean, เส้นเหลือง = ±1 S.D.)</h3>${hbar(cs.filter(c => !c.sub).map(c => ({label: c.name, val: c.m, sd: c.sd})))}
    <h3>การกระจายของคะแนนรวมรายบุคคล</h3>${overall.length ? hist(overall) : ""}</div>`;

  /* 3) เปรียบเทียบ */
  const lv = [...new Set(rows.map(FACT[fk][1]))].sort(cmpTh);
  const comp = nodes.filter(n => !n.sub).map(n => { const g = {}; lv.forEach(l => { const s = rows.filter(r => FACT[fk][1](r) === l).map(r => score(r, n.ids)).filter(x => x != null); if (s.length) g[l] = s; }); return {n, g, t: compare(g)}; }).filter(x => Object.keys(x.g).length);
  const lvUsed = lv.filter(l => comp.some(c => c.g[l]));
  out.cmp.push(["ด้าน", ...lvUsed.map(l => l + " (Mean)"), ...lvUsed.map(l => l + " (SD)"), ...lvUsed.map(l => l + " (n)"), "สถิติทดสอบ", "ค่าสถิติ", "df", "p", "ขนาดอิทธิพล", "สถิติแบบไม่อิงพารามิเตอร์", "ค่าสถิติ", "p", "คู่ที่ต่างกัน (Bonferroni p<.05)"]);
  comp.forEach(c => out.cmp.push([c.n.name, ...lvUsed.map(l => c.g[l] ? n2(MEAN(c.g[l]), 3) : ""), ...lvUsed.map(l => c.g[l] ? n2(SDV(c.g[l]), 3) : ""), ...lvUsed.map(l => c.g[l] ? c.g[l].length : ""), c.t ? c.t.test : "", c.t ? n2(c.t.stat, 3) : "", c.t ? c.t.df : "", c.t ? pfmt(c.t.p) : "", c.t ? c.t.effName + " = " + n2(c.t.eff, 3) : "", c.t && c.t.np ? c.t.np.test : "", c.t && c.t.np ? n2(c.t.np.stat, 3) : "", c.t && c.t.np ? pfmt(c.t.np.p) : "", c.t && c.t.post ? c.t.post.filter(x => x.padj < .05).map(x => x.a + " vs " + x.b + " (p=" + pfmt(x.padj) + ")").join("; ") : ""]));
  html += `<div class="card"><h2>3. เปรียบเทียบตาม "${FACT[fk][0]}"</h2><p class="mu">ค่าเฉลี่ย (S.D.) รายด้านของแต่ละกลุ่ม · 2 กลุ่ม ใช้ Welch t-test (ขนาดอิทธิพล Cohen's d) · ตั้งแต่ 3 กลุ่ม ใช้ One-way ANOVA (η²) และทดสอบรายคู่ · แสดงสถิติแบบไม่อิงพารามิเตอร์คู่กัน (Mann-Whitney U / Kruskal-Wallis H) สำหรับข้อมูลที่ไม่เป็นปกติ · ✱ = มีนัยสำคัญที่ .05 ·
    <b>ข้อควรระวัง:</b> กลุ่มผู้ตอบที่ต่างกัน (นักเรียน/ผู้ปกครอง/ครู) ตอบแบบสอบถามคนละชุดข้อ ใช้เทียบเชิงเปรียบเทียบอย่างระมัดระวัง และควรตรวจเงื่อนไขการใช้สถิติ (การแจกแจง ความแปรปรวน) ก่อนรายงาน</p>
    ${lvUsed.length < 2 ? `<p class="mu">ต้องมีอย่างน้อย 2 กลุ่มจึงจะเปรียบเทียบได้ (ตอนนี้มี ${lvUsed.length} กลุ่ม)</p>` :
    `<div class="wide"><table><tr><th>ด้าน</th>${lvUsed.map(l => `<th>${esc(l)}<br><span class="mu">Mean (SD), n</span></th>`).join("")}<th>ผลทดสอบ</th></tr>` +
    comp.map(c => `<tr><td>${esc(c.n.name)}</td>${lvUsed.map(l => `<td>${c.g[l] ? n2(MEAN(c.g[l])) + " (" + n2(SDV(c.g[l])) + "), " + c.g[l].length : "-"}</td>`).join("")}<td>${c.t ? `${c.t.test} = ${n2(c.t.stat)} (df ${c.t.df}), p = ${pfmt(c.t.p)} ${c.t.p < .05 ? "✱" : ""}<br><span class="mu">${c.t.effName} = ${n2(c.t.eff)}</span>${c.t.np ? `<br><span class="mu">${c.t.np.test} ${c.t.np.statName} = ${n2(c.t.np.stat)}${c.t.np.df !== "" ? " (df " + c.t.np.df + ")" : ""}, p = ${pfmt(c.t.np.p)} ${c.t.np.p < .05 ? "✱" : ""}</span>` : ""}${c.t.post ? (() => { const sg = c.t.post.filter(x => x.padj < .05); return `<br><span class="mu">รายคู่ (Welch t + Bonferroni): ${sg.length ? sg.map(x => esc(x.a) + " กับ " + esc(x.b) + " ต่างกัน (ผลต่าง " + n2(x.diff) + ", p = " + pfmt(x.padj) + ")").join(" · ") : "ไม่พบคู่ที่ต่างกันอย่างมีนัยสำคัญหลังปรับค่า p"}</span>`; })() : ""}` : "-"}</td></tr>`).join("") + `</table></div>
    <h3>กราฟเปรียบเทียบ</h3>${gbar(comp.map(c => c.n.name), lvUsed, (cat, g) => { const c = comp.find(x => x.n.name === cat); return c.g[g] ? MEAN(c.g[g]) : NaN; })}`}</div>`;

  /* 4) รายข้อ */
  const items = sc.map(q => { const v = rows.map(r => r.a[q.id]).filter(x => x >= 1); if (!v.length) return null; const d = [1, 2, 3, 4, 5].map(i => v.filter(x => x === i).length);
    return {q, n: v.length, m: MEAN(v), sd: SDV(v), med: MEDN(v), min: Math.min(...v), max: Math.max(...v), agree: (d[3] + d[4]) / v.length * 100, d, ci: ciTxt(MEAN(v), SDV(v), v.length)}; }).filter(Boolean);
  items.forEach(i => out.items.push(["Q" + i.q.id, cn(top(i.q.category_id)), i.q.text, i.n, n2(i.m, 3), n2(i.sd, 3), n2(i.med, 2), i.min, i.max, i.agree.toFixed(1), lvl(i.m), i.ci, ...i.d]));
  html += `<div class="card"><h2>4. สถิติรายข้อ (ข้อระดับ 1–5)</h2><div class="wide"><table><tr><th>ข้อ</th><th>ข้อความ</th><th>N</th><th>Mean</th><th>S.D.</th><th>95% CI</th><th>Median</th><th>Min–Max</th><th>% ระดับ 4–5</th><th>ระดับ</th><th>การกระจาย 1→5</th></tr>` +
    items.map(i => `<tr><td>Q${i.q.id}</td><td>${esc(i.q.text)}</td><td>${i.n}</td><td><b>${n2(i.m)}</b></td><td>${n2(i.sd)}</td><td>${i.ci}</td><td>${n2(i.med, 1)}</td><td>${i.min}–${i.max}</td><td>${i.agree.toFixed(0)}%</td><td>${lvl(i.m)}</td><td>${stack(i.d)}</td></tr>`).join("") + `</table></div>
    <h3>ค่าเฉลี่ยรายข้อ</h3>${hbar(items.map(i => ({label: "Q" + i.q.id + " " + i.q.text, val: i.m, sd: i.sd})), {label: 330})}</div>`;

  /* 5) ข้อเลือกตอบ */
  const ch = R.qs.filter(q => ["single", "multi", "plan"].includes(q.qtype)).map(q => { const rr = rows.filter(r => r.a[q.id] != null); if (!rr.length) return ""; const c = {};
    rr.forEach(r => (Array.isArray(r.a[q.id]) ? r.a[q.id] : [r.a[q.id]]).forEach(x => { let k = q.qtype === "plan" ? ((PLANS.find(p => p.id === Number(x)) || {}).name || x) : String(x); const o = (q.options || []).find(o => o.startsWith("*") && k.startsWith(o.slice(1) + ": ")); if (o) k = o.slice(1) + " (ระบุเอง)"; c[k] = (c[k] || 0) + 1; }));
    const e = Object.entries(c).sort((a, b) => b[1] - a[1]); return `<div style="margin:14px 0"><b>Q${q.id} ${esc(q.text)}</b> <span class="mu">${QT[q.qtype]} · ตอบ ${rr.length} คน</span>${hbar(e.map(([k, n]) => ({label: k + " (" + (n / rr.length * 100).toFixed(0) + "%)", val: n})), {max: Math.max(...e.map(x => x[1])), label: 300}).replace(/<text x="(\d+(?:\.\d+)?)" y="(\d+)" fill="#0B1F4D">(\d+)\.\d+<\/text>/g, '<text x="$1" y="$2" fill="#0B1F4D">$3</text>')}</div>`; }).join("");
  html += `<div class="card"><h2>5. ข้อมูลข้อเลือกตอบ</h2>${ch || '<p class="mu">ไม่มีข้อมูล</p>'}</div>`;
  /* 6) อัตราการตอบเทียบกับรายชื่อนักเรียน */
  if (R.stu && R.stu.length && (!fg || fg === "student" || fg === "parent")) {
    const by = {}; R.stu.forEach(x => { const k = x.grade ? "ม." + x.grade : "ไม่ระบุ"; const o = by[k] = by[k] || {n: 0, sd: 0, pd: 0}; o.n++; o.sd += x.sd ? 1 : 0; o.pd += x.pd ? 1 : 0; });
    const ks = Object.keys(by).sort(cmpTh), t = ks.reduce((a, k) => ({n: a.n + by[k].n, sd: a.sd + by[k].sd, pd: a.pd + by[k].pd}), {n: 0, sd: 0, pd: 0}), pc = (a, b) => b ? (a / b * 100).toFixed(1) : "-";
    html += `<div class="card"><h2>6. อัตราการตอบเทียบกับรายชื่อนักเรียนในระบบ</h2><p class="mu">นับจากรายชื่อนักเรียนทั้งหมดในระบบ ณ ตอนนี้ (ไม่ขึ้นกับตัวกรองด้านบน)</p><div class="wide"><table><tr><th>ชั้น</th><th>นักเรียนทั้งหมด</th><th>นักเรียนตอบแล้ว</th><th>ร้อยละ</th><th>ผู้ปกครองตอบแล้ว</th><th>ร้อยละ</th></tr>` +
      ks.map(k => `<tr><td>${esc(k)}</td><td>${by[k].n}</td><td>${by[k].sd}</td><td>${pc(by[k].sd, by[k].n)}</td><td>${by[k].pd}</td><td>${pc(by[k].pd, by[k].n)}</td></tr>`).join("") +
      `<tr style="font-weight:600"><td>รวม</td><td>${t.n}</td><td>${t.sd}</td><td>${pc(t.sd, t.n)}</td><td>${t.pd}</td><td>${pc(t.pd, t.n)}</td></tr></table></div></div>`;
  }

  /* 7) ตารางไขว้: ปัจจัย x ระดับความพึงพอใจ (แปลผล) ของด้านที่เลือก */
  const topNodes = nodes.filter(n => !n.sub), xs = $("#rf-xc");
  if (xs.options.length !== topNodes.length + 1) { const kx = xs.value; xs.innerHTML = `<option value="-1">ตารางไขว้: ด้านที่ใช้</option>` + topNodes.map((n, i) => `<option value="${i}">${esc(n.name)}</option>`).join(""); xs.value = kx && kx < topNodes.length ? kx : "-1"; }
  const xi = Number(xs.value);
  if (xi >= 0 && topNodes[xi]) {
    const nd = topNodes[xi], rl = lv.filter(l => rows.some(r => FACT[fk][1](r) === l)), M = rl.map(l => { const c = [0, 0, 0, 0, 0]; rows.filter(r => FACT[fk][1](r) === l).forEach(r => { const v = score(r, nd.ids); if (v != null) c[LVN.indexOf(lvl(v))]++; }); return c; });
    const cols = [0, 1, 2, 3, 4].filter(j => M.some(r => r[j])), rt = M.map(r => r.reduce((a, b) => a + b, 0)), ct = cols.map(j => M.reduce((a, r) => a + r[j], 0)), T = rt.reduce((a, b) => a + b, 0);
    let chi = 0, small = 0; M.forEach((r, i) => cols.forEach((j, jj) => { const e = rt[i] * ct[jj] / T; if (e) { chi += (r[j] - e) ** 2 / e; if (e < 5) small++; } }));
    const df = (rl.length - 1) * (cols.length - 1), V = T && Math.min(rl.length, cols.length) > 1 ? Math.sqrt(chi / (T * (Math.min(rl.length, cols.length) - 1))) : NaN;
    html += `<div class="card"><h2>7. ตารางไขว้: "${esc(FACT[fk][0])}" × ระดับความพึงพอใจ "${esc(nd.name)}"</h2>` + (df > 0 ?
      `<div class="wide"><table><tr><th>${esc(FACT[fk][0])}</th>${cols.map(j => `<th>${LVN[j]}</th>`).join("")}<th>รวม</th></tr>${rl.map((l, i) => `<tr><td>${esc(l)}</td>${cols.map(j => `<td>${M[i][j]} (${rt[i] ? (M[i][j] / rt[i] * 100).toFixed(0) : 0}%)</td>`).join("")}<td>${rt[i]}</td></tr>`).join("")}</table></div>
      <p>χ² = ${n2(chi)} (df ${df}), p = ${pfmt(pChi(chi, df))} ${pChi(chi, df) < .05 ? "✱" : ""} · Cramér's V = ${n2(V)}</p>${small ? `<p class="mu">ระวัง: มี ${small} ช่องที่ค่าคาดหวังน้อยกว่า 5 ผลทดสอบอาจไม่น่าเชื่อถือ ควรรวมกลุ่มหรือเก็บข้อมูลเพิ่ม</p>` : ""}` : `<p class="mu">ต้องมีอย่างน้อย 2 กลุ่มและ 2 ระดับจึงคำนวณได้</p>`) + `</div>`;
  }

  /* 8) คำตอบเขียนอิสระ */
  const tq_ = R.qs.filter(q => q.qtype === "text").map(q => ({q, a: rows.map(r => r.a[q.id]).filter(x => x && String(x).trim())})).filter(x => x.a.length), cm = rows.map(r => r.comment).filter(x => x && String(x).trim());
  html += `<div class="card"><h2>8. คำตอบเขียนอิสระ</h2>` + (tq_.length || cm.length ? [...tq_.map(x => ({t: "Q" + x.q.id + " " + x.q.text, a: x.a})), ...(cm.length ? [{t: "ข้อเสนอแนะเพิ่มเติม", a: cm}] : [])].map(x => `<h3>${esc(x.t)} <span class="mu">(${x.a.length} คำตอบ${x.a.length > 100 ? " · แสดง 100 รายการแรก" : ""})</span></h3><ul>${x.a.slice(0, 100).map(v => `<li>${esc(String(v))}</li>`).join("")}</ul>`).join("") : `<p class="mu">ไม่มีคำตอบเขียนอิสระตามเงื่อนไขที่เลือก</p>`) + `</div>`;
  $("#rbody").innerHTML = html; RES_OUT = out;
}
