import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_TOKENS_PATH = path.resolve(__dirname, 'src/styles/defaultTokens.json');
const TARGET_TOKENS_PATH = process.env.GLASS_TOKENS_TARGET
  ? path.resolve(process.cwd(), process.env.GLASS_TOKENS_TARGET)
  : DEFAULT_TOKENS_PATH;

const LOOPBACK_ADDRS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function isValidFiniteNumberMap(obj: unknown): boolean {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  const entries = Object.entries(obj);
  if (entries.length === 0 || entries.length > 48) return false;
  return entries.every(([k, v]) => {
    if (k === 'padCoords') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
      return Object.values(v).every((n) => typeof n === 'number' && Number.isFinite(n));
    }
    return typeof v === 'number' && Number.isFinite(v);
  });
}

function isValidLightsArray(arr: unknown): boolean {
  if (arr === undefined) return true;
  if (!Array.isArray(arr) || arr.length === 0 || arr.length > 8) return false;
  return arr.every(
    (l) =>
      l &&
      typeof l === 'object' &&
      typeof (l as Record<string, unknown>).id === 'string' &&
      typeof (l as Record<string, unknown>).name === 'string' &&
      typeof (l as Record<string, unknown>).enabled === 'boolean' &&
      typeof (l as Record<string, unknown>).color === 'string' &&
      typeof (l as Record<string, unknown>).x === 'number' &&
      Number.isFinite((l as Record<string, unknown>).x) &&
      typeof (l as Record<string, unknown>).y === 'number' &&
      Number.isFinite((l as Record<string, unknown>).y) &&
      typeof (l as Record<string, unknown>).size === 'number' &&
      Number.isFinite((l as Record<string, unknown>).size) &&
      typeof (l as Record<string, unknown>).intensity === 'number' &&
      Number.isFinite((l as Record<string, unknown>).intensity)
  );
}

function isValidBackdrop(bg: unknown): boolean {
  if (bg === undefined) return true;
  if (!bg || typeof bg !== 'object' || Array.isArray(bg)) return false;
  const b = bg as Record<string, unknown>;
  return (
    typeof b.style === 'string' &&
    typeof b.baseColorLight === 'string' &&
    typeof b.baseColorDark === 'string' &&
    typeof b.patternOpacity === 'number' &&
    Number.isFinite(b.patternOpacity) &&
    typeof b.ambientContrast === 'number' &&
    Number.isFinite(b.ambientContrast) &&
    typeof b.ditherOpacity === 'number' &&
    Number.isFinite(b.ditherOpacity)
  );
}

export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    {
      name: 'glass-optics-lab-save-api',
      configureServer(server) {
        server.middlewares.use('/__lab/meta', (_req, res) => {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              targetPath: path.relative(process.cwd(), TARGET_TOKENS_PATH) || 'src/styles/defaultTokens.json',
              isExternalTarget: TARGET_TOKENS_PATH !== DEFAULT_TOKENS_PATH,
            })
          );
        });

        server.middlewares.use('/__lab/save-tokens', (req, res, next) => {
          if (req.method !== 'POST') return next();
          const remote = req.socket?.remoteAddress || '';
          if (remote && !LOOPBACK_ADDRS.has(remote)) {
            res.statusCode = 403;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: false, error: 'Loopback access only' }));
            return;
          }
          let body = '';
          req.on('data', (chunk) => {
            body += String(chunk);
            if (body.length > 32768) {
              res.statusCode = 413;
              res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
              req.destroy();
            }
          });
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body);
              if (
                !parsed ||
                (parsed.version !== 1 && parsed.version !== 2) ||
                !isValidFiniteNumberMap(parsed.geometry) ||
                !isValidFiniteNumberMap(parsed.light) ||
                !isValidFiniteNumberMap(parsed.dark) ||
                !isValidLightsArray(parsed.lights) ||
                !isValidBackdrop(parsed.backdrop)
              ) {
                res.statusCode = 400;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ ok: false, error: 'Invalid glassTokens schema' }));
                return;
              }
              const formatted = `${JSON.stringify(parsed, null, 2)}\n`;
              fs.mkdirSync(path.dirname(TARGET_TOKENS_PATH), { recursive: true });
              fs.writeFileSync(TARGET_TOKENS_PATH, formatted, 'utf8');
              if (TARGET_TOKENS_PATH !== DEFAULT_TOKENS_PATH) {
                fs.writeFileSync(DEFAULT_TOKENS_PATH, formatted, 'utf8');
              }
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              res.end(
                JSON.stringify({
                  ok: true,
                  savedAt: new Date().toISOString(),
                  path: path.relative(process.cwd(), TARGET_TOKENS_PATH) || 'src/styles/defaultTokens.json',
                })
              );
            } catch (err) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json');
              res.end(
                JSON.stringify({
                  ok: false,
                  error: err instanceof Error ? err.message : 'Failed to save tokens',
                })
              );
            }
          });
        });
      },
    },
  ],
  server: {
    port: 5174,
  },
});
