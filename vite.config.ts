import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The frontend is built to ./dist and served by the Cloudflare Worker as static assets.
// During `npm run dev` the Worker is not running, so /api/* is proxied to `npm run worker`
// (wrangler dev on port 8787) when it is up.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: "dist",
    sourcemap: false,
  },
  server: {
    // 5180, not the default 5173: other projects on a dev machine often use 5173.
    // strictPort makes a clash fail loudly instead of silently moving ports.
    port: 5180,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8787",
        changeOrigin: true,
      },
    },
  },
});
