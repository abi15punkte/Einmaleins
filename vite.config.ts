import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

const deployBase = process.env.DEPLOY_BASE || "/Einmaleins/";
const buildId = (
  process.env.BUILD_COMMIT?.trim()
  || process.env.GITHUB_SHA?.trim()
  || Date.now().toString(36)
).slice(0, 12);
const stripTestPages = process.env.STRIP_TEST_PAGES === "true";

export default defineConfig({
  base: deployBase,
  plugins: [
    {
      name: "build-version-and-assets",
      transformIndexHtml(html) {
        return html
          .replaceAll("__BUILD_ID__", buildId)
          .replaceAll("__DEPLOY_BASE__", deployBase);
      },
      writeBundle(options) {
        const outDir = options.dir || resolve(process.cwd(), "dist");

        // Einheitliche version.json fuer Prod und Dev mit exakt derselben 12-Zeichen-Build-ID
        writeFileSync(
          resolve(outDir, "version.json"),
          JSON.stringify({ buildId }) + "\n",
          "utf-8"
        );

        // Platzhalter in statischen Public-Dateien im Build-Output ersetzen
        for (const filename of ["sw.js", "manifest.webmanifest"]) {
          const targetPath = resolve(outDir, filename);
          if (!existsSync(targetPath)) continue;
          const original = readFileSync(targetPath, "utf-8");
          const stamped = original
            .replaceAll("__BUILD_ID__", buildId)
            .replaceAll("__DEPLOY_BASE__", deployBase);
          writeFileSync(targetPath, stamped, "utf-8");
        }

        // Test-/Demoseiten im Produktions-Build entfernen
        if (stripTestPages) {
          for (const testPage of ["jamf-test.html", "highscore-demo.html"]) {
            const targetPath = resolve(outDir, testPage);
            if (existsSync(targetPath)) {
              rmSync(targetPath, { force: true });
            }
          }
        }
      }
    }
  ],
  build: {
    rollupOptions: {
      input: {
        main: "index.html",
        highscore: "highscore.html"
      }
    }
  },
  test: {
    environment: "node",
    globals: true
  }
});
