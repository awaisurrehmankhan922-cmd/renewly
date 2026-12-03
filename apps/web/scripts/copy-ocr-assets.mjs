// Copies the OCR engine and English language data into public/ocr so the site
// serves them itself, instead of downloading them from a third-party CDN.
// Runs automatically before `dev` and `build`.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'ocr');
mkdirSync(out, { recursive: true });

const pkgDir = (name) => dirname(require.resolve(`${name}/package.json`));

// Worker script
copyFileSync(join(pkgDir('tesseract.js'), 'dist', 'worker.min.js'), join(out, 'worker.min.js'));
// Every core build: Tesseract picks the fastest one the browser supports.
const core = pkgDir('tesseract.js-core');
const coreFiles = readdirSync(core).filter((f) => f.endsWith('.wasm.js'));
for (const f of coreFiles) copyFileSync(join(core, f), join(out, f));
// English language data (integer "best" model: accurate and ~3 MB)
copyFileSync(join(pkgDir('@tesseract.js-data/eng'), '4.0.0_best_int', 'eng.traineddata.gz'), join(out, 'eng.traineddata.gz'));

console.log(`OCR assets ready in public/ocr (${coreFiles.length} core builds + worker + English data)`);
