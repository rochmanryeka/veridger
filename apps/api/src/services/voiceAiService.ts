import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_CATEGORIES,
  VOICE_PARSE_JSON_SCHEMA,
  matchDynamicCategoryFromText,
  matchDynamicWalletFromText,
  parseIndonesianNaturalText,
  type ReceiptParseRequest,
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
  image?: { data: string; mimeType: string };
}) => Promise<string>;

function createDefaultGeminiRunner(apiKey: string): GeminiInteractionRunner {
  const ai = new GoogleGenAI({ apiKey });
  return async ({ model, systemInstruction, promptText, audio, image }) => {
    const input = audio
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
      : image
        ? [
            { type: 'text' as const, text: promptText },
            {
              type: 'image' as const,
              data: image.data,
              mime_type: image.mimeType as
                | 'image/jpeg'
                | 'image/png'
                | 'image/webp'
                | 'image/heic'
                | 'image/heif',
            },
          ]
        : promptText;

    const interaction = await ai.interactions.create({
      model,
      store: false,
      system_instruction: systemInstruction,
      input,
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

function resolveDynamicCategory(
  geminiCategoryName: string | undefined,
  contextText: string,
  txType: 'income' | 'expense' | 'transfer',
  categories: VoiceParseRequest['categories'],
): { id: string | null; name: string | null } {
  if (txType === 'transfer') return { id: null, name: null };

  // 1. Try Gemini's chosen categoryName dynamically against the user's actual category list
  if (geminiCategoryName) {
    const byGemini = matchDynamicCategoryFromText(geminiCategoryName, txType, categories);
    if (byGemini.matched) {
      return { id: byGemini.categoryId, name: byGemini.categoryName };
    }
  }

  // 2. Fallback: scan note/transcript directly against the user's dynamic categories (including custom categories)
  const byText = matchDynamicCategoryFromText(contextText, txType, categories);
  return { id: byText.categoryId, name: byText.categoryName };
}

function resolveDynamicWallets(
  raw: RawGeminiVoiceItem,
  contextText: string,
  txType: 'income' | 'expense' | 'transfer',
  wallets: VoiceParseRequest['wallets'],
): { walletId: string | null; toWalletId: string | null } {
  if (wallets.length === 0) return { walletId: null, toWalletId: null };

  // 1. Match primary wallet from Gemini's walletName (or toWalletName for income if model placed it there)
  const primaryHint = raw.walletName?.trim() || (txType === 'income' ? raw.toWalletName?.trim() : '');
  let walletId: string | null = null;
  if (primaryHint) {
    const matched = matchDynamicWalletFromText(primaryHint, wallets, txType, false);
    if (matched.matched) {
      walletId = matched.walletId;
    }
  }

  let toWalletId: string | null = null;
  if (txType === 'transfer' && raw.toWalletName?.trim()) {
    const matchedTo = matchDynamicWalletFromText(raw.toWalletName, wallets, 'expense', false);
    if (matchedTo.matched) {
      toWalletId = matchedTo.walletId;
    }
  }

  // 2. Dynamic text fallback against the user's actual wallets if Gemini omitted or missed the wallet name
  if (!walletId || (txType === 'transfer' && !toWalletId)) {
    const fromText = matchDynamicWalletFromText(contextText, wallets, txType, false);
    if (!walletId && fromText.matched) {
      walletId = fromText.walletId;
    }
    if (txType === 'transfer' && !toWalletId && fromText.toWalletId && fromText.toWalletId !== walletId) {
      toWalletId = fromText.toWalletId;
    }
  }

  return {
    walletId: walletId ?? wallets[0].id,
    toWalletId: txType === 'transfer' ? toWalletId : null,
  };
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

  private normalizeGeminiOutput(
    rawJsonText: string,
    opts: {
      referenceIso: string;
      categories: VoiceParseRequest['categories'];
      wallets: VoiceParseRequest['wallets'];
      fallbackTranscript?: string;
      defaultNote: string;
    },
  ): VoiceParseResponse {
    const parsed = JSON.parse(rawJsonText) as RawGeminiVoiceOutput;
    const rawItems = Array.isArray(parsed.items) ? parsed.items : [];
    const items: VoiceParsedItem[] = [];

    const transcriptText = (parsed.transcript ?? opts.fallbackTranscript ?? '').trim();

    for (const raw of rawItems) {
      const amount = Math.round(Number(raw.amount ?? 0));
      if (!Number.isFinite(amount) || amount <= 0) continue;

      const txType = raw.type === 'income' || raw.type === 'transfer' ? raw.type : 'expense';
      const dateInfo = resolveDateFromGemini(opts.referenceIso, raw.dateOffsetDays ?? 0, raw.explicitDate);
      const contextText = `${raw.note ?? ''} ${rawItems.length === 1 ? transcriptText : ''}`.trim();
      const cat = resolveDynamicCategory(raw.categoryName, contextText, txType, opts.categories);
      const { walletId, toWalletId } = resolveDynamicWallets(raw, contextText, txType, opts.wallets);

      items.push({
        type: txType,
        amount,
        occurredAt: dateInfo.occurredAt,
        dateLabel: dateInfo.dateLabel,
        categoryId: cat.id,
        categoryName: cat.name,
        walletId,
        toWalletId,
        note: (raw.note ?? opts.defaultNote).trim() || opts.defaultNote,
        confidence: Math.min(1, Math.max(0, Number(raw.confidence ?? 0.9))),
      });
    }

    return {
      transcript: transcriptText,
      engine: 'gemini',
      model: this.model,
      items,
    };
  }

  async parseReceipt(req: ReceiptParseRequest): Promise<VoiceParseResponse> {
    if (!this.runner) {
      return {
        transcript: '',
        engine: 'local',
        model: 'veridger-local-id-v1',
        items: [],
        warning:
          'GEMINI_API_KEY belum dikonfigurasi di backend untuk memindai foto struk. Isi GEMINI_API_KEY gratis dari Google AI Studio.',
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
      'Kamu adalah asisten pencatat keuangan pribadi berbahasa Indonesia untuk aplikasi Veridger yang ahli membaca foto struk belanja, nota restoran, e-receipt, dan bukti transfer.',
      'Tugasmu: baca foto struk terlampir secara teliti, buat ringkasan singkat isi struk di field transcript (nama merchant, ringkasan item utama, dan total akhir), lalu ekstrak transaksi ke array items sesuai skema JSON.',
      'Aturan nominal: WAJIB ambil TOTAL AKHIR yang benar-benar dibayar (Grand Total / Total Bayar / Total Belanja setelah diskon, pajak PB1/PPN, dan service charge). JANGAN ambil subtotal sebelum pajak atau angka kembalian/change.',
      'Default: kembalikan 1 transaksi untuk 1 struk dengan note ringkas dan rapi format "<Nama Toko/Merchant> — <ringkasan item utama>" (maks 120 karakter). Hanya kembalikan lebih dari 1 item jika di dalam satu foto jelas terdapat beberapa struk berbeda.',
      'Aturan tanggal: jika tanggal transaksi tercetak jelas pada struk, WAJIB isi explicitDate dalam format YYYY-MM-DD dan dateOffsetDays = 0. Jika tanggal tidak terlihat jelas, kosongkan explicitDate dan isi dateOffsetDays = 0.',
      'Aturan dompet & kategori: cocokkan categoryName secara dinamis dari Daftar Kategori Pengguna berdasarkan jenis merchant & item belanja. Cocokkan walletName dari Daftar Dompet Pengguna jika metode bayar terlihat pada struk (mis. Tunai/Cash, QRIS, GoPay, OVO, DANA, ShopeePay, BCA, Mandiri, Bank Jago, kartu debit/kredit) atau disebutkan di catatan tambahan pengguna.',
      'Jika gambar bukan struk/bukti transaksi atau nominal tidak terbaca sama sekali, kembalikan items: [] dan jelaskan singkat di transcript.',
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
      req.hintText
        ? `Catatan tambahan pengguna: "${req.hintText}"`
        : 'Tidak ada catatan tambahan dari pengguna.',
      '',
      'Analisis foto struk terlampir dan ekstrak transaksinya ke format JSON.',
    ].join('\n');

    let rawJsonText: string;
    try {
      rawJsonText = await this.runner({
        model: this.model,
        systemInstruction,
        promptText,
        image: {
          data: req.imageBase64,
          mimeType: req.mimeType,
        },
      });
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : 'Layanan Gemini API sedang tidak tersedia.';
      return {
        transcript: '',
        engine: 'local',
        model: 'veridger-local-id-v1',
        items: [],
        warning: `Gemini API gagal memindai struk: ${errMsg.slice(0, 120)}`,
      };
    }

    return this.normalizeGeminiOutput(rawJsonText, {
      referenceIso: req.referenceIso,
      categories: req.categories,
      wallets: req.wallets,
      fallbackTranscript: req.hintText,
      defaultNote: 'Belanja struk',
    });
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
      'Cocokkan categoryName dan walletName secara dinamis dari Daftar Kategori Pengguna dan Daftar Dompet Pengguna (termasuk dompet/kategori kustom yang baru dibuat pengguna).',
      'Jika pengguna menyebut nama dompet/rekening (misal "pemasukan bank jago 1jt", "beli kopi pakai bank jago 25rb", atau "transfer dari bca ke bank jago 500rb"), WAJIB isi walletName dengan nama persis dari Daftar Dompet Pengguna (termasuk untuk pemasukan). Khusus transfer, isi walletName (asal) dan toWalletName (tujuan).',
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

    return this.normalizeGeminiOutput(rawJsonText, {
      referenceIso: req.referenceIso,
      categories: req.categories,
      wallets: req.wallets,
      fallbackTranscript: req.text,
      defaultNote: 'Transaksi suara',
    });
  }
}
