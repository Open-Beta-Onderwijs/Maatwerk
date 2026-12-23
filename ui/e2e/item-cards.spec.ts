// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 34a: Observaties and Opdrachten as cards (F-28, spec 4.16, 4.17): the count follows the
// filters, the ⋮ actions, and a click on an Observatie card opens Observatie bewerken.

import { expect, test } from '@playwright/test';
import {
  cardMenu,
  filterOption,
  login,
  readMockJson,
  seedFiles,
  watchErrors,
  withMock,
} from './helpers';

const count = (page: import('@playwright/test').Page, row: string) =>
  page.locator(`#filter-row-${row} .filter-count`);

test('Observaties: cards, the count follows the filter, a click opens the edit modal', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await login(page);
  await page.locator('.nav-btn[data-screen="observaties"]').click();
  const cards = page.locator('#obs-list .icard');
  const all = await cards.count();
  expect(all).toBeGreaterThan(4);
  await expect(count(page, 'observaties')).toHaveText(`${all} observaties`);

  await filterOption(page, 'toetstype', 'PO').check();
  await expect(cards).toHaveCount(4);
  await expect(count(page, 'observaties')).toHaveText('4 observaties');
  await expect(page.getByRole('button', { name: 'Filter Alleen PO verwijderen' })).toBeVisible();
  await filterOption(page, 'toetstype', 'Alle toetstypes').check();
  await expect(cards).toHaveCount(all);

  // Every card has six jaarlaag boxes and says where it is used.
  await expect(cards.first().locator('.icard-jl')).toHaveCount(6);
  await expect(cards.first().locator('.icard-use').first()).toHaveText(
    /^(\d+ toetsen?|geen toetsen|nog niet gebruikt)$/,
  );

  // A click on the card body (not the title) opens Observatie bewerken.
  const naam = (await cards.first().locator('.icard-title').textContent())!.trim();
  await cards.first().locator('.icard-desc').click();
  await expect(page.locator('.dlg.modal-obs-edit')).toBeVisible();
  await expect(page.locator('#f-onam')).toHaveValue(naam);
  await page.keyboard.press('Escape');
  await expect(page.locator('.dlg.modal-obs-edit')).toHaveCount(0);

  // ⋮ Bewerken opens it too.
  await cardMenu(cards.first(), 'Bewerken');
  await expect(page.locator('#f-onam')).toHaveValue(naam);
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
});

test('Observaties: an unused observatie is deleted from its ⋮ menu after a confirm', async ({
  page,
}) => {
  // Decision 219: a teacher deletes only an observatie of the own vak alone; the fixtures' unused
  // nat observatie is shared with schk, so this one is nat's alone.
  await seedFiles(page, {
    'observaties/obs-e2e-alleen-nat.json': {
      id: 'obs-e2e-alleen-nat',
      naam: 'Alleen nat',
      icon: '',
      uitleg: '',
      leeradvies: '',
      schoolsoort: ['Havo', 'Vwo'],
      subjects: ['1023'],
      jaarlagen: [],
      toetstypes: ['toets'],
    },
  });
  await login(page);
  await page.locator('.nav-btn[data-screen="observaties"]').click();
  const unused = page.locator('#obs-list .icard', { hasText: 'nog niet gebruikt' });
  const before = await page.locator('#obs-list .icard').count();
  // "nog niet gebruikt" means no test of this year and no opdracht; another year or a rubric may
  // still hold it, so pick the first one whose Verwijderen is enabled.
  const n = await unused.count();
  let deleted = false;
  for (let i = 0; i < n && !deleted; i++) {
    // Scrolled first: the menu closes on a scroll, and a card below the fold (two columns beside
    // the filter sidebar) would scroll in the same click.
    await unused.nth(i).scrollIntoViewIfNeeded();
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
    );
    await unused.nth(i).getByRole('button', { name: 'Meer acties' }).click();
    const item = page.getByRole('menuitem', { name: 'Verwijderen' });
    if ((await item.getAttribute('aria-disabled')) === 'true') {
      await page.keyboard.press('Escape');
      continue;
    }
    await item.click();
    await page.locator('.dlg--confirm').getByRole('button', { name: 'Verwijderen' }).click();
    deleted = true;
  }
  expect(deleted).toBe(true);
  await expect(page.locator('#obs-list .icard')).toHaveCount(before - 1);
  await expect(count(page, 'observaties')).toHaveText(`${before - 1} observaties`);
});

test('Opdrachten: cards with the ⋮ actions; Kopiëren adds a card', async ({ page }) => {
  const errors = watchErrors(page);
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  const cards = page.locator('#opdracht-list .icard');
  const all = await cards.count();
  expect(all).toBeGreaterThan(1);
  await expect(count(page, 'opdrachten')).toHaveText(`${all} opdrachten`);

  await cards.first().getByRole('button', { name: 'Meer acties' }).click();
  await expect(page.getByRole('menuitem')).toHaveText([
    'Openen in de editor',
    'Bewerken',
    'Kopiëren',
    'Afdrukken',
    /^Versie toevoegen/, // step 52
    'Verwijderen',
  ]);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);

  await cardMenu(cards.first(), 'Kopiëren');
  await expect(cards).toHaveCount(all + 1);
  await expect(count(page, 'opdrachten')).toHaveText(`${all + 1} opdrachten`);

  await cardMenu(cards.first(), 'Openen in de editor');
  await expect(page.frameLocator('#editor-frame').locator('.cm-content')).toBeVisible();
  expect(errors).toEqual([]);
});

// Review 34 m6: the Opdrachten count follows the schoolsoort filter; the empty state closes an
// open preview.
test('Opdrachten: the count follows the schoolsoort filter; no match closes the preview', async ({
  page,
}) => {
  await page.goto('/');
  const opdrachten = await withMock(
    page,
    async (m) => (await m.readOpdrachten()) as { id: string }[],
  );
  // One opdracht for Vwo, the others for Havo.
  const files: Record<string, unknown> = {};
  opdrachten.forEach((o, i) => {
    files[`opdrachten/${o.id}/opdracht.json`] = { ...o, schoolsoort: [i === 0 ? 'Vwo' : 'Havo'] };
  });
  await seedFiles(page, files);
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  const cards = page.locator('#opdracht-list .icard');
  const all = opdrachten.length;
  await expect(cards).toHaveCount(all);
  await expect(count(page, 'opdrachten')).toHaveText(`${all} opdrachten`);
  await filterOption(page, 'schoolsoort', 'Havo').uncheck();
  await expect(cards).toHaveCount(1);
  await expect(count(page, 'opdrachten')).toHaveText(`1 opdrachten van ${all}`);
  await expect(cards.first()).toHaveAttribute('data-opd-card', opdrachten[0]!.id);

  // A preview open (the sidebar folds into "Filters (n)"), then no opdracht matches: the empty
  // state, and the preview closes.
  await cards.first().locator('.icard-desc').click();
  const panel = page.getByRole('region', { name: 'Voorbeeld van de opdracht' });
  await expect(panel).toBeVisible();
  await expect(page.locator('#filter-sidebar')).toBeHidden();
  await page.locator('#btn-filters').click();
  await filterOption(page, 'schoolsoort', 'Vwo').uncheck();
  await expect(page.locator('#opdracht-list')).toContainText(
    'Geen opdrachten bij deze filters. Wis filters',
  );
  await expect(count(page, 'opdrachten')).toHaveText(`0 opdrachten van ${all}`);
  await expect(panel).toHaveCount(0);
  // The preview closed: the sidebar is back, the drawer gone.
  await expect(page.getByRole('dialog', { name: 'Filters' })).toHaveCount(0);
  await expect(page.locator('#filter-sidebar')).toBeVisible();
  // The "Wis filters" link in the empty state (spec 2.4).
  await page.locator('#opdracht-list').getByRole('button', { name: 'Wis filters' }).click();
  await expect(cards).toHaveCount(all);
  await expect(count(page, 'opdrachten')).toHaveText(`${all} opdrachten`);
});

// Step 34b: the preview panel (spec 4.17, board 58).
test.describe('Opdracht preview', () => {
  type Call = [string, ...unknown[]];
  const renders = (page: import('@playwright/test').Page) =>
    withMock(page, (m) =>
      (m.calls as Call[]).filter((c) => c[0] === 'renderAssignmentSvg').map((c) => c[1]),
    );

  test('open, switch, close; pages rendered once per opdracht', async ({ page }) => {
    const errors = watchErrors(page);
    await login(page);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    const cards = page.locator('#opdracht-list .icard');
    const panel = page.getByRole('region', { name: 'Voorbeeld van de opdracht' });
    const first = cards.nth(0);
    const second = cards.nth(1);
    const id1 = (await first.getAttribute('data-opd-card'))!;
    const id2 = (await second.getAttribute('data-opd-card'))!;
    const naam1 = (await first.locator('.icard-title').textContent())!.trim();

    await first.locator('.icard-desc').click();
    await expect(panel).toBeVisible();
    await expect(panel.locator('.opd-preview-name')).toHaveText(naam1);
    await expect(panel.locator('img.opd-page')).toHaveCount(1);
    await expect(panel.locator('.opd-preview-page')).toHaveText('Pagina 1 van 1');
    await expect(panel.locator('.opd-preview-meta')).toHaveText(/ · 1 pagina$/);
    await expect(first).toHaveClass(/icard--selected/);
    await expect(first.locator('.icard-title')).toHaveAttribute('aria-expanded', 'true');
    // The cards move to two columns in the left half.
    await expect
      .poll(async () => (await second.boundingBox())!.x - (await first.boundingBox())!.x)
      .toBeLessThan(((await page.locator('#opdracht-list').boundingBox())!.width / 2) * 0.6);

    // Another card switches the preview in place; back to the first uses the cache.
    await second.locator('.icard-title').click();
    await expect(panel.locator('.opd-preview-name')).not.toHaveText(naam1);
    await expect(second).toHaveClass(/icard--selected/);
    await expect(first).not.toHaveClass(/icard--selected/);
    await first.locator('.icard-desc').click();
    await expect(panel.locator('img.opd-page')).toHaveCount(1);
    expect(await renders(page)).toEqual([id1, id2]);

    // The same card again closes it; so do Escape and ✕.
    await first.locator('.icard-desc').click();
    await expect(panel).toHaveCount(0);
    await first.locator('.icard-desc').click();
    await expect(panel).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await first.locator('.icard-desc').click();
    await panel.getByRole('button', { name: 'Voorbeeld sluiten' }).click();
    await expect(panel).toHaveCount(0);
    await expect(first).not.toHaveClass(/icard--selected/);
    expect(errors).toEqual([]);
  });

  // Review 34 m6 (spec 4.17, last line): with reduced motion the panel goes at once, without it
  // the close animation keeps it a moment. Click and look in one synchronous step.
  for (const reduce of [false, true]) {
    test(`closing ${reduce ? 'with' : 'without'} reduced motion`, async ({ page }) => {
      if (reduce) await page.emulateMedia({ reducedMotion: 'reduce' });
      await login(page);
      await page.locator('.nav-btn[data-screen="opdrachten"]').click();
      const card = page.locator('#opdracht-list .icard').first();
      await card.locator('.icard-desc').click();
      await expect(page.getByRole('region', { name: 'Voorbeeld van de opdracht' })).toBeVisible();
      const stillThere = await card.locator('.icard-desc').evaluate((desc) => {
        (desc as HTMLElement).click();
        return document.querySelector('[aria-label^="Voorbeeld van de opdracht"]') !== null;
      });
      expect(stillThere).toBe(!reduce);
      await expect(page.getByRole('region', { name: 'Voorbeeld van de opdracht' })).toHaveCount(0);
    });
  }

  // Review 34 m6: another card clicked while the panel is closing opens that one.
  test('switching while the close animation runs opens the other opdracht', async ({ page }) => {
    const errors = watchErrors(page);
    // A fake clock: the 350 ms close timer runs when the test says, not on a slow runner's time.
    await page.clock.install();
    await login(page);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    const cards = page.locator('#opdracht-list .icard');
    const panel = page.getByRole('region', { name: 'Voorbeeld van de opdracht' });
    await cards.nth(0).locator('.icard-desc').click();
    await expect(panel).toBeVisible();
    const naam2 = (await cards.nth(1).locator('.icard-title').textContent())!.trim();
    // Close the first and pick the second in one go, well inside the 350 ms close.
    await page.locator('#opdracht-list').evaluate((list) => {
      const descs = list.querySelectorAll<HTMLElement>('.icard .icard-desc');
      descs[0]!.click();
      descs[1]!.click();
    });
    await expect(panel.locator('.opd-preview-name')).toHaveText(naam2);
    await expect(cards.nth(1)).toHaveClass(/icard--selected/);
    await expect(cards.nth(0)).not.toHaveClass(/icard--selected/);
    // It stays: the first close's timer, past its 350 ms, does not remove it afterwards.
    await page.clock.runFor(400);
    await expect(panel).toBeVisible();
    await expect(page.locator('.icard--selected')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('a re-render keeps the panel, its scroll and focus; the keyboard opens into it (review 34 m2, m4)', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await login(page);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    const cards = page.locator('#opdracht-list .icard');
    const panel = page.getByRole('region', { name: 'Voorbeeld van de opdracht' });
    // Keyboard: Enter on the card's title opens the preview and moves the focus to its ✕.
    await cards.nth(0).locator('.icard-title').focus();
    await page.keyboard.press('Enter');
    await expect(panel).toBeVisible();
    const close = panel.locator('[data-preview="close"]');
    await expect(close).toBeFocused();
    const naam = (await cards.nth(0).locator('.icard-title').textContent())!.trim();
    await expect(panel).toHaveAccessibleName(`Voorbeeld van de opdracht: ${naam}`);

    // A re-render of the list (a colleague's change does the same) keeps the very panel.
    await expect(panel.locator('.opd-page').first()).toBeVisible();
    await panel.locator('.opd-preview-body').evaluate((b) => {
      b.style.height = '120px'; // room to scroll, whatever the page size
      b.scrollTop = 40;
      (b as HTMLElement & { marker?: number }).marker = 1;
    });
    // A colleague renames another opdracht: the list is drawn again.
    const otherId = (await cards.nth(1).getAttribute('data-opd-card'))!;
    const file = `opdrachten/${otherId}/opdracht.json`;
    const other = await readMockJson<Record<string, unknown>>(page, file);
    await withMock(page, (m, [p, d]) => m.externalWrite(p as string, d as never), [
      file,
      { ...other, naam: 'Hernoemd door een collega' },
    ] as const);
    await expect(page.locator('#opdracht-list')).toContainText('Hernoemd door een collega');
    await expect(page.locator('.icard--selected')).toHaveCount(1);
    const kept = await panel
      .locator('.opd-preview-body')
      .evaluate((b) => [(b as HTMLElement & { marker?: number }).marker, b.scrollTop]);
    expect(kept).toEqual([1, 40]);
    await expect(close).toBeFocused();
    expect(errors).toEqual([]);
  });

  test('Kopiëren keeps the preview open; Openen in editor opens the editor', async ({ page }) => {
    const errors = watchErrors(page);
    await login(page);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    const cards = page.locator('#opdracht-list .icard');
    const all = await cards.count();
    const panel = page.getByRole('region', { name: 'Voorbeeld van de opdracht' });
    await cards.first().locator('.icard-desc').click();
    const naam = (await panel.locator('.opd-preview-name').textContent())!;
    await panel.getByRole('button', { name: 'Kopiëren' }).click();
    await expect(cards).toHaveCount(all + 1);
    await expect(panel.locator('.opd-preview-name')).toHaveText(naam);
    await expect(page.locator('.icard--selected')).toHaveCount(1);
    await panel.getByRole('button', { name: 'Openen in editor' }).click();
    await expect(page.frameLocator('#editor-frame').locator('.cm-content')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('a render error shows its message in the panel', async ({ page }) => {
    await login(page);
    await withMock(page, (m) => {
      // As the backend: a failed compile rejects with code `typst` and Typst's text.
      (m as unknown as Record<string, unknown>).renderAssignmentSvg = async () => {
        throw Object.assign(new Error('opdracht.typ:3: unknown variable: foo'), { code: 'typst' });
      };
    });
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    await page.locator('#opdracht-list .icard').first().locator('.icard-desc').click();
    await expect(page.getByRole('alert')).toContainText('unknown variable: foo');
  });
  test('an editor session renders the preview again; Escape in ⋮ keeps it open', async ({
    page,
  }) => {
    const errors = watchErrors(page);
    await login(page);
    await page.locator('.nav-btn[data-screen="opdrachten"]').click();
    const first = page.locator('#opdracht-list .icard').first();
    const id = (await first.getAttribute('data-opd-card'))!;
    const panel = page.getByRole('region', { name: 'Voorbeeld van de opdracht' });
    await first.locator('.icard-desc').click();
    await expect(panel.locator('img.opd-page')).toHaveCount(1);

    // Escape closes the ⋮ menu only (review 34 m1).
    await first.getByRole('button', { name: 'Meer acties' }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(panel).toBeVisible();

    // Bewerken › "Inhoud bewerken in de editor", then back: the pages are rendered again (M1).
    await cardMenu(first, 'Bewerken');
    await page.getByRole('button', { name: 'Inhoud bewerken in de editor' }).click();
    const frame = page.frameLocator('#editor-frame');
    await expect(frame.locator('.cm-content')).toBeVisible();
    await frame.getByRole('button', { name: 'Terug naar opdrachten' }).click();
    await expect(page.locator('#editor-frame')).toBeHidden();
    // The preview stayed open behind the editor and shows the pages again.
    await expect(panel.locator('img.opd-page')).toHaveCount(1);
    await expect.poll(async () => (await renders(page)).filter((x) => x === id).length).toBe(2);
    expect(errors).toEqual([]);
  });
});

test('Observaties: a test in another year or a rubric of another vak blocks the delete (review 21 m6)', async ({
  page,
}) => {
  await page.goto('/');
  const rubric = await readMockJson<
    Record<string, unknown> & { categories: Record<string, unknown>[] }
  >(page, 'rubrics/rubric-onderzoek.json');
  const obs = (id: string, naam: string, toetstypes: string[]) => ({
    id,
    naam,
    icon: '🧪',
    uitleg: '',
    leeradvies: '',
    schoolsoort: [],
    subjects: ['1023', '1018'],
    jaarlagen: [],
    toetstypes,
    _meta: { rev: 1 },
  });
  await seedFiles(page, {
    'observaties/obs-m6-toets.json': obs('obs-m6-toets', 'M6 oude toets', ['toets']),
    'observaties/obs-m6-rubric.json': obs('obs-m6-rubric', 'M6 rubric biologie', ['po']),
    // Only a test of 2023-2024 uses the first; only a biologie rubric the second.
    '2023-2024/exams/oud.json': {
      id: 'oud',
      title: 'Oude toets',
      subject: 'nat',
      vakken: ['1023'],
      jaarlaag: '3',
      questions: [],
      obs_ids: ['obs-m6-toets'],
      _meta: { rev: 1 },
    },
    'rubrics/rubric-bio.json': {
      ...rubric,
      id: 'rubric-bio',
      subject: 'bio',
      categories: rubric.categories.map((c, i) =>
        i === 0 ? { ...c, obs_ids: ['obs-m6-rubric'] } : c,
      ),
    },
  });
  await login(page);
  await page.locator('.nav-btn[data-screen="observaties"]').click();
  for (const naam of ['M6 oude toets', 'M6 rubric biologie']) {
    const card = page.locator('#obs-list .icard', { hasText: naam });
    await card.getByRole('button', { name: 'Meer acties' }).click();
    await expect(page.getByRole('menuitem', { name: 'Verwijderen' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await page.keyboard.press('Escape');
  }
});

test('a ⋮ menu by keyboard: the first item has the focus, arrows move it, Escape returns (review 34 n7)', async ({
  page,
}) => {
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  const btn = page
    .locator('#opdracht-list .icard')
    .first()
    .getByRole('button', { name: 'Meer acties' });
  await btn.focus();
  await page.keyboard.press('Enter');
  const items = page.getByRole('menuitem');
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(items.nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(items.last()).toBeFocused();
  await page.keyboard.press('ArrowDown'); // wraps
  await expect(items.first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(items).toHaveCount(0);
  await expect(btn).toBeFocused();
});

// M3 decision 89: the vakken that do not fit are counted, never cut off unseen.
test('Opdrachten: a long list of vakken ends in a count, at every width', async ({ page }) => {
  await seedFiles(page, {
    'opdrachten/opd-e2e-vakken/opdracht.json': {
      id: 'opd-e2e-vakken',
      naam: 'Vaardigheden voor alle vakken',
      schoolsoort: ['Havo', 'Vwo'],
      vakken: ['1018', '1023', '1028', 'x-wisob', '1024', '1025', '1026', '1027'],
      jaarlagen: [4],
      observaties: [],
    },
  });
  await page.setViewportSize({ width: 900, height: 800 });
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  const line = page.locator('[data-opd-card="opd-e2e-vakken"] .icard-meta');
  const names =
    'Biologie, Natuurkunde, Scheikunde, Wiskunde onderbouw, Wiskunde A, Wiskunde B, Wiskunde C, Wiskunde D';
  const full = `Havo, Vwo · ${names}`;

  /**
   * How many names show, once the line is right: with the count they make eight, no name is cut
   * off and the count is inside the card. Read in one go: the cards move when the preview opens.
   */
  const shown = async (): Promise<number> => {
    let n = 0;
    await expect
      .poll(async () => {
        const got = await line.evaluate((el) => {
          const names = el.querySelector('.icard-meta-names');
          const rest = el.querySelector('.icard-meta-rest');
          if (!names || !rest) return null;
          const inside = rest.getBoundingClientRect().right <= el.getBoundingClientRect().right;
          return {
            text: names.textContent ?? '',
            rest: rest.textContent ?? '',
            whole: names.scrollWidth <= names.clientWidth && inside,
          };
        });
        if (!got || !/^\+\d+( vakken)?$/.test(got.rest)) return 'no count';
        n = got.text.split(' · ')[1]?.split(', ').length ?? 0;
        const right = n + parseInt(got.rest.slice(1), 10) === 8 && full.startsWith(got.text);
        return right && got.whole ? 'right' : JSON.stringify(got);
      })
      .toBe('right');
    return n;
  };
  const narrow = await shown();
  // The full list: the tooltip, and the only text for a screen reader.
  await expect(line).toHaveAttribute('title', full);
  await expect(page.locator('[data-opd-card="opd-e2e-vakken"]')).toMatchAriaSnapshot(
    `- article:\n  - text: ${full}`,
  );

  await page.setViewportSize({ width: 1600, height: 800 });
  await expect.poll(shown).toBeGreaterThan(narrow);
  // Beside the open preview the cards are narrower: it follows.
  await page.locator('[data-opd-card="opd-e2e-vakken"] .icard-title').click();
  await expect(page.locator('#opd-preview')).toBeVisible();
  await shown();

  // An opdracht whose vakken fit keeps its plain line.
  await expect(page.locator('#opdracht-list .icard-meta-rest')).toHaveCount(1);
});
