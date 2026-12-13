import { DEFAULT_CATEGORIES } from './schemas.js';
import type { VoiceParsedItem, VoiceParseRequest, VoiceParseResponse } from './voice.js';

const INCOME_KEYWORDS = [
  'gaji',
  'gajian',
  'bonus',
  'thr',
  'terima',
  'diterima',
  'dapat',
  'dapet',
  'pemasukan',
  'masuk',
  'honor',
  'fee',
  'freelance',
  'jualan',
  'omzet',
  'dividen',
  'cashback',
  'hadiah',
  'uang saku',
  'reimburse',
];

const TRANSFER_KEYWORDS = ['transfer', 'pindah', 'pindahin', 'kirim ke', 'top up', 'topup', 'isi saldo'];

const CATEGORY_KEYWORD_MAP: Array<{ categoryId: string; keywords: string[] }> = [
  {
    categoryId: 'cat-exp-food',
    keywords: [
      'nasi',
      'padang',
      'mie',
      'mi ayam',
      'bakso',
      'soto',
      'sate',
      'ayam',
      'kopi',
      'cafe',
      'kafe',
      'teh',
      'minum',
      'makan',
      'sarapan',
      'lunch',
      'dinner',
      'jajan',
      'snack',
      'roti',
      'warteg',
      'gofood',
      'grabfood',
      'shopeefood',
      'geprek',
      'burger',
      'pizza',
      'es ',
      'boba',
      'cilok',
      'gorengan',
      'pecel',
      'bubur',
    ],
  },
  {
    categoryId: 'cat-exp-transport',
    keywords: [
      'bensin',
      'pertamax',
      'pertalite',
      'bbm',
      'parkir',
      'tol',
      'gojek',
      'grab',
      'ojol',
      'ojek',
      'maxim',
      'kereta',
      'krl',
      'mrt',
      'lrt',
      'bus',
      'transjakarta',
      'tiket',
      'servis motor',
      'servis mobil',
      'cuci motor',
      'taksi',
      'bluebird',
    ],
  },
  {
    categoryId: 'cat-exp-bills',
    keywords: [
      'listrik',
      'pln',
      'token',
      'air',
      'pdam',
      'internet',
      'wifi',
      'indihome',
      'pulsa',
      'kuota',
      'paket data',
      'bpjs',
      'cicilan',
      'tagihan',
      'langganan',
      'netflix',
      'spotify',
      'youtube',
      'icloud',
    ],
  },
  {
    categoryId: 'cat-exp-shopping',
    keywords: [
      'belanja',
      'indomaret',
      'alfamart',
      'supermarket',
      'tokopedia',
      'shopee',
      'lazada',
      'baju',
      'sepatu',
      'celana',
      'skincare',
      'sabun',
      'shampoo',
      'odol',
      'galon',
      'beras',
      'sembako',
      'pasar',
      'minimarket',
    ],
  },
  {
    categoryId: 'cat-exp-health',
    keywords: ['obat', 'apotek', 'dokter', 'klinik', 'rumah sakit', 'rs', 'vitamin', 'gym', 'olahraga', 'gigi'],
  },
  {
    categoryId: 'cat-exp-leisure',
    keywords: ['bioskop', 'nonton', 'film', 'game', 'topup game', 'steam', 'konser', 'wisata', 'jalan-jalan', 'liburan', 'hotel'],
  },
  {
    categoryId: 'cat-exp-education',
    keywords: ['buku', 'kursus', 'kelas', 'kuliah', 'spp', 'les', 'udemy', 'seminar', 'alat tulis'],
  },
  {
    categoryId: 'cat-exp-housing',
    keywords: ['kos', 'kost', 'kontrakan', 'sewa', 'laundry', 'londri', 'perabot', 'gas elpiji', 'gas'],
  },
  {
    categoryId: 'cat-exp-family',
    keywords: ['orang tua', 'ortu', 'ibu', 'ayah', 'mama', 'papa', 'kado', 'kondangan', 'sedekah', 'zakat', 'infak', 'donasi'],
  },
  {
    categoryId: 'cat-inc-salary',
    keywords: ['gaji', 'gajian', 'salary'],
  },
  {
    categoryId: 'cat-inc-bonus',
    keywords: ['bonus', 'thr', 'insentif'],
  },
  {
    categoryId: 'cat-inc-business',
    keywords: ['freelance', 'proyek', 'project', 'jualan', 'omzet', 'klien', 'honor', 'fee'],
  },
  {
    categoryId: 'cat-inc-invest',
    keywords: ['dividen', 'bunga', 'saham', 'reksadana', 'obligasi', 'profit'],
  },
  {
    categoryId: 'cat-inc-gift',
    keywords: ['cashback', 'hadiah', 'reimburse', 'angpao'],
  },
];

const SLANG_AMOUNTS: Array<{ regex: RegExp; amount: number }> = [
  { regex: /\bseceng\b/i, amount: 1000 },
  { regex: /\bnoceng\b/i, amount: 2000 },
  { regex: /\bsamceng\b/i, amount: 3000 },
  { regex: /\bgoceng\b/i, amount: 5000 },
  { regex: /\bceban\b/i, amount: 10000 },
  { regex: /\bnoban\b/i, amount: 20000 },
  { regex: /\bgoban\b/i, amount: 50000 },
  { regex: /\bcepek\b/i, amount: 100000 },
];

function extractAmount(segment: string): { amount: number; matchedText: string } | null {
  // 1. Standard shorthand & numeric forms: 10rb, 24 ribu, 1,5jt, 1.5 juta, 50k, Rp 25.000, 25000
  const unitRegex =
    /(?:rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d{1,2})?)\s*(rb|ribu|k|jt|juta|m|miliar|ratus)\b/i;
  const unitMatch = segment.match(unitRegex);
  if (unitMatch) {
    const rawNum = unitMatch[1];
    const unit = unitMatch[2].toLowerCase();
    let numeric: number;
    if (/^\d{1,3}(?:\.\d{3})+$/.test(rawNum)) {
      numeric = Number(rawNum.replace(/\./g, ''));
    } else {
      numeric = Number(rawNum.replace(',', '.'));
    }

    let multiplier = 1;
    if (unit === 'rb' || unit === 'ribu' || unit === 'k') multiplier = 1_000;
    else if (unit === 'jt' || unit === 'juta') multiplier = 1_000_000;
    else if (unit === 'm' || unit === 'miliar') multiplier = 1_000_000_000;
    else if (unit === 'ratus') multiplier = 100;

    const amount = Math.round(numeric * multiplier);
    if (amount > 0) {
      return { amount, matchedText: unitMatch[0] };
    }
  }

  // 2. Indonesian slang ("goceng", "ceban", "goban", "cepek")
  for (const slang of SLANG_AMOUNTS) {
    const m = segment.match(slang.regex);
    if (m) {
      return { amount: slang.amount, matchedText: m[0] };
    }
  }

  // 3. Plain Rupiah numbers >= 500 (avoid matching "2 hari lalu" or "tanggal 5")
  const plainRegex = /(?:rp\.?\s*)(\d{1,3}(?:[.,]\d{3})+|\d{3,10})\b/gi;
  let match: RegExpExecArray | null;
  while ((match = plainRegex.exec(segment)) !== null) {
    const cleaned = match[1].replace(/[.,]/g, '');
    const val = Number.parseInt(cleaned, 10);
    if (val >= 500) {
      return { amount: val, matchedText: match[0] };
    }
  }

  // 4. Bare number >= 1000 without Rp prefix
  const bareRegex = /\b(\d{1,3}(?:\.\d{3})+|\d{4,10})\b/g;
  while ((match = bareRegex.exec(segment)) !== null) {
    const cleaned = match[1].replace(/\./g, '');
    const val = Number.parseInt(cleaned, 10);
    if (val >= 1000 && val !== 2025 && val !== 2026 && val !== 2027) {
      return { amount: val, matchedText: match[0] };
    }
  }

  return null;
}

function extractDateInfo(
  segment: string,
  referenceIso: string,
): { occurredAt: string; dateLabel: string; cleaned: string; hasExplicitDate: boolean } {
  const ref = new Date(referenceIso);
  let offsetDays = 0;
  let label = 'Hari Ini';
  let cleaned = segment;
  let hasExplicitDate = false;

  const daysAgoMatch = cleaned.match(/\b(\d{1,2})\s*hari\s*(?:yang\s*)?lalu\b/i);
  if (daysAgoMatch) {
    offsetDays = -Number.parseInt(daysAgoMatch[1], 10);
    label = `${Math.abs(offsetDays)} hari lalu`;
    cleaned = cleaned.replace(daysAgoMatch[0], ' ');
    hasExplicitDate = true;
  } else if (/\b(?:kemarin\s+lusa|lusa\s+lalu)\b/i.test(cleaned)) {
    offsetDays = -2;
    label = '2 hari lalu';
    cleaned = cleaned.replace(/\b(?:kemarin\s+lusa|lusa\s+lalu)\b/i, ' ');
    hasExplicitDate = true;
  } else if (/\bkemarin\b/i.test(cleaned)) {
    offsetDays = -1;
    label = 'Kemarin';
    cleaned = cleaned.replace(/\bkemarin\b/i, ' ');
    hasExplicitDate = true;
  } else if (/\b(?:hari\s+ini|tadi\s+pagi|tadi\s+siang|tadi\s+sore|tadi\s+malam|barusan|tadi)\b/i.test(cleaned)) {
    offsetDays = 0;
    label = 'Hari Ini';
    cleaned = cleaned.replace(
      /\b(?:hari\s+ini|tadi\s+pagi|tadi\s+siang|tadi\s+sore|tadi\s+malam|barusan|tadi)\b/i,
      ' ',
    );
    hasExplicitDate = true;
  }

  const target = new Date(ref);
  target.setDate(target.getDate() + offsetDays);
  return {
    occurredAt: target.toISOString(),
    dateLabel: label,
    cleaned,
    hasExplicitDate,
  };
}

function splitIntoClauses(rawText: string): string[] {
  const normalized = rawText
    .replace(/\r?\n/g, ', ')
    .replace(/\s*;\s*/g, ', ')
    .trim();

  // Split on clause-separating commas (NOT decimal commas like "8,5jt") and conjunctions (NOT "2 hari lalu")
  const rawParts = normalized
    .split(/\s*(?:(?<!\d),(?!\d)|,(?=\s)|\b(?:terus|sama|dan juga)\b|(?<!(?:hari|minggu|bulan|tahun|lusa|yang)\s+)\blalu\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);

  // Also handle "beli nasi padang 10rb dan es teh 5rb" where "dan" separates two priced clauses
  const finalParts: string[] = [];
  for (const part of rawParts) {
    const subParts = part.split(/\s+\bdan\b\s+/i).map((s) => s.trim()).filter(Boolean);
    if (subParts.length > 1 && subParts.every((s) => extractAmount(s) !== null)) {
      finalParts.push(...subParts);
    } else {
      finalParts.push(part);
    }
  }

  return finalParts.length > 0 ? finalParts : [normalized];
}

const GENERIC_WALLET_STOPWORDS = new Set([
  'dompet',
  'rekening',
  'bank',
  'akun',
  'kartu',
  'wallet',
  'ewallet',
  'tabungan',
  'utama',
  'pribadi',
  'saya',
  'tunai',
  'cash',
]);

const GENERIC_CATEGORY_STOPWORDS = new Set([
  'dan',
  'atau',
  'lainnya',
  'biaya',
  'uang',
  'pengeluaran',
  'pemasukan',
  'bulanan',
]);

function normalizeForMatch(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findWholePhraseIndex(haystack: string, needle: string): number {
  if (!needle) return -1;
  const match = new RegExp(`(?:^|\\s)(${escapeRegExp(needle)})(?:$|\\s)`, 'i').exec(haystack);
  if (!match) return -1;
  return match.index + (match[0].length - match[1].length);
}

export function matchDynamicCategoryFromText(
  rawText: string,
  txType: 'income' | 'expense' | 'transfer',
  categories: Array<{ id: string; name: string; type: 'income' | 'expense' }>,
): { categoryId: string | null; categoryName: string | null; matched: boolean } {
  if (txType === 'transfer') {
    return { categoryId: null, categoryName: null, matched: false };
  }

  const available = categories.length > 0 ? categories : DEFAULT_CATEGORIES;
  const typedCategories = available.filter((c) => c.type === txType);
  const normText = normalizeForMatch(rawText);
  const textLower = rawText.toLowerCase();

  // 1. Dynamic direct & token match against ALL user categories (longest/most specific name wins)
  const scoredCats = typedCategories
    .map((cat) => {
      const normName = normalizeForMatch(cat.name);
      if (!normName) return null;

      // Exact full category name phrase match
      if (findWholePhraseIndex(normText, normName) >= 0) {
        return { cat, score: 1000 + normName.length };
      }

      // Distinctive token match (e.g. custom category "Cicilan Rumah" or "Kopi & Nongkrong")
      const tokens = normName
        .split(' ')
        .filter((t) => t.length >= 3 && !GENERIC_CATEGORY_STOPWORDS.has(t));
      let tokenScore = 0;
      for (const tok of tokens) {
        if (findWholePhraseIndex(normText, tok) >= 0) {
          tokenScore += 200 + tok.length;
        }
      }
      if (tokenScore > 0) {
        return { cat, score: tokenScore };
      }
      return null;
    })
    .filter((x): x is { cat: { id: string; name: string; type: 'income' | 'expense' }; score: number } => x !== null)
    .sort((a, b) => b.score - a.score);

  if (scoredCats.length > 0) {
    return {
      categoryId: scoredCats[0].cat.id,
      categoryName: scoredCats[0].cat.name,
      matched: true,
    };
  }

  // 2. General Indonesian keyword heuristics mapped dynamically to available categories
  for (const entry of CATEGORY_KEYWORD_MAP) {
    const found = entry.keywords.some((kw) => textLower.includes(kw));
    if (found) {
      const cat = typedCategories.find((c) => c.id === entry.categoryId);
      if (cat) {
        return { categoryId: cat.id, categoryName: cat.name, matched: true };
      }
    }
  }

  // 3. Fallback to "Lainnya"
  const fallback =
    typedCategories.find((c) => c.id === (txType === 'income' ? 'cat-inc-other' : 'cat-exp-other')) ??
    typedCategories[typedCategories.length - 1] ??
    null;

  return fallback
    ? { categoryId: fallback.id, categoryName: fallback.name, matched: false }
    : { categoryId: null, categoryName: null, matched: false };
}

function scoreWalletsInText(
  normText: string,
  wallets: Array<{ id: string; name: string; type: string }>,
): Array<{ wallet: { id: string; name: string; type: string }; score: number; index: number }> {
  const scored: Array<{ wallet: { id: string; name: string; type: string }; score: number; index: number }> = [];

  for (const w of wallets) {
    const normName = normalizeForMatch(w.name);
    if (!normName) continue;

    // 1. Exact full wallet name match (e.g. "bank jago", "bca blu", "gopay")
    const fullIdx = findWholePhraseIndex(normText, normName);
    if (fullIdx >= 0) {
      scored.push({ wallet: w, score: 1000 + normName.length, index: fullIdx });
      continue;
    }

    // 2. Distinctive token match (e.g. "jago" matches "Bank Jago", ignoring generic words like "bank"/"dompet")
    const tokens = normName
      .split(' ')
      .filter((t) => t.length >= 3 && !GENERIC_WALLET_STOPWORDS.has(t));
    let bestTokenIdx = -1;
    let tokenScore = 0;
    for (const tok of tokens) {
      const tIdx = findWholePhraseIndex(normText, tok);
      if (tIdx >= 0) {
        tokenScore += 250 + tok.length;
        if (bestTokenIdx === -1 || tIdx < bestTokenIdx) {
          bestTokenIdx = tIdx;
        }
      }
    }
    if (tokenScore > 0 && bestTokenIdx >= 0) {
      scored.push({ wallet: w, score: tokenScore, index: bestTokenIdx });
      continue;
    }

    // 3. Generic type fallback ONLY when user explicitly says "tunai"/"cash"
    const cashIdx = Math.max(findWholePhraseIndex(normText, 'tunai'), findWholePhraseIndex(normText, 'cash'));
    if (cashIdx >= 0 && w.type === 'cash') {
      scored.push({ wallet: w, score: 50, index: cashIdx });
    }
  }

  return scored;
}

export function matchDynamicWalletFromText(
  rawText: string,
  wallets: Array<{ id: string; name: string; type: string }>,
  txType: 'income' | 'expense' | 'transfer' = 'expense',
  fallbackFirst = true,
): { walletId: string | null; toWalletId: string | null; matched: boolean } {
  if (wallets.length === 0) return { walletId: null, toWalletId: null, matched: false };

  const normText = normalizeForMatch(rawText);
  if (!normText) {
    return { walletId: fallbackFirst ? wallets[0].id : null, toWalletId: null, matched: false };
  }

  // For transfer with "ke", match source before "ke" and destination after "ke"
  if (txType === 'transfer') {
    const keSplit = normText.split(/\bke\b/i);
    if (keSplit.length >= 2) {
      const fromMatches = scoreWalletsInText(keSplit[0], wallets).sort((a, b) => b.score - a.score);
      const toMatches = scoreWalletsInText(keSplit.slice(1).join(' '), wallets).sort((a, b) => b.score - a.score);
      const fromWallet = fromMatches[0]?.wallet ?? null;
      const toWallet = toMatches.find((m) => m.wallet.id !== fromWallet?.id)?.wallet ?? toMatches[0]?.wallet ?? null;
      if (fromWallet && toWallet && fromWallet.id !== toWallet.id) {
        return { walletId: fromWallet.id, toWalletId: toWallet.id, matched: true };
      }
    }
  }

  const allMatches = scoreWalletsInText(normText, wallets);
  if (txType === 'transfer' && allMatches.length >= 2) {
    const byPosition = [...allMatches].sort((a, b) => a.index - b.index);
    const first = byPosition[0].wallet;
    const second = byPosition.find((m) => m.wallet.id !== first.id)?.wallet ?? null;
    return { walletId: first.id, toWalletId: second?.id ?? null, matched: true };
  }

  if (allMatches.length >= 1) {
    const best = [...allMatches].sort((a, b) => b.score - a.score || a.index - b.index)[0];
    return { walletId: best.wallet.id, toWalletId: null, matched: true };
  }

  return {
    walletId: fallbackFirst ? wallets[0].id : null,
    toWalletId: null,
    matched: false,
  };
}

function matchCategory(
  textLower: string,
  txType: 'income' | 'expense' | 'transfer',
  categories: Array<{ id: string; name: string; type: 'income' | 'expense' }>,
): { categoryId: string | null; categoryName: string | null } {
  const res = matchDynamicCategoryFromText(textLower, txType, categories);
  return { categoryId: res.categoryId, categoryName: res.categoryName };
}

function matchWallets(
  textLower: string,
  txType: 'income' | 'expense' | 'transfer',
  wallets: Array<{ id: string; name: string; type: string }>,
): { walletId: string | null; toWalletId: string | null } {
  const res = matchDynamicWalletFromText(textLower, wallets, txType, true);
  return { walletId: res.walletId, toWalletId: res.toWalletId };
}

function cleanNote(segmentWithoutDate: string, amountText: string): string {
  let note = segmentWithoutDate
    .replace(amountText, ' ')
    .replace(/\b(?:rp\.?|rupiah)\b/gi, ' ')
    .replace(/\b(?:pake|pakai|via|lewat|dengan|dari|ke)\s*$/i, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  note = note.replace(/^[-,.\s]+|[-,.\s]+$/g, '');
  if (!note) return 'Transaksi suara';
  return note.charAt(0).toUpperCase() + note.slice(1);
}

/**
 * Deterministic offline Indonesian natural-language parser.
 * Handles utterances like:
 * - "hari ini beli nasi padang 10rb"
 * - "kemarin beli mie ayam 24rb"
 * - "hari ini beli nasi padang 10rb, kemarin beli mie ayam 24rb"
 * - "tadi terima gaji 8,5jt masuk Rekening Utama"
 */
export function parseIndonesianNaturalText(
  req: Pick<VoiceParseRequest, 'text' | 'referenceIso' | 'wallets' | 'categories'>,
): VoiceParseResponse {
  const transcript = (req.text ?? '').trim();
  if (!transcript) {
    return {
      transcript: '',
      engine: 'local',
      model: 'veridger-local-id-v1',
      items: [],
      warning: 'Tidak ada ucapan atau teks yang terdeteksi.',
    };
  }

  const clauses = splitIntoClauses(transcript);
  const items: VoiceParsedItem[] = [];

  // Carry forward date if user says "kemarin beli mie ayam 24rb dan es teh 5rb"
  let carriedDate: { occurredAt: string; dateLabel: string } | null = null;

  for (const clause of clauses) {
    const amountMatch = extractAmount(clause);
    if (!amountMatch) continue;

    const dateInfo = extractDateInfo(clause, req.referenceIso);
    let occurredAt = dateInfo.occurredAt;
    let dateLabel = dateInfo.dateLabel;
    if (dateInfo.hasExplicitDate) {
      carriedDate = { occurredAt, dateLabel };
    } else if (carriedDate) {
      occurredAt = carriedDate.occurredAt;
      dateLabel = carriedDate.dateLabel;
    }

    const lower = clause.toLowerCase();
    const isTransfer =
      TRANSFER_KEYWORDS.some((kw) => lower.includes(kw)) &&
      (req.wallets?.length ?? 0) >= 2 &&
      lower.includes(' ke ');
    const isIncome = !isTransfer && INCOME_KEYWORDS.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(lower));
    const txType: 'income' | 'expense' | 'transfer' = isTransfer ? 'transfer' : isIncome ? 'income' : 'expense';

    const cat = matchCategory(lower, txType, req.categories ?? []);
    const walletMatch = matchWallets(lower, txType, req.wallets ?? []);
    const note = cleanNote(dateInfo.cleaned, amountMatch.matchedText);

    items.push({
      type: txType,
      amount: amountMatch.amount,
      occurredAt,
      dateLabel,
      categoryId: cat.categoryId,
      categoryName: cat.categoryName,
      walletId: walletMatch.walletId,
      toWalletId: walletMatch.toWalletId,
      note,
      confidence: cat.categoryId && !cat.categoryId.endsWith('-other') ? 0.9 : 0.82,
    });
  }

  return {
    transcript,
    engine: 'local',
    model: 'veridger-local-id-v1',
    items,
    warning:
      items.length === 0
        ? 'Nominal tidak ditemukan. Contoh: "hari ini beli nasi padang 10rb".'
        : undefined,
  };
}
