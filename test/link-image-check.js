import { expect } from '@playwright/test';
import assert from 'node:assert/strict';

export async function checkLinksAndImages(page) {
    const editor = page.getByRole('textbox', { name: 'Content', exact: true });
    const link = page.getByRole('button', { name: 'Link bewerken', exact: true });
    const input = page.locator('#editor-value');
    async function reset() {
        await page.reload();
        await editor.waitFor();
        await editor.press('Control+Home');
        await page.keyboard.press('Control+Shift+End');
        await page.getByRole('button', { name: 'Paragraaf', exact: true }).click();
        await page.keyboard.insertText('Alpha beta');
        await expect(editor).toHaveText('Alpha beta');
    }
    async function prompt(value, expectedDefault) {
        const dialog = page.getByRole('dialog', { name: 'Link bewerken', exact: true });
        if (!await dialog.isVisible()) await link.click();
        const field = dialog.getByRole('textbox', { name: 'Link-URL', exact: true });
        await expect(field).toBeFocused();
        const initial = await field.inputValue();
        if (value === null) await dialog.getByRole('button', { name: 'Annuleren' }).click();
        else {
            await field.fill(value);
            await dialog.getByRole('button', { name: 'Link opslaan' }).click();
        }
        if (expectedDefault !== undefined) assert.equal(initial, expectedDefault);
    }
    await reset();
    await editor.press('Control+Home');
    await page.keyboard.press('Control+Shift+End');
    await prompt('/first');
    await expect(editor.locator('a')).toHaveText('Alpha beta');
    await expect(input).toHaveValue('[Alpha beta](/first)');
    // The entire selected link should offer its existing URL for editing.
    await prompt('/second', '/first');
    await expect(editor.locator('a')).toHaveAttribute('href', '/second');
    await expect(editor.locator('a')).toHaveAttribute('title', '/second');
    await editor.press('Control+Home');
    await page.keyboard.press('ArrowRight');
    await prompt('/third', '/second');
    await expect(editor.locator('a')).toHaveText('Alpha beta');
    await expect(editor.locator('a')).toHaveAttribute('href', '/third');
    const beforeCancel = await input.inputValue();
    await prompt(null, '/third');
    await expect(input).toHaveValue(beforeCancel);
    await prompt('javascript:alert(1)');
    await expect(input).toHaveValue(beforeCancel);
    await expect(page.getByRole('alert')).toHaveText('Gebruik een geldige link-URL.');
    await prompt('');
    await expect(editor.locator('a')).toHaveCount(0);
    await expect(editor).toHaveText('Alpha beta');
    await editor.press('Control+End');
    await prompt('https://example.com');
    await expect(editor.locator('a')).toHaveText('https://example.com');
    const location = page.url();
    await editor.locator('a').click();
    assert.equal(page.url(), location);
    await link.click();
    const dialog = page.getByRole('dialog', { name: 'Link bewerken', exact: true });
    await expect(dialog.getByRole('textbox', { name: 'Linktekst', exact: true })).toHaveValue('https://example.com');
    await expect(dialog.getByRole('textbox', { name: 'Link-URL', exact: true })).toHaveValue('https://example.com');
    await dialog.getByRole('textbox', { name: 'Linktekst', exact: true }).fill('Example website');
    await dialog.getByRole('textbox', { name: 'Link-URL', exact: true }).fill('https://example.org');
    await dialog.getByRole('button', { name: 'Link opslaan', exact: true }).click();
    await expect(editor.locator('a')).toHaveText('Example website');
    await expect(editor.locator('a')).toHaveAttribute('href', 'https://example.org');
    await expect(input).toHaveValue('Alpha beta[Example website](https://example.org)');
    await reset();
    await editor.press('Control+End');
    await link.click();
    await dialog.getByRole('textbox', { name: 'Linktekst', exact: true }).fill('Custom label');
    await dialog.getByRole('textbox', { name: 'Link-URL', exact: true }).fill('/custom');
    await dialog.getByRole('textbox', { name: 'Link-URL', exact: true }).press('Enter');
    await expect(editor.locator('a')).toHaveText('Custom label');
    await expect(input).toHaveValue('Alpha beta[Custom label](/custom)');
    console.log('PASS: separate link text and URL fields, prefill, label editing and custom label insertion');
    console.log('PASS: links: selected text, selected-link editing, caret editing, cancel, removal, unsafe URL and no navigation');

    await reset();
    await page.evaluate(() => {
        const original = window.fetch;
        window.uploadMode = 'success';
        window.uploadRequests = [];
        window.fetch = async (url, init) => {
            if (!String(url).endsWith('/test-upload')) return original(url, init);
            const file = init.body.get('image');
            window.uploadRequests.push({ method: init.method, csrf: init.headers['X-CSRF-TOKEN'], credentials: init.credentials, name: file.name, type: file.type, size: file.size });
            if (window.uploadMode === 'failure') return new Response(JSON.stringify({ errors: { image: ['Image rejected by server'] } }), { status: 422 });
            if (window.uploadMode === 'invalid-url') return new Response(JSON.stringify({ url: 'javascript:alert(1)' }), { status: 200 });
            if (window.uploadMode === 'pending') return new Promise(resolve => { window.finishUpload = () => resolve(new Response(JSON.stringify({ url: './sample-image.svg', altText: 'Pending image' }), { status: 200 })); });
            return new Response(JSON.stringify({ url: './sample-image.svg', altText: 'Uploaded image' }), { status: 200 });
        };
    });
    const file = { name: 'pixel.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64') };
    async function upload(payload = file) {
        const chosen = page.waitForEvent('filechooser');
        await page.getByRole('button', { name: 'Afbeelding uploaden', exact: true }).click();
        await (await chosen).setFiles(payload);
    }
    await editor.press('Control+Home');
    await page.keyboard.press('Control+Shift+End');
    await upload();
    await expect(editor.locator('img:not(.ProseMirror-separator)')).toHaveCount(1);
    await expect(editor.locator('img:not(.ProseMirror-separator)')).toHaveAttribute('alt', 'Uploaded image');
    await expect(editor).toHaveText('Alpha beta');
    await expect(input).toHaveValue('![Uploaded image](./sample-image.svg)Alpha beta');
    await expect.poll(() => editor.locator('img:not(.ProseMirror-separator)').evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
    const [request] = await page.evaluate(() => window.uploadRequests);
    assert.deepEqual(request, { method: 'POST', csrf: 'prototype-only', credentials: 'same-origin', name: file.name, type: file.mimeType, size: file.buffer.length });
    await editor.locator('img:not(.ProseMirror-separator)').click();
    await page.keyboard.press('Delete');
    await expect(editor.locator('img:not(.ProseMirror-separator)')).toHaveCount(0);
    await page.keyboard.press('Control+z');
    await expect(editor.locator('img:not(.ProseMirror-separator)')).toHaveCount(1);
    console.log('PASS: images: real file chooser, multipart/CSRF contract, alt text, Markdown, display, deletion and undo');

    const beforeFailure = await input.inputValue();
    await page.evaluate(() => { window.uploadMode = 'failure'; });
    await upload();
    await expect(page.getByRole('status')).toHaveText('Image rejected by server');
    await expect(input).toHaveValue(beforeFailure);
    await page.evaluate(() => { window.uploadMode = 'invalid-url'; });
    await upload();
    await expect(page.getByRole('status')).toHaveText('De upload gaf geen geldige afbeeldings-URL terug.');
    await expect(input).toHaveValue(beforeFailure);
    await upload({ name: 'text.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') });
    await expect(page.getByRole('status')).toHaveText('Kies een afbeelding.');
    await expect(input).toHaveValue(beforeFailure);

    await page.evaluate(() => { window.uploadMode = 'pending'; });
    await editor.press('Control+End');
    await upload();
    await expect.poll(() => page.evaluate(() => typeof window.finishUpload)).toBe('function');
    await editor.press('Control+Home');
    await page.keyboard.type('Prefix ');
    await page.evaluate(() => window.finishUpload());
    await expect(editor.locator('img:not(.ProseMirror-separator)')).toHaveCount(2);
    await expect(editor).toHaveText('Prefix Alpha beta');
    await expect(input).toHaveValue('Prefix ![Uploaded image](./sample-image.svg)Alpha beta![Pending image](./sample-image.svg)');
    console.log('PASS: images: server rejection, invalid URL, non-image file and mapped insertion during typing');
    for (const [linkEnabled, imagesEnabled] of [[false, false], [false, true], [true, false]]) {
        await page.evaluate(({ linkEnabled, imagesEnabled }) => {
            const root = document.createElement('div');
            root.className = 'content-editor feature-test';
            const options = { settings: { link: linkEnabled, allow_images: imagesEnabled }, name: 'feature-test' };
            root.dataset.contentEditor = JSON.stringify(options);
            const value = document.createElement('input');
            value.type = 'hidden'; value.dataset.editorInput = '';
            value.value = '[Existing](/existing) ![Existing image](./sample-image.svg)';
            const mount = document.createElement('div');
            mount.dataset.editorMount = '';
            const status = document.createElement('small');
            status.dataset.editorStatus = '';
            status.setAttribute('role', 'status');
            root.append(value, mount, status);
            document.body.append(root);
            root.mdSvenpsEditor = window.MdSvenpsUI.mountContentEditor(root, options);
        }, { linkEnabled, imagesEnabled });
        const fixture = page.locator('.feature-test');
        await expect(fixture.getByRole('textbox')).toBeVisible();
        await expect(fixture.getByRole('button', { name: 'Link bewerken', exact: true })).toHaveCount(linkEnabled ? 1 : 0);
        await expect(fixture.getByRole('button', { name: 'Afbeelding uploaden', exact: true })).toHaveCount(imagesEnabled ? 1 : 0);
        await expect(fixture.locator('input[type=file]')).toHaveCount(imagesEnabled ? 1 : 0);
        await expect(fixture.locator('a')).toHaveAttribute('href', '/existing');
        await expect(fixture.locator('img[src="./sample-image.svg"]')).toHaveCount(1);
        await fixture.evaluate(element => element.remove());
    }
    console.log('PASS: link/image controls disable independently or together; existing content remains intact');
}

