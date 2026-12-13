import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Loader2, Mic, Send, Square, Trash2, Wand2 } from 'lucide-react';
import {
  formatDayHeadingId,
  formatIdr,
  parseIndonesianNaturalText,
  toLocalDateKey,
  type VoiceParsedItem,
} from '@veridger/shared';
import { db } from '../../db/database';
import { deleteTransaction, saveTransactionsBatch } from '../../db/repository';
import { triggerHaptic } from '../../platform/runtime';
import { VoiceRecorderSession, isMicrophoneSupported } from '../../platform/voiceBridge';
import { requestServerVoiceParse } from '../../sync/apiClient';
import { useApp } from '../../store/AppContext';
import { BottomSheet } from '../../components/BottomSheet';
import { VeridgerMascot } from '../../components/VeridgerMascot';

const SAMPLE_PROMPTS = [
  'hari ini beli nasi padang 10rb',
  'kemarin beli mie ayam 24rb',
  'hari ini beli nasi padang 10rb, kemarin beli mie ayam 24rb',
];

export function VoiceCaptureSheet() {
  const {
    voiceSheetOpen,
    closeVoiceSheet,
    openNewTransaction,
    voiceAutoRecord,
    setVoiceAutoRecord,
    capabilities,
    showToast,
  } = useApp();

  const wallets = useLiveQuery(() => db.wallets.filter((w) => !w.deletedAt && !w.isArchived).sortBy('sortOrder'), []) ?? [];
  const categories = useLiveQuery(() => db.categories.filter((c) => !c.deletedAt).toArray(), []) ?? [];

  const recorderRef = useRef<VoiceRecorderSession | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(16).fill(0.15));
  const [inputText, setInputText] = useState('');
  const [processing, setProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [engineUsed, setEngineUsed] = useState<string | null>(null);
  const [draftItems, setDraftItems] = useState<VoiceParsedItem[]>([]);

  useEffect(() => {
    if (!voiceSheetOpen) {
      recorderRef.current?.abort();
      recorderRef.current = null;
      if (timerRef.current) clearInterval(timerRef.current);
      setRecording(false);
      setElapsedSec(0);
      setProcessing(false);
      setErrorMsg(null);
      setDraftItems([]);
      setEngineUsed(null);
    }
  }, [voiceSheetOpen]);

  const commitParsedItems = async (items: VoiceParsedItem[], transcript: string) => {
    if (items.length === 0) return;
    const defaultWalletId = wallets[0]?.id ?? 'wallet-cash-default';

    const saved = await saveTransactionsBatch(
      items.map((item) => ({
        type: item.type,
        amount: item.amount,
        walletId: item.walletId ?? defaultWalletId,
        toWalletId: item.toWalletId ?? null,
        categoryId: item.categoryId,
        note: item.note,
        occurredAt: item.occurredAt,
        source: 'voice',
      })),
    );

    triggerHaptic('success');
    const walletNameById = new Map(wallets.map((w) => [w.id, w.name]));
    const firstWalletName = saved[0] ? walletNameById.get(saved[0].walletId) : undefined;
    const summaryText =
      saved.length === 1
        ? `Tercatat${firstWalletName ? ` di ${firstWalletName}` : ''}: ${saved[0].note} (${formatIdr(saved[0].amount)})`
        : `${saved.length} transaksi tercatat dari suara ("${transcript.slice(0, 36)}...")`;

    showToast({
      message: summaryText,
      tone: 'success',
      actionLabel: 'Batalkan',
      onAction: () => {
        void Promise.all(saved.map((t) => deleteTransaction(t.id)));
      },
    });
    setInputText('');
    setDraftItems([]);
    closeVoiceSheet();
  };

  const runParse = async (params: {
    audioBase64?: string;
    mimeType?: 'audio/webm' | 'audio/ogg' | 'audio/wav' | 'audio/aac' | 'audio/m4a';
    text?: string;
  }) => {
    setProcessing(true);
    setErrorMsg(null);
    const now = new Date();
    const requestPayload = {
      audioBase64: params.audioBase64,
      mimeType: params.mimeType,
      text: params.text?.trim() || undefined,
      referenceIso: now.toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta',
      timezoneOffsetMinutes: -now.getTimezoneOffset(),
      wallets: wallets.map((w) => ({ id: w.id, name: w.name, type: w.type })),
      categories: categories.map((c) => ({ id: c.id, name: c.name, type: c.type })),
    };

    try {
      let response;
      if (navigator.onLine && capabilities.reachable && (capabilities.geminiConfigured || params.audioBase64)) {
        try {
          response = await requestServerVoiceParse(requestPayload);
        } catch {
          // Graceful fallback to deterministic offline Indonesian parser when server unreachable
          response = parseIndonesianNaturalText(requestPayload);
        }
      } else {
        response = parseIndonesianNaturalText(requestPayload);
      }

      if (response.transcript) {
        setInputText(response.transcript);
      }
      setEngineUsed(response.engine === 'gemini' ? `Gemini · ${response.model}` : 'Parser Lokal Indonesia');

      if (response.items.length === 0) {
        setDraftItems([]);
        setErrorMsg(
          response.warning ||
            'Belum ada transaksi terdeteksi. Coba ucapkan atau ketik misal: "hari ini beli nasi padang 10rb".',
        );
        return;
      }

      const highConfidence = response.items.every((item) => item.confidence >= 0.8 && item.amount > 0);
      if (voiceAutoRecord && highConfidence) {
        await commitParsedItems(response.items, response.transcript || params.text || '');
      } else {
        setDraftItems(response.items);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses input suara.');
    } finally {
      setProcessing(false);
    }
  };

  const handleStartRecording = async () => {
    setErrorMsg(null);
    setDraftItems([]);
    const session = new VoiceRecorderSession();
    recorderRef.current = session;
    try {
      await session.start({
        onLevel: (bars) => setLevels(bars),
        onTranscript: (live) => {
          if (live) setInputText(live);
        },
      });
      triggerHaptic('light');
      setRecording(true);
      setElapsedSec(0);
      timerRef.current = setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      recorderRef.current = null;
      setErrorMsg(err instanceof Error ? err.message : 'Izin mikrofon ditolak atau tidak tersedia.');
    }
  };

  const handleStopRecording = async () => {
    if (!recorderRef.current) return;
    if (timerRef.current) clearInterval(timerRef.current);
    setRecording(false);
    setLevels(Array(16).fill(0.15));

    try {
      const result = await recorderRef.current.stop();
      recorderRef.current = null;
      await runParse({
        audioBase64: result.audioBase64,
        mimeType: result.mimeType,
        text: result.liveTranscript || inputText || undefined,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal memproses rekaman audio.');
    }
  };

  const handleTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim() || processing) return;
    await runParse({ text: inputText.trim() });
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <BottomSheet
      open={voiceSheetOpen}
      onClose={closeVoiceSheet}
      title="Catat Transaksi via Suara"
      subtitle={
        capabilities.geminiConfigured
          ? `Terhubung ke Gemini Free Tier (${capabilities.geminiModel})`
          : 'Siap pakai · Parser Indonesia Lokal (isi GEMINI_API_KEY untuk audio AI)'
      }
      headerRight={
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            closeVoiceSheet();
            openNewTransaction();
          }}
          className="rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors"
          style={{
            backgroundColor: 'var(--v-surface-2)',
            borderColor: 'var(--v-hairline)',
            color: 'var(--v-ink-secondary)',
          }}
        >
          Manual
        </button>
      }
    >
      <div className="space-y-4">
        {/* Mic Recorder Surface */}
        <div
          className="flex flex-col items-center rounded-[24px] border px-4 py-5"
          style={{
            backgroundColor: 'var(--v-surface-2)',
            borderColor: recording ? 'var(--v-expense)' : 'var(--v-accent-border)',
          }}
        >
          {/* Chibi Listening Mascot */}
          <div className="mb-1">
            <VeridgerMascot size={66} mood="listen" className={recording ? 'animate-mascot-float' : ''} />
          </div>

          {/* Waveform bars */}
          <div className="mb-4 flex h-10 items-center justify-center gap-1" aria-hidden="true">
            {levels.map((lv, idx) => (
              <span
                key={idx}
                className="w-1 rounded-full transition-all duration-75"
                style={{
                  height: `${Math.round(6 + lv * 32)}px`,
                  backgroundColor: recording ? 'var(--v-expense)' : 'var(--v-accent)',
                  opacity: recording ? 0.9 : 0.35,
                }}
              />
            ))}
          </div>

          <button
            type="button"
            disabled={processing || !isMicrophoneSupported()}
            onClick={recording ? handleStopRecording : handleStartRecording}
            aria-label={recording ? 'Hentikan rekaman' : 'Mulai rekam suara'}
            className="flex h-16 w-16 items-center justify-center rounded-full transition-transform active:scale-95 disabled:opacity-50"
            style={{
              backgroundColor: recording ? 'var(--v-expense)' : 'var(--v-accent)',
              color: '#FFFFFF',
              boxShadow: recording ? '0 0 0 6px var(--v-expense-soft)' : 'var(--v-shadow-cta)',
            }}
          >
            {processing ? (
              <Loader2 size={24} className="animate-spin" />
            ) : recording ? (
              <Square size={20} fill="currentColor" />
            ) : (
              <Mic size={26} strokeWidth={2} />
            )}
          </button>

          <div className="mt-3 text-center">
            <div className="font-mono-num text-[13px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
              {processing
                ? 'Menganalisis ucapan...'
                : recording
                  ? `Merekam · ${formatTimer(elapsedSec)}`
                  : 'Ketuk Mic untuk mulai bicara'}
            </div>
            <p className="mt-0.5 text-[11.5px]" style={{ color: 'var(--v-ink-muted)' }}>
              {recording
                ? 'Ketuk tombol kotak merah setelah selesai bicara'
                : 'Ucapkan 1 atau beberapa transaksi sekaligus (hari ini, kemarin, dll.)'}
            </p>
          </div>
        </div>

        {/* Auto-record toggle */}
        <label
          className="flex cursor-pointer items-center justify-between rounded-xl border px-3.5 py-2.5"
          style={{
            backgroundColor: 'var(--v-surface-1)',
            borderColor: 'var(--v-hairline)',
          }}
        >
          <div>
            <div className="text-[12.5px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
              Langsung catat otomatis
            </div>
            <div className="text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
              Simpan instan tanpa pratinjau jika nominal & kategori jelas (bisa Undo)
            </div>
          </div>
          <input
            type="checkbox"
            checked={voiceAutoRecord}
            onChange={(e) => setVoiceAutoRecord(e.target.checked)}
            className="h-4 w-4 accent-[var(--v-accent)]"
          />
        </label>

        {/* Natural Language Text Input & Quick Examples */}
        <form onSubmit={handleTextSubmit} className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[11.5px] font-medium" style={{ color: 'var(--v-ink-secondary)' }}>
              Atau ketik kalimat natural
            </label>
            {engineUsed && (
              <span className="font-mono-num text-[10.5px]" style={{ color: 'var(--v-accent)' }}>
                {engineUsed}
              </span>
            )}
          </div>

          <div className="flex gap-2">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder='Contoh: "kemarin beli mie ayam 24rb"'
              className="flex-1 rounded-xl border px-3 py-2.5 text-[13px] outline-none"
              style={{
                backgroundColor: 'var(--v-surface-2)',
                borderColor: 'var(--v-hairline-strong)',
                color: 'var(--v-ink-primary)',
              }}
            />
            <button
              type="submit"
              disabled={!inputText.trim() || processing}
              aria-label="Proses kalimat"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-opacity disabled:opacity-45"
              style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}
            >
              {processing ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5 pt-0.5">
            {SAMPLE_PROMPTS.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => setInputText(sample)}
                className="inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] transition-colors"
                style={{
                  backgroundColor: 'var(--v-surface-1)',
                  borderColor: 'var(--v-hairline)',
                  color: 'var(--v-ink-secondary)',
                }}
              >
                <Wand2 size={11} style={{ color: 'var(--v-accent)' }} />
                <span className="max-w-[260px] truncate">{sample}</span>
              </button>
            ))}
          </div>
        </form>

        {errorMsg && (
          <div
            className="rounded-xl border px-3.5 py-2.5 text-[12px]"
            style={{
              backgroundColor: 'var(--v-expense-soft)',
              borderColor: 'var(--v-expense)',
              color: 'var(--v-expense)',
            }}
          >
            {errorMsg}
          </div>
        )}

        {/* Preview Drafts when Auto-Record is OFF or needs review */}
        {draftItems.length > 0 && (
          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                Hasil Ekstraksi ({draftItems.length} transaksi)
              </span>
              <span className="text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
                Tinjau lalu simpan
              </span>
            </div>

            <div className="divide-y rounded-xl border" style={{ borderColor: 'var(--v-hairline)' }}>
              {draftItems.map((item, idx) => (
                <div key={idx} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate text-[13px] font-semibold" style={{ color: 'var(--v-ink-primary)' }}>
                      {item.note}
                    </div>
                    <div className="mt-0.5 text-[11px]" style={{ color: 'var(--v-ink-muted)' }}>
                      {wallets.find((w) => w.id === item.walletId)?.name ?? 'Dompet'} ·{' '}
                      {item.categoryName ?? (item.type === 'transfer' ? 'Transfer' : 'Kategori')} ·{' '}
                      {formatDayHeadingId(toLocalDateKey(item.occurredAt))}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className="font-mono-num text-[13px] font-semibold"
                      style={{
                        color: item.type === 'income' ? 'var(--v-income)' : 'var(--v-expense)',
                      }}
                    >
                      {item.type === 'income' ? '+' : '-'}
                      {formatIdr(item.amount)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setDraftItems((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Hapus item"
                      className="p-1"
                      style={{ color: 'var(--v-ink-muted)' }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void commitParsedItems(draftItems, inputText)}
              className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl text-[13.5px] font-semibold"
              style={{ backgroundColor: 'var(--v-accent)', color: 'var(--v-accent-ink)' }}
            >
              <Check size={16} />
              <span>Simpan {draftItems.length} Transaksi</span>
            </button>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
