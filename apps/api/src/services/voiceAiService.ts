import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_CATEGORIES,
  VOICE_PARSE_JSON_SCHEMA,
  parseIndonesianNaturalText,
  type VoiceParsedItem,
  type VoiceParseRequest,
  type VoiceParseResponse,
} from '@veridger/shared';
import type { ApiConfig } from '../config.js';

interface RawGeminiVoiceItem {
  type?: 'expense' | 'income' | 'transfer';
  amount?: number;
  dateOffsetDays?: number;
  explicitDate?: string;
  categoryName?: string;
  walletName?: string;
  toWalletName?: string;
  note?: string;
  confidence?: number;
}

interface RawGeminiVoiceOutput {
  transcript?: string;
  items?: RawGeminiVoiceItem[];
}

export type GeminiInteractionRunner = (params: {
  model: string;
  systemInstruction: string;
  promptText: string;
  audio?: { data: string; mimeType: string };
}) => Promise<string>;

function createDefaultGeminiRunner(apiKey: string): GeminiInteractionRunner {
  const ai = new GoogleGenAI({ apiKey });
  return async ({ model, systemInstruction, promptText, audio }) => {
    const interaction = await ai.interactions.create({
      model,
      store: false,
      system_instruction: systemInstruction,
      input: audio
        ? [
            { type: 'text' as const, text: promptText },
            {
              type: 'audio' as const,
              data: audio.data,
              mime_type: audio.mimeType as
                | 'audio/webm'
                | 'audio/ogg'
                | 'audio/wav'
                | 'audio/mp3'
                | 'audio/mpeg'
                | 'audio/aac'
                | 'audio/m4a'
                | 'audio/opus'
                | 'audio/flac',
            },
          ]
        : promptText,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: VOICE_PARSE_JSON_SCHEMA as unknown as Record<string, unknown>,
      },
    });

    const text = interaction.output_text ?? '';
    if (!text) {
      throw new Error('Model Gemini tidak mengembalikan output JSON.');
    }
    return text;
  };
}

function resolveDateFromGemini(
  referenceIso: string,
  dateOffsetDays: number,
  explicitDate?: string,
): { occurredAt: string; dateLabel: string } {
  const ref = new Date(referenceIso);
  if (explicitDate && /^\d{4}-\d{2}-\d{2}$/.test(explicitDate)) {
    const [y, m, d] = explicitDate.split('-').map(Number);
    const target = new Date(ref);
    target.setFullYear(y, m - 1, d);
    return { occurredAt: target.toISOString(), dateLabel: explicitDate };
  }

  const offset = Number.isFinite(dateOffsetDays) ? Math.trunc(dateOffsetDays) : 0;
  const target = new Date(ref);
  target.setDate(target.getDate() + offset);
  const label =
    offset === 0 ? 'Hari Ini' : offset === -1 ? 'Kemarin' : offset < -1 ? `${Math.abs(offset)} hari lalu` : 'Mendatang';
  return { occurredAt: target.toISOString(), dateLabel: label };
}

function findCategoryByName(
  name: string | undefined,
  txType: 'income' | 'expense' | 'transfer',
  categories: VoiceParseRequest['categories'],
): { id: string | null; name: string | null } {
  if (txType === 'transfer') return { id: null, name: null };
  const list = categories.length > 0 ? categories : DEFAULT_CATEGORIES;
  const typed = list.filter((c) => c.type === txType);

  if (name) {
    const lower = name.toLowerCase().trim();
    const exact = typed.find((c) => c.name.toLowerCase() === lower);
    if (exact) return { id: exact.id, name: exact.name };
    const partial = typed.find(
      (c) => c.name.toLowerCase().includes(lower) || lower.includes(c.name.toLowerCase()),
    );
    if (partial) return { id: partial.id, name: partial.name };
  }

  const fallback =
    typed.find((c) => c.id === (txType === 'income' ? 'cat-inc-other' : 'cat-exp-other')) ??
    typed[typed.length - 1] ??
    null;
  return fallback ? { id: fallback.id, name: fallback.name } : { id: null, name: null };
}

function findWalletByName(
  name: string | undefined,
  wallets: VoiceParseRequest['wallets'],
  fallbackFirst: boolean,
): string | null {
  if (wallets.length === 0) return null;
  if (name) {
    const lower = name.toLowerCase().trim();
    const exact = wallets.find((w) => w.name.toLowerCase() === lower);
    if (exact) return exact.id;
    const partial = wallets.find(
      (w) => w.name.toLowerCase().includes(lower) || lower.includes(w.name.toLowerCase()),
    );
    if (partial) return partial.id;
  }
  return fallbackFirst ? wallets[0].id : null;
}

export class VoiceAiService {
  private runner: GeminiInteractionRunner | null;
  private model: string;

  constructor(config: ApiConfig, customRunner?: GeminiInteractionRunner) {
    this.model = config.geminiModel || 'gemini-3.5-flash-lite';
    this.runner = customRunner ?? (config.geminiApiKey ? createDefaultGeminiRunner(config.geminiApiKey) : null);
  }

  getStatus() {
    return {
      geminiConfigured: this.runner !== null,
      model: this.runner !== null ? this.model : 'veridger-local-id-v1',
      freeTierDefault: 'gemini-3.5-flash-lite',
    };
  }

  async parseVoiceOrText(req: VoiceParseRequest): Promise<VoiceParseResponse> {
    if (!this.runner) {
      if (req.text) {
        return {
          ...parseIndonesianNaturalText(req),
          warning: 'GEMINI_API_KEY belum diisi di server — diproses dengan parser Bahasa Indonesia lokal.',
        };
      }
      return {
        transcript: '',
        engine: 'local',
        model: 'veridger-local-id-v1',
        items: [],
        warning:
          'GEMINI_API_KEY belum dikonfigurasi di backend untuk memproses audio mentah. Gunakan teks/Web Speech atau isi GEMINI_API_KEY gratis dari Google AI Studio.',
      };
    }

    const categoriesText = (req.categories.length > 0 ? req.categories : DEFAULT_CATEGORIES)
      .map((c) => `- ${c.name} (${c.type})`)
      .join('\n');
    const walletsText =
      req.wallets.length > 0
        ? req.wallets.map((w) => `- ${w.name} (${w.type})`).join('\n')
        : '- Dompet Tunai (cash)';

    const systemInstruction = [
      'Kamu adalah asisten pencatat keuangan pribadi berbahasa Indonesia untuk aplikasi Veridger.',
      'Tugasmu: dengarkan audio atau baca kalimat pengguna, transkripsikan secara akurat, lalu ekstrak semua transaksi keuangan yang disebutkan ke dalam JSON sesuai skema.',
      'Pahami singkatan & bahasa sehari-hari Indonesia: 10rb/10 ribu = 10000, 24rb = 24000, 1,5jt = 1500000, goceng = 5000, ceban = 10000, noban = 20000, goban = 50000, cepek = 100000.',
      'Pahami waktu relatif: "hari ini"/"tadi" => dateOffsetDays = 0, "kemarin" => dateOffsetDays = -1, "kemarin lusa"/"2 hari lalu" => dateOffsetDays = -2.',
      'Jika pengguna menyebut beberapa transaksi sekaligus dalam 1 ucapan, kembalikan semuanya di array items.',
      'Pilih categoryName dan walletName yang paling cocok dari daftar yang tersedia.',
    ].join(' ');

    const promptText = [
      `Tanggal & waktu referensi lokal pengguna: ${req.referenceIso} (timezone: ${req.timezone})`,
      '',
      'Daftar Kategori Pengguna:',
      categoriesText,
      '',
      'Daftar Dompet Pengguna:',
      walletsText,
      '',
      req.text
        ? `Teks ucapan pengguna: "${req.text}"`
        : 'Analisis rekaman audio terlampir dan ekstrak seluruh transaksi yang disebutkan pengguna.',
    ].join('\n');

    let rawJsonText: string;
    try {
      rawJsonText = await this.runner({
        model: this.model,
        systemInstruction,
        promptText,
        audio: req.audioBase64
          ? {
              data: req.audioBase64,
              mimeType: req.mimeType ?? 'audio/webm',
            }
          : undefined,
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Layanan Gemini API sedang tidak tersedia.';
      if (req.text) {
        return {
          ...parseIndonesianNaturalText(req),
          warning: `Gemini API tidak dapat diakses (${errMsg.slice(0, 80)}) — diproses dengan parser Bahasa Indonesia lokal.`,
        };
      }
      return {
        transcript: '',
        engine: 'local',
        model: 'veridger-local-id-v1',
        items: [],
        warning: `Gemini API gagal memproses audio: ${errMsg.slice(0, 120)}`,
      };
    }

    const parsed = JSON.parse(rawJsonText) as RawGeminiVoiceOutput;
    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    const items: VoiceParsedItem[] = [];

    for (const raw of rawItems) {
      const amount = Math.round(Number(raw.amount ?? 0));
      if (!Number.isFinite(amount) || amount <= 0) continue;

      const txType = raw.type === 'income' || raw.type === 'transfer' ? raw.type : 'expense';
      const dateInfo = resolveDateFromGemini(req.referenceIso, raw.dateOffsetDays ?? 0, raw.explicitDate);
      const cat = findCategoryByName(raw.categoryName, txType, req.categories);
      const walletId = findWalletByName(raw.walletName, req.wallets, true);
      const toWalletId = txType === 'transfer' ? findWalletByName(raw.toWalletName, req.wallets, false) : null;

      items.push({
        type: txType,
        amount,
        occurredAt: dateInfo.occurredAt,
        dateLabel: dateInfo.dateLabel,
        categoryId: cat.id,
        categoryName: cat.name,
        walletId,
        toWalletId,
        note: (raw.note ?? 'Transaksi suara').trim() || 'Transaksi suara',
        confidence: Math.min(1, Math.max(0, Number(raw.confidence ?? 0.9))),
      });
    }

    return {
      transcript: (parsed.transcript ?? req.text ?? '').trim(),
      engine: 'gemini',
      model: this.model,
      items,
    };
  }
}
