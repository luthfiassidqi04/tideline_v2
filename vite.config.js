import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// base './' lets the same build work on GitHub Pages (any repo name) and on a plain static host.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',    // custom service worker (periodic sync + notifications)
      srcDir: 'src',
      filename: 'sw.js',
      injectRegister: false,          // registered manually in src/main.jsx
      manifest: {
        name: 'Tideline – Water Intake Tracker',
        short_name: 'Tideline',
        description: 'Track your estimated daily water intake against a target that adapts to your activity. Works offline; your data never leaves your device.',
        id: './',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#eef3f2',
        theme_color: '#eef3f2',
        categories: ['health', 'fitness', 'lifestyle'],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ],
        shortcuts: [
          { name: 'Add 250 mL', short_name: '+250 mL', url: './?add=250', icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] }
        ]
      },
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,woff2,webmanifest}'] }
    })
  ],
  build: { target: 'es2020', chunkSizeWarningLimit: 600 }
});
