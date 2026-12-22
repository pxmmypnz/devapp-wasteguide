// Vite builds the pages (mobile app, console, wallet) from app/web into app/dist, which the Python server serves.
// npm start = build + start the server. npm run dev = live-reload dev server; run python3 app/server.py next to it for the API.
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = p => fileURLToPath(new URL(p, import.meta.url));
const API = 'http://127.0.0.1:8000';
// Same short page URLs as the Python server (backend/routes.py PAGES).
// The pages live in their own folders (app/web/mobile, console, wallet); the dev server maps the short URLs, and the
// build writes them flat to app/dist as app.html, console.html and wallet.html (see the flat-pages plugin).
const PAGES = {
  '/app': '/mobile/app.html', '/': '/mobile/app.html', '/app.html': '/mobile/app.html',
  '/console': '/console/console.html', '/console.html': '/console/console.html',
  '/wallet': '/wallet/wallet.html', '/wallet.html': '/wallet/wallet.html'
};

export default defineConfig({
  root: here('app/web'),
  build: {
    outDir: here('app/dist'),
    emptyOutDir: true,
    // public/vendor (MobileCLIP model, transformers.js + WASM, fonts, QR encoder: 86 MB) is not copied into dist;
    // the Python server serves /vendor/ straight from app/web/public/vendor.
    copyPublicDir: false,
    rollupOptions: { input: { app: here('app/web/mobile/app.html'), console: here('app/web/console/console.html'), wallet: here('app/web/wallet/wallet.html') } }
  },
  server: { port: 5173, proxy: { '/api': API, '/claim': API } },
  plugins: [{
    // mobile/app.html -> app.html, console/console.html -> console.html, wallet/wallet.html -> wallet.html (asset URLs are absolute, so they still work).
    name: 'flat-pages',
    enforce: 'post',
    generateBundle(_, bundle) {
      for (const [key, file] of Object.entries(bundle)) {
        const m = /^(?:mobile|console|wallet)\/([\w-]+\.html)$/.exec(key);
        if (m) { delete bundle[key]; file.fileName = m[1]; bundle[m[1]] = file; }
      }
    }
  }, {
    name: 'page-aliases',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const [path, query] = req.url.split('?');
        const to = PAGES[path.replace(/\/$/, '') || '/'];
        if (to) req.url = to + (query ? '?' + query : '');
        next();
      });
    }
  }]
});
