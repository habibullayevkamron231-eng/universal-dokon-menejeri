// Android WebView ilovasi bilan ishlash uchun yordamchi funksiyalar.
// Brauzerda bu qism oddiy yuklab olish sifatida ishlaydi.

export interface AndroidBridge {
  saveFile(fileName: string, mime: string, base64: string): string;
  savePdf(fileName: string, base64: string): string;
  openPdf(fileName: string, base64: string): string;
  reload(): void;
}

declare global {
  interface Window {
    AndroidApp?: AndroidBridge;
  }
}

export function getAndroidBridge(): AndroidBridge | null {
  if (typeof window === 'undefined') return null;
  const bridge = window.AndroidApp;
  if (!bridge || typeof bridge.saveFile !== 'function') return null;
  return bridge;
}

export function isNativeApp(): boolean {
  return getAndroidBridge() !== null;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunk) {
    const part = bytes.subarray(i, Math.min(i + chunk, bytes.length));
    binary += String.fromCharCode(...part);
  }
  return btoa(binary);
}
