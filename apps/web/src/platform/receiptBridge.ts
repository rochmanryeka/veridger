import type { ReceiptMimeType } from '@veridger/shared';

export interface PreparedReceiptImage {
  imageBase64: string;
  mimeType: ReceiptMimeType;
  previewUrl: string;
  sizeBytes: number;
}

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;
const MAX_RAW_FALLBACK_BYTES = 4 * 1024 * 1024;

function normalizeSupportedMime(rawType: string): ReceiptMimeType {
  const lower = rawType.toLowerCase();
  if (lower === 'image/png') return 'image/png';
  if (lower === 'image/webp') return 'image/webp';
  if (lower === 'image/heic') return 'image/heic';
  if (lower === 'image/heif') return 'image/heif';
  return 'image/jpeg';
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Gagal membaca file gambar struk.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar struk.'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Format gambar tidak dapat dirender di browser.'));
    img.src = src;
  });
}

function extractBase64Payload(dataUrl: string): string {
  const commaIdx = dataUrl.indexOf(',');
  return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
}

/**
 * Compresses and resizes a captured/selected receipt photo into a crisp JPEG
 * (<= 1600px longest side) so mobile camera shots stay fast and well under
 * serverless request limits while keeping receipt text sharp for Gemini OCR.
 */
export async function prepareReceiptImage(file: File): Promise<PreparedReceiptImage> {
  if (!file.type.startsWith('image/') && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
    throw new Error('Pilih file gambar struk (JPG, PNG, WebP, atau HEIC).');
  }

  const rawDataUrl = await readBlobAsDataUrl(file);

  try {
    const img = await loadImageElement(rawDataUrl);
    const { naturalWidth, naturalHeight } = img;
    if (naturalWidth > 0 && naturalHeight > 0) {
      const longest = Math.max(naturalWidth, naturalHeight);
      const scale = longest > MAX_DIMENSION ? MAX_DIMENSION / longest : 1;
      const targetW = Math.max(1, Math.round(naturalWidth * scale));
      const targetH = Math.max(1, Math.round(naturalHeight * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, targetW, targetH);
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
        const base64 = extractBase64Payload(compressedDataUrl);
        return {
          imageBase64: base64,
          mimeType: 'image/jpeg',
          previewUrl: compressedDataUrl,
          sizeBytes: Math.round((base64.length * 3) / 4),
        };
      }
    }
  } catch {
    // Fallback for formats like HEIC that browser <img> cannot decode directly
  }

  if (file.size > MAX_RAW_FALLBACK_BYTES) {
    throw new Error('Ukuran gambar terlalu besar (> 4 MB). Coba gunakan foto JPG/PNG atau kompres terlebih dahulu.');
  }

  const fallbackMime = normalizeSupportedMime(file.type);
  const base64 = extractBase64Payload(rawDataUrl);
  return {
    imageBase64: base64,
    mimeType: fallbackMime,
    previewUrl: rawDataUrl,
    sizeBytes: file.size,
  };
}
