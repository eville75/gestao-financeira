import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt', // quem decide a hora de trocar é src/estado/atualizacao.ts
      injectRegister: false,
      includeAssets: ['icone.svg', 'icone-apple-180.png'],
      manifest: {
        id: '/', name: 'Gestão Financeira', short_name: 'Finanças', lang: 'pt-BR',
        description: 'Anote gastos e receitas e veja quanto ainda sobra no mês.',
        start_url: '/', scope: '/', display: 'standalone', orientation: 'portrait',
        background_color: '#07070c', theme_color: '#07070c', categories: ['finance'],
        icons: [
          { src: '/icone-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icone-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icone-mascara-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        // Endereços /__/ são do Firebase e fazem parte do login com Google.
        navigateFallbackDenylist: [/^\/__\//],
      },
    }),
  ],
  build: {
    target: 'es2022',
    rolldownOptions: { output: { codeSplitting: { groups: [{ name: 'firebase', test: /node_modules\/@?firebase/ }, { name: 'react', test: /node_modules\/(react|scheduler)/ }] } } },
  },
  test: { include: ['testes/unidade/**/*.test.ts'] },
});
