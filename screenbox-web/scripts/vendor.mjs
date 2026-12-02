// Copies the OCR engine and language models out of node_modules into site/vendor so the app is fully self-contained.
import { cpSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const nm = join(root, 'node_modules');
const out = join(root, 'site', 'vendor');
mkdirSync(join(out, 'core'), { recursive: true });
mkdirSync(join(out, 'lang'), { recursive: true });

const core = join(nm, 'tesseract.js', 'node_modules', 'tesseract.js-core');
const coreDir = existsSync(core) ? core : join(nm, 'tesseract.js-core');
cpSync(join(nm, 'tesseract.js', 'dist', 'tesseract.min.js'), join(out, 'tesseract.min.js'));
cpSync(join(nm, 'tesseract.js', 'dist', 'worker.min.js'), join(out, 'worker.min.js'));
for (const f of ['tesseract-core-relaxedsimd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js']) {
  cpSync(join(coreDir, f), join(out, 'core', f));
}
for (const l of ['eng', 'rus']) {
  cpSync(join(nm, '@tesseract.js-data', l, '4.0.0_best_int', `${l}.traineddata.gz`), join(out, 'lang', `${l}.traineddata.gz`));
}
console.log('vendor files copied to', out);
