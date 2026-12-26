// SPDX-License-Identifier: AGPL-3.0-or-later

// Step 32b (spec 4.8.1, boards 59-61): the AI rail and chat panel in the editor against the
// scripted fake CLI (MockAi): starters, chips, a run with its status card, the diff card with
// Toepassen and Ongedaan maken, Voorstel bekijken, Stop, and the time-out card.

import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { login, openOpdrachtEditor, TEACHER, watchErrors, withMock } from './helpers';

const SHOTS = process.env.AI_SHOTS;

async function openEditor(page: Page): Promise<FrameLocator> {
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await openOpdrachtEditor(page);
  const frame = page.frameLocator('#editor-frame');
  await expect(frame.locator('.cm-content')).toBeVisible();
  await expect(frame.locator('.svg-page').first()).toBeVisible();
  return frame;
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
}

async function openClaude(page: Page): Promise<FrameLocator> {
  await page.setViewportSize({ width: 1600, height: 900 });
  await login(page);
  // The first-use notice is ai-settings.spec's (step 32c).
  await withMock(
    page,
    (m, g) => m.ai.saveSettings(g, { enabled: true, timeLimitMinutes: 5, noticeSeen: true }),
    TEACHER,
  );
  const frame = await openEditor(page);
  await frame.getByRole('button', { name: 'Claude Code', exact: true }).click();
  await expect(
    frame.getByRole('heading', { name: 'Waar kan Claude Code mee helpen?' }),
  ).toBeVisible();
  return frame;
}

test('rail, empty chat with starters, chips and footer; a starter fills the input', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const frame = await openClaude(page);
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  await expect(panel.getByRole('button', { name: /Antwoorden en punten aanvullen/ })).toBeVisible();
  // The fixture opdracht compiles: no Fouten oplossen.
  await expect(panel.getByRole('button', { name: /Fouten oplossen/ })).toHaveCount(0);
  const chips = panel.getByRole('group', { name: 'Context die wordt meegestuurd' });
  await expect(chips.getByRole('button', { name: 'Opdrachtinstructies AI' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(chips.getByRole('button', { name: 'Afbeeldingen' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
  await expect(panel).toContainText('Alleen deze opdracht en de gekozen context worden verstuurd');
  await shot(page, '01-empty');

  // Afbeeldingen shows the warning.
  await chips.getByRole('button', { name: 'Afbeeldingen' }).click();
  await expect(panel.getByRole('alert')).toContainText('Afbeeldingen kunnen leerlingen tonen');

  // The syllabus listbox.
  await chips.getByRole('button', { name: /^Syllabus:/ }).click();
  const list = panel.getByRole('listbox', { name: 'Syllabus' });
  await expect(list.getByRole('option')).toHaveCount(2);
  await shot(page, '02-syllabus');
  await list.getByRole('option', { name: /Geen/ }).click();
  await expect(chips.getByRole('button', { name: /^Syllabus: Geen/ })).toHaveAttribute(
    'aria-pressed',
    'false',
  );

  await panel.getByRole('button', { name: /Nieuwe opgave toevoegen/ }).click();
  await expect(panel.getByRole('textbox', { name: 'Bericht' })).toHaveValue(
    'Voeg een nieuwe opgave toe over ',
  );
  // Clicking the open provider closes the panel.
  await frame.getByRole('button', { name: 'Claude Code', exact: true }).click();
  await expect(panel).toBeHidden();
  expect(errors).toEqual([]);
});

test('a run: status card, proposal, Toepassen as one change, Ongedaan maken', async ({ page }) => {
  const errors = watchErrors(page);
  const frame = await openClaude(page);
  await withMock(page, (m) => {
    m.ai.stepDelayMs = 150;
  });
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  const before = await frame.locator('.cm-content').innerText();
  await panel.getByRole('textbox', { name: 'Bericht' }).fill('Voeg een regel toe');
  await panel.getByRole('button', { name: 'Versturen' }).click();
  await expect(panel.locator('.ai-status-card')).toBeVisible();
  await expect(frame.locator('#editor-status')).toHaveText('Claude Code is bezig');
  await expect(frame.locator('#ai-copy-bar')).toContainText('werkt op een kopie');
  await shot(page, '03-running');

  const card = panel.locator('.ai-diff-card');
  await expect(card).toContainText('Voorstel');
  await expect(card).toContainText('1 wijziging · 1 bestand');
  await expect(frame.locator('#ai-copy-bar')).toBeHidden();
  await expect(panel.getByRole('button', { name: /Klaar in/ })).toBeVisible();
  await shot(page, '04-proposal');

  await card.getByRole('button', { name: 'Toepassen' }).click();
  await expect(card).toContainText('Toegepast: 1 wijziging');
  await expect(frame.locator('.cm-content')).toContainText('Voorgesteld door de AI (mock)');
  await shot(page, '05-applied');
  await card.getByRole('button', { name: 'Ongedaan maken' }).click();
  await expect(frame.locator('.cm-content')).not.toContainText('Voorgesteld door de AI');
  expect(await frame.locator('.cm-content').innerText()).toBe(before);
  await expect(card.getByRole('button', { name: 'Toepassen' })).toBeVisible();

  // The transcript after the run.
  await panel.getByRole('button', { name: /Klaar in/ }).click();
  await expect(panel.locator('.ai-transcript')).toContainText('Transcript · claude');
  expect(errors).toEqual([]);
});

test('Voorstel bekijken: hunks with checkboxes, preview, Toepassen (n)', async ({ page }) => {
  const errors = watchErrors(page);
  const frame = await openClaude(page);
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  await panel.getByRole('textbox', { name: 'Bericht' }).fill('Iets');
  await panel.getByRole('button', { name: 'Versturen' }).click();
  await panel.locator('.ai-diff-card').getByRole('button', { name: 'Bekijken' }).click();
  const dialog = frame.getByRole('dialog', { name: 'Voorstel van Claude Code' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText('1 van 1 gekozen');
  await expect(dialog.getByRole('img', { name: 'Pagina 1' })).toBeVisible();
  await shot(page, '06-review');
  await dialog.getByRole('button', { name: 'Niets' }).click();
  await expect(dialog.getByRole('button', { name: 'Toepassen', exact: true })).toBeDisabled();
  await dialog.getByRole('checkbox', { name: 'Wijziging 1 toepassen' }).click();
  await dialog.getByRole('button', { name: 'Toepassen (1)' }).click();
  await expect(dialog).toBeHidden();
  await expect(frame.locator('.cm-content')).toContainText('Voorgesteld door de AI (mock)');
  expect(errors).toEqual([]);
});

test('Stop keeps nothing; a time-out shows its card', async ({ page }) => {
  const frame = await openClaude(page);
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  // The run waits for Stop, however slow the runner (review 32 m12).
  await withMock(page, (m) => {
    m.ai.untilStopped = true;
  });
  await panel.getByRole('textbox', { name: 'Bericht' }).fill('Langzaam');
  await panel.getByRole('button', { name: 'Versturen' }).click();
  await expect(panel.getByRole('textbox', { name: 'Bericht' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Stop' }).click();
  await expect(panel.getByRole('alert')).toContainText('Je hebt de AI gestopt na');
  await expect(panel.locator('.ai-diff-card')).toHaveCount(0);
  await shot(page, '07-stopped');

  await withMock(page, (m) => {
    m.ai.nextTurn = { outcome: 'timedOut', append: '' };
  });
  await panel.getByRole('textbox', { name: 'Bericht' }).fill('Nog eens');
  await panel.getByRole('button', { name: 'Versturen' }).click();
  await expect(panel.getByRole('alert').last()).toContainText('Gestopt na 5 minuten');
});

test('the panel resizes from 380 px up, saved per user; the input grows to 7 lines', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const frame = await openClaude(page);
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  const handle = frame.getByRole('separator', { name: 'Breedte AI-assistent' });
  await expect(handle).toHaveAttribute('aria-valuenow', '380');
  await handle.focus();
  await page.keyboard.press('ArrowRight'); // narrower: not under 380
  await expect(handle).toHaveAttribute('aria-valuenow', '380');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(handle).toHaveAttribute('aria-valuenow', '420');

  // Drag 200 px to the left: wider.
  const box = (await handle.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 200, y, { steps: 5 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute('aria-valuenow', '620');
  expect(Math.round((await panel.boundingBox())!.width)).toBe(620);

  // Saved in the user's file.
  await expect
    .poll(async () =>
      withMock(
        page,
        (m, rel) =>
          (JSON.parse(m.peek(rel) ?? '{}') as { preferences?: { aiPanelWidth?: number } })
            .preferences?.aiPanelWidth,
        `gebruikers/${TEACHER}.json`,
      ),
    )
    .toBe(620);

  // The input grows with its text up to 7 lines, then scrolls.
  const input = panel.getByRole('textbox', { name: 'Bericht' });
  const height = async () => (await input.boundingBox())!.height;
  await input.fill('regel');
  const one = await height();
  await input.fill(Array.from({ length: 5 }, (_, i) => `regel ${i + 1}`).join('\n'));
  const five = await height();
  // Two lines at least (rows=2), five lines for five.
  expect(five).toBeGreaterThan(one * 1.8);
  await input.fill(Array.from({ length: 12 }, (_, i) => `regel ${i + 1}`).join('\n'));
  const twelve = await height();
  expect(twelve).toBeGreaterThan(five);
  expect(await input.evaluate((el) => el.scrollHeight > el.clientHeight + 1)).toBe(true);
  const lines = await input.evaluate((el) => {
    const cs = getComputedStyle(el);
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    return Math.round((el.clientHeight - pad) / parseFloat(cs.lineHeight));
  });
  expect(lines).toBe(7);

  // Double click: back to 380 px.
  await handle.dblclick();
  await expect(handle).toHaveAttribute('aria-valuenow', '380');
  expect(errors).toEqual([]);
});

test('a follow-up message shows its status card at once; long step titles are cut off', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const frame = await openClaude(page);
  await withMock(page, (m) => {
    m.ai.stepDelayMs = 300;
  });
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  const input = panel.getByRole('textbox', { name: 'Bericht' });
  await input.fill('Voeg een regel toe');
  await panel.getByRole('button', { name: 'Versturen' }).click();
  await expect(panel.locator('.ai-diff-card')).toContainText('Voorstel');

  const long = `Uitvoeren: typst compile C:/Users/${'heel-lange-mapnaam-'.repeat(8)}/opdracht.typ`;
  await withMock(
    page,
    (m, title) => {
      m.ai.nextTurn = {
        events: [
          { kind: 'step', step: 'command', title, detail: null },
          { kind: 'stepOutput', text: 'error: niet gevonden', error: true },
          { kind: 'step', step: 'check', title: 'Opdracht controleren', detail: null },
          { kind: 'text', text: 'Klaar.' },
        ],
      };
    },
    long,
  );
  await input.fill('En nog een regel');
  await panel.getByRole('button', { name: 'Versturen' }).click();
  const status = panel.locator('.ai-status-card');
  await expect(status).toBeInViewport();
  await status.getByRole('button', { name: 'Volledig transcript' }).click();
  const title = status.locator('.ai-step-title', { hasText: 'Uitvoeren' });
  await expect(title).toHaveAttribute('title', long);
  // Cut off, and nothing in the chat scrolls sideways.
  expect(await title.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  const messages = panel.locator('.ai-messages');
  expect(await messages.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(panel.locator('.ai-diff-card')).toContainText('Voorstel');
  expect(errors).toEqual([]);
});

test('the answer is rendered as Markdown; HTML in it stays text', async ({ page }) => {
  const errors = watchErrors(page);
  const frame = await openClaude(page);
  await withMock(page, (m) => {
    m.ai.nextTurn = {
      answer: [
        '## Wat ik deed',
        '',
        'Ik heb **twee** dingen aangepast:',
        '',
        '1. `opgave_punten` verhoogd',
        '2. een *nieuwe* vraag',
        '',
        '```typst',
        '#vraag[Leg uit.]',
        '```',
        '',
        '<img src=x onerror="document.title=1">',
      ].join('\n'),
    };
  });
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  await panel.getByRole('textbox', { name: 'Bericht' }).fill('Pas iets aan');
  await panel.getByRole('button', { name: 'Versturen' }).click();
  const answer = panel.locator('.ai-msg.is-ai .ai-md');
  await expect(answer.locator('h5')).toHaveText('Wat ik deed');
  await expect(answer.locator('strong')).toHaveText('twee');
  await expect(answer.locator('ol > li')).toHaveCount(2);
  await expect(answer.locator('li code')).toHaveText('opgave_punten');
  await expect(answer.locator('em')).toHaveText('nieuwe');
  await expect(answer.locator('pre code')).toHaveText('#vraag[Leg uit.]');
  await expect(answer.locator('img')).toHaveCount(0);
  await expect(answer).toContainText('<img src=x');
  await shot(page, '06-markdown');
  expect(errors).toEqual([]);
});

test('diff card: applied keeps Bekijken (read-only); older proposals get a status line; reopen and undo', async ({
  page,
}) => {
  const errors = watchErrors(page);
  let frame = await openClaude(page);
  let panel = frame.getByRole('region', { name: 'AI-assistent' });
  const send = async (text: string) => {
    await panel.getByRole('textbox', { name: 'Bericht' }).fill(text);
    await panel.getByRole('button', { name: 'Versturen' }).click();
    await expect(panel.locator('.ai-status-card')).toHaveCount(0);
  };
  const card = () => panel.locator('.ai-diff-card');
  const statuses = () => panel.locator('.ai-proposal-status > span:first-of-type');

  // 1. Applied: files, Ongedaan maken and a read-only Bekijken.
  await send('Eerste');
  await card().getByRole('button', { name: 'Toepassen' }).click();
  await expect(card()).toContainText('Toegepast: 1 wijziging');
  await expect(card().getByRole('button', { name: 'Ongedaan maken' })).toBeVisible();
  await expect(card()).toContainText('opdracht.typ');
  await card().getByRole('button', { name: 'Bekijken' }).click();
  const dialog = frame.getByRole('dialog', { name: 'Voorstel van Claude Code' });
  await expect(dialog).toContainText('Toegepast');
  await expect(dialog.getByRole('button', { name: /^Toepassen/ })).toHaveCount(0);
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Sluiten' }).click();
  await expect(dialog).toHaveCount(0);

  // 2. A follow-up: the applied one becomes a status line, the new one has the card.
  await send('Tweede');
  await expect(statuses()).toHaveText(['Voorstel toegepast']);
  await expect(card()).toHaveCount(1);
  await expect(card().getByRole('button', { name: 'Toepassen' })).toBeVisible();

  // 3. Not applied, then replaced.
  await send('Derde');
  await expect(statuses()).toHaveText([
    'Voorstel toegepast',
    'Voorstel vervangen door een nieuwer voorstel',
  ]);

  // 4. Apply the newest, reopen: "Toegepast" with Bekijken, no Ongedaan maken.
  await card().getByRole('button', { name: 'Toepassen' }).click();
  await expect(card()).toContainText('Toegepast: 1 wijziging');
  const reopen = async () => {
    await frame.locator('#btn-app-title').click();
    frame = await openEditor(page);
    await frame.getByRole('button', { name: /^Claude Code/ }).click();
    panel = frame.getByRole('region', { name: 'AI-assistent' });
  };
  await reopen();
  await expect(card().locator('.ai-diff-applied-text')).toHaveText('Toegepast');
  await expect(card().getByRole('button', { name: 'Bekijken' })).toBeVisible();
  await expect(card().getByRole('button', { name: 'Ongedaan maken' })).toHaveCount(0);
  await expect(statuses()).toHaveCount(2);

  // 5. Undo clears the history's "applied": after reopening the card offers Toepassen again.
  await send('Vierde');
  await card().getByRole('button', { name: 'Toepassen' }).click();
  await card().getByRole('button', { name: 'Ongedaan maken' }).click();
  await expect(card().getByRole('button', { name: 'Toepassen' })).toBeVisible();
  await reopen();
  await expect(card().getByRole('button', { name: 'Toepassen' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the last applied change keeps Ongedaan maken after a new message (decision 229, m22)', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const frame = await openClaude(page);
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  const send = async (text: string) => {
    await panel.getByRole('textbox', { name: 'Bericht' }).fill(text);
    await panel.getByRole('button', { name: 'Versturen' }).click();
    await expect(panel.locator('.ai-status-card')).toHaveCount(0);
  };
  const card = panel.locator('.ai-diff-card');
  const status = panel.locator('.ai-proposal-status');
  const before = await frame.locator('.cm-content').innerText();
  await send('Eerste');
  await card.getByRole('button', { name: 'Toepassen' }).click();
  await expect(frame.locator('.cm-content')).toContainText('Voorgesteld door de AI (mock)');

  await send('Tweede');
  await expect(status).toHaveCount(1);
  await expect(status).toContainText('Voorstel toegepast');
  await status.getByRole('button', { name: 'Ongedaan maken' }).click();
  await expect(frame.locator('.cm-content')).not.toContainText('Voorgesteld door de AI');
  expect(await frame.locator('.cm-content').innerText()).toBe(before);
  await expect(status).toHaveText('Voorstel vervangen door een nieuwer voorstel');
  await expect(card.getByRole('button', { name: 'Toepassen' })).toBeVisible();
  const undos = await withMock(
    page,
    (m) => m.ai.calls.filter((c) => c.method === 'undoImages').length,
  );
  expect(undos).toBe(1);
  expect(errors).toEqual([]);
});

// Review 32 m3: typing during the apply round trip is kept; the hunk lands on the new text.
test('Toepassen keeps what the teacher typed while it applied', async ({ page }) => {
  const errors = watchErrors(page);
  const frame = await openClaude(page);
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  await panel.getByRole('textbox', { name: 'Bericht' }).fill('Voeg een regel toe');
  await panel.getByRole('button', { name: 'Versturen' }).click();
  const card = panel.locator('.ai-diff-card');
  await expect(card.getByRole('button', { name: 'Toepassen' })).toBeVisible();
  // The first apply waits until the typing is done, however long that takes. With a fixed delay a
  // slow browser was still typing during every try, and the card then rightly gives up.
  await withMock(page, (m) => {
    const w = window as unknown as { __los: () => void };
    const wacht = new Promise<void>((r) => (w.__los = r));
    const real = m.ai.apply.bind(m.ai);
    m.ai.apply = async (...a) => {
      m.ai.apply = real;
      const result = await real(...a);
      await wacht;
      return result;
    };
  });
  await card.getByRole('button', { name: 'Toepassen' }).click();
  // During the round trip: type at the start of the text.
  await frame.locator('.cm-content').click();
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('// getypt tijdens toepassen\n');
  await expect(frame.locator('.cm-content')).toContainText('getypt tijdens toepassen');
  await expect(card).not.toContainText('Toegepast');
  await page.evaluate(() => (window as unknown as { __los: () => void }).__los());
  await expect(card).toContainText('Toegepast: 1 wijziging');
  await expect(frame.locator('.cm-content')).toContainText('getypt tijdens toepassen');
  await expect(frame.locator('.cm-content')).toContainText('Voorgesteld door de AI (mock)');
  const applies = await withMock(
    page,
    (m) => m.ai.calls.filter((c) => c.method === 'apply').length,
  );
  expect(applies).toBeGreaterThan(1);
  expect(errors).toEqual([]);
});

// Review 32 m4, m5: Toepassen stores the images with the save of the text, not before; an image
// on a placeholder's name is not in the default choice.
test('images are stored with the save; a placeholder image only by choice', async ({ page }) => {
  const errors = watchErrors(page);
  const frame = await openClaude(page);
  await withMock(page, (m) => {
    m.ai.proposalImages = [
      { path: 'images/grafiek.png', new: true, source: 'x', placeholder: false },
      { path: 'images/foto.png', new: false, source: 'y', placeholder: true },
    ];
    // The proposed text names the new image (review 40 M2: only named images are stored).
    m.ai.nextTurn = { append: '\n// figuur: images/grafiek.png\n' };
  });
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  await panel.getByRole('textbox', { name: 'Bericht' }).fill('Maak een grafiek');
  await panel.getByRole('button', { name: 'Versturen' }).click();
  const card = panel.locator('.ai-diff-card');
  await card.getByRole('button', { name: 'Toepassen' }).click();
  await expect(card).toContainText('Toegepast');
  const calls = () =>
    withMock(page, (m) =>
      m.ai.calls
        .filter((c) => c.method === 'apply' || c.method === 'commitImages')
        .map((c) => [c.method, c.args.at(-1)]),
    );
  await expect.poll(calls).toEqual([
    ['apply', ['images/grafiek.png']],
    ['commitImages', ['images/grafiek.png']],
  ]);

  // Undo, then Voorstel bekijken: the placeholder image is off, labelled.
  await card.getByRole('button', { name: 'Ongedaan maken' }).click();
  await card.getByRole('button', { name: 'Bekijken' }).click();
  const dialog = frame.getByRole('dialog', { name: 'Voorstel van Claude Code' });
  await expect(dialog).toContainText('vervangt een afbeelding die de AI niet heeft gezien');
  await expect(
    dialog.getByRole('checkbox', { name: 'Afbeelding images/foto.png toevoegen' }),
  ).not.toBeChecked();
  await expect(
    dialog.getByRole('checkbox', { name: 'Afbeelding images/grafiek.png toevoegen' }),
  ).toBeChecked();
  expect(errors).toEqual([]);
});

// Review 40 M2, m4: an image the saved text does not name is not stored; an image that cannot
// be stored does not stop the text from being saved.
test('only images the text names are stored; a failed store keeps the text', async ({ page }) => {
  const errors = watchErrors(page);
  const frame = await openClaude(page);
  await withMock(page, (m) => {
    m.ai.proposalImages = [{ path: 'images/los.png', new: true, source: 'x', placeholder: false }];
  });
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  const card = panel.locator('.ai-diff-card');
  await panel.getByRole('textbox', { name: 'Bericht' }).fill('Iets');
  await panel.getByRole('button', { name: 'Versturen' }).click();
  await card.getByRole('button', { name: 'Toepassen' }).click();
  await expect(card).toContainText('Toegepast');
  await expect(frame.locator('#editor-status')).toContainText('Opgeslagen');
  const commits = () =>
    withMock(page, (m) => m.ai.calls.filter((c) => c.method === 'commitImages').length);
  expect(await commits()).toBe(0);

  // Named, but the store fails: the text is saved anyway, the card says so.
  await card.getByRole('button', { name: 'Ongedaan maken' }).click();
  await withMock(page, (m) => {
    m.ai.proposalImages = [{ path: 'images/los.png', new: true, source: 'x', placeholder: false }];
    m.ai.failCommit = true;
    m.ai.nextTurn = { append: '\n// figuur: images/los.png\n' };
  });
  await panel.getByRole('textbox', { name: 'Bericht' }).fill('Nog eens');
  await panel.getByRole('button', { name: 'Versturen' }).click();
  await card.getByRole('button', { name: 'Toepassen' }).click();
  await expect(card).toContainText('De afbeeldingen zijn nog niet opgeslagen');
  await expect(frame.locator('#editor-status')).toContainText('Opgeslagen');
  expect(errors).toEqual([]);
});

test('Voorstel bekijken: a long proposal scrolls; the preview resizes and zooms (hotfix 0.38)', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const frame = await openClaude(page);
  const lines = Array.from({ length: 120 }, (_, i) => `// Regel ${i + 1} van het voorstel`);
  await withMock(page, (m, append) => (m.ai.nextTurn = { append }), `\n${lines.join('\n')}\n`);
  const panel = frame.getByRole('region', { name: 'AI-assistent' });
  await panel.getByRole('textbox', { name: 'Bericht' }).fill('Veel');
  await panel.getByRole('button', { name: 'Versturen' }).click();
  await panel.locator('.ai-diff-card').getByRole('button', { name: 'Bekijken' }).click();
  const dialog = frame.getByRole('dialog', { name: 'Voorstel van Claude Code' });
  await expect(dialog.getByRole('img', { name: 'Pagina 1' })).toBeVisible();

  // The hunks keep their full height; the middle panel scrolls instead of squeezing them.
  const hunks = dialog.locator('.ai-review-hunks');
  const sizes = await hunks.evaluate((el) => ({
    scroll: el.scrollHeight,
    client: el.clientHeight,
    clipped: [...el.querySelectorAll<HTMLElement>('.ai-hunk')].some(
      (h) => h.scrollHeight > h.clientHeight + 1,
    ),
  }));
  expect(sizes.scroll).toBeGreaterThan(sizes.client);
  expect(sizes.clipped).toBe(false);
  await shot(page, '07-review-long');
  await hunks.evaluate((el) => (el.scrollTop = el.scrollHeight));
  await expect(dialog.getByText('// Regel 120 van het voorstel').last()).toBeInViewport();

  // The separator between the hunks and the preview: keys, drag, double click.
  const preview = dialog.getByRole('complementary', { name: 'PDF-voorbeeld' });
  const handle = dialog.getByRole('separator', { name: 'Breedte voorbeeld' });
  await expect(handle).toHaveAttribute('aria-valuenow', '380');
  await handle.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(handle).toHaveAttribute('aria-valuenow', '400');
  const box = (await handle.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 100, y, { steps: 5 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute('aria-valuenow', '500');
  expect(Math.round((await preview.boundingBox())!.width)).toBe(500);
  await handle.dblclick();
  await expect(handle).toHaveAttribute('aria-valuenow', '380');

  // Zoom: in, out, back to 100 %; the page grows with it.
  const page1 = dialog.getByRole('img', { name: 'Pagina 1' });
  const zoomText = dialog.locator('.ai-review-zoom-level');
  await expect(zoomText).toHaveText('100%');
  const before = (await page1.boundingBox())!.width;
  await dialog.getByRole('button', { name: 'Inzoomen' }).click();
  await dialog.getByRole('button', { name: 'Inzoomen' }).click();
  await expect(zoomText).toHaveText('150%');
  await shot(page, '08-review-zoomed');
  await expect.poll(async () => (await page1.boundingBox())!.width).toBeGreaterThan(before * 1.4);
  // Wider than the panel: it scrolls sideways.
  expect(
    await dialog.locator('.ai-review-pages').evaluate((el) => el.scrollWidth > el.clientWidth),
  ).toBe(true);
  await dialog.getByRole('button', { name: 'Uitzoomen' }).click();
  await expect(zoomText).toHaveText('125%');
  await zoomText.click(); // back to 100 %
  await expect(zoomText).toHaveText('100%');
  // Ctrl + wheel over the pages zooms too.
  await page1.hover();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  await expect(zoomText).toHaveText('125%');
  expect(errors).toEqual([]);
});
