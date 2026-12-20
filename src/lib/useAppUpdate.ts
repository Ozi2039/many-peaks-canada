import { useCallback, useEffect, useRef, useState } from 'react';

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
const START_DELAY_MS = 1500;

/** The hashed script and stylesheet URLs identify one app build. */
function assetSignature(root: Document): string {
  const refs = root.querySelectorAll<HTMLElement>('script[type="module"][src], link[rel="stylesheet"][href]');
  const values: string[] = [];
  refs.forEach((node) => {
    const value = node.getAttribute('src') ?? node.getAttribute('href');
    if (value) values.push(value);
  });
  return values.sort().join('|');
}

async function fetchLatestSignature(): Promise<string | null> {
  try {
    const url = new URL('./index.html', document.baseURI);
    url.searchParams.set('_update', String(Date.now()));
    const response = await fetch(url, { cache: 'no-store', headers: { Accept: 'text/html' } });
    if (!response.ok) return null;
    const html = await response.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const signature = assetSignature(doc);
    return signature || null;
  } catch {
    return null;
  }
}

async function activateNewWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration =
      (await navigator.serviceWorker.getRegistration()) ??
      (await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }));
    await registration.update();
    const worker = registration.installing ?? registration.waiting;
    if (worker && worker.state !== 'activated') {
      await new Promise<void>((resolve) => {
        const finish = () => {
          if (worker.state === 'activated' || worker.state === 'redundant') resolve();
        };
        worker.addEventListener('statechange', finish);
        window.setTimeout(resolve, 2500);
        finish();
      });
    }
  } catch {
    /* A normal reload still loads the new files. */
  }
}

/** Checks for a new build while the app is open or comes back to the foreground. */
export function useAppUpdate() {
  const [updateVersion, setUpdateVersion] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const dismissedRef = useRef<string | null>(null);
  const checkingRef = useRef(false);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    let cancelled = false;
    const current = assetSignature(document);
    if (!current) return;

    const check = async () => {
      if (checkingRef.current || !navigator.onLine) return;
      checkingRef.current = true;
      const latest = await fetchLatestSignature();
      checkingRef.current = false;
      if (cancelled || !latest || latest === current) return;
      if (dismissedRef.current === latest) return;
      setUpdateVersion(latest);
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') void check();
    };
    const onFocus = () => void check();
    const onOnline = () => void check();

    const startTimer = window.setTimeout(() => void check(), START_DELAY_MS);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') void check();
    }, CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    window.addEventListener('pageshow', onFocus);
    return () => {
      cancelled = true;
      window.clearTimeout(startTimer);
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('pageshow', onFocus);
    };
  }, []);

  const dismiss = useCallback(() => {
    dismissedRef.current = updateVersion;
    setUpdateVersion(null);
  }, [updateVersion]);

  const applyUpdate = useCallback(async () => {
    setApplying(true);
    await activateNewWorker();
    window.location.reload();
  }, []);

  return { updateAvailable: updateVersion !== null, applying, applyUpdate, dismiss };
}
