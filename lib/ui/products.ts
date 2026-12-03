"use client";

import { useEffect, useState } from "react";
import { fetchProducts, type MiniProduct } from "./cho-mau";

// Thông tin gọn của các món (giỏ hàng, thanh toán, yêu thích): tải theo lô, nhớ trong phiên.

const cache = new Map<string, MiniProduct>();

export function useMiniProducts(ids: string[]): { products: Map<string, MiniProduct>; loading: boolean; error?: string } {
  const key = [...new Set(ids)].sort().join(",");
  const [state, setState] = useState<{ key: string; error?: string }>({ key: "" });
  useEffect(() => {
    const need = key ? key.split(",").filter((id) => !cache.has(id)) : [];
    if (!need.length) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({ key });
      return;
    }
    let alive = true;
    (async () => {
      try {
        for (let i = 0; i < need.length; i += 60) for (const p of await fetchProducts(need.slice(i, i + 60))) cache.set(p.id, p);
        if (alive) setState({ key });
      } catch (e) {
        if (alive) setState({ key, error: e instanceof Error ? e.message : "Không tải được sản phẩm" });
      }
    })();
    return () => {
      alive = false;
    };
  }, [key]);
  const products = new Map(ids.flatMap((id) => (cache.has(id) ? [[id, cache.get(id)!] as const] : [])));
  return { products, loading: state.key !== key, error: state.error };
}
