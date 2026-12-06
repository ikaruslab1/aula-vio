import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, '..');
const sourceWorker = join(
  rootDir,
  'node_modules',
  'pdfjs-dist',
  'build',
  'pdf.worker.min.mjs'
);
const publicDir = join(rootDir, 'public');
const destWorker = join(publicDir, 'pdf.worker.min.mjs');

if (existsSync(sourceWorker)) {
  if (!existsSync(publicDir)) {
    mkdirSync(publicDir, { recursive: true });
  }
  copyFileSync(sourceWorker, destWorker);
  console.log('[postinstall] Copied pdf.worker.min.mjs to public/pdf.worker.min.mjs');
} else {
  console.warn('[postinstall] pdf.worker.min.mjs not found yet at:', sourceWorker);
}
