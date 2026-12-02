"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchOrders, type OrderView } from "./cho-mau";

// Danh sách đơn của máy này, tự tải lại khi còn đơn đang xử lý (sàn mô phỏng đổi trạng thái theo giây).

const EVENT = "chomau-orders-changed";
export const ordersChanged = () => window.dispatchEvent(new Event(EVENT));

export function useOrders(opts: { live?: boolean } = {}) {
  const [orders, setOrders] = useState<OrderView[] | undefined>();
  const [error, setError] = useState<string | undefined>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const load = useCallback(async () => {
    try {
      const list = await fetchOrders();
      setOrders(list);
      setError(undefined);
      return list;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được đơn");
      return undefined;
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      const list = await load();
      if (!alive || !opts.live) return;
      const busy = list?.some((o) => (o.status !== "da_giao" && o.status !== "da_huy") || (o.return && o.return.status !== "dong_y" && o.return.status !== "da_huy"));
      timer.current = setTimeout(tick, busy ? 5000 : 30000);
    };
    void tick();
    const onChange = () => void load();
    window.addEventListener(EVENT, onChange);
    return () => {
      alive = false;
      clearTimeout(timer.current);
      window.removeEventListener(EVENT, onChange);
    };
  }, [load, opts.live]);

  return { orders, error, reload: load };
}
