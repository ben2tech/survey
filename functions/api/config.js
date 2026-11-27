// GET /api/config (สาธารณะ)
import { shapeQ, currentRound } from "../lib.js";
export async function onRequestGet({ env }) {
  const DB = env.DB;
  const [p, q, c, s, g] = await Promise.all([
    DB.prepare("SELECT id,name,level FROM plans WHERE active=1 ORDER BY id").all(),
    DB.prepare("SELECT * FROM questions WHERE active=1 ORDER BY sort,id").all(),
    DB.prepare("SELECT id,name,parent_id,sort FROM categories ORDER BY sort,id").all(),
    DB.prepare("SELECT key,value FROM settings").all(),
    DB.prepare("SELECT gkey,name,icon,kind FROM rgroups WHERE active=1 ORDER BY sort,gkey").all(),
  ]);
  const st = Object.fromEntries(s.results.map(r => [r.key, r.value]));
  const round = await currentRound(DB);
  let groups = g.results.map(x => ({ ...x, grades: String(st["grades_" + x.gkey] || "").split(",").filter(Boolean) }));
  if (round) {
    const off = new Set((await DB.prepare("SELECT gkey FROM round_groups WHERE round_id=? AND open=0").bind(round.id).all()).results.map(x => x.gkey));
    groups = groups.filter(x => !off.has(x.gkey));
  }
  return new Response(JSON.stringify({
    plans: p.results, categories: c.results, groups,
    questions: q.results.map(r => { const o = shapeQ(r); delete o.sort; return o; }),
    open: st.survey_open !== "0" && !!round && round.status === "open",
    round: round ? round.name : "", school: st.school_name || "",
    title: st.title || "แบบสอบถามความพึงพอใจในการเรียน",
    consent_required: st.consent_required !== "0", consent_text: st.consent_text || "",
    turnstile: env.TURNSTILE_SITE_KEY || "",
  }), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
