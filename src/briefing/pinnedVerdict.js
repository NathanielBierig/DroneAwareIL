// The slim pinned verdict bar (issue 18): while the verdict card is scrolled out
// of view, a bar with only the verdict and the place stays at the top of the
// briefing ("Caution · Tel Aviv"). Clicking it scrolls back up. The bar is in
// the rendered markup (render.js); this only shows, hides and wires it.

let observer = null;

/** The nearest ancestor that scrolls (the side bar, or its phone sheet); null for the page. */
function scroller(el) {
  for (let node = el?.parentElement; node; node = node.parentElement) {
    const { overflowY } = globalThis.getComputedStyle?.(node) ?? {};
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }
  return null;
}

/**
 * @param {Element|null} root the element holding the rendered briefing (#result)
 * @param {typeof IntersectionObserver} [IO] injectable for tests
 */
export function bindPinnedVerdict(root, IO = globalThis.IntersectionObserver) {
  observer?.disconnect();
  observer = null;
  const pin = root?.querySelector?.('.pin');
  const verdict = root?.querySelector?.('.verdict');
  if (!pin || !verdict) return null;
  pin.addEventListener('click', () => {
    root.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  });
  if (typeof IO !== 'function') return null;
  // Only once the verdict has gone above the top edge: not while it is still
  // below, on a short sheet that has not scrolled yet. A verdict with no size
  // is not laid out (the phone sheet is down, whose styles show the bar
  // anyway): called "scrolled away", it would leave the bar over the
  // awareness notice once the sheet is raised, which fires no new entry.
  observer = new IO(
    ([entry]) => {
      const top = entry.rootBounds?.top ?? 0;
      const { height, bottom } = entry.boundingClientRect;
      pin.hidden = entry.isIntersecting || height === 0 || bottom > top + 1;
    },
    { root: scroller(root) },
  );
  observer.observe(verdict);
  return observer;
}
