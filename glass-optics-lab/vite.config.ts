import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BIGNAL_INDEX_CSS = path.resolve(__dirname, '../body-signal/src/styles/tokens.css');
const LOOPBACK_ADDRS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const START_MARKER = '/* @glass-tokens:start */';
const END_MARKER = '/* @glass-tokens:end */';

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    {
      name: 'bignal-css-token-sync',
      configureServer(server) {
        server.middlewares.use('/__lab/meta', (_req, res) => {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              targetPath: path.relative(path.resolve(__dirname, '..'), BIGNAL_INDEX_CSS),
              available: fs.existsSync(BIGNAL_INDEX_CSS),
            })
          );
        });

        server.middlewares.use('/__lab/apply-css', (req, res, next) => {
          if (req.method !== 'POST') return next();
          const remote = req.socket?.remoteAddress || '';
          if (remote && !LOOPBACK_ADDRS.has(remote)) {
            res.statusCode = 403;
            res.end(JSON.stringify({ ok: false, error: 'Loopback only' }));
            return;
          }

          let body = '';
          req.on('data', (chunk) => {
            body += String(chunk);
            if (body.length > 32768) req.destroy();
          });
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body) as { cssBlock?: string };
              const block = String(parsed.cssBlock || '');
              if (
                !block.includes(START_MARKER) ||
                !block.includes(END_MARKER) ||
                block.includes('url(#') ||
                block.includes('<script')
              ) {
                res.statusCode = 400;
                res.end(JSON.stringify({ ok: false, error: 'Invalid or forbidden CSS token block' }));
                return;
              }
              if (!fs.existsSync(BIGNAL_INDEX_CSS)) {
                res.statusCode = 404;
                res.end(JSON.stringify({ ok: false, error: 'body-signal/src/styles/tokens.css not found' }));
                return;
              }
              const current = fs.readFileSync(BIGNAL_INDEX_CSS, 'utf8');
              const startIdx = current.indexOf(START_MARKER);
              const endIdx = current.indexOf(END_MARKER);
              if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
                res.statusCode = 422;
                res.end(JSON.stringify({ ok: false, error: 'Token markers missing in index.css' }));
                return;
              }
              const lineStart = current.lastIndexOf('\n', startIdx) + 1;
              const updated =
                current.slice(0, lineStart) + block + current.slice(endIdx + END_MARKER.length);
              fs.writeFileSync(BIGNAL_INDEX_CSS, updated, 'utf8');
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ ok: true, targetPath: 'body-signal/src/styles/tokens.css' }));
            } catch (err) {
              res.statusCode = 500;
              res.end(JSON.stringify({ ok: false, error: String(err) }));
            }
          });
        });
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    port: 5174,
  },
});
