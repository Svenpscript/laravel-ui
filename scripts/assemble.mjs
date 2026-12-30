// Verzamelt de gebouwde bestanden van minicss en de editor in dist/, de map die Laravel publiceert.
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const { version } = JSON.parse(await readFile('package.json', 'utf8'));
await rm('dist', { recursive: true, force: true });
await mkdir('dist/minicss', { recursive: true });
await mkdir('dist/editor', { recursive: true });

for (const name of ['minicss.min.css', 'minicss.js', 'theme-init.js', 'modules', 'LICENSE', 'LICENSE.pico']) {
  await cp(join('minicss/dist', name), join('dist/minicss', name), { recursive: true });
}
await cp('editor/css/md-svenps-ui.css', 'dist/editor/editor.css');
await cp('editor/js/md-svenps-ui.bundle.js', 'dist/editor/editor.js');

// De editorbundel bevat code van derden: neem hun licenties mee.
const meta = JSON.parse(await readFile('editor/meta.json', 'utf8'));
const packages = [...new Set(Object.keys(meta.inputs)
  .map(path => path.match(/node_modules\/((?:@[^/]+\/)?[^/]+)/)?.[1])
  .filter(Boolean))].sort();
const notices = [];
for (const name of packages) {
  const root = join('editor/node_modules', name);
  const info = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const file = (await readdir(root)).find(entry => /^licen[cs]e/i.test(entry));
  if (!file) throw new Error(`Geen licentiebestand gevonden voor ${name}.`);
  notices.push(`${name} ${info.version}\n${'-'.repeat(60)}\n${(await readFile(join(root, file), 'utf8')).trim()}\n`);
}
await writeFile('dist/editor/LICENSES.txt', notices.join('\n\n'));

// Git bewaart regeleindes als LF. Doe dat hier ook, anders klopt de hash niet na een checkout.
for (const entry of (await readdir('dist', { recursive: true, withFileTypes: true }))) {
  if (!entry.isFile()) continue;
  const path = join(entry.parentPath, entry.name);
  await writeFile(path, (await readFile(path, 'utf8')).replaceAll('\r\n', '\n'));
}

// Elke URL krijgt een hash van de inhoud, zodat browsers een update meteen laden.
const files = {};
for (const entry of (await readdir('dist', { recursive: true, withFileTypes: true }))) {
  if (!entry.isFile() || !/\.(css|js)$/.test(entry.name)) continue;
  const path = join(entry.parentPath, entry.name).replaceAll('\\', '/').replace(/^dist\//, '');
  files[path] = createHash('sha256').update(await readFile(join('dist', path))).digest('hex').slice(0, 12);
}
const sorted = Object.fromEntries(Object.entries(files).sort(([a], [b]) => a.localeCompare(b)));
await writeFile('dist/manifest.json', JSON.stringify({ version, files: sorted }, null, 2) + '\n');
console.log(`laravel-ui ${version}: ${Object.keys(files).length} bestanden, ${packages.length} licenties.`);
