"use client";

import { useEffect, useState } from "react";
import { budgetState, spendingOf, vnMonth, type BudgetState, type Spending } from "@/lib/personal/budget";
import { useBudget } from "./budget";
import type { OrderView } from "./cho-mau";
import { useOrders } from "./orders";

// Ngân sách + chi tiêu tháng này trên trình duyệt: hạn mức trên máy, chi tiêu tính từ đơn đã đặt (bỏ đơn mẫu).

export const ownOrders = (orders: OrderView[] | undefined) => (orders ?? []).filter((o) => !o.sample);

export function useSpend(pending?: { total: number; byCat: Record<string, number> }) {
  const budget = useBudget();
  const { orders } = useOrders({ live: false });
  // Giờ hiện tại chỉ đọc ở trình duyệt (trang dựng sẵn không được giữ một mốc giờ cố định).
  const [now, setNow] = useState<Date | undefined>();
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(new Date());
  }, []);
  const month = now ? vnMonth(now) : undefined;
  const spending: Spending | undefined = orders && month ? spendingOf(ownOrders(orders), month) : undefined;
  const state: BudgetState | undefined = spending && now ? budgetState(budget, spending, now, pending) : undefined;
  return { budget, orders, spending, state, month, now };
}
