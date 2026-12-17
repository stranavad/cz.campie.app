import babel from '@rolldown/plugin-babel';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [
    // Must run before the React plugin, so it sees the code-split route files.
    tanstackRouter({ target: 'react', autoCodeSplitting: true }),
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  resolve: {
    // Reads the `@/*` alias from tsconfig.
    tsconfigPaths: true,
  },
  server: {
    proxy: {
      // The Host header is kept and X-Forwarded-Host is added, as the deployed Caddy proxy does, so the
      // API sees which Organisation's subdomain was called (ADR-0001).
      '/api': { target: process.env.API_PROXY_TARGET ?? 'http://localhost:3000', xfwd: true },
      // External API host locally (`http://api.localhost/v1/*` and `/downloads/*`).
      '/v1': {
        target: process.env.API_PROXY_TARGET ?? 'http://localhost:3000',
        xfwd: true,
        rewrite: (path) => `/api${path}`,
        bypass: (req) => {
          const host = req.headers.host?.split(':')[0]?.toLowerCase();

          return host === 'api.localhost' ? undefined : req.url;
        },
      },
      '/downloads': {
        target: process.env.API_PROXY_TARGET ?? 'http://localhost:3000',
        xfwd: true,
        rewrite: (path) => `/api${path}`,
        bypass: (req) => {
          const host = req.headers.host?.split(':')[0]?.toLowerCase();

          return host === 'api.localhost' ? undefined : req.url;
        },
      },
    },
  },
});
