// SPDX-License-Identifier: GPL-2.0-only
import { useSyncExternalStore } from "react";

export interface Atom<T> {
  get(): T;
  set(next: T): void;
  update(fn: (prev: T) => T): void;
  subscribe(listener: () => void): () => void;
}

export function atom<T>(initial: T): Atom<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next: T) => {
      if (Object.is(value, next)) return;
      value = next;
      for (const l of [...listeners]) l();
    },
    update: (fn: (prev: T) => T) => {
      const next = fn(value);
      if (Object.is(value, next)) return;
      value = next;
      for (const l of [...listeners]) l();
    },
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

export function useStore<T>(a: Atom<T>): T {
  return useSyncExternalStore(a.subscribe, a.get, a.get);
}

export function lsGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function lsSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage quota / private mode
  }
}

export function lsDel(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function lsJson<T>(key: string, fallback: T): T {
  const raw = lsGet(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function lsBool(key: string, fallback: boolean): boolean {
  const raw = lsGet(key);
  if (raw === "true") return true;
  if (raw === "false") return false;
  return fallback;
}

export function lsNum(key: string, fallback: number): number {
  const raw = lsGet(key);
  if (raw === null) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}
