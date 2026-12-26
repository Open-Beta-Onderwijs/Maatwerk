// SPDX-License-Identifier: AGPL-3.0-or-later

// What the pages Eindtermen and Doorlopende leerlijn do alike: drawing again without losing the
// focus, the bar when a colleague saved, and a save on the newest file with what is said after it.
// `per-lijst.ts` chooses the list and makes the page.

import { userMessage } from '../../bridge/errors';
import { reportSave } from '../../components/button';
import { magOpslaan } from '../../modals/eindtermen/pagina';
import { isReadOnly } from '../../services/read-only';
import { toast } from '../../shell/toast';
import { h } from '../../utils/dom';
import { cardButton } from './card';
import type { LijstKeuze, LijstPagina } from './per-lijst';

export abstract class PaginaBasis implements LijstPagina {
  abstract readonly paden: readonly string[];
  readonly mag: boolean;
  protected readonly stil = h('p', { class: 'et-stil', role: 'status' });
  /** What the bar says that a colleague changed. */
  private intussen: string | null = null;
  /** `data-f` of the control that opened the window. */
  private van = '';
  /** Another page has taken the pane: a save that ends now draws nothing here. */
  protected gestopt = false;

  constructor(
    protected readonly body: HTMLElement,
    protected readonly keuze: LijstKeuze,
  ) {
    this.mag = keuze.mag;
    body.addEventListener('click', this.onthoud, true);
  }

  /** What stands under the controls and the bar of a colleague. */
  protected abstract inhoud(): HTMLElement[];
  /** Reads the newest files into the page, without drawing. */
  protected abstract lees(): Promise<void>;
  /** The controls that take the focus after "Opnieuw laden", the first that is there. */
  protected abstract readonly naHerladen: readonly string[];
  /** `heeft deze lijst intussen gewijzigd`, for a file of `paden`. */
  protected abstract gewijzigd(pad: string): string;
  /** What was not saved yet, in the question before the first save of 1.5. */
  protected readonly wat: string = 'eindtermen';
  /** What the page forgets once it shows the newest files. */
  protected bijgewerkt(): void {}

  private readonly onthoud = (e: Event): void => {
    const f = (e.target as Element).closest<HTMLElement>('[data-f]')?.dataset.f;
    if (f) this.van = f;
  };

  stop(): void {
    this.gestopt = true;
    this.body.removeEventListener('click', this.onthoud, true);
  }

  teken(): void {
    if (this.gestopt) return;
    if (!this.body.isConnected && this.body.childElementCount) return;
    const focus = document.activeElement;
    const f = focus instanceof HTMLElement && this.body.contains(focus) ? focus.dataset.f : null;
    const veld = focus instanceof HTMLInputElement && f === 'erbij' ? focus : null;
    const cursor = veld && ([veld.selectionStart, veld.selectionEnd] as const);
    this.body.replaceChildren(
      this.keuze.kop,
      ...(this.intussen ? [this.collegaBalk(this.intussen)] : []),
      ...this.inhoud(),
      this.stil,
    );
    if (f) this.focus(f);
    // Who types while a save ends goes on where the cursor was.
    const nu = document.activeElement;
    if (cursor && nu instanceof HTMLInputElement && nu.value === veld.value)
      nu.setSelectionRange(...cursor);
  }

  focus(f: string): boolean {
    if (this.gestopt) return false;
    const el = [...this.body.querySelectorAll<HTMLElement>('[data-f]')].find(
      (x) => x.dataset.f === f,
    );
    el?.focus();
    if (el instanceof HTMLInputElement) el.setSelectionRange(el.value.length, el.value.length);
    return !!el;
  }

  /** The focus to the first of `fs` that is there, unless the user went on elsewhere on the page. */
  verder(...fs: string[]): void {
    const nu = document.activeElement;
    if (nu instanceof HTMLElement && this.body.contains(nu) && !nu.matches(':disabled')) return;
    fs.some((f) => this.focus(f));
  }

  terug = (): void => {
    if (this.gestopt) return;
    const now = document.activeElement;
    if (now && now !== document.body && now.isConnected && !this.body.contains(now)) return;
    if (!this.focus(this.van)) this.body.querySelector<HTMLElement>('[data-f]')?.focus();
  };

  /** Says it to a screen reader only. */
  zeg(text: string): void {
    this.stil.textContent = text;
  }

  collega(wie: string, pad: string): void {
    this.intussen = `${wie.charAt(0).toUpperCase()}${wie.slice(1)} ${this.gewijzigd(pad)}`;
    this.teken();
  }

  private collegaBalk(tekst: string): HTMLElement {
    const knop = cardButton('Opnieuw laden');
    knop.addEventListener('click', () => void this.herlaad());
    return h(
      'div',
      { class: 'inst-notice', role: 'status', id: 'et-collega' },
      h('span', {}, tekst),
      knop,
    );
  }

  /** "Opnieuw laden": the newest files, with what is typed and open still there. */
  private async herlaad(): Promise<void> {
    try {
      await this.ververs();
    } catch {
      return this.keuze.opnieuw(); // which says why
    }
    this.verder(...this.naHerladen);
    this.zeg('De nieuwste lijst staat er.');
  }

  /** After a save, or one that was refused: the newest files. */
  async ververs(): Promise<void> {
    await this.lees();
    this.klaar();
  }

  protected klaar(): void {
    this.intussen = null;
    this.bijgewerkt();
    this.teken();
  }

  /** Reports a refused save; the page shows what is on disk then. */
  protected async mislukt(e: unknown): Promise<void> {
    reportSave(e);
    if (isReadOnly()) await this.keuze.opnieuw();
    else await this.ververs().catch(() => undefined);
  }

  /**
   * A save after the question about 1.3, then the newest files. `alsnog` shows what was saved when
   * those cannot be read. False when nothing was saved; the reason is on screen then.
   */
  protected async sla<T>(
    schrijf: () => Promise<T>,
    alsnog: (data: T) => void,
    done?: string | (() => string),
  ): Promise<boolean> {
    if (!(await magOpslaan(this.wat))) return false;
    let data: T;
    try {
      data = await schrijf();
    } catch (e) {
      await this.mislukt(e);
      return false;
    }
    try {
      await this.ververs();
    } catch (e) {
      // It was saved: show that, and do not let it be tried again.
      alsnog(data);
      this.klaar();
      toast(
        `Opgeslagen, maar de lijst kan nu niet opnieuw worden gelezen. ${userMessage(e)}`,
        'error',
      );
      return true;
    }
    if (done) toast(typeof done === 'function' ? done() : done, 'success');
    return true;
  }
}
