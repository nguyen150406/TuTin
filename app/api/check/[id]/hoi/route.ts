import type { NextRequest } from "next/server";
import { clientOf } from "@/lib/check/client";
import { askFollowup } from "@/lib/check/followup";

// POST /api/check/[id]/hoi (F2): {question, history ≤ 6} → {answer, sources}. Không ghi câu hỏi vào DB / log.
// Handler POST luôn chạy theo request (không cần connection()).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ code: "loi_dau_vao", message: "Cần JSON {question, history}" }, { status: 400 });
  }
  const r = await askFollowup(id, body, { client: clientOf(req) });
  return Response.json(r.body, { status: r.status, headers: { "Cache-Control": "no-store" } });
}
