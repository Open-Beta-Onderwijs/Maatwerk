# Review: step 49, Login categories and Gebruikers colours

Reviewer: fresh-context subagent, 2026-12-07. Scope: `git diff step-48..HEAD` on
`step/49-login-colours`, without the PNG baselines and `docs/phase-2/design/mocks/*.dc.html`. I
checked the code against PLAN-2 step 49 (F-43, V-13, decisions 130-131), the design spec
`docs/phase-2/design/step-49-login.md`, the user's answers of 2026-12-06 and 2026-12-07 in
`docs/STATE.md` (they win over the spec) and `CLAUDE.md`. I did not rely on the commit messages.
I ran no tests and no builds; every finding comes from reading the code. The tree is unchanged
apart from this file.

## Summary

The login rebuild is clean and matches the design and the user's answers.

- **Lines and order.** `loginGroups` (`domain/login.ts`) gives Docenten (sorted on voornaam,
  then achternaam without the tussenvoegsel, `nl` collator), one "Sectievoorzitter &
  -secretaris" group, Gast and Beheer. Empty groups disappear. A teaching voorzitter has two
  tiles (round and square). Vak tiles are alphabetical in both states.
- **Captions and avatar.** The caption is `roleLabel` (Docent, Voorzitter, Secretaris, Gast,
  Beheerder), also in the PIN block. The avatar shows the afkorting, else the initials, "G" for
  the gast.
- **Markup.** Every name, afkorting, caption, label and id in the new `innerHTML` goes through
  `esc` (`userHtml`, `groupHtml`, `avatarHtml`, the Gebruikers card). No inline `style=`
  attributes: the track and the stagger index use the CSSOM.
- **Keyboard.** One Tab stop per `[data-line]`, arrows, Home/End and a letter jump within a
  line, the stop follows `focusin`, `back()` refocuses the source tile.
- **Band.** `scroll.ts` measures layout boxes, not `scrollHeight`, so the entry transforms do
  not count. The panel has a fixed size (absolute, top and bottom), so the `ResizeObserver`
  cannot loop.
- **Admin edit, data safety.** The form spreads the record it was opened with, so `pinHash`,
  `recoveryCodeHashes`, `preferences` and `berichtenGelezen` stay. `schoolsoort` and `vakken`
  are kept for the admin, `isAdmin` and `actief` too. The save passes `_meta.rev` (CAS).
  `rights::check_user_write` lets the Beheer role write `gebruikers/admin.json` and refuses any
  write that changes `pinHash` or `recoveryCodeHashes`, for everyone. The PIN change goes
  through the core's `changePinFlow` and puts the written record in the cache, so a later edit
  spreads the new hash. The e2e checks this.
- **Architecture.** No grade numbers; no core or Tauri change. No hard-coded "Administrator" or
  "ADM" is left in UI code (only the core's seed in `storage/mod.rs:843-846`, as intended).
- **Berichten.** `authorName` adds " (Beheerder)" in the thread (author, quote, reply bar) and
  the menu, also in the editor iframe (it gets `isAdmin`).

Counts: 0 blocker, 2 major, 5 minor, 6 nit.

## Major

### M1. The admin's new name, afkorting, kleur and photo do not show in its own session

`ui/src/modals/gebruiker-edit.ts:243`, `ui/src/store/users.ts:87-91`,
`ui/src/shell/user-badge.ts:42,91,128-140`.

- **Evidence:**
  - The user asked that the admin's name shows everywhere its name shows today (STATE,
    2026-12-07).
  - The admin edits its own record in Gebruikers. `Store.upsertUser` calls `putUser`, which
    only replaces the entry in the cached list. It does not call `cacheUser`, so the active
    user (`replaceActiveUser`) keeps the old record, and `changed()` is not signalled.
  - The top bar avatar is drawn once at login (`drawAvatar`, line 91). The user menu reads
    `Store.getActiveUser()` (`fullName(user)`, line 137).
  - So after "Administrator" becomes "Mila Kramer", the top bar still shows "ADM" in the old
    colour and photo, and the user menu still says "Administrator", until the next login. Open
    Berichten views keep their `users` map until something else reloads them.
  - The e2e (`accounts.spec.ts`, the new admin test) only checks the login tile after a logout,
    so it does not see this.
- **Fix:** in `upsertUser`, call `cacheUser(saved)` instead of `putUser` (it replaces the active
  user when the ids match and signals the change). Redraw the top bar badge when the active
  user's record changes, for example an exported `refreshUserBadge()` in `user-badge.ts`
  called from the Gebruikers `onSaved` when `saved.id` is the session's id.
- **Test:** extend the admin e2e: after the save, the top bar avatar reads "MKR" and the user
  menu shows "Mila Kramer", without a logout.

### M2. The Gebruikers CSV import refuses a teacher whose afkorting equals the admin's

`ui/src/domain/gebruikers-import.ts:151-155,170`.

- **Evidence:**
  - The user allowed the admin to take the same afkorting as a teacher (STATE, 2026-12-07; for
    example a teacher who is also the admin).
  - `planUserImport` maps every user, the admin included, by afkorting. A CSV row whose
    afkorting matches the admin is skipped with "Afkorting van de beheerder".
  - Before step 49 the admin was always "ADM", so this rule only blocked rows that meant the
    admin. Now, once the admin renames itself to a teacher's afkorting, that teacher can no
    longer be updated or re-activated through the import, and the row is listed as skipped.
  - `matchDocenten` (`csv-import.ts:157`) already leaves the admin out, so the groups import is
    fine.
- **Fix (behaviour choice, ask the user):** leave the admin out of `byAfkorting`, so a row
  matches the teacher. Keep a refusal only for a row that matches nobody but the admin's
  afkorting, or drop it and let such a row create a new teacher. Add a Vitest with an admin and
  a teacher that share an afkorting.

## Minor

### m1. A user file without a voornaam and afkorting breaks the login for its vak

`ui/src/domain/login.ts:210`.

- **Evidence:** `loginInitials` calls `u.voornaam.trim()` without `?.`. `renderStartup` casts
  every user file to `LoginUser`, and the core does not require a voornaam. The old login used
  `avatarInitials`, which reads `user.voornaam?.trim()`. A hand-edited or partly synced user
  file without both fields now throws in `selectVak`, so choosing that teacher's vak does
  nothing. `tileName` gives ", docent" for the same file.
- **Fix:** `u.voornaam?.trim()`, and fall back to the id in `tileName` when the name is empty.
  Add the case to `login.test.ts`.

### m2. A four- or five-letter afkorting is too big on the login tiles

`ui/src/styles/login.css:374-381`.

- **Evidence:** `.login-user .avatar.avatar--80` (specificity 0,3,0) sets the font to 30% of the
  avatar, and only `[data-len='3']` gets 25%. The generic rules `.avatar[data-len='4']` (25%)
  and `[data-len='5']` (21%) in `avatar.css:79-84` lose against it. The edit form allows five
  letters (`maxlength="5"`). Five bold letters at 24 px do not fit the 74 px inside the ring
  (64 px avatar below 1100 px: worse). Before this step the generic rules applied.
- **Fix:** add `[data-len='4']` and `[data-len='5']` rules under the login selector (about 22%
  and 19%), or limit the 30% override to `[data-len='1']` and `[data-len='2']`. Add a fixture
  user with a five-letter afkorting to a visual or e2e check.

### m3. The design spec still describes the replaced captions and avatar text

`docs/phase-2/design/step-49-login.md:68-81` (2.3), `:129-133` (5).

- **Evidence:** the file calls itself the source of truth. It still says: initials of two
  letters ("Beheerder ADM"), the teacher caption is the afkorting with letter-spacing, Gast and
  Beheerder have no caption, and the accessible name of the admin is "Beheerder, beheer". The
  user's answer of 2026-12-07 replaced all of these, and the code follows the answer. The admin
  edit in Gebruikers is not in any spec.
- **Fix:** add a dated note to 2.3 and 5 (afkorting in the avatar, title as caption, the admin's
  own name in the accessible name), and a line on the admin card in the Gebruikers spec (README
  4.9).

### m4. Test gaps around the new layout and keyboard

`ui/e2e/login.spec.ts:181-328`, `ui/src/screens/login/keys.ts`, `ui/src/screens/login/scroll.ts`.

- **Evidence:**
  - No e2e at a window below 1100 px (spec 1, 2 and 7: 84 px tiles, the vak clamp, the panel
    top). The design names 1024 x 700 and 900 x 600 as checked sizes.
  - No e2e for ArrowUp and ArrowDown in a wrapped Docenten line (the band test has 34
    teachers, so a wrapped line is there).
  - No e2e that "Andere gebruiker" or Esc makes the source tile the line's Tab stop again.
  - `keys.ts` and `scroll.ts` have no Vitest; `nextByLetter` and the track arithmetic are easy
    to test in jsdom with stubbed rects.
  - The new tests wait on Playwright assertions, not on timeouts, so I see no flakiness risk.
- **Fix:** add the three e2e cases (the band test can take the arrow keys) and small unit tests
  for `nextByLetter` and the thumb size and position.

### m5. The roving tabindex lines have no composite role

`ui/src/screens/login/login.ts:110-117`.

- **Evidence:** the lines are plain `<div data-line>`. A screen reader user who tabs in hears
  one tile and the section heading, but nothing says the arrow keys reach the other tiles; the
  other tiles have `tabindex="-1"`. The Gast/Beheer line spans two sections, so it has no
  single label.
- **Fix:** give each `[data-line]` `role="toolbar"` (it announces arrow-key navigation) with an
  `aria-label` ("Docenten", "Sectievoorzitter en -secretaris", "Gast en beheer"), or
  `role="group"` with the same labels plus a visually hidden hint.

## Nits

- **n1.** `ui/src/screens/login/keys.ts:39`: `want` is not NFD-normalised like the names, so
  typing "é" never matches "Émile". Normalise and strip the marks on both sides.
- **n2.** `ui/src/domain/login.ts:207-212` duplicates `avatarInitials` and upper-cases where the
  other avatars do not: a lower-case afkorting reads "<I>" at the login and "<i>" in the top
  bar (`quirks.spec.ts` U7). Build on `avatarInitials` and keep the case consistent.
- **n3.** `ui/src/screens/login/scroll.ts:11`: `LINE_GAP = 24` repeats the `margin-top` of
  `.login-row--second`. Read the computed margin instead, so a CSS change cannot desync the band
  decision.
- **n4.** `ui/e2e/views.ts:172`: `edit-user` by index 2 depends on the card order. Select the
  fixture teacher by `data-id`.
- **n5.** `ui/src/domain/login.ts:73`: the gast ring `#6b7280` is not in `DARK_RING_LIFT`
  (`avatar.ts:63`); spec 6 gives the gast ring `#8A94A6` on dark.
- **n6.** `ui/src/screens/gebruikers.ts:62-64,114-117`: "Pincode wijzigen" changes the session's
  PIN, whatever card it sits on. With one admin that is the same account. Render the button
  only when `user.id` is the active user's id, so a second admin file can never get a button
  that changes someone else's PIN.

## Resolution (implementer, 2026-12-07)

- **M1** fixed: `Store.upsertUser` replaces the active user when it saves the session's own
  record, and Gebruikers redraws the top bar avatar and tooltip (`refreshUserBadge`) after the
  edit form saves. The admin e2e in `accounts.spec.ts` checks the top bar shows "MKR" before
  logging out. Open Berichten views keep their user map until reopened (backlog).
- **M2** fixed by the user's choice (2026-12-07): the CSV import never matches the admin, so a
  row with the admin's afkorting updates, reactivates or creates the teacher. Vitest
  "never matches the admin".
- **m1** fixed (`voornaam?.trim()`). **m2** fixed: login sizes for 4 and 5 letters.
  **m3** fixed: spec 2.3 and 5 describe the titles, the afkorting avatar and the admin card.
  **m5** fixed: each line is a labelled `role="toolbar"`.
- **m4** to the backlog.
- **n1**, **n4**, **n5**, **n6** fixed. **n2**, **n3** to the backlog.
