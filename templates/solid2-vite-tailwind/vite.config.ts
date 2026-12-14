import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import diagnostics from "@solidjs/diagnostics";

export default defineConfig({
  plugins: [
    solid(),
    tailwindcss(),
    // Exposes POST /__solid/diagnostics for solidify-me runtime gates
    diagnostics(),
  ],
  server: {
    port: 5173,
  },
});
