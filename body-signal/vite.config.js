import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const GLASS_TOKENS_PATH = path.resolve(__dirname, 'src/styles/glassTokens.json')

const LOOPBACK_ADDRS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1'])

function isValidFiniteNumberMap(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false
  const entries = Object.entries(obj)
  if (entries.length === 0 || entries.length > 48) return false
  return entries.every(([k, v]) => {
    if (k === 'padCoords') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) return false
      return Object.values(v).every((n) => typeof n === 'number' && Number.isFinite(n))
    }
    return typeof v === 'number' && Number.isFinite(v)
  })
}

function isValidLightsArray(arr) {
  if (arr === undefined) return true
  if (!Array.isArray(arr) || arr.length === 0 || arr.length > 8) return false
  return arr.every(
    (l) =>
      l &&
      typeof l === 'object' &&
      typeof l.id === 'string' &&
      typeof l.name === 'string' &&
      typeof l.enabled === 'boolean' &&
      typeof l.color === 'string' &&
      typeof l.x === 'number' &&
      Number.isFinite(l.x) &&
      typeof l.y === 'number' &&
      Number.isFinite(l.y) &&
      typeof l.size === 'number' &&
      Number.isFinite(l.size) &&
      typeof l.intensity === 'number' &&
      Number.isFinite(l.intensity)
  )
}

function isValidBackdrop(bg) {
  if (bg === undefined) return true
  if (!bg || typeof bg !== 'object' || Array.isArray(bg)) return false
  return (
    typeof bg.style === 'string' &&
    typeof bg.baseColorLight === 'string' &&
    typeof bg.baseColorDark === 'string' &&
    typeof bg.patternOpacity === 'number' &&
    Number.isFinite(bg.patternOpacity) &&
    typeof bg.ambientContrast === 'number' &&
    Number.isFinite(bg.ambientContrast) &&
    typeof bg.ditherOpacity === 'number' &&
    Number.isFinite(bg.ditherOpacity)
  )
}

// https://vite.dev/config/
export default defineConfig(({ command }) => ({
  base: './',
  plugins: [
    {
      name: 'bignal-dev-csp-hmr',
      transformIndexHtml(html) {
        if (command !== 'serve') return html
        return html
          .replace(
            "connect-src 'self' http://localhost:* http://127.0.0.1:* https://localhost:* https://127.0.0.1:*;",
            "connect-src 'self' http://localhost:* http://127.0.0.1:* https://localhost:* https://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*;"
          )
          .replace("frame-src 'none';", "frame-src 'self';")
      },
      configureServer(server) {
        server.middlewares.use('/__dev/save-glass-tokens', (req, res, next) => {
          if (req.method !== 'POST') return next()
          const remote = req.socket?.remoteAddress || ''
          if (remote && !LOOPBACK_ADDRS.has(remote)) {
            res.statusCode = 403
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: false, error: 'Loopback access only' }))
            return
          }
          let body = ''
          req.on('data', (chunk) => {
            body += String(chunk)
            if (body.length > 32768) {
              res.statusCode = 413
              res.end(JSON.stringify({ ok: false, error: 'Payload too large' }))
              req.destroy()
            }
          })
          req.on('end', () => {
            try {
              const parsed = JSON.parse(body)
              if (
                !parsed ||
                (parsed.version !== 1 && parsed.version !== 2) ||
                !isValidFiniteNumberMap(parsed.geometry) ||
                !isValidFiniteNumberMap(parsed.light) ||
                !isValidFiniteNumberMap(parsed.dark) ||
                !isValidLightsArray(parsed.lights) ||
                !isValidBackdrop(parsed.backdrop)
              ) {
                res.statusCode = 400
                res.setHeader('Content-Type', 'application/json')
                res.end(JSON.stringify({ ok: false, error: 'Invalid glassTokens schema' }))
                return
              }
              const formatted = `${JSON.stringify(parsed, null, 2)}\n`
              fs.writeFileSync(GLASS_TOKENS_PATH, formatted, 'utf8')
              res.statusCode = 200
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: true,
                  savedAt: new Date().toISOString(),
                  path: 'src/styles/glassTokens.json',
                })
              )
            } catch (err) {
              res.statusCode = 400
              res.setHeader('Content-Type', 'application/json')
              res.end(
                JSON.stringify({
                  ok: false,
                  error: err instanceof Error ? err.message : 'Failed to save tokens',
                })
              )
            }
          })
        })
      },
    },
    react(),
    VitePWA({
      // Disable automatic SW registration script so Capacitor Android APK updates never serve stale cached chunks
      injectRegister: false,
      registerType: 'autoUpdate',
      includeAssets: ['favicon.ico', 'apple-touch-icon.png', 'masked-icon.svg'],
      manifest: {
        name: 'Body Signal',
        short_name: 'Body Signal',
        description: 'Track your body signals and pain levels efficiently.',
        theme_color: '#ffffff',
        icons: [
          {
            src: 'pwa-icon.svg',
            sizes: '192x192',
            type: 'image/svg+xml'
          },
          {
            src: 'pwa-icon.svg',
            sizes: '512x512',
            type: 'image/svg+xml'
          }
        ],
        start_url: "./",
        scope: "./",
        display: "standalone",
        orientation: "portrait",
        background_color: "#ffffff",
        shortcuts: [
          {
            name: "1-Sec Acute Pain Log",
            short_name: "Acute Pain",
            description: "Capture severe pain in 1 second when discomfort strikes",
            url: "./?mode=acute",
            icons: [{ src: "pwa-icon.svg", sizes: "192x192" }]
          },
          // In Development (scheduled for v4.0.0): Clinical Briefing shortcut paused
          // {
          //   name: "Doctor Clinical Briefing",
          //   short_name: "Clinical View",
          //   description: "30-second consultation summary and EMR copy",
          //   url: "./briefing",
          //   icons: [{ src: "pwa-icon.svg", sizes: "192x192" }]
          // },
          {
            name: "Quick Medication Log",
            short_name: "Log Meds",
            description: "Record medication intake and effectiveness",
            url: "./entry",
            icons: [{ src: "pwa-icon.svg", sizes: "192x192" }]
          }
        ]
      }
    }),
  ],
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
          dates: ['date-fns'],
          icons: ['lucide-react'],
        },
      },
    },
  },
}))
