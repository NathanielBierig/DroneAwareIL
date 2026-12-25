/**
 * Vite plugin: GET /api/military, a refusal for the retired list of military
 * aircraft ids. It asks nothing upstream and answers the same to everyone.
 * /api/flights is filtered on the server and says so itself
 * (aircraft/militaryFilter.js). A tab opened before this change still asks
 * here: it reads the refusal as a failed lookup and hides every aircraft once
 * its last list is 15 minutes old.
 *
 * @returns {import('vite').Plugin}
 */
export function adsbLolProxy() {
  const installMiddleware = (server) => {
    server.middlewares.use('/api/military', (req, res, next) => {
      // This mount also matches its /track route, served by its own handler.
      if (new URL(req.url || '/', 'http://localhost').pathname !== '/')
        return next();
      const allowed = req.method === 'GET';
      res.writeHead(allowed ? 410 : 405, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ...(allowed ? {} : { Allow: 'GET' }),
      });
      res.end(
        JSON.stringify({
          error: allowed
            ? 'This list is no longer published. Reload the page.'
            : 'Method Not Allowed',
        }),
      );
    });
  };
  return {
    name: 'adsblol-proxy',
    configureServer: installMiddleware,
    configurePreviewServer: installMiddleware,
  };
}
