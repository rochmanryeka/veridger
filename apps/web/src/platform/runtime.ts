/**
 * Tauri 2.0 & Web PWA Platform Runtime Abstraction Layer.
 * Centralizes all OS/browser-specific capabilities so wrapping into
 * Tauri 2.0 Android/iOS requires updating only this folder.
 */

export type PlatformKind = 'web' | 'pwa' | 'tauri';

export function isTauriRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  return '__TAURI_INTERNALS__' in window || '__TAURI__' in window;
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const matchStandalone = window.matchMedia?.('(display-mode: standalone)').matches;
  const iosStandalone = (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  return Boolean(matchStandalone || iosStandalone);
}

export function getPlatformKind(): PlatformKind {
  if (isTauriRuntime()) return 'tauri';
  if (isStandalonePwa()) return 'pwa';
  return 'web';
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window !== 'undefined') {
    const { hostname, protocol } = window.location;
    const isLocalDev =
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === 'tauri.localhost' ||
      protocol === 'tauri:';
    if (!isLocalDev) {
      return '';
    }
  }
  return 'http://localhost:8787';
}

export function triggerHaptic(kind: 'light' | 'success' | 'error' = 'light'): void {
  if (typeof navigator === 'undefined' || !('vibrate' in navigator)) return;
  try {
    if (kind === 'light') navigator.vibrate(10);
    else if (kind === 'success') navigator.vibrate([12, 30, 14]);
    else navigator.vibrate([25, 35, 25]);
  } catch {
    // Ignore unsupported vibration calls
  }
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function getOrCreateDeviceId(): string {
  const key = 'veridger_device_id';
  try {
    const existing = localStorage.getItem(key);
    if (existing) return existing;
    const created =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? `${getPlatformKind()}-${crypto.randomUUID()}`
        : `${getPlatformKind()}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `${getPlatformKind()}-ephemeral`;
  }
}
