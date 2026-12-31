// SPDX-License-Identifier: AGPL-3.0-or-later

// The dialog component (step 14, R-02, design spec 3.3): every modal opens at
// the same top, Escape closes, stacked dialogs keep their close guard, and a
// modal with lazy content does not change size while loading.

import { expect, test, type Page } from '@playwright/test';
import { flushTasks, readMockJson, withMock, YEAR } from './helpers';
import { VIEWS, openView } from './views';

const TOP = 64;

const topDialog = (page: Page) => page.locator('.dlg').last();

const view = (name: string) => {
  const v = VIEWS.find((x) => x.name === name);
  if (!v) throw new Error(`no view ${name}`);
  return v;
};

/** A delete question: its action is the red button (design spec, buttons). */
const DELETE = /-verwijderen$/;

for (const v of VIEWS.filter((x) => x.target === 'modal')) {
  test(`${v.name} opens at the fixed top`, async ({ page }) => {
    await openView(page, v);
    // Polled: a slow runner can measure the dialog while it still moves in (CI, step 16b).
    await expect.poll(async () => (await topDialog(page).boundingBox())?.y).toBe(TOP);
    const box = await topDialog(page).boundingBox();
    // Centred horizontally (1 px rounding).
    const vw = page.viewportSize()!.width;
    expect(Math.abs(box!.x + box!.width / 2 - vw / 2)).toBeLessThanOrEqual(1);
  });
}

test('Escape closes a modal without changes', async ({ page }) => {
  await openView(page, view('modal-overzicht-resultaten'));
  await expect(page.locator('.dlg')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.dlg')).toHaveCount(0);
});

test('Escape closes an open dropdown first, not the modal around it', async ({ page }) => {
  await openView(page, view('admin-modal-leerling-csv-year'));
  await page.locator('.dlg .csel-trigger').click();
  await expect(page.locator('.csel--open')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.csel--open')).toHaveCount(0);
  await expect(page.locator('.dlg')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.locator('.dlg')).toHaveCount(0);
});

test('stacked dialogs: the guard question stacks, Escape closes only the top one', async ({
  page,
}) => {
  await openView(page, view('modal-observatie-edit'));
  const modal = page.locator('.dlg').first();
  await modal.locator('textarea').first().fill('Gewijzigde uitleg');

  // Escape on a dirty modal asks first: the question stacks on top.
  await page.keyboard.press('Escape');
  const ask = page.locator('.dlg--confirm');
  await expect(ask).toContainText('onopgeslagen wijzigingen');
  await expect(page.locator('.dlg')).toHaveCount(2);
  const askBox = await ask.boundingBox();
  expect(askBox?.y).toBe(TOP);

  // Escape closes the question only; the modal and its guard stay.
  await page.keyboard.press('Escape');
  await expect(ask).toHaveCount(0);
  await expect(modal).toBeVisible();

  // A click next to it asks again; the guard still holds.
  await page.mouse.click(5, page.viewportSize()!.height - 5);
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Annuleren' }).click();
  await expect(modal).toBeVisible();

  // The close button asks too; confirming closes both.
  await modal.getByRole('button', { name: 'Sluiten' }).first().click();
  await ask.getByRole('button', { name: 'Sluiten zonder opslaan' }).click();
  await expect(page.locator('.dlg')).toHaveCount(0);
});

test('a lazy modal keeps its size while loading and across tabs', async ({ page }) => {
  await openView(page, view('modal-rapport'));
  const dlg = topDialog(page);
  const loading = await dlg.boundingBox();
  // The fixed height is the maximum: viewport minus 96 px.
  expect(loading?.height).toBe(page.viewportSize()!.height - 96);
  await expect(dlg.locator('iframe.rapport-pdf-frame')).toBeVisible();
  expect(await dlg.boundingBox()).toEqual(loading);
  await page.keyboard.press('Escape');

  await page.locator('[data-action="exam-overview"]').first().click();
  const overview = topDialog(page);
  const first = await overview.boundingBox();
  for (const tab of ['cijferverdeling', 'boxplots', 'vraaganalyse', 'resultaten']) {
    await overview.locator(`[data-tab="${tab}"]`).click();
    expect(await overview.boundingBox()).toEqual(first);
  }
});

test.describe('sticky screen headers', () => {
  // Short window, so every list scrolls.
  test.use({ viewport: { width: 1280, height: 320 } });
  for (const name of ['leerlingen', 'groepen', 'toetsen', 'observaties', 'opdrachten']) {
    test(`${name}: title row stays under the top bar`, async ({ page }) => {
      await openView(page, view(`screen-${name}`));
      const head = page.locator(`#screen-${name} .screen-head`);
      await page.mouse.move(640, 300);
      await page.mouse.wheel(0, 2000);
      await expect
        .poll(() => page.evaluate(() => document.getElementById('scroller')!.scrollTop))
        .toBeGreaterThan(0);
      const box = await head.boundingBox();
      const bar = await page.locator('#topbar').boundingBox();
      expect(bar?.height).toBe(56); // spec 3.5
      expect(box?.y).toBe(bar!.height);
      await expect(head.locator('h2')).toBeInViewport();
    });
  }
});

test.describe('step 39: scrolling with a modal open', () => {
  // Short window: the screen behind scrolls (as in "sticky screen headers"), and so do the
  // overview bodies.
  test.use({ viewport: { width: 1280, height: 320 } });
  const pageTop = (page: Page) =>
    page.evaluate(() => document.getElementById('scroller')!.scrollTop);

  for (const name of ['modal-groep-leerlingen', 'modal-profiel-cijferverloop']) {
    test(`${name}: the wheel over the backdrop or the dialog does not scroll the page behind`, async ({
      page,
    }) => {
      await openView(page, view(name));
      await expect(topDialog(page)).toBeVisible();
      // The screen behind is taller than the window, so it could scroll.
      const area = await page.evaluate(() => {
        const s = document.getElementById('scroller')!;
        return { content: s.scrollHeight, shown: s.clientHeight };
      });
      expect(area.content).toBeGreaterThan(area.shown);
      // Where the click that opened the dialog left the page (a lower card scrolls into view).
      const top = await pageTop(page);
      // Beside the dialog (backdrop), then over the dialog past the end of its body.
      await page.evaluate(() => {
        const w = window as unknown as { e2eWheels: number };
        w.e2eWheels = 0;
        window.addEventListener('wheel', () => (w.e2eWheels += 1), { capture: true });
      });
      await page.mouse.move(20, 200);
      await page.mouse.wheel(0, 1500);
      await page.mouse.move(640, 200);
      await page.mouse.wheel(0, 4000);
      // Both wheels reached the page, and the browser scrolled for the last one: the dialog's
      // body moved (a positive marker in place of a fixed wait, review 1.0 m61).
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { e2eWheels: number }).e2eWheels))
        .toBe(2);
      await expect
        .poll(() =>
          topDialog(page)
            .locator('.dlg-body')
            .evaluate((el) => el.scrollTop),
        )
        .toBeGreaterThan(0);
      await flushTasks(page);
      expect(await pageTop(page)).toBe(top);
      // Closed: the page scrolls again.
      await page.keyboard.press('Escape');
      await expect(page.locator('.dlg')).toHaveCount(0);
      // WebKit latches a wheel gesture to its first target (the dialog body, now removed): a
      // wheel right after closing can go nowhere. Move, and wheel again until it lands (CI
      // macOS flake, v0.39.0).
      await page.mouse.move(20, 200);
      await expect
        .poll(async () => {
          await page.mouse.wheel(0, 500);
          return pageTop(page);
        })
        .toBeGreaterThan(top);
    });
  }

  for (const name of [
    'modal-groep-leerlingen',
    'modal-overzicht-resultaten',
    'modal-po-overzicht-resultaten',
  ]) {
    test(`${name}: no row shows above the sticky table head`, async ({ page }) => {
      await openView(page, view(name));
      const body = topDialog(page).locator('.dlg-body');
      const head = body.locator('.ov-table thead');
      await expect(head).toBeVisible();
      // Scrolled to the end, the head sticks flush with the body's top edge (it stuck 20 px
      // lower, in the body's padding, and rows showed above it).
      await body.evaluate((b) => (b.scrollTop = b.scrollHeight));
      expect(await body.evaluate((b) => b.scrollTop)).toBeGreaterThan(50);
      const bodyBox = (await body.boundingBox())!;
      const headBox = (await head.boundingBox())!;
      expect(Math.round(headBox.y)).toBe(Math.round(bodyBox.y));
    });
  }
});

// Views without a primary footer action: overviews, the profile, the score tables and the
// rapport act in their body (step 42: listed, so the test no longer passes silently). Opdrachten
// genereren has the shared footer with Genereren since step 53b (decision 168). Wijzigingen bekijken
// (M5.5) has its buttons per row.
const NO_PRIMARY =
  /overzicht|profiel|^modal-(eindtermen-wijzigingen|groep-leerlingen|po-grade|po-scores|rapport|scores)$/;

for (const v of VIEWS.filter((x) => x.target === 'modal')) {
  test(`${v.name}: footer has the primary action last`, async ({ page }) => {
    await openView(page, v);
    const buttons = topDialog(page).locator('.dlg-footer > button');
    const primaries = topDialog(page).locator('.dlg-footer > .btn--primary');
    if (NO_PRIMARY.test(v.name)) {
      await expect(primaries).toHaveCount(0);
      return;
    }
    if (DELETE.test(v.name)) {
      await expect(primaries).toHaveCount(0);
      await expect(buttons.last()).toHaveClass(/btn--danger/);
      return;
    }
    await expect(primaries).toHaveCount(1);
    await expect(buttons.last()).toHaveClass(/btn--primary/);
  });
}

test('a profile opened from a group overview stacks on it; closing returns there', async ({
  page,
}) => {
  await openView(page, view('modal-groep-leerlingen'));
  const overview = topDialog(page);
  const title = await overview.locator('.dlg-title').textContent();
  await overview.locator('[data-action="open-student-from-group"]').first().click();
  await expect(page.locator('.dlg')).toHaveCount(2);
  await expect(topDialog(page).locator('[data-tab="analyse"]')).toBeVisible();
  // Vorige/Volgende replace the profile, they do not stack.
  await topDialog(page).locator('#prof-next').click();
  await expect(page.locator('.dlg')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(page.locator('.dlg')).toHaveCount(1);
  await expect(topDialog(page).locator('.dlg-title')).toHaveText(title!);
});

test.describe('form rules (spec 3.7, 3.9)', () => {
  for (const name of ['modal-toets-new', 'modal-toets-edit', 'modal-verzamelkaart']) {
    test(`${name}: labels in a row share one top`, async ({ page }) => {
      await openView(page, view(name));
      const rows = topDialog(page).locator('.form-row');
      expect(await rows.count()).toBeGreaterThan(0);
      for (let r = 0; r < (await rows.count()); r++) {
        const labels = rows.nth(r).locator(':scope > .form-group > label');
        const tops = new Set<number>();
        for (let i = 0; i < (await labels.count()); i++) {
          const box = await labels.nth(i).boundingBox();
          if (box) tops.add(Math.round(box.y));
        }
        expect([...tops].length, `row ${r}`).toBeLessThanOrEqual(1);
      }
    });
  }

  // The desktop font of Linux can be much wider than Segoe UI (CI of PR 53): Cijfers went to a next line.
  for (const name of ['modal-toets-edit', 'modal-herkansing']) {
    test(`${name}: Cijferbepaling and Cijfers stay beside each other in a wide font`, async ({
      page,
    }) => {
      await openView(page, view(name));
      await page.evaluate(() =>
        document.documentElement.style.setProperty('--font-ui', "Verdana, 'DejaVu Sans'"),
      );
      const row = topDialog(page).locator('.norm-keuze > .form-row');
      const labels = row.locator(':scope > .form-group > label');
      await expect(labels).toHaveText(['Cijferbepaling', 'Cijfers']);
      const [first, second] = [
        await labels.nth(0).boundingBox(),
        await labels.nth(1).boundingBox(),
      ];
      expect(second!.y).toBe(first!.y);
      // Every text fits in its button, and the last button in the row.
      const over = await row
        .locator('button')
        .evaluateAll((all) => all.filter((b) => b.scrollWidth > b.clientWidth).length);
      expect(over).toBe(0);
      const [rij, knop] = [
        await row.boundingBox(),
        await row.locator('button').last().boundingBox(),
      ];
      expect(knop!.x + knop!.width).toBeLessThanOrEqual(rij!.x + rij!.width + 0.5);
    });
  }

  test('the PTA tick box is 36×36 and toggles aria-pressed', async ({ page }) => {
    await openView(page, view('modal-po-new'));
    const box = page.locator('#po-pta');
    expect(await box.boundingBox()).toMatchObject({ width: 36, height: 36 });
    await expect(box).toHaveAttribute('aria-pressed', 'false');
    await expect(box).toHaveAttribute('title', /Programma van Toetsing/);
    await box.click();
    await expect(box).toHaveAttribute('aria-pressed', 'true');
    await expect(box).toHaveAttribute('data-checked', 'true');
  });
});

test.describe('review 14 fixes', () => {
  test('M2: opening moves focus into the dialog; Enter does not open a second one', async ({
    page,
  }) => {
    await openView(page, view('modal-observatie-new'));
    await expect(page.locator('.dlg')).toHaveCount(1);
    expect(await page.evaluate(() => !!document.activeElement?.closest('.dlg'))).toBe(true);
    await page.keyboard.press('Enter');
    await flushTasks(page);
    await expect(page.locator('.dlg')).toHaveCount(1);
  });

  test('M2: Tab stays inside the dialog', async ({ page }) => {
    await openView(page, view('modal-observatie-new'));
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => !!document.activeElement?.closest('.dlg'))).toBe(true);
    }
  });

  test('M3: arrow keys move between dialog tabs', async ({ page }) => {
    await openView(page, view('modal-overzicht-resultaten'));
    const tabs = topDialog(page).locator('[role="tab"]');
    await tabs.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(tabs.nth(1)).toBeFocused();
    await page.keyboard.press('End');
    await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Home');
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  });

  test('M1 + m1: a colleague change to a covered group overview waits; its notice reloads that overview', async ({
    page,
  }) => {
    await openView(page, view('screen-groepen'));
    const id = await page.locator('[data-action="open-group"]').first().getAttribute('data-id');
    await page.locator('[data-action="open-group"]').first().click();
    await topDialog(page).locator('[data-action="open-student-from-group"]').first().click();
    await expect(page.locator('.dlg')).toHaveCount(2);

    // A colleague edits the group while the profile covers the overview.
    const file = `${YEAR}/groups/${id}.json`;
    const group = await readMockJson<Record<string, unknown>>(page, file);
    // The sync logs each change right before it hands it to the modals, in the same task: once
    // logged, the covered overview has had it (review 1.0 m61: no fixed wait).
    const handled = page.waitForEvent(
      'console',
      (m) => m.text().startsWith('[sync]') && m.text().includes(file),
    );
    await withMock(page, (m, [p, d]) => m.externalWrite(p as string, d as never), [
      file,
      { ...group, docenten: [] },
    ]);
    await handled;
    await flushTasks(page);
    await expect(page.locator('#reload-notice')).toHaveCount(0);

    // Back on the overview: now the notice; Escape and the backdrop do not dismiss it.
    await page.keyboard.press('Escape');
    const notice = page.locator('#reload-notice');
    await expect(notice).toBeVisible();
    await page.mouse.click(5, 5);
    await page.keyboard.press('Escape');
    await expect(notice).toBeVisible();
    await notice.getByRole('button', { name: 'OK' }).click();
    await expect(page.locator('.dlg')).toHaveCount(1);
    await expect(
      topDialog(page).locator('[data-action="open-student-from-group"]').first(),
    ).toBeVisible();
  });
});

test('a modal without actions shows no footer', async ({ page }) => {
  // (The score modal had none until its legend and save status, step 25.)
  await openView(page, view('modal-groep-leerlingen'));
  await expect(topDialog(page).locator('.dlg-footer')).toBeHidden();
});

// Review 14 m4: the button rule's left group (spec 3.1).
test('a navigational action stays left of the spacer, the primary last on the right', async ({
  page,
}) => {
  await openView(page, view('modal-po-groepen'));
  const footer = topDialog(page).locator('.dlg-footer');
  const back = footer.locator('> [data-align="start"]');
  await expect(back).toHaveCount(1);
  await expect(footer.locator('> :first-child')).toHaveAttribute('data-align', 'start');
  await expect(footer.locator('> .dlg-footer-spacer')).toHaveCount(1);
  const backRight = (await back.boundingBox())!;
  for (const b of await footer.locator('> button:not([data-align="start"])').all())
    expect((await b.boundingBox())!.x).toBeGreaterThan(backRight.x + backRight.width);
  await expect(footer.locator('> button').last()).toHaveClass(/btn--primary/);
});

// Review 14 m4 / quirk U12: closing a dialog destroys its CustomSelects, so their document
// listeners do not pile up per open. Since step 44 a CustomSelect listens only while its list is
// open; the test opens the list, so a select left open when the dialog closes is covered too.
test('U12: opening and closing a dialog with a dropdown leaves no document listeners', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const live = new Map<string, Set<unknown>>();
    const add = Document.prototype.addEventListener;
    const remove = Document.prototype.removeEventListener;
    type Args = [string, EventListenerOrEventListenerObject, unknown?];
    Document.prototype.addEventListener = function (this: Document, ...[type, l, o]: Args) {
      if (!live.has(type)) live.set(type, new Set());
      live.get(type)!.add(l);
      return add.call(this, type, l, o as AddEventListenerOptions);
    };
    Document.prototype.removeEventListener = function (this: Document, ...[type, l, o]: Args) {
      live.get(type)?.delete(l);
      return remove.call(this, type, l, o as EventListenerOptions);
    };
    (window as unknown as { __docListeners: () => number }).__docListeners = () =>
      (live.get('click')?.size ?? 0) + (live.get('keydown')?.size ?? 0);
  });
  await openView(page, view('screen-toetsen'));
  const count = () =>
    page.evaluate(() => (window as unknown as { __docListeners: () => number }).__docListeners());
  const openAndClose = async (): Promise<number> => {
    await page.locator('#btn-add-po').click();
    await page.locator('#po-rubric-host .csel-trigger').click();
    await expect(page.locator('#po-rubric-host')).toHaveClass(/csel--open/);
    const open = await count();
    await page.keyboard.press('Escape'); // closes the list
    await expect(page.locator('#po-rubric-host')).not.toHaveClass(/csel--open/);
    await page.keyboard.press('Escape'); // closes the dialog
    await expect(page.locator('.dlg')).toHaveCount(0);
    return open;
  };
  await openAndClose();
  const closed = await count();
  for (let i = 0; i < 3; i++) {
    // The list's listeners are there while it is open (else this test sees nothing).
    expect(await openAndClose()).toBeGreaterThan(closed);
    expect(await count()).toBe(closed);
  }
});

test('dev theme menu: Escape closes the menu, not a confirm under it (review 13 n8)', async ({
  page,
}) => {
  await openView(page, view('modal-observatie-edit'));
  await page.locator('.dlg').first().locator('textarea').first().fill('Gewijzigde uitleg');
  await page.keyboard.press('Escape');
  const ask = page.locator('.dlg--confirm');
  await expect(ask).toBeVisible();
  // The confirm keeps its keys to itself; the menu listens in the capture phase.
  const menu = page.locator('.dev-look');
  await page.keyboard.press('Control+Alt+t');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(ask).toBeVisible();
});
