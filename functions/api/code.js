// GET /api/code?code=XXXXX : ตรวจรหัสเข้าร่วมของกลุ่ม (ครู ผู้บริหาร ฯลฯ)
import { loadCode, currentRound, groupOpen } from "../lib.js";
const json = (d, s = 200) => new Response(JSON.stringify(d), { status: s, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export async function onRequestGet({ request, env }) {
  const code = new URL(request.url).searchParams.get("code") || "";
  const round = await currentRound(env.DB);
  if (!round || round.status !== "open") return json({ ok: false, error: "ขณะนี้ปิดรับแบบสอบถาม" });
  const c = await loadCode(env.DB, code, round.id);
  if (!c) return json({ ok: false, error: "รหัสไม่ถูกต้องหรือถูกปิดใช้งาน" });
  const g = await groupOpen(env.DB, c.gkey, round.id);
  if (!g) return json({ ok: false, error: "กลุ่มนี้ปิดรับในรอบนี้" });
  if (c.full) return json({ ok: false, error: "รหัสนี้ถูกใช้ครบจำนวนแล้ว กรุณาติดต่อผู้ดูแล" });
  return json({ ok: true, gkey: c.gkey, label: c.label, code: c.code });
}
