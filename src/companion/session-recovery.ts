/** After readiness or prompt submission, an approval may belong to this
 * connection. Automatic iframe replacement could invalidate that approval. */
export function canAutomaticallyRecover(wasReady: boolean, promptSubmitted: boolean) {
  return !wasReady && !promptSubmitted;
}

/** Bound recovery attempts so a platform auth failure cannot create a reconnect loop. */
export function sessionRecoverySlot(previous: number[], now: number) {
  const recent = previous.filter(at => now - at < 60_000);
  return recent.length >= 2
    ? { attempts: recent, delay: null }
    : { attempts: [...recent, now], delay: recent.length === 0 ? 1_000 : 3_000 };
}

export function isCompanionSignIn(frameUrl: string, expectedUrl: string) {
  try {
    const actual = new URL(frameUrl), expected = new URL(expectedUrl);
    return actual.origin === expected.origin && /\/(login|sso-expired|portal-sso)\/?$/.test(actual.pathname);
  } catch { return false; }
}

/** Some platform errors navigate the frame without emitting an SDK auth event.
 * Observe navigation only; never inspect credentials, forms or chat contents. */
export function observeCompanionSignIn(container: HTMLElement, onSignIn: () => void) {
  const frames = new Map<HTMLIFrameElement, () => void>();
  let stopped = false;
  const scan = () => {
    for (const frame of container.querySelectorAll<HTMLIFrameElement>('iframe[data-praetor-companion]')) {
      if (frames.has(frame)) continue;
      const check = () => {
        if (stopped || !frame.isConnected) return;
        try {
          if (isCompanionSignIn(frame.contentWindow?.location.href || '', frame.src)) onSignIn();
        } catch { /* A cross-origin frame is opaque; SDK auth events remain authoritative. */ }
      };
      frames.set(frame, check);frame.addEventListener('load', check);check();
    }
  };
  const observer = new MutationObserver(scan);
  observer.observe(container, { childList: true, subtree: true });scan();
  return () => {
    stopped = true;observer.disconnect();
    for (const [frame, check] of frames) frame.removeEventListener('load', check);
    frames.clear();
  };
}
