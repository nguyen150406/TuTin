import { describe, expect, it } from "vitest";
import { SAMPLE_NEN_MUA } from "@/lib/schema/fixtures";
import { encodeEvent, type CheckEvent } from "@/lib/schema/events";
import { readEvents } from "./use-check";

// Đổi mục trên menu (hoặc về ô nhập) giữa lúc lượt cũ đang chạy: sự kiện muộn của lượt cũ không được hiện đè lên mục mới (03/12).

const ID = "6b0c3c1e-0000-4000-8000-000000000001";
const enc = new TextEncoder();

/** Luồng SSE giả: đẩy từng khung khi được đọc; `before(i)` chạy ngay trước khi trả khung thứ i. */
function stream(frames: CheckEvent[], before: (i: number) => void = () => {}) {
  let i = 0;
  return new ReadableStream<Uint8Array>({
    pull(c) {
      if (i >= frames.length) return c.close();
      before(i);
      c.enqueue(enc.encode(encodeEvent(frames[i++])));
    },
  });
}

const FRAMES: CheckEvent[] = [
  { event: "accepted", data: { check_id: ID, cached: false } },
  { event: "result", data: SAMPLE_NEN_MUA },
  { event: "done", data: {} },
];

describe("readEvents", () => {
  it("lượt vẫn đang xem: đọc hết, báo đã xong", async () => {
    const got: string[] = [];
    const out = await readEvents(stream(FRAMES), (e) => got.push(e.event), () => true);
    expect(got).toEqual(["accepted", "result", "done"]);
    expect(out).toEqual({ finished: true, stale: false });
  });

  it("người dùng đổi mục sau sự kiện đầu: bỏ kết quả muộn, dừng đọc, không hỏi lại", async () => {
    const got: string[] = [];
    let current = true;
    const out = await readEvents(stream(FRAMES, (i) => i === 1 && (current = false)), (e) => got.push(e.event), () => current);
    expect(got).toEqual(["accepted"]);
    expect(out.stale).toBe(true);
  });
});
