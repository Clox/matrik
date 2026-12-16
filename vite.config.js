import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { developmentIdentityPlugin } from "./scripts/development-vite-plugin.js";

export default defineConfig(({ command }) => {
  const publicHost = String(process.env.MATRIK_DEV_PUBLIC_HOST || "").toLowerCase().replace(/\.$/, "");
  const publicPort = Number(process.env.MATRIK_DEV_PUBLIC_PORT || 8444);
  const allowedHost = String(process.env.MATRIK_DEV_ALLOWED_HOST || publicHost).toLowerCase().replace(/\.$/, "");
  return {
  plugins: [react(), ...(command === "serve" ? [developmentIdentityPlugin()] : [])],
  server: {
    host: "127.0.0.1",
    port: Number(process.env.MATRIK_DEV_WEB_PORT || 5173),
    strictPort: Boolean(process.env.MATRIK_DEV_WEB_PORT),
    allowedHosts: allowedHost ? [allowedHost] : [],
    hmr: publicHost ? { protocol: "wss", host: publicHost, clientPort: publicPort } : undefined,
    proxy: {
      "/card-previews": { target: `http://127.0.0.1:${process.env.MATRIK_DEV_API_PORT || 4173}`, changeOrigin: false },
      "/api": { target: `http://127.0.0.1:${process.env.MATRIK_DEV_API_PORT || 4173}`, changeOrigin: false },
      "/auth": { target: `http://127.0.0.1:${process.env.MATRIK_DEV_API_PORT || 4173}`, changeOrigin: false },
    },
  },
  };
});
