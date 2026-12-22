import { defineConfig, loadEnv } from "vite";
import dyadComponentTagger from "@dyad-sh/react-vite-component-tagger";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { appDatabase } from "./db/vite-plugin";
import { g4Sources } from "./g4/vite-plugin";
import { isPublicSupabaseKey } from "./src/lib/supabase/public-supabase-key";

export default defineConfig(({ mode }) => {
  const key = loadEnv(mode, process.cwd(), 'VITE_').VITE_SUPABASE_PUBLISHABLE_KEY;
  if (key && !isPublicSupabaseKey(key)) {
    throw new Error('A integração Supabase aceita somente uma chave publicável.');
  }
  return {
  server: {
    host: "::",
    port: 8080,
  },
  plugins: [dyadComponentTagger(), react(), appDatabase(), g4Sources()],
  optimizeDeps: {
    include: [
      "@radix-ui/react-alert-dialog",
      "@radix-ui/react-checkbox",
      "@radix-ui/react-dialog",
      "@radix-ui/react-dropdown-menu",
      "@radix-ui/react-select",
      "@radix-ui/react-slot",
      "@radix-ui/react-tabs",
      "@tanstack/react-table",
      "@tanstack/react-virtual",
      "class-variance-authority",
      "clsx",
      "lucide-react",
      "react",
      "react-dom",
      "react-router-dom",
      "sonner",
      "tailwind-merge",
      "zod",
    ],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  };
});
