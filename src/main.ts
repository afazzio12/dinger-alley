import { Sound } from './audio';
import { CONFIG, PITCH_TYPES, type PitchType } from './config';
import { Hud } from './hud';
import { Menu } from './menu';
import { Sim, type SimEvent } from './physics/sim';
import { ComputerPitcher, humanHold } from './pitcher';
import { TableView } from './render/scene';
import { Game, type GameEvent, type Hit } from './rules/game';
import { applyLevels, presetOf } from './settings';
import { input, watchInput } from './touch';
import { addScore, loadScores, loadSettings, saveScores, saveSettings } from './storage';

const settings = loadSettings();
/** The config in play. Settings are written into it only between pitches. */
const live = structuredClone(CONFIG);
applyLevels(settings.levels, live);

const sim = await Sim.create(live);
const view = new TableView(live, sim, document.getElementById('view')!);
const hud = new Hud(view.board);
const sound = new Sound();
view.board.onReelClick = () => sound.reelClick();
const applyVolumes = () => sound.setVolumes({ machine: settings.volumes.machine / 100, crowd: settings.volumes.crowd / 100 });
applyVolumes();
const computer = new ComputerPitcher();
let game = new Game(live.rules);
let scores = loadScores();
/** Difficulty the current game is being played at; 'Mixed' if it changed part way. */
let difficulty: string | null = null;

let playing = false;
let screen: 'home' | 'paused' | 'handoff' | 'gameOver' = 'home';
/** When the swing key was pressed, so the swing starts at that moment and not at the next frame. */
let swingAt: number | null = null;
/** Real time the simulation has been run up to. */
let simmedTo = performance.now();
let lastFrame = simmedTo;
/** Set when a play retires the side; acted on once the ball is out of play. */
let sideOver = false;
/** A screen waiting to open, so the last play can be seen first. */
let next: { inSeconds: number; open: () => void } | null = null;
/** Ignore keys for a moment after a screen opens, so a late swing doesn't press its button. */
let menuKeysAfter = 0;

const WHY = { taken: 'No swing', missed: 'Swing and a miss', returned: 'Rolled back' } as const;
const twoPlayer = () => game.players.length > 1;

const menu = new Menu(settings, () => scores, {
  play: newGame,
  resume,
  quit: () => {
    stop('home');
    menu.show({ name: 'home' });
  },
  settingsChanged: () => {
    saveSettings(settings);
    applyVolumes();
    if (twoPlayer() && screen !== 'home') hud.showPitchKeys(settings.keys, choosePitch);
  },
});

function stop(s: typeof screen) {
  playing = sim.pitching = false;
  screen = s;
  menuKeysAfter = performance.now() + 500;
  sound.roll(0);
  if (s === 'paused' || s === 'home') sound.pause();
}

/** Updates everything that shows the state of the game. */
function showGame() {
  hud.score(game, scores[0]?.runs ?? 0);
  view.setLamps(game.strikes, game.outs);
  const runners = game.bases.filter(Boolean).length;
  sound.setExcitement(Math.min(1, runners * 0.28 + (game.strikes === 2 ? 0.16 : 0)));
}

function resume() {
  sound.start();
  playing = true;
  sim.pitching = next === null;
  swingAt = null;
  simmedTo = lastFrame = performance.now();
  menu.hide();
}

function newGame(players: 1 | 2) {
  game = new Game(live.rules, players);
  sideOver = false;
  next = null;
  difficulty = null;
  sim.reset();
  view.clearRunners();
  showGame();
  hud.showPitchKeys(players > 1 ? settings.keys : null, choosePitch);
  hud.say('Get ready');
  if (players > 1) handOff();
  else resume();
}

function handOff() {
  stop('handoff');
  menu.show({ name: 'handoff', game });
}

function endGame(winner: number | null) {
  let place = -1;
  if (!twoPlayer()) {
    const now = new Date();
    const date = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    ({ scores, place } = addScore(scores, { runs: game.players[0].runs, difficulty: difficulty ?? 'Normal', date }));
    saveScores(scores);
  }
  stop('gameOver');
  menu.show({ name: 'gameOver', game, winner, place });
}

function pause() {
  if (!playing) return;
  stop('paused');
  menuKeysAfter = 0;
  menu.show({ name: 'paused' });
}

function applyRules(events: GameEvent[], why?: string) {
  for (const e of events) {
    if (e.type === 'hit') view.moveRunners(e.moves);
    if (e.type === 'sideOver') sideOver = true;
    if (e.type === 'gameOver') next = { inSeconds: live.pace.sidePause, open: () => endGame(e.winner) };
  }
  playSounds(events);
  hud.onRules(events, why);
  showGame();
}

function playSounds(events: GameEvent[]) {
  const grand = events.some((e) => e.type === 'grandSlam');
  for (const e of events) {
    if (e.type === 'strike') {
      sound.relay(1);
      if (e.strikes < live.rules.strikes) sound.groan(0.35);
    }
    if (e.type === 'sideOver' && !game.over) sound.organ();
    if (e.type === 'out') {
      sound.relay(3);
      sound.outBuzz();
      sound.groan();
    }
    if (e.type === 'hit') {
      if (e.bases === 4) sound.homeRunBells(grand);
      else sound.chimes(e.bases);
      sound.cheer(e.bases === 4 ? 1 : Math.min(0.8, 0.15 + e.bases * 0.15 + e.runs * 0.15));
    }
  }
}

function onSimEvent(e: SimEvent) {
  hud.onSim(e);
  if (e.type === 'swing') sound.solenoid();
  if (e.type === 'hit') {
    sound.crack(e.speed);
    if (e.speed > 12) sound.gasp();
  }
  if (e.type === 'bump') sound.bump(e.speed);
  if (e.type === 'ready') {
    applyLevels(settings.levels, live);
    const level = presetOf(settings.levels);
    difficulty = difficulty === null || difficulty === level ? level : 'Mixed';
    if (twoPlayer()) hud.say(`Player ${2 - game.batter}, pick a pitch`);
    else {
      const { type, hold } = computer.next(live);
      sim.choosePitch(type, hold);
    }
  } else if (e.type === 'flap') {
    view.hitFlap(e.index, e.speed);
    sound.flap(e.speed);
    applyRules(game.play(e.bases === 0 ? 'out' : (e.bases as Hit)));
  } else if (e.type === 'homeRun') {
    const grand = game.bases.every(Boolean);
    applyRules(game.play(4));
    view.celebrate(grand ? live.pace.grandSlamSeconds : live.pace.celebrationSeconds);
    sim.addPause(live.pace.homeRunPause);
  } else if (e.type === 'ballOver') {
    if (e.outcome !== 'scored') applyRules(game.play('strike'), WHY[e.outcome]);
    if (!sideOver) return;
    sideOver = false;
    view.clearRunners();
    if (!game.over && twoPlayer()) next = { inSeconds: live.pace.sidePause, open: handOff };
    if (next) sim.pitching = false;
    else sim.addPause(live.pace.sidePause);
  }
}

/** The two-player pitcher's choice. The first one counts. */
function choosePitch(pitch: PitchType) {
  if (!playing || !twoPlayer() || sim.phase !== 'windup' || sim.pitchChosen) return;
  sim.choosePitch(pitch, humanHold(live));
  hud.say('Pitch is coming');
}

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return; // leave browser shortcuts alone
  if (!playing) {
    if (performance.now() >= menuKeysAfter) menu.onKey(e);
    else e.preventDefault();
    return;
  }
  const { keys } = settings;
  const pitch = PITCH_TYPES.find((p) => keys[p] === e.code);
  if (e.code === keys.swing || e.code === keys.pause || pitch) e.preventDefault();
  if (e.repeat) return;
  if (e.code === keys.swing) swingAt = e.timeStamp;
  else if (e.code === keys.pause) pause();
  else if (pitch) choosePitch(pitch);
});
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => document.hidden && pause()); // phones don't always send blur

// Touch: anywhere that isn't a button swings, as the finger lands.
addEventListener('pointerdown', (e) => {
  if (playing && e.pointerType !== 'mouse' && !(e.target as Element).closest('button')) swingAt = e.timeStamp;
});
document.getElementById('pause')!.onclick = pause;
// A late swing must not press a button on a screen that has just opened.
document.getElementById('menu')!.addEventListener('click', (e) => input.touch && performance.now() < menuKeysAfter && e.stopPropagation(), true);
watchInput(() => {
  menu.refresh();
  if (twoPlayer()) hud.showPitchKeys(settings.keys, choosePitch);
});

showGame();
view.board.say('Welcome to the ballpark');
menu.show({ name: 'home' });

view.renderer.setAnimationLoop(() => {
  const now = performance.now();
  if (playing) {
    const seconds = Math.min(live.sim.maxFrameSeconds, (now - lastFrame) / 1000);
    view.paceFrame(now - lastFrame);
    simmedTo = Math.max(simmedTo, now - live.sim.maxFrameSeconds * 1000);
    const stepMs = sim.dt * 1000;
    while (simmedTo + stepMs <= now) {
      if (swingAt !== null && swingAt <= simmedTo + stepMs) {
        sim.swing();
        swingAt = null;
      }
      sim.step();
      simmedTo += stepMs;
    }
    sim.drainEvents().forEach(onSimEvent);
    const { x, z } = sim.velocity;
    sound.roll(sim.phase === 'live' && sim.pos.y > 0 ? Math.hypot(x, z) : 0);
    if (next && sim.phase !== 'live' && (next.inSeconds -= seconds) <= 0) {
      const { open } = next;
      next = null;
      open();
    }
  }
  // The scoreboard and confetti carry on behind the between-turns and game-over screens.
  if (screen !== 'paused' || playing) view.animate(Math.min(live.sim.maxFrameSeconds, (now - lastFrame) / 1000));
  lastFrame = now;
  view.draw(sim, playing ? (now - simmedTo) / (sim.dt * 1000) : 1);
  hud.countFrame();
});

if (import.meta.env.DEV) Object.assign(window, { sim, view, sound, live, getGame: () => game });
