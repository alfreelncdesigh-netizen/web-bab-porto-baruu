export type ProtectionTriggerReason =
  | 'print-media'
  | 'keyboard-printscreen'
  | 'custom-detector';

export interface BrowserCaptureCapabilities {
  /** Dukungan asli browser mendeteksi Print / Save-as-PDF via event beforeprint & CSS @media print */
  printCaptureSupported: boolean;
  /** Event tombol PrintScreen hanya terdeteksi jika OS meneruskan event keyboard ke browser (tidak terjamin) */
  keyboardPrintScreenBestEffort: boolean;
  /** Browser web standar tidak memiliki API untuk mendeteksi screenshot native OS (tombol fisik HP / Snipping OS) */
  nativeOsScreenshotApiSupported: boolean;
  /** Browser web tidak dapat memblokir tangkapan layar hardware OS (tidak ada padanan FLAG_SECURE di web) */
  hardwareScreenshotPreventable: boolean;
  /** Keberadaan Screen Capture API (hanya untuk izin rekam layar yang diminta website, bukan deteksi screenshot luar) */
  screenCaptureApiPresent: boolean;
}

export interface ProtectionState {
  active: boolean;
  reason: ProtectionTriggerReason | null;
  triggeredAt: number | null;
  capabilities: BrowserCaptureCapabilities;
}

export interface WatermarkProtectionConfig {
  /** Durasi tampilan watermark sementara saat event keyboard screenshot benar-benar tertangkap browser (ms) */
  transientDurationMs: number;
  /** Nonaktifkan overlay watermark saat berada di Mode Admin terautentikasi */
  bypassInAdminMode: boolean;
}

export interface ProtectionDetectorContext {
  activate: (reason: ProtectionTriggerReason, autoResetMs?: number) => void;
  deactivate: (reason?: ProtectionTriggerReason) => void;
  isBypassed: () => boolean;
}

export interface ProtectionDetector {
  id: string;
  install: (context: ProtectionDetectorContext) => () => void;
}
