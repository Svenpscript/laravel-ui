import { test, expect } from '@playwright/test';

test('tables scroll within their region rather than splitting words', async ({ page }) => {
  await page.goto('/');
  await page.setViewportSize({ width: 320, height: 900 });
  const geometry = await page.evaluate(() => {
    const region = document.createElement('div');
    region.style.width = '240px';
    region.innerHTML = '<table><thead><tr><th>Variabele</th><th>Betekenis</th></tr></thead><tbody><tr><td>EenOnonderbrokenWoordDatBrederIsDanDeBeschikbareTabelruimte</td><td>Gewone tekst mag tussen woorden over meerdere regels lopen.</td></tr></tbody></table>';
    document.querySelector('#typografie').append(region);
    const cell = region.querySelector('td'), range = document.createRange(); range.selectNodeContents(cell);
    const result = { lines: new Set([...range.getClientRects()].map(rect => rect.top)).size, scrolls: region.scrollWidth > region.clientWidth, fits: document.documentElement.scrollWidth <= innerWidth };
    region.remove(); return result;
  });
  expect(geometry.lines).toBe(1);
  expect(geometry.scrolls).toBe(true);
  expect(geometry.fits).toBe(true);
});

test('card header has compact padding and no extra heading margins', async ({ page }) => {
  await page.goto('/');
  const header = page.locator('#articles article:has(> header) > header');
  await expect(header.locator('h3')).toHaveCSS('margin-top', '0px');
  await expect(header.locator('h3')).toHaveCSS('margin-bottom', '0px');
  await expect(header).toHaveCSS('padding-top', '12px');
  await expect(header).toHaveCSS('padding-bottom', '12px');
});

test('button elements and input actions share dimensions across variants and control sizes', async ({ page }) => {
  await page.goto('/');
  for (const variant of ['', 'secondary', 'tertiary', 'outline', 'borderless']) {
    for (const inForm of [false, true]) {
      const sizes = await page.evaluate(({ variant, inForm }) => {
        const fixture = document.createElement(inForm ? 'form' : 'div');
        fixture.innerHTML = `<button type="button" class="${variant}">Actie</button><button type="submit" class="${variant}">Actie</button><input type="button" class="${variant}" value="Actie"><input type="submit" class="${variant}" value="Actie"><input type="reset" class="${variant}" value="Actie"><a href="#" class="button ${variant}">Actie</a>`;
        document.querySelector('#knoppen').append(fixture);
        const measure = () => [...fixture.children].map(el => ({ width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height }));
        const defaults = measure();
        fixture.style.setProperty('--mini-control-padding', '.5rem 1.25rem');
        fixture.style.setProperty('--mini-control-height', '3.5rem');
        const customized = measure();
        fixture.remove();
        return { defaults, customized };
      }, { variant, inForm });
      for (const measurements of Object.values(sizes)) for (const size of measurements) {
        expect(size.height).toBeCloseTo(measurements[0].height, 0);
        expect(size.width).toBeCloseTo(measurements[0].width, 0);
      }
    }
  }
});

test('compound search keeps the action on one line and fits narrow containers', async ({ page }) => {
  await page.goto('/');
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 900 });
    const geometry = await page.locator('form[role=search]').evaluate(group => {
      const button = group.querySelector('button');
      const range = document.createRange(); range.selectNodeContents(button);
      return { lines: new Set([...range.getClientRects()].map(rect => rect.top)).size, right: group.getBoundingClientRect().right, viewport: innerWidth };
    });
    expect(geometry.lines).toBe(1);
    expect(geometry.right).toBeLessThanOrEqual(geometry.viewport);
  }
});

test('real browser timers dismiss notices and resume after hover without virtual clock', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Succes', exact: true }).click();
  await expect(page.locator('[data-notice]')).toHaveCount(1);
  await expect(page.locator('[data-notice]')).toHaveCount(0, { timeout: 7000 });
  expect(errors).toEqual([]);
  await page.evaluate(() => window.minicssDemo.notifications.notify('Pauze en hervatten', { duration: 1000 }));
  const notice = page.locator('[data-notice]');
  await notice.hover();
  await page.waitForTimeout(1200);
  await expect(notice).toHaveCount(1);
  await page.mouse.move(1000, 800);
  await expect(notice).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('closing notices preserves scroll position and returns focus to the actual trigger', async ({ page }) => {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: 'Succes', exact: true });
  await trigger.scrollIntoViewIfNeeded();
  await trigger.focus();
  await trigger.press('Enter');
  const scrollBefore = await page.evaluate(() => scrollY);
  expect(scrollBefore).toBeGreaterThan(1000);
  const close = page.locator('[data-notice-close]');
  await close.focus();
  await close.press('Enter');
  await expect(page.locator('[data-notice]')).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBeCloseTo(scrollBefore, 0);

  // Closing one of several notices keeps focus in the stack without moving the page.
  await page.evaluate(() => {
    window.minicssDemo.notifications.notify('Eerste', { duration: 0 });
    window.minicssDemo.notifications.notify('Tweede', { duration: 0 });
  });
  await page.locator('[data-notice-close]').first().focus();
  await page.locator('[data-notice-close]').first().press('Enter');
  await expect(page.locator('[data-notice-close]')).toBeFocused();
  expect(await page.evaluate(() => scrollY)).toBeCloseTo(scrollBefore, 0);
});

test('the close button in a dialog header keeps its width and stays on one line beside a long title', async ({ page }) => {
  await page.goto('/');
  await page.setViewportSize({ width: 390, height: 900 });
  const sizes = await page.evaluate(() => {
    const measure = title => {
      const dialog = document.createElement('dialog');
      dialog.innerHTML = `<header><h2>${title}</h2><form method="dialog"><button class="borderless">Sluiten</button></form></header><p>Inhoud</p>`;
      document.querySelector('#typografie').append(dialog);
      dialog.setAttribute('open', '');
      const button = dialog.querySelector('button'), range = document.createRange(); range.selectNodeContents(button);
      const result = { width: button.getBoundingClientRect().width, lines: new Set([...range.getClientRects()].map(rect => rect.top)).size };
      dialog.remove(); return result;
    };
    return { short: measure('Kort'), long: measure('Een bijzonder lange titel voor een bedrijf met een naam die over meerdere regels loopt') };
  });
  expect(sizes.long.lines).toBe(1);
  expect(sizes.long.width).toBeCloseTo(sizes.short.width, 0);
});

test('a select in a narrow group keeps one line, also with long option text', async ({ page }) => {
  await page.goto('/');
  const geometry = await page.evaluate(() => {
    const measure = text => {
      const group = document.createElement('div');
      group.className = 'group'; group.style.width = '220px';
      group.innerHTML = `<select aria-label="Bedrijf"><option>${text}</option></select><button type="button">Filter</button>`;
      document.querySelector('#typografie').append(group);
      const select = group.firstChild, box = select.getBoundingClientRect();
      // Een select negeert overflow; de tekst blijft binnen het vak door paint containment (alleen bij base-select).
      const clips = !CSS.supports('appearance', 'base-select') || getComputedStyle(select).contain.includes('paint');
      const result = { height: box.height, right: box.right, groupRight: group.getBoundingClientRect().right, clips };
      group.remove(); return result;
    };
    return { short: measure('Kort'), long: measure('Een heel lange optietekst die niet in de beschikbare ruimte past') };
  });
  expect(geometry.long.height).toBeCloseTo(geometry.short.height, 0);
  expect(geometry.long.right).toBeLessThanOrEqual(geometry.long.groupRight);
  expect(geometry.long.clips).toBe(true);
});

test('a form with a label or an editable region is a regular form, not a button form', async ({ page }) => {
  await page.goto('/');
  const display = await page.evaluate(() => {
    const variants = {
      buttons: '<input type="hidden" name="_token" value="x"><button>Verwijderen</button>',
      label: '<input type="hidden" name="tekst"><div><label id="l">Tekst</label><div data-mount></div></div><button>Opslaan</button>',
      editable: '<input type="hidden" name="tekst"><div><div contenteditable="true" aria-label="Tekst"></div></div><button>Opslaan</button>',
      notEditable: '<input type="hidden" name="tekst"><div contenteditable="false">Vaste tekst</div><button>Opslaan</button>',
    };
    return Object.fromEntries(Object.entries(variants).map(([name, html]) => {
      const form = document.createElement('form'); form.innerHTML = html;
      document.querySelector('#knoppen').append(form);
      const value = getComputedStyle(form).display; form.remove();
      return [name, value];
    }));
  });
  expect(display).toEqual({ buttons: 'inline-flex', label: 'block', editable: 'block', notEditable: 'inline-flex' });
});

test('server-rendered notice articles are opaque while plain articles stay neutral', async ({ page }) => {
  for (const name of ['minicss.min.css', 'minicss.conditional.min.css']) for (const theme of ['light', 'dark']) {
    await page.goto('/');
    await page.setContent(`<link rel="stylesheet" href="/dist/${name}"><div class="minicss" data-theme="${theme}"><article id="plain"><p>Tekst</p></article><div id="module" data-notice class="success"><div><strong>Module</strong><p>Tekst</p></div></div><article id="status" role="status" class="success"><div><strong>Gelukt</strong><p>Bewaard</p></div></article><article id="alert" role="alert"><div><strong>Fout</strong><p>Niet bewaard</p></div></article></div>`);
    const style = id => page.locator(id).evaluate(el => { const s = getComputedStyle(el); return [s.backgroundColor, s.borderTopWidth, s.borderTopColor, s.boxShadow, s.padding, s.display, s.color]; });
    await expect(page.locator('#module')).toHaveCSS('border-top-width', '1px');
    const reference = await style('#module');
    expect(reference[0]).toMatch(/^rgb\(/);
    expect(await style('#status')).toEqual(reference);
    expect(await style('#alert')).toEqual(reference);
    await expect(page.locator('#plain')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(page.locator('#plain')).toHaveCSS('border-top-width', '0px');
    const title = id => page.locator(`${id} strong`).evaluate(el => getComputedStyle(el).color);
    expect(await title('#status')).toBe(await title('#module'));
  }
});
