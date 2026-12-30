import { chromium, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import assert from 'node:assert/strict';
import { checkLinksAndImages } from './link-image-check.js';
import { checkTablesAndLifecycle } from './table-lifecycle-check.js';

const root = resolve('.');
const minicssRoot = resolve(root, '..', 'minicss');
const server = createServer(async (req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const path = pathname.startsWith('/minicss/')
        ? resolve(minicssRoot, pathname.slice('/minicss/'.length))
        : resolve(root, '.' + pathname);
    if (!path.startsWith(root + sep) && !path.startsWith(minicssRoot + sep)) { res.writeHead(403).end(); return; }
    try {
        const body = await readFile(path);
        res.setHeader('Content-Type', ({ '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' })[extname(path)] || 'application/octet-stream');
        res.end(body);
    } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.addInitScript(() => { window.prompt = () => { throw new Error('Native prompts are unavailable in the embedded browser'); }; });
    const errors = [];
    const scripts = [];
    page.on('request', req => { if (req.resourceType() === 'script') scripts.push(req.url()); });
    page.on('pageerror', error => errors.push(error.message));
    page.on('requestfailed', req => errors.push(`${req.url()}: ${req.failure().errorText}`));
    await page.goto(`http://127.0.0.1:${server.address().port}/test/content-editor.html`);
    const editor = page.getByRole('textbox', { name: 'Content', exact: true });
    await editor.waitFor({ timeout: 60000 });
    assert.equal(scripts.some(url => url.includes('esm.sh')), false);
    assert.equal(scripts.length, 1);
    assert.equal(scripts.filter(url => new URL(url).hostname === '127.0.0.1').length, 1);
    console.log('PASS: local minicss stylesheet and standalone editor initialization');
    const surface = page.locator('.md-svenps-surface');
    await expect(surface).toHaveAttribute('data-save-state', 'saved');
    await expect(surface).toHaveCSS('border-top-color', 'rgb(46, 133, 64)');
    // Het bewerkbare vlak vult het kader, dus een klik onder de tekst zet de focus op de editor.
    const frame = await surface.boundingBox();
    await page.mouse.click(frame.x + frame.width / 2, frame.y + frame.height - 6);
    await expect(editor).toBeFocused();
    await page.keyboard.press('Shift');
    await expect(surface).toHaveCSS('outline-style', 'solid');
    await expect(surface).toHaveCSS('outline-width', '3px');
    await expect(editor).toHaveCSS('outline-style', 'none');
    console.log('PASS: editable area fills the frame and the frame shows the focus ring');
    // Vergroten met de hoek rechtsonder, ook voorbij de maximale hoogte die een app instelt.
    await page.evaluate(() => {
        document.querySelector('.content-editor').style.setProperty('--md-svenps-max-height', '10rem');
        document.querySelector('.editor-frame').style.height = 'auto';
    });
    const small = await surface.boundingBox();
    await page.mouse.move(small.x + small.width - 4, small.y + small.height - 4);
    await page.mouse.down();
    await page.mouse.move(small.x + small.width - 4, small.y + small.height + 296, { steps: 10 });
    await page.mouse.up();
    const large = await surface.boundingBox();
    assert.ok(small.height <= 161 && Math.abs(large.height - small.height - 300) < 10, `Vergroten: ${small.height} -> ${large.height}`);
    const status = await page.getByRole('status').boundingBox();
    assert.ok(status.y >= large.y + large.height, 'De statusregel hoort onder het vergrote veld');
    // In een kader met vaste hoogte blijft het veld binnen dat kader.
    await page.evaluate(() => document.querySelector('.editor-frame').style.removeProperty('height'));
    assert.ok(await page.evaluate(() => document.querySelector('.content-editor').getBoundingClientRect().bottom >= document.querySelector('[role=status]').getBoundingClientRect().bottom), 'De editor hoort in het kader te passen');
    await page.evaluate(() => {
        document.querySelector('.content-editor').style.removeProperty('--md-svenps-max-height');
        document.querySelector('.md-svenps-surface').removeAttribute('style');
    });
    console.log('PASS: resizing the editor, also beyond the maximum height');
    await editor.click();
    await page.keyboard.press('Control+Home');
    await page.getByRole('button', { name: 'Kop 2', exact: true }).click();
    await expect(editor.locator('h2').first()).toHaveText('Try the toolbar');
    assert.match(await page.locator('#editor-value').inputValue(), /^## Try/);
    await expect(surface).toHaveAttribute('data-save-state', 'unsaved');
    await expect(surface).toHaveCSS('border-top-color', 'rgb(217, 119, 6)');
    console.log('PASS: toolbar selection retention and hidden Markdown sync');
    await editor.click();
    await page.keyboard.press('Control+a');
    await page.getByRole('button', { name: 'Opsomming', exact: true }).click();
    assert.equal(await editor.locator(':scope > ul').count(), 1);
    assert.equal(await editor.locator(':scope > h1, :scope > h2, :scope > p').count(), 0);
    await page.getByRole('button', { name: 'Genummerde lijst', exact: true }).click();
    assert.equal(await editor.locator(':scope > ol').count(), 1);
    await page.keyboard.press('Control+z');
    assert.equal(await editor.locator(':scope > ul').count(), 1);
    await page.getByRole('button', { name: 'Paragraaf', exact: true }).click();
    assert.equal(await editor.locator('li').count(), 0);
    console.log('PASS: multi-block lists, switching, undo and paragraph conversion');
    await editor.press('Control+Home');
    await page.keyboard.press('Control+Shift+End');
    await expect.poll(() => page.evaluate(() => window.getSelection().toString().replace(/\n/g, ''))).toBe(await editor.textContent());
    await page.keyboard.insertText('Bold and italic');
    await expect(editor).toHaveText('Bold and italic');
    await page.keyboard.press('Control+a');
    await page.getByRole('button', { name: 'Vet', exact: true }).click();
    await page.getByRole('button', { name: 'Cursief', exact: true }).click();
    assert.equal(await editor.locator('strong em, em strong').textContent(), 'Bold and italic');
    await page.getByRole('button', { name: 'Link bewerken', exact: true }).click();
    await page.getByRole('textbox', { name: 'Link-URL', exact: true }).fill('/example');
    await page.getByRole('button', { name: 'Link opslaan', exact: true }).click();
    assert.equal(await editor.locator('a').getAttribute('href'), '/example');
    await page.getByRole('button', { name: 'Link bewerken', exact: true }).click();
    await page.getByLabel('Interne pagina', { exact: true }).selectOption('/zomerkamp/kostprijs');
    await expect(page.getByRole('textbox', { name: 'Link-URL', exact: true })).toHaveValue('/zomerkamp/kostprijs');
    await page.getByRole('button', { name: 'Link opslaan', exact: true }).click();
    assert.equal(await editor.locator('a').getAttribute('href'), '/zomerkamp/kostprijs');
    assert.match(await page.locator('#editor-value').inputValue(), /\/zomerkamp\/kostprijs/);
    await page.getByRole('button', { name: 'Link bewerken', exact: true }).click();
    await page.getByRole('button', { name: 'Link verwijderen', exact: true }).click();
    assert.equal(await editor.locator('a').count(), 0);
    console.log('PASS: bold, italic, link creation and removal');
    await page.keyboard.press('ArrowRight');
    await page.locator('input[type=file]').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: Buffer.from('prototype file') });
    await editor.locator('img[src="./sample-image.svg"]').waitFor();
    assert.match(await page.locator('#editor-value').inputValue(), /!\[test.png\]/);
    console.log('PASS: upload adapter and image Markdown');
    await page.evaluate(() => document.querySelector('.content-editor').mdSvenpsEditor.save());
    assert.equal(await page.getByRole('status').textContent(), 'Opgeslagen');
    await expect(surface).toHaveAttribute('data-save-state', 'saved');
    await expect(surface).toHaveCSS('border-top-color', 'rgb(46, 133, 64)');
    assert.equal(await page.locator('#editor-value').getAttribute('name'), 'content');
    console.log('PASS: save request and Laravel field name');
    await editor.press('Control+End');
    await page.keyboard.type(' changed');
    await page.evaluate(async () => {
        const fetch = window.fetch;
        window.fetch = async () => new Response(JSON.stringify({ message: 'Test save failure' }), { status: 422 });
        try { await document.querySelector('.content-editor').mdSvenpsEditor.save(); }
        finally { window.fetch = fetch; }
    });
    await expect(page.getByRole('status')).toHaveText('Test save failure');
    await expect(surface).toHaveCSS('border-top-color', 'rgb(217, 119, 6)');
    await page.evaluate(() => {
        const fetch = window.fetch;
        window.fetch = () => new Promise(resolve => {
            window.finishTestSave = () => {
                window.fetch = fetch;
                resolve(new Response('{}', { status: 200 }));
            };
        });
        window.pendingTestSave = document.querySelector('.content-editor').mdSvenpsEditor.save();
    });
    await expect(page.getByRole('status')).toHaveText('Opslaan…');
    await expect(surface).toHaveCSS('border-top-color', 'rgb(217, 119, 6)');
    await editor.press('Control+End');
    await page.keyboard.type(' while saving');
    await page.evaluate(async () => { window.finishTestSave(); await window.pendingTestSave; });
    await expect(page.getByRole('status')).toHaveText('Niet opgeslagen');
    await expect(surface).toHaveCSS('border-top-color', 'rgb(217, 119, 6)');
    await page.evaluate(() => document.querySelector('.content-editor').mdSvenpsEditor.save());
    await expect(surface).toHaveCSS('border-top-color', 'rgb(46, 133, 64)');
    console.log('PASS: green/orange borders, failed save, pending save and edits during save');
    await checkLinksAndImages(page);
    await checkTablesAndLifecycle(page);
    await mkdir('test-results', { recursive: true });
    await page.screenshot({ path: 'test-results/editor-light.png', fullPage: true });
    await page.getByRole('button', { name: 'Toggle theme' }).click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    await page.screenshot({ path: 'test-results/editor-dark.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.screenshot({ path: 'test-results/editor-mobile.png', fullPage: true });
    assert.deepEqual(errors, []);
    console.log('PASS: light/dark themes, mobile layout, no page or network errors');
} finally {
    await browser?.close();
    await new Promise(resolve => server.close(resolve));
}
