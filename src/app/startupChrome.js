/** The longest the cover waits for restoration, which carries on behind it. */
const RESTORE_COVER_LIMIT_MS = 15_000;

/** Lift the loading cover after restoration, and own the provider settings. */
export function startApplicationChrome({
  loadingScreen,
  styleManager,
  signal,
  initializeSettings,
}) {
  let disposed = false;
  let resolveDelay;
  let resolveLimit;
  const coverLimit = new Promise((resolve) => {
    resolveLimit = resolve;
  });
  const limitTimer = setTimeout(resolveLimit, RESTORE_COVER_LIMIT_MS);
  const minimumDelay = new Promise((resolve) => {
    resolveDelay = resolve;
  });
  const delayTimer = setTimeout(resolveDelay, 1000);
  void Promise.race([
    Promise.all([styleManager.initialRestorePromise, minimumDelay]),
    coverLimit,
  ])
    .catch(() => {
      /* Restoration reports its own outcome through the controls. */
    })
    .then(() => {
      clearTimeout(limitTimer);
      if (disposed || signal.aborted) return;
      loadingScreen.classList.add('hidden');
    });
  const keySetup = Promise.resolve(
    signal.aborted ? null : initializeSettings?.({ signal }),
  );
  // Own the pending initializer too; it must not reveal a dialog after abort.
  void keySetup.catch(() =>
    console.error('Provider settings initialization failed'),
  );
  return async () => {
    disposed = true;
    clearTimeout(delayTimer);
    clearTimeout(limitTimer);
    resolveDelay();
    (await keySetup.catch(() => null))?.destroy();
  };
}
