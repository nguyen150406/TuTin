"use client";

import { BudgetSchema, type Budget } from "@/lib/personal/budget";
import { localStore } from "./local-store";

// Ngân sách cá nhân: chỉ lưu trên máy.

const store = localStore<Budget>("tutin:budget", (raw) => {
  const v = BudgetSchema.safeParse(raw);
  return v.success && (v.data.monthly || Object.keys(v.data.cats ?? {}).length) ? v.data : undefined;
});

export const readBudget = store.read;
export const useBudget = store.use;
export function saveBudget(b: Budget | undefined) {
  store.write(b && (b.monthly || Object.keys(b.cats ?? {}).length) ? BudgetSchema.parse(b) : undefined);
}
