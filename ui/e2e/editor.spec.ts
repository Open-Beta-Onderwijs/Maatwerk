// SPDX-License-Identifier: AGPL-3.0-or-later

// The editor on the live compile session (Step 8b), against the MockApi's
// MockEditor (ui/src/bridge/mock/mock-editor.ts): changed pages only,
// diagnostics in CodeMirror, vragen panel, autocomplete, hover, Ctrl+click,
// preview <-> source jumps, the watchdog message, main.typ/lib.typ tabs with
// "Herstel standaardversie" and "Bekijk verschillen".

import { expect, test, type FrameLocator, type Page } from '@playwright/test';
import { login, openOpdrachtEditor, watchErrors, withMock } from './helpers';

async function openEditor(page: Page): Promise<{ frame: FrameLocator; id: string }> {
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await openOpdrachtEditor(page);
  const frame = page.frameLocator('#editor-frame');
  await expect(frame.locator('.cm-content')).toBeVisible();
  const src = await page.locator('#editor-frame').getAttribute('src');
  const id = new URLSearchParams(src!.split('?')[1]).get('id')!;
  await expect(frame.locator('.svg-page').first()).toBeVisible();
  return { frame, id };
}

/** Replaces the whole editor text by typing it (CodeMirror sees real input). */
async function setText(page: Page, frame: FrameLocator, text: string): Promise<void> {
  await frame.locator('.cm-content').click();
  // Delete through CodeMirror's keymap, then one input event (fast, no auto-closing
  // brackets). Typing over a multi-line selection natively makes Chrome insert styled spans,
  // which the strict CSP reports. The text is empty in between and a slow runner may compile
  // that: steps that check a kept preview add to the text instead (step 16a, macOS CI).
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  await page.keyboard.insertText(text);
}

test('the preview shows only the changed pages and keeps them on errors', async ({ page }) => {
  const errors = watchErrors(page);
  const { frame } = await openEditor(page);
  await setText(page, frame, 'Eerste\n#pagebreak()\nTweede');
  await expect(frame.locator('.svg-page')).toHaveCount(2);
  const first = await frame.locator('.svg-page').first().getAttribute('data-hash');

  // Type at the end (no compile of an emptied text in between).
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type(', anders');
  await expect(frame.locator('.svg-page').nth(1)).toContainText('Tweede, anders');
  expect(await frame.locator('.svg-page').first().getAttribute('data-hash')).toBe(first);
  const sent = await withMock(page, (m) => m.editor.updates.at(-1)!.pages.map((p) => p.index));
  expect(sent).toEqual([1]);

  // An error: diagnostics in the editor and the status bar, the preview stays. One edit at
  // the end, so no other text is compiled in between.
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.insertText(' #fout');
  await expect(frame.locator('.cm-lintRange-error')).toHaveText('fout');
  await expect(frame.locator('#btn-render-error')).toHaveText('Fout bij renderen');
  await frame.locator('#btn-render-error').click();
  await expect(frame.locator('#error-popover')).toContainText(
    'opdracht.typ:3:17: unknown variable',
  );
  await expect(frame.locator('.svg-page')).toHaveCount(2);
  await expect(frame.locator('.svg-page').nth(1)).toContainText('Tweede, anders');

  await setText(page, frame, 'Hersteld');
  await expect(frame.locator('.svg-page')).toHaveCount(1);
  await expect(frame.locator('.cm-lintRange-error')).toHaveCount(0);
  await expect(frame.locator('#btn-render-error')).toHaveCount(0);

  // Backlog 6a: a warning outside the open file (a box for a glyph, in lib.typ) shows in the
  // status pill instead of only in the console.
  await setText(page, frame, 'Een teken \u{E000} zonder font');
  await expect(frame.locator('#btn-render-error')).toHaveText(/opgeslagen · 1 waarschuwing$/i);
  await frame.locator('#btn-render-error').click();
  await expect(frame.locator('#error-popover')).toContainText(
    'waarschuwing: lib.typ:1:1: no font can display',
  );
  await setText(page, frame, 'Hersteld');
  await expect(frame.locator('#btn-render-error')).toHaveCount(0);
  expect(errors).toEqual([]);
});

/** Number of `editorUpdate` calls the mock has seen. */
function editorUpdates(page: Page): Promise<number> {
  return withMock(page, (m) => m.calls.filter((c) => c[0] === 'editorUpdate').length);
}

/**
 * Types `text` and waits until the mock holds it, so a paused fake clock can run its compile.
 * The edit reaches the host by postMessage (real time): advancing the clock before it arrives
 * leaves the compile timer unrun (Windows CI, steps 44c and 45).
 */
async function setTextSent(page: Page, frame: FrameLocator, text: string): Promise<void> {
  const before = await editorUpdates(page);
  await setText(page, frame, text);
  await expect
    .poll(() =>
      withMock(
        page,
        (m, [from, len]) => {
          const sent = m.calls.filter((c) => c[0] === 'editorUpdate').slice(from);
          return sent.at(-1)?.[3] === len;
        },
        [before, text.length] as const,
      ),
    )
    .toBe(true);
}

test('new errors show after a pause in typing, a fix clears them at once', async ({ page }) => {
  const { frame } = await openEditor(page);
  // A paused fake clock: the 500 ms delay is measured in fake time, not against a busy runner's
  // wall clock (review 9 m7). The mock compiles on a 0 ms timer, so each step runs it by 1 ms.
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  await setTextSent(page, frame, 'Goed #fout');
  await page.clock.runFor(1);
  // The failed compile is there at once, its error only 500 ms after the last edit.
  await expect.poll(() => withMock(page, (m) => m.editor.updates.at(-1)!.ok)).toBe(false);
  await page.clock.runFor(450);
  await expect(frame.locator('.cm-lintRange-error')).toHaveCount(0);
  await page.clock.runFor(100);
  await expect(frame.locator('.cm-lintRange-error')).toHaveText('fout');
  // A good result clears it without waiting, and nothing comes back later.
  await setTextSent(page, frame, 'Goed');
  await page.clock.runFor(1);
  await expect(frame.locator('.cm-lintRange-error')).toHaveCount(0);
  await page.clock.runFor(1_000);
  await expect(frame.locator('.cm-lintRange-error')).toHaveCount(0);
});

test('the vragen panel lists labels, points and checks', async ({ page }) => {
  const { frame } = await openEditor(page);
  await setText(
    page,
    frame,
    '#opgave[#vraag(punten: 2, antwoord: [Veertig])[Hoeveel?]]\n' +
      '#opgave[#vraag(punten: 1.5, antwoord: [B])[x] #vraag()[y]]',
  );
  const button = frame.locator('#pv-vragen');
  await expect(button).toHaveText('⚠ Vragen: 3 · 3,5 p');
  await button.click();
  const panel = frame.locator('#vragen-panel');
  await expect(panel.locator('.vragen-row')).toHaveText([/^1\s*2\s*Veertig/, /^2a/, /^2b/]);
  await expect(panel.locator('.vragen-checks')).toContainText('Vraag 2b heeft geen punten.');
  await expect(panel.locator('.vragen-checks')).toContainText('Vraag 2b heeft geen antwoord.');
  // A row reached with the keyboard shows a focus ring (review 1.0 m68).
  await button.press('Tab');
  const first = panel.locator('.vragen-row').first();
  await expect(first).toBeFocused();
  await expect(first).toHaveCSS('outline-style', 'solid');

  await setText(page, frame, 'Alleen uitleg.');
  await expect(button).toHaveText('⚠ Vragen: 0 · 0 p');
  await expect(panel.locator('.vragen-checks')).toHaveText('De opdracht heeft geen vragen.');
});

test('autocomplete, hover and Ctrl+click come from the session', async ({ page }) => {
  const { frame } = await openEditor(page);
  await setText(page, frame, '#let mijn-blok = 1\n\n#mijn-blok\n');
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.type('#tab');
  const option = frame.locator('.cm-tooltip-autocomplete li', { hasText: 'table' });
  // A click, not Enter: results arrive on every keystroke and Enter could race the list.
  await option.click();
  await expect(frame.locator('.cm-content')).toContainText('#table()');

  await frame.locator('.cm-line', { hasText: '#table()' }).getByText('table').hover();
  await expect(frame.locator('.cm-typst-hover')).toHaveText('table: uitleg (mock)');

  // Ctrl+click on the use of `mijn-blok` selects its definition on line 1.
  await frame
    .locator('.cm-line')
    .nth(2)
    .click({ modifiers: ['ControlOrMeta'] });
  await expect
    .poll(() =>
      frame.locator('.cm-content').evaluate(() => {
        // Chromium has getSelection() on a shadow root; WebKit only on the document.
        const root = document.getElementById('cm-container')!.shadowRoot as unknown as Document;
        const sel = root.getSelection ? root.getSelection() : document.getSelection();
        return sel?.toString();
      }),
    )
    .toBe('mijn-blok');
});

test('a click in the preview moves the cursor to that line', async ({ page }) => {
  const { frame } = await openEditor(page);
  await setText(page, frame, 'Regel een\nRegel twee\nRegel drie');
  await expect(frame.locator('.svg-page')).toContainText('Regel drie');
  // force: WebKit hit-tests SVG text per glyph, so the centre (the space) hits the page
  // background; the app maps the click point, not the target.
  await frame.locator('.svg-page text', { hasText: 'Regel drie' }).click({ force: true });
  await expect
    .poll(() => withMock(page, (m) => m.calls.filter((c) => c[0] === 'editorJumpFromClick').length))
    .toBeGreaterThan(0);
  await expect(frame.locator('.cm-activeLine')).toHaveText('Regel drie');
});

test('a compile over the time limit reports the admin setting', async ({ page }) => {
  const { frame } = await openEditor(page);
  // Add to the text instead of replacing it: setText empties the text first and a slow runner
  // compiles that, which the mock shows as a page with only " 1" (flaky on CI and under load,
  // backlog "From Step 13"). The first compile gets a longer wait for the same reason.
  await frame.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.insertText('\nGoed');
  await expect(frame.locator('.svg-page').last()).toContainText('Goed', { timeout: 15_000 });
  await page.keyboard.insertText(' #traag');
  await frame.locator('#btn-render-error').click();
  await expect(frame.locator('#error-popover')).toContainText(
    'Het compileren duurde langer dan 30 seconden',
  );
  await expect(frame.locator('.svg-page').last()).toContainText('Goed');
});

/**
 * As in the Tauri app: tauri-plugin-dialog replaces window.confirm with an async
 * function, so a native confirm never stops anything (manual test M-OPD-9).
 */
async function tauriConfirm(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.confirm = (async () => true) as unknown as typeof window.confirm;
  });
}

test('lib.typ: warning, Bekijk verschillen and Herstel standaardversie', async ({ page }) => {
  await tauriConfirm(page);
  await login(page);
  // An older, changed lib.typ in the first opdracht.
  const id = await withMock(page, async (m) => {
    const all = (await m.readOpdrachten()) as { id: string }[];
    return all[0]!.id;
  });
  await withMock(
    page,
    (m, rel) => m.externalWriteText(rel, '// maatwerk-lib 1 (mock)\n// mijn aanpassing\n'),
    `opdrachten/${id}/lib.typ`,
  );
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await openOpdrachtEditor(page, id);
  const frame = page.frameLocator('#editor-frame');
  await expect(frame.locator('.cm-content')).toBeVisible();
  const tab = frame.locator('.file-tab[data-file="lib.typ"]');
  await expect(tab).toHaveClass(/needs-attention/);
  await tab.click();
  await expect(frame.locator('.cm-content')).toContainText('mijn aanpassing');
  const banner = frame.locator('#file-banner');
  await expect(banner).toContainText('Er is een nieuwere versie van lib.typ');
  await expect(banner).toContainText('bepaalt de opmaak');

  await banner.getByRole('button', { name: 'Bekijk verschillen' }).click();
  await expect(frame.locator('.diff-removed')).toHaveText([
    '- // maatwerk-lib 1 (mock)',
    '- // mijn aanpassing',
  ]);
  await expect(frame.locator('.diff-added')).toHaveText('+ // maatwerk-lib 2 (mock)');
  // The keyboard rules of a dialog (review 1.0 m58): focus in, Tab stays, Escape closes and
  // focus returns to the button that opened it.
  const closeDiff = frame.getByRole('button', { name: 'Sluiten' });
  await expect(closeDiff).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(closeDiff).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(frame.locator('#diff-modal')).toBeHidden();
  await expect(banner.getByRole('button', { name: 'Bekijk verschillen' })).toBeFocused();
  await banner.getByRole('button', { name: 'Bekijk verschillen' }).click();
  await closeDiff.click();

  // The app's own dialog asks first; "Annuleren" keeps my version (M-OPD-9).
  const dialog = page.locator('.dlg--confirm');
  await banner.getByRole('button', { name: 'Herstel standaardversie' }).click();
  await expect(dialog).toContainText(
    'De standaardversie van lib.typ vervangt de versie in deze opdracht',
  );
  await dialog.getByRole('button', { name: 'Annuleren' }).click();
  await expect(dialog).toBeHidden();
  await expect(frame.locator('.cm-content')).toContainText('mijn aanpassing');
  expect(await withMock(page, (m) => m.calls.map((c) => c[0]))).not.toContain('restoreProjectFile');

  await banner.getByRole('button', { name: 'Herstel standaardversie' }).click();
  await dialog.getByRole('button', { name: 'Herstellen' }).click();
  await expect(frame.locator('#editor-status')).toContainText(
    'Standaardversie van lib.typ hersteld',
  );
  await expect(frame.locator('.cm-content')).toHaveText('// maatwerk-lib 2 (mock)');
  expect(await withMock(page, (m, rel) => m.peek(rel), `opdrachten/${id}/lib.typ`)).toBe(
    '// maatwerk-lib 2 (mock)\n',
  );
  await expect(tab).not.toHaveClass(/needs-attention/);

  // Undo brings my version back; it is saved again.
  await frame.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+Z');
  await expect(frame.locator('.cm-content')).toContainText('mijn aanpassing');
  await expect
    .poll(() => withMock(page, (m, rel) => m.peek(rel), `opdrachten/${id}/lib.typ`))
    .toContain('mijn aanpassing');

  // Back to opdracht.typ: no banner.
  await frame.locator('.file-tab[data-file="opdracht.typ"]').click();
  await expect(banner).toBeHidden();
});

test('lib.typ: a current copy edited in the editor offers Bekijk verschillen', async ({ page }) => {
  // M-OPD-9: the button only showed for a copy that was already changed when the editor opened.
  await login(page);
  const id = await withMock(page, async (m) => {
    const all = (await m.readOpdrachten()) as { id: string }[];
    return all[0]!.id;
  });
  // The current bundled version (mock-api.ts LIB_TYP).
  await withMock(
    page,
    (m, rel) => m.externalWriteText(rel, '// maatwerk-lib 2 (mock)\n'),
    `opdrachten/${id}/lib.typ`,
  );
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await openOpdrachtEditor(page, id);
  const frame = page.frameLocator('#editor-frame');
  await expect(frame.locator('.cm-content')).toBeVisible();
  await expect(frame.locator('.file-tab[data-file="lib.typ"]')).not.toHaveClass(/needs-attention/);
  await frame.locator('.file-tab[data-file="lib.typ"]').click();
  const banner = frame.locator('#file-banner');
  await expect(banner).toContainText('bepaalt de opmaak');
  await banner.getByRole('button', { name: 'Bekijk verschillen' }).click();
  await expect(frame.locator('#diff-body')).toContainText('Geen verschillen');
  await frame.getByRole('button', { name: 'Sluiten' }).click();

  await frame.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.insertText('// mijn regel\n');
  await banner.getByRole('button', { name: 'Bekijk verschillen' }).click();
  await expect(frame.locator('.diff-removed')).toHaveText('- // mijn regel');
  await expect(frame.locator('#diff-body')).not.toContainText('Geen verschillen');
});

test('closing the editor closes the session', async ({ page }) => {
  const { frame } = await openEditor(page);
  await frame.locator('#btn-app-title').click();
  await expect(page.locator('#editor-overlay')).toBeHidden();
  const calls = await withMock(page, (m) => m.calls.map((c) => c[0]));
  expect(calls).toContain('editorOpen');
  expect(calls).toContain('editorClose');
});

// Backlog 8b "CSP report on native editing", checked in step 43: real typing over a multi-line
// selection makes Chromium (so WebView2) insert a styled span, which the strict CSP blocks and
// logs. CodeMirror rewrites that DOM: nothing visible, nothing reaches the teacher. Pinned here
// so another kind of error, or a report the app shows, is noticed.
test('typing over a multi-line selection: only the inline-style CSP log, nothing shown', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const { frame } = await openEditor(page);
  await frame.locator('.cm-content').click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('= Nieuw');
  await expect(frame.locator('.cm-content')).toContainText('= Nieuw');
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Enter');
  await page.keyboard.type('regel een\nregel twee');
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Shift+Home');
  await page.keyboard.type('vervangen');
  await expect(frame.locator('.cm-content')).toContainText('vervangen');
  const uiErrors = await withMock(page, (m) => m.uiErrors.join('\n'));
  expect(uiErrors).toBe('');
  // Chromium: "Applying inline style violates ... 'style-src 'self''"; WebKit words it differently.
  for (const e of errors) expect(e).toMatch(/style-src 'self'/);
});

// Step 53b, 086: the avatar in the editor opens the user menu over the editor, not on the
// Opdrachten overview; a click in the editor closes it again, and Uitloggen still logs out.
test('the user badge in the editor opens the user menu in the editor', async ({ page }) => {
  await login(page);
  await page.locator('.nav-btn[data-screen="opdrachten"]').click();
  await openOpdrachtEditor(page);
  const frame = page.frameLocator('#editor-frame');
  await expect(frame.locator('.cm-content')).toBeVisible();
  await frame.locator('#editor-badge-btn').click();
  await expect(page.locator('#user-menu')).toBeVisible();
  await expect(page.locator('#editor-overlay')).toBeVisible();
  // The menu is drawn on top of the editor.
  const box = (await page.locator('#user-menu').boundingBox())!;
  const topAt = await page.evaluate(
    ([x, y]) => document.elementFromPoint(x!, y!)?.closest('#user-menu') !== null,
    [box.x + box.width / 2, box.y + 20],
  );
  expect(topAt).toBe(true);
  // A click in the editor closes the menu; the editor stays.
  await frame.locator('.cm-content').click();
  await expect(page.locator('#user-menu')).toBeHidden();
  await expect(page.locator('#editor-overlay')).toBeVisible();
  // Uitloggen from the editor: the editor closes and the login screen shows.
  await frame.locator('#editor-badge-btn').click();
  await page.locator('#acc-logout').click();
  await expect(page.locator('#editor-overlay')).toBeHidden();
  await expect(page.locator('#topbar')).toBeHidden();
});

// Review 1.0 M18: the editor has the teacher's theme and accent, also when they change in the user
// menu while it is open. The page in the preview stays white paper.
test('the editor follows the theme and accent of the main window', async ({ page }) => {
  const { frame } = await openEditor(page);
  const look = (name: string) => frame.locator('html').getAttribute(name);
  expect([await look('data-theme'), await look('data-accent')]).toEqual(['light', 'blauw']);
  await expect(page.locator('#editor-frame')).toHaveCSS('opacity', '1');

  await frame.locator('#editor-badge-btn').click();
  await page.locator('#user-menu [data-theme-choice="dark"]').click();
  await page.locator('#user-menu [data-accent-choice="geel"]').click();
  await expect(frame.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(frame.locator('html')).toHaveAttribute('data-accent', 'geel');
  // --surface in dark, through the shadow root of CodeMirror too.
  await expect(frame.locator('.cm-editor')).toHaveCSS('background-color', 'rgb(29, 33, 40)');
  await expect(frame.locator('.svg-page').first()).toHaveCSS(
    'background-color',
    'rgb(255, 255, 255)',
  );
});
