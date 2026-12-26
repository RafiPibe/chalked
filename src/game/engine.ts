import { useGameStore, effectiveOf, bridgeActive, canTarget, deriveShotMods, globalRack, isOnline, onlyMoves, safeStorage, tourBall, tourStep, washed } from '../store/gameStore';
import { inbox, tell, usePvpStore, verdict, type Heard } from '../store/pvpStore';
import { loadWuxia, playMove, sfx, unlockAudio } from './audio';
import { BallReturn, RETURN_MARGIN } from './ballReturn';
import { createBot, type MovePlan, type Plan, type Shot } from './bot';
import { legalBalls, otherGroup } from './classic';
import { BALL_R, CLASSIC_AIM, devilAt, FOOT_SPOT, HEAD_SPOT, POCKETS, RAIL, TABLE_H, TABLE_W } from './config';
import { aimedPocket, BEAR, defaultMods, DRAGON, FLASH, flashAt, hitTestBall, KICK, layoutRack, makeBall, onTheWay, PhysicsWorld, predictAim, rackPositions, seeded, SWAY, type AimPrediction, type PhysicsEvent, type Seg, type SimBall } from './physics';
import { AMBER, CHALK_BLUE, drawBall, drawBumper, drawCoin, drawCueStick, drawRack, drawShadow, paintStaticTable, paintVignette, roundRect, type View } from './render';
import { other, WAIT, type PvpAim, type PvpShot, type RoomView, type Table } from './pvp';
import { formatChips, nextTargetNumbers } from './scoring';
import type { LineItem, MoveId, MoveShot, Phase, Pt, ShotMods, Spin } from './types';
import { canArm, isTableMove, layoutShape, smoothPath, TABLES } from './wuxia';
import { drawFinish, drawSerpent, drawShatter, FINISH, finishAt, SHATTER, spine } from './wuxiaDragon';
import { COW, drawBear, drawBite, drawBlast, drawBlink, drawBolts, drawCow, drawDodger, drawFoot, drawHole, drawLane, drawLean, drawLions, drawPack, drawRider, drawRift, drawScorpion, drawSea, drawSplit, drawStorm, drawSweep, drawThread, drawTrails, drawVortex, drawWave, flashZoom, flood, loadArt, OPEN, rift, riftShift, SEA } from './wuxiaShow';
import { type Act, COW_SHOW, dragonLength, drawPearl, FIN, isWild, wildCam, wildOver, wildUnder } from './wuxiaWild';
import { pointIn, touch } from '../viewport';

interface Particle {
  kind: 'dust' | 'spark' | 'shard' | 'ring' | 'swirl';
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  rot?: number;
}

interface Popup {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  max: number;
  size: number;
}

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  r: number;
}

interface ScoringSeq {
  items: LineItem[];
  i: number;
  timer: number;
  streakStep: number;
  done: boolean;
  hold: number;
  flipped?: boolean;
}

/** The other player's turn, acted out: look, play cards one by one, line up, pull back. `t` is the time in this step. */
interface Rival {
  step: 'think' | 'cards' | 'aim' | 'pull' | 'friend'; // friend: a real one, who does all that at home
  t: number;
  plan: Plan & { shot: Shot };
  moves?: ReturnType<ReturnType<typeof createBot>['considerMoves']> | null; // Wuxia: still weighing up its ultimates
  move?: MovePlan | null;
  shot: { dx: number; dy: number; power: number };
  from: number;
}

/** An ultimate on the table. It holds still until OPEN, while the name is up, and then the balls go. */
interface Show {
  move: MoveId | 'finish';
  t: number;
  fast: boolean; // tapped past
  from: Pt; // where the cue ball was
  go?: () => void; // at OPEN
  hush: () => void; // fades its sounds
  heard?: number; // Flash Step and Shake the Head: how far their bangs and shakes have got
  wave?: Pt; // Shake the Head: which way the great wave goes
  // the moves in wuxiaWild.ts
  fin: number; // seconds since the finale began, below 0 before
  hits: (Pt & { s: number })[]; // where balls were struck, and how long ago
  track: Pt[]; // where the cue ball has been
  eaten: number; // balls potted
  gulp: number; // seconds since the last
}
const unseen = () => ({ fin: -1, hits: [], track: [], eaten: 0, gulp: 9 });

/** Against a friend: how far this screen is. */
const unplayed = () => ({
  shot: null as PvpShot | null, // on the table now
  done: false, // it is over here, and the room has yet to say what it came to
  sent: 0, // bits of steering the room has
  holding: true, // watching: waits for more steering
  held: 0, // seconds of that
  late: 0, // seconds the room has been ahead of this table
  aim: null as PvpAim | null, // theirs
  pearls: [] as { from: number; at: Pt }[], // where they hold the pearl, from which bit of steering on
  said: '', // the last aim of ours
  saidAt: 0,
});
type Ruled = Extract<Heard, { t: 'settled' }>;
const IN_HAND = 0.4; // seconds of steering a watcher keeps in hand, so that a slow line does not show
const AIM_EVERY = 0.2;

/** Coin flip, in seconds: up and down, a last hop, then lying still to be read. */
const COIN = { air: 1.15, hop: 1.45, read: 2.05, gone: 2.3, r: 10 };

const TABLE_KEY = 'chalked.table';
const MAX_PULL = 42; // cm of drag for full power
const DEADZONE = 0.05;
const GAUGE_W = 76; // px down the left edge kept free for the power bar on touch screens
const READ_MS = 300; // a finger held this long on a ball was reading it, not aiming
// boss rack opening, in seconds
const SLAM_AT = 0.95; // camera is on the pocket, bumper lands
const ZOOM = 2.6;
// picking a ball for a card: how wide the balls should get on screen, in px, and what the bar with the card's name covers
const PICK_BALL = { min: 26, max: 48 };
const PICK_BAR = 56;
const NEXT_AT = 1.6; // on to the next pocket
const LAUGH_FOR = 4.3;
const LEAVE_FOR = 0.7; // skull flies up to the top bar, see DoomIntro

const store = () => useGameStore.getState();
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Shake the whole page (HUD, table and dock), strength in px. */
export function shakeScreen(power: number) {
  if (!store().screenShake) return;
  const el = document.getElementById('root');
  if (!el?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const p = Math.min(16, power);
  const frames: Keyframe[] = [];
  for (let i = 0; i < 6; i++) {
    const k = 1 - i / 6;
    frames.push({ transform: `translate(${(Math.random() * 2 - 1) * p * k}px, ${(Math.random() * 2 - 1) * p * k}px) rotate(${(Math.random() * 2 - 1) * p * 0.035 * k}deg)` });
  }
  frames.push({ transform: 'none' });
  el.animate(frames, { duration: 180 + p * 14, easing: 'linear' });
}

/** Seconds into tidying the table: balls start to roll, all in and shaken, triangle lifts, triangle gone. The button in ShopModal runs alongside. */
const TIDY = { roll: 0.35, shake: 1.15, lift: 1.55, gone: 1.95 };

export let engine: GameEngine | null = null;

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private staticLayer = document.createElement('canvas');
  private view: View = { scale: 1, ox: 0, oy: 0, w: 1, h: 1 };
  private dpr = 1;
  world = new PhysicsWorld();
  private particles: Particle[] = [];
  private popups: Popup[] = [];
  private motes: Mote[] = [];
  private raf = 0;
  private last = 0;
  private acc = 0;
  private time = 0;
  private shake = 0;
  private hitstop = 0;
  private aim = { dirX: 1, dirY: 0, dragging: false, pressX: 0, pressY: 0, baseAngle: Math.PI, power: 0 };
  /** A finger on the table: pulling the power bar, turning the aim, carrying the cue ball, sliding it along the line for the break (the mouse does this too), or picking for a card. */
  private finger: { id: number; at: number; does: 'pull' | 'turn' | 'place' | 'slide' | 'pick' | 'draw' | 'steer'; x: number; y: number; angle: number; moved: boolean; grip?: number } | null = null;
  private mouse: { x: number; y: number } | null = null; // on the canvas, in px
  private look = { uid: '', x: 0, y: 0 }; // how far a finger has dragged the close-up, in table units
  private pointer = { x: HEAD_SPOT.x, y: HEAD_SPOT.y, inside: false };
  private strike = 0; // cue-stick follow-through animation
  private strikeFrom = { x: 0, y: 0, dirX: 1, dirY: 0, follow: 0 }; // where the cue ball stood
  private seq: ScoringSeq | null = null;
  private calm = 0; // presses before this moment (event time) only skip
  private coin: { t: number; x: number; y: number; heads: boolean } | null = null;
  private tidy: { t: number; moves: { ball: SimBall; x0: number; y0: number; x1: number; y1: number }[] } | null = null;
  private intro: { pockets: number[]; i: number; t: number } | null = null;
  private cam = { x: TABLE_W / 2, y: TABLE_H / 2, zoom: 1 };
  private ballReturn = new BallReturn();
  private bot = createBot(this.world, () => {
    const s = store();
    return s.mode === 'devil' ? devilAt(s.level, s.stakes, globalRack(s)).aim : CLASSIC_AIM[s.level];
  });
  private rival: Rival | null = null;
  private friend = { n: -1, ...unplayed() }; // n: what the room has settled so far, as this table knows it. -1 before the balls are up
  private show: Show | null = null;
  private line: Pt[] | null = null; // Monkey: what is being drawn
  private lean: Pt = { x: 0, y: 0 }; // Shake the Head: how the table lies on screen
  private flow: Pt = { x: 0, y: 0 }; // Shake the Head: how far the sea has run
  private bites = new Map<number, number>(); // Shake the Head: seconds since a lion bit at this pocket
  private trails = new Map<number, Pt[]>();
  private pearl: Pt | null = null; // what the dragon chases, once you have it
  private gulped = new Map<number, Pt & { t: number }>(); // Flash Step: on their way down the hole
  private cow: { from: Pt; dir: Pt; t: number } | null = null;
  private appearance = new Map<number, string>();
  private demoWait = 0;
  private demoShots = 0;
  private unsubs: (() => void)[] = [];
  private ro: ResizeObserver;
  private pred: AimPrediction | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    engine = this;
    for (let i = 0; i < 28; i++) this.motes.push(this.newMote(true));

    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement ?? canvas);
    this.resize();

    canvas.addEventListener('pointerdown', this.onDown);
    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerleave', this.onLeave);
    window.addEventListener('pointerup', this.onUp);
    window.addEventListener('pointercancel', this.onLost);
    canvas.addEventListener('contextmenu', this.onContext);
    window.addEventListener('keydown', this.onKey);

    this.unsubs.push(
      useGameStore.subscribe((s, prev) => {
        if (s.tableNonce !== prev.tableNonce && !s.saved) this.loadTable(s.tableLoadKind); // saved: another tab's rack
        else if (prev.saved && s.phase === prev.saved) this.reopenTable();
        if (s.phase !== prev.phase) this.onPhase(s.phase, prev.phase);
        if (s.runBalls !== prev.runBalls || s.tempOverrides !== prev.tempOverrides) this.diffAppearance();
        if (s.sealedPockets !== prev.sealedPockets) this.world.sealed = new Set(s.sealedPockets);
      }),
    );

    this.boot();
    this.raf = requestAnimationFrame(this.frame);
  }

  destroy() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.canvas.removeEventListener('pointerdown', this.onDown);
    this.canvas.removeEventListener('pointermove', this.onMove);
    this.canvas.removeEventListener('pointerleave', this.onLeave);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onLost);
    this.canvas.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('keydown', this.onKey);
    this.unsubs.forEach((u) => u());
    if (engine === this) engine = null;
  }

  // ── Setup ─────────────────────────────────────────────────────────
  private boot() {
    const s = store();
    s.recoverAfterReload();
    const st = store();
    if (st.hasRun && st.phase !== 'MENU') {
      this.reopenTable();
    } else {
      this.demoRack();
    }
  }

  /** Put a saved run's balls back where they lay, after a reload or from the title screen. */
  private reopenTable() {
    const s = store();
    if (s.mode === 'wuxia') this.prepareWuxia();
    if (!this.restoreTable(s.tableNonce)) this.loadTable('rack');
    this.world.sealed = new Set(s.sealedPockets);
    // left while the balls rolled: the same shot from the same table ends the same way
    if (s.phase === 'SIMULATING' && s.shot) {
      this.world.beginShot(s.shot.dx, s.shot.dy, s.shot.power, s.shot.spin, { ...s.shot.mods }, this.infoFor);
      const move = s.shot.mods.wuxia?.move;
      if (move) this.show = { move, t: OPEN, fast: false, from: { ...this.world.cue()! }, hush: () => {}, ...unseen() };
    }
  }

  private resize() {
    const box = this.canvas.parentElement ?? this.canvas;
    const w = Math.max(200, box.clientWidth);
    const h = Math.max(120, box.clientHeight);
    this.dpr = Math.min(h < 500 ? 3 : 2, window.devicePixelRatio || 1); // balls are tiny on a phone
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    const { side, top, bottom } = RETURN_MARGIN;
    const fullH = TABLE_H + top + bottom;
    const bar = touch ? GAUGE_W : 0;
    const scale = Math.min((w - bar) / (TABLE_W + side * 2), h / fullH);
    this.view = { scale, w, h, ox: Math.max((w - TABLE_W * scale) / 2, bar + side * scale), oy: (h - fullH * scale) / 2 + top * scale };
    const res = Math.max(ZOOM, this.dpr); // sharp enough for the boss close-ups
    this.staticLayer.width = Math.round(w * res);
    this.staticLayer.height = Math.round(h * res);
    const sctx = this.staticLayer.getContext('2d')!;
    sctx.setTransform(res, 0, 0, res, 0, 0);
    paintStaticTable(sctx, this.view);
  }

  /** What the camera shows: its zoom, and the canvas px in the middle. Stops at the canvas edge, so corner pockets don't show empty space beside the table. */
  private lens() {
    const { ox, oy, scale, w, h } = this.view;
    const z = this.cam.zoom;
    const clamp = (c: number, size: number) => Math.max(size / 2 / z, Math.min(size - size / 2 / z, c));
    return { z, x: clamp(ox + this.cam.x * scale, w), y: clamp(oy + this.cam.y * scale, h) };
  }

  private toScreen(x: number, y: number) {
    const l = this.lens();
    return { x: (this.view.ox + x * this.view.scale - l.x) * l.z + this.view.w / 2, y: (this.view.oy + y * this.view.scale - l.y) * l.z + this.view.h / 2 };
  }

  /** A ball's place on the canvas, in px. */
  ballOnScreen(id: number) {
    const b = this.world.balls.find((q) => q.id === id && q.onTable);
    return b && { ...this.toScreen(b.x, b.y), r: BALL_R * this.view.scale * this.cam.zoom };
  }

  private fromScreen(p: { x: number; y: number }) {
    const l = this.lens();
    return { x: ((p.x - this.view.w / 2) / l.z + l.x - this.view.ox) / this.view.scale, y: ((p.y - this.view.h / 2) / l.z + l.y - this.view.oy) / this.view.scale };
  }

  private toTable(e: PointerEvent | MouseEvent) {
    return this.fromScreen(pointIn(this.canvas, e));
  }

  // ── Table state ───────────────────────────────────────────────────
  private infoFor = (id: number) => {
    const r = effectiveOf(store(), id);
    if (!r) return { number: 0, suit: 'solid' as const, modifier: null, isMutated: false };
    return { ...r.eff, modifier: r.ball.modifier, isMutated: r.mutated };
  };

  loadTable(kind: 'rack' | 'respawn') {
    const s = store();
    this.tidy = null;
    const balls = s.runBalls.filter((b) => !b.shatteredInVenue);
    const shape = s.wuxia?.game === 'trial' && layoutShape(s.wuxia.table);
    const room = isOnline() ? usePvpStore.getState().room : null;
    const layout = shape ? new Map(shape.map((p, i) => [i + 1, p])) : layoutRack(balls.map((b) => ({ id: b.id, suit: b.suit })), room ? seeded(room.rack) : undefined); // the same rack on both screens
    this.friend = { n: -1, ...unplayed() };
    if (s.mode === 'wuxia') this.prepareWuxia();
    const oldCue = this.world.cue();
    const objs = balls.map((b) => {
      const p = layout.get(b.id)!;
      return makeBall(b.id, p.x, p.y, b.modifier);
    });
    let cue = makeBall(0, HEAD_SPOT.x, HEAD_SPOT.y);
    if (kind === 'respawn' && oldCue?.onTable && objs.every((o) => Math.hypot(o.x - oldCue.x, o.y - oldCue.y) > BALL_R * 2.2)) cue = makeBall(0, oldCue.x, oldCue.y);
    if (kind === 'respawn' && s.ballInHand) cue.onTable = false;
    this.world.balls = [cue, ...objs];
    this.world.sealed = new Set(s.sealedPockets);
    this.world.mods = defaultMods();
    this.world.events = [];
    this.snapshotAppearance();
    store().setTableIds(objs.map((b) => b.id));
    if (s.wuxia?.game === 'duel' && !s.wuxia.rounds.you && !s.wuxia.rounds.bot) playMove('rival'); // he walks on
    if (kind === 'respawn') {
      this.popup(TABLE_W * 0.75, TABLE_H * 0.5 - 18, 'FRESH RACK', CHALK_BLUE, 26);
      for (const o of objs) this.dust(o.x, o.y, 3, 'rgba(200,225,245,0.5)');
    }
    this.saveTable();
  }

  private prepareWuxia() {
    loadArt();
    loadWuxia();
  }

  /** Rack the balls back up while shopping: the triangle lands, the balls roll into it (potted ones out of the tray), a shake to settle them, and it lifts off. */
  tidyTable() {
    const was = new Map([...this.world.balls.filter((b) => b.onTable), ...this.ballReturn.balls].map((b) => [b.id, { x: b.x, y: b.y }]));
    this.loadTable('rack');
    sfx.pocket();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const moves = this.world.balls.map((ball) => {
      const from = was.get(ball.id) ?? POCKETS[ball.id % POCKETS.length];
      return { ball, x0: from.x, y0: from.y, x1: ball.x, y1: ball.y };
    });
    this.tidy = { t: 0, moves };
    this.stepTidy(0);
  }

  private stepTidy(dt: number) {
    const q = this.tidy!;
    const before = q.t;
    q.t += dt;
    const k = 1 - (1 - Math.min(1, Math.max(0, (q.t - TIDY.roll) / (TIDY.shake - TIDY.roll)))) ** 3;
    const shake = this.rackShake();
    for (const m of q.moves) {
      m.ball.x = m.x0 + (m.x1 - m.x0) * k + (m.ball.id ? shake : 0);
      m.ball.y = m.y0 + (m.y1 - m.y0) * k;
    }
    if (before < TIDY.roll && q.t >= TIDY.roll) sfx.feltThud();
    if (before < TIDY.shake && q.t >= TIDY.shake) sfx.clack(300);
    if (q.t >= TIDY.gone) this.tidy = null;
  }

  /** How far the triangle is pushed along the table right now. */
  private rackShake() {
    const p = (this.tidy!.t - TIDY.shake) / (TIDY.lift - TIDY.shake);
    return p > 0 && p < 1 ? Math.sin(p * Math.PI * 4) * 2 * (1 - p) : 0;
  }

  private demoRack() {
    const balls = Array.from({ length: 15 }, (_, i) => ({ id: i + 1, suit: (i + 1 === 8 ? 'eight' : i < 7 ? 'solid' : 'stripe') as 'eight' | 'solid' | 'stripe' }));
    const layout = layoutRack(balls);
    this.world.balls = [makeBall(0, HEAD_SPOT.x, HEAD_SPOT.y), ...balls.map((b) => makeBall(b.id, layout.get(b.id)!.x, layout.get(b.id)!.y))];
    this.world.sealed = new Set();
    this.demoShots = 0;
    this.demoWait = 1.2;
  }

  private saveTable() {
    if (isOnline()) return; // another game may be waiting there
    safeStorage.setItem(TABLE_KEY, JSON.stringify({ nonce: store().tableNonce, balls: this.world.balls.filter((b) => b.onTable).map((b) => ({ id: b.id, x: b.x, y: b.y })) }));
  }

  private restoreTable(nonce: number): boolean {
    try {
      const raw = safeStorage.getItem(TABLE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw) as { nonce: number; balls: { id: number; x: number; y: number }[] };
      if (data.nonce !== nonce || !Array.isArray(data.balls)) return false;
      const s = store();
      const mods = new Map(s.runBalls.map((b) => [b.id, b.modifier]));
      this.world.balls = data.balls.map((b) => makeBall(b.id, b.x, b.y, b.id === 0 ? null : (mods.get(b.id) ?? null)));
      if (!this.world.cue()) {
        const spot = this.world.findClearSpot(HEAD_SPOT.x, HEAD_SPOT.y);
        this.world.balls.unshift({ ...makeBall(0, spot.x, spot.y), onTable: !s.ballInHand });
      }
      this.snapshotAppearance();
      store().setTableIds(this.world.objectBalls().map((b) => b.id));
      return true;
    } catch {
      return false;
    }
  }

  private appearanceKey(id: number) {
    const r = effectiveOf(store(), id);
    return r ? `${r.eff.number}|${r.eff.suit}|${r.ball.modifier}` : '';
  }

  private snapshotAppearance() {
    this.appearance.clear();
    for (const b of this.world.balls) if (b.id !== 0) this.appearance.set(b.id, this.appearanceKey(b.id));
  }

  /** Paint-swirl + chime when a ball on the table changes identity (cards, undo). */
  private diffAppearance() {
    let changed = 0;
    const s = store();
    for (const b of this.world.balls) {
      if (b.id === 0 || !b.onTable) continue;
      const key = this.appearanceKey(b.id);
      const prev = this.appearance.get(b.id);
      if (prev !== undefined && prev !== key && s.phase === 'AIMING') {
        changed++;
        this.paintSwirl(b.x, b.y);
      }
      this.appearance.set(b.id, key);
      const rb = s.runBalls.find((r) => r.id === b.id);
      if (rb) b.modifier = rb.modifier;
    }
    if (changed) sfx.transformChime();
  }

  private onPhase(phase: Phase, prev: Phase) {
    if (phase === 'MENU') {
      if (store().saved === prev) this.saveTable(); // another tab may have written its own table over this one
      this.demoRack();
      // a run abandoned while its points were counted must not come back when the count ends
      this.seq = null;
      this.coin = null;
      this.endShow();
    }
    if (prev === 'MENU' && phase === 'AIMING' && !store().hasRun) this.demoRack();
    this.finger = null;
    if (phase === 'AIMING') this.aim.dragging = false;
    if ((prev === 'SHOP' || prev === 'DEAL') && phase === 'AIMING' && store().activeBoss) {
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.intro = { pockets: still ? [] : store().sealedPockets, i: 0, t: 0 };
      store().setIntro('block');
    } else if (phase !== 'AIMING') this.endIntro();
  }

  endIntro() {
    if (!this.intro) return;
    this.intro = null;
    store().setIntro(null);
  }

  /** Straight to the end, but still lets the skull fly to its place. */
  skipIntro() {
    if (!this.intro || store().intro === 'leave') return;
    this.intro.i = this.intro.pockets.length;
    this.intro.t = 0;
    store().setIntro('leave');
  }

  /** Points being counted: the first press jumps to the total, the next one moves on. */
  private skipCount() {
    const q = this.seq;
    if (!q) return;
    if (q.done) q.hold = 0;
    else {
      q.i = q.items.length;
      q.timer = 0;
      this.coin = null;
      store().setCoinInAir(false);
    }
  }

  /** Zoom to each sealed pocket and slam its bumper in, pull back, hold while the skull laughs, then while it leaves. */
  private stepIntro(dt: number) {
    const q = this.intro!;
    const before = q.t;
    q.t += dt;
    if (q.i < q.pockets.length) {
      const p = POCKETS[q.pockets[q.i]];
      if (before < SLAM_AT && q.t >= SLAM_AT) {
        this.sparks(p.x, p.y, 30, '#f3d48a');
        this.dust(p.x, p.y, 14, 'rgba(210,190,150,0.6)');
        this.shake = 10;
        shakeScreen(9);
        sfx.slam();
      }
      if (q.t >= NEXT_AT) {
        q.i++;
        q.t = 0;
      }
    } else if (store().intro === 'block') {
      if (q.t < 0.45) return;
      store().setIntro('laugh');
      q.t = 0;
    } else if (store().intro === 'laugh') {
      if (q.t < LAUGH_FOR) return;
      store().setIntro('leave');
      q.t = 0;
    } else if (q.t >= LEAVE_FOR) {
      sfx.stamp();
      this.endIntro();
    }
  }

  /** Balls this card could be used on, whatever has been picked already. */
  private pickable() {
    const { targeting, runBalls, tempOverrides, tableIds } = store();
    const seen = washed(runBalls, tempOverrides);
    return this.world.objectBalls().filter((b) => targeting!.cardId === 'mirror_ball' || canTarget(targeting!.cardId, seen.find((r) => r.id === b.id), [], tableIds));
  }

  /** Close-up while a card waits for a ball or pocket: everything you can pick, in the middle and as big as fits. Balls too far apart for that run off the sides, and the mouse or a drag brings them in. */
  private pickShot() {
    const s = store();
    const t = s.targeting;
    if (!t || t.kind === 'choice' || s.turn === 'bot' || s.phase !== 'AIMING') return null;
    const spots = t.kind === 'balls' ? this.pickable() : POCKETS;
    if (!spots.length) return null;
    if (this.look.uid !== t.uid) this.look = { uid: t.uid, x: 0, y: 0 };
    const { w, h, scale } = this.view;
    const bar = t.kind === 'balls' ? PICK_BAR : 0; // over the middle of the table for pockets
    const pad = t.kind === 'balls' ? BALL_R * 3 : 12;
    const xs = spots.map((b) => b.x);
    const ys = spots.map((b) => b.y);
    const box = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 };
    const fit = Math.min(w / box.w, (h - bar) / box.h) / scale;
    const ball = BALL_R * 2 * scale;
    const zoom = Math.max(1, t.kind === 'balls' ? Math.min(PICK_BALL.max / ball, Math.max(PICK_BALL.min / ball, fit)) : fit);
    // how far the middle may move before the last ball is in view
    const rx = Math.max(0, box.w - w / scale / zoom) / 2;
    const ry = Math.max(0, box.h - (h - bar) / scale / zoom) / 2;
    const reach = (r: number, at: number) => Math.max(-r, Math.min(r, at));
    if (touch || !this.mouse) {
      this.look.x = reach(rx, this.look.x);
      this.look.y = reach(ry, this.look.y);
    } else {
      this.look.x = reach(rx, (this.mouse.x / w - 0.5) * 2.6 * rx);
      this.look.y = reach(ry, (this.mouse.y / h - 0.5) * 2.6 * ry);
    }
    return { x: box.x + this.look.x, y: box.y + this.look.y - bar / 2 / scale / zoom, zoom };
  }

  private stepCamera(dt: number) {
    const q = this.intro;
    const pick = this.pickShot();
    const told = tourStep(store()) === 'ball' ? this.world.balls.find((b) => b.id === tourBall(store())) : null;
    const p = q && q.i < q.pockets.length ? { ...POCKETS[q.pockets[q.i]], zoom: ZOOM } : told ? { x: told.x, y: told.y, zoom: ZOOM } : pick;
    const still = (pick || told) && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const k = still || this.finger?.does === 'pick' ? 1 : 1 - Math.exp(-dt * (pick ? 9 : 5.5));
    const was = { ...this.cam };
    this.cam.x += ((p?.x ?? TABLE_W / 2) - this.cam.x) * k;
    this.cam.y += ((p?.y ?? TABLE_H / 2) - this.cam.y) * k;
    this.cam.zoom += ((p?.zoom ?? 1) - this.cam.zoom) * k;
    if (!p && this.cam.zoom < 1.001) this.cam = { x: TABLE_W / 2, y: TABLE_H / 2, zoom: 1 };
    if (pick && this.mouse) {
      // the table moved under the mouse
      this.pointer = { ...this.fromScreen(this.mouse), inside: this.pointer.inside };
      if (Math.hypot(this.cam.x - was.x, this.cam.y - was.y) + Math.abs(this.cam.zoom - was.zoom) > 0.01) this.updateHover(this.pointer, 'AIMING');
    }
  }

  // ── Loop ──────────────────────────────────────────────────────────
  private frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 1 / 60;
    this.last = now;
    this.acc += dt;
    const step = 1 / 60;
    while (this.acc >= step) {
      this.update(step);
      this.acc -= step;
    }
    this.render();
  };

  private update(dt: number) {
    this.time += dt;
    if (isOnline()) this.stepFriend(dt);
    const phase = store().phase;
    if (this.show) this.stepShow(dt);
    const finish = this.show?.move === 'finish';
    if (this.hitstop > 0) {
      this.hitstop--;
    } else if (!finish && !(this.show && this.show.t < OPEN) && (phase === 'SIMULATING' || phase === 'MENU' || phase === 'GAME_OVER' || phase === 'VICTORY')) {
      for (let n = this.show?.fast || this.friend.late > 1 ? 8 : 1; n > 0; n--) {
        if (phase === 'SIMULATING' && isOnline() && (this.friend.done || this.waits())) break;
        this.leadDragon();
        this.world.tick();
        if (phase === 'SIMULATING') this.keepTilt();
        this.handleEvents(phase === 'SIMULATING');
        if (phase !== 'SIMULATING' || !this.world.isSettled() || this.performing()) continue;
        this.onSettled();
        break;
      }
    }
    if (!finish && (phase === 'MENU' || phase === 'GAME_OVER' || phase === 'VICTORY')) this.updateDemo(dt);
    if (this.seq) this.updateScoring(dt);
    this.stepRival(dt);
    if (this.coin) {
      const before = this.coin.t;
      this.coin.t += dt;
      for (const hit of [COIN.air, COIN.hop]) {
        if (before >= hit || this.coin.t < hit) continue;
        sfx.coin(true);
        this.dust(this.coin.x, this.coin.y, 6, 'rgba(200,230,215,0.45)');
      }
      if (this.coin.t > COIN.gone) this.coin = null;
    }
    if (this.tidy) this.stepTidy(dt);
    if (this.intro) this.stepIntro(dt);
    if (this.ballReturn.step(dt, this.returnIds())) sfx.clack(200);
    this.stepCamera(dt);

    this.strike = Math.max(0, this.strike - dt * 3);
    this.shake *= 0.86;
    if (this.shake < 0.2) this.shake = 0;
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const drag = p.kind === 'spark' ? 0.9 : 0.94;
      p.vx *= drag;
      p.vy *= drag;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const p of this.popups) {
      p.life -= dt;
      p.y -= dt * 9;
    }
    this.popups = this.popups.filter((p) => p.life > 0);
    for (const m of this.motes) {
      m.x += m.vx * dt;
      m.y += m.vy * dt;
      if (m.x < -RAIL || m.x > TABLE_W + RAIL || m.y < -RAIL || m.y > TABLE_H + RAIL) Object.assign(m, this.newMote(false));
    }
  }

  /** Balls in the return, in tray order. A scratched cue ball waits at the end until it is placed. */
  private returnIds(): number[] {
    const s = store();
    if (!s.hasRun || s.phase === 'MENU') return [];
    const ids = this.world.cue()?.onTable === false ? [...s.pottedIds, 0] : s.pottedIds;
    return ids.slice(-16); // all that the tray holds, and a trial table has more
  }

  private updateDemo(dt: number) {
    if (!this.world.isSettled()) return;
    this.demoWait -= dt;
    if (this.demoWait > 0) return;
    const objs = this.world.objectBalls();
    const cue = this.world.cue();
    if (!cue?.onTable || objs.length < 4 || this.demoShots > 7) {
      this.demoRack();
      return;
    }
    const target = objs[Math.floor(Math.random() * objs.length)];
    const first = this.demoShots === 0;
    const tx = first ? objs.reduce((a, b) => (a.x < b.x ? a : b)).x : target.x;
    const ty = first ? TABLE_H / 2 + (Math.random() - 0.5) * 2 : target.y;
    this.world.beginShot(tx - cue.x, ty - cue.y, first ? 0.95 : 0.45 + Math.random() * 0.35, { x: 0, y: (Math.random() - 0.5) * 0.6 }, defaultMods(), () => ({ number: 1, suit: 'solid', modifier: null, isMutated: false }));
    this.demoShots++;
    this.demoWait = 1.6;
  }

  private handleEvents(audible: boolean) {
    const ev = this.world.events;
    this.world.events = [];
    for (const e of ev) this.onEvent(e, audible);
  }

  private onEvent(e: PhysicsEvent, audible: boolean) {
    switch (e.type) {
      case 'clack':
        if (audible) sfx.clack(e.speed);
        if (audible && e.speed > 400) this.sentFlying(e);
        if (e.speed > 220) this.dust(e.x, e.y, 2, 'rgba(225,235,245,0.4)');
        break;
      case 'cushion':
        if (audible) sfx.rail(e.speed);
        break;
      case 'bumper':
        if (audible) sfx.rail(e.speed * 1.3);
        this.sparks(e.x, e.y, 5, '#f3d48a');
        break;
      case 'pot':
        if (audible) sfx.pocket();
        if (audible) {
          if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) this.ballReturn.add(e.id, e.pocketId);
          if (e.id !== 0) store().addPotted(e.id);
        }
        this.dust(e.x, e.y, 6, 'rgba(160,200,230,0.45)');
        if (audible && this.show && !still()) {
          const p = POCKETS[e.pocketId];
          this.particles.push({ kind: 'ring', x: p.x, y: p.y, vx: 0, vy: 0, life: 0.6, max: 0.6, size: 16, color: '#ffd34d' });
          this.sparks(p.x, p.y, 10, '#ffd34d');
          if (this.show.move === 'scorpion' && this.show.gulp > 0.08) sfx.wuxia('snap', 0.5, 0.75, 0.35);
          this.show.eaten++;
          this.show.gulp = 0;
          if (this.show.move === 'sway' && this.world.moveTime !== null && (this.bites.get(p.id) ?? 1) > 0.15) {
            this.bites.set(p.id, 0);
            sfx.bite();
          }
        }
        break;
      case 'gulp':
        if (!audible) break;
        store().addPotted(e.id);
        if (this.show?.move === 'dragon') {
          sfx.comboChime(this.show.eaten++);
          sfx.bite();
          this.show.gulp = 0;
          this.show.hits.push({ x: e.x, y: e.y, s: 0 });
          if (!still()) this.sparks(e.x, e.y, 10, '#ffd34d');
          break;
        }
        sfx.pocket();
        this.gulped.set(e.id, { x: e.x, y: e.y, t: 0 });
        if (!still()) this.sparks(e.x, e.y, 6, '#7fd8e8');
        break;
      case 'quake':
        sfx.quake(e.n);
        if (still()) break;
        this.shake = e.n === 2 ? 16 : 10;
        shakeScreen(e.n === 2 ? 16 : 9);
        for (const b of this.world.objectBalls()) this.dust(b.x, b.y, 2, 'rgba(255,217,138,0.5)');
        break;
      case 'blast':
        sfx.burst();
        sfx.thunder();
        sfx.volatileBoom();
        if (still()) break;
        this.jolt(26);
        for (const b of this.world.balls) if (b.onTable) this.sparks(b.x, b.y, 8, b.id % 2 ? '#ffd34d' : '#ff7a3c');
        break;
      case 'through': {
        const far = this.world.balls.find((b) => b.id === e.id)!;
        const d = Math.hypot(far.x - e.x, far.y - e.y) || 1;
        this.cow = { from: { x: far.x, y: far.y }, dir: { x: (far.x - e.x) / d, y: (far.y - e.y) / d }, t: 0 };
        sfx.moo();
        this.jolt(16);
        break;
      }
      case 'volatile':
        if (audible) sfx.volatileBoom();
        this.shake = Math.max(this.shake, 9);
        this.hitstop = 3;
        this.sparks(e.x, e.y, 26, '#ff7a3c');
        this.particles.push({ kind: 'ring', x: e.x, y: e.y, vx: 0, vy: 0, life: 0.45, max: 0.45, size: 36, color: '#ff8a4a' });
        break;
    }
  }

  // ── Wuxia ─────────────────────────────────────────────────────────
  private startShow(move: Show['move'], from: Pt, go?: () => void) {
    this.show = { move, t: 0, fast: false, from: { x: from.x, y: from.y }, go, hush: playMove(move), ...unseen() };
    this.trails.clear();
    this.gulped.clear();
    this.cow = null;
    this.bites.clear();
    this.pearl = null;
    this.lean = { x: 0, y: 0 };
    this.flow = { x: 0, y: 0 };
    store().setShow({ move, by: store().turn });
  }

  private stepShow(dt: number) {
    const q = this.show!;
    const before = q.t;
    q.t += dt;
    if (q.move === 'finish') {
      // it swallows what the loser left: what it passes, and in the end the rest comes to it
      const h = finishAt(q.t);
      for (const g of q.hits) g.s += dt;
      for (const b of this.world.objectBalls()) {
        const d = Math.hypot(h.x - b.x, h.y - b.y);
        if (d < 16) {
          b.onTable = false;
          q.hits.push({ x: b.x, y: b.y, s: 0 });
          sfx.comboChime(q.eaten++);
          this.sparks(b.x, b.y, 12, '#ffd34d');
        } else if (d < 34 || q.t > 2.2) {
          const k = Math.min(1, ((q.t > 2.2 ? 480 : 200) * dt) / d);
          Object.assign(b, { x: b.x + (h.x - b.x) * k, y: b.y + (h.y - b.y) * k });
        }
      }
      // fireworks
      if (Math.floor(q.t / 0.3) !== Math.floor(before / 0.3)) for (const c of ['#ffd34d', '#ff5a3c']) this.sparks(Math.random() * TABLE_W, Math.random() * TABLE_H, 14, c);
      if (q.t >= FINISH) this.endShow();
      return;
    }
    if (before < OPEN && q.t >= OPEN) {
      store().setShow(null);
      q.go?.();
    }
    if (this.cow) this.cow.t += dt * (q.fast ? 8 : 1);
    if (q.move === 'flash') this.stepFlash(q);
    if (q.move === 'sway') this.stepSway(q, dt);
    if (isWild(q.move) && q.t >= OPEN && !still()) this.stepWild(q, dt * (q.fast ? 8 : 1));
    for (const g of this.gulped.values()) g.t += dt * (q.fast ? 8 : 1);
    const tilt = this.leanNow();
    const k = 1 - Math.exp(-dt * 7);
    this.lean.x += ((tilt ? tilt.x : 0) - this.lean.x) * k;
    this.lean.y += ((tilt ? tilt.y : 0) - this.lean.y) * k;
    if (q.t < OPEN || still()) return;
    for (const b of this.world.balls) {
      const tail = this.trails.get(b.id) ?? [];
      if (b.onTable && Math.hypot(b.vx, b.vy) > 45) tail.push({ x: b.x, y: b.y });
      else tail.shift();
      if (tail.length > 11) tail.shift();
      this.trails.set(b.id, tail);
    }
  }

  /** The bangs and shakes of Flash Step, each as its moment goes by. */
  private stepFlash(q: Show) {
    const m = this.world.moveTime;
    if (m === null || q.t < OPEN) return;
    const was = q.heard ?? 0;
    q.heard = m;
    const passed = (at: number) => was < at && m >= at;
    const to = this.world.mods.wuxia!.path![1];
    for (let n = 0; n < FLASH.steps; n++)
      if (passed(FLASH.start + ((FLASH.secs - FLASH.start) * n) / FLASH.steps)) {
        if (!q.fast) sfx.dash(n);
        this.jolt(5 + n);
      }
    if (passed(FLASH.burst)) {
      sfx.burst();
      this.jolt(18);
      if (!still()) for (const c of ['#ffd34d', '#7fe3f2', '#f0506e', '#fff3da']) this.sparks(to.x, to.y, 22, c);
    }
    if (passed(FLASH.land)) {
      sfx.volatileBoom();
      this.jolt(12);
      this.dust(to.x, to.y, 14, 'rgba(225,235,245,0.6)');
    }
  }

  /** The balls are done, but the show is not. */
  private performing() {
    if (this.cow && this.cow.t < (still() ? COW.secs : COW_SHOW.secs)) return true; // still in the air
    if (this.show?.move === 'dragon' && !still()) return this.boom() < SHATTER;
    return !!this.show && !still() && isWild(this.show.move) && this.show.move !== 'cow' && this.show.fin < FIN;
  }

  /** Seconds since the dragon blew the table apart, below 0 before. */
  private boom() {
    const { landed, time } = this.world;
    return landed === null ? -1 : time - landed - DRAGON.coil;
  }

  /** A move has sent a ball flying. */
  private sentFlying(p: Pt) {
    const q = this.show;
    if (!q || still() || (q.move !== 'monkey' && q.move !== 'kick')) return;
    if (!q.fast && !q.hits.some((h) => h.s < 0.07)) {
      if (q.move === 'monkey') sfx.wuxia('monkey', 0.4, 1.3 + Math.random() * 0.6, 0.45);
      else sfx.wuxia('boom', 0.6, 1.5, 0.4);
    }
    if (!q.hits.some((h) => h.s < 0.25 && Math.hypot(h.x - p.x, h.y - p.y) < 22)) q.hits.push({ x: p.x, y: p.y, s: 0 }); // room to read them
    if (q.move === 'kick') this.shake = Math.max(this.shake, 9);
  }

  /** The clock, the sounds and the shakes of the moves in wuxiaWild.ts. */
  private stepWild(q: Show, step: number) {
    const m = this.world.time;
    const was = q.heard ?? 0;
    q.heard = m;
    const passed = (at: number) => was < at && m >= at;
    /** Every `secs` from `from` on, until `to`. */
    const beat = (from: number, to: number, secs: number, does: (n: number) => void) => {
      const n = Math.floor((m - from) / secs);
      if (!q.fast && m >= from && m < to && n !== Math.floor((was - from) / secs)) does(n);
    };
    q.gulp += step;
    q.hits = q.hits.filter((h) => (h.s += step) < (q.move === 'dragon' ? 4 : 0.6)); // that long, as they slide down the dragon
    const cue = this.world.cue()!;
    if (q.move === 'kick' && this.world.moveTime !== null) q.track.push({ x: cue.x, y: cue.y });

    if (q.move === 'monkey' && q.fin < 0) beat(0, 9, 0.3, (n) => sfx.drum(n % 4 === 0));
    if (q.move === 'dragon' && q.fin < 0)
      beat(0, DRAGON.secs, 0.2, (n) => {
        sfx.drum(n % 3 === 0);
        this.sparks((n * 61) % TABLE_W, n % 2 ? -7 : TABLE_H + 7, 9, n % 4 < 2 ? '#ff5a3c' : '#ffd34d'); // firecrackers on the rails
      });
    if (q.move === 'scorpion' && q.fin < 0) beat(0, 9, 0.45, (n) => sfx.wuxia('claw', 0.35, 0.7 + (n % 3) * 0.2, 0.4));
    if (q.move === 'kick') {
      if (passed(1 / 60)) this.jolt(18);
      if (q.fin < 0) beat(0.55, KICK.until, Math.PI / 9, () => {
        sfx.drum(true);
        this.shake = Math.max(this.shake, 6);
      });
    }
    if (q.move === 'bear') {
      beat(0.05, BEAR.at[2] + 0.3, 0.28, (n) => sfx.wuxia('whip', 0.3, 1.9 + (n % 2) * 0.4, 0.25));
      BEAR.at.forEach((at) => passed(at - 0.25) && !q.fast && sfx.wuxia('claw', 0.5, 0.8, 0.4));
    }
    if (this.cow) {
      const [now, then] = [this.cow.t, this.cow.t - step];
      if (!q.fast && now > COW_SHOW.stampede && now < 1.9 && Math.floor(now / 0.13) !== Math.floor(then / 0.13)) {
        sfx.drum(Math.random() < 0.4);
        this.shake = Math.max(this.shake, 4);
      }
      if (then < COW_SHOW.land && now >= COW_SHOW.land) {
        sfx.burst();
        sfx.wuxia('moo', 1, 0.75, 1.5);
        this.jolt(20);
      }
    }

    if (q.move === 'cow') return; // it has its own end
    if (q.fin >= 0) q.fin += step;
    else if (q.move === 'scorpion' ? this.world.isSettled() : q.move === 'dragon' ? this.world.landed !== null : this.world.moveTime === null) {
      q.fin = 0;
      this.jolt(18);
      sfx.burst();
      if (q.move === 'monkey') sfx.wuxia('monkey', 1, 0.65, 1.4);
      if (q.move === 'scorpion' || q.move === 'dragon') sfx.wuxia('moo', 1, q.move === 'dragon' ? 0.35 : 0.45, 1.3); // a burp
      if (q.move === 'kick' || q.move === 'bear') sfx.wuxia('shout', 0.9, q.move === 'bear' ? 0.7 : 1.1, 1.4);
      for (const c of ['#ffd34d', '#ff5c9e', '#58c7e8', '#fff3da']) this.sparks(TABLE_W / 2, TABLE_H / 2, 20, c);
    }
  }

  /** What wuxiaWild.ts needs to know to draw this moment. */
  private act(at: number): Act {
    const q = this.show!;
    const { mods, balls } = this.world;
    return {
      at, t: this.time, fin: q.fin, cue: this.world.cue()!, from: q.from, dir: { x: this.aim.dirX, y: this.aim.dirY }, path: mods.wuxia?.path ?? [],
      pocket: mods.magneticPocketId === null ? null : POCKETS[mods.magneticPocketId], cow: this.cow, taken: balls.filter((b) => b.onTable && b.to !== null),
      hits: q.hits, track: q.track, eaten: q.eaten, gulp: q.gulp, head: this.world.head, flight: this.world.flight, pearl: this.pearlAt(), boom: this.boom(),
    };
  }

  private jolt(power: number) {
    if (still()) return;
    this.shake = Math.max(this.shake, power);
    shakeScreen(power);
  }

  /** The drums, thunder and waves of Shake the Head, each as its moment goes by. */
  private stepSway(q: Show, dt: number) {
    const step = dt * (q.fast ? 8 : 1);
    this.flow.x += this.lean.x * 110 * step;
    this.flow.y += this.lean.y * 110 * step;
    for (const [id, s] of this.bites) this.bites.set(id, s + step);
    const m = this.world.moveTime;
    if (m === null || q.t < OPEN) return;
    const was = q.heard ?? 0;
    q.heard = m;
    const passed = (at: number) => was < at && m >= at;
    const beat = Math.floor(m / SEA.beat);
    if (!q.fast && beat !== Math.floor(was / SEA.beat)) {
      sfx.drum(beat % 4 === 0);
      if (beat % 4 === 0 && !still()) this.shake = Math.max(this.shake, 5); // the table only: shaking the whole page this often drops frames
      // firecrackers along the rails
      if (!still()) for (const y of [-6, TABLE_H + 6]) this.sparks(Math.random() * TABLE_W, y, 9, beat % 2 ? '#ff5a3c' : '#ffd34d');
    }
    if (SEA.acts.some(passed)) {
      sfx.thunder();
      this.jolt(14);
    }
    if (passed(SEA.wave)) {
      const l = Math.hypot(this.lean.x, this.lean.y);
      q.wave = l > 0.1 ? { x: this.lean.x / l, y: this.lean.y / l } : { x: 1, y: 0 };
    }
    if (passed(SEA.crash)) {
      sfx.burst();
      this.jolt(18);
      if (!still()) for (const c of ['#fff3da', '#8fd0dc', '#58b7c9']) for (let i = 0; i < 6; i++) this.sparks(Math.random() * TABLE_W, Math.random() * TABLE_H, 6, c);
    }
  }

  /** Which way the table leans at this moment. The rival's leans are all known from the start. */
  private leanNow(): Pt | undefined {
    const { moveTime, mods } = this.world;
    const tilt = mods.wuxia?.tilt;
    if (!tilt || mods.wuxia!.move !== 'sway' || moveTime === null || !this.show || this.show.t < OPEN) return;
    return tilt[Math.min(tilt.length - 1, Math.floor(moveTime / SWAY.every))];
  }

  private endShow() {
    this.line = null;
    this.trails.clear();
    this.gulped.clear();
    this.cow = null;
    if (!this.show) return;
    this.show.hush();
    this.show = null;
    store().setShow(null);
  }

  /** A press while a move is on: past the name, then past the rolling. The balls end where they would have. */
  private skipShow() {
    const q = this.show!;
    q.hush();
    if (q.move === 'finish') this.endShow();
    else if (q.t < OPEN) q.t = OPEN - 1e-6;
    else q.fast = true;
  }

  /** You are the one leaning the table or leading the dragon, or are about to. */
  private steering() {
    return (this.show?.move === 'sway' || this.show?.move === 'dragon') && store().turn === 'you' && this.world.moveTime !== null && this.world.landed === null;
  }

  private steerTo(p: Pt | null) {
    if (this.show?.move === 'dragon') {
      if (p) this.pearl = { x: p.x, y: p.y }; // let go of, it stays where it is
      return;
    }
    const x = p ? (p.x - TABLE_W / 2) / 45 : 0;
    const y = p ? (p.y - TABLE_H / 2) / 45 : 0;
    const l = Math.max(1, Math.hypot(x, y));
    this.world.steer = { x: x / l, y: y / l };
  }

  /** The dragon flies at the pearl, and straight on for a moment once it is there. */
  private leadDragon() {
    const { head } = this.world;
    if (!head || !this.pearl) return;
    const [x, y] = [this.pearl.x - head.x, this.pearl.y - head.y];
    const l = Math.hypot(x, y);
    this.world.steer = l > 6 ? { x: x / l, y: y / l } : { x: 0, y: 0 };
  }

  /** Nobody holds it right after a reload: then it is just ahead. */
  private pearlAt(): Pt {
    const { head } = this.world;
    return this.pearl ?? (head ? { x: head.x + Math.cos(head.a) * 40, y: head.y + Math.sin(head.a) * 40 } : { x: 0, y: 0 });
  }

  /** Every lean is saved as it is made, so a reload plays the same ones again. */
  private keepTilt() {
    const m = this.world.mods.wuxia;
    if (!m?.tilt) return;
    if (isOnline()) return this.tellTilt(m.move === 'dragon' && this.world.landed === null ? 2 : 1);
    const unsaved = m.tilt.length - (store().shot?.mods.wuxia?.tilt?.length ?? 0);
    if (unsaved >= (m.move === 'dragon' && this.world.landed === null ? 5 : 1)) store().steerShot([...m.tilt]); // twice a second will do for the dragon: every save redraws the page
  }

  /** Is there a shot to line up, or does the chosen move want something else first? */
  private lined() {
    const s = store();
    const w = s.wuxia;
    if (!w) return true;
    if (this.show || onlyMoves(s)) return false;
    return !w.armed || w.armed === 'cow' || w.armed === 'kick' || (w.armed === 'scorpion' && w.pocket !== null);
  }

  /** The table was pressed with a move waiting that is not a plain shot. */
  private pressMove(e: PointerEvent, p: Pt) {
    const s = store();
    const armed = s.wuxia?.armed;
    const hold = (does: 'place' | 'draw') => {
      const at = pointIn(this.canvas, e);
      this.finger = { id: e.pointerId, at: e.timeStamp, does, x: at.x, y: at.y, angle: 0, moved: false };
      this.pointer = { x: p.x, y: p.y, inside: true };
      this.canvas.setPointerCapture?.(e.pointerId);
    };
    if (armed === 'flash') {
      if (e.pointerType === 'touch') hold('place');
      else this.placeCue(p);
    } else if (armed === 'scorpion') {
      s.aimMove(this.nearestPocket(p));
      sfx.chalkBrush();
    } else if (armed === 'monkey') {
      const cue = this.world.cue()!;
      hold('draw');
      this.line = [{ x: cue.x, y: cue.y }, { x: p.x, y: p.y }];
    } else if (isTableMove(armed)) {
      this.playMove({});
      this.pearl = { x: p.x, y: p.y };
    }
  }

  /** A move that needs no aim. */
  private playMove(extra: Omit<MoveShot, 'move'>) {
    if (extra.path) {
      const [a, b] = extra.path;
      this.updateAimDir({ x: b.x - a.x + this.world.cue()!.x, y: b.y - a.y + this.world.cue()!.y });
    }
    this.steerTo(null);
    this.shoot(0, { x: 0, y: 0 }, { seed: Math.floor(Math.random() * 1e9), ...extra });
  }

  private settleWuxia() {
    if (isOnline()) return this.reportTable();
    const r = store().resolveWuxia(this.world.telemetry, this.world.objectBalls().map((b) => b.id));
    this.show = null;
    this.trails.clear();
    this.gulped.clear();
    this.cow = null;
    this.line = null;
    const s = store();
    if (r.newRack) sfx.comboChime(6); // the balls are up again already
    else {
      if (r.foul && !r.over) this.world.cue()!.onTable = false;
      s.setTableIds(this.world.objectBalls().map((b) => b.id));
      this.saveTable();
    }
    if (r.over === 'win' && !still() && (s.wuxia!.game === 'duel' || s.wuxia!.table === TABLES.length - 1)) this.startShow('finish', this.world.cue()!);
    else if (r.over === 'win') sfx.win();
    else if (r.over || r.foul) sfx.bust();
  }

  // ── Against a friend ──────────────────────────────────────────────
  // Both screens play every shot. Whoever took it reports the table, the room rules on it, and both tables are then set to what the room says.

  /** What the room has said, as soon as this table is ready for it, and your clock. */
  private stepFriend(dt: number) {
    const f = this.friend;
    // left far behind, as by a hidden tab: straight to where things stand
    const last = inbox.map((m) => m.t).lastIndexOf('settled');
    const behind = inbox.some((m, i) => (m.t === 'settled' && i < last) || (m.t === 'shot' && i > last && last >= 0));
    if (behind) this.takeRuling(inbox.splice(0, last + 1)[last] as Ruled);
    while (inbox.length && this.hears(inbox[0])) inbox.shift();
    f.late = inbox[0]?.t === 'settled' ? f.late + dt : 0;
    this.followPearl(dt);
    if (f.late > 1 && this.show && this.show.t < OPEN) this.show.t = OPEN - 1e-6;

    const s = store();
    const { endsAt } = usePvpStore.getState();
    if (s.phase !== 'AIMING' || s.turn !== 'you' || endsAt === null) return;
    const over = performance.now() - endsAt;
    if (over < 0) this.tellAim();
    else if (over < WAIT.grace) this.shootAnyway();
  }

  /** Watching the dragon: the pearl goes where your friend had it at this point of the flight. */
  private followPearl(dt: number) {
    const { pearls } = this.friend;
    const { moveTime } = this.world;
    if (!pearls.length || moveTime === null) return;
    while (pearls.length > 1 && pearls[1].from * DRAGON.every <= moveTime) pearls.shift();
    const { at } = pearls[0];
    const k = 1 - Math.exp(-dt * 12);
    this.pearl = this.pearl ? { x: this.pearl.x + (at.x - this.pearl.x) * k, y: this.pearl.y + (at.y - this.pearl.y) * k } : at;
  }

  /** False when it has to wait for the balls on this screen. */
  private hears(m: Heard): boolean {
    const f = this.friend;
    switch (m.t) {
      case 'clock':
        usePvpStore.setState({ endsAt: m.at + m.left });
        break;
      case 'aim':
        f.aim = m.aim;
        break;
      case 'shot':
        if (m.n === f.n && !f.shot && store().turn === 'bot') this.replay(m.shot);
        break;
      case 'steer':
        if (!f.shot || !this.world.mods.wuxia?.tilt) break;
        if (m.pearl) f.pearls.push({ from: this.world.mods.wuxia.tilt.length, at: m.pearl });
        this.world.mods.wuxia.tilt.push(...m.tilt);
        break;
      case 'settled': {
        const cut = m.skipped || (this.waits() && this.nextTilt() <= 0); // it never came, or no more steering will
        if (m.n > f.n && f.shot && !f.done && !cut) return false;
        if (m.n > f.n) this.takeRuling(m);
        break;
      }
      case 'room':
        this.takeRoom(m.room, m);
    }
    return true;
  }

  /** The room as a whole: on sitting down, when the line was broken, when it did not take a shot, and at the end. */
  private takeRoom(r: RoomView, { at, back }: Heard) {
    const f = this.friend;
    if (r.phase === 'over') {
      usePvpStore.setState({ room: r, endsAt: null });
      if (!store().hasRun) return;
      this.endShow(); // someone left, or this screen missed the last blow
      store().endOnline(r.winner === r.seat);
      if (r.winner === r.seat) sfx.win();
      else sfx.bust();
      return;
    }
    if (r.n !== f.n || (!back && !(f.shot && r.step === 'roll'))) {
      usePvpStore.setState({ room: r });
      this.lay(r.table);
      this.friend = { n: r.n, ...unplayed() };
      store().followRoom(r.seat, r.duel!, this.world.objectBalls().map((b) => b.id));
      this.lineUp();
    }
    const now = this.friend;
    if (now.shot) {
      // only what got lost on the way
      const theirs = r.shot?.tilt ?? [];
      if (store().turn === 'you') {
        if (r.step === 'aim') tell({ t: 'shot', n: now.n, shot: now.shot });
        now.sent = theirs.length;
        this.tellTilt(1);
      } else this.world.mods.wuxia?.tilt?.push(...theirs.slice(this.world.mods.wuxia.tilt.length));
      if (now.done) this.tellTable();
      return;
    }
    usePvpStore.setState({ endsAt: r.step === 'aim' && r.left !== null ? at + r.left : null });
    if (r.step === 'sync') {
      if (!r.n && !back) playMove('rival'); // your friend walks on
      tell({ t: 'ready', n: r.n });
    }
    if (r.step === 'roll' && r.shot) {
      this.replay(r.shot);
      useGameStore.setState(({ wuxia }) => ({ wuxia: { ...wuxia!, qi: { you: r.duel!.qi[r.seat], bot: r.duel!.qi[other(r.seat)] } } })); // it had been paid already
    }
  }

  private takeRuling(m: Ruled) {
    const { room } = usePvpStore.getState();
    const { seat } = room!;
    const { n, duel, table, rack } = m;
    const shooter = store().turn === 'you' ? seat : other(seat);
    usePvpStore.setState({ endsAt: null, room: { ...room!, n, duel, table, rack, step: 'sync', shot: null } });
    this.endShow();
    this.lay(table);
    this.friend = { n, ...unplayed() };
    const won = m.winner === null ? null : m.winner === seat;
    store().followRoom(seat, duel, this.world.objectBalls().map((b) => b.id), { call: verdict(m, seat, shooter), again: m.again, won });
    this.lineUp();
    if (won) {
      if (still()) sfx.win();
      else this.startShow('finish', this.world.cue()!);
      return;
    }
    if (won === false || m.skipped || (m.damage && m.hurt === seat)) sfx.bust();
    else if (m.damage) sfx.comboChime(Math.min(6, m.damage));
    if (m.damage && m.hurt === seat) this.jolt(6 + m.damage);
    if (won === null) tell({ t: 'ready', n });
  }

  /** The balls where the room says, or a fresh rack. */
  private lay(table: Table | null) {
    if (!table) this.loadTable('rack');
    else {
      const was = new Map(this.world.balls.map((b) => [b.id, b.roll]));
      const ball = (id: number, { x, y }: Pt) => Object.assign(makeBall(id, x, y), { roll: was.get(id) ?? 0 });
      this.world.balls = [Object.assign(ball(0, table.cue ?? HEAD_SPOT), { onTable: !!table.cue }), ...table.balls.map((b) => ball(b.id, b))];
      this.world.mods = defaultMods();
      this.world.events = [];
      this.snapshotAppearance();
    }
    this.world.moveTime = null; // it may have been cut short
    this.world.landed = null;
    this.rival = null;
    this.finger = null;
    this.line = null;
    this.aim.dragging = false;
    this.aim.power = 0;
  }

  /** Somewhere sensible to point until someone aims: the nearest ball. */
  private lineUp() {
    const cue = this.world.cue()!;
    const far = (b: Pt) => Math.hypot(b.x - cue.x, b.y - cue.y);
    const near = this.world.objectBalls().sort((a, b) => far(a) - far(b))[0];
    if (near) this.updateAimDir(near);
  }

  /** A shot from the room, on this table. */
  private replay({ cue, dx, dy, power, spin, move, pocket, ...extra }: PvpShot) {
    Object.assign(this.world.cue()!, cue, { onTable: true });
    Object.assign(this.aim, { dirX: dx, dirY: dy, dragging: false, power: 0 });
    this.rival = null;
    this.line = null;
    useGameStore.setState(({ wuxia }) => ({ ballInHand: false, wuxia: { ...wuxia!, armed: move ?? null, pocket: pocket ?? null } }));
    this.shoot(power, spin, extra, true);
  }

  /** How many bits of steering there are past the one in use, 0 or less when the next step needs one that is not there. */
  private nextTilt() {
    const { mods, moveTime } = this.world;
    const { secs, every } = mods.wuxia!.move === 'sway' ? SWAY : DRAGON;
    return mods.wuxia!.tilt!.length - Math.min(Math.round(secs / every) - 1, Math.floor((moveTime! + 1 / 60) / every + 1e-9));
  }

  /** Watching a steered move. The balls may only go on once we know how it was steered, or this table would make something up. */
  private waits(): boolean {
    const f = this.friend;
    const { mods, moveTime, landed } = this.world;
    const m = mods.wuxia;
    if (store().turn === 'you' || !f.shot || !m?.tilt || moveTime === null || landed !== null) return false;
    const { secs, every } = m.move === 'sway' ? SWAY : DRAGON;
    const left = this.nextTilt();
    if (left <= 0) f.holding = true;
    else if (left > IN_HAND / every || m.tilt.length >= Math.round(secs / every) || f.held > IN_HAND * 1.5) Object.assign(f, { holding: false, held: 0 });
    if (f.holding) f.held += 1 / 60;
    return f.holding;
  }

  private tellTilt(least: number) {
    const f = this.friend;
    const tilt = this.world.mods.wuxia?.tilt;
    if (!tilt || store().turn !== 'you' || tilt.length - f.sent < least) return;
    const pearl = this.pearl ? { x: +this.pearl.x.toFixed(1), y: +this.pearl.y.toFixed(1) } : undefined;
    for (; f.sent < tilt.length; f.sent += 50) tell({ t: 'steer', tilt: tilt.slice(f.sent, f.sent + 50), pearl });
    f.sent = tilt.length;
  }

  private reportTable() {
    this.endShow();
    this.friend.done = true;
    this.tellTilt(1);
    this.tellTable();
  }

  private tellTable() {
    const { pots, scratch } = this.world.telemetry;
    const at = ({ x, y }: Pt) => ({ x, y });
    tell({ t: 'table', n: this.friend.n, table: { cue: scratch ? null : at(this.world.cue()!), balls: this.world.objectBalls().map((b) => ({ id: b.id, ...at(b) })) }, pots: pots.map((p) => p.id), scratch });
  }

  /** What you are doing with the cue, for the other screen. */
  private tellAim() {
    const f = this.friend;
    if (this.time - f.saidAt < AIM_EVERY) return;
    const { wuxia, ballInHand, spin } = store();
    const { armed, pocket } = wuxia!;
    const cue = this.world.cue()!;
    const at = ({ x, y }: Pt) => ({ x: +x.toFixed(2), y: +y.toFixed(2) });
    const { dirX, dirY, dragging, power } = this.aim;
    const path = armed === 'monkey' && this.line ? (smoothPath(this.line) ?? undefined) : armed === 'flash' && this.pointer.inside && this.world.onCloth(this.pointer.x, this.pointer.y) ? [at(cue), at(this.pointer)] : undefined;
    const aim: PvpAim = { cue: ballInHand ? null : { x: cue.x, y: cue.y }, dx: +dirX.toFixed(4), dy: +dirY.toFixed(4), power: dragging ? +power.toFixed(2) : 0, spin, move: armed ?? undefined, pocket: pocket ?? undefined, path };
    const said = JSON.stringify(aim);
    if (said === f.said) return;
    Object.assign(f, { said, saidAt: this.time });
    tell({ t: 'aim', aim });
  }

  /** Your time is up: from where you were, or as good a shot as any. */
  private shootAnyway() {
    const s = store();
    const power = this.aim.dragging && this.aim.power >= DEADZONE ? this.aim.power : 0.5;
    if (s.ballInHand) {
      Object.assign(this.world.cue()!, this.world.findClearSpot(HEAD_SPOT.x, HEAD_SPOT.y, 0), { onTable: true });
      s.setBallInHand(false);
      this.lineUp();
    }
    this.finger = null;
    this.line = null;
    if (!this.lined()) s.armMove(null); // it still wanted something from you
    this.shoot(power);
    this.aim.dragging = false;
    this.aim.power = 0;
  }

  /** The friend's cue, as it moves on their screen. */
  private stepTheirs(dt: number) {
    this.rival ??= { step: 'friend', t: 0 } as Rival; // keeps your own mouse off the cue, too
    const { aim } = this.friend;
    if (!aim) return;
    const s = store();
    const cue = this.world.cue()!;
    const k = 1 - Math.exp(-dt * 12);
    if (aim.cue) {
      const far = Math.hypot(aim.cue.x - cue.x, aim.cue.y - cue.y);
      Object.assign(cue, s.ballInHand || far < 0.02 ? aim.cue : { x: cue.x + (aim.cue.x - cue.x) * k, y: cue.y + (aim.cue.y - cue.y) * k }, { onTable: true });
      if (s.ballInHand) {
        s.setBallInHand(false);
        sfx.feltThud();
      }
    } else if (!s.ballInHand) {
      cue.onTable = false; // they refreshed after placing it, and hold it again
      s.setBallInHand(true);
    }
    const w = s.wuxia!;
    const [armed, pocket] = [aim.move ?? null, aim.pocket ?? null];
    if (w.armed !== armed || w.pocket !== pocket) {
      if (armed && w.armed !== armed) sfx.card();
      useGameStore.setState({ wuxia: { ...w, armed, pocket } });
    }
    this.line = armed === 'monkey' ? (aim.path ?? null) : null;
    const [from, to] = [Math.atan2(this.aim.dirY, this.aim.dirX), Math.atan2(aim.dy, aim.dx)];
    const a = from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * k;
    this.aim.dirX = Math.cos(a);
    this.aim.dirY = Math.sin(a);
    this.aim.dragging = aim.power > 0;
    this.aim.power += (aim.power - this.aim.power) * k;
  }

  /** Play the Devil's or the bot's turn, slowly enough to follow. */
  private stepRival(dt: number) {
    const s = store();
    const cue = this.world.cue();
    if (this.show) return;
    if (s.turn !== 'bot' || s.phase !== 'AIMING' || this.seq || this.intro || !cue) {
      if (this.rival) this.aim.dragging = false;
      this.rival = null;
      return;
    }
    if (isOnline()) return this.stepTheirs(dt);
    const duel = s.mode === 'wuxia';
    const legal = () => (duel ? s.tableIds : legalBalls(otherGroup(s.classic.group), s.tableIds));
    const q = (this.rival ??= { step: 'think', t: 0 } as Rival);
    q.t += dt * 1.4;
    if (q.step === 'think') {
      if (q.t < 0.9) return;
      if (s.ballInHand) {
        Object.assign(cue, this.bot.spot(s.mode === 'classic' || duel ? (x, y) => this.bot.lookFrom(x, y, legal()) : undefined), { onTable: true });
        s.setBallInHand(false);
        this.saveTable();
        sfx.feltThud();
        q.t = 0.2;
        return;
      }
      if (duel && q.moves === undefined) q.moves = this.bot.considerMoves(s.level, s.wuxia!.moves.bot.filter((id) => canArm(s.wuxia!, 'bot', id)));
      const weighed = q.moves?.next();
      if (weighed && !weighed.done) return; // one idea a frame
      q.moves = null;
      q.move = weighed?.value || null;
      if (q.move && s.armMove(q.move.move)) {
        sfx.card();
        if (q.move.pocket !== undefined) s.aimMove(q.move.pocket);
      } else q.move = null;
      q.plan = q.move ? { value: 0, cards: [], shot: q.move.shot as Shot } : s.mode === 'classic' || duel ? { value: 0, cards: [], shot: this.bot.choosePot(s.level, legal()) } : this.bot.choose(s.level);
      q.step = 'cards';
      q.t = 1;
    }
    if (q.step === 'cards') {
      if (q.t < 0.8) return;
      const card = q.plan.cards.shift();
      if (card) {
        this.bot.play(q.plan, card);
        sfx.card();
        this.cardPuff();
        q.t = 0;
        return;
      }
      if (q.move && !q.move.shot) {
        const { path, tilt } = q.move;
        this.rival = null;
        return this.playMove({ path, tilt });
      }
      q.shot = this.bot.wobble(q.plan.shot);
      q.from = Math.atan2(this.aim.dirY, this.aim.dirX);
      q.step = 'aim';
      q.t = 0;
    }
    if (q.step === 'aim') {
      const to = Math.atan2(q.shot.dy, q.shot.dx);
      const turn = Math.atan2(Math.sin(to - q.from), Math.cos(to - q.from)); // the short way round
      const a = q.from + turn * (1 - (1 - Math.min(1, q.t / 0.9)) ** 3);
      this.aim.dirX = Math.cos(a);
      this.aim.dirY = Math.sin(a);
      if (q.t < 1.1) return;
      q.step = 'pull';
      q.t = 0;
      this.aim.dragging = true;
    }
    this.aim.power = q.shot.power * Math.min(1, q.t / 0.5);
    if (q.t < 0.65) return;
    this.rival = null;
    this.aim.dragging = false;
    this.aim.power = 0;
    this.shoot(q.shot.power, { x: 0, y: 0 });
  }

  // ── Shot lifecycle ────────────────────────────────────────────────
  /** `known`: it comes from the room, which need not hear of it. */
  private shoot(power: number, spin: Spin = store().spin, extra?: Omit<MoveShot, 'move'>, known = false) {
    const s = store();
    const cue = this.world.cue();
    if (!cue || s.phase !== 'AIMING' || (!known && this.early())) return;
    const pred = this.prediction();
    const { dirX: dx, dirY: dy } = this.aim;
    const mods = s.fireShot(aimedPocket(this.world, pred), { dx, dy, power, spin }, extra);
    this.world.sealed = new Set(s.sealedPockets);
    this.world.beginShot(this.aim.dirX, this.aim.dirY, power, spin, mods, this.infoFor);
    this.snapshotAppearance();
    const move = mods.wuxia?.move;
    if (isOnline()) {
      const shot: PvpShot = { cue: { x: cue.x, y: cue.y }, dx, dy, power, spin, move, pocket: mods.magneticPocketId ?? undefined, path: extra?.path, seed: extra?.seed };
      Object.assign(this.friend, { ...unplayed(), shot, sent: extra?.tilt?.length ?? 0 });
      usePvpStore.setState({ endsAt: null });
      if (!known) tell({ t: 'shot', n: this.friend.n, shot });
    }
    if (move) this.startShow(move, cue, move === 'cow' || move === 'scorpion' ? () => this.struck(cue, power, mods) : undefined);
    else this.struck(cue, power, mods);
  }

  /** Against a friend: the clock is not running yet, as their screen is still busy with the last shot. */
  private early() {
    return isOnline() && usePvpStore.getState().endsAt === null;
  }

  /** What a shot looks and sounds like as the cue meets the ball. */
  private struck(cue: SimBall, power: number, mods: ShotMods) {
    sfx.cueCrack(power);
    sfx.chalkBrush();
    this.strike = 1;
    this.strikeFrom = { x: cue.x, y: cue.y, dirX: this.aim.dirX, dirY: this.aim.dirY, follow: 1.6 + 4 * power };
    this.dust(cue.x - this.aim.dirX * BALL_R * 1.4, cue.y - this.aim.dirY * BALL_R * 1.4, 7, 'rgba(120,170,215,0.6)');
    if (power * mods.powerMultiplier > 0.8) {
      this.hitstop = 3;
      this.shake = 5 * power;
    }
  }

  private settleClassic() {
    const r = store().resolveClassic(this.world.telemetry, this.world.objectBalls().map((b) => b.id));
    if (r.respotEight) this.respotEight(8);
    // ball in hand after any foul, so it waits in the tray like after a scratch
    if (r.foul && !r.over) this.world.cue()!.onTable = false;
    store().setTableIds(this.world.objectBalls().map((b) => b.id));
    this.saveTable();
    if (store().phase === 'VICTORY') sfx.win();
    else if (r.foul || r.over) sfx.bust();
  }

  private respotEight(id: number) {
    const b = this.world.balls.find((q) => q.id === id);
    if (!b) return;
    const spot = this.world.findClearSpot();
    Object.assign(b, { x: spot.x, y: spot.y, vx: 0, vy: 0, onTable: true });
    this.popup(spot.x, spot.y - 8, 'RE-SPOT 8', '#ff8f6a', 18);
  }

  private onSettled() {
    if (store().mode === 'classic') return this.settleClassic();
    if (store().mode === 'wuxia') return this.settleWuxia();
    const tele = this.world.telemetry;
    const tableIds = this.world.objectBalls().map((b) => b.id);
    const res = store().resolveShot(tele, tableIds);

    for (const id of res.respotIds) this.respotEight(id);
    for (const id of res.shatterIds) {
      const b = this.world.balls.find((q) => q.id === id);
      if (!b) continue;
      b.onTable = false;
      sfx.glassShatter();
      this.shake = Math.max(this.shake, 4);
      for (let k = 0; k < 22; k++) {
        const a = Math.random() * Math.PI * 2;
        const v = 20 + Math.random() * 60;
        this.particles.push({ kind: 'shard', x: b.x, y: b.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.7, max: 0.7, size: 1 + Math.random() * 1.6, color: '#d9f1ff', rot: a });
      }
      this.popup(b.x, b.y - 6, 'SHATTERED', '#bfe6ff', 18);
    }
    if (res.phantomSwap) this.phantomSwap(res.luck);
    store().setTableIds(this.world.objectBalls().map((b) => b.id));
    this.saveTable();

    const items = res.result.items;
    const scratched = store().turn === 'you' && res.result.busted === 'scratch'; // booms at the red 0 instead
    const whiff = !scratched && !items.some((it) => it.source === 'ball') && !res.result.total && !store().isBreak; // an empty break is normal, not a miss, and Rail Tax pays without a pot
    const relief = store().turn === 'bot' && (whiff || !!res.result.busted);
    // a whiff holds a beat longer so the taunt can land
    this.seq = { items, i: 0, timer: whiff || relief ? 0.6 : 0.15, streakStep: 0, done: false, hold: 0 };
    if (relief) sfx.phew();
    else if (whiff) {
      sfx.aww();
      sfx.boom();
      shakeScreen(12);
    } else if (res.result.busted) sfx.bust();
  }

  /** Bare felt nearest the middle of the table, big enough for the coin. */
  private coinSpot() {
    const balls = this.world.balls.filter((b) => b.onTable);
    let best = { x: TABLE_W / 2, y: TABLE_H / 2 };
    let near = Infinity;
    for (let x = 30; x <= TABLE_W - 30; x += 4)
      for (let y = 40; y <= TABLE_H - 20; y += 4) {
        const d = Math.hypot(x - TABLE_W / 2, y - TABLE_H / 2);
        if (d < near && balls.every((b) => Math.hypot(b.x - x, b.y - y) > COIN.r + BALL_R + 1)) {
          near = d;
          best = { x, y };
        }
      }
    return best;
  }

  private phantomSwap(luck: number) {
    const eights = this.world.objectBalls().filter((b) => this.infoFor(b.id).suit === 'eight');
    const others = this.world.objectBalls().filter((b) => this.infoFor(b.id).suit !== 'eight');
    if (!eights.length || !others.length) return;
    const a = eights[Math.floor(luck * eights.length)];
    const b = others[Math.floor(((luck * 97) % 1) * others.length)];
    [a.x, b.x] = [b.x, a.x];
    [a.y, b.y] = [b.y, a.y];
    for (const q of [a, b]) {
      this.particles.push({ kind: 'ring', x: q.x, y: q.y, vx: 0, vy: 0, life: 0.6, max: 0.6, size: 10, color: '#9d7bff' });
      this.dust(q.x, q.y, 5, 'rgba(160,130,255,0.45)');
    }
    this.popup(a.x, a.y - 7, 'PHANTOM 8', '#b9a2ff', 18);
  }

  private updateScoring(dt: number) {
    const q = this.seq!;
    // his score counts up faster than yours: you are waiting for your turn (a coin in the air keeps its own time)
    if (store().turn === 'bot' && !store().coinInAir) dt *= 1.8;
    if (q.done) {
      q.hold -= dt;
      if (q.hold <= 0) {
        this.seq = null;
        store().setFlashRelic(null);
        const out = store().endScoring(this.world.objectBalls().map((b) => b.id));
        if (out.clearBonus) {
          this.popup(TABLE_W / 2, TABLE_H / 2, `TABLE CLEAR +${out.clearBonus}`, AMBER, 30);
          sfx.comboChime(6);
        }
        if (out.won) sfx.win();
        this.saveTable();
      }
      return;
    }
    q.timer -= dt;
    if (q.timer > 0) return;
    const it = q.items[q.i];
    if (!it) {
      q.done = true;
      q.hold = 1.2;
      store().setBreakdownShown(q.items.length + 1); // one past the end: show the total
      const total = store().breakdown?.total ?? 0;
      if (total > 0) {
        shakeScreen(4 + Math.log10(total) * 3);
        sfx.boom();
      } else if (store().turn === 'you' && store().breakdown?.busted === 'scratch') {
        q.hold = 2; // time to read the insult
        shakeScreen(12);
        sfx.boom();
      }
      return;
    }
    if (it.coin && !store().breakdown?.busted) {
      if (!q.flipped) {
        q.flipped = true;
        const t = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? COIN.hop : 0; // already landed
        this.coin = { t, ...this.coinSpot(), heads: it.coin === 'heads' };
        q.timer = COIN.read - t;
        store().setCoinInAir(true);
        sfx.coin(false);
        return;
      }
      store().setCoinInAir(false);
      if (it.coin === 'heads' && this.coin) this.sparks(this.coin.x, this.coin.y, 26, AMBER);
    }
    q.i++;
    store().setBreakdownShown(q.i);
    q.timer = Math.max(0.2, 0.45 - q.items.length * 0.015); // slow enough to read each step in the centre
    if (it.relicSlot !== undefined) store().setFlashRelic(it.relicSlot);
    const px = it.x ?? TABLE_W / 2;
    const py = it.y ?? TABLE_H / 2;
    const inset = (v: number, max: number) => Math.min(max - 10, Math.max(10, v));
    const x = inset(px, TABLE_W) + (q.i % 2 ? 9 : -9);
    const y = inset(py, TABLE_H) - (q.i % 4) * 6;
    if (it.label.startsWith('RUN ×')) {
      q.streakStep++;
      sfx.tally(q.i);
      this.popup(x, y, `${it.label}!`, AMBER, 26);
      this.sparks(x, y + 4, 18, AMBER);
      shakeScreen(6 + q.streakStep * 2);
      return;
    }
    if (it.kind === 'bust') {
      shakeScreen(12); // ScoreToast has the words
      return;
    }
    sfx.tally(q.i);
    if (it.kind === 'base' || it.kind === 'flat') shakeScreen(2 + Math.min(4, it.value / 50));
    else if (it.kind === 'mult' || it.kind === 'times') shakeScreen(3 + Math.min(5, Math.abs(it.value) * 2));
    if (it.coin === 'tails') return; // the coin has said it
    const text = it.kind === 'mult' ? `${it.value >= 0 ? '+' : ''}${+it.value.toFixed(1)}×` : it.kind === 'times' ? `×${it.value}` : it.kind === 'chips' ? formatChips(it.value) : it.kind === 'info' ? it.label : `+${it.value}`;
    const color = it.kind === 'mult' || it.kind === 'times' ? '#ff8f6a' : it.kind === 'chips' ? '#e8c35a' : it.source === 'card' ? '#7fd8ff' : '#f1e8d4';
    this.popup(x + (it.kind === 'mult' ? 6 : 0), y, text, color, it.kind === 'base' ? 22 : 17);
  }

  // ── FX helpers ────────────────────────────────────────────────────
  popup(x: number, y: number, text: string, color: string, size: number) {
    this.popups.push({ x, y, text, color, size, life: 1.3, max: 1.3 });
  }

  private dust(x: number, y: number, n: number, color: string) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 4 + Math.random() * 14;
      this.particles.push({ kind: 'dust', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.6 + Math.random() * 0.5, max: 1.1, size: 1.5 + Math.random() * 2.5, color });
    }
  }

  private sparks(x: number, y: number, n: number, color: string) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 30 + Math.random() * 80;
      this.particles.push({ kind: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.35 + Math.random() * 0.35, max: 0.7, size: 1 + Math.random(), color });
    }
  }

  private paintSwirl(x: number, y: number) {
    this.particles.push({ kind: 'ring', x, y, vx: 0, vy: 0, life: 0.55, max: 0.55, size: 9, color: '#3fc1b0' });
    for (let k = 0; k < 10; k++) {
      this.particles.push({ kind: 'swirl', x, y, vx: 0, vy: 0, life: 0.7, max: 0.7, size: 1.2, color: k % 2 ? '#3fc1b0' : '#a78bfa', rot: (k / 10) * Math.PI * 2 });
    }
    this.dust(x, y, 5, 'rgba(200,230,245,0.5)');
  }

  /** Chalk puff off the cue tip when a card is played. */
  cardPuff() {
    const cue = this.world.cue();
    if (!cue) return;
    this.dust(cue.x - this.aim.dirX * BALL_R * 1.6, cue.y - this.aim.dirY * BALL_R * 1.6, 9, 'rgba(120,170,215,0.6)');
  }

  private newMote(anywhere: boolean): Mote {
    return {
      x: Math.random() * TABLE_W,
      y: anywhere ? Math.random() * TABLE_H : -RAIL + Math.random() * 4,
      vx: (Math.random() - 0.5) * 1.2,
      vy: 0.4 + Math.random() * 1.1,
      a: 0.08 + Math.random() * 0.16,
      r: 0.3 + Math.random() * 0.6,
    };
  }

  // ── Input ─────────────────────────────────────────────────────────
  private canAim() {
    const s = store();
    return s.phase === 'AIMING' && s.turn === 'you' && !s.targeting && !s.ballInHand && !this.seq && !this.intro && this.lined() && (tourStep(s) ?? 'shoot') === 'shoot';
  }

  /** On the break the cue ball can be dragged along the line: is `p` on it? */
  private onBreakBall(p: { x: number; y: number }, reach?: number) {
    const cue = this.world.cue();
    return store().isBreak && this.canAim() && !!cue && !!hitTestBall([cue], p.x, p.y, reach);
  }

  private slideCue(y: number) {
    Object.assign(this.world.cue()!, { x: HEAD_SPOT.x, y: Math.max(BALL_R, Math.min(TABLE_H - BALL_R, y)) });
    this.updateAimDir(FOOT_SPOT); // stays on the front ball of the rack
  }

  private onDown = (e: PointerEvent) => {
    unlockAudio();
    const s = store();
    const finger = e.pointerType === 'touch';
    if (this.show) {
      if (this.steering()) {
        if (this.show.t < OPEN) this.skipShow();
        this.finger = { id: e.pointerId, at: e.timeStamp, does: 'steer', x: 0, y: 0, angle: 0, moved: false };
        this.steerTo(this.toTable(e));
        this.canvas.setPointerCapture?.(e.pointerId);
      } else if (!(isOnline() && this.friend.shot && this.world.mods.wuxia?.tilt && this.world.moveTime !== null && this.world.landed === null)) this.skipShow(); // a friend's steering cannot be hurried
      this.calm = e.timeStamp + 400;
      return;
    }
    if (finger && this.finger) {
      // a thumb resting on the glass may not block the hand that plays: the bar and the table can take over from each other until there is some pull
      const bar = pointIn(this.canvas, e).x < GAUGE_W;
      const f = this.finger;
      if (!(f.does === 'turn' ? bar : f.does === 'pull' && !bar && this.aim.power < DEADZONE)) return;
    }
    if (this.seq || e.timeStamp < this.calm) {
      this.calm = e.timeStamp + 400; // pressing on quickly after a count must not shoot or place the cue ball
      return this.skipCount();
    }
    const p = this.toTable(e);
    if (finger) {
      (document.activeElement as HTMLElement | null)?.blur(); // puts away an open relic tag
      this.updateHover(p, s.phase); // hold a ball to read it
    }
    if (s.phase !== 'AIMING' || s.turn === 'bot' || this.early()) return;
    if (e.button === 2) return;
    if (s.targeting) {
      if (finger) {
        // it counts when the finger lifts, so it can hold a ball to see the change, or drag the close-up
        const at = pointIn(this.canvas, e);
        this.finger = { id: e.pointerId, at: e.timeStamp, does: 'pick', x: at.x, y: at.y, angle: 0, moved: false };
        this.pointer = { x: p.x, y: p.y, inside: true };
        this.canvas.setPointerCapture?.(e.pointerId);
      } else this.pick(p);
      return;
    }
    if (s.ballInHand) {
      if (finger) {
        // it follows the finger and goes down where the finger lifts
        this.finger = { id: e.pointerId, at: e.timeStamp, does: 'place', x: 0, y: 0, angle: 0, moved: false };
        this.pointer = { x: p.x, y: p.y, inside: true };
      } else this.placeCue(p);
      return;
    }
    if (!this.lined()) return this.pressMove(e, p);
    if (!this.canAim()) return;
    const slide = this.onBreakBall(p, finger ? 3 : undefined);
    if (finger || slide) {
      const at = pointIn(this.canvas, e);
      const does = finger && at.x < GAUGE_W ? 'pull' : slide ? 'slide' : 'turn';
      this.finger = { id: e.pointerId, at: e.timeStamp, does, x: at.x, y: at.y, angle: 0, moved: false, grip: this.world.cue()!.y - p.y };
      this.aim.dragging = does === 'pull';
      this.aim.power = 0;
      this.canvas.setPointerCapture?.(e.pointerId);
      return;
    }
    this.updateAimDir(p);
    this.aim.dragging = true;
    this.aim.pressX = p.x;
    this.aim.pressY = p.y;
    this.aim.baseAngle = Math.atan2(this.aim.dirY, this.aim.dirX);
    this.aim.power = 0;
    store().setHover(null);
    this.canvas.setPointerCapture?.(e.pointerId);
  };

  /** Use the waiting card on the ball at `p`, or on the pocket nearest to it. */
  private pick(p: { x: number; y: number }) {
    const s = store();
    if (s.targeting?.kind === 'balls') {
      const hit = hitTestBall(this.pickable(), p.x, p.y, 2);
      if (hit && s.pickTarget(hit.id)) {
        sfx.chalkBrush();
        this.cardPuff();
      }
    } else if (s.targeting?.kind === 'pocket' && s.choosePocket(this.nearestPocket(p))) sfx.chalkBrush();
  }

  private nearestPocket(p: { x: number; y: number }) {
    const far = (q: { x: number; y: number }) => Math.hypot(q.x - p.x, q.y - p.y);
    return POCKETS.filter((q) => !this.world.sealed.has(q.id)).reduce((a, b) => (far(b) < far(a) ? b : a)).id;
  }

  private placeCue(p: { x: number; y: number }) {
    const cue = this.world.cue();
    if (store().wuxia?.armed === 'flash') {
      // whatever lies on the spot is swallowed too
      if (cue && this.world.onCloth(p.x, p.y)) this.playMove({ path: [{ x: cue.x, y: cue.y }, { x: p.x, y: p.y }] });
      return;
    }
    if (!this.world.isClear(p.x, p.y, 0)) return;
    if (cue) Object.assign(cue, { x: p.x, y: p.y, onTable: true });
    this.saveTable();
    store().setBallInHand(false);
    sfx.feltThud();
  }

  /** A finger hides what it points at, so dragging turns the cue by half as much as the finger goes round the cue ball. */
  private onFinger(e: PointerEvent, p: { x: number; y: number }) {
    const f = this.finger;
    if (f?.id !== e.pointerId) return;
    if (f.does === 'place') {
      this.pointer = { x: p.x, y: p.y, inside: true };
      return;
    }
    if (f.does === 'steer') return this.steerTo(p);
    if (f.does === 'draw') {
      this.line?.push({ x: p.x, y: p.y });
      return;
    }
    const at = pointIn(this.canvas, e);
    if (f.does === 'slide') {
      if (!f.moved && Math.hypot(at.x - f.x, at.y - f.y) < 4) return;
      f.moved = true;
      store().setHover(null);
      this.slideCue(p.y + f.grip!);
      return;
    }
    if (f.does === 'pick') {
      this.pointer = { x: p.x, y: p.y, inside: true };
      if (store().targeting?.kind !== 'balls' || (!f.moved && Math.hypot(at.x - f.x, at.y - f.y) < 8)) return;
      f.moved = true;
      store().setHover(null);
      this.look.x -= (at.x - f.x) / this.view.scale / this.cam.zoom;
      this.look.y -= (at.y - f.y) / this.view.scale / this.cam.zoom;
      f.x = at.x;
      f.y = at.y;
      return;
    }
    if (f.does === 'pull') {
      // grabbed low, the way to full power is shorter
      const way = Math.max(24, Math.min(this.gaugeHeight() * 0.8, this.view.h - f.y - 12));
      this.aim.power = Math.max(0, Math.min(1, (at.y - f.y) / way));
      return;
    }
    const cue = this.world.cue();
    if (!cue) return;
    const angle = Math.atan2(p.y - cue.y, p.x - cue.x);
    if (f.moved && Math.hypot(p.x - cue.x, p.y - cue.y) > BALL_R * 3) {
      const turn = Math.atan2(Math.sin(angle - f.angle), Math.cos(angle - f.angle)) / 2;
      const to = Math.atan2(this.aim.dirY, this.aim.dirX) + turn;
      this.aim.dirX = Math.cos(to);
      this.aim.dirY = Math.sin(to);
    }
    f.angle = angle;
    if (!f.moved && Math.hypot(at.x - f.x, at.y - f.y) > 8) {
      f.moved = true;
      store().setHover(null);
    }
  }

  private onMove = (e: PointerEvent) => {
    const p = this.toTable(e);
    if (e.pointerType === 'touch') return this.onFinger(e, p);
    this.mouse = pointIn(this.canvas, e);
    this.pointer = { x: p.x, y: p.y, inside: true };
    if (this.finger && this.finger.does !== 'pull') return this.onFinger(e, p); // held with the mouse
    if (this.show?.move === 'dragon' && this.steering()) return this.steerTo(p); // a mouse need not hold the pearl
    const s = store();
    if (this.aim.dragging && !this.rival) {
      const ux = Math.cos(this.aim.baseAngle);
      const uy = Math.sin(this.aim.baseAngle);
      const ddx = this.aim.pressX - p.x;
      const ddy = this.aim.pressY - p.y;
      // direction stays locked while held: only the pull along the cue line counts
      this.aim.power = Math.max(0, Math.min(1, (ddx * ux + ddy * uy) / MAX_PULL));
      return;
    }
    if (this.canAim()) this.updateAimDir(p);
    this.updateHover(p, s.phase);
  };

  private onLeave = () => {
    this.pointer.inside = false;
    this.mouse = null;
    store().setHover(null);
  };

  private onLost = (e: PointerEvent) => {
    if (this.finger && this.finger.id !== e.pointerId) return;
    if (this.finger?.does === 'slide') this.saveTable();
    if (this.finger?.does === 'steer') this.steerTo(null);
    this.line = null;
    this.finger = null;
    if (this.rival) return;
    this.aim.dragging = false;
    this.aim.power = 0;
  };

  private onUp = (e: PointerEvent) => {
    const f = this.finger;
    if (e.pointerType === 'touch' && f?.id !== e.pointerId) return;
    if (f) {
      this.finger = null;
      const p = this.toTable(e);
      if (f.does === 'place') this.placeCue(p);
      if (f.does === 'steer') return this.steerTo(null);
      if (f.does === 'draw') {
        const path = this.line && smoothPath(this.line);
        this.line = null;
        if (path) this.playMove({ path });
        else this.popup(p.x, p.y - 8, 'DRAW A LONGER LINE', '#ffd34d', 18);
        return;
      }
      if (f.does === 'slide' && f.moved) {
        this.saveTable();
        sfx.feltThud();
      }
      if (f.does === 'pick') {
        this.pointer.inside = false;
        if (!f.moved) this.pick(p);
        return;
      }
      const read = store().hover && e.timeStamp - f.at > READ_MS;
      if (f.does === 'turn' && !f.moved && !read && this.canAim()) this.updateAimDir(p); // a tap points the cue there
    }
    if (!this.aim.dragging || this.rival || e.button === 2) return;
    this.aim.dragging = false;
    if (this.aim.power < DEADZONE) return; // released inside the deadzone: cancel
    this.shoot(this.aim.power);
    this.aim.power = 0;
  };

  private onContext = (e: MouseEvent) => {
    e.preventDefault();
    this.cancel();
  };

  private onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || document.querySelector('dialog[open], :popover-open')) return; // it closes that instead
    if (this.seq) this.skipCount();
    else this.cancel();
  };

  private cancel() {
    const s = store();
    this.skipIntro();
    if (this.aim.dragging && !this.rival) {
      this.aim.dragging = false;
      this.aim.power = 0;
      return;
    }
    if (s.targeting) s.cancelTargeting();
    this.line = null;
    if (this.finger?.does === 'draw' || this.finger?.does === 'place') this.finger = null;
    if (s.wuxia?.armed && s.turn === 'you' && !this.show) s.armMove(null);
  }

  private updateAimDir(p: { x: number; y: number }) {
    const cue = this.world.cue();
    if (!cue) return;
    const dx = p.x - cue.x;
    const dy = p.y - cue.y;
    const l = Math.hypot(dx, dy);
    if (l < 0.5) return;
    this.aim.dirX = dx / l;
    this.aim.dirY = dy / l;
  }

  private updateHover(p: { x: number; y: number }, phase: Phase) {
    const s = store();
    const shop = phase === 'SHOP';
    if (s.mode === 'classic' || s.mode === 'wuxia' || (!shop && (phase !== 'AIMING' || this.aim.dragging || s.ballInHand))) {
      s.setHover(null);
      return;
    }
    // from the shop's "Show table" the potted balls in the tray can be read too
    const hit = hitTestBall(this.world.balls, p.x, p.y) ?? (shop ? this.ballReturn.balls.find((b) => Math.hypot(b.x - p.x, b.y - p.y) <= BALL_R) : null);
    if (!hit || (shop && hit.id === 0)) {
      s.setHover(null);
      return;
    }
    const sp = this.toScreen(hit.x, hit.y);
    s.setHover({ ballId: hit.id, x: sp.x, y: sp.y, r: BALL_R * this.view.scale * this.cam.zoom });
  }

  // ── Render ────────────────────────────────────────────────────────
  private prediction(): AimPrediction {
    const s = store();
    const laser = s.relics.includes('laser_sight');
    const mods = deriveShotMods([...s.played.map((p) => p.cardId), s.previewCardId ?? ''], s.relics, s.activeBoss, null);
    if (s.wuxia?.armed) mods.wuxia = { move: s.wuxia.armed };
    const spin = s.turn === 'you' ? s.spin : ((isOnline() && this.friend.aim?.spin) || { x: 0, y: 0 }); // the bot shoots without
    this.pred = predictAim(this.world, this.aim.dirX, this.aim.dirY, { bounces: laser ? 2 : 0, detailed: laser, skipFirstBall: mods.ghostCollisionRemaining > 0, spin, mods });
    return this.pred;
  }

  private render() {
    const { ctx, view: v } = this;
    const s = store();
    const S = v.scale;
    const t = this.time;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, v.w, v.h);
    ctx.save();
    if (this.shake > 0 && store().screenShake) ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    const X = (x: number) => v.ox + x * S;
    const Y = (y: number) => v.oy + y * S;
    if (this.cam.zoom > 1) {
      const l = this.lens();
      ctx.translate(v.w / 2, v.h / 2);
      ctx.scale(l.z, l.z);
      ctx.translate(-l.x, -l.y);
    }
    // Wuxia is drawn in cm on the table
    const cm = (draw: () => void) => {
      ctx.save();
      ctx.translate(v.ox, v.oy);
      ctx.scale(S, S);
      draw();
      ctx.restore();
    };
    const { show } = this;
    const at = show ? (show.t < OPEN ? show.t - OPEN : this.world.time) : 0; // seconds since the balls went, below 0 before
    const split = show?.move === 'bear' && !still() ? rift(at) : 0;
    if (show?.move === 'sway' && !still()) {
      ctx.fillStyle = '#120e0b'; // the floor, where the picture tips away from the edge
      ctx.fillRect(-v.w, -v.h, v.w * 3, v.h * 3);
      // it rolls like a ship: the far side goes away from you
      const rough = this.world.moveTime === null || show.t < OPEN ? 0 : flood(at);
      ctx.translate(v.w / 2 + this.lean.x * 9 * S, v.h / 2 + (this.lean.y * 9 + Math.sin(t * 2.6) * 2.5 * rough) * S);
      ctx.rotate(this.lean.x * 0.12 + Math.sin(t * 1.9) * 0.03 * rough);
      ctx.scale(1 - 0.07 * Math.abs(this.lean.x) - 0.03 * rough, 1 - 0.09 * Math.abs(this.lean.y) - 0.03 * rough);
      ctx.translate(-v.w / 2, -v.h / 2);
    }
    if (show?.move === 'flash' && show.t >= OPEN && !still()) {
      const z = flashZoom(at);
      ctx.translate(v.w / 2, v.h / 2);
      ctx.scale(z, z);
      ctx.rotate(Math.sin(t * 31) * 0.006 * (z - 1) * 10);
      ctx.translate(-v.w / 2, -v.h / 2);
    }
    const wild = show && isWild(show.move) && !still() ? { move: show.move, act: this.act(at) } : null;
    if (wild) {
      const { zoom, turn } = wildCam(wild.move, wild.act);
      ctx.translate(v.w / 2, v.h / 2);
      ctx.scale(zoom, zoom);
      ctx.rotate(turn);
      ctx.translate(-v.w / 2, -v.h / 2);
    }
    if (split) cm(() => drawSplit(ctx, split, () => ctx.drawImage(this.staticLayer, -v.ox / S, -v.oy / S, v.w / S, v.h / S)));
    else if (wild?.move === 'dragon' && wild.act.boom >= 0 && wild.act.boom < SHATTER) cm(() => drawShatter(ctx, wild.act.boom, () => ctx.drawImage(this.staticLayer, -v.ox / S, -v.oy / S, v.w / S, v.h / S)));
    else ctx.drawImage(this.staticLayer, 0, 0, v.w, v.h);
    const r = BALL_R * S;

    // ball return
    for (const b of this.ballReturn.balls) {
      const ball = s.runBalls.find((q) => q.id === b.id);
      if ((!ball && b.id !== 0) || b.age <= 0) continue;
      const out = Math.min(1, 0.5 + b.age * 3); // rises out of the cup
      if (b.d === null) drawShadow(ctx, X(b.x), Y(b.y), r);
      drawBall(ctx, X(b.x), Y(b.y), r * out, b.id, ball ?? null, ball?.modifier ?? null, false, b.roll, t);
    }

    // sealed pockets
    for (const pid of this.world.sealed) {
      const q = this.intro;
      const turn = q ? q.pockets.indexOf(pid) : -1;
      if (q && turn > q.i) continue; // not slammed in yet
      const drop = q && turn === q.i ? Math.max(0, Math.min(1, (q.t - SLAM_AT + 0.22) / 0.22)) ** 2 : 1;
      if (!drop) continue;
      ctx.save();
      ctx.globalAlpha = Math.min(1, drop * 2);
      ctx.translate(X(POCKETS[pid].x), Y(POCKETS[pid].y));
      ctx.scale(4 - drop * 3, 4 - drop * 3);
      drawBumper(ctx, 0, 0, S, t);
      ctx.restore();
    }

    const aiming = s.phase === 'AIMING' && !this.seq && !this.intro;
    const playedIds = s.played.map((p) => p.cardId);

    // Magnetic pocket: chosen pocket glow, or highlight all while previewing/targeting
    const mp = s.played.find((p) => p.cardId === 'magnetic_pocket');
    const magShow = aiming && (mp || s.previewCardId === 'magnetic_pocket' || s.targeting?.kind === 'pocket');
    if (magShow) {
      const aimed = aimedPocket(this.world, this.pred ?? this.prediction());
      const near = s.targeting?.kind === 'pocket' && this.pointer.inside ? this.nearestPocket(this.pointer) : null;
      for (const p of POCKETS) {
        if (this.world.sealed.has(p.id)) continue;
        const chosen = mp ? (mp.pocketId ?? aimed) === p.id : false;
        const hover = near === p.id;
        if (mp && !chosen) continue;
        const pulse = 0.5 + Math.sin(t * 4) * 0.5;
        ctx.strokeStyle = chosen || hover ? `rgba(75,142,194,${0.6 + pulse * 0.4})` : `rgba(110,180,235,${(s.targeting ? 0.55 : 0.25) + pulse * 0.25})`;
        ctx.lineWidth = chosen || hover ? 2.5 : s.targeting ? 2 : 1.5;
        ctx.setLineDash([4, 4]);
        ctx.lineDashOffset = -t * 20;
        ctx.beginPath();
        ctx.arc(X(p.x), Y(p.y), 30 * S * (chosen ? 1 : 0.5), 0, Math.PI * 2);
        if (hover) {
          ctx.fillStyle = 'rgba(75,142,194,0.35)';
          ctx.fill();
        }
        ctx.stroke();
        ctx.setLineDash([]);
        if (!mp && p.id === aimed) {
          ctx.fillStyle = 'rgba(75,142,194,0.18)';
          ctx.beginPath();
          ctx.arc(X(p.x), Y(p.y), 15 * S * 0.5 + 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Run-streak halos
    const nexts = s.phase === 'AIMING' || s.phase === 'MENU' ? nextTargetNumbers(s.rackRunStreak, bridgeActive(s)) : [];
    if (aiming && s.turn === 'you' && nexts.length) {
      for (const b of this.world.objectBalls()) {
        const info = this.infoFor(b.id);
        if (!nexts.includes(info.number)) continue;
        const pulse = 0.5 + Math.sin(t * 3.4) * 0.5;
        const g = ctx.createRadialGradient(X(b.x), Y(b.y), r * 0.8, X(b.x), Y(b.y), r * (2.3 + pulse * 0.5));
        g.addColorStop(0, `rgba(230,162,60,${0.5 + pulse * 0.2})`);
        g.addColorStop(1, 'rgba(230,162,60,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(X(b.x), Y(b.y), r * 2.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Targeting rings
    const tg = s.targeting;
    if (aiming && tg?.kind === 'balls') {
      const px = 1 / this.cam.zoom; // one px on screen, however close the camera is
      const seen = washed(s.runBalls, s.tempOverrides);
      const over = this.pointer.inside && !this.finger?.moved ? hitTestBall(this.pickable(), this.pointer.x, this.pointer.y, 2)?.id : null;
      for (const b of this.world.objectBalls()) {
        const rb = seen.find((q) => q.id === b.id);
        const picked = tg.picks.includes(b.id);
        const eligible = tg.cardId === 'mirror_ball' ? !picked : canTarget(tg.cardId, rb, tg.picks, s.tableIds);
        if (!eligible && !picked) continue;
        const hot = !picked && over === b.id;
        ctx.strokeStyle = picked ? '#3fc1b0' : hot ? '#fff' : `rgba(235,245,250,${0.55 + Math.sin(t * 5 + b.id) * 0.25})`;
        ctx.lineWidth = (picked || hot ? 3.5 : 1.8) * px;
        ctx.setLineDash(picked || hot ? [] : [4 * px, 4 * px]);
        ctx.lineDashOffset = t * 12 * px;
        ctx.beginPath();
        ctx.arc(X(b.x), Y(b.y), r + 3 * px, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        if (picked && tg.cardId === 'mirror_ball') {
          ctx.fillStyle = '#3fc1b0';
          ctx.font = `600 ${14 * px}px "Instrument Sans", sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('Changes', X(b.x), Y(b.y) - r - 9 * px);
        }
      }
    }

    // Break: the line, and arrows on the cue ball that say it slides
    const sliding = this.finger?.does === 'slide';
    this.canvas.style.cursor = sliding ? 'grabbing' : this.pointer.inside && !this.aim.dragging && this.onBreakBall(this.pointer) ? 'grab' : '';
    const breaker = this.world.cue();
    if (breaker && s.isBreak && this.canAim() && !this.aim.dragging) {
      ctx.strokeStyle = ctx.fillStyle = `rgba(235,245,250,${sliding ? 0.75 : 0.5})`;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(X(HEAD_SPOT.x), Y(0));
      ctx.lineTo(X(HEAD_SPOT.x), Y(TABLE_H));
      ctx.stroke();
      ctx.setLineDash([]);
      for (const way of [-1, 1]) {
        if (way < 0 ? breaker.y <= BALL_R : breaker.y >= TABLE_H - BALL_R) continue; // up against the rail
        const tip = Y(breaker.y) + way * r * 2.4;
        ctx.beginPath();
        ctx.moveTo(X(breaker.x), tip);
        ctx.lineTo(X(breaker.x) - r * 0.7, tip - way * r * 0.9);
        ctx.lineTo(X(breaker.x) + r * 0.7, tip - way * r * 0.9);
        ctx.fill();
      }
    }

    const cueBall = this.world.cue();
    const mine = aiming && !show && s.turn === 'you' && !s.ballInHand ? s.wuxia?.armed : null;
    if (show || s.wuxia?.armed || this.line) cm(() => this.drawUnder(at, mine));

    // Balls
    const hopping = show?.move === 'flash'; // the cue ball is between two holes
    const DY = (b: SimBall) => Y(b.y + riftShift(b, split));
    for (const b of this.world.balls) if (b.onTable && !(hopping && !b.id)) drawShadow(ctx, X(b.x), DY(b), b.r * S);
    const menu = s.phase === 'MENU' || !s.hasRun;
    for (const b of this.world.balls) {
      if (!b.onTable) continue;
      if (b.id === 0) {
        if (!hopping) drawBall(ctx, X(b.x), DY(b), b.r * S, 0, null, null, false, b.roll, t);
        else {
          const sunk = show.t < OPEN;
          const p = sunk ? show.from : this.world.mods.wuxia!.path![1];
          const hop = Math.min(1, ((this.world.moveTime ?? FLASH.out) - FLASH.burst) / (FLASH.land - FLASH.burst));
          const high = still() ? 0.5 : 4.5; // thrown up at the lamp
          const k = sunk ? 1 - Math.min(1, show.t / 0.5) : hop < 0 ? 0 : 1 + high * Math.sin(hop * Math.PI);
          if (r * k > 1) drawBall(ctx, X(p.x), Y(p.y) - (sunk ? 0 : (k - 1) * r * 1.2), r * k, 0, null, null, false, sunk ? b.roll : hop * 14, t);
        }
        continue;
      }
      if (menu || (s.mode === 'wuxia' && !s.runBalls.some((q) => q.id === b.id))) {
        drawBall(ctx, X(b.x), Y(b.y), r, b.id, { number: b.id, suit: b.id === 8 ? 'eight' : b.id < 8 ? 'solid' : 'stripe' }, null, false, b.roll, t);
        continue;
      }
      const info = effectiveOf(s, b.id);
      drawBall(ctx, X(b.x), DY(b), r, b.id, info?.eff ?? null, info?.ball.modifier ?? null, info?.mutated ?? false, b.roll, t);
    }
    if (hopping)
      for (const [id, g] of this.gulped) {
        // round and down the hole
        const to = this.sweepAt();
        const info = effectiveOf(s, id);
        for (let tail = still() ? 0 : 6; tail >= 0; tail--) {
          // it is pulled out into a string of itself
          const k = 1 - (g.t - tail * 0.028) / 0.5;
          if (k <= 0 || k > 1) continue;
          const a = Math.atan2(g.y - to.y, g.x - to.x) + (1 - k) * 8;
          const d = Math.hypot(g.x - to.x, g.y - to.y) * k + 12 * Math.sin(k * Math.PI);
          drawBall(ctx, X(to.x + Math.cos(a) * d), Y(to.y + Math.sin(a) * d), Math.max(1.5, r * (0.25 + 0.75 * k) * (1 - tail * 0.1)), id, info?.eff ?? null, null, false, t * 9, t);
        }
      }
    if (this.tidy) {
      const { t: at } = this.tidy;
      const rack = rackPositions();
      const lift = at < TIDY.roll ? (1 - at / TIDY.roll) ** 2 : Math.max(0, (at - TIDY.lift) / (TIDY.gone - TIDY.lift)) ** 2;
      const push = this.rackShake();
      drawRack(ctx, [rack[0], rack[10], rack[14]].map((p) => ({ x: X(p.x + push), y: Y(p.y) })), r / BALL_R, Math.min(1, lift));
    }

    // Aim overlay + cue stick
    const cue = cueBall;
    const lining = aiming && cue?.onTable && !s.targeting && !s.ballInHand && s.hasRun && this.lined();
    if (lining) this.drawAim(cue.x, cue.y, playedIds);
    if (this.strike > 0) {
      // the stick stays in the player's hands: it follows through a little, stops, and fades while the ball rolls on
      const from = this.strikeFrom;
      const reach = 1 - Math.max(0, 1 - (1 - this.strike) * 4) ** 2;
      drawCueStick(ctx, X(from.x), Y(from.y), from.dirX, from.dirY, S, r, -from.follow * reach, Math.min(1, this.strike * 2), playedIds.includes('heavy_cue'));
    }

    // Ball in hand
    if (aiming && s.turn === 'you' && (s.ballInHand || mine === 'flash') && !s.targeting && this.pointer.inside) {
      const ok = mine === 'flash' ? this.world.onCloth(this.pointer.x, this.pointer.y) : this.world.isClear(this.pointer.x, this.pointer.y, 0);
      ctx.globalAlpha = 0.65;
      drawBall(ctx, X(this.pointer.x), Y(this.pointer.y), r, 0, null, null, false, 0, t);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = ok ? 'rgba(235,245,250,0.8)' : 'rgba(255,90,70,0.9)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(X(this.pointer.x), Y(this.pointer.y), r + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (show) cm(() => this.drawOver(at));

    // Particles
    for (const p of this.particles) {
      const k = Math.max(0, p.life / p.max);
      const px = X(p.x);
      const py = Y(p.y);
      if (p.kind === 'dust') {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = k * 0.9;
        ctx.beginPath();
        ctx.arc(px, py, p.size * S * 0.5 * (1.6 - k * 0.6), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = k;
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px - p.vx * 0.03 * S, py - p.vy * 0.03 * S);
        ctx.stroke();
      } else if (p.kind === 'shard') {
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = k;
        ctx.lineWidth = 1;
        const a = (p.rot ?? 0) + t * 8;
        ctx.beginPath();
        ctx.moveTo(px - Math.cos(a) * p.size * S, py - Math.sin(a) * p.size * S);
        ctx.lineTo(px + Math.cos(a) * p.size * S, py + Math.sin(a) * p.size * S);
        ctx.stroke();
      } else if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.globalAlpha = k;
        ctx.lineWidth = 2.5 * k + 0.5;
        ctx.beginPath();
        ctx.arc(px, py, p.size * S * (1 - k * 0.7) + r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'swirl') {
        const a = (p.rot ?? 0) + (1 - k) * 7;
        const rad = r * (1.2 + (1 - k) * 2.2);
        ctx.fillStyle = p.color;
        ctx.globalAlpha = k;
        ctx.beginPath();
        ctx.arc(px + Math.cos(a) * rad, py + Math.sin(a) * rad, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;

    if (this.coin) {
      const c = this.coin;
      const air = Math.min(1, c.t / COIN.air);
      const hop = Math.min(1, Math.max(0, (c.t - COIN.air) / (COIN.hop - COIN.air)));
      // six turns in the air, one more in the hop, ending on its face
      const turn = air * 6 + hop + (c.heads ? 0 : 0.5);
      const lift = 4 * air * (1 - air) + 0.5 * hop * (1 - hop);
      drawCoin(ctx, X(c.x), Y(c.y), COIN.r * S, turn, lift, Math.min(1, (COIN.gone - c.t) / (COIN.gone - COIN.read)));
    }

    // Floating chalk-stencil popups
    for (const p of this.popups) {
      const k = p.life / p.max;
      const scaleIn = Math.min(1, (1 - k) * 8);
      ctx.globalAlpha = Math.min(1, k * 2);
      ctx.font = `${Math.round(p.size * (0.7 + scaleIn * 0.3) * Math.min(1.25, S / 3.6))}px "Bebas Neue", Impact, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(10,8,6,0.85)';
      ctx.strokeText(p.text, X(p.x), Y(p.y));
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, X(p.x), Y(p.y));
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    if (show?.move === 'sway' && this.world.moveTime !== null && show.t >= OPEN && !still()) {
      // seeing double
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 0.26 * flood(at);
      ctx.drawImage(this.canvas, Math.sin(t * 2.3) * 4 * S * this.dpr, Math.cos(t * 1.7) * 2 * S * this.dpr);
      ctx.restore();
    }

    // Lamp vignette and chalk motes (unshaken)
    paintVignette(ctx, v);
    for (const m of this.motes) {
      ctx.fillStyle = `rgba(220,232,240,${m.a})`;
      ctx.beginPath();
      ctx.arc(X(m.x), Y(m.y), m.r * S * 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
    // on the glass, not on the table: the camera does not move it
    if (lining && !this.rival && (this.aim.dragging || (touch && s.turn === 'you'))) this.drawPowerGauge(playedIds.includes('heavy_cue') || s.previewCardId === 'heavy_cue');
  }

  /** Flash Step: where the travelling hole is. */
  private sweepAt(): Pt {
    const [a, b] = this.world.mods.wuxia!.path!;
    const k = flashAt(this.world.moveTime ?? 0);
    return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
  }

  /** Wuxia, between the cloth and the balls. `mine` is the move you have chosen and not used. */
  private drawUnder(at: number, mine: MoveId | null | undefined) {
    const { ctx, show, time: t } = this;
    const s = store();
    const cue = this.world.cue();
    const mods = this.world.mods;
    if (show?.move === 'flash') {
      const m = this.world.moveTime ?? 0;
      const to = this.world.mods.wuxia!.path![1];
      if (show.t >= OPEN && !still()) {
        drawRift(ctx, show.from, this.sweepAt(), m, t);
        drawBlast(ctx, to, m, t);
        return drawVortex(ctx, this.sweepAt(), m, t);
      }
      if (show.t >= OPEN) drawSweep(ctx, show.from, this.sweepAt(), []);
      drawHole(ctx, this.sweepAt(), Math.min(1, show.t / 0.15, (FLASH.out - m) / 0.15) * (m > 0 && m < FLASH.secs ? 1.6 : 1), t);
      if (m < FLASH.secs) drawHole(ctx, to, Math.min(1, Math.max(0, (show.t - 0.5) / 0.15)), t);
    }
    if (show?.move === 'sway' && this.world.moveTime !== null && show.t >= OPEN && !still()) drawSea(ctx, this.lean, this.flow, at, t);
    if (show && isWild(show.move) && !still()) wildUnder(ctx, show.move, this.act(at));
    else if (show?.move === 'bear') drawBear(ctx, at, true);
    else if (show?.move === 'monkey') drawThread(ctx, mods.wuxia!.path!, t, true);
    else if (show?.move === 'scorpion') drawScorpion(ctx, mods.magneticPocketId!, t, false);
    if (show) drawTrails(ctx, this.trails.values());

    const theirs = this.rival?.step === 'friend' && !show ? this.friend.aim : null;
    if ((mine === 'flash' || theirs?.move === 'flash') && cue) {
      const to = theirs ? theirs.path?.[1] : this.pointer.inside && this.world.onCloth(this.pointer.x, this.pointer.y) && this.pointer;
      if (to) drawSweep(ctx, cue, to, onTheWay(this.world.balls, cue, to));
      drawHole(ctx, cue, 1, t);
      if (to) drawHole(ctx, to, 1, t);
    }
    if ((mine === 'kick' || theirs?.move === 'kick') && cue) drawLane(ctx, cue, { x: this.aim.dirX, y: this.aim.dirY }, BALL_R * KICK.big);
    if (this.line) drawThread(ctx, smoothPath(this.line) ?? this.line, t, false); // as it will be rolled
    if (s.wuxia?.armed !== 'scorpion' || show) return;
    if (s.wuxia.pocket !== null) return drawScorpion(ctx, s.wuxia.pocket, t, false);
    if (!mine) return;
    const near = this.pointer.inside ? this.nearestPocket(this.pointer) : null;
    if (near !== null) drawScorpion(ctx, near, t, false, 0.75);
    ctx.strokeStyle = `rgba(255,170,90,${0.65 + Math.sin(t * 4) * 0.25})`;
    ctx.lineWidth = 0.7;
    ctx.setLineDash([2, 1.5]);
    for (const p of POCKETS) {
      if (p.id === near) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 13, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  /** Wuxia, over the balls. */
  private drawOver(at: number) {
    const { ctx, show, time: t } = this;
    const cue = this.world.cue();
    if (!show || !cue) return;
    if (isWild(show.move) && !still()) return wildOver(ctx, show.move, this.act(at));
    if (show.move === 'kick') drawFoot(ctx, show.from, { x: this.aim.dirX, y: this.aim.dirY }, at);
    if (show.move === 'sway') {
      const on = this.world.moveTime !== null && show.t >= OPEN;
      if (still()) drawLions(ctx, this.lean, t, show.t);
      else {
        if (on) drawRider(ctx, cue, this.lean, at, t);
        for (const [id, s] of this.bites) drawBite(ctx, POCKETS[id], s);
        drawPack(ctx, this.lean, at, t);
        if (on) drawStorm(ctx, this.lean, at, t);
        if (on && show.wave) drawWave(ctx, show.wave, at, t);
      }
      if (this.world.moveTime !== null) drawLean(ctx, this.leanNow() ?? { x: 0, y: 0 }, SWAY.secs - Math.max(0, at));
    }
    if (show.move === 'flash' && show.t >= OPEN && !still()) {
      const m = this.world.moveTime ?? 0;
      drawBolts(ctx, this.sweepAt(), m, t);
      drawDodger(ctx, show.from, this.world.mods.wuxia!.path![1], m, t);
      drawBlink(ctx, m);
    }
    if (this.cow) drawCow(ctx, this.cow.from, this.cow.dir, this.cow.t);
    if (show.move === 'finish') drawFinish(ctx, show.t, show.hits.map((h) => h.s));
    const { head } = this.world;
    if (show.move === 'dragon' && head) {
      drawSerpent(ctx, spine(this.world.flight, head, dragonLength(show.eaten)), head, t);
      if (this.world.landed === null) drawPearl(ctx, this.pearlAt(), t, 1 - Math.max(0, at) / DRAGON.secs);
    }
  }

  private drawAim(cx: number, cy: number, playedIds: string[]) {
    const { ctx, view: v } = this;
    const s = store();
    const S = v.scale;
    const X = (x: number) => v.ox + x * S;
    const Y = (y: number) => v.oy + y * S;
    const r = BALL_R * S;
    const pred = this.prediction();
    const laser = s.relics.includes('laser_sight');
    const blind = s.turn === 'you' && s.curse === 'blind_faith';
    const heavy = playedIds.includes('heavy_cue') || s.previewCardId === 'heavy_cue';
    const line = (segs: Seg[], color: string, width: number, dash: number[]) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath();
      for (const g of segs) {
        ctx.moveTo(X(g.x1), Y(g.y1));
        ctx.lineTo(X(g.x2), Y(g.y2));
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };

    if (heavy) {
      ctx.save();
      ctx.shadowColor = AMBER;
      ctx.shadowBlur = 10;
      line(pred.cuePath, 'rgba(230,162,60,0.55)', 4, []);
      ctx.restore();
    }
    line(pred.cuePath, laser ? 'rgba(120,190,240,0.85)' : 'rgba(240,236,225,0.55)', laser ? 1.6 : 1.2, laser ? [] : [5, 5]);
    if (pred.ghost) {
      ctx.strokeStyle = 'rgba(240,236,225,0.7)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(X(pred.ghost.x), Y(pred.ghost.y), r, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (pred.ghost && !blind) {
      line(pred.targetPath, laser ? 'rgba(230,162,60,0.85)' : 'rgba(230,162,60,0.9)', laser ? 1.6 : 2, []);
      const last = pred.targetPath.at(-1);
      if (last) {
        const ang = Math.atan2(last.y2 - last.y1, last.x2 - last.x1);
        ctx.fillStyle = AMBER;
        ctx.beginPath();
        ctx.moveTo(X(last.x2), Y(last.y2));
        ctx.lineTo(X(last.x2) - Math.cos(ang - 0.45) * 8, Y(last.y2) - Math.sin(ang - 0.45) * 8);
        ctx.lineTo(X(last.x2) - Math.cos(ang + 0.45) * 8, Y(last.y2) - Math.sin(ang + 0.45) * 8);
        ctx.closePath();
        ctx.fill();
      }
      if (s.wuxia?.armed === 'cow') {
        ctx.strokeStyle = ctx.fillStyle = AMBER;
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (const b of this.world.balls) {
          if (!pred.through.includes(b.id)) continue;
          ctx.moveTo(X(b.x) + r + 3, Y(b.y));
          ctx.arc(X(b.x), Y(b.y), r + 3, 0, Math.PI * 2);
        }
        ctx.stroke();
        ctx.font = '600 14px "Instrument Sans", sans-serif';
        ctx.textAlign = 'center';
        if (!pred.through.length) ctx.fillText('Nothing behind it', X(pred.ghost.x), Y(pred.ghost.y) - r - 10);
      }
      line(pred.cueAfter, laser ? 'rgba(120,190,240,0.45)' : 'rgba(240,236,225,0.25)', 1, [3, 4]);
    }

    // cue stick + power ring
    const pull = this.aim.dragging ? this.aim.power * 22 : 1.5 + Math.sin(this.time * 2) * 0.4;
    if (!touch && !this.aim.dragging && tourStep(s) === 'shoot') {
      const { dirX, dirY } = this.aim;
      const from = BALL_R + 1.6 + pull;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = AMBER;
      ctx.shadowBlur = 24;
      line([{ x1: cx - dirX * from, y1: cy - dirY * from, x2: cx - dirX * (from + 120), y2: cy - dirY * (from + 120) }], this.tourGlow(), 6 * S, []);
      ctx.restore();
    }
    drawCueStick(ctx, X(cx), Y(cy), this.aim.dirX, this.aim.dirY, S, r, pull, 1, heavy);
  }

  /** Around the stick, or the power bar on touch, while the tour says to pull it. */
  private tourGlow() {
    return `rgba(230,162,60,${0.6 + Math.sin(this.time * 4) * 0.25})`;
  }

  private gaugeHeight() {
    return Math.min(300, this.view.h - 80);
  }

  // Vertical cue + power bar on the left edge: green at 0%, red at 100%. On touch screens it is always up, and is what you pull.
  private drawPowerGauge(heavy: boolean) {
    const { ctx, view: v } = this;
    const p = this.aim.power;
    const h = this.gaugeHeight();
    const x0 = 20;
    const top = (v.h - h) / 2;
    const color = `hsl(${Math.round(120 * (1 - p))} 80% 48%)`;
    ctx.save();
    ctx.fillStyle = 'rgba(18,17,15,0.85)';
    roundRect(ctx, x0 - 8, top - 36, 64, h + 52, 12);
    ctx.fill();
    if (!this.aim.dragging && tourStep(store()) === 'shoot') {
      ctx.strokeStyle = this.tourGlow();
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    // cue points up at an imaginary ball above the track; pulls down with power
    drawCueStick(ctx, x0 + 12, top, 0, -1, (h - 30) / 125, 0, p * 24, 1, heavy);
    ctx.fillStyle = `rgba(239,233,222,${touch ? 0.2 : 0.08})`;
    roundRect(ctx, x0 + 30, top, 10, h, 5);
    ctx.fill();
    ctx.fillStyle = color;
    roundRect(ctx, x0 + 30, top + h * (1 - p), 10, h * p, Math.min(5, (h * p) / 2));
    ctx.fill();
    ctx.fillStyle = p < DEADZONE ? '#8a847a' : color;
    ctx.font = `600 15px "Instrument Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(!this.aim.dragging ? 'Pull' : p < DEADZONE ? 'Cancel' : `${Math.round(p * 100)}%`, x0 + 24, top - 14);
    ctx.restore();
  }
}
