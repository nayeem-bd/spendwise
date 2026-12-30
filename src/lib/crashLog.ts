import { Platform } from 'react-native';

import { getDb } from './db/client';
import { getMeta, setMeta } from './db/meta';

// Keeps the last few errors on this device, so a crash on a phone can be
// reported (Settings → Copy problem report). Nothing is sent anywhere.

const KEY = 'crashes'; // about the device, kept on sign-out (see DEVICE_META_KEYS)
const KEEP = 10;

/** Drops what could be personal: SQL values (notes, names), quoted text, emails and amounts. */
export const redact = (text: string) =>
  text
    .replace(/\bparams:[\s\S]*$/i, 'params: …')
    .replace(/(["'“])[^"'”\n]*["'”]/g, '"…"')
    .replace(/\S+@\S+/g, '…')
    .replace(/[\d০-৯][\d০-৯.,]+/g, '#');

export function recordCrash(error: unknown): void {
  try {
    const e = error instanceof Error ? error : new Error(String(error));
    const stack = (e.stack ?? '').split('\n').filter((l) => /^\s*at |@/.test(l)).slice(0, 8).join('\n');
    const entry = `${new Date().toISOString()} ${Platform.OS}\n${redact(`${e.name}: ${e.message}`)}\n${stack}`;
    setMeta(getDb(), KEY, JSON.stringify([entry, ...readCrashes()].slice(0, KEEP)));
  } catch {
    // The database isn't open or is what failed: there is nowhere to keep it.
  }
}

export function readCrashes(): string[] {
  const raw = getMeta(getDb(), KEY);
  return raw ? (JSON.parse(raw) as string[]) : [];
}

/** Records uncaught errors and promise rejections, then lets the normal handling continue. */
export function installCrashLog(): void {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined') return;
    window.addEventListener('error', (e) => recordCrash(e.error ?? e.message));
    window.addEventListener('unhandledrejection', (e) => recordCrash(e.reason));
    return;
  }
  const previous = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    recordCrash(error);
    previous(error, isFatal);
  });
}
