"use client";

import { useSyncExternalStore } from "react";
import type { Block, Memory, Usage } from "@/lib/assistant/types";

// Hội thoại với trợ lý TuTin: giữ trong bộ nhớ trang (đi qua các trang của sàn không mất) và sessionStorage
// (tải lại trang vẫn còn). Không gửi lên server ngoài vài lượt gần nhất kèm câu hỏi mới.

export type ChatMsg = {
  id: string;
  role: "user" | "assistant";
  text?: string;
  blocks?: Block[];
  usage?: Usage;
  pending?: boolean;
  error?: string;
  /** Lượt kiểm chứng đã bắt đầu từ khối "check" (để mở lại không chạy lại). */
  checks?: Record<number, string>;
  at: number;
};

type State = { open: boolean; msgs: ChatMsg[]; memory?: Memory; stats: { turns: number; free: number; tokens: number } };

const KEY = "tutin:chat";
const MAX = 40;
let state: State = { open: false, msgs: [], stats: { turns: 0, free: 0, tokens: 0 } };
let loaded = false;
const subs = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw) {
      const v = JSON.parse(raw) as Partial<State>;
      state = { open: false, msgs: (v.msgs ?? []).filter((m) => !m.pending), memory: v.memory, stats: v.stats ?? state.stats };
    }
  } catch {}
}

function emit() {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ msgs: state.msgs.filter((m) => !m.pending).slice(-MAX), memory: state.memory, stats: state.stats }));
  } catch {}
  subs.forEach((f) => f());
}

export function chatState(): State {
  load();
  return state;
}

const SERVER: State = { open: false, msgs: [], stats: { turns: 0, free: 0, tokens: 0 } };

export function useChat(): State {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    chatState,
    () => SERVER,
  );
}

export function setOpen(open: boolean) {
  load();
  if (state.open === open) return;
  state = { ...state, open };
  subs.forEach((f) => f());
}

export function pushMsg(m: ChatMsg) {
  load();
  state = { ...state, msgs: [...state.msgs, m].slice(-MAX) };
  emit();
}

export function patchMsg(id: string, patch: Partial<ChatMsg>) {
  state = { ...state, msgs: state.msgs.map((m) => (m.id === id ? { ...m, ...patch } : m)) };
  emit();
}

export function setMemory(memory: Memory | undefined, usage?: Usage) {
  const stats = usage ? { turns: state.stats.turns + 1, free: state.stats.free + (usage.llm_calls === 0 ? 1 : 0), tokens: state.stats.tokens + usage.tokens_in + usage.tokens_out } : state.stats;
  state = { ...state, memory: memory ?? state.memory, stats };
  emit();
}

export function clearChat() {
  state = { ...state, msgs: [], memory: undefined };
  emit();
}

export const newId = () => Math.random().toString(36).slice(2, 10);
