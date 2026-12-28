// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Doorlopende leerlijn (step M5.6): what each role sees, the weak link of a partly
// chosen (sub)domein, "Hoofdstuk bewerken", and moving with the mouse, the menus and the keys.

import { expect, test, type Locator, type Page } from '@playwright/test';
import type { EindtermenLijst, Hoofdstuk, Leerlijn } from '../src/domain/eindtermen';
import { itemVan } from './eindtermen-seed';
import {
  login,
  openSettings,
  readMockJson,
  seedFiles,
  settingsItem,
  watchErrors,
  withMock,
} from './helpers';
import { hs, leerlijnSeed, LIJST, openLeerlijn, PLAN, type IdVan } from './leerlijn-seed';

const paneel = (page: Page): Locator => page.locator('.settings-menu__pane[data-item="leerlijn"]');
const kaart = (page: Page, naam: string): Locator =>
  paneel(page).getByRole('group', { name: new RegExp(`^${naam}, klas`) });
const rest = (page: Page): Locator =>
  paneel(page).getByRole('region', { name: 'Nog niet ingepland' });
/** The row of a jaarlaag, for the mouse. */
const klas = (page: Page, j: string): Locator =>
  paneel(page)
    .getByRole('group', { name: `Klas ${j}`, exact: true })
    .locator('.ll-cellen');
const plan = async (page: Page): Promise<Leerlijn> => readMockJson<Leerlijn>(page, PLAN);
/** `H1 Beweging 4.1`, in the order of the file. */
const staan = async (page: Page): Promise<string[]> =>
  (await plan(page)).hoofdstukken.map(
    (x) => `${x.naam ?? '-'} ${x.jaarlaag}.${x.periodes.join('-')}`,
  );
const hoofdstuk = async (page: Page, naam: string): Promise<Hoofdstuk> =>
  (await plan(page)).hoofdstukken.find((x) => x.naam === naam)!;
const writes = (page: Page) =>
  withMock(
    page,
    (m) =>
      m.calls.filter((c) => c[0] === 'writeJson' && String(c[1]).startsWith('leerlijn/')).length,
  );
const kies = async (page: Page, naam: string, item: string) => {
  await paneel(page)
    .getByRole('button', { name: `Menu van ${naam}`, exact: true })
    .click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
};
const gezegd = (page: Page) => paneel(page).locator('p.et-stil[role="status"]');
const venster = (page: Page, naam = 'Hoofdstuk bewerken') =>
  page.getByRole('dialog', { name: naam });
/** Without the page scrolling between the two ends of a drag. */
const HOOG = { width: 1440, height: 2000 };

async function open(page: Page, opties: Parameters<typeof leerlijnSeed>[1] = {}): Promise<Locator> {
  await seedFiles(page, await leerlijnSeed(page, opties));
  await openLeerlijn(page);
  await expect(paneel(page).locator('.ll-raster')).toBeVisible();
  return paneel(page);
}

// ── Who sees what ─────────────────────────────────────────────────────────────────────────────

test('a docent reads the leerlijn, with the same look and tooltips', async ({ page }) => {
  const errors = watchErrors(page);
  await seedFiles(page, await leerlijnSeed(page));
  await login(page);
  await openSettings(page, 'leerlijn');
  await expect(page.locator('.settings-menu__item')).toHaveText([
    'Eindtermen',
    'Doorlopende leerlijn',
  ]);
  const p = paneel(page);
  await expect(p.getByText('Alleen lezen')).toBeVisible();
  await expect(p.getByText('Huidig programma · 4 periodes · 6 hoofdstukken')).toBeVisible();
  await expect(p.getByText(/^Periode \d$/)).toHaveCount(4);
  // What is not planned yet, to read only.
  await expect(rest(page)).toContainText('Wat hier staat, heeft nog geen plek in de leerlijn.');
  await expect(rest(page).getByRole('list', { name: 'X2 Practicum' })).toHaveText('X2Meetverslag');
  await expect(
    rest(page).locator('button, [tabindex], [draggable="true"], [title], [aria-haspopup]'),
  ).toHaveCount(0);
  // Nothing in it takes the focus, so it has no scroll bar of its own.
  await expect(rest(page)).toHaveCSS('overflow-y', 'visible');
  await expect(p.locator('.ll-raster').getByRole('button')).toHaveCount(0);
  await expect(p.getByRole('button', { name: '+ Hoofdstuk' })).toHaveCount(0);

  // By keyboard: the label of a part has the focus and tells what it means.
  const deel = kaart(page, 'H4 Golven en materialen').locator('.ll-deel__kop');
  await expect(deel).toHaveText('D1Eigenschappen van stoffen en materialen2 van 4');
  await deel.focus();
  const tip = page.getByRole('tooltip');
  await expect(tip).toContainText(
    'Een deel van dit subdomein is gekozen. Nieuwe onderwerpen komen niet vanzelf in dit ' +
      'hoofdstuk; ze staan bij “Nog niet ingepland”.',
  );
  await kaart(page, 'H3 Elektriciteit').getByText('heel subdomein').hover();
  await expect(tip).toContainText('Het hele subdomein is gekozen.');
  await expect(tip).toContainText('Nieuwe onderwerpen horen vanzelf bij dit hoofdstuk.');
  await expect(tip).toContainText('Nu: Lading, stroom en spanning');
  expect(errors).toEqual([]);
});

test('without a plan a docent hears who makes it; the voorzitter gets an empty grid', async ({
  page,
}) => {
  await seedFiles(page, await leerlijnSeed(page, { hoofdstukken: () => [] }));
  await login(page);
  await openSettings(page, 'leerlijn');
  await expect(paneel(page)).toContainText('Er is nog geen leerlijn gemaakt.');
  await expect(paneel(page).locator('.ll-raster')).toHaveCount(0);
  await openLeerlijn(page);
  await expect(paneel(page)).toContainText('Er staat nog niets in deze leerlijn.');
  await expect(paneel(page).locator('.ll-raster')).toBeVisible();
  await expect(rest(page)).toContainText('Eenparige beweging');
});

test('Eindtermen and the leerlijn share the choice of the schoolsoort', async ({ page }) => {
  const p = await open(page);
  await p.getByRole('button', { name: 'Vwo' }).click();
  await expect(p).toContainText('0 hoofdstukken');
  await settingsItem(page, 'eindtermen');
  const e = page.locator('.settings-menu__pane[data-item="eindtermen"]');
  await expect(e.getByRole('button', { name: 'Vwo' })).toHaveAttribute('aria-pressed', 'true');
  await e.getByRole('button', { name: 'Havo' }).click();
  await settingsItem(page, 'leerlijn');
  await expect(kaart(page, 'H1 Beweging')).toBeVisible();
});

// ── What the grid shows ───────────────────────────────────────────────────────────────────────

test('Introductie, Herhaling, own and partly chosen (sub)domeinen', async ({ page }) => {
  await open(page);
  const chip = (h: string, naam: string) =>
    kaart(page, h).getByRole('button', { name: new RegExp(naam) });
  await expect(chip('H1 Beweging', 'Eenparige beweging')).toHaveAccessibleName(
    'Eenparige beweging (introductie)',
  );
  await expect(chip('H5 Energie', 'Eenparige beweging')).toHaveAccessibleName(
    'Eenparige beweging (herhaling)',
  );
  await expect(
    kaart(page, 'Examentraining').getByRole('button', { name: /heel domein/ }),
  ).toHaveCount(2);
  // The domein around its whole and its partly chosen subdomein.
  const c = kaart(page, 'H5 Energie').getByRole('list', { name: /^C Beweging en energie/ });
  await expect(c).toHaveAccessibleName('C Beweging en energie: 6 van 9 gekozen');
  await expect(
    c.getByRole('button', { name: /^C2 Energieomzettingen heel subdomein/ }),
  ).toBeVisible();
  await expect(
    c.getByRole('list', { name: 'C1 Kracht en beweging: 2 van 5 gekozen' }),
  ).toBeVisible();
  // C stands whole in Examentraining: a new onderwerp is planned there, and the tooltip says so.
  await kaart(page, 'H1 Beweging').locator('.ll-deel__kop').first().hover();
  await expect(page.getByRole('tooltip')).toContainText(
    'ze horen bij “Examentraining” (klas 5), waar het hele domein staat.',
  );
});

// M5 decision 196: white on white in a subdomein inside its domein, so the label had no shape.
test('an onderwerp has a visible shape in every block, light and dark', async ({ page }) => {
  await open(page, {
    hoofdstukken: (id) => [
      // C around C1, dom-1 around sub-1 and sub-2; the second time all of it is a herhaling.
      hs(
        'hs-1',
        'Eerst',
        '4',
        [1],
        [
          id('Eenparige beweging'),
          id('Energiebehoud'),
          id('Grafieken en diagrammen'),
          'ow-e2',
          'ow-e4',
        ],
      ),
      hs(
        'hs-2',
        'Later',
        '5',
        [1],
        [id('Eenparige beweging'), id('Energiebehoud'), 'ow-e2', 'ow-e4'],
      ),
    ],
  });
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => document.documentElement.setAttribute('data-theme', t), theme);
    const chips = await paneel(page)
      .locator('.ll-kaart .ll-chip')
      .evaluateAll((els) =>
        els.map((el) => {
          const { backgroundColor, borderTopColor } = getComputedStyle(el);
          const om = el.parentElement!.closest('.ll-deel, .ll-kaart')!;
          const none = 'rgba(0, 0, 0, 0)';
          return {
            naam: el.textContent,
            eigen: el.classList.contains('ll-chip--eigen'),
            genest: !!om.parentElement!.closest('.ll-deel'),
            zichtbaar:
              borderTopColor !== none ||
              ![none, getComputedStyle(om).backgroundColor].includes(backgroundColor),
          };
        }),
      );
    // Both kinds, in a block inside a block.
    for (const eigen of [false, true])
      expect(chips.some((c) => c.genest && c.eigen === eigen)).toBe(true);
    expect(chips.filter((c) => !c.zichtbaar)).toEqual([]);
  }
});

test('a new onderwerp goes where the tooltip says', async ({ page }) => {
  const [d1, g1] = [itemVan('D1'), itemVan('G1')];
  await open(page);
  // As a colleague: one under the partly chosen D1, one under G1 that stands whole in H3.
  const lijst = await readMockJson<EindtermenLijst>(page, LIJST);
  await withMock(page, (m, [rel, x]) => m.externalWrite(rel as string, x as never), [
    LIJST,
    {
      ...lijst,
      onderwerpen: [
        ...lijst.onderwerpen,
        { id: 'ow-n1', onder: d1, naam: 'Uitzetting' },
        { id: 'ow-n2', onder: g1, naam: 'Stopcontact' },
      ],
    },
  ] as const);
  await expect(paneel(page).locator('#et-collega')).toContainText(
    'heeft de onderwerpen intussen gewijzigd.',
  );
  await paneel(page).getByRole('button', { name: 'Opnieuw laden' }).click();
  await expect(rest(page)).toContainText('Uitzetting');
  await expect(rest(page)).not.toContainText('Stopcontact');
  await expect(
    kaart(page, 'H4 Golven en materialen').getByRole('list', { name: /2 van 5 gekozen/ }),
  ).toBeVisible();
  await kaart(page, 'H3 Elektriciteit').getByText('heel subdomein').hover();
  await expect(page.getByRole('tooltip')).toContainText('Stopcontact');
});

// ── Hoofdstuk bewerken ────────────────────────────────────────────────────────────────────────

test('a new hoofdstuk with a whole subdomein; unticking keeps the rest, ticking makes it whole', async ({
  page,
}) => {
  const p = await open(page);
  const e1 = itemVan('E1');
  await p.getByRole('button', { name: '+ Hoofdstuk' }).click();
  const nieuw = venster(page, 'Nieuw hoofdstuk');
  await nieuw.getByRole('button', { name: 'Opslaan' }).click();
  await expect(nieuw.getByRole('alert')).toHaveText('Vul een naam in.');
  await nieuw.getByLabel('Naam').fill('H6 Heelal');
  await nieuw.getByLabel('Klas').selectOption('5');
  await nieuw.getByRole('button', { name: '2', exact: true }).click();
  await nieuw.getByRole('button', { name: '3', exact: true }).click();
  await nieuw.getByRole('searchbox').fill('heelal');
  await nieuw.getByRole('checkbox', { name: 'E1 Zonnestelsel en heelal' }).check();
  await expect(nieuw).toContainText('Heel subdomein: nieuwe onderwerpen horen er vanzelf bij.');
  await expect(nieuw.getByRole('checkbox', { name: 'Cirkelbewegingen' })).toBeChecked();
  await expect(nieuw.getByRole('status').first()).toHaveText('4 onderwerpen gekozen');
  await nieuw.getByRole('button', { name: 'Opslaan' }).click();
  await expect(nieuw).toHaveCount(0);
  expect(await hoofdstuk(page, 'H6 Heelal')).toMatchObject({
    jaarlaag: '5',
    periodes: [2, 3],
    items: [e1],
  });

  await kies(page, 'H6 Heelal', 'Bewerken');
  await venster(page).getByRole('checkbox', { name: 'Cirkelbewegingen' }).uncheck();
  await expect(venster(page)).toContainText('Vink alles aan voor het hele subdomein.');
  await venster(page).getByRole('button', { name: 'Opslaan' }).click();
  await expect(venster(page)).toHaveCount(0);
  expect((await hoofdstuk(page, 'H6 Heelal')).items).toHaveLength(3);
  const deel = kaart(page, 'H6 Heelal').getByRole('button', { name: /^E1/ });
  await expect(deel).toContainText('3 van 4');
  await expect(rest(page)).toContainText('Cirkelbewegingen');

  // The grey label opens the window at its subdomein, with what is and is not ticked.
  await deel.click();
  const alles = venster(page).getByRole('checkbox', { name: 'E1 Zonnestelsel en heelal' });
  await expect(alles).toBeFocused();
  await expect(alles).toHaveJSProperty('indeterminate', true);
  await expect(venster(page).getByRole('checkbox', { name: 'Cirkelbewegingen' })).not.toBeChecked();
  await alles.check();
  await venster(page).getByRole('button', { name: 'Opslaan' }).click();
  await expect(kaart(page, 'H6 Heelal').getByText('heel subdomein')).toBeVisible();
  expect((await hoofdstuk(page, 'H6 Heelal')).items).toEqual([e1]);
});

test('a whole domein of which something is unticked keeps its whole subdomeinen', async ({
  page,
}) => {
  await open(page);
  await kies(page, 'Examentraining', 'Bewerken');
  const d = venster(page);
  await expect(d).toContainText('Heel domein: nieuwe onderwerpen horen er vanzelf bij.');
  await expect(d.getByText('ook 4 · P1, 5 · P3').first()).toBeVisible();
  await d.getByRole('checkbox', { name: /^Soorten krachten/ }).uncheck();
  await d.getByRole('button', { name: 'Opslaan' }).click();
  await expect(d).toHaveCount(0);
  const { items } = await hoofdstuk(page, 'Examentraining');
  expect(items).toHaveLength(6);
  expect(items).toEqual(expect.arrayContaining([itemVan('C2'), 'dom-1', 'ow-e1']));
  await expect(
    kaart(page, 'Examentraining').getByRole('list', {
      name: 'C Beweging en energie: 8 van 9 gekozen',
    }),
  ).toBeVisible();
});

test('search finds onderwerpen and subdomeinen; what was ticked elsewhere stays', async ({
  page,
}) => {
  await open(page);
  await kies(page, 'H1 Beweging', 'Bewerken');
  const d = venster(page);
  const zoek = d.getByRole('searchbox');
  await zoek.fill('ROENTGEN');
  await expect(d).toContainText('Geen onderwerp of subdomein gevonden.');
  await zoek.fill('optica');
  await expect(d.getByRole('checkbox')).toHaveCount(5);
  await zoek.fill('');
  await expect(d.getByRole('checkbox', { name: 'C1 Kracht en beweging' })).toBeVisible();
  await expect(d.getByRole('checkbox', { name: 'B3 Optica' })).toBeHidden();
  await d.getByRole('checkbox', { name: /^Soorten krachten/ }).check();
  await d.getByRole('button', { name: 'Annuleren' }).click();
  expect(await writes(page)).toBe(0);
});

test('removing asks first, and the onderwerpen are not planned then', async ({ page }) => {
  await open(page);
  await kies(page, 'H4 Golven en materialen', 'Verwijderen');
  const vraag = page.getByRole('alertdialog');
  await expect(vraag).toContainText('De onderwerpen zelf blijven bestaan.');
  await vraag.getByRole('button', { name: 'Annuleren' }).click();
  expect(await writes(page)).toBe(0);
  await kies(page, 'H4 Golven en materialen', 'Verwijderen');
  await vraag.getByRole('button', { name: 'Verwijderen' }).click();
  await expect(kaart(page, 'H4 Golven en materialen')).toHaveCount(0);
  await expect(rest(page)).toContainText('Soortelijke warmte');
});

test('the first save of 1.5 asks; Annuleren writes nothing', async ({ page }) => {
  await seedFiles(page, await leerlijnSeed(page, { min: '1.3.0' }));
  await openLeerlijn(page);
  await kies(page, 'H1 Beweging', 'Een periode later');
  const vraag = page.getByRole('alertdialog', { name: 'Heeft iedereen Maatwerk 1.5?' });
  await expect(vraag).toContainText('nog geen eindtermen en geen leerlijn opgeslagen');
  await vraag.getByRole('button', { name: 'Annuleren' }).click();
  expect(await writes(page)).toBe(0);
  await expect(kaart(page, 'H1 Beweging')).toHaveAccessibleName('H1 Beweging, klas 4, periode 1');
});

// ── Moving ────────────────────────────────────────────────────────────────────────────────────

test('the menu moves a hoofdstuk, and says why it goes no further', async ({ page }) => {
  await open(page);
  await kies(page, 'H2 Krachten', 'Een periode later');
  await expect(kaart(page, 'H2 Krachten')).toHaveAccessibleName(
    'H2 Krachten, klas 4, periode 3 en 4',
  );
  await expect(page.getByRole('button', { name: 'Menu van H2 Krachten' })).toBeFocused();
  await page.getByRole('button', { name: 'Menu van H2 Krachten' }).click();
  await expect(page.getByRole('menuitem', { name: 'Een periode later' })).toHaveAttribute(
    'title',
    'Staat al in de laatste periode',
  );
  await page.getByRole('menuitem', { name: 'Naar klas 5' }).click();
  await expect(kaart(page, 'H2 Krachten')).toHaveAccessibleName(
    'H2 Krachten, klas 5, periode 3 en 4',
  );
  expect(await staan(page)).toEqual([
    'H1 Beweging 4.1',
    'H3 Elektriciteit 4.4',
    '- 4.1',
    'H4 Golven en materialen 5.1-2',
    'H2 Krachten 5.3-4',
    'H5 Energie 5.3',
    'Examentraining 5.4',
  ]);
});

test('the arrow keys on the handle, also faster than the saves', async ({ page }) => {
  await open(page);
  const greep = page.getByRole('button', { name: 'H1 Beweging verplaatsen (pijltoetsen)' });
  await greep.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(kaart(page, 'H1 Beweging')).toHaveAccessibleName('H1 Beweging, klas 5, periode 3');
  await expect(greep).toBeFocused();
  await expect(gezegd(page)).toHaveText('“H1 Beweging” staat nu in klas 5, periode 3.');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(gezegd(page)).toHaveText('Verder kan niet.');
  expect(await writes(page)).toBe(4);
});

test('the menu of an onderwerp: order, another place, once more, and out', async ({ page }) => {
  await open(page);
  const chip = (h: string, naam: RegExp) => kaart(page, h).getByRole('button', { name: naam });
  const menu = async (h: string, naam: RegExp, item: string) => {
    await chip(h, naam).click();
    await page.getByRole('menuitem', { name: item, exact: true }).click();
  };
  const was = (await hoofdstuk(page, 'H1 Beweging')).items;
  await menu('H1 Beweging', /^Eenparige/, 'Naar achteren');
  await expect
    .poll(async () => (await hoofdstuk(page, 'H1 Beweging')).items)
    .toEqual([was[1], was[0], was[2]]);
  await expect(chip('H1 Beweging', /^Eenparige/)).toBeFocused();

  await menu('H1 Beweging', /^Voorvoegsels/, 'Verplaatsen…');
  const d = venster(page, 'Verplaatsen');
  await d.getByRole('button', { name: 'Verplaatsen' }).click();
  await expect(d.getByRole('alert')).toHaveText('Kies een plek.');
  // X1 stands whole in Examentraining already.
  await d.getByLabel('Plek').selectOption('Examentraining (periode 4)');
  await d.getByRole('button', { name: 'Verplaatsen' }).click();
  await expect(d.getByRole('alert')).toHaveText(
    'Dat hoofdstuk heeft al het hele domein X1 Rekenen en meten.',
  );
  await d.getByLabel('Plek').selectOption('H3 Elektriciteit (periode 4)');
  await d.getByRole('button', { name: 'Verplaatsen' }).click();
  await expect(chip('H3 Elektriciteit', /^Voorvoegsels/)).toBeVisible();
  await expect(chip('H1 Beweging', /^Voorvoegsels/)).toHaveCount(0);

  await menu('H3 Elektriciteit', /^G1/, 'Nog een keer inplannen…');
  await venster(page, 'Inplannen').getByLabel('Plek').selectOption('H5 Energie (periode 3)');
  await venster(page, 'Inplannen').getByRole('button', { name: 'Inplannen' }).click();
  await expect(chip('H5 Energie', /^G1.*\(herhaling\)/)).toBeVisible();

  await menu('Zonder hoofdstuk', /^Grafieken/, 'Uit dit hoofdstuk halen');
  await expect(kaart(page, 'Zonder hoofdstuk')).toHaveCount(0);
  await expect(rest(page).getByRole('button', { name: /Grafieken en diagrammen/ })).toBeFocused();
});

test('an onderwerp that is not planned: a click asks for the place', async ({ page }) => {
  await open(page);
  await rest(page)
    .getByRole('button', { name: /Lenzen en beeldvorming/ })
    .click();
  const d = venster(page, 'Inplannen');
  await d.getByLabel('Plek').selectOption({ label: 'Periode 2, zonder hoofdstuk' });
  await d.getByRole('button', { name: 'Inplannen' }).click();
  await expect(d).toHaveCount(0);
  await expect(rest(page).getByRole('button', { name: /Lenzen en beeldvorming/ })).toHaveCount(0);
  await expect(
    paneel(page).getByRole('group', { name: 'Zonder hoofdstuk, klas 1, periode 2' }),
  ).toContainText('Lenzen en beeldvorming');
});

/** H1 misses only "Omrekenen van eenheden" of X1.1; "Voorvoegsels" comes back in klas 5. */
const BIJNA = (id: IdVan): Hoofdstuk[] => [
  hs('hs-1', 'H1 Beweging', '4', [1], [id('Eenparige beweging'), 'ow-e2', id('Soorten krachten')]),
  hs('hs-2', 'H2 Meten', '5', [1], ['ow-e2', 'ow-e4']),
];

test('the last missing onderwerp makes it whole, by the menu and the window too', async ({
  page,
}) => {
  await open(page, { hoofdstukken: BIJNA });
  const h1 = async () => (await hoofdstuk(page, 'H1 Beweging')).items;
  const [een, , soorten] = await h1();
  const inplannen = async (naam: RegExp) => {
    await rest(page).getByRole('button', { name: naam }).click();
    const d = venster(page, 'Inplannen');
    await d.getByLabel('Plek').selectOption('H1 Beweging (periode 1)');
    await d.getByRole('button', { name: 'Inplannen' }).click();
    await expect(d).toHaveCount(0);
  };
  await inplannen(/Omrekenen van eenheden/);
  await expect(page.locator('.toast').last()).toHaveText(
    'Ingepland. Het hele subdomein X1.1 Eenheden staat er nu in.',
  );
  expect(await h1()).toEqual([een, 'sub-1', soorten]);

  // The only onderwerp of a domein.
  await inplannen(/Meetverslag/);
  expect(await h1()).toEqual([een, 'sub-1', soorten, 'dom-2']);

  // The last subdomein that a domein missed, by the menu; where it came from only that one goes.
  await kaart(page, 'H2 Meten')
    .getByRole('button', { name: /^Raaklijn tekenen/ })
    .click();
  await page.getByRole('menuitem', { name: 'Verplaatsen…' }).click();
  const d = venster(page, 'Verplaatsen');
  await d.getByLabel('Plek').selectOption('H1 Beweging (periode 1)');
  await d.getByRole('button', { name: 'Verplaatsen' }).click();
  await expect(d).toHaveCount(0);
  expect(await h1()).toEqual([een, 'dom-1', soorten, 'dom-2']);
  expect((await hoofdstuk(page, 'H2 Meten')).items).toEqual(['ow-e2']);

  // One of them out again: a part.
  await kies(page, 'H1 Beweging', 'Bewerken');
  await venster(page).getByRole('checkbox', { name: 'Voorvoegsels' }).uncheck();
  await venster(page).getByRole('button', { name: 'Opslaan' }).click();
  await expect(venster(page)).toHaveCount(0);
  expect(await h1()).toEqual([een, 'ow-e3', 'sub-2', soorten, 'dom-2']);
});

test.describe('dragging', () => {
  test.use({ viewport: HOOG });
  /** Where periode `n` of four is in a row, near its bottom edge. */
  const inPeriode = async (rij: Locator, n: number) => {
    const { width, height } = (await rij.boundingBox())!;
    return { x: ((n - 0.5) * width) / 4, y: height - 4 };
  };

  test('a hoofdstuk to another jaarlaag and periode, taken at its second half', async ({
    page,
  }) => {
    await open(page);
    const h2 = kaart(page, 'H2 Krachten');
    const { width } = (await h2.boundingBox())!;
    const naar = klas(page, '3');
    await h2.dragTo(naar, {
      sourcePosition: { x: width - 40, y: 8 },
      targetPosition: await inPeriode(naar, 2),
    });
    await expect(h2).toHaveAccessibleName('H2 Krachten, klas 3, periode 1 en 2');
    // Back where it is: nothing to save.
    const n = await writes(page);
    await h2.dragTo(naar, {
      sourcePosition: { x: 60, y: 8 },
      targetPosition: await inPeriode(naar, 1),
    });
    expect(await writes(page)).toBe(n);
  });

  test('a hoofdstuk above another one in the same periode', async ({ page }) => {
    await open(page);
    await kaart(page, 'Zonder hoofdstuk').dragTo(kaart(page, 'H1 Beweging'), {
      sourcePosition: { x: 60, y: 8 },
      targetPosition: { x: 60, y: 8 },
    });
    await expect
      .poll(async () => (await staan(page)).slice(0, 2))
      .toEqual(['- 4.1', 'H1 Beweging 4.1']);
  });

  test('the last missing onderwerp of a subdomein makes it whole', async ({ page }) => {
    await open(page, { hoofdstukken: BIJNA });
    const h1 = kaart(page, 'H1 Beweging');
    const [een, , soorten] = (await hoofdstuk(page, 'H1 Beweging')).items;
    await expect(h1.getByRole('list', { name: 'X1.1 Eenheden: 1 van 2 gekozen' })).toBeVisible();
    await rest(page)
      .getByRole('button', { name: /Omrekenen van eenheden/ })
      .dragTo(h1, { targetPosition: { x: 40, y: 10 } });
    const heel = h1.getByRole('button', { name: 'X1.1 Eenheden heel subdomein (introductie)' });
    await expect(heel).toBeVisible();
    await expect(heel).toBeFocused();
    await expect(gezegd(page)).toHaveText(
      '“Omrekenen van eenheden” staat nu in “H1 Beweging”. ' +
        'Het hele subdomein X1.1 Eenheden staat er nu in.',
    );
    expect((await hoofdstuk(page, 'H1 Beweging')).items).toEqual([een, 'sub-1', soorten]);
    await expect(rest(page)).not.toContainText('Omrekenen van eenheden');
    await expect(
      kaart(page, 'H2 Meten').getByRole('button', { name: 'Voorvoegsels (herhaling)' }),
    ).toBeVisible();
  });

  test('an onderwerp to a hoofdstuk, to a periode without one, and back', async ({ page }) => {
    await open(page);
    const uit = rest(page).getByRole('button', { name: /Lenzen en beeldvorming/ });
    await uit.dragTo(kaart(page, 'H4 Golven en materialen'), { targetPosition: { x: 40, y: 10 } });
    const chip = (h: string) =>
      kaart(page, h).getByRole('button', { name: /^Lenzen en beeldvorming/ });
    await expect(chip('H4 Golven en materialen')).toBeVisible();
    const naar = klas(page, '2');
    await chip('H4 Golven en materialen').dragTo(naar, {
      targetPosition: await inPeriode(naar, 3),
    });
    await expect(chip('H4 Golven en materialen')).toHaveCount(0);
    const los = paneel(page).getByRole('group', { name: 'Zonder hoofdstuk, klas 2, periode 3' });
    await los
      .getByRole('button', { name: /^Lenzen/ })
      .dragTo(rest(page), { targetPosition: { x: 60, y: 20 } });
    await expect(los).toHaveCount(0);
    await expect(uit).toBeVisible();
    // Refused: the hoofdstuk has the whole of its domein.
    const n = await writes(page);
    await kaart(page, 'H1 Beweging')
      .getByRole('button', { name: /^Eenparige/ })
      .dragTo(kaart(page, 'Examentraining'), { targetPosition: { x: 40, y: 10 } });
    await expect(page.locator('.toast').last()).toContainText(
      'Dat hoofdstuk heeft al het hele domein',
    );
    expect(await writes(page)).toBe(n);
  });
});

// ── A colleague, and a higher periode ─────────────────────────────────────────────────────────

test('a colleague changes the plan: a notice, and a save keeps both changes', async ({ page }) => {
  await open(page);
  const nu = await plan(page);
  await withMock(page, (m, [rel, x]) => m.externalWrite(rel as string, x as never), [
    PLAN,
    {
      ...nu,
      hoofdstukken: [
        ...nu.hoofdstukken.filter((x) => x.naam !== 'H3 Elektriciteit'),
        hs('hs-9', 'H9 Van de collega', '4', [2], []),
      ],
    },
  ] as const);
  await expect(paneel(page).locator('#et-collega')).toContainText(
    'heeft deze leerlijn intussen gewijzigd.',
  );
  await kies(page, 'H1 Beweging', 'Een periode later');
  await expect(kaart(page, 'H1 Beweging')).toHaveAccessibleName('H1 Beweging, klas 4, periode 2');
  await expect(kaart(page, 'H9 Van de collega')).toBeVisible();
  await expect(kaart(page, 'H3 Elektriciteit')).toHaveCount(0);
});

test.describe('a colleague saves while a window is open', () => {
  /** The colleague's save: `x` over the hoofdstuk `naam`; null takes it out. */
  const collega = async (page: Page, naam: string, x: Partial<Hoofdstuk> | null) => {
    const nu = await plan(page);
    const hoofdstukken = nu.hoofdstukken.flatMap((y) =>
      y.naam !== naam ? [y] : x ? [{ ...y, ...x }] : [],
    );
    await withMock(page, (m, [rel, y]) => m.externalWrite(rel as string, y as never), [
      PLAN,
      { ...nu, hoofdstukken },
    ] as const);
  };
  const opslaan = (page: Page) => venster(page).getByRole('button', { name: 'Opslaan' }).click();
  const VERZET = { naam: 'H1 Van de collega', jaarlaag: '5', periodes: [3] };

  test('the name and place stay as the colleague put them; only the ticks are saved', async ({
    page,
  }) => {
    await open(page);
    const was = await hoofdstuk(page, 'H1 Beweging');
    await kies(page, 'H1 Beweging', 'Bewerken');
    await collega(page, 'H1 Beweging', VERZET);
    await venster(page).getByRole('checkbox', { name: 'Eenparige beweging' }).uncheck();
    await opslaan(page);
    await expect(venster(page)).toHaveCount(0);
    expect(await hoofdstuk(page, VERZET.naam)).toEqual({
      ...was,
      ...VERZET,
      items: was.items.slice(1),
    });
  });

  test('Opslaan without a change writes nothing', async ({ page }) => {
    await open(page);
    await kies(page, 'H1 Beweging', 'Bewerken');
    await collega(page, 'H1 Beweging', VERZET);
    const n = await writes(page);
    await opslaan(page);
    await expect(venster(page)).toHaveCount(0);
    expect(await writes(page)).toBe(n);
    expect(await hoofdstuk(page, VERZET.naam)).toMatchObject(VERZET);
  });

  test('a name that both changed is refused; a second try keeps a whole subdomein whole', async ({
    page,
  }) => {
    await open(page);
    const was = await hoofdstuk(page, 'H4 Golven en materialen');
    const b1 = itemVan('B1');
    await kies(page, 'H4 Golven en materialen', 'Bewerken');
    await collega(page, 'H4 Golven en materialen', { naam: 'H4 Van de collega' });
    const lijst = await readMockJson<EindtermenLijst>(page, LIJST);
    await withMock(page, (m, [rel, x]) => m.externalWrite(rel as string, x as never), [
      LIJST,
      {
        ...lijst,
        onderwerpen: [...lijst.onderwerpen, { id: 'ow-nieuw', onder: b1, naam: 'Nieuw' }],
      },
    ] as const);
    await venster(page).getByLabel('Naam').fill('H4 Van mij');
    await opslaan(page);
    await expect(page.locator('.toast').last()).toContainText(
      'Een collega heeft de naam van dit hoofdstuk intussen ook gewijzigd.',
    );
    expect(await hoofdstuk(page, 'H4 Van de collega')).toMatchObject({ items: was.items });
    await page.locator('.toast-persistent .toast-dismiss').click();
    // Again: now the window says it.
    await opslaan(page);
    await expect(venster(page).getByRole('alert')).toContainText('intussen ook gewijzigd');
    await venster(page).getByLabel('Naam').fill('H4 Golven en materialen');
    await venster(page).getByLabel('Klas').selectOption('4');
    await opslaan(page);
    await expect(venster(page)).toHaveCount(0);
    expect(await hoofdstuk(page, 'H4 Van de collega')).toMatchObject({
      jaarlaag: '4',
      items: was.items,
    });
  });

  test('Inplannen in a hoofdstuk that is gone says so and writes nothing', async ({ page }) => {
    await open(page);
    await rest(page)
      .getByRole('button', { name: /Lenzen en beeldvorming/ })
      .click();
    const d = venster(page, 'Inplannen');
    await d.getByLabel('Plek').selectOption('H3 Elektriciteit (periode 4)');
    await collega(page, 'H3 Elektriciteit', null);
    const nu = await plan(page);
    await d.getByRole('button', { name: 'Inplannen' }).click();
    await expect(page.locator('.toast').last()).toContainText('een collega was je voor');
    await expect(d).toBeVisible();
    expect(await plan(page)).toEqual(nu);
  });
});

const HOOG_PLAN = (id: IdVan): Hoofdstuk[] => [
  hs('hs-1', 'H1 Beweging', '4', [1], [id('Eenparige beweging')]),
  hs('hs-2', 'H2 Krachten', '4', [2, 3], [id('Soorten krachten')]),
];

for (const periodes of [1, 2])
  test(`with ${periodes} periode(s) a hoofdstuk beyond them stays and shows it`, async ({
    page,
  }) => {
    const p = await open(page, { periodes, hoofdstukken: HOOG_PLAN });
    await expect(p).toContainText(periodes === 1 ? '1 periode · 2' : '2 periodes · 2');
    await expect(p.getByText('mag over twee periodes lopen')).toHaveCount(periodes === 1 ? 0 : 1);
    const koppen = p.locator('.ll-raster__kop > span');
    await expect(koppen).toHaveText(['Klas', 'Periode 1', 'Periode 2', 'Periode 3']);
    await expect(koppen.last()).toHaveAttribute('title', /^De school werkt met/);
    await kies(page, 'H2 Krachten', 'Bewerken');
    const knoppen = venster(page).getByRole('group', { name: 'Periode' }).getByRole('button');
    await expect(knoppen).toHaveText(['1', '2', '3']);
    await venster(page).getByRole('button', { name: 'Annuleren' }).click();
    // A new one gets only the periodes of the school; with one there is nothing to choose.
    await p.getByRole('button', { name: '+ Hoofdstuk' }).click();
    const nieuw = venster(page, 'Nieuw hoofdstuk');
    await expect(nieuw.getByRole('group', { name: 'Periode' })).toHaveCount(periodes === 1 ? 0 : 1);
  });
