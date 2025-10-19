import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "tailwindcss";
import autoprefixer from "autoprefixer";
import path from "path";
import Components from "unplugin-vue-components/vite";
import IconsResolver from "unplugin-icons/resolver";

export default defineConfig({
  plugins: [
    vue(),
    Components({
      resolvers: IconsResolver({
        prefix: false,
        enabledCollections: ["lucide"],
      }),
    }),
  ],

  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "tailwind.config.js": path.resolve(__dirname, "tailwind.config.js"),
    },
  },

  css: {
    postcss: {
      plugins: [tailwindcss, autoprefixer],
    },
  },
 
 define: {
    'process.env': {} // <-- Added to fix "process is not defined" in browser
  },

  build: {
    lib: {
      entry: "./src/pages/dashboard/Dashboard.vue",
      name: "HDTicketDashboard",
      formats: ["umd"], // only UMD
    },
    rollupOptions: {
      external: ["vue"],
      output: {
        globals: {
          vue: "Vue",
        },
        entryFileNames: "hd_ticket_dashboard.umd.js", // force file name
      },
    },
    outDir: "../helpdesk/public/desk", // keep it under desk/
    emptyOutDir: false,
  },
});