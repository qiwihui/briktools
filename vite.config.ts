import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

function stripTelemetryPlugin(): Plugin {
  return {
    name: 'strip-telemetry',
    apply: () =>
      process.env.VITE_DISABLE_TELEMETRY === '1' ||
      process.env.DISABLE_TELEMETRY === '1',
    transformIndexHtml(html) {
      return html
        .replace(/\s*<!-- Google Tag Manager -->[\s\S]*?<!-- End Google Tag Manager -->/g, '')
        .replace(
          /\s*<!-- Google Tag Manager \(noscript\) -->[\s\S]*?<!-- End Google Tag Manager \(noscript\) -->/g,
          ''
        );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), stripTelemetryPlugin()],
  optimizeDeps: {
    exclude: ['pdfjs-dist'],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-pdf': ['pdf-lib', 'pdfjs-dist'],
          'vendor-media': ['gifenc', 'exifr'],
          'vendor-docs': ['jszip', 'mammoth', 'marked', 'dompurify', 'turndown'],
        },
      },
    },
  },
});
