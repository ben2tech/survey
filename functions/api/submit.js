// POST /api/submit
import { shapeQ, applicable, visibleIds, lab, isOther, matchLabel, loadCode, currentRound, groupOpen } from "../lib.js";
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json" } });

async function verifyTurnstile(token, secret, ip) {
  const f = new FormData();
  f.append("secret", secret); f.append("response", token || ""); if (ip) f.append("remoteip", ip);
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: f });
    return !!(await r.json()).success;
  } catch { return false; }
}
const bad = (m, s = 400) => json({ error: m }, s);

export async function onRequestPost({ request, env }) {
  let b;
  try { b = await request.json(); } catch { return bad("ข้อมูลไม่ถูกต้อง"); }
  const DB = env.DB;

  const st = Object.fromEntries((await DB.prepare("SELECT key,value FROM settings").all()).results.map(r => [r.key, r.value]));
  const round = await currentRound(DB);
  if (st.survey_open === "0" || !round || round.status !== "open") return bad("ขณะนี้ปิดรับแบบสอบถาม", 403);
  if (st.consent_required !== "0" && b.consent !== true) return bad("กรุณายินยอมประกาศความเป็นส่วนตัวก่อน");
  if (env.TURNSTILE_SECRET && !(await verifyTurnstile(b.cf_token, env.TURNSTILE_SECRET, request.headers.get("CF-Connecting-IP"))))
    return bad("ยืนยันตัวตนไม่ผ่าน กรุณาลองใหม่");

  const gkey = String(b.group || "");
  const grp = await groupOpen(DB, gkey, round.id);
  if (!grp) return bad("กลุ่มผู้ตอบนี้ปิดรับในรอบนี้", 403);

  /* ยืนยันตัวตนตามประเภทกลุ่ม */
  let sid = null, ctx = { group: gkey, grade: null, planId: null }, cls = null, gender = null, codeId = null;
  if (grp.kind === "roster") {
    sid = String(b.student_id || "").trim();
    if (!/^[A-Za-z0-9\-]{3,20}$/.test(sid)) return bad("รหัสนักเรียนไม่ถูกต้อง");
    const s = await DB.prepare("SELECT plan_id,class,grade,prefix FROM students WHERE student_id=?").bind(sid).first();
    if (!s) return bad("ไม่พบรหัสนักเรียนนี้ในระบบ กรุณาตรวจสอบรหัสหรือติดต่อครู", 403);
    ctx.planId = s.plan_id != null ? s.plan_id : (Number.isInteger(Number(b.plan_id)) ? Number(b.plan_id) : null);
    ctx.grade = s.grade || null; cls = s.class || null;
    const allow = String(st["grades_" + gkey] || "").split(",").filter(Boolean);
    if (allow.length && !(ctx.grade && allow.includes(String(ctx.grade)))) return bad("แบบสอบถามนี้เปิดให้เฉพาะนักเรียนชั้น ม." + allow.join(", ม.") + " เท่านั้น", 403);
    gender = /^(เด็กชาย|นาย)$/.test(s.prefix || "") ? "ชาย" : /^(เด็กหญิง|นางสาว|นาง)$/.test(s.prefix || "") ? "หญิง" : null;
    const plan = ctx.planId == null ? null : await DB.prepare("SELECT id FROM plans WHERE id=? AND active=1").bind(ctx.planId).first();
    if (!plan) return bad("ยังไม่ได้กำหนดสายการเรียนของรหัสนี้");
  } else if (grp.kind === "code") {
    const c = await loadCode(DB, b.code, round.id);
    if (!c || c.gkey !== gkey) return bad("รหัสเข้าร่วมไม่ถูกต้อง", 403);
    if (c.full) return bad("รหัสนี้ถูกใช้ครบจำนวนแล้ว กรุณาติดต่อผู้ดูแล", 403);
    codeId = c.id;
  }

  /* คำถามที่ต้องตอบ */
  const all = (await DB.prepare("SELECT * FROM questions WHERE active=1 ORDER BY sort,id").all()).results.map(shapeQ);
  const qs = all.filter(q => applicable(q, ctx));
  if (!qs.length) return bad("ยังไม่มีแบบสอบถามสำหรับกลุ่มนี้");
  const a = b.answers && typeof b.answers === "object" ? b.answers : {};
  const vis = visibleIds(qs, a), clean = {};
  let planFromAnswer = null;

  for (const q of qs) {
    if (!vis.has(q.id)) continue;
    const v = a[q.id], empty = v == null || v === "" || (Array.isArray(v) && !v.length);
    if (empty) { if (q.required) return bad("กรุณาตอบให้ครบทุกข้อที่จำเป็น"); continue; }
    switch (q.qtype) {
      case "scale":
        if (!Number.isInteger(v) || v < 0 || v > 5 || (v === 0 && !q.na_groups.includes(gkey))) return bad("คำตอบไม่ถูกต้อง");
        clean[q.id] = v; break;
      case "single": {
        const ok = typeof v === "string" && q.options.some(o => isOther(o) ? matchLabel(v, lab(o)) : v === lab(o));
        if (!ok) return bad("คำตอบไม่ถูกต้อง"); clean[q.id] = v.slice(0, 200);
        if (q.field === "gender" && (v === "ชาย" || v === "หญิง")) gender = v;
        break;
      }
      case "multi": {
        if (!Array.isArray(v) || v.length > q.options.length) return bad("คำตอบไม่ถูกต้อง");
        const okAll = v.every(x => typeof x === "string" && q.options.some(o => isOther(o) ? matchLabel(x, lab(o)) : x === lab(o)));
        if (!okAll) return bad("คำตอบไม่ถูกต้อง"); clean[q.id] = [...new Set(v.map(x => x.slice(0, 200)))]; break;
      }
      case "text":
        if (typeof v !== "string") return bad("คำตอบไม่ถูกต้อง");
        if (v.trim()) clean[q.id] = v.trim().slice(0, 1500); else if (q.required) return bad("กรุณาตอบให้ครบทุกข้อที่จำเป็น");
        break;
      case "plan": {
        const pid = Number(v), p = await DB.prepare("SELECT id FROM plans WHERE id=? AND active=1").bind(pid).first();
        if (!p) return bad("สายการเรียนไม่ถูกต้อง"); clean[q.id] = pid; planFromAnswer = pid; break;
      }
      default: return bad("ประเภทคำถามไม่ถูกต้อง");
    }
  }
  if (!Object.keys(clean).length) return bad("ไม่พบคำตอบ");

  try {
    await DB.prepare("INSERT INTO responses (round_id, student_id, plan_id, role, class, grade, gender, code_id, answers) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(round.id, sid, ctx.planId != null ? ctx.planId : planFromAnswer, gkey, cls, ctx.grade, gender, codeId, JSON.stringify(clean)).run();
  } catch (e) {
    if (String(e).includes("UNIQUE")) return bad("รหัสนี้ได้ตอบแบบสอบถามในฐานะนี้แล้ว (ในรอบนี้)", 409);
    return bad("บันทึกข้อมูลไม่สำเร็จ", 500);
  }
  return json({ ok: true });
}
