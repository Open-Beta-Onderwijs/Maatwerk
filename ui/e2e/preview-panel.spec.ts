// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 52b.0 (spec docs/archive/phase-2/design/step-52-versies.md sections 5-6, decisions 148-149): the
// shared preview panel's two-row header (top bar, then the name row) and its loading state, on
// Opdrachten and Rubrics.

import { expect, test, type Page } from '@playwright/test';
import { login, watchErrors, withMock } from './helpers';

const SCREENS = [
  {
    screen: 'opdrachten',
    panel: '#opd-preview',
    card: '#opdracht-list .icard',
    render: 'renderAssignmentSvg',
  },
  {
    screen: 'rubrics',
    panel: '#rubric-preview',
    card: '#rubric-list .icard',
    render: 'renderRubricSvg',
  },
] as const;

/** Holds the screen's renders until `window.__releaseRender()` is called. */
async function holdRenders(page: Page, name: string): Promise<void> {
  await withMock(
    page,
    (m, fn) => {
      const mock = m as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
      const w = window as unknown as { __releaseRender?: () => void; __renders?: number };
      const orig = mock[fn]!.bind(mock);
      w.__renders = 0;
      mock[fn] = (...a) => {
        w.__renders! += 1;
        return new Promise((res) => {
          w.__releaseRender = () => res(orig(...a));
        });
      };
    },
    name,
  );
}

const release = (page: Page) =>
  page.evaluate(() => (window as unknown as { __releaseRender: () => void }).__releaseRender());

for (const s of SCREENS) {
  test.describe(`${s.screen}: shared preview panel (step 52b.0)`, () => {
    test('two header rows: the top bar with ✕ on the right, the name row under it', async ({
      page,
    }) => {
      const errors = watchErrors(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await login(page);
      await page.locator(`.nav-btn[data-screen="${s.screen}"]`).click();
      const card = page.locator(s.card).first();
      const naam = (await card.locator('.icard-title').textContent())!.trim();
      await card.locator('.icard-title').click();
      const panel = page.locator(s.panel);
      await expect(panel.locator('img.opd-page').first()).toBeVisible();
      const bar = (await panel.locator('.pv-actions').boundingBox())!;
      const titles = (await panel.locator('.opd-preview-titles').boundingBox())!;
      const close = (await panel.locator('[data-preview="close"]').boundingBox())!;
      const name = panel.locator('.opd-preview-name');
      await expect(name).toHaveText(naam);
      // The name row is under the top bar and as wide as it.
      expect(titles.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
      expect(Math.abs(titles.width - bar.width)).toBeLessThan(2);
      // ✕ sits at the right end of the top bar.
      expect(bar.x + bar.width - (close.x + close.width)).toBeLessThan(16);
      expect(close.y).toBeLessThan(titles.y);
      // The version part (step 52): a lone opdracht has only "+ Versie" after a separator, no
      // switch; rubrics have none.
      await expect(panel.locator('.pv-switch')).toHaveCount(0);
      await expect(panel.locator('.pv-sep, [data-preview="add-version"]')).toHaveCount(
        s.screen === 'opdrachten' ? 2 : 0,
      );
      await expect(panel.locator('.opd-preview-body')).not.toHaveAttribute('aria-busy');
      await expect(panel.locator('.pv-loading')).toHaveCount(0);
      expect(errors).toEqual([]);
    });

    test('loading: the bar and "Voorbeeld wordt gemaakt…" after 150 ms; a cached preview shows at once', async ({
      page,
    }) => {
      const errors = watchErrors(page);
      await login(page);
      await holdRenders(page, s.render);
      await page.locator(`.nav-btn[data-screen="${s.screen}"]`).click();
      const cards = page.locator(s.card);
      await cards.nth(0).locator('.icard-title').click();
      const panel = page.locator(s.panel);
      const body = panel.locator('.opd-preview-body');
      const status = panel.locator('.pv-loading-text');
      await expect(body).toHaveAttribute('aria-busy', 'true');
      await expect(status).toHaveAttribute('role', 'status');
      await expect(status).toHaveText('Voorbeeld wordt gemaakt…');
      await expect(status).toBeVisible();
      await expect(panel.locator('.pv-progress')).toBeVisible();
      // Both appear only after 150 ms, so a quick render does not flash.
      for (const sel of ['.pv-loading', '.pv-progress'])
        expect(await panel.locator(sel).evaluate((el) => getComputedStyle(el).animationDelay)).toBe(
          '0.15s',
        );
      await expect(panel.locator('.opd-preview-page')).toHaveText('');
      await release(page);
      await expect(panel.locator('img.opd-page').first()).toBeVisible();
      await expect(body).not.toHaveAttribute('aria-busy');
      await expect(panel.locator('.pv-progress')).toBeHidden();
      await expect(panel.locator('.opd-preview-page')).toHaveText(/^Pagina 1 van \d+$/);

      // Another card renders (held), then back to the first: its pages are cached, no loader.
      await cards.nth(1).locator('.icard-title').click();
      await expect(status).toBeVisible();
      await release(page);
      await expect(panel.locator('img.opd-page').first()).toBeVisible();
      const loaderSeen = await page.evaluate(
        ([card, panelSel]) =>
          new Promise<boolean>((done) => {
            document.querySelectorAll<HTMLElement>(`${card} .icard-title`)[0]!.click();
            setTimeout(() => {
              const l = document.querySelector(`${panelSel} .pv-loading`);
              done(!!l && getComputedStyle(l).visibility === 'visible');
            }, 250);
          }),
        [s.card, s.panel] as const,
      );
      expect(loaderSeen).toBe(false);
      await expect(panel.locator('img.opd-page').first()).toBeVisible();
      expect(
        await page.evaluate(() => (window as unknown as { __renders: number }).__renders),
      ).toBe(2);
      expect(errors).toEqual([]);
    });

    test('reduced motion: the bar stands still at full width', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await login(page);
      await holdRenders(page, s.render);
      await page.locator(`.nav-btn[data-screen="${s.screen}"]`).click();
      await page.locator(s.card).first().locator('.icard-title').click();
      const panel = page.locator(s.panel);
      await expect(panel.locator('.pv-loading-text')).toBeVisible();
      const seg = await panel.locator('.pv-progress').evaluate((el) => {
        const st = getComputedStyle(el, '::after');
        return { name: st.animationName, w: st.width, o: st.opacity, bar: el.clientWidth };
      });
      expect(seg.name).toBe('none');
      // clientWidth rounds; the panel can have a fractional width (step 53b layout).
      expect(Math.abs(parseFloat(seg.w) - seg.bar)).toBeLessThanOrEqual(1);
      expect(seg.o).toBe('0.35');
      await release(page);
    });
  });
}
