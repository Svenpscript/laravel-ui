import { test, expect } from '@playwright/test';

// Checkbox, radio en switch houden hun eigen vorm, los van --mini-radius en .group-afronding.
const fixture = `
  <label><input type="checkbox" data-k="checkbox" checked> A</label>
  <label><input type="checkbox" data-k="indeterminate"> B</label>
  <label><input type="checkbox" data-k="invalid" aria-invalid="true"> C</label>
  <label><input type="checkbox" data-k="disabled" disabled checked> D</label>
  <label><input type="radio" name="r" data-k="radio" checked> E</label>
  <label><input type="radio" name="r" data-k="radio-disabled" disabled> F</label>
  <label><input type="checkbox" role="switch" data-k="switch" checked> G</label>
  <div class="group"><input type="checkbox" data-k="group-checkbox"><input type="radio" data-k="group-radio"><input type="checkbox" role="switch" data-k="group-switch"></div>
  <form><input type="search" aria-label="Zoeken"><input type="radio" data-k="search-radio"><input type="checkbox" data-k="search-checkbox"></form>`;

async function measure(page, theme, radius) {
  await page.goto('/');
  return page.evaluate(({ fixture, theme, radius }) => {
    document.documentElement.dataset.theme = theme;
    const host = document.createElement('div');
    host.style.setProperty('--mini-radius', radius);
    host.innerHTML = fixture;
    document.querySelector('#formulier').append(host);
    host.querySelector('[data-k=indeterminate]').indeterminate = true;
    const out = {};
    for (const el of host.querySelectorAll('[data-k]')) {
      const cs = getComputedStyle(el), rect = el.getBoundingClientRect();
      const corners = ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].map(p => cs[p]);
      const after = getComputedStyle(el, '::after');
      out[el.dataset.k] = { corners, width: rect.width, height: rect.height, after: { content: after.content, inset: [after.top, after.right, after.bottom, after.left], mask: after.maskPosition || after.webkitMaskPosition } };
    }
    host.remove();
    return out;
  }, { fixture, theme, radius });
}

for (const theme of ['light', 'dark']) {
  for (const radius of ['.6rem', '2rem', '0px']) {
    test(`choice controls keep their shape (${theme}, --mini-radius ${radius})`, async ({ page }) => {
      const r = await measure(page, theme, radius);
      for (const k of ['checkbox', 'indeterminate', 'invalid', 'disabled', 'group-checkbox', 'search-checkbox']) expect(r[k].corners, k).toEqual(Array(4).fill('3.2px'));
      for (const k of ['radio', 'radio-disabled', 'group-radio', 'search-radio']) expect(r[k].corners, k).toEqual(Array(4).fill('50%'));
      for (const k of ['switch', 'group-switch']) expect(r[k].corners, k).toEqual(Array(4).fill('20px'));
      // Vinkje en streepje vullen het vakje en worden gecentreerd gemaskeerd.
      for (const k of ['checkbox', 'indeterminate']) {
        expect(r[k].after.inset, k).toEqual(Array(4).fill('0px'));
        expect(r[k].after.mask, k).toMatch(/50% 50%|center/);
      }
      expect(r.checkbox.width).toBeCloseTo(r.checkbox.height, 1);
      expect(r.radio.width).toBeCloseTo(r.radio.height, 1);
    });
  }
}

test('--mini-checkbox-radius adjusts only checkboxes', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(() => {
    const host = document.createElement('div');
    host.style.setProperty('--mini-checkbox-radius', '0px');
    host.innerHTML = '<input type="checkbox"><input type="radio"><input type="checkbox" role="switch">';
    document.body.append(host);
    const r = [...host.children].map(el => getComputedStyle(el).borderTopLeftRadius);
    host.remove(); return r;
  });
  expect(result).toEqual(['0px', '50%', '20px']);
});

test('focus ring follows the control shape', async ({ page }) => {
  await page.goto('/');
  await page.locator('#keuzes input[type=checkbox]').first().focus();
  const box = await page.locator('#keuzes input[type=checkbox]').first().evaluate(el => ({ radius: getComputedStyle(el).borderTopLeftRadius, shadow: getComputedStyle(el).boxShadow }));
  expect(box.radius).toBe('3.2px');
  await page.locator('#keuzes input[type=radio]').nth(1).focus();
  expect(await page.locator('#keuzes input[type=radio]').nth(1).evaluate(el => getComputedStyle(el).borderTopLeftRadius)).toBe('50%');
});
