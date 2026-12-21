import { defineConfig } from "vite";
import { resolve } from "node:path";

const pages = [
  "index.html",
  "404.html",
  "comunidad/index.html",
  "eventos/index.html",
  "eventos/cabildo-tech-jujuy/index.html",
  "eventos/meet-up-tech/index.html",
  "eventos/meetup-01-primer-encuentro/index.html",
  "proyectos/index.html",
  "oportunidades/index.html",
  "recursos/index.html",
  "faq/index.html",
  "codigo-de-conducta/index.html",
];

export default defineConfig({
  appType: "mpa",
  publicDir: "public",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: Object.fromEntries(
        pages.map((page) => [page.replace(/\/index\.html$/, "").replace(/\.html$/, "") || "home", resolve(page)])
      ),
    },
  },
});
