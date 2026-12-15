import { z } from 'zod';
import { transactionTypeSchema } from './schemas.js';

export const voiceContextWalletSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.string(),
});

export const voiceContextCategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(['income', 'expense']),
});

export const voiceParseRequestSchema = z
  .object({
    audioBase64: z.string().max(15_000_000).optional(),
    mimeType: z
      .enum([
        'audio/webm',
        'audio/ogg',
        'audio/wav',
        'audio/mp3',
        'audio/mpeg',
        'audio/aac',
        'audio/m4a',
        'audio/opus',
        'audio/flac',
      ])
      .optional(),
    text: z.string().trim().max(1200).optional(),
    referenceIso: z.string().min(10),
    timezone: z.string().default('Asia/Jakarta'),
    timezoneOffsetMinutes: z.number().int().min(-840).max(840).default(420),
    wallets: z.array(voiceContextWalletSchema).default([]),
    categories: z.array(voiceContextCategorySchema).default([]),
  })
  .refine((data) => Boolean(data.audioBase64 || data.text), {
    message: 'Kirim rekaman audio atau teks transaksi',
  });

export type VoiceParseRequest = z.infer<typeof voiceParseRequestSchema>;

export const receiptMimeTypeSchema = z.enum([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);
export type ReceiptMimeType = z.infer<typeof receiptMimeTypeSchema>;

export const receiptParseRequestSchema = z.object({
  imageBase64: z.string().min(32).max(12_000_000),
  mimeType: receiptMimeTypeSchema.default('image/jpeg'),
  hintText: z.string().trim().max(400).optional(),
  referenceIso: z.string().min(10),
  timezone: z.string().default('Asia/Jakarta'),
  timezoneOffsetMinutes: z.number().int().min(-840).max(840).default(420),
  wallets: z.array(voiceContextWalletSchema).default([]),
  categories: z.array(voiceContextCategorySchema).default([]),
});
export type ReceiptParseRequest = z.infer<typeof receiptParseRequestSchema>;

export const voiceParsedItemSchema = z.object({
  type: transactionTypeSchema,
  amount: z.number().int().positive(),
  occurredAt: z.string().min(10),
  dateLabel: z.string().optional(),
  categoryId: z.string().nullable().default(null),
  categoryName: z.string().nullable().default(null),
  walletId: z.string().nullable().default(null),
  toWalletId: z.string().nullable().default(null),
  note: z.string().trim().max(240),
  confidence: z.number().min(0).max(1).default(0.85),
});
export type VoiceParsedItem = z.infer<typeof voiceParsedItemSchema>;

export const voiceParseResponseSchema = z.object({
  transcript: z.string(),
  engine: z.enum(['gemini', 'local']),
  model: z.string(),
  items: z.array(voiceParsedItemSchema),
  warning: z.string().optional(),
});
export type VoiceParseResponse = z.infer<typeof voiceParseResponseSchema>;

/**
 * JSON Schema passed to Gemini Interactions API response_format.schema
 */
export const VOICE_PARSE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    transcript: {
      type: 'string',
      description: 'Transkrip lengkap ucapan pengguna dalam Bahasa Indonesia yang rapi.',
    },
    items: {
      type: 'array',
      description: 'Daftar transaksi yang diekstrak dari ucapan pengguna (bisa 1 atau lebih).',
      items: {
        type: 'object',
        properties: {
          type: {
            type: 'string',
            enum: ['expense', 'income', 'transfer'],
            description: 'Jenis transaksi: expense (pengeluaran), income (pemasukan), atau transfer.',
          },
          amount: {
            type: 'integer',
            description: 'Nominal bulat dalam Rupiah (IDR), misal 10rb -> 10000, 24rb -> 24000, 1,5jt -> 1500000.',
          },
          dateOffsetDays: {
            type: 'integer',
            description: 'Selisih hari relatif terhadap tanggal referensi pengguna: 0 = hari ini, -1 = kemarin, -2 = kemarin lusa / 2 hari lalu.',
          },
          explicitDate: {
            type: 'string',
            description: 'Opsional YYYY-MM-DD jika pengguna menyebut tanggal spesifik (misal tanggal 5 Desember). Kosongkan jika relatif.',
          },
          categoryName: {
            type: 'string',
            description:
              'Nama kategori paling cocok secara dinamis dari Daftar Kategori Pengguna (termasuk kategori kustom).',
          },
          walletName: {
            type: 'string',
            description:
              'Nama dompet/rekening yang disebut pengguna dari Daftar Dompet Pengguna. Berlaku untuk pengeluaran, pemasukan (misal "pemasukan bank jago 1jt" -> "Bank Jago"), maupun dompet asal transfer. Kosongkan hanya jika tidak menyebut dompet.',
          },
          toWalletName: {
            type: 'string',
            description: 'Nama dompet tujuan khusus untuk transaksi transfer (dari Daftar Dompet Pengguna).',
          },
          note: {
            type: 'string',
            description: 'Deskripsi singkat transaksi yang rapi (misal "Beli nasi padang", "Beli mie ayam").',
          },
          confidence: {
            type: 'number',
            description: 'Tingkat keyakinan ekstraksi antara 0.0 sampai 1.0.',
          },
        },
        required: ['type', 'amount', 'dateOffsetDays', 'note', 'confidence'],
      },
    },
  },
  required: ['transcript', 'items'],
} as const;
