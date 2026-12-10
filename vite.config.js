import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    host: "127.0.0.1",
    port: Number(process.env.MATRIK_DEV_WEB_PORT || 5173),
    strictPort: Boolean(process.env.MATRIK_DEV_WEB_PORT),
    proxy: {
      "/api": { target: `http://127.0.0.1:${process.env.MATRIK_DEV_API_PORT || 4173}`, changeOrigin: true },
      "/auth": { target: `http://127.0.0.1:${process.env.MATRIK_DEV_API_PORT || 4173}`, changeOrigin: true },
    },
  },
});
