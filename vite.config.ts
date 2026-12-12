import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { VitePWA } from 'vite-plugin-pwa'
import fs from "node:fs"

// One id per build (ms since epoch). The app compares it with /version.json to know when a newer deploy exists.
// PVX_MIN_BUILD (optional env on Vercel): builds older than this must update before use.
const BUILD_ID = Date.now()
const versionFilePlugin = () => ({
  name: "pvx-version-file",
  apply: "build" as const,
  generateBundle(this: { emitFile: (f: { type: "asset"; fileName: string; source: string }) => void }) {
    const min = Number(process.env.PVX_MIN_BUILD || 0)
    this.emitFile({
      type: "asset",
      fileName: "version.json",
      source: JSON.stringify({ build: BUILD_ID, min: Number.isFinite(min) && min > 0 ? min : 0 }),
    })
  },
})

// Precache only the app shell: index.html, the JS/CSS it loads up front (entry + modulepreload
// chunks), and the root-level app files (index.html, icons, manifest). Large public images (landing art) are runtime-cached. Page chunks, images and fonts under
// /assets are cached at runtime by src/sw.ts the first time they are used, so installing the app
// no longer downloads every page. If index.html cannot be read the full list is kept (safe fallback).
const shellOnly = (entries: Array<{ url: string; size: number; revision: string | null }>) => {
  try {
    const html = fs.readFileSync(path.resolve(__dirname, "dist/index.html"), "utf8")
    const shell = new Set([...html.matchAll(/(?:src|href)="\/?(assets\/[^"?#]+)"/g)].map((m) => m[1]))
    const rootStatic = /^(index\.html|manifest\.webmanifest|registerSW\.js|favicon[^/]*|(?:[\w-]*icon[\w-]*)\.(?:png|svg|ico))$/i
    const manifest = entries.filter((e) =>
      e.url.startsWith("assets/") ? shell.has(e.url) : rootStatic.test(e.url),
    )
    return { manifest, warnings: [] as string[] }
  } catch {
    return { manifest: entries, warnings: ["shellOnly: dist/index.html not readable, precaching everything"] }
  }
}

// https://vite.dev/config/
export default defineConfig({
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  plugins: [
    versionFilePlugin(),
    react(), 
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      includeAssets: ['payvexo-p-icon-192-v2.png', 'payvexo-p-icon-512-v2.png'],
      manifest: {
        name: 'Payvexo - By Wishot',
        short_name: 'Payvexo',
        description: 'Modern payment & dues management platform. Track payments, manage dues, and stay organized.',
        theme_color: '#FF6803',
        background_color: '#0F0703',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        categories: ['finance', 'education', 'utilities'],
        icons: [
          {
            src: '/payvexo-p-icon-512-v2.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/payvexo-p-icon-192-v2.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any'
          },
          {
            src: '/payvexo-p-icon-512-v2.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          },
          {
            src: '/payvexo-p-icon-192-v2.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'maskable'
          },
        ]
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,jpeg,woff,woff2}'],
        globIgnores: ['**/pdfjs-*.js', '**/pdf.worker-*.mjs'],
        manifestTransforms: [shellOnly],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024 // 5MB limit
      },
      devOptions: {
        enabled: false // Disable in dev for faster reload
      }
    })
  ],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 1455,
    strictPort: true,
    proxy: {
      // /api/* requests are forwarded to our local dev API server.
      // In dev we run scripts/dev-api-server.mjs on :4001 alongside
      // Vite. Production
      // is unaffected — Vercel rewires /api/* to the serverless
      // functions directly.
      '/api': {
        target: 'http://127.0.0.1:4001',
        changeOrigin: true,
        secure: false,
      },
    },
  },
  // Production Build Optimizations & Protection
  build: {
    // Minify with terser for better obfuscation
    minify: 'terser',
    terserOptions: {
      compress: {
        drop_console: true, // Remove console.log in production
        drop_debugger: true, // Remove debugger statements
        pure_funcs: ['console.log', 'console.info', 'console.debug'], // Remove specific functions
        passes: 2, // Multiple compression passes
      },
      mangle: {
        // Mangle variable and function names (but NOT properties - breaks React/framer-motion)
        toplevel: true,
        // IMPORTANT: Do NOT mangle properties - it breaks React, framer-motion, and other libraries
        // that rely on specific property names like ._owner, .$$typeof, etc.
      },
      format: {
        comments: false, // Remove all comments
      },
    },
    // Split code for better caching
    rollupOptions: {
      output: {
        // Obfuscate chunk file names
        chunkFileNames: (chunkInfo) => (
          chunkInfo.moduleIds.some((id) => id.includes('pdfjs-dist'))
            ? 'assets/pdfjs-[hash].js'
            : 'assets/[hash].js'
        ),
        entryFileNames: 'assets/[hash].js',
        assetFileNames: (assetInfo) => {
          const names = assetInfo.names?.join(' ') || '';
          return names.includes('pdf.worker')
            ? 'assets/pdf.worker-[hash].mjs'
            : 'assets/[hash].[ext]';
        },
        // Manual chunk splitting to hide module structure
        manualChunks: {
          vendor: ['react', 'react-dom', 'react-router-dom'],
          ui: ['framer-motion', 'lucide-react'],
          data: ['@supabase/supabase-js'],
          pdfjs: ['pdfjs-dist'],
        },
      },
    },
    // Increase chunk size warning threshold
    chunkSizeWarningLimit: 1000,
    // Source maps - disable in production for security
    sourcemap: false,
  },
  // Environment variable prefix for safety
  envPrefix: 'VITE_',
})