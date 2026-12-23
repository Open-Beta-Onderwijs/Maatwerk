// SPDX-License-Identifier: AGPL-3.0-or-later

// The login screen (V-04, design spec 4.2, board 5). Three stages on one
// screen, no overlay:
//   start: the wordmark, "Kies je sectie" and a tile per sectie, in rows of seven (M3 board 113 A);
//   vak:   the tiles become a strip of small buttons, the sectie's users fade in: Docenten on the first line,
//          "Sectievoorzitter & -secretaris", Gast and Beheer on the second (step 49,
//          `docs/archive/phase-2/design/step-49-login.md`). When they do not fit, the second line is a
//          band pinned at the bottom and the Docenten scroll above it;
//   user:  the chosen avatar flies to the left of the PIN block (FLIP), the
//          rest fades out. "Andere gebruiker" plays it in reverse.
// Under prefers-reduced-motion the movement becomes a fade.

import { userMessage } from '../../bridge/errors';
import { esc } from '../../utils/html';
import { navigateTo } from '../../shell/nav';
import { endSession, showUserBadge } from '../../shell/user-badge';
import { toast } from '../../shell/toast';
import { setGuest } from '../../services/read-only';
import { avatarHtml, loadAvatarPhotos, readPhoto } from '../../components/avatar';
import {
  gastUser,
  loginGroups,
  loginInitials,
  rememberedTile,
  tileCaption,
  tileName,
  vakTiles,
  type LoginGroup,
  type LoginRole,
  type LoginTile,
  type LoginUser,
  type VakTile,
} from '../../domain/login';
import { wireLoginKeys } from './keys';
import { wireLoginScroll } from './scroll';
import { hideSplash } from '../../shell/splash';
import { Store } from '../../store';
import { applyUserLook } from '../../theme';
import { showAbout } from '../about';
import { backendLogoutDone, scoreSavesDone } from '../scores/session';
import { mountPinPanel } from './pin-panel';
import { sectieNaam } from '../../domain/vakken';

type Stage = 'start' | 'vak' | 'user';

const EASE = 'cubic-bezier(.2,.8,.2,1)';
const FLIGHT_MS = 600;
/** Entry stagger: from the 11th tile on, all start together (design 3). */
const STAGGER_CAP = 10;

const asset = (name: string) => new URL(`../../assets/brand/${name}`, import.meta.url).href;

function reducedMotion(): boolean {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function tileHtml(t: VakTile): string {
  const off = t.disabled
    ? ' disabled title="Nog geen gebruikers voor deze sectie"'
    : ` title="${esc(t.name)}"`;
  return `
    <button type="button" class="subject-card login-tile" data-subject="${esc(t.key)}"
            aria-pressed="false"${off}>
      <span class="subject-emoji" aria-hidden="true">${t.emoji}</span>
      <span class="subject-label">${esc(t.name)}</span>
      ${t.disabled ? '<span class="login-tile-none">nog geen gebruikers</span>' : ''}
    </button>`;
}

function userHtml(t: LoginTile): string {
  const { user: u, role } = t;
  // `data-voorzitter-id` / `data-secretaris-id` (not data-user-id) keep the
  // teacher's own badge the only one with their id.
  const idAttr =
    role === 'voorzitter' || role === 'secretaris' || role === 'gast'
      ? `class="user-badge badge-${role} login-user" data-${role}-id="${esc(u.id)}"`
      : `class="user-badge login-user" data-user-id="${esc(u.id)}"`;
  const name = tileName(t);
  const caption = tileCaption(t);
  // The visible name and caption are aria-hidden: the button's name says it all (design 5).
  return `
    <button type="button" ${idAttr} data-role="${role}" tabindex="-1"
            aria-label="${esc(name)}" title="${esc(name)}">
      ${avatarHtml(u, { size: 80, square: role !== 'docent', initials: loginInitials(u, role) })}
      <span class="badge-name" aria-hidden="true">${esc(u.voornaam)}</span>
      <span class="badge-caption" aria-hidden="true">${esc(caption)}</span>
    </button>`;
}

/** A line is one Tab stop with arrow keys inside: a toolbar says so (review 49 m5). */
const LINE_ROLE = 'role="toolbar"';

function groupHtml(g: LoginGroup): string {
  const id = `login-group-${g.key}`;
  const count =
    g.key === 'docenten' ? ` <span class="login-group-count">${g.tiles.length}</span>` : '';
  return `
    <section class="login-group" data-group="${g.key}" aria-labelledby="${id}">
      <h2 class="login-group-label" id="${id}"><span class="login-group-title">${esc(g.label)}</span>${count}</h2>
      <div class="login-group-users">${g.tiles.map(userHtml).join('')}</div>
    </section>`;
}

/**
 * Line 1: Docenten. Line 2: the role group, then Gast and Beheer (design 2.1). The arrow keys
 * move within a `[data-line]` and Tab stops once per line (user 2026-12-06): the role group is
 * one line, Gast and Beheer together another.
 */
function usersHtml(groups: LoginGroup[]): string {
  const of = (k: LoginGroup['key']) => groups.find((g) => g.key === k);
  const docenten = of('docenten');
  const bestuur = of('bestuur');
  const ga = [of('gast'), of('beheer')].filter((g): g is LoginGroup => !!g);
  const second = [
    bestuur
      ? `<div class="login-cell" data-line="bestuur" ${LINE_ROLE} aria-label="Sectievoorzitter en -secretaris">${groupHtml(bestuur)}</div>`
      : '',
    ga.length
      ? `<div class="login-cell login-cell--ga" data-line="ga" ${LINE_ROLE} aria-label="${esc(ga.map((g) => g.label).join(' en '))}">${ga.map(groupHtml).join('')}</div>`
      : '',
  ].join('');
  return `
    <div class="login-scroll">
      ${docenten ? `<div class="login-row" data-line="docenten" ${LINE_ROLE} aria-label="Docenten">${groupHtml(docenten)}</div>` : ''}
    </div>
    <div class="login-track" aria-hidden="true"><span class="login-thumb"></span></div>
    ${second ? `<div class="login-row login-row--second">${second}</div>` : ''}`;
}

function shellHtml(tiles: VakTile[]): string {
  return `
    <div class="login" data-stage="start">
      <div class="login-brand" aria-hidden="true">
        <img class="login-brand-icon theme-light-only" src="${asset('maatwerk-icon.svg')}" alt="" />
        <img class="login-brand-icon theme-dark-only" src="${asset('maatwerk-icon-dark.svg')}" alt="" />
      </div>
      <div class="login-mark">
        <img class="login-wordmark theme-light-only" src="${asset('maatwerk-wordmark.svg')}" alt="Maatwerk" />
        <img class="login-wordmark theme-dark-only" src="${asset('maatwerk-wordmark-dark.svg')}" alt="Maatwerk" />
        <p class="login-mark-hint">Kies je sectie</p>
      </div>
      <div class="login-tiles" role="group" aria-label="Sectie">${tiles.map(tileHtml).join('')}</div>
      <div class="login-users"></div>
      <div class="login-pin" hidden>
        <div class="login-hero-slot"></div>
        <form class="login-pin-form" aria-label="Inloggen"></form>
      </div>
      <button type="button" class="login-about" data-action="about">Over Maatwerk</button>
    </div>`;
}

/** The room beside the strip of small sectie buttons (login.css: its padding). */
const STRIP_SIDES = 168;
/** The chosen button with its name takes at most this much more than the others. */
const STRIP_NAME = 190;

/**
 * The rows of the sectie tiles, for login.css: on the start with seven or five in a row, and of
 * the strip after the choice, so the users stay below it when it wraps.
 */
function layoutTiles(root: HTMLElement, n: number): void {
  root.style.setProperty('--rows-7', String(Math.ceil(n / 7)));
  root.style.setProperty('--rows-5', String(Math.ceil(n / 5)));
  const strip = () => {
    const perRow = Math.max(1, Math.floor((window.innerWidth - STRIP_SIDES + 6) / 50));
    const rows = Math.ceil((n + Math.ceil(STRIP_NAME / 50)) / perRow);
    root.style.setProperty('--strip-rows', String(rows));
  };
  strip();
  const onResize = () => {
    if (root.isConnected) strip();
    else window.removeEventListener('resize', onResize);
  };
  window.addEventListener('resize', onResize);
}

/** Waits two frames, so a style set now is the start of a transition. */
function nextFrames(): Promise<void> {
  return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
}

/** translate + scale that puts a box of rect `to` on rect `from` (origin top left). */
function flipTransform(from: DOMRect, to: DOMRect): string {
  const s = to.width ? from.width / to.width : 1;
  return `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${s})`;
}

/**
 * After the backend accepted the login: the session, then Leerlingen. Also the demo's role
 * picker (`src/demo/role-picker.ts`), which logs in without a PIN.
 */
export async function enterApp(
  container: HTMLElement,
  fresh: LoginUser,
  role: LoginRole,
  subject: string,
): Promise<void> {
  const gast = role === 'gast';
  setGuest(gast);
  if (!gast) Store.cacheUser(fresh);
  // Score saves still queued belong to the previous user (review 3b M1).
  await scoreSavesDone();
  try {
    await startSession(fresh, role, subject);
  } catch (e) {
    // The backend accepted the login, a later step failed: no half session stays (review 1.0
    // m9, 08 m4). The caller shows the message.
    endSession();
    throw new Error(`Inloggen is niet gelukt. ${userMessage(e)}`, { cause: e });
  }
  navigateTo('leerlingen');
  // The PIN fields would clash with the ids of the "Pincode wijzigen" dialog.
  container.replaceChildren();
}

async function startSession(fresh: LoginUser, role: LoginRole, subject: string): Promise<void> {
  const gast = role === 'gast';
  Store.setActiveUser(
    fresh,
    role === 'voorzitter' || role === 'secretaris'
      ? { bestuur: subject, kind: role }
      : gast
        ? { gast: subject }
        : null,
  );
  // The teacher's own look (F-18) before the main screen is shown.
  applyUserLook(fresh);
  await Store.initSubject(subject);
  // Only a convenience for the next start: it never fails the login (08 m4).
  await Store.saveLastSession(subject, fresh.id).catch((e: unknown) =>
    console.warn('[login] last session', e),
  );
  await showUserBadge(fresh, subject);
}

export async function renderStartup(): Promise<void> {
  const container = document.getElementById('screen-startup') as HTMLElement;
  if (__MAATWERK_DEMO__) {
    // The demo: a role picker instead of vak tiles and PINs (decision 25).
    const { renderRolePicker } = await import('../../demo/role-picker');
    try {
      await renderRolePicker(container);
    } finally {
      hideSplash();
    }
    return;
  }
  try {
    const [users, session] = await Promise.all([
      Store.loadUsers(),
      Store.loadLastSession(),
      Store.loadSchool(),
    ]);
    // The login lists users with a name (every user file has one).
    mountLogin(container, users as LoginUser[], session?.lastSubject ?? null);
  } finally {
    hideSplash();
  }
}

function mountLogin(container: HTMLElement, users: LoginUser[], remembered: string | null): void {
  const tiles = vakTiles(users);
  container.innerHTML = shellHtml(tiles);

  const root = container.querySelector('.login') as HTMLElement;
  const panel = root.querySelector('.login-users') as HTMLElement;
  const pin = root.querySelector('.login-pin') as HTMLElement;
  const slot = root.querySelector('.login-hero-slot') as HTMLElement;
  const form = root.querySelector('.login-pin-form') as HTMLFormElement;
  let vak: string | null = null;
  /** The badge the hero flew from, while a user is chosen. */
  let source: HTMLButtonElement | null = null;
  let busy = false;
  /** Removes the chosen user's PIN listeners from the shared form (review 1.0 B1). */
  let disposePanel: (() => void) | null = null;

  layoutTiles(root, tiles.length);
  const setStage = (s: Stage) => (root.dataset.stage = s);
  const scroll = wireLoginScroll(panel);
  wireLoginKeys(panel);

  function selectVak(key: string | null, focusUsers = false): void {
    vak = key;
    root
      .querySelectorAll<HTMLButtonElement>('.login-tile')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.subject === key)));
    if (!key) {
      setStage('start');
      return;
    }
    const groups = loginGroups(
      users,
      key,
      Store.voorzitterOf(key) as string | null,
      Store.secretarisOf(key) as string | null,
      Store.gastEnabled(key) as boolean,
    );
    // The new users start hidden, then fade in in reading order (stagger, capped).
    panel.classList.add('login-users--enter');
    panel.innerHTML = usersHtml(groups);
    panel.querySelectorAll<HTMLElement>('.login-user').forEach((b, i) => {
      b.style.setProperty('--i', String(Math.min(i, STAGGER_CAP)));
      b.addEventListener('click', () => void pickUser(b as HTMLButtonElement));
    });
    // One Tab stop per line: its first tile until another one had the focus.
    panel
      .querySelectorAll<HTMLElement>('[data-line]')
      .forEach((line) =>
        line.querySelector<HTMLElement>('.login-user')?.setAttribute('tabindex', '0'),
      );
    void loadAvatarPhotos(panel, readPhoto);
    setStage('vak');
    scroll.update();
    void nextFrames().then(() => panel.classList.remove('login-users--enter'));
    if (focusUsers) panel.querySelector<HTMLElement>('.login-user')?.focus({ preventScroll: true });
  }

  function userFor(badge: HTMLElement): { user: LoginUser; role: LoginRole } | null {
    const role = badge.dataset.role as LoginRole;
    if (role === 'gast' && vak) return { user: gastUser(vak), role };
    const id = badge.dataset.userId ?? badge.dataset.voorzitterId ?? badge.dataset.secretarisId;
    const user = users.find((u) => u.id === id);
    return user ? { user, role } : null;
  }

  async function pickUser(badge: HTMLButtonElement): Promise<void> {
    if (busy || !vak) return;
    const picked = userFor(badge);
    if (!picked) return;
    if (picked.role === 'gast') {
      // No PIN for the gast (decision 81): straight in, read-only.
      busy = true;
      try {
        await scoreSavesDone();
        // The previous user's logout waits for their saves; it must not end this login (M2).
        await backendLogoutDone();
        await window.maatwerk.loginGast(vak);
        await logIn(picked.user, 'gast');
      } catch (e) {
        toast(userMessage(e), 'error');
      } finally {
        busy = false;
      }
      return;
    }
    busy = true;
    source = badge;
    const from = badge.querySelector('.avatar')!.getBoundingClientRect();

    slot.innerHTML = avatarHtml(picked.user, {
      size: 152,
      square: picked.role !== 'docent',
      className: 'login-hero',
      initials: loginInitials(picked.user, picked.role),
    });
    void loadAvatarPhotos(slot, readPhoto);
    disposePanel?.();
    const panelApi = mountPinPanel(form, {
      user: picked.user,
      role: picked.role,
      vak,
      vakName: sectieNaam(vak),
      api: window.maatwerk,
      onBack: () => void back(),
      onLoggedIn: (fresh) => logIn(fresh, picked.role),
    });
    disposePanel = panelApi.dispose;
    pin.hidden = false;
    badge.classList.add('is-flying');
    setStage('user');

    const hero = slot.firstElementChild as HTMLElement;
    const opts = { duration: FLIGHT_MS, easing: EASE };
    let flight: Animation;
    if (reducedMotion()) {
      flight = hero.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
      form.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
    } else {
      const to = hero.getBoundingClientRect();
      flight = hero.animate(
        [{ transform: flipTransform(from, to), boxShadow: 'none' }, { transform: 'none' }],
        opts,
      );
      form.animate(
        [
          { opacity: 0, transform: 'translateX(24px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 500, delay: 200, easing: EASE, fill: 'backwards' },
      );
    }
    panelApi.focus();
    // "Andere gebruiker" waits until the avatar has landed (review 26-28 m1).
    await flight.finished.catch(() => undefined);
    busy = false;
  }

  /** "Andere gebruiker": the flight in reverse, then the users again. */
  async function back(): Promise<void> {
    const badge = source;
    const hero = slot.firstElementChild as HTMLElement | null;
    if (busy || !badge || !hero) return;
    busy = true;
    setStage('vak');
    if (reducedMotion()) {
      await Promise.all([
        hero.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' })
          .finished,
        form.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' })
          .finished,
      ]).catch(() => undefined);
    } else {
      const to = badge.querySelector('.avatar')!.getBoundingClientRect();
      const at = hero.getBoundingClientRect();
      form.animate(
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateX(24px)' },
        ],
        { duration: 250, easing: 'ease', fill: 'forwards' },
      );
      await hero
        .animate([{ transform: 'none' }, { transform: flipTransform(to, at), boxShadow: 'none' }], {
          duration: FLIGHT_MS,
          easing: EASE,
          fill: 'forwards',
        })
        .finished.catch(() => undefined);
    }
    pin.hidden = true;
    slot.replaceChildren();
    form.getAnimations().forEach((a) => a.cancel());
    disposePanel?.();
    disposePanel = null;
    form.replaceChildren();
    badge.classList.remove('is-flying');
    badge.focus({ preventScroll: true });
    source = null;
    busy = false;
  }

  const logIn = (fresh: LoginUser, role: LoginRole) => enterApp(container, fresh, role, vak!);

  root.querySelector('[data-action="about"]')!.addEventListener('click', () => showAbout());
  root.querySelectorAll<HTMLButtonElement>('.login-tile').forEach((b) => {
    b.addEventListener('click', (e) => {
      if (busy || root.dataset.stage === 'user') return;
      const key = b.dataset.subject!;
      // Clicking the chosen tile again goes back (spec 4.2 step 2).
      // A keyboard click (detail 0) moves the focus on to the users.
      selectVak(vak === key ? null : key, e.detail === 0 && vak !== key);
    });
  });
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || root.dataset.stage !== 'vak') return;
    if (!root.contains(document.activeElement)) return;
    e.preventDefault();
    const tile = root.querySelector<HTMLElement>(`.login-tile[data-subject="${vak}"]`);
    selectVak(null);
    tile?.focus({ preventScroll: true });
  });

  // The app starts on the tiles; the last vak on this PC is highlighted, not chosen (user
  // 2026-11-21, step 35), and has the focus so Enter chooses it.
  const last = rememberedTile(tiles, remembered);
  const lastTile = last
    ? root.querySelector<HTMLButtonElement>(`.login-tile[data-subject="${last}"]`)
    : null;
  if (lastTile) {
    lastTile.classList.add('login-tile--last');
    lastTile.insertAdjacentHTML('beforeend', '<span class="login-tile-last">Laatst gekozen</span>');
    lastTile.focus({ preventScroll: true });
  } else {
    // Without a remembered vak the first enabled tile has the focus (review 26-28 n2).
    root
      .querySelector<HTMLButtonElement>('.login-tile:not(:disabled)')
      ?.focus({ preventScroll: true });
  }
}
