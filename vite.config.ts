// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { writeFileSync } from "node:fs";
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

// Versão deste build: o app aberto compara com /versao.json para saber quando atualizar
// (src/components/atualizar-versao.tsx). Em `vite dev` fica "dev" e a checagem não roda.
const emBuild = process.argv.includes("build");
const VERSAO = emBuild
  ? process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || `build-${Date.now()}`
  : "dev";
if (emBuild) {
  writeFileSync(new URL("./public/versao.json", import.meta.url), JSON.stringify({ versao: VERSAO }) + "\n");
}

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: {
    define: { __VERSAO__: JSON.stringify(VERSAO) },
  },
});
