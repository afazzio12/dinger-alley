import { PITCH_TYPES, PRESETS, SLIDERS } from './config';
import type { Game } from './rules/game';
import { ACTIONS, ACTION_LABELS, bindKey, DEFAULT_KEYS, keyLabel, PRESET_NAMES, presetOf, SLIDER_NAMES, type Action, type Settings } from './settings';
import type { HighScore } from './storage';
import { input } from './touch';

export type Screen =
  | { name: 'home' }
  | { name: 'paused' }
  | { name: 'handoff'; game: Game }
  | { name: 'gameOver'; game: Game; winner: number | null; place: number };

export interface MenuActions {
  play(players: 1 | 2): void;
  resume(): void;
  quit(): void;
  settingsChanged(): void;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

interface Props {
  className?: string;
  textContent?: string;
  type?: string;
  id?: string;
  htmlFor?: string;
  min?: string;
  max?: string;
  step?: string;
  onclick?: () => void;
}

function make<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...children);
  return e;
}

/** Everything shown over the table: start, pause, settings, changing sides, and game over. */
export class Menu {
  private screen: Screen = { name: 'home' };
  private inSettings = false;
  private rebinding: Action | null = null;
  private primary: () => void = () => {};
  private root = document.getElementById('menu')!;
  private panel = document.getElementById('panel')!;

  constructor(private settings: Settings, private getScores: () => HighScore[], private actions: MenuActions) {}

  show(screen: Screen) {
    this.screen = screen;
    this.inSettings = false;
    this.root.hidden = false;
    this.render();
  }

  /** Redraws for a switch between touch and keyboard. */
  refresh() {
    if (!this.root.hidden && !this.rebinding) this.render();
  }

  hide() {
    this.root.hidden = true;
    this.rebinding = null;
  }

  /** Handles a key press while the menu is open. */
  onKey(e: KeyboardEvent) {
    if (this.rebinding) {
      e.preventDefault();
      if (e.code && e.code !== 'Escape') {
        bindKey(this.settings.keys, this.rebinding, e.code);
        this.actions.settingsChanged();
      }
      const action = this.rebinding;
      this.rebinding = null;
      this.render();
      this.panel.querySelector<HTMLElement>(`[data-action=${action}]`)?.focus();
      return;
    }
    if (e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return; // they handle their own keys
    if (e.code === this.settings.keys.swing || e.code === 'Enter') {
      e.preventDefault();
      if (!e.repeat) this.primary();
    }
  }

  private button(text: string, onclick: () => void, primary = false) {
    if (primary) this.primary = onclick;
    return make('button', { type: 'button', textContent: primary && !input.touch ? `${text} (${keyLabel(this.settings.keys.swing)})` : text, className: primary ? 'primary' : '', onclick });
  }

  private openSettings = () => {
    this.inSettings = true;
    this.render();
  };

  private render() {
    this.panel.replaceChildren(...(this.inSettings ? this.settingsScreen() : this.mainScreen()));
    this.root.scrollTop = 0;
  }

  private mainScreen(): Node[] {
    const s = this.screen;
    const title = (text: string) => make('h1', { textContent: text });
    const settings = this.button('Settings', this.openSettings);
    if (s.name === 'home')
      return [
        title('Dinger Alley'),
        make('div', { className: 'row' }, this.button('One player', () => this.actions.play(1), true), this.button('Two players', () => this.actions.play(2)), settings),
        make('h2', { textContent: 'Controls' }),
        ...(input.touch
          ? [make('p', { textContent: 'Tap anywhere on the table to swing. You can swing as often as you like. Pause is on the scoreboard.' }), make('p', { textContent: 'With two players, the pitcher taps a pitch under the table while the batter looks away.' })]
          : [this.keyList(['swing', 'pause']), make('h2', { textContent: 'Two players: the pitcher picks in secret' }), this.keyList(PITCH_TYPES)]),
        ...this.scoreList(-1),
      ];
    if (s.name === 'paused')
      return [title('Paused'), make('div', { className: 'row' }, this.button('Resume', this.actions.resume, true), settings, this.button('Quit to menu', this.actions.quit))];
    if (s.name === 'handoff') {
      const { batter, inning, innings, players } = s.game;
      return [
        title(`Player ${batter + 1} bats`),
        make('p', { textContent: `Inning ${inning}${inning > 3 && innings === inning ? ', extra inning' : ''}. Player 1 has ${plural(players[0].runs, 'run')}, Player 2 has ${players[1].runs}.` }),
        make('div', { className: 'row' }, this.button('Play ball', this.actions.resume, true), settings),
        make('h2', { textContent: `Player ${2 - batter} pitches` }),
        ...(input.touch ? [] : [this.keyList(PITCH_TYPES)]),
        make('p', { className: 'note', textContent: `${input.touch ? 'Tap a pitch under the table while the batter looks away.' : 'Press a key to choose.'} The screen won’t show which pitch it is, and the ball leaves after a short, uneven wait.` }),
      ];
    }
    const { players, replays } = s.game;
    const again = this.button('Play again', () => this.actions.play(players.length as 1 | 2), true);
    return [
      title(s.winner === null ? 'Game over' : `Player ${s.winner + 1} wins`),
      ...players.map((p, i) => make('p', { textContent: `${players.length > 1 ? `Player ${i + 1}: ` : ''}${plural(p.runs, 'run')} (${p.line.join(', ')} by inning)` })),
      ...(replays ? [make('p', { textContent: `${plural(replays, 'replay')} earned` })] : []),
      make('div', { className: 'row' }, again, this.button('Main menu', this.actions.quit)),
      ...(players.length === 1 ? this.scoreList(s.place) : []),
    ];
  }

  private keyList(actions: Action[]) {
    return make('div', { className: 'list' }, ...actions.flatMap((a) => [make('span', { textContent: ACTION_LABELS[a] }), make('kbd', { textContent: keyLabel(this.settings.keys[a]) })]));
  }

  private scoreList(highlight: number): Node[] {
    const scores = this.getScores();
    if (!scores.length) return [];
    const rows = scores.flatMap((s, i) => {
      const className = i === highlight ? 'new' : '';
      return [make('span', { className, textContent: `${s.difficulty}, ${s.date}${className ? ' (this game)' : ''}` }), make('span', { className, textContent: plural(s.runs, 'run') })];
    });
    return [make('h2', { textContent: 'High scores' }), make('div', { className: 'list' }, ...rows)];
  }

  private settingsScreen(): Node[] {
    const { levels, volumes, keys } = this.settings;
    const presets = PRESET_NAMES.map((name) =>
      make('button', { type: 'button', textContent: name, onclick: () => (Object.assign(levels, PRESETS[name]), changed()) }),
    );
    const slider = (id: string, label: string, min: number, max: number, get: () => number, set: (v: number) => void) => {
      const input = make('input', { type: 'range', min: String(min), max: String(max), step: '5', id });
      const output = make('output');
      input.oninput = () => (set(Number(input.value)), changed());
      const update = () => {
        input.value = String(get());
        output.textContent = `${get()}%`;
      };
      return { update, row: make('div', { className: 'slider' }, make('label', { htmlFor: id, textContent: label }), input, output) };
    };
    const sliders = SLIDER_NAMES.map((n) => slider(`slider-${n}`, SLIDERS[n].label, SLIDERS[n].min, SLIDERS[n].max, () => levels[n], (v) => (levels[n] = v)));
    const volumeSliders = (['machine', 'crowd'] as const).map((n) =>
      slider(`volume-${n}`, n === 'machine' ? 'Machine sounds' : 'Crowd', 0, 100, () => volumes[n], (v) => (volumes[n] = v)),
    );
    const refresh = () => {
      [...sliders, ...volumeSliders].forEach((s) => s.update());
      presets.forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === presetOf(levels))));
    };
    const changed = () => {
      refresh();
      this.actions.settingsChanged();
    };
    refresh();

    const keyRows = ACTIONS.flatMap((a) => {
      const b = make('button', { type: 'button', textContent: this.rebinding === a ? 'Press a key' : keyLabel(keys[a]) });
      b.dataset.action = a;
      b.setAttribute('aria-label', `${ACTION_LABELS[a]}: ${b.textContent}`);
      b.onclick = () => {
        this.rebinding = a;
        for (const other of this.panel.querySelectorAll<HTMLElement>('[data-action]')) other.textContent = other === b ? 'Press a key' : keyLabel(keys[other.dataset.action as Action]);
      };
      return [make('span', { textContent: ACTION_LABELS[a] }), b];
    });
    const back = () => {
      this.inSettings = false;
      this.rebinding = null;
      this.render();
    };
    return [
      make('h1', { textContent: 'Settings' }),
      make('div', { className: 'row' }, ...presets),
      ...sliders.map((s) => s.row),
      make('p', { className: 'note', textContent: 'Changes apply on the next pitch and are saved.' }),
      make('h2', { textContent: 'Volume' }),
      ...volumeSliders.map((s) => s.row),
      ...(input.touch
        ? []
        : [
            make('h2', { textContent: 'Keys' }),
            make('div', { className: 'list' }, ...keyRows),
            make('p', { className: 'note', textContent: 'Click a key to change it. Escape cancels. If the key is already used, the two swap.' }),
          ]),
      make(
        'div',
        { className: 'row' },
        this.button('Done', back, true),
        ...(input.touch
          ? []
          : [
              this.button('Reset keys', () => {
                Object.assign(keys, DEFAULT_KEYS);
                this.rebinding = null;
                this.actions.settingsChanged();
                this.render();
              }),
            ]),
      ),
    ];
  }
}
