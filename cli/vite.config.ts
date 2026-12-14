// Builds the command line into cli/dist: one file per entry, every dependency bundled, so
// `npx marmotte-cli` installs nothing else. `pnpm build:cli` at the root.
import { readFileSync } from "node:fs";
import { builtinModules } from "node:module";
import { defineConfig } from "vite";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

export default defineConfig({
  define: { __VERSION__: JSON.stringify(version) },
  build: {
    outDir: new URL("./dist", import.meta.url).pathname,
    emptyOutDir: true,
    target: "node20",
    ssr: true,
    minify: false,
    lib: {
      entry: { bin: new URL("./src/bin.ts", import.meta.url).pathname, index: new URL("./src/index.ts", import.meta.url).pathname },
      formats: ["es"],
    },
    rollupOptions: { external: [...builtinModules, ...builtinModules.map((m) => `node:${m}`)] },
  },
  ssr: { noExternal: true },
});
