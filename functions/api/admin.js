// /api/admin  (ต้องส่งหัวข้อ X-Admin-Key = ตัวแปรลับ ADMIN_PASSWORD)
import { shapeQ, csv, lab, isOther, matchLabel, parseJSON } from "../lib.js";
const json = (d, s = 200) =>
  new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const authed = (req, env) => {
  const k = req.headers.get("X-Admin-Key") || "", p = env.ADMIN_PASSWORD || "";
  if (!p || k.length !== p.length) return false;
  let x = 0; for (let i = 0; i < k.length; i++) x |= k.charCodeAt(i) ^ p.charCodeAt(i);
  return x === 0;
};
const curRound = async DB => { const r = await DB.prepare("SELECT value FROM settings WHERE key='current_round'").first(); return r ? Number(r.value) : 0; };
const av = x => (x && x.n ? x.sum / x.n : null);
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => { const b = crypto.getRandomValues(new Uint8Array(5)); return [...b].map(x => CODE_CHARS[x % CODE_CHARS.length]).join(""); };
const int0 = v => { const n = Math.trunc(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; };
const listJoin = v => (Array.isArray(v) ? v : csv(v)).map(x => String(x).trim()).filter(Boolean).join(",");

async function insertCode(DB, gkey, label, target, maxUses) {
  for (let i = 0; i < 8; i++) {
    const code = newCode();
    try { await DB.prepare("INSERT INTO codes (code,gkey,label,target,max_uses) VALUES (?,?,?,?,?)").bind(code, gkey, label, target, maxUses).run(); return code; }
    catch (e) { if (!String(e).includes("UNIQUE")) throw e; }
  }
  throw new Error("สร้างรหัสไม่สำเร็จ");
}

export async function onRequestGet({ request, env }) {
  if (!authed(request, env)) return json({ error: "unauthorized" }, 401);
  const u = new URL(request.url), act = u.searchParams.get("action"), DB = env.DB;
  const rid = Number(u.searchParams.get("round")) || await curRound(DB);
  const P = k => u.searchParams.get(k) || "";

  if (act === "ping") return json({ ok: true });
  if (act === "rounds") {
    const r = await DB.prepare("SELECT r.id,r.name,r.status,r.created_at,(SELECT COUNT(*) FROM responses x WHERE x.round_id=r.id) n FROM rounds r ORDER BY r.id DESC").all();
    return json({ rounds: r.results, current: await curRound(DB) });
  }
  if (act === "plans") return json({ plans: (await DB.prepare("SELECT * FROM plans ORDER BY id").all()).results });
  if (act === "categories") return json({ categories: (await DB.prepare("SELECT * FROM categories ORDER BY sort,id").all()).results });
  if (act === "questions") {
    const r = (await DB.prepare("SELECT * FROM questions ORDER BY sort,id").all()).results;
    return json({ questions: r.map(x => ({ ...shapeQ(x), active: x.active })) });
  }
  if (act === "groups") {
    const g = (await DB.prepare("SELECT * FROM rgroups ORDER BY sort,gkey").all()).results;
    const off = new Set((await DB.prepare("SELECT gkey FROM round_groups WHERE round_id=? AND open=0").bind(rid).all()).results.map(x => x.gkey));
    const cnt = Object.fromEntries((await DB.prepare("SELECT role,COUNT(*) n FROM responses WHERE round_id=? GROUP BY role").bind(rid).all()).results.map(x => [x.role, x.n]));
    const gs = Object.fromEntries((await DB.prepare("SELECT key,value FROM settings WHERE key LIKE 'grades\\_%' ESCAPE '\\'").all()).results.map(x => [x.key, x.value]));
    return json({ groups: g.map(x => ({ ...x, open: off.has(x.gkey) ? 0 : 1, count: cnt[x.gkey] || 0, grades: String(gs["grades_" + x.gkey] || "").split(",").filter(Boolean) })) });
  }
  if (act === "codes") {
    const r = await DB.prepare("SELECT c.*,(SELECT COUNT(*) FROM responses r WHERE r.code_id=c.id AND r.round_id=?) used FROM codes c ORDER BY c.gkey,c.label").bind(rid).all();
    return json({ codes: r.results });
  }
  if (act === "students") {
    const r = await DB.prepare("SELECT s.student_id,s.name,s.class,s.plan_id,s.prefix,s.first_name,s.last_name,s.grade,s.room,s.seq,p.name plan_name," +
      "EXISTS(SELECT 1 FROM responses r WHERE r.student_id=s.student_id AND r.role='student' AND r.round_id=?) sd," +
      "EXISTS(SELECT 1 FROM responses r WHERE r.student_id=s.student_id AND r.role='parent' AND r.round_id=?) pd " +
      "FROM students s LEFT JOIN plans p ON p.id=s.plan_id ORDER BY CAST(s.grade AS INTEGER), CAST(s.room AS INTEGER), s.seq, s.student_id").bind(rid, rid).all();
    return json({ students: r.results });
  }
  if (act === "settings") {
    const r = (await DB.prepare("SELECT * FROM settings").all()).results;
    return json(Object.fromEntries(r.map(x => [x.key, x.value])));
  }
  if (act === "responses") {
    const r = await DB.prepare("SELECT r.id,r.student_id,r.role,r.class,r.grade,r.gender,r.answers,r.comment,r.created_at,p.name plan_name,c.label code_label FROM responses r LEFT JOIN plans p ON p.id=r.plan_id LEFT JOIN codes c ON c.id=r.code_id WHERE r.round_id=? ORDER BY r.id DESC LIMIT 20000").bind(rid).all();
    return json({ rows: r.results });
  }
  if (act === "summary") {
    const plan = P("plan"), grp = P("group"), cls = P("class"), grade = P("grade"), code = P("code");
    let sql = "SELECT r.*,p.name plan_name,c.label code_label,c.gkey code_gkey FROM responses r LEFT JOIN plans p ON p.id=r.plan_id LEFT JOIN codes c ON c.id=r.code_id WHERE 1=1";
    const bind = [];
    if (plan) { sql += " AND r.plan_id=?"; bind.push(Number(plan)); }
    if (grp) { sql += " AND r.role=?"; bind.push(grp); }
    if (cls) { sql += " AND r.class=?"; bind.push(cls); }
    if (grade) { sql += " AND r.grade=?"; bind.push(grade); }
    if (code) { sql += " AND r.code_id=?"; bind.push(Number(code)); }
    let rows = (await DB.prepare(sql).bind(...bind).all()).results;
    /* ตัวกรองสถานะผู้ตอบ (ข้อ "สถานะผู้ตอบแบบสอบถาม" เช่น ครูผู้สอน / ผู้บริหาร / กรรมการสถานศึกษา) */
    const sq = await DB.prepare("SELECT id FROM questions WHERE qtype='single' AND text LIKE 'สถานะผู้ตอบ%' ORDER BY id LIMIT 1").first();
    const stOf = r => { if (!sq) return null; try { const v = JSON.parse(r.answers)[sq.id]; return v == null ? null : String(v).split(": ")[0]; } catch { return null; } };
    const statuses = [...new Set((await DB.prepare("SELECT answers FROM responses WHERE round_id=?").bind(rid).all()).results.map(stOf).filter(Boolean))];
    const status = P("status");
    if (status) rows = rows.filter(r => stOf(r) === status);
    const qrows = (await DB.prepare("SELECT * FROM questions").all()).results.map(shapeQ);
    const catRows = (await DB.prepare("SELECT id,name,parent_id,sort FROM categories ORDER BY sort,id").all()).results;
    const catById = Object.fromEntries(catRows.map(c => [c.id, c]));
    const groups = (await DB.prepare("SELECT gkey,name FROM rgroups ORDER BY sort,gkey").all()).results;
    const planName = Object.fromEntries((await DB.prepare("SELECT id,name FROM plans").all()).results.map(p => [p.id, p.name]));
    const rn = (await DB.prepare("SELECT id,name FROM rounds ORDER BY id").all()).results;
    const topOf = cid => { let c = catById[cid], guard = 0; while (c && c.parent_id && guard++ < 5) c = catById[c.parent_id]; return c || null; };

    const qm = {};
    qrows.forEach(q => { const c = catById[q.category_id], t = topOf(q.category_id);
      qm[q.id] = { ...q, sum: 0, n: 0, na: 0, dist: [0, 0, 0, 0, 0], counts: {}, texts: [], resp: 0, cat: t ? t.name : "", sub: c && t && c.id !== t.id ? c.name : "" }; });
    const bucket = () => ({ count: 0, sum: 0, n: 0 });
    const byGroup = {}, byPlan = {}, byClass = {}, byGender = {}, byCode = {}, byTop = {}, trend = {}, daily = {}, comments = [];
    let tot = 0, cnt = 0, total = 0;
    for (const r of rows) {
      let a = {}; try { a = JSON.parse(r.answers); } catch {}
      const t = trend[r.round_id] || (trend[r.round_id] = bucket()); t.count++;
      for (const [id, v] of Object.entries(a)) { const q = qm[id]; if (q && q.qtype === "scale" && v >= 1) { t.sum += v; t.n++; } }
      if (r.round_id !== rid) continue;
      total++; byGroup[r.role] = (byGroup[r.role] || 0) + 1;
      const bp = byPlan[r.plan_id || 0] || (byPlan[r.plan_id || 0] = { ...bucket(), name: r.plan_id ? planName[r.plan_id] || "-" : "ไม่ระบุสาย" }); bp.count++;
      const kc = r.class || "ไม่ระบุห้อง", bk = byClass[kc] || (byClass[kc] = bucket()); bk.count++;
      const kg = r.gender || "ไม่ระบุ", bg = byGender[kg] || (byGender[kg] = bucket()); bg.count++;
      const bc = r.code_id ? (byCode[r.code_id] || (byCode[r.code_id] = { ...bucket(), label: r.code_label, gkey: r.code_gkey })) : null; if (bc) bc.count++;
      for (const [id, v] of Object.entries(a)) {
        const q = qm[id]; if (!q) continue;
        q.resp++;
        if (q.qtype === "scale") {
          if (v === 0) { q.na++; continue; }
          q.sum += v; q.n++; q.dist[v - 1]++; tot += v; cnt++;
          for (const x of [bp, bk, bg, bc]) if (x) { x.sum += v; x.n++; }
          const tc = topOf(q.category_id), key = tc ? tc.id : 0;
          const bt = byTop[key] || (byTop[key] = { name: tc ? tc.name : "ไม่ระบุด้าน", sum: 0, n: 0, subs: {} }); bt.sum += v; bt.n++;
          const c = catById[q.category_id];
          if (c && tc && c.id !== tc.id) { const s = bt.subs[c.id] || (bt.subs[c.id] = { name: c.name, sum: 0, n: 0 }); s.sum += v; s.n++; }
        } else if (q.qtype === "single" || q.qtype === "multi") {
          for (const x of (Array.isArray(v) ? v : [v])) {
            const o = q.options.find(o => matchLabel(x, lab(o))); const k = o ? lab(o) : String(x);
            q.counts[k] = (q.counts[k] || 0) + 1;
          }
        } else if (q.qtype === "plan") { const k = planName[v] || String(v); q.counts[k] = (q.counts[k] || 0) + 1; }
        else if (q.qtype === "text" && q.texts.length < 300) q.texts.push({ t: v, group: r.role, plan: r.plan_name || "", at: r.created_at });
      }
      const d = (r.created_at || "").slice(0, 10); daily[d] = (daily[d] || 0) + 1;
      if (r.comment) comments.push({ student_id: r.student_id || "", role: r.role, plan: r.plan_name, text: r.comment, at: r.created_at });
    }
    let rate = [];
    try {
      const cw = cls ? " AND s.class=?" : "", cb = cls ? [cls] : [];
      const ro = (await DB.prepare("SELECT s.plan_id,COUNT(*) n FROM students s WHERE 1=1" + cw + " GROUP BY s.plan_id").bind(...cb).all()).results;
      const dn = (await DB.prepare("SELECT s.plan_id,r.role,COUNT(DISTINCT r.student_id) n FROM responses r JOIN students s ON s.student_id=r.student_id WHERE r.round_id=?" + cw + " GROUP BY s.plan_id,r.role").bind(rid, ...cb).all()).results;
      const m = {};
      ro.forEach(x => { if (plan && String(x.plan_id) !== plan) return; m[x.plan_id] = { name: x.plan_id ? planName[x.plan_id] : "ไม่ระบุสาย", roster: x.n, student: 0, parent: 0 }; });
      dn.forEach(x => { const e = m[x.plan_id]; if (e) e[x.role] = x.n; });
      rate = Object.values(m);
    } catch {}
    const classes = (await DB.prepare("SELECT DISTINCT class c FROM students WHERE class<>'' UNION SELECT DISTINCT class FROM responses WHERE class IS NOT NULL AND class<>'' ORDER BY 1").all()).results.map(x => x.c);
    const topOrder = catRows.filter(c => !c.parent_id).map(c => c.id).concat([0]);
    const bl = x => ({ count: x.count, avg: av(x) });
    return json({
      round: (rn.find(x => x.id === rid) || {}).name || "", rate, total, byGroup, overall: cnt ? tot / cnt : null, classes, groups, statuses,
      byPlan: Object.values(byPlan).map(p => ({ name: p.name, ...bl(p) })),
      byCat: topOrder.filter(k => byTop[k]).map(k => ({ name: byTop[k].name, n: byTop[k].n, avg: av(byTop[k]),
        subs: Object.values(byTop[k].subs).map(s => ({ name: s.name, n: s.n, avg: av(s) })) })),
      byClass: Object.entries(byClass).sort((a, b) => a[0].localeCompare(b[0], "th", { numeric: true })).map(([k, v]) => ({ name: k, ...bl(v) })),
      byGender: Object.entries(byGender).map(([k, v]) => ({ name: k, ...bl(v) })),
      byCode: Object.values(byCode).map(c => ({ label: c.label, gkey: c.gkey, ...bl(c) })),
      trend: rn.filter(x => trend[x.id]).map(x => ({ round: x.name, count: trend[x.id].count, avg: av(trend[x.id]) })),
      questions: Object.values(qm).filter(q => q.resp).map(q => ({
        id: q.id, text: q.text, qtype: q.qtype, for_groups: q.for_groups, cat: q.cat, sub: q.sub, resp: q.resp, n: q.n, na: q.na,
        avg: q.n ? q.sum / q.n : null, dist: q.dist,
        counts: q.qtype === "single" || q.qtype === "multi" || q.qtype === "plan" ? Object.entries(q.counts).sort((a, b) => b[1] - a[1]).map(([label, count]) => ({ label, count })) : [],
        texts: q.texts })),
      daily: Object.entries(daily).sort().slice(-14).map(([date, n]) => ({ date, n })),
      comments: comments.slice(0, 100),
    });
  }
  return json({ error: "unknown action" }, 400);
}

export async function onRequestPost({ request, env }) {
  if (!authed(request, env)) return json({ error: "unauthorized" }, 401);
  let b; try { b = await request.json(); } catch { return json({ error: "bad json" }, 400); }
  const DB = env.DB;
  switch (b.action) {
    case "round_save": {
      const name = String(b.name || "").trim().slice(0, 60);
      if (!name) return json({ error: "กรุณากรอกชื่อรอบ" }, 400);
      const status = b.status === "closed" ? "closed" : "open";
      if (b.id) await DB.prepare("UPDATE rounds SET name=?,status=? WHERE id=?").bind(name, status, Number(b.id)).run();
      else {
        const r = await DB.prepare("INSERT INTO rounds (name,status) VALUES (?,?)").bind(name, "open").run();
        await DB.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES ('current_round',?)").bind(String(r.meta.last_row_id)).run();
      }
      return json({ ok: true });
    }
    case "round_delete": {
      const id = Number(b.id);
      if (id === await curRound(DB)) return json({ error: "ลบรอบปัจจุบันไม่ได้" }, 400);
      const n = await DB.prepare("SELECT COUNT(*) n FROM responses WHERE round_id=?").bind(id).first();
      if (n.n) return json({ error: "รอบนี้มีข้อมูลผู้ตอบ ลบไม่ได้" }, 400);
      await DB.prepare("DELETE FROM rounds WHERE id=?").bind(id).run();
      await DB.prepare("DELETE FROM round_groups WHERE round_id=?").bind(id).run();
      return json({ ok: true });
    }
    case "category_save": {
      const name = String(b.name || "").trim().slice(0, 80);
      if (!name) return json({ error: "กรุณากรอกชื่อด้าน" }, 400);
      const sort = Number(b.sort) || 0; let parent = b.parent_id ? Number(b.parent_id) : null;
      if (parent) {
        if (b.id && Number(b.id) === parent) return json({ error: "เลือกตัวเองเป็นด้านหลักไม่ได้" }, 400);
        const p = await DB.prepare("SELECT parent_id FROM categories WHERE id=?").bind(parent).first();
        if (!p) return json({ error: "ไม่พบด้านหลัก" }, 400);
        if (p.parent_id) return json({ error: "ซ้อนได้สองชั้นเท่านั้น (ด้านหลัก > หมวดย่อย)" }, 400);
      }
      if (b.id) await DB.prepare("UPDATE categories SET name=?,sort=?,parent_id=? WHERE id=?").bind(name, sort, parent, Number(b.id)).run();
      else await DB.prepare("INSERT INTO categories (name,sort,parent_id) VALUES (?,?,?)").bind(name, sort, parent).run();
      return json({ ok: true });
    }
    case "category_delete":
      await DB.batch([DB.prepare("UPDATE questions SET category_id=NULL WHERE category_id=?").bind(Number(b.id)),
        DB.prepare("UPDATE categories SET parent_id=NULL WHERE parent_id=?").bind(Number(b.id)),
        DB.prepare("DELETE FROM categories WHERE id=?").bind(Number(b.id))]);
      return json({ ok: true });
    case "plan_save": {
      const name = String(b.name || "").trim().slice(0, 60);
      if (!name) return json({ error: "กรุณากรอกชื่อแผน" }, 400);
      const act = b.active ? 1 : 0, level = ["low", "high"].includes(b.level) ? b.level : "";
      if (b.id) await DB.prepare("UPDATE plans SET name=?,active=?,level=? WHERE id=?").bind(name, act, level, Number(b.id)).run();
      else await DB.prepare("INSERT INTO plans (name,active,level) VALUES (?,?,?)").bind(name, act, level).run();
      return json({ ok: true });
    }
    case "question_save": {
      const text = String(b.text || "").trim().slice(0, 400);
      if (!text) return json({ error: "กรุณากรอกข้อความคำถาม" }, 400);
      const qtype = ["scale", "single", "multi", "text", "plan"].includes(b.qtype) ? b.qtype : "scale";
      let options = null;
      if (qtype === "single" || qtype === "multi") {
        const arr = (Array.isArray(b.options) ? b.options : String(b.options || "").split("\n")).map(x => String(x).trim()).filter(Boolean).slice(0, 40);
        if (arr.length < 2) return json({ error: "ข้อเลือกต้องมีตัวเลือกอย่างน้อย 2 ตัว (พิมพ์ 1 บรรทัดต่อ 1 ตัวเลือก)" }, 400);
        options = JSON.stringify(arr);
      }
      let show = null;
      if (b.show_if && b.show_if.q) {
        const lst = (Array.isArray(b.show_if.in) ? b.show_if.in : String(b.show_if.in || "").split("\n")).map(x => String(x).trim()).filter(Boolean);
        if (!lst.length) return json({ error: "เงื่อนไขการแสดงต้องระบุคำตอบที่ทำให้ข้อนี้ขึ้น" }, 400);
        if (b.id && Number(b.show_if.q) === Number(b.id)) return json({ error: "เงื่อนไขอ้างอิงตัวเองไม่ได้" }, 400);
        show = JSON.stringify({ q: Number(b.show_if.q), in: lst });
      }
      const f = ["gender", ""].includes(b.field) ? b.field || "" : "";
      const vals = [b.plan_id ? Number(b.plan_id) : null, b.category_id ? Number(b.category_id) : null, text, Number(b.sort) || 0, b.active ? 1 : 0,
        qtype, options, listJoin(b.for_groups), listJoin(b.na_groups), listJoin(b.grades), show, b.required ? 1 : 0, f];
      if (b.id) await DB.prepare("UPDATE questions SET plan_id=?,category_id=?,text=?,sort=?,active=?,qtype=?,options=?,for_groups=?,na_groups=?,grades=?,show_if=?,required=?,field=? WHERE id=?").bind(...vals, Number(b.id)).run();
      else await DB.prepare("INSERT INTO questions (plan_id,category_id,text,sort,active,qtype,options,for_groups,na_groups,grades,show_if,required,field) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(...vals).run();
      return json({ ok: true });
    }
    case "seed_import": {
      const cats = Array.isArray(b.categories) ? b.categories.slice(0, 40) : [], qs = Array.isArray(b.questions) ? b.questions.slice(0, 30) : [];
      const stmts = [];
      if (b.deactivate_old) stmts.push(DB.prepare("UPDATE questions SET active=0 WHERE id<1000"));
      for (const c of cats) { if (!(c.id >= 100)) continue;
        stmts.push(DB.prepare("INSERT OR REPLACE INTO categories (id,name,sort,parent_id) VALUES (?,?,?,?)").bind(c.id, String(c.name).slice(0, 80), c.sort | 0, c.parent_id || null)); }
      for (const q of qs) { if (!(q.id >= 1000)) continue;
        stmts.push(DB.prepare("INSERT OR REPLACE INTO questions (id,plan_id,category_id,role,text,sort,active,qtype,options,for_groups,na_groups,grades,show_if,required,field) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .bind(q.id, null, q.category_id || null, "both", String(q.text).slice(0, 400), q.sort | 0, 1, q.qtype || "scale", q.options ? JSON.stringify(q.options) : null,
            listJoin(q.for_groups), listJoin(q.na_groups), listJoin(q.grades), q.show_if ? JSON.stringify(q.show_if) : null, q.required ? 1 : 0, q.field || "")); }
      if (stmts.length) await DB.batch(stmts);
      return json({ ok: true, categories: cats.length, questions: qs.length });
    }
    case "group_save": {
      const gkey = String(b.gkey || "").trim().toLowerCase(), name = String(b.name || "").trim().slice(0, 60);
      if (!/^[a-z][a-z0-9_]{1,19}$/.test(gkey)) return json({ error: "รหัสกลุ่มใช้ตัวอักษรอังกฤษพิมพ์เล็ก/ตัวเลข/_ 2–20 ตัว" }, 400);
      if (!name) return json({ error: "กรุณากรอกชื่อกลุ่ม" }, 400);
      const kind = ["roster", "code", "open"].includes(b.kind) ? b.kind : "code", icon = String(b.icon || "").slice(0, 8);
      if (["student", "parent"].includes(gkey) && kind !== "roster") return json({ error: "กลุ่มนักเรียน/ผู้ปกครองต้องยืนยันด้วยรหัสนักเรียนเท่านั้น" }, 400);
      if (kind === "roster" && !["student", "parent"].includes(gkey)) return json({ error: "กลุ่มที่ยืนยันด้วยรหัสนักเรียนมีได้เฉพาะ student และ parent" }, 400);
      const ex = await DB.prepare("SELECT gkey FROM rgroups WHERE gkey=?").bind(gkey).first();
      if (ex) await DB.prepare("UPDATE rgroups SET name=?,icon=?,kind=?,active=? WHERE gkey=?").bind(name, icon, kind, b.active ? 1 : 0, gkey).run();
      else {
        const m = await DB.prepare("SELECT COALESCE(MAX(sort),0)+1 s FROM rgroups").first();
        await DB.prepare("INSERT INTO rgroups (gkey,name,icon,kind,active,sort) VALUES (?,?,?,?,?,?)").bind(gkey, name, icon, kind, b.active ? 1 : 0, m.s).run();
      }
      return json({ ok: true });
    }
    case "round_group_set":
      await DB.prepare("INSERT OR REPLACE INTO round_groups (round_id,gkey,open) VALUES (?,?,?)").bind(Number(b.round_id), String(b.gkey), b.open ? 1 : 0).run();
      return json({ ok: true });
    case "code_save": {
      const label = String(b.label || "").trim().slice(0, 80);
      if (!label) return json({ error: "กรุณากรอกชื่อกลุ่มย่อย เช่น กลุ่มสาระภาษาไทย" }, 400);
      const g = await DB.prepare("SELECT kind FROM rgroups WHERE gkey=?").bind(String(b.gkey)).first();
      if (!g || g.kind === "roster") return json({ error: "เลือกกลุ่มที่ใช้รหัสเข้าร่วม" }, 400);
      const target = int0(b.target), maxUses = b.max_uses === "" || b.max_uses == null ? target : int0(b.max_uses);
      if (b.id) await DB.prepare("UPDATE codes SET gkey=?,label=?,target=?,max_uses=?,active=? WHERE id=?").bind(String(b.gkey), label, target, maxUses, b.active ? 1 : 0, Number(b.id)).run();
      else await insertCode(DB, String(b.gkey), label, target, maxUses);
      return json({ ok: true });
    }
    case "code_bulk": {
      const g = await DB.prepare("SELECT kind FROM rgroups WHERE gkey=?").bind(String(b.gkey)).first();
      if (!g || g.kind === "roster") return json({ error: "เลือกกลุ่มที่ใช้รหัสเข้าร่วม" }, 400);
      const lines = String(b.lines || "").split("\n").map(x => x.trim()).filter(Boolean).slice(0, 100); let n = 0;
      for (const ln of lines) {
        const [label, t] = ln.split(/[,\t]/).map(x => x.trim()); if (!label) continue;
        const target = int0(t); await insertCode(DB, String(b.gkey), label.slice(0, 80), target, target); n++;
      }
      return json({ ok: true, created: n });
    }
    case "code_regen": {
      for (let i = 0; i < 8; i++) {
        try { await DB.prepare("UPDATE codes SET code=? WHERE id=?").bind(newCode(), Number(b.id)).run(); return json({ ok: true }); }
        catch (e) { if (!String(e).includes("UNIQUE")) throw e; }
      }
      return json({ error: "สร้างรหัสไม่สำเร็จ" }, 500);
    }
    case "code_delete": {
      const u = await DB.prepare("SELECT COUNT(*) n FROM responses WHERE code_id=?").bind(Number(b.id)).first();
      if (u.n) { await DB.prepare("UPDATE codes SET active=0 WHERE id=?").bind(Number(b.id)).run(); return json({ ok: true, deactivated: true }); }
      await DB.prepare("DELETE FROM codes WHERE id=?").bind(Number(b.id)).run(); return json({ ok: true });
    }
    case "setting_save": {
      const gk = /^grades_[a-z][a-z0-9_]{1,19}$/.test(String(b.key));
      if (!gk && !["survey_open", "title", "school_name", "current_round", "consent_required", "consent_text"].includes(b.key)) return json({ error: "bad key" }, 400);
      if (gk && !/^([1-6](,[1-6]){0,5})?$/.test(String(b.value))) return json({ error: "ชั้นไม่ถูกต้อง" }, 400);
      if (b.key === "current_round" && !(await DB.prepare("SELECT id FROM rounds WHERE id=?").bind(Number(b.value)).first())) return json({ error: "ไม่พบรอบนี้" }, 400);
      await DB.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)").bind(b.key, String(b.value).slice(0, b.key === "consent_text" ? 2000 : 120)).run();
      return json({ ok: true });
    }
    case "students_import": {
      const rows = Array.isArray(b.rows) ? b.rows.slice(0, 150) : [];
      const norm = v => String(v == null ? "" : v).trim();
      const pm = {};
      const loadPlans = async () => { (await DB.prepare("SELECT id,name FROM plans").all()).results.forEach(p => { pm[p.name.trim().toLowerCase()] = p.id; }); };
      await loadPlans();
      if (b.create_plans) {   // สร้างสาย/แผนที่ยังไม่มีในระบบอัตโนมัติ
        const need = [...new Set(rows.map(r => norm(r.plan)).filter(n => n && !pm[n.toLowerCase()]))].slice(0, 20);
        if (need.length) { await DB.batch(need.map(n => DB.prepare("INSERT INTO plans (name,active) VALUES (?,1)").bind(n.slice(0, 60)))); await loadPlans(); }
      }
      const vals = [], errors = [];
      for (const r of rows) {
        const where = (r.file ? norm(r.file).slice(0, 50) + " " : "") + "แถว " + r.line;
        const id = norm(r.student_id);
        if (!/^[A-Za-z0-9\-]{3,20}$/.test(id)) { errors.push(where + ": รหัส \"" + id.slice(0, 20) + "\" ไม่ถูกต้อง"); continue; }
        const prefix = norm(r.prefix).slice(0, 20), first = norm(r.first).slice(0, 60), last = norm(r.last).slice(0, 60);
        let name = (prefix + first + (last ? " " + last : "")).trim();
        if (!name) name = norm(r.name).slice(0, 100);
        const grade = norm(r.grade).slice(0, 10), room = norm(r.room).slice(0, 10);
        const gl = /^\d+$/.test(grade) ? "ม." + grade : grade;
        const cls = (gl && room ? gl + "/" + room : norm(r.class).slice(0, 20) || gl).slice(0, 20);
        const pn = norm(r.plan); let pid = null;
        if (pn) { pid = pm[pn.toLowerCase()]; if (!pid) { errors.push(where + ": ไม่พบสาย/แผนการเรียน \"" + pn.slice(0, 40) + "\""); continue; } }
        const sq = norm(r.seq), seq = sq !== "" && Number.isFinite(Number(sq)) ? Math.trunc(Number(sq)) : null;
        vals.push([id, name, cls, pid, prefix || null, first || null, last || null, grade || null, room || null, seq]);
      }
      const stmts = [];
      for (let i = 0; i < vals.length; i += 9) {
        const part = vals.slice(i, i + 9);
        stmts.push(DB.prepare("INSERT INTO students (student_id,name,class,plan_id,prefix,first_name,last_name,grade,room,seq) VALUES " +
          part.map(() => "(?,?,?,?,?,?,?,?,?,?)").join(",") +
          " ON CONFLICT(student_id) DO UPDATE SET name=excluded.name,class=excluded.class,plan_id=excluded.plan_id,prefix=excluded.prefix,first_name=excluded.first_name,last_name=excluded.last_name,grade=excluded.grade,room=excluded.room,seq=excluded.seq").bind(...part.flat()));
      }
      if (stmts.length) await DB.batch(stmts);
      return json({ ok: true, saved: vals.length, errors: errors.slice(0, 50) });
    }
    case "student_save": {
      const norm = v => String(v == null ? "" : v).trim();
      const oid = norm(b.old_id), id = norm(b.student_id);
      if (!/^[A-Za-z0-9\-]{3,20}$/.test(id)) return json({ error: "รหัสนักเรียนไม่ถูกต้อง" }, 400);
      const ex = await DB.prepare("SELECT student_id FROM students WHERE student_id=?").bind(oid || id).first();
      if (oid && !ex) return json({ error: "ไม่พบนักเรียนเดิม (อาจถูกลบไปแล้ว)" }, 404);
      if (oid && oid !== id && await DB.prepare("SELECT 1 FROM students WHERE student_id=?").bind(id).first()) return json({ error: "รหัส " + id + " มีอยู่ในระบบแล้ว" }, 409);
      const prefix = norm(b.prefix).slice(0, 20), first = norm(b.first).slice(0, 60), last = norm(b.last).slice(0, 60);
      const name = (prefix + first + (last ? " " + last : "")).trim();
      if (!name) return json({ error: "กรุณากรอกชื่อ" }, 400);
      const grade = norm(b.grade).slice(0, 10), room = norm(b.room).slice(0, 10), gl = /^\d+$/.test(grade) ? "ม." + grade : grade;
      const cls = (gl && room ? gl + "/" + room : gl).slice(0, 20);
      let pid = null;
      if (b.plan_id !== "" && b.plan_id != null) { pid = Number(b.plan_id); if (!(await DB.prepare("SELECT id FROM plans WHERE id=?").bind(pid).first())) return json({ error: "ไม่พบสายนี้" }, 400); }
      const sq = norm(b.seq), seq = sq !== "" && Number.isFinite(Number(sq)) ? Math.trunc(Number(sq)) : null;
      const st = [];
      if (oid && oid !== id) {
        st.push(DB.prepare("UPDATE responses SET student_id=? WHERE student_id=?").bind(id, oid));
        st.push(DB.prepare("DELETE FROM students WHERE student_id=?").bind(oid));
      }
      st.push(DB.prepare("INSERT INTO students (student_id,name,class,plan_id,prefix,first_name,last_name,grade,room,seq) VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(student_id) DO UPDATE SET name=excluded.name,class=excluded.class,plan_id=excluded.plan_id,prefix=excluded.prefix,first_name=excluded.first_name,last_name=excluded.last_name,grade=excluded.grade,room=excluded.room,seq=excluded.seq")
        .bind(id, name, cls, pid, prefix || null, first || null, last || null, grade || null, room || null, seq));
      await DB.batch(st);
      return json({ ok: true });
    }
    case "student_delete":
      await DB.prepare("DELETE FROM students WHERE student_id=?").bind(String(b.student_id || "")).run();
      return json({ ok: true });
    case "students_clear":
      await DB.prepare("DELETE FROM students").run();
      return json({ ok: true });
    case "response_delete":
      await DB.prepare("DELETE FROM responses WHERE id=?").bind(Number(b.id)).run();
      return json({ ok: true });
    case "reset_responses":
      await DB.prepare("DELETE FROM responses WHERE round_id=?").bind(Number(b.round_id)).run();
      return json({ ok: true });
  }
  return json({ error: "unknown action" }, 400);
}
