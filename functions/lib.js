// ตัวช่วยร่วมของ API: รูปแบบคำถาม เงื่อนไขการแสดง และการตรวจรหัสเข้าร่วม
export const parseJSON = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };
export const csv = s => String(s || "").split(",").map(x => x.trim()).filter(Boolean);
export const lab = o => String(o).replace(/^\*/, "");            // ตัวเลือกที่ขึ้นต้นด้วย * = "อื่น ๆ ระบุเอง"
export const isOther = o => String(o).startsWith("*");
export const matchLabel = (a, L) => a === L || (typeof a === "string" && a.startsWith(L + ": "));

export function shapeQ(r) {
  return {
    id: r.id, plan_id: r.plan_id == null ? null : r.plan_id, category_id: r.category_id == null ? null : r.category_id,
    qtype: r.qtype || "scale", options: parseJSON(r.options, []), for_groups: csv(r.for_groups), na_groups: csv(r.na_groups),
    grades: csv(r.grades), show_if: parseJSON(r.show_if, null), required: r.required == null ? 1 : r.required,
    field: r.field || "", text: r.text, sort: r.sort,
  };
}

/* คำถามที่ใช้กับผู้ตอบคนนี้ (กลุ่ม ชั้น สาย) ก่อนพิจารณาเงื่อนไขตามคำตอบ */
export function applicable(q, ctx) {
  if (q.for_groups.length && !q.for_groups.includes(ctx.group)) return false;
  if (q.plan_id != null && q.plan_id !== ctx.planId) return false;
  if (q.grades.length && !(ctx.grade && q.grades.includes(String(ctx.grade)))) return false;
  return true;
}

/* คำถามที่แสดงจริง (รวมเงื่อนไข show_if) -> Map(id -> true) */
export function visibleIds(qs, answers) {
  const byId = new Map(qs.map(q => [q.id, q])), memo = new Map();
  const vis = q => {
    if (memo.has(q.id)) return memo.get(q.id);
    memo.set(q.id, false);                                    // กันเงื่อนไขวนกลับ
    let ok = true;
    if (q.show_if) {
      const p = byId.get(Number(q.show_if.q));
      ok = !!p && vis(p) && showMatch(answers[p.id], q.show_if.in || []);
    }
    memo.set(q.id, ok); return ok;
  };
  const out = new Set(); qs.forEach(q => { if (vis(q)) out.add(q.id); }); return out;
}
export function showMatch(a, labels) {
  if (a == null) return false;
  const arr = Array.isArray(a) ? a : [a];
  return arr.some(x => labels.some(L => matchLabel(x, lab(L))));
}

/* ตรวจรหัสเข้าร่วม */
export async function loadCode(DB, code, roundId) {
  const c = await DB.prepare("SELECT * FROM codes WHERE code=? AND active=1").bind(String(code || "").trim().toUpperCase()).first();
  if (!c) return null;
  const u = await DB.prepare("SELECT COUNT(*) n FROM responses WHERE code_id=? AND round_id=?").bind(c.id, roundId).first();
  c.used = u ? u.n : 0; c.full = c.max_uses > 0 && c.used >= c.max_uses;
  return c;
}
export async function currentRound(DB) {
  const st = await DB.prepare("SELECT value FROM settings WHERE key='current_round'").first();
  if (!st) return null;
  return await DB.prepare("SELECT id,name,status FROM rounds WHERE id=?").bind(Number(st.value)).first();
}
export async function groupOpen(DB, gkey, roundId) {
  const g = await DB.prepare("SELECT * FROM rgroups WHERE gkey=? AND active=1").bind(gkey).first();
  if (!g) return null;
  const rg = await DB.prepare("SELECT open FROM round_groups WHERE round_id=? AND gkey=?").bind(roundId, gkey).first();
  return rg && rg.open === 0 ? null : g;
}
