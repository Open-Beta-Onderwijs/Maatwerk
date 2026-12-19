// SPDX-License-Identifier: AGPL-3.0-or-later

// `window.maatwerk.ai` in the mock build and the UI tests (decision 61: a scripted
// fake instead of a real CLI). Claude Code is "installed"; a turn streams a few
// events and proposes to append lines to opdracht.typ. Tests script the next turn
// through `nextTurn`, or slow it down with `stepDelayMs` to try Stop.

import type { Json } from '../api';
import { backendError } from '../errors';
import type {
  AiApi,
  AiMessage,
  AiConversations,
  AiDetection,
  AiEvent,
  AiProvider,
  AiSendRequest,
  AiSettings,
  ApplyResult,
  Builtin,
  CommandPreset,
  Conversation,
  HunkStatus,
  ImageProposal,
  InstallHelp,
  Proposal,
  ProposalView,
  PickedAttachment,
  ProviderKey,
  SyllabusList,
  TranscriptStep,
  TurnResult,
} from '../ai-api';

interface AiPreset extends CommandPreset {
  builtin: Builtin;
  name: string;
  install: InstallHelp;
}

const PRESETS: AiPreset[] = (
  [
    ['claude', 'Claude Code', 'claude'],
    ['codex', 'Codex', 'codex'],
    ['gemini', 'Gemini CLI', 'gemini'],
    ['antigravity', 'Antigravity', 'agy'],
    ['vibe', 'Mistral Vibe', 'vibe'],
    ['copilot', 'GitHub Copilot', 'copilot'],
  ] as [Builtin, string, string][]
).map(([builtin, name, command]) => ({
  builtin,
  name,
  command,
  args: '-p {prompt}',
  argsNext: '-p {prompt} --resume {session}',
  install: { windows: `install ${command}`, unix: `install ${command}`, note: null, url: '' },
}));

/** The lines the default mock turn appends to opdracht.typ. */
export const MOCK_AI_LINES = '\n// Voorgesteld door de AI (mock)\n';

/** What a scripted turn does. */
export interface MockTurn {
  events?: AiEvent[];
  /** Appended to opdracht.typ (a proposal); empty: no changes. */
  append?: string;
  answer?: string;
  outcome?: TurnResult['outcome'];
  /** Where `append` goes: the end of the file (default) or before its last line (the demo). */
  at?: 'end' | 'beforeLastLine';
}

const defaultSettings = (): AiSettings => ({
  enabled: true,
  timeLimitMinutes: 5,
  noticeSeen: false,
});

/** What the AI commands ask of the login (`mock-rights.ts`). */
export interface AiRights {
  requireAi(): void;
  requireOwnAi(gebruiker: string): void;
  refuseOpdrachtRead(id: string): void;
  refuseOpdrachtFolder(id: string): void;
}
const NO_BACKEND: AiRights = {
  requireAi: () => {},
  requireOwnAi: () => {},
  refuseOpdrachtRead: () => {},
  refuseOpdrachtFolder: () => {},
};

export class MockAi implements AiApi {
  /** Builtins that count as installed. */
  installed: Builtin[] = ['claude'];
  /** The next turn's script; consumed by `send`. */
  nextTurn: MockTurn | null = null;
  /** What the next paperclip dialog returns (consumed). */
  nextPick: PickedAttachment[] = [];
  /** Delay between streamed events (ms). */
  stepDelayMs = 0;
  /** The next run waits for Stop after its events (consumed; review 32 m12: no race). */
  untilStopped = false;
  /** Delay of `apply` (ms), to type during the round trip (review 32 m3). */
  applyDelayMs = 0;
  /** `commitImages` fails (review 40 m4). */
  failCommit = false;
  /** Images every proposal holds (review 32 m4, m5). */
  proposalImages: ImageProposal[] = [];
  /** Scripts every turn that `nextTurn` does not (the demo's canned answers, M1.1b). */
  script: ((request: AiSendRequest) => MockTurn) | null = null;
  /** What `syllabusList` reports (the demo shows wiskunde files and no machine path). */
  syllabus: SyllabusList = {
    folder: '/mock/syllabus',
    files: ['Syllabus natuurkunde havo 2026.pdf'],
  };
  /** A finished conversation each user sees on these opdrachten (the demo, M1.1b). */
  readonly seeded = new Map<string, { provider: ProviderKey; messages: AiMessage[] }>();
  readonly calls: { method: string; args: unknown[] }[] = [];
  private settings = new Map<string, AiSettings>();
  private conversationsBy = new Map<string, Conversation>();
  private proposals = new Map<string, Placed>();
  /** Conversations ended with "Nieuw gesprek": their seed does not come back. */
  private cleared = new Set<string>();
  private contexts = new Map<string, Json>();
  private running = new Map<string, { provider: ProviderKey; stop: boolean }>();

  /**
   * `readSettingsFile` gives the data folder's `instellingen.json` text (the school switch);
   * `rights` the session checks of the mock backend. A test of the assistant alone has no
   * backend around it, so no login to check.
   */
  constructor(
    private readonly readSettingsFile: () => string | null = () => null,
    private readonly rights: AiRights = NO_BACKEND,
  ) {}

  /**
   * maatwerk_core::ai::school::school_allows_in: on unless `ai.enabled` is `false`; a missing
   * file is on, an unreadable one fails closed (decision 227, review 1.0 m28).
   */
  private school(): boolean {
    const text = this.readSettingsFile();
    if (text === null) return true;
    let v: { ai?: { enabled?: unknown } } | null;
    try {
      v = JSON.parse(text) as typeof v;
    } catch {
      throw backendError(
        'invalid_argument',
        'De AI-instellingen van de school konden niet gelezen worden.',
      );
    }
    return v?.ai?.enabled !== false;
  }

  /** The switch as `ai_detect` reports it: an unreadable file counts as off. */
  private schoolOrOff(): boolean {
    try {
      return this.school();
    } catch {
      return false;
    }
  }

  private record(method: string, args: unknown[]): void {
    this.calls.push({ method, args });
  }

  async schoolAllows(): Promise<boolean> {
    this.record('schoolAllows', []);
    this.rights.requireAi();
    return this.school();
  }

  async detect(gebruiker: string, refresh: boolean): Promise<AiDetection> {
    this.record('detect', [gebruiker, refresh]);
    this.rights.requireOwnAi(gebruiker);
    const settings = this.settings.get(gebruiker) ?? defaultSettings();
    const providers: AiProvider[] = PRESETS.map((p) => {
      const found = this.installed.includes(p.builtin);
      const o = settings.overrides?.[p.builtin] ?? {};
      return {
        key: p.builtin,
        name: p.name,
        builtin: p.builtin,
        command: o.command ?? p.command,
        args: o.args ?? p.args,
        argsNext: o.argsNext ?? p.argsNext,
        path: found ? `/mock/bin/${p.command}` : null,
        version: found ? `${p.command} 1.0 (mock)` : null,
        found,
        // maatwerk_core::ai::provider::VERIFIED
        beta: p.builtin !== 'claude' && p.builtin !== 'vibe',
        defaults: { command: p.command, args: p.args, argsNext: p.argsNext },
        install: p.install,
      };
    });
    for (const c of settings.custom ?? []) {
      providers.push({
        ...c,
        builtin: null,
        path: null,
        version: null,
        found: false,
        defaults: null,
        install: null,
      });
    }
    return { providers, settings, school: this.schoolOrOff() };
  }

  async saveSettings(gebruiker: string, settings: AiSettings): Promise<AiSettings> {
    this.record('saveSettings', [gebruiker, settings]);
    this.rights.requireOwnAi(gebruiker);
    if (settings.timeLimitMinutes < 1 || settings.timeLimitMinutes > 30) {
      throw new Error('De tijdslimiet is 1 tot 30 minuten.');
    }
    this.settings.set(gebruiker, structuredClone(settings));
    return settings;
  }

  private convKey(gebruiker: string, opdrachtId: string, provider: string): string {
    return `${gebruiker}/${opdrachtId}/${provider}`;
  }

  private conv(gebruiker: string, opdrachtId: string, provider: ProviderKey): Conversation {
    const k = this.convKey(gebruiker, opdrachtId, provider);
    let c = this.conversationsBy.get(k);
    if (!c) {
      const seed = this.cleared.has(k) ? undefined : this.seeded.get(opdrachtId);
      c = {
        provider,
        messages: seed?.provider === provider ? structuredClone(seed.messages) : [],
      };
      this.conversationsBy.set(k, c);
    }
    return c;
  }

  async send(
    gebruiker: string,
    opdrachtId: string,
    provider: ProviderKey,
    request: AiSendRequest,
    onEvent: (event: AiEvent) => void,
  ): Promise<TurnResult> {
    this.record('send', [gebruiker, opdrachtId, provider, request]);
    this.rights.requireOwnAi(gebruiker);
    this.rights.requireAi();
    this.rights.refuseOpdrachtFolder(opdrachtId);
    for (const other of request.context.others ?? []) this.rights.refuseOpdrachtRead(other);
    if (!this.school()) throw new Error('De AI-assistent is uitgeschakeld door je school.');
    if (this.running.has(opdrachtId)) {
      throw new Error('Er loopt al een AI-opdracht voor deze opdracht.');
    }
    const run = { provider, stop: false };
    this.running.set(opdrachtId, run);
    const script = this.nextTurn ?? this.script?.(request) ?? {};
    this.nextTurn = null;
    const conv = this.conv(gebruiker, opdrachtId, provider);
    conv.messages.push({
      fromTeacher: true,
      text: request.message,
      at: new Date().toISOString(),
      attachments: request.attachments.map((a) => a.name),
      ...(request.starter ? { starter: request.starter } : {}),
    });
    const events: AiEvent[] = script.events ?? [
      { kind: 'session', id: 'mock-session' },
      { kind: 'step', step: 'read', title: 'Lezen: opdracht.typ', detail: null },
      { kind: 'step', step: 'edit', title: 'Bestand bewerken: opdracht.typ', detail: null },
      { kind: 'step', step: 'check', title: 'Opdracht controleren', detail: null },
      { kind: 'stepOutput', text: '{"ok": true}', error: false },
      { kind: 'text', text: 'Ik heb een regel toegevoegd.' },
    ];
    const started = Date.now();
    const steps: TranscriptStep[] = [];
    try {
      for (const e of events) {
        if (this.stepDelayMs) await new Promise((r) => setTimeout(r, this.stepDelayMs));
        if (run.stop) break;
        onEvent(e);
        if (e.kind === 'step') steps.push({ step: e.step, title: e.title, error: false });
      }
      if (this.untilStopped) {
        this.untilStopped = false;
        while (!run.stop) await new Promise((r) => setTimeout(r, 20));
      }
      const append = script.append ?? MOCK_AI_LINES;
      const outcome: TurnResult['outcome'] = run.stop
        ? 'stopped'
        : (script.outcome ?? (append ? 'proposal' : 'noChanges'));
      const base = request.buffers['opdracht.typ'] ?? '';
      let proposal: Proposal | null = null;
      if (outcome === 'proposal') {
        const placed = { base, append, at: script.at ?? 'end' };
        this.proposals.set(this.convKey(gebruiker, opdrachtId, provider), placed);
        proposal = mockProposal(placed);
      }
      const answer = run.stop ? null : (script.answer ?? 'Ik heb een regel toegevoegd.');
      conv.messages.push({
        fromTeacher: false,
        text: answer ?? '',
        at: new Date().toISOString(),
        run: {
          end: run.stop
            ? 'stopped'
            : outcome === 'timedOut'
              ? 'timedOut'
              : outcome === 'cliError' || outcome === 'notLoggedIn'
                ? 'failed'
                : 'finished',
          elapsedMs: Date.now() - started,
          steps,
          lines: [],
          authFailed: outcome === 'notLoggedIn',
          fixRounds: 0,
          proposal: proposal !== null,
          applied: false,
        },
      });
      return {
        outcome,
        answer,
        proposal,
        check: proposal
          ? { ok: true, pageCount: 1, diagnostics: [], checks: [], totalPunten: 0 }
          : null,
        tail: [],
        fixRounds: 0,
        elapsedMs: Date.now() - started,
      };
    } finally {
      this.running.delete(opdrachtId);
    }
  }

  async stop(opdrachtId: string): Promise<void> {
    this.record('stop', [opdrachtId]);
    const run = this.running.get(opdrachtId);
    if (run) run.stop = true;
  }

  async conversations(gebruiker: string, opdrachtId: string): Promise<AiConversations> {
    this.rights.requireOwnAi(gebruiker);
    const seed = this.seeded.get(opdrachtId);
    if (seed) this.conv(gebruiker, opdrachtId, seed.provider);
    const prefix = `${gebruiker}/${opdrachtId}/`;
    const open = [...this.conversationsBy.entries()]
      .filter(([k, c]) => k.startsWith(prefix) && c.messages.length > 0)
      .map(([, c]) => c.provider);
    return { open, running: this.running.get(opdrachtId)?.provider ?? null };
  }

  async conversation(
    gebruiker: string,
    opdrachtId: string,
    provider: ProviderKey,
  ): Promise<Conversation> {
    this.rights.requireOwnAi(gebruiker);
    return structuredClone(this.conv(gebruiker, opdrachtId, provider));
  }

  async newConversation(gebruiker: string, opdrachtId: string, provider: ProviderKey) {
    this.record('newConversation', [gebruiker, opdrachtId, provider]);
    this.rights.requireOwnAi(gebruiker);
    const k = this.convKey(gebruiker, opdrachtId, provider);
    this.conversationsBy.delete(k);
    this.proposals.delete(k);
    this.cleared.add(k);
  }

  private saved(gebruiker: string, opdrachtId: string, provider: ProviderKey) {
    const p = this.proposals.get(this.convKey(gebruiker, opdrachtId, provider));
    if (!p) throw new Error('Er is geen voorstel (meer).');
    return p;
  }

  async proposal(
    gebruiker: string,
    opdrachtId: string,
    provider: ProviderKey,
    current: Record<string, string>,
  ): Promise<ProposalView> {
    this.rights.requireOwnAi(gebruiker);
    const placed = this.saved(gebruiker, opdrachtId, provider);
    const status = placedStatus(placed, current['opdracht.typ'] ?? placed.base);
    const proposal = { ...mockProposal(placed), images: this.proposalImages };
    return { proposal, statuses: { 'opdracht.typ': [status] } };
  }

  async apply(
    gebruiker: string,
    opdrachtId: string,
    provider: ProviderKey,
    current: Record<string, string>,
    hunks: Record<string, number[]>,
    images: string[] = [],
  ): Promise<ApplyResult> {
    this.record('apply', [gebruiker, opdrachtId, provider, current, hunks, images]);
    this.rights.requireOwnAi(gebruiker);
    if (this.applyDelayMs) await new Promise((r) => setTimeout(r, this.applyDelayMs));
    const placed = this.saved(gebruiker, opdrachtId, provider);
    const text = current['opdracht.typ'] ?? placed.base;
    const chosen = hunks['opdracht.typ']?.includes(0) ?? false;
    const status = placedStatus(placed, text);
    const ok = chosen && status.kind === 'clean';
    const conv = this.conv(gebruiker, opdrachtId, provider);
    const last = [...conv.messages].reverse().find((m) => m.run?.proposal);
    const picked = this.proposalImages.filter((i) => images.includes(i.path));
    if (last?.run && (ok || picked.length)) last.run.applied = true;
    return {
      files: {
        'opdracht.typ': {
          text: ok ? place(text, placed) : text,
          applied: ok ? [0] : [],
          conflicts: chosen && !ok ? [0] : [],
        },
      },
      images: picked.map((i) => ({ path: i.path, new: i.new })),
    };
  }

  /** The chosen images "stored" (nothing is written in the mock). */
  async commitImages(
    gebruiker: string,
    opdrachtId: string,
    provider: ProviderKey,
    images: string[],
  ): Promise<{ path: string; new: boolean }[]> {
    this.record('commitImages', [gebruiker, opdrachtId, provider, images]);
    this.rights.requireOwnAi(gebruiker);
    this.rights.refuseOpdrachtFolder(opdrachtId);
    if (this.failCommit) throw new Error('schijf vol (mock)');
    return this.proposalImages
      .filter((i) => images.includes(i.path))
      .map((i) => ({ path: i.path, new: i.new }));
  }

  /**
   * Ongedaan maken: the last applied proposal, maybe older than the newest (decision 229), is
   * not applied any more (nothing is written in the mock).
   */
  async undoImages(
    gebruiker: string,
    opdrachtId: string,
    provider: ProviderKey,
    images: string[] = [],
    keepHistory = false,
  ): Promise<void> {
    this.record('undoImages', [gebruiker, opdrachtId, provider, images]);
    this.rights.requireOwnAi(gebruiker);
    this.rights.refuseOpdrachtFolder(opdrachtId);
    if (keepHistory) return;
    const conv = this.conv(gebruiker, opdrachtId, provider);
    const last = [...conv.messages].reverse().find((m) => m.run?.proposal && m.run.applied);
    if (last?.run) last.run.applied = false;
  }

  async proposalImage(gebruiker: string): Promise<string> {
    this.rights.requireOwnAi(gebruiker);
    return 'data:image/png;base64,';
  }

  async context(gebruiker: string, opdrachtId: string): Promise<Json | null> {
    this.rights.requireOwnAi(gebruiker);
    return this.contexts.get(`${gebruiker}/${opdrachtId}`) ?? null;
  }

  async saveContext(gebruiker: string, opdrachtId: string, context: Json): Promise<void> {
    this.rights.requireOwnAi(gebruiker);
    const copy = structuredClone(context) as Record<string, unknown>;
    delete copy.images;
    this.contexts.set(`${gebruiker}/${opdrachtId}`, copy);
  }

  async syllabusList(): Promise<SyllabusList> {
    return structuredClone(this.syllabus);
  }

  async openSyllabusFolder(): Promise<void> {
    this.record('openSyllabusFolder', []);
  }

  async pickAttachments(): Promise<PickedAttachment[]> {
    this.record('pickAttachments', []);
    const picked = this.nextPick;
    this.nextPick = [];
    return picked;
  }
}

function lines(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

/** A proposal: `append` added to `base` at the end or before its last line. */
interface Placed {
  base: string;
  append: string;
  at: 'end' | 'beforeLastLine';
}

/** The line index `append` goes in at, in a text of `count` lines. */
const insertAt = (count: number, at: Placed['at']) =>
  at === 'end' ? count : Math.max(0, count - 1);

/** `text` with the proposal's lines put in. */
function place(text: string, p: Placed): string {
  const ls = lines(text);
  const i = insertAt(ls.length, p.at);
  return [...ls.slice(0, i), p.append, ...ls.slice(i)].join('');
}

function mockProposal(p: Placed): Proposal {
  return {
    files: [
      {
        path: 'opdracht.typ',
        base: p.base,
        proposed: place(p.base, p),
        hunks: [
          {
            id: 0,
            baseStart: insertAt(lines(p.base).length, p.at),
            baseLines: [],
            newLines: lines(p.append),
          },
        ],
      },
    ],
    images: [],
    skipped: [],
  };
}

/** The hunk fits while the base's last line is still the text's last line. */
function placedStatus(p: Placed, current: string): HunkStatus {
  const last = lines(p.base).at(-1) ?? '';
  return current.endsWith(last)
    ? { kind: 'clean', at: insertAt(lines(current).length, p.at) }
    : { kind: 'conflict' };
}
