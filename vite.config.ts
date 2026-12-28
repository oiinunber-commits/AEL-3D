import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // No GitHub Pages o app vive no subcaminho /AEL-3D/ (o workflow define
  // BASE_PATH); local e em hospedagem na raiz, o padrão '/' continua valendo.
  base: process.env.BASE_PATH || '/',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 900,
  },
});
