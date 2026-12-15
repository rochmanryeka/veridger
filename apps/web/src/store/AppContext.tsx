import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getMonthKey, type Transaction } from '@veridger/shared';
import { clearAllLocalData, ensureSeeded, enqueueAllLocalForCloudMerge, hasLocalUserData } from '../db/repository';
import {
  completeGoogleCallbackIfPresent,
  loadStoredSession,
  saveStoredSession,
  type StoredAuthSession,
} from '../platform/authBridge';
import {
  fetchServerCapabilities,
  revokeServerRefreshToken,
  type ServerCapabilities,
} from '../sync/apiClient';
import { syncEngine, type SyncSnapshot } from '../sync/syncEngine';

export type ThemeMode = 'system' | 'light' | 'dark';
export type AppTab = 'home' | 'transactions' | 'reports' | 'plans';
export type TransactionsViewMode = 'list' | 'calendar';
export type AiCaptureMode = 'voice' | 'receipt';

export interface ToastNotice {
  id: number;
  message: string;
  tone?: 'default' | 'success' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

export type TransactionSheetType = Transaction['type'] | 'debt';

export interface TransactionSheetState {
  open: boolean;
  editing: Transaction | null;
  presetDateKey?: string | null;
  presetType?: TransactionSheetType;
}

interface AppContextValue {
  ready: boolean;
  themeMode: ThemeMode;
  resolvedTheme: 'light' | 'dark';
  setThemeMode: (mode: ThemeMode) => void;
  hideBalances: boolean;
  toggleHideBalances: () => void;
  voiceAutoRecord: boolean;
  setVoiceAutoRecord: (enabled: boolean) => void;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  txViewMode: TransactionsViewMode;
  setTxViewMode: (mode: TransactionsViewMode) => void;
  openCalendarForMonth: (monthKey?: string) => void;
  activeMonth: string;
  setActiveMonth: (monthKey: string) => void;
  session: StoredAuthSession | null;
  setAuthSession: (session: StoredAuthSession | null, opts?: { mergeLocal?: boolean }) => Promise<void>;
  authError: string | null;
  clearAuthError: () => void;
  capabilities: ServerCapabilities;
  refreshCapabilities: () => Promise<void>;
  syncSnapshot: SyncSnapshot;
  txSheet: TransactionSheetState;
  openNewTransaction: (opts?: { presetDateKey?: string | null; presetType?: TransactionSheetType }) => void;
  openEditTransaction: (tx: Transaction) => void;
  closeTxSheet: () => void;
  voiceSheetOpen: boolean;
  voiceSheetMode: AiCaptureMode;
  setVoiceSheetMode: (mode: AiCaptureMode) => void;
  openVoiceSheet: (mode?: AiCaptureMode) => void;
  closeVoiceSheet: () => void;
  syncSheetOpen: boolean;
  openSyncSheet: () => void;
  closeSyncSheet: () => void;
  settingsSheetOpen: boolean;
  openSettingsSheet: () => void;
  closeSettingsSheet: () => void;
  toast: ToastNotice | null;
  showToast: (notice: Omit<ToastNotice, 'id'>) => void;
  dismissToast: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const DEFAULT_SYNC_SNAPSHOT: SyncSnapshot = {
  state: 'local',
  pendingCount: 0,
  failedCount: 0,
  lastSyncedAt: null,
  lastError: null,
  isOnline: true,
  isAuthenticated: false,
};

const DEFAULT_CAPABILITIES: ServerCapabilities = {
  reachable: false,
  storage: 'unknown',
  googleOAuthConfigured: false,
  googleClientId: import.meta.env.VITE_GOOGLE_CLIENT_ID || null,
  devAuthEnabled: import.meta.env.VITE_ENABLE_DEV_AUTH === 'true',
  restrictedAccess: false,
  geminiConfigured: false,
  geminiModel: 'veridger-local-id-v1',
};

const LAST_USER_EMAIL_KEY = 'veridger_last_user_email';

function readPref<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [themeMode, setThemeModeState] = useState<ThemeMode>(() => readPref<ThemeMode>('veridger_theme', 'system'));
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)').matches : false,
  );
  const [hideBalances, setHideBalances] = useState<boolean>(() => readPref('veridger_hide_balances', false));
  const [voiceAutoRecord, setVoiceAutoRecordState] = useState<boolean>(() => readPref('veridger_voice_auto', true));
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [txViewMode, setTxViewMode] = useState<TransactionsViewMode>('calendar');
  const [activeMonth, setActiveMonth] = useState<string>(() => getMonthKey(new Date()));

  const [session, setSessionState] = useState<StoredAuthSession | null>(() => loadStoredSession());
  const [authError, setAuthError] = useState<string | null>(null);
  const [capabilities, setCapabilities] = useState<ServerCapabilities>(DEFAULT_CAPABILITIES);
  const [syncSnapshot, setSyncSnapshot] = useState<SyncSnapshot>(DEFAULT_SYNC_SNAPSHOT);

  const [txSheet, setTxSheet] = useState<TransactionSheetState>({ open: false, editing: null });
  const [voiceSheetOpen, setVoiceSheetOpen] = useState(false);
  const [voiceSheetMode, setVoiceSheetMode] = useState<AiCaptureMode>('voice');
  const [syncSheetOpen, setSyncSheetOpen] = useState(false);
  const [settingsSheetOpen, setSettingsSheetOpen] = useState(false);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const resolvedTheme: 'light' | 'dark' = themeMode === 'system' ? (systemDark ? 'dark' : 'light') : themeMode;

  const showToast = useCallback((notice: Omit<ToastNotice, 'id'>) => {
    const id = Date.now();
    setToast({ ...notice, id });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, notice.actionLabel ? 5500 : 3200);
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  // Theme application + PWA dynamic theme-color meta tag
  useEffect(() => {
    const mql = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.setAttribute('data-theme', 'dark');
    } else {
      root.removeAttribute('data-theme');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolvedTheme === 'dark' ? '#0B0D0C' : '#F6F7F5');
    }
  }, [resolvedTheme]);

  const setThemeMode = useCallback((mode: ThemeMode) => {
    setThemeModeState(mode);
    try {
      localStorage.setItem('veridger_theme', JSON.stringify(mode));
    } catch {
      // Ignore
    }
  }, []);

  const toggleHideBalances = useCallback(() => {
    setHideBalances((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('veridger_hide_balances', JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const setVoiceAutoRecord = useCallback((enabled: boolean) => {
    setVoiceAutoRecordState(enabled);
    try {
      localStorage.setItem('veridger_voice_auto', JSON.stringify(enabled));
    } catch {
      // Ignore
    }
  }, []);

  const refreshCapabilities = useCallback(async () => {
    const caps = await fetchServerCapabilities();
    setCapabilities(caps);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const prepareLocalWorkspaceForUser = useCallback(async (userEmail: string) => {
    const normalizedEmail = userEmail.trim().toLowerCase();
    try {
      const previousEmail = localStorage.getItem(LAST_USER_EMAIL_KEY);
      if (previousEmail && previousEmail !== normalizedEmail) {
        await clearAllLocalData();
      }
      localStorage.setItem(LAST_USER_EMAIL_KEY, normalizedEmail);
    } catch {
      // Ignore storage restrictions
    }
    await ensureSeeded();
  }, []);

  const setAuthSession = useCallback(
    async (next: StoredAuthSession | null, opts?: { mergeLocal?: boolean }) => {
      if (!next) {
        const previous = loadStoredSession();
        // Best-effort flush before signing out so unsynced changes reach cloud first
        if (typeof navigator === 'undefined' || navigator.onLine) {
          await syncEngine.flushNow({ ignoreBackoff: true }).catch(() => false);
        }
        syncEngine.stop();
        saveStoredSession(null);
        setSessionState(null);
        setTxSheet({ open: false, editing: null });
        setVoiceSheetOpen(false);
        setSyncSheetOpen(false);
        setSettingsSheetOpen(false);
        if (previous?.refreshToken) {
          void revokeServerRefreshToken(previous.refreshToken);
        }
        // Keep local IndexedDB intact for the same account so re-login never loses data.
        // Local data is only cleared when a DIFFERENT Google email signs in.
        await syncEngine.emitSnapshot();
        return;
      }

      setAuthError(null);
      await prepareLocalWorkspaceForUser(next.user.email);
      saveStoredSession(next);
      setSessionState(next);
      syncEngine.start();
      await syncEngine.emitSnapshot();

      // Always pull from Google cloud first before pushing any local-only records
      await syncEngine.flushNow({ ignoreBackoff: true, pullFirst: true, forceFullPull: true });
      if (opts?.mergeLocal && (await hasLocalUserData())) {
        const queued = await enqueueAllLocalForCloudMerge(undefined, { skipUntouchedSeeds: true });
        if (queued > 0) {
          await syncEngine.flushNow({ ignoreBackoff: true });
        }
      }
    },
    [prepareLocalWorkspaceForUser],
  );

  // Initialize OAuth callback, gated DB seed, Sync Engine, and server capabilities
  useEffect(() => {
    let active = true;
    const unsubSync = syncEngine.subscribe((snap) => {
      if (active) setSyncSnapshot(snap);
    });

    (async () => {
      let currentSession = loadStoredSession();
      let isFreshGoogleLogin = false;
      try {
        const callbackSession = await completeGoogleCallbackIfPresent();
        if (callbackSession && active) {
          isFreshGoogleLogin = true;
          currentSession = { ...callbackSession, obtainedAt: Date.now() };
          await prepareLocalWorkspaceForUser(currentSession.user.email);
          setSessionState(currentSession);
          setAuthError(null);
          showToast({ message: `Masuk sebagai ${callbackSession.user.name} · Memulihkan data cloud...`, tone: 'success' });
        }
      } catch (err) {
        if (active) {
          const msg = err instanceof Error ? err.message : 'Gagal menyelesaikan login Google.';
          setAuthError(msg);
          showToast({ message: msg, tone: 'error' });
        }
      }

      if (currentSession) {
        await prepareLocalWorkspaceForUser(currentSession.user.email);
        syncEngine.start();
        const hadLocalBeforePull = await hasLocalUserData();
        const pullRes = isFreshGoogleLogin || !hadLocalBeforePull
          ? await syncEngine.forceFullPull()
          : { ok: await syncEngine.flushNow({ ignoreBackoff: true }), pulledCount: 0 };

        if (isFreshGoogleLogin && hadLocalBeforePull) {
          const queued = await enqueueAllLocalForCloudMerge(undefined, { skipUntouchedSeeds: true });
          if (queued > 0) {
            await syncEngine.flushNow({ ignoreBackoff: true });
          }
        }

        if (active && pullRes.ok && pullRes.pulledCount > 0 && (isFreshGoogleLogin || !hadLocalBeforePull)) {
          showToast({
            message: `${pullRes.pulledCount} data berhasil dipulihkan dari akun Google.`,
            tone: 'success',
          });
        }
      } else {
        syncEngine.stop();
      }

      await refreshCapabilities();
      if (active) setReady(true);
    })();

    return () => {
      active = false;
      unsubSync();
      syncEngine.stop();
    };
  }, [prepareLocalWorkspaceForUser, refreshCapabilities, showToast]);

  const openCalendarForMonth = useCallback((monthKey?: string) => {
    if (monthKey) setActiveMonth(monthKey);
    setTxViewMode('calendar');
    setActiveTab('transactions');
  }, []);

  const openNewTransaction = useCallback(
    (opts?: { presetDateKey?: string | null; presetType?: TransactionSheetType }) => {
      setTxSheet({
        open: true,
        editing: null,
        presetDateKey: opts?.presetDateKey ?? null,
        presetType: opts?.presetType ?? 'expense',
      });
    },
    [],
  );

  const openEditTransaction = useCallback((tx: Transaction) => {
    setTxSheet({ open: true, editing: tx, presetDateKey: null, presetType: tx.type });
  }, []);

  const closeTxSheet = useCallback(() => setTxSheet({ open: false, editing: null }), []);

  const value = useMemo<AppContextValue>(
    () => ({
      ready,
      themeMode,
      resolvedTheme,
      setThemeMode,
      hideBalances,
      toggleHideBalances,
      voiceAutoRecord,
      setVoiceAutoRecord,
      activeTab,
      setActiveTab,
      txViewMode,
      setTxViewMode,
      openCalendarForMonth,
      activeMonth,
      setActiveMonth,
      session,
      setAuthSession,
      authError,
      clearAuthError,
      capabilities,
      refreshCapabilities,
      syncSnapshot,
      txSheet,
      openNewTransaction,
      openEditTransaction,
      closeTxSheet,
      voiceSheetOpen,
      voiceSheetMode,
      setVoiceSheetMode,
      openVoiceSheet: (mode: AiCaptureMode = 'voice') => {
        setVoiceSheetMode(mode);
        setVoiceSheetOpen(true);
      },
      closeVoiceSheet: () => setVoiceSheetOpen(false),
      syncSheetOpen,
      openSyncSheet: () => setSyncSheetOpen(true),
      closeSyncSheet: () => setSyncSheetOpen(false),
      settingsSheetOpen,
      openSettingsSheet: () => setSettingsSheetOpen(true),
      closeSettingsSheet: () => setSettingsSheetOpen(false),
      toast,
      showToast,
      dismissToast,
    }),
    [
      ready,
      themeMode,
      resolvedTheme,
      setThemeMode,
      hideBalances,
      toggleHideBalances,
      voiceAutoRecord,
      setVoiceAutoRecord,
      activeTab,
      txViewMode,
      openCalendarForMonth,
      activeMonth,
      session,
      setAuthSession,
      authError,
      clearAuthError,
      capabilities,
      refreshCapabilities,
      syncSnapshot,
      txSheet,
      openNewTransaction,
      openEditTransaction,
      closeTxSheet,
      voiceSheetOpen,
      voiceSheetMode,
      syncSheetOpen,
      settingsSheetOpen,
      toast,
      showToast,
      dismissToast,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
