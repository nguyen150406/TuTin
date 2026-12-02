import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, tokens } from './api';

export interface User { id: string; email: string; name: string; role: 'buyer' | 'seller' | 'admin'; sellerId?: string; budget?: { monthlyVnd: number; notes: string }; isDemo?: boolean }
interface Ctx {
  user: User | null; loading: boolean; cartCount: number; refreshCart: () => Promise<void>;
  login: (email: string, password: string) => Promise<User>; register: (b: { email: string; password: string; name: string; asSeller?: boolean; shopName?: string }) => Promise<User>;
  logout: () => void; setUser: (u: User | null) => void;
}
const C = createContext<Ctx>(null as unknown as Ctx);
/** Where each role lives. Seller and admin accounts never use the shopping area. */
export const roleHome = (role?: string) => (role === 'seller' ? '/seller' : role === 'admin' ? '/admin' : '/');
export const useApp = () => useContext(C);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const role = useRef<string | undefined>(undefined);
  const setUser = useCallback((u: User | null) => { role.current = u?.role; setUserState(u); }, []);
  const [loading, setLoading] = useState(Boolean(tokens.access));
  const [cartCount, setCartCount] = useState(0);

  const refreshCart = useCallback(async () => {
    if (!tokens.access || role.current !== 'buyer') { setCartCount(0); return; } // only buyers have a cart
    try { const c = await api('/cart'); setCartCount(c.items.reduce((s: number, i: any) => s + i.quantity, 0)); } catch { setCartCount(0); }
  }, []);

  useEffect(() => {
    if (!tokens.access) return;
    api('/auth/me').then((r) => { setUser(r.user); return refreshCart(); }).catch(() => tokens.clear()).finally(() => setLoading(false));
  }, [refreshCart]);

  const value = useMemo<Ctx>(() => ({
    user, loading, cartCount, refreshCart, setUser,
    login: async (email, password) => { const r = await api('/auth/login', { method: 'POST', body: { email, password } }); tokens.set(r.accessToken, r.refreshToken); setUser(r.user); await refreshCart(); return r.user; },
    register: async (b) => { const r = await api('/auth/register', { method: 'POST', body: b }); tokens.set(r.accessToken, r.refreshToken); setUser(r.user); return r.user; },
    logout: () => { tokens.clear(); setUser(null); setCartCount(0); },
  }), [user, loading, cartCount, refreshCart, setUser]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
