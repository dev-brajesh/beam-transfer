import { useSyncExternalStore } from "react";

/**
 * This tab's transfer history.
 *
 * It lives in sessionStorage on purpose: the browser wipes it when the tab or
 * window closes, so a fresh open always starts empty, and no list of what a
 * visitor sent has to be kept in the cloud just to display it.
 *
 * The transfer records themselves are untouched: they stay in the database
 * for as long as their code or link needs to resolve.
 */
const STORAGE_KEY = "beam.history.v1";
const MAX_ENTRIES = 50;

export type HistoryKind = "file" | "message" | "link";
export type HistoryDirection = "sent" | "received";
export type HistoryStatus = "active" | "expired" | "downloaded";

export interface HistoryEntry {
  /** Unique per transfer. Received copies get their own id, so sending and receiving in one tab shows both. */
  id: string;
  direction: HistoryDirection;
  kind: HistoryKind;
  /** First file name, or "Message" / "Files". */
  title: string;
  /** File count and size, or the start of a message. */
  detail: string;
  /** The 6-digit code, when the transfer was sent or found with one. */
  code: string | null;
  /** The share URL, for transfers sent with a link. */
  url: string | null;
  /** Owner token of a server-stored transfer, so its page can be reopened. */
  token: string | null;
  /** Epoch ms. */
  createdAt: number;
  /** Epoch ms, or null when there is no known lifetime. */
  expiresAt: number | null;
  /** Epoch ms when receipt was confirmed; null while that is still pending. */
  downloadedAt: number | null;
}

const EMPTY: HistoryEntry[] = [];
const KINDS: HistoryKind[] = ["file", "message", "link"];

let cache: HistoryEntry[] | null = null;
const listeners = new Set<() => void>();

function isEntry(value: unknown): value is HistoryEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as Record<string, unknown>;
  return typeof entry.id === "string" && typeof entry.createdAt === "number" && KINDS.includes(entry.kind as HistoryKind);
}

function load(): HistoryEntry[] {
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
  } catch {
    // Unreadable or blocked storage: start with an empty history rather than failing.
    return [];
  }
}

/** The current list. Read from storage once, then kept in step with every change. */
function current(): HistoryEntry[] {
  if (cache === null) cache = load();
  return cache;
}

function save(next: HistoryEntry[]): void {
  cache = next;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: the list still lives for as long as this page does.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): HistoryEntry[] {
  return current();
}

/** Every transfer in this tab, newest first. */
export function getHistory(): HistoryEntry[] {
  return current();
}

/** Adds one transfer. Does nothing outside the browser or if it is already listed. */
export function addHistoryEntry(entry: HistoryEntry): void {
  if (typeof window === "undefined") return;
  if (current().some((existing) => existing.id === entry.id)) return;
  save([entry, ...current()].slice(0, MAX_ENTRIES));
}

/** The other device confirmed receipt. */
export function markHistoryDownloaded(id: string): void {
  if (typeof window === "undefined") return;
  const list = current();
  const index = list.findIndex((entry) => entry.id === id);
  if (index < 0 || list[index].downloadedAt !== null) return;
  const next = [...list];
  next[index] = { ...next[index], downloadedAt: Date.now() };
  save(next);
}

/** The code stopped working before its timer ran out (for example the sender closed that screen). */
export function expireHistoryEntry(id: string): void {
  if (typeof window === "undefined") return;
  const list = current();
  const index = list.findIndex((entry) => entry.id === id);
  if (index < 0 || list[index].downloadedAt !== null) return;
  if (list[index].expiresAt !== null && list[index].expiresAt <= Date.now()) return;
  const next = [...list];
  next[index] = { ...next[index], expiresAt: Date.now() };
  save(next);
}

/** Empties the list for this tab. The transfers themselves are not affected. */
export function clearHistory(): void {
  if (typeof window === "undefined") return;
  save([]);
}

export function historyStatus(entry: HistoryEntry, now: number = Date.now()): HistoryStatus {
  if (entry.downloadedAt !== null) return "downloaded";
  if (entry.expiresAt !== null && entry.expiresAt <= now) return "expired";
  return "active";
}

/** React binding: re-renders whenever the list changes. Empty during server rendering. */
export function useHistory(): HistoryEntry[] {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}
