/**
 * Workaround for vercel/next.js#86060 / react/react#37563.
 *
 * Next.js 16.3.x ships a development-only React Flight client that calls
 * `performance.measure()` with an unclamped `end` in the "Errored" and "Aborted"
 * branches of `flushComponentPerformance`. When a Server Component root rejects
 * (notFound(), redirect(), an auth guard, or a streamed error), `end` can be
 * negative and Chromium throws:
 *
 *   TypeError: Failed to execute 'measure' on 'Performance':
 *   'NotFound' cannot have a negative time stamp.
 *
 * This is dev-only and harmless in production, but it turns the Next error
 * overlay red. The patch below clamps those two `end` values to 0, mirroring
 * the existing clamp on `start`. It is idempotent and safely skipped if a
 * future Next version already fixes the code.
 */

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const compiledDir = join(projectRoot, "node_modules", "next", "dist", "compiled");

const bundles = [
  ["react-server-dom-turbopack", "react-server-dom-turbopack-client.browser.development.js"],
  ["react-server-dom-turbopack-experimental", "react-server-dom-turbopack-client.browser.development.js"],
  ["react-server-dom-webpack", "react-server-dom-webpack-client.browser.development.js"],
  ["react-server-dom-webpack-experimental", "react-server-dom-webpack-client.browser.development.js"],
];

// Only touch the direct `performance.measure(...)` calls whose devtools tooltip
// marks them as Errored / Aborted. The normal render and await paths already
// guard their end times and are left untouched.
const targetCall = /(performance\.measure\([^;]*?tooltipText:[^;]*?(?:Errored|Aborted)[^;]*?\}\);)/gs;
const endField = /(end:\s*)([^,\n]+)(,)/g;

let totalPatched = 0;

for (const [dir, file] of bundles) {
  const path = join(compiledDir, dir, "cjs", file);
  if (!existsSync(path)) continue;

  try {
    const source = readFileSync(path, "utf8");
    let patchedInFile = 0;

    const patched = source.replace(targetCall, (block) =>
      block.replace(endField, (match, prefix, expression, comma) => {
        const value = expression.trim();
        // Already clamped (or guarded by a Math.max) on a previous run / newer Next.
        if (/\?\s*0\s*:/.test(value) || /Math\.max/.test(value)) return match;
        patchedInFile++;
        return `${prefix}0 > ${value} ? 0 : ${value}${comma}`;
      }),
    );

    if (patchedInFile > 0) {
      writeFileSync(path, patched, "utf8");
      totalPatched += patchedInFile;
      console.log(`[next-flight-perf] patched ${patchedInFile} measure call(s) in ${dir}`);
    }
  } catch (error) {
    // Never break `pnpm install` because of a cosmetic dev-only patch.
    console.warn(`[next-flight-perf] skipped ${dir}:`, error instanceof Error ? error.message : error);
  }
}

if (totalPatched === 0) {
  console.log("[next-flight-perf] nothing to patch (already fixed or bundle layout changed)");
}
