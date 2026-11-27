// GET /api/lookup?id=12345 : ค้นหานักเรียนจากรายชื่อ (ชื่อ ห้อง สาย ชั้น) และสถานะการตอบในรอบปัจจุบัน
const json = d => new Response(JSON.stringify(d), { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function onRequestGet({ request, env }) {
  const id = (new URL(request.url).searchParams.get("id") || "").trim();
  let s = null; const done = { student: false, parent: false };
  try {
    const st = Object.fromEntries((await env.DB.prepare("SELECT key,value FROM settings").all()).results.map(r => [r.key, r.value]));
    s = await env.DB.prepare("SELECT name,class,plan_id,seq,grade FROM students WHERE student_id=?").bind(id).first();
    if (s && st.current_round) {
      const r = await env.DB.prepare("SELECT role FROM responses WHERE round_id=? AND student_id=?").bind(Number(st.current_round), id).all();
      r.results.forEach(x => { if (x.role in done) done[x.role] = true; });
    }
  } catch {}
  return json({ found: !!s, required: true, name: s ? s.name || "" : "", class: s ? s.class || "" : "", grade: s ? s.grade || "" : "",
    plan_id: s ? s.plan_id : null, no: s ? s.seq : null, done });
}
