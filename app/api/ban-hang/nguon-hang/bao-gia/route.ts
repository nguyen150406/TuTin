import { bhError, noStore, parseBody, requireAccount } from "@/lib/ban-hang/http";
import { addQuote, QuoteInput } from "@/lib/ban-hang/sourcing";

// POST → ghi báo giá mới của một nhà cung cấp cho một SKU (giữ báo giá cũ làm lịch sử giá).
export async function POST(req: Request) {
  try {
    const { db, account } = await requireAccount();
    const b = await parseBody(req, QuoteInput);
    return Response.json(await addQuote(db, account.id, b), { headers: noStore });
  } catch (e) {
    return bhError(e, "quote_save");
  }
}
