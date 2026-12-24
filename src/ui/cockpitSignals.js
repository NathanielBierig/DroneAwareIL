/** The Cockpit signal rows: the statuses they show. */

/**
 * Publish the signal rows. Repeats of a key are numbered so each keeps its
 * own row.
 */
export function publishCockpitSignals() {
  const seen = new Map();
  this.publishSignals(
    this.signalItems.map((item) => {
      const identity = item.key;
      const repeat = seen.get(identity) ?? 0;
      seen.set(identity, repeat + 1);
      return {
        key: repeat ? `${identity}#${repeat}` : identity,
        className: item.tone,
        time: new Date(item.timestamp).toISOString().slice(11, 19) + 'Z',
        title: item.title,
        detail: item.detail,
      };
    }),
  );
  this.scheduleContextLayout();
}

/**
 * Log a signal as the newest row, unless its key last said the same.
 * @param {{inPlace?: boolean}} [options] `inPlace`: a status row, such as a
 *   provider's, that changes where it stands rather than log a new row, so a
 *   changing ETA never pushes a steady warning off the list; it keeps its
 *   time while it stays listed, and one pushed off comes back as the newest
 *   row.
 */
export function pushCockpitSignal(
  key,
  tone,
  title,
  detail,
  { inPlace = false } = {},
) {
  if (!title || !detail) return;
  // JSON, not a joined string, so a separator inside a title or detail cannot
  // make two rows match. An in-place row also changes with its tone alone.
  const signature = JSON.stringify([title, detail, inPlace ? tone : '']);
  // A locale change words the signal again where it stands.
  const shown =
    this.rewordingSignals || inPlace
      ? this.signalItems.find((item) => item.key === key)
      : null;
  if (this.signalSignatures.get(key) === signature && (!inPlace || shown))
    return;
  this.signalSignatures.set(key, signature);
  if (shown) {
    Object.assign(shown, { tone, title, detail });
    this.publishCockpitSignals();
    return;
  }
  this.signalItems.unshift({
    key,
    tone,
    title,
    detail,
    timestamp: Date.now(),
  });
  this.signalItems = this.signalItems.slice(0, 5);
  this.publishCockpitSignals();
}

/**
 * Take a status row off the list, as when the feed it warned about is back.
 * @param {string} key The row's key.
 */
export function dropCockpitSignal(key) {
  this.signalSignatures.delete(key);
  const kept = this.signalItems.filter((item) => item.key !== key);
  if (kept.length === this.signalItems.length) return;
  this.signalItems = kept;
  this.publishCockpitSignals();
}
