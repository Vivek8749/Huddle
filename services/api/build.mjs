// Bundles each Lambda entry point into a single ESM file under dist/<name>/index.mjs.
// The AWS SDK is bundled too (not taken from the Lambda runtime) so the S3 presigner and the
// clients it signs for always come from the same, tested version.
import { build } from 'esbuild';
import { rm } from 'node:fs/promises';

const entries = { api: 'src/handlers/api.ts', notifier: 'src/handlers/notifier.ts' };

await rm('dist', { recursive: true, force: true });
await Promise.all(
  Object.entries(entries).map(([name, entry]) =>
    build({
      entryPoints: [entry],
      outfile: `dist/${name}/index.mjs`,
      bundle: true,
      platform: 'node',
      target: 'node22',
      format: 'esm',
      sourcemap: true,
      minify: true,
      // Lets bundled CommonJS dependencies call require() inside an ES module.
      banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
      logLevel: 'info',
    }),
  ),
);
