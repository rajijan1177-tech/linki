export interface NativeCapturedPage {
  url: string;
  title: string;
  text: string;
}

interface LinkiAndroidInterface {
  isNativeBrowser?: () => boolean;
  openBrowser?: (url: string) => void;
  returnToBrowser?: () => void;
  consumeCapturedPage?: () => string;
}

function getBridge(): LinkiAndroidInterface | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as unknown as { LinkiAndroid?: LinkiAndroidInterface }).LinkiAndroid;
  if (!candidate || typeof candidate.isNativeBrowser !== 'function') return null;
  return candidate;
}

export function isNativeAndroidBrowser(): boolean {
  try {
    return Boolean(getBridge()?.isNativeBrowser?.());
  } catch {
    return false;
  }
}

export function openNativeBrowser(url: string): boolean {
  const bridge = getBridge();
  if (!bridge || typeof bridge.openBrowser !== 'function') return false;
  try {
    bridge.openBrowser(url);
    return true;
  } catch {
    return false;
  }
}

export function returnToNativeBrowser(fallbackUrl?: string): boolean {
  const bridge = getBridge();
  if (!bridge) return false;
  try {
    if (typeof bridge.returnToBrowser === 'function') {
      bridge.returnToBrowser();
      return true;
    }
    if (fallbackUrl && /^https?:\/\//i.test(fallbackUrl) && typeof bridge.openBrowser === 'function') {
      bridge.openBrowser(fallbackUrl);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function consumeNativeCapture(): NativeCapturedPage | null {
  const bridge = getBridge();
  if (!bridge || typeof bridge.consumeCapturedPage !== 'function') return null;
  try {
    const raw = bridge.consumeCapturedPage();
    if (!raw || !raw.trim()) return null;
    const parsed = JSON.parse(raw) as Partial<NativeCapturedPage>;
    if (!parsed.text || !parsed.text.trim()) return null;
    return {
      url: typeof parsed.url === 'string' ? parsed.url : '',
      title: typeof parsed.title === 'string' ? parsed.title : 'Captured Screen',
      text: parsed.text.trim(),
    };
  } catch {
    return null;
  }
}
