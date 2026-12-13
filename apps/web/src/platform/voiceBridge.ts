/**
 * Cross-platform Voice Recorder & Speech Preview Bridge (Web PWA + iOS Safari + Tauri 2.0 WebView).
 * Captures mic audio via MediaRecorder (plus real-time RMS meter for waveform bars)
 * and optionally attaches browser SpeechRecognition (id-ID) live transcript for offline fallback.
 */

export interface RecordedAudioResult {
  audioBase64: string;
  mimeType: 'audio/webm' | 'audio/ogg' | 'audio/wav' | 'audio/aac' | 'audio/m4a';
  durationMs: number;
  liveTranscript: string;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  start(): void;
  stop(): void;
}

export function isMicrophoneSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

function selectPreferredRecorderMime(): { recorderMime: string; geminiMime: RecordedAudioResult['mimeType'] } {
  if (typeof MediaRecorder === 'undefined') {
    return { recorderMime: '', geminiMime: 'audio/wav' };
  }
  const candidates: Array<{ recorderMime: string; geminiMime: RecordedAudioResult['mimeType'] }> = [
    { recorderMime: 'audio/webm;codecs=opus', geminiMime: 'audio/webm' },
    { recorderMime: 'audio/webm', geminiMime: 'audio/webm' },
    { recorderMime: 'audio/ogg;codecs=opus', geminiMime: 'audio/ogg' },
    { recorderMime: 'audio/mp4', geminiMime: 'audio/m4a' },
    { recorderMime: 'audio/aac', geminiMime: 'audio/aac' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.recorderMime)) {
      return c;
    }
  }
  return { recorderMime: '', geminiMime: 'audio/webm' };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca data rekaman audio.'));
    reader.readAsDataURL(blob);
  });
}

export class VoiceRecorderSession {
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private audioContext: AudioContext | null = null;
  private rafId: number | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private geminiMime: RecordedAudioResult['mimeType'] = 'audio/webm';
  private recognition: SpeechRecognitionLike | null = null;
  private transcript = '';

  async start(callbacks: {
    onLevel: (levels: number[]) => void;
    onTranscript: (text: string) => void;
  }): Promise<void> {
    if (!isMicrophoneSupported()) {
      throw new Error('Mikrofon tidak didukung pada perangkat atau konteks browser ini (pastikan HTTPS/localhost).');
    }

    this.chunks = [];
    this.transcript = '';
    this.startedAt = Date.now();

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const chosen = selectPreferredRecorderMime();
    this.geminiMime = chosen.geminiMime;

    this.recorder = chosen.recorderMime
      ? new MediaRecorder(this.stream, { mimeType: chosen.recorderMime })
      : new MediaRecorder(this.stream);

    this.recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        this.chunks.push(event.data);
      }
    };
    this.recorder.start(250);

    // Real-time audio bar levels (16 crisp bars)
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioContext = new AudioCtx();
      const source = this.audioContext.createMediaStreamSource(this.stream);
      const analyser = this.audioContext.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const freqData = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        analyser.getByteFrequencyData(freqData);
        const bars: number[] = [];
        for (let i = 0; i < 16; i++) {
          const v = freqData[i] ?? 0;
          bars.push(Math.max(0.12, Math.min(1, v / 200)));
        }
        callbacks.onLevel(bars);
        this.rafId = requestAnimationFrame(tick);
      };
      this.rafId = requestAnimationFrame(tick);
    } catch {
      // Audio visualization is optional
    }

    // Optional live Indonesian speech preview (also powers offline fallback)
    try {
      const w = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      };
      const SpeechCtor = w.SpeechRecognition || w.webkitSpeechRecognition;
      if (SpeechCtor) {
        const rec = new SpeechCtor();
        rec.lang = 'id-ID';
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (event) => {
          const parts: string[] = [];
          for (let i = 0; i < event.results.length; i++) {
            parts.push(event.results[i][0].transcript);
          }
          this.transcript = parts.join(' ').trim();
          callbacks.onTranscript(this.transcript);
        };
        rec.onerror = () => {
          // Ignore browser speech errors; MediaRecorder audio still works with Gemini
        };
        rec.start();
        this.recognition = rec;
      }
    } catch {
      // Ignore if SpeechRecognition cannot start alongside MediaRecorder
    }
  }

  async stop(): Promise<RecordedAudioResult> {
    const durationMs = Math.max(100, Date.now() - this.startedAt);

    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // Ignore
      }
      this.recognition = null;
    }

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.audioContext) {
      await this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }

    const blob = await new Promise<Blob>((resolve) => {
      if (!this.recorder || this.recorder.state === 'inactive') {
        resolve(new Blob(this.chunks, { type: this.geminiMime }));
        return;
      }
      this.recorder.onstop = () => {
        resolve(new Blob(this.chunks, { type: this.recorder?.mimeType || this.geminiMime }));
      };
      this.recorder.stop();
    });

    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.recorder = null;

    const audioBase64 = await blobToBase64(blob);
    return {
      audioBase64,
      mimeType: this.geminiMime,
      durationMs,
      liveTranscript: this.transcript,
    };
  }

  abort(): void {
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // Ignore
      }
      this.recognition = null;
    }
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.audioContext) {
      void this.audioContext.close().catch(() => undefined);
      this.audioContext = null;
    }
    if (this.recorder && this.recorder.state !== 'inactive') {
      try {
        this.recorder.stop();
      } catch {
        // Ignore
      }
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.recorder = null;
  }
}
