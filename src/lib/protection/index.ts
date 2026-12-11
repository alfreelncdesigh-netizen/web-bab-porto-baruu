export type {
  BrowserCaptureCapabilities,
  ProtectionDetector,
  ProtectionDetectorContext,
  ProtectionState,
  ProtectionTriggerReason,
  WatermarkProtectionConfig,
} from './types';

export { detectBrowserScreenshotCapabilities } from './capabilities';
export { createPrintCaptureDetector, createScreenshotKeyDetector } from './detectors';
export {
  clearProtectionOverlay,
  configureWatermarkProtection,
  getProtectionState,
  installProtectionDetectors,
  registerProtectionDetector,
  subscribeProtectionState,
} from './protectionManager';
