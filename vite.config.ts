import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "vite"

// Dev (`vite`): served at / on :5173, proxying /api to the Frappe bench.
// Build (`vite build`): emits into the Frappe app's public/ folder, which
// Frappe serves at /assets/kamra/frontend/. The served SPA mounts at /kamra
// (see the router basename in main.tsx and website_route_rules in hooks.py).
// VITE_STANDALONE=true (the public demo): a plain static site at /, built into dist/, no Frappe.
const STANDALONE = process.env.VITE_STANDALONE === "true"

export default defineConfig(({ command }) => ({
  base: command === "build" && !STANDALONE ? "/assets/kamra/frontend/" : "/",
  plugins: [react(), tailwindcss()],
  build: {
    outDir: STANDALONE ? "dist" : "../kamra/public/frontend",
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        // React and the router change far less often than app code: a
        // separate chunk stays cached in browsers across Kamra releases.
        manualChunks(id) {
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler|cookie|set-cookie-parser)\//.test(id))
            return "vendor"
        },
      },
    },
  },
  server: {
    // Defaults preserved; override with env when the standard ports are taken
    // (e.g. KAMRA_DEV_PORT=5174 KAMRA_API_TARGET=http://localhost:8080).
    port: Number(process.env.KAMRA_DEV_PORT) || 5173,
    // Frappe /api proxy disabled in standalone JSON mock mode.
    // Re-enable or point to NestJS backend when VITE_API_MODE=rest.
    ...(process.env.VITE_API_MODE === "rest"
      ? {
          proxy: {
            "/api": {
              target: process.env.KAMRA_API_TARGET || "http://localhost:8000",
              headers: { Host: "kamra.localhost" },
            },
          },
        }
      : {}),
  },
}))
