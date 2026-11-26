/**
 * Lazy JSON chunks that work in Node (tests), the Vite dev server and a
 * production build. Node needs the `with: { type: 'json' }` attribute; the dev
 * server rewrites the import to `file.json?import` and serves JavaScript, which
 * a browser refuses when the attribute asks for JSON. So try the attribute
 * import first and, if it is refused, import the same file without it.
 *
 * @param {() => Promise<{default: unknown}>} withAttribute import with the attribute
 * @param {() => Promise<{default: unknown}>} plain import without it
 */
export async function importJson(withAttribute, plain) {
  try {
    return await withAttribute();
  } catch {
    return plain();
  }
}
