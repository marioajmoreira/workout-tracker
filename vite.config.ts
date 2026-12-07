/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

// BASE_PATH is set by the deploy workflow (e.g. "/workout-tracker/" on GitHub Pages).
const base = process.env.BASE_PATH ?? '/'

// Strict Content Security Policy, injected only into production builds
// (the dev server needs inline scripts for hot reload).
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self' https://sheets.googleapis.com https://www.googleapis.com https://accounts.google.com",
  "frame-src https://accounts.google.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ')

const cspPlugin = {
  name: 'inject-csp',
  apply: 'build' as const,
  transformIndexHtml(html: string) {
    return html.replace(
      '<head>',
      `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />\n    <meta name="referrer" content="no-referrer" />`,
    )
  },
}

export default defineConfig({
  base,
  plugins: [
    react(),
    cspPlugin,
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Workout Tracker',
        short_name: 'Workout',
        description: 'Personal kettlebell, dumbbell and gym workout tracker',
        theme_color: '#f5f5f4',
        background_color: '#f5f5f4',
        display: 'standalone',
        orientation: 'any',
        id: './',
        start_url: '.',
        lang: 'en-GB',
        categories: ['health', 'fitness', 'sports'],
        shortcuts: [
          { name: 'Health', short_name: 'Health', url: './#/health', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: 'This week', short_name: 'Stats', url: './#/stats', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
          { name: 'History', short_name: 'History', url: './#/history', icons: [{ src: 'icon-192.png', sizes: '192x192' }] },
        ],
        scope: '.',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        // Never cache Google API traffic.
        navigateFallbackDenylist: [/^\/oauth/],
      },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
