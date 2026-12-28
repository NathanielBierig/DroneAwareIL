import { getLocale, t } from '../i18n/index.js';

/**
 * The share link in a small dialog, selected, for when the browser refuses the
 * clipboard (issue 90). Escape and Close remove it.
 * @param {string} href
 * @param {{document?: Document}} [options]
 */
export function showShareLink(
  href,
  { document: doc = globalThis.document } = {},
) {
  if (!doc?.body) return;
  doc.querySelector('dialog.share-fallback')?.remove();
  const make = (tag) => doc.createElement(tag);
  const dialog = make('dialog');
  dialog.className = 'share-fallback';
  const locale = getLocale?.() || 'en';
  dialog.lang = locale;
  dialog.dir = locale === 'he' || locale === 'ar' ? 'rtl' : 'ltr';

  const label = make('label');
  label.textContent = t('Copy this link:');
  const input = make('input');
  input.type = 'text';
  input.readOnly = true;
  input.dir = 'ltr';
  input.value = href;
  label.appendChild(input);

  const close = make('button');
  close.type = 'button';
  close.textContent = t('Close');
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => dialog.remove());

  dialog.append(label, close);
  doc.body.appendChild(dialog);
  dialog.showModal();
  input.select();
}
