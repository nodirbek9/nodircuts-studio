import type { BrowserWindow, Session, WebPreferences } from "electron";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export const CSP_POLICY = [
  "default-src 'self' http://127.0.0.1:*",
  "script-src 'self' http://127.0.0.1:*",
  "style-src 'self' 'unsafe-inline' http://127.0.0.1:*",
  "img-src 'self' data: blob: http://127.0.0.1:*",
  "media-src 'self' blob: http://127.0.0.1:*",
  "font-src 'self' data: http://127.0.0.1:*",
  "connect-src 'self' http://127.0.0.1:*",
  "frame-src 'self' http://127.0.0.1:*",
  "object-src 'none'",
  "base-uri 'none'",
].join("; ");

export function createHardenedWebPreferences(preloadPath: string): WebPreferences {
  return {
    preload: preloadPath,
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    webviewTag: false,
  };
}

export function isAllowedElectronUrl(rawUrl: string): boolean {
  if (
    rawUrl.startsWith("devtools://") ||
    rawUrl.startsWith("file://") ||
    rawUrl.startsWith("data:") ||
    rawUrl.startsWith("blob:") ||
    rawUrl.startsWith("about:")
  ) {
    return true;
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export interface SecurityController {
  getBlockedAttempts(): number;
  resetBlockedAttempts(): void;
}

export function installSessionSecurity(
  ses: Session,
  options?: { isExternalHostAllowed?: (url: string) => boolean },
): SecurityController {
  let blockedExternalAttempts = 0;

  ses.webRequest.onBeforeRequest((details, callback) => {
    if (isAllowedElectronUrl(details.url)) {
      callback({ cancel: false });
      return;
    }
    if (options?.isExternalHostAllowed?.(details.url)) {
      callback({ cancel: false });
      return;
    }
    blockedExternalAttempts += 1;
    callback({ cancel: true });
  });

  ses.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...(details.responseHeaders ?? {}) };
    const contentTypeKey = Object.keys(headers).find(
      (k) => k.toLowerCase() === "content-type",
    );
    const contentType = contentTypeKey ? String(headers[contentTypeKey] ?? "") : "";
    const isHtml =
      details.resourceType === "mainFrame" ||
      details.resourceType === "subFrame" ||
      contentType.toLowerCase().includes("text/html");

    if (isHtml) {
      headers["Content-Security-Policy"] = [CSP_POLICY];
      headers["X-Content-Type-Options"] = ["nosniff"];
    }
    callback({ responseHeaders: headers });
  });

  return {
    getBlockedAttempts() {
      return blockedExternalAttempts;
    },
    resetBlockedAttempts() {
      blockedExternalAttempts = 0;
    },
  };
}

export function hardenBrowserWindow(
  win: BrowserWindow,
  isAllowedNavigation?: (url: string) => boolean,
): void {
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));

  win.webContents.on("will-navigate", (event, url) => {
    const allowed = isAllowedNavigation ? isAllowedNavigation(url) : isAllowedElectronUrl(url);
    if (!allowed) {
      event.preventDefault();
    }
  });
}
