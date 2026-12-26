// SPDX-License-Identifier: AGPL-3.0-or-later

// Onderwerpen on an opdracht (step M5.8; M5 decisions 38, 50, 53, 117): the field in Opdracht
// bewerken and what a save keeps, "Versie toevoegen", the chips on the cards and the filters
// Onderwerp and Periode.

import { expect, test, type Page } from '@playwright/test';
import type { Opdracht } from '../src/domain/types';
import {
  cardMenu,
  filterAll,
  filterGroup,
  filterOption,
  flushTasks,
  readMockJson,
  watchErrors,
  withMock,
} from './helpers';
import {
  HAVO_LIJST,
  OPDRACHT,
  OPDRACHT_2,
  OPDRACHT_3,
  opdrachtBestand,
  openOpdrachten,
  seedOpdrachten,
} from './onderwerpen-seed';

const kaart = (page: Page, id = OPDRACHT) => page.locator(`[data-opd-card="${id}"]`);
const lees = (page: Page, id = OPDRACHT) => readMockJson<Opdracht>(page, opdrachtBestand(id));
const kiezer = (page: Page) => page.getByRole('dialog', { name: 'Onderwerp kiezen', exact: true });
const plus = (page: Page) => page.getByRole('button', { name: '+ Onderwerp', exact: true });
const chips = (page: Page) =>
  page.getByRole('list', { name: 'Gekozen onderwerpen' }).getByRole('listitem');
const vak = (page: Page, name: RegExp) => kiezer(page).getByRole('checkbox', { name }).first();
const bewerk = (page: Page, id = OPDRACHT) => cardMenu(kaart(page, id), 'Bewerken');
/** A colleague saves the opdracht. */
async function collega(page: Page, over: Partial<Opdracht>): Promise<void> {
  const was = await lees(page);
  const nieuw = { ...was, ...over, _meta: { ...was._meta, rev: (was._meta?.rev ?? 0) + 1 } };
  await withMock(page, (m, [rel, o]) => m.externalWrite(rel as string, o as never), [
    opdrachtBestand(),
    nieuw,
  ] as const);
}
async function save(page: Page): Promise<void> {
  await page.locator('#f-opsave').click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
}

test('a save of something else keeps every onderwerp, also of another sectie and unknown', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const ids = ['ow-h1', 'ow-v1', 'ow-bio', 'ow-weg'];
  await seedOpdrachten(page, { [OPDRACHT]: { vakken: ['1023', '1018'], onderwerpen: ids } });
  await openOpdrachten(page);
  await bewerk(page);
  await page.locator('#f-opbes').fill('Andere tekst');
  await save(page);
  expect(await lees(page)).toMatchObject({ beschrijving: 'Andere tekst', onderwerpen: ids });
  expect(errors).toEqual([]);
});

test('an onderwerp that a colleague links while the window is open stays: the window loads again', async ({
  page,
}) => {
  await seedOpdrachten(page, { [OPDRACHT]: { vakken: ['1023', '1018'], onderwerpen: ['ow-h1'] } });
  await openOpdrachten(page);
  await bewerk(page);
  await page.locator('#f-opbes').fill('Mijn tekst');
  await collega(page, { onderwerpen: ['ow-h1', 'ow-bio'] });
  await expect(page.getByText(/^Deze opdracht is gewijzigd door /)).toBeVisible();
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(chips(page)).toHaveText(['C1 Eenparige beweging✕', 'Osmose']);
  await page.locator('#f-opbes').fill('Mijn tekst');
  await save(page);
  expect(await lees(page)).toMatchObject({
    beschrijving: 'Mijn tekst',
    onderwerpen: ['ow-h1', 'ow-bio'],
  });
});

test('a change that comes in while a question is open refuses the save', async ({ page }) => {
  await seedOpdrachten(page, { [OPDRACHT]: { vakken: ['1023', '1018'] } }, { versie: '1.3.0' });
  await openOpdrachten(page);
  await bewerk(page);
  await plus(page).click();
  await vak(page, /Eenparige/).check();
  await page.keyboard.press('Escape');
  await page.locator('#f-opsave').click();
  const door = page.getByRole('button', { name: 'Toch opslaan' });
  await expect(door).toBeVisible();
  await collega(page, { onderwerpen: ['ow-bio'] });
  await expect(page.getByText(/^Deze opdracht is gewijzigd door /)).toBeVisible();
  // The answer to the question of the old window still comes: the notice only covers it.
  await door.evaluate((b: HTMLElement) => b.click());
  await expect(page.locator('.toast').last()).toContainText('gewijzigd');
  expect((await lees(page)).onderwerpen).toEqual(['ow-bio']);
});

test('an opdracht that a colleague removes while a question is open does not come back', async ({
  page,
}) => {
  await seedOpdrachten(page, {}, { versie: '1.3.0' });
  await openOpdrachten(page);
  await bewerk(page);
  await plus(page).click();
  await vak(page, /Eenparige/).check();
  await page.keyboard.press('Escape');
  await page.locator('#f-opsave').click();
  const door = page.getByRole('button', { name: 'Toch opslaan' });
  await expect(door).toBeVisible();
  await withMock(page, (m, rel) => m.externalDelete(rel), opdrachtBestand());
  await expect(page.getByText('Deze opdracht is verwijderd door een collega.')).toBeVisible();
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await door.click();
  await expect(door).toHaveCount(0);
  await flushTasks(page);
  expect(await lees(page)).toBeNull();
});

test('what is of another sectie, or may be, has no ✕; the own ones have', async ({ page }) => {
  const errors = watchErrors(page);
  await seedOpdrachten(page, {
    [OPDRACHT]: {
      vakken: ['1023', '1018'],
      onderwerpen: ['ow-bio', 'ow-h1', 'ow-v1', 'ow-weg', 'ow-h6'],
    },
  });
  await openOpdrachten(page);
  await bewerk(page);
  await expect(chips(page)).toHaveText([
    'Osmose',
    'C1 Eenparige beweging✕',
    'Onbekend onderwerp',
    'C1 Luchtwrijving (verwijderd uit de lijst)✕',
  ]);
  await expect(chips(page).first()).toHaveAttribute('title', /van een andere sectie/);
  // Taking the vak of the other sectie away does not make its onderwerp ours.
  await page.locator('#op-vak-group [data-vak="1018"]').click();
  await expect(chips(page).first()).toHaveText('Osmose');
  await expect(chips(page).nth(2)).toHaveText('Onbekend onderwerp');
  await page.getByRole('button', { name: 'Eenparige beweging loskoppelen' }).click();
  await expect(
    page.getByRole('button', { name: 'Luchtwrijving loskoppelen', exact: true }),
  ).toBeFocused();
  await save(page);
  expect((await lees(page)).onderwerpen).toEqual(['ow-bio', 'ow-weg', 'ow-h6']);
  expect(errors).toEqual([]);
});

test('of the own sectie alone an unknown one can go; the last one takes the field with it', async ({
  page,
}) => {
  await seedOpdrachten(page, { [OPDRACHT]: { onderwerpen: ['ow-weg'] } });
  await openOpdrachten(page);
  await bewerk(page);
  await page.getByRole('button', { name: 'Onbekend onderwerp loskoppelen' }).click();
  await expect(plus(page)).toBeFocused();
  await save(page);
  expect(await lees(page)).not.toHaveProperty('onderwerpen');
});

test('a new opdracht: the picker follows schoolsoort and jaarlagen, and links both lists', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await seedOpdrachten(page);
  await openOpdrachten(page);
  await page.locator('#btn-add-opdracht').click();
  await page.locator('#f-opnam').fill('Remmen');
  // Nothing chosen yet: every klas and schoolsoort.
  await plus(page).click();
  const eerst = kiezer(page).getByRole('group').first();
  await expect(eerst).toHaveAccessibleName('In de leerlijn: alle klassen');
  await expect(kiezer(page).getByText('vwo', { exact: true }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(plus(page)).toBeFocused();

  await page.locator('#op-jl-group [data-jl="3"]').click();
  await page.locator('#op-jl-group [data-jl="4"]').click();
  await page.locator('#op-ss-group [data-ss="Havo"]').click();
  await plus(page).click();
  await expect(eerst).toHaveAccessibleName('In de leerlijn: klas 3 en 4');
  await expect(kiezer(page).getByText('Cirkelbaan van een satelliet')).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.locator('#op-ss-group [data-ss="Vwo"]').click();
  await plus(page).click();
  await vak(page, /Wetten van Newton/).check();
  await vak(page, /^Heel subdomein C2/).check();
  await page.keyboard.press('Escape');
  await expect(chips(page)).toHaveText(['C1 Wetten van Newton✕', /^heel C2 .+✕$/]);
  await save(page);
  const all = await page.evaluate(async () => {
    const m = (window as unknown as { __maatwerkMock: { readOpdrachten(): Promise<unknown> } })
      .__maatwerkMock;
    return (await m.readOpdrachten()) as { naam: string; onderwerpen?: string[] }[];
  });
  const ids = all.find((o) => o.naam === 'Remmen')!.onderwerpen!;
  expect(ids.slice(0, 2)).toEqual(['ow-h2', 'ow-v2']);
  expect(ids).toHaveLength(3);
  expect(errors).toEqual([]);
});

test('only a changed onderwerp asks before the window closes', async ({ page }) => {
  await seedOpdrachten(page, { [OPDRACHT]: { onderwerpen: ['ow-h2', 'ow-v2'] } });
  await openOpdrachten(page);
  await bewerk(page);
  // The names, and their ✕, come after the window opened: that is no change.
  await expect(chips(page)).toHaveText(['C1 Wetten van Newton✕']);
  await page.keyboard.press('Escape');
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  await bewerk(page);
  await plus(page).click();
  await vak(page, /Eenparige/).check();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Onopgeslagen wijzigingen' })).toBeVisible();
});

test('the first opdracht with onderwerpen asks about 1.5; Annuleren saves nothing', async ({
  page,
}) => {
  await seedOpdrachten(page, {}, { versie: '1.3.0' });
  await openOpdrachten(page);
  await bewerk(page);
  await plus(page).click();
  await vak(page, /Eenparige/).check();
  await page.keyboard.press('Escape');
  await page.locator('#f-opsave').click();
  const vraag = page.getByRole('alertdialog').or(page.getByRole('dialog')).last();
  await expect(vraag).toContainText('Heeft iedereen Maatwerk 1.5?');
  await expect(vraag).toContainText('Deze opdracht heeft onderwerpen.');
  await vraag.getByRole('button', { name: 'Annuleren' }).click();
  await expect(chips(page)).toHaveCount(1);
  expect(await lees(page)).not.toHaveProperty('onderwerpen');
  await page.locator('#f-opsave').click();
  await vraag.getByRole('button', { name: 'Toch opslaan' }).click();
  await expect(page.locator('.dlg-backdrop')).toBeHidden();
  expect((await lees(page)).onderwerpen).toEqual(['ow-h1', 'ow-v1']);
});

test('Versie toevoegen takes the onderwerpen along', async ({ page }) => {
  const ids = ['ow-h2', 'ow-v2', 'ow-weg'];
  await seedOpdrachten(page, { [OPDRACHT]: { onderwerpen: ids } });
  await openOpdrachten(page);
  await kaart(page).getByRole('button', { name: 'Meer acties' }).click();
  await page.getByRole('menuitem', { name: /Versie toevoegen/ }).click();
  await expect(page.locator('.toast').last()).toContainText('Versie B toegevoegd.');
  const versies = await page.evaluate(async () => {
    const m = (window as unknown as { __maatwerkMock: { readOpdrachten(): Promise<unknown> } })
      .__maatwerkMock;
    return ((await m.readOpdrachten()) as { versieGroep?: string; onderwerpen?: string[] }[])
      .filter((o) => o.versieGroep)
      .map((o) => o.onderwerpen);
  });
  expect(versies).toEqual([ids, ids]);
});

const opKaart = (page: Page, id = OPDRACHT) =>
  kaart(page, id).getByRole('list', { name: 'Onderwerpen' }).getByRole('listitem');
const lijst = (page: Page) => page.locator('#opdracht-list .igrid > .icard');
const alleen = async (page: Page, groep: string, optie: string) => {
  await filterAll(page, groep, 'Niets').click();
  await filterOption(page, groep, optie).check();
};
/** Osmose is of biologie, the second opdracht of klas 3 and 4, the third has a whole subdomein. */
const TAB = {
  [OPDRACHT]: { vakken: ['1023', '1018'], onderwerpen: ['ow-h1', 'ow-v1', 'ow-bio'] },
  [OPDRACHT_2]: { jaarlagen: [3, 4], onderwerpen: ['ow-h2', 'ow-h5'] },
  [OPDRACHT_3]: { onderwerpen: ['ow-v3', 'ow-weg'] },
};

test('the cards name the onderwerpen; without any there is no filter for them', async ({
  page,
}) => {
  await seedOpdrachten(page);
  await openOpdrachten(page);
  await expect(page.locator('.icard-ow')).toHaveCount(0);
  await expect(filterGroup(page, 'onderwerp')).toHaveCount(0);
  await expect(filterGroup(page, 'leerlijnperiode')).toHaveCount(0);
  await expect(filterGroup(page, 'observatie')).toHaveCount(1);
});

test('the filters Onderwerp and Periode, with the leerlijn; Wis filters', async ({ page }) => {
  const errors = watchErrors(page);
  await seedOpdrachten(page, TAB);
  await openOpdrachten(page);
  await expect(opKaart(page)).toHaveText(['C1 Eenparige beweging', 'Osmose']);
  const alle = await lijst(page).count();

  await expect(filterGroup(page, 'onderwerp').locator('.fs-opt-label')).toHaveText([
    'Zonder onderwerp',
    'C1 Eenparige beweging',
    'C1 Wetten van Newton',
    'C3 Cirkelbaan van een satelliet',
    /Meetverslag schrijven$/,
    'Osmose',
    'Onbekend onderwerp',
  ]);
  await alleen(page, 'onderwerp', 'C1 Wetten van Newton');
  await expect(lijst(page)).toHaveCount(1);
  await expect(kaart(page, OPDRACHT_2)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filter C1 Wetten van Newton' })).toBeVisible();
  await filterOption(page, 'onderwerp', 'Zonder onderwerp').check();
  await expect(lijst(page)).toHaveCount(alle - 2);
  await page.getByRole('button', { name: 'Wis filters' }).click();
  await expect(lijst(page)).toHaveCount(alle);

  // Periode 1 has the own domein (havo, klas 3), periode 2 Kracht and Banen.
  await alleen(page, 'leerlijnperiode', 'Periode 1');
  await expect(lijst(page)).toHaveCount(1);
  await expect(kaart(page, OPDRACHT_2)).toBeVisible();
  await filterOption(page, 'leerlijnperiode', 'Periode 1').uncheck();
  await filterOption(page, 'leerlijnperiode', 'Periode 2').check();
  await expect(lijst(page)).toHaveCount(3);
  // Only havo: the satellite is in the leerlijn of the vwo.
  await filterOption(page, 'schoolsoort', 'Vwo').uncheck();
  await expect(lijst(page)).toHaveCount(2);
  // Klas 4 has no leerlijn.
  await alleen(page, 'jaarlaag', 'Klas 4');
  await expect(lijst(page)).toHaveCount(0);
  await expect(page.locator('#opdracht-list')).toContainText('Geen opdrachten bij deze filters.');
  await filterOption(page, 'leerlijnperiode', 'Zonder periode').check();
  await expect(kaart(page, OPDRACHT_2)).toBeVisible();
  expect(errors).toEqual([]);
});

test('Alle vakken: the opdrachten of another sectie have their names too', async ({ page }) => {
  const BIO = 'opdracht_1756713600207';
  const bio = {
    id: BIO,
    naam: 'Osmose in cellen',
    vakken: ['1018'],
    schoolsoort: ['Havo'],
    jaarlagen: ['3'],
    onderwerpen: ['ow-bio'],
  };
  await seedOpdrachten(page, { ...TAB, [BIO]: bio });
  await openOpdrachten(page);
  await filterOption(page, 'vakscope', 'Alle vakken').check();
  await expect(opKaart(page, BIO)).toHaveText(['Osmose']);
  await alleen(page, 'onderwerp', 'Osmose');
  await expect(lijst(page)).toHaveCount(2);
});

test('a card with many keeps one line, with the count of the rest', async ({ page }) => {
  const veel = ['ow-h1', 'ow-h2', 'ow-h3', 'ow-h4', 'ow-h5', 'ow-v3', 'ow-bio'];
  await seedOpdrachten(page, { [OPDRACHT]: { onderwerpen: veel } });
  await openOpdrachten(page);
  // All of them are there for a screen reader.
  await expect(opKaart(page)).toHaveCount(7);
  const rest = kaart(page).locator('.icard-ow-rest');
  await expect(rest).toHaveText(/^\+[3-6]$/);
  await expect(rest).toHaveAttribute('title', /Osmose$/);
  const maat = await kaart(page).evaluate((el) => {
    const r = el.querySelector('.icard-ow-rest')!.getBoundingClientRect();
    const k = el.getBoundingClientRect();
    return { binnen: r.right <= k.right - 10, hoog: k.height };
  });
  expect(maat).toEqual({ binnen: true, hoog: 196 });
});

test('every line on a card is whole, also in an open group with a filter', async ({ page }) => {
  const over = {
    beschrijving: 'Een langere beschrijving, die over meer regels loopt dan er op de kaart passen. '
      .repeat(4)
      .trim(),
    versieGroep: 'groep-1',
  };
  await seedOpdrachten(page, {
    [OPDRACHT]: { ...over, versie: 'A', onderwerpen: ['ow-h1'] },
    [OPDRACHT_2]: { ...over, versie: 'B', onderwerpen: ['ow-h3'] },
  });
  await openOpdrachten(page);
  /** Per part of the card: the room it has less what its text needs. */
  const tekort = (id: string) =>
    kaart(page, id).evaluate((el) =>
      ['.icard-desc', '.icard-ow', '.icard-meta'].map((s) => {
        const deel = el.querySelector<HTMLElement>(s)!;
        const regel = parseFloat(getComputedStyle(deel).lineHeight);
        if (s === '.icard-desc') return Math.max(0, deel.clientHeight - Math.ceil(2 * regel));
        return Math.max(0, deel.scrollHeight - deel.clientHeight);
      }),
    );
  expect(await tekort(OPDRACHT)).toEqual([0, 0, 0]);
  await alleen(page, 'onderwerp', 'C2 Arbeid en energie');
  await page.locator('[data-action="versions"]').click();
  await expect(kaart(page, OPDRACHT_2).getByText('Past bij de filters')).toBeVisible();
  expect(await tekort(OPDRACHT)).toEqual([0, 0, 0]);
  expect(await tekort(OPDRACHT_2)).toEqual([0, 0, 0]);
});

test('a colleague renames an onderwerp: the card follows', async ({ page }) => {
  await seedOpdrachten(page, TAB);
  await openOpdrachten(page);
  await expect(opKaart(page, OPDRACHT_2)).toContainText(['Wetten van Newton']);
  await withMock(page, (m, l) => m.externalWrite('eindtermen/1023_havo.json', l as never), {
    ...HAVO_LIJST,
    onderwerpen: HAVO_LIJST.onderwerpen.map((o) =>
      o.id === 'ow-h2' ? { ...o, naam: 'De wetten van Newton' } : o,
    ),
  });
  await expect(opKaart(page, OPDRACHT_2)).toContainText(['De wetten van Newton']);
});
