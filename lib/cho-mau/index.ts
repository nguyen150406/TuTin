import { getDb } from "@/lib/db";
import { serverSecret } from "@/lib/family";
import { dbChoMauStore, memoryChoMauStore, type ChoMauDeps, type ChoMauStore } from "./service";

// Chợ Mẫu luôn bật (không cần khóa ngoài). Không có DB → kho bộ nhớ (mất yêu cầu khi khởi động lại).

const g = globalThis as unknown as { __tutinChoMau?: ChoMauStore };

export function choMauStore(): ChoMauStore {
  const db = getDb();
  if (db) return dbChoMauStore(db);
  g.__tutinChoMau ??= memoryChoMauStore();
  return g.__tutinChoMau;
}

export function choMauDeps(): ChoMauDeps {
  return { store: choMauStore(), secret: serverSecret() };
}
