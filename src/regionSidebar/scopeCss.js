// Re-scope the briefing page's stylesheet so it can live inside a sidebar on
// the map page without touching the rest of the app. Native CSS nesting does
// the scoping: the whole sheet is wrapped in the sidebar selector, `:root` and
// `body` rules become `&` (the sidebar itself), and the light colour-scheme
// blocks are dropped (the map app is always dark). Pure string work.

/** Remove every `@media (prefers-color-scheme: light) { ... }` block. */
function dropLightScheme(css) {
  const marker = /@media\s*\(prefers-color-scheme:\s*light\)\s*\{/g;
  let out = '';
  let last = 0;
  let m;
  while ((m = marker.exec(css))) {
    out += css.slice(last, m.index);
    let depth = 1;
    let i = marker.lastIndex;
    while (i < css.length && depth > 0) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') depth -= 1;
      i += 1;
    }
    last = i;
    marker.lastIndex = i;
  }
  return out + css.slice(last);
}

/**
 * @param {string} css The briefing stylesheet.
 * @param {string} scope The sidebar's selector, for example `#region-sidebar`.
 */
export function scopeBriefingCss(css, scope) {
  const body = dropLightScheme(css)
    // A selector at the start of a line: `:root` or `body`, alone or with a pseudo.
    .replace(/(^|\n)(\s*):root(?=[\s:{,])/g, '$1$2&')
    .replace(/(^|\n)(\s*)body(?=[\s{,])/g, '$1$2&');
  return `${scope} {\n${body}\n}\n`;
}
