// Writes annotate.min.js, the compressed copy of annotate.js for script tags,
// and its source map. Usage: node scripts/minify.mjs [output folder]
//
// This is not part of build.mjs because it needs esbuild. `npm run build` has
// to work on a fresh checkout, before anything is installed.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const out = process.argv[2] ? resolve(process.argv[2]) : root;

let esbuild;
try {
  esbuild = await import('esbuild');
} catch (error) {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  console.error('annotate.min.js is made with esbuild, which is not installed. Run "npm ci" first.');
  process.exit(1);
}

const source = await readFile(join(root, 'annotate.js'), 'utf8');
const version = (source.match(/var VERSION = "([^"]+)"/) || [])[1];
if (!version) throw new Error('annotate.js has no VERSION constant');

await esbuild.build({
  absWorkingDir: root,
  entryPoints: ['annotate.js'],
  outfile: join(out, 'annotate.min.js'),
  minify: true,
  target: 'es2018',
  banner: { js: `/*! annotate.js v${version} | MIT licensed | https://github.com/reviewjs/annotate */` },
  // The map points at annotate.js, which is published next to it.
  sourcemap: 'linked',
  sourcesContent: false,
});
