import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { sfx } from '../game/audio';
import { LEVELS } from '../game/content';
import type { Level, Mode, Rules } from '../game/types';
import { BallSwatch } from './BallSwatch';
import { Ball, Cube, Rays } from './CardArt';
import { BossIcon } from './RelicIcon';

const K = 'var(--k)';
const W = 'var(--w)';
const A = 'var(--a)';
const B = 'var(--b)';

interface Bill {
  mode: Mode;
  name: string;
  text: string;
  inks: [g: string, k: string, w: string, a: string, b: string]; // ground, dark, light, two spot colours
  tilt: number;
  art: ReactNode;
}

/** A playing card held in a fan: turned around a point below it. */
function Held({ x, y, turn, pip }: { x: number; y: number; turn: number; pip: ReactNode }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <g className="held">
        <rect x="-27" y="-128" width="54" height="78" rx="4" fill={W} stroke={K} strokeWidth="3" />
        <rect x="-21" y="-122" width="42" height="66" rx="2" fill="none" stroke={A} strokeWidth="2" />
        <g transform="translate(0 -89)">{pip}</g>
      </g>
    </g>
  );
}

const FELT = '#23755a';
const flame = 'M0 0C-20 -14 -23 -36 -10 -56C-9 -44 -3 -40 0 -40C-6 -62 4 -80 14 -92C12 -70 27 -58 26 -34C26 -18 16 -6 6 0Z';

/** Cue stick from its tip to its butt. */
const Cue = ({ turn }: { turn: number }) => (
  <g transform={`rotate(${turn} 125 150)`}>
    <path d="M121 -30h8l4 190h-16z" fill={B} stroke={K} strokeWidth="2.5" />
    <path d="M117 160h16l3 150h-22z" fill={K} />
    <path d="M116 176h18M115.500 188h19" stroke={A} strokeWidth="4" />
    <path d="M121 -30h8v9h-8z" fill={A} stroke={K} strokeWidth="2" />
  </g>
);

const RACK = [1, 11, 5, 6, 8, 14, 3, 13, 10, 4];
const COLOR = ['', '#f2c230', '#2f63c4', '#d23a2c', '#7a45ad', '#ec7a22', '#2c9a5a', '#8e2a38', '#151515'];

const BILLS: Bill[] = [
  {
    mode: 'chalked',
    name: 'Chalked',
    text: 'Beat the score. Build a deck, buy relics, break the game.',
    inks: ['#e2a02f', '#2a1608', '#fff1cf', '#2f78b4', '#b5432a'],
    tilt: -2.5,
    art: (
      <>
        <Rays x={125} y={132} n={22} c={W} o={0.4} r={300} />
        <Held x={125} y={196} turn={-38} pip={<path d="M0 -13L13 0L0 13L-13 0Z" fill={B} />} />
        <Held x={125} y={196} turn={38} pip={<circle r="12" fill={B} />} />
        <Held x={125} y={186} turn={0} pip={<path d="M4 -17L-10 3H-1L-4 17L10 -3H1Z" fill={B} />} />
        <g className="bob">
          <Cube x={125} y={168} s={5} />
        </g>
        {/* chalk coming off the cube */}
        {[[38, 186, 5], [52, 158, 3], [30, 150, 2.5], [212, 184, 5], [200, 154, 3], [221, 150, 2.5], [64, 226, 4], [188, 230, 4]].map(([x, y, r]) => (
          <circle key={x} cx={x} cy={y} r={r} fill={A} className="fleck" />
        ))}
      </>
    ),
  },
  {
    mode: 'devil',
    name: "Devil's Dealing",
    text: 'The same run, face to face with him. The higher score takes the rack.',
    inks: ['#8c1518', '#1c0506', '#ffe4b8', '#e8312a', '#f0a02c'],
    tilt: 1.2,
    art: (
      <>
        <Rays x={125} y={110} n={20} c={K} o={0.38} r={300} />
        <circle cx="125" cy="112" r="84" fill={B} />
        <circle cx="125" cy="112" r="84" fill="none" stroke={K} strokeWidth="3" />
        {[14, 52, 92, 134, 174, 214, 246].map((x, i) => (
          <g key={x} transform={`translate(${x} 262) scale(${i % 2 ? 1.25 : 1} ${i % 2 ? 1.2 : 0.95})`}>
            <g className="lick" style={{ animationDelay: `${i * -130}ms` }}>
              <path d={flame} fill={A} />
              <path d={flame} fill={B} transform="translate(1 0) scale(0.55)" />
            </g>
          </g>
        ))}
      </>
    ),
  },
  {
    mode: 'classic',
    name: 'Classic',
    text: 'Plain 8-ball against the house bot. No cards, no tricks.',
    inks: ['#eedfb6', '#10291f', '#fff8e6', '#d99a2b', '#c89355'],
    tilt: 2.6,
    art: (
      <>
        <Rays x={125} y={140} n={20} c={FELT} r={300} />
        <Cue turn={42} />
        <Cue turn={-42} />
        <path d="M125 22L226 206a9 9 0 0 1-8 13H32a9 9 0 0 1-8-13Z" fill={K} stroke={A} strokeWidth="9" strokeLinejoin="round" />
        {RACK.map((n, i) => {
          const row = i < 1 ? 0 : i < 3 ? 1 : i < 6 ? 2 : 3;
          const col = i - (row * (row + 1)) / 2;
          const x = 125 + (col - row / 2) * 43;
          const y = 71 + row * 37.500;
          return (
            <g key={n} className="scatter" style={{ '--dx': `${(x - 125) * 0.16}px`, '--dy': `${(y - 146) * 0.12}px` } as CSSProperties}>
              <Ball x={x} y={y} r={21} n={n} c={COLOR[n > 8 ? n - 8 : n]} stripe={n > 8} tilt={(i * 47) % 50 - 25} />
            </g>
          );
        })}
      </>
    ),
  },
];

const HOW: Record<'devil' | 'classic', { text: string; mark: ReactNode }[]> = {
  devil: [
    { text: 'He brings only his cue.', mark: <path d="M10 53L46 12l4 4L16 58z" fill={W} stroke={K} strokeWidth="2" /> },
    {
      text: 'He plays cards from his own deck.',
      mark: [-20, 0, 20].map((a) => <rect key={a} x="20" y="12" width="22" height="33" rx="2.500" fill={W} stroke={K} strokeWidth="2" transform={`rotate(${a} 31 62)`} />),
    },
    {
      text: 'Cards, and a dirty deal for you before every rack.',
      mark: (
        <>
          <path d="M16 8h30v42l-5 5-5-5-5 5-5-5-5 5-5-5z" fill={W} stroke={K} strokeWidth="2" />
          <path d="M22 17h18M22 24h18M22 31h11" stroke={K} strokeWidth="2.500" />
          <circle cx="42" cy="44" r="9" fill={A} stroke={K} strokeWidth="2" />
          <path d="M38 41l3.500 6 5-7" fill="none" stroke={W} strokeWidth="2" />
        </>
      ),
    },
  ],
  classic: [
    { text: 'Misses plenty, takes what it sees.', mark: <Ball x={31} y={31} r={20} n={1} c={COLOR[1]} /> },
    { text: 'Makes the easy ones.', mark: <Ball x={31} y={31} r={20} n={11} c={COLOR[3]} stripe /> },
    { text: 'Hardly misses, and plans the next shot.', mark: <Ball x={31} y={31} r={20} n={8} c={COLOR[8]} /> },
  ],
};

const RULES: { id: Rules; name: string; text: string; mark: ReactNode }[] = [
  { id: 'chalked', name: 'Chalked rules', text: 'One shot each, turn by turn. Every ball pays.', mark: <g style={{ '--a': '#2f78b4' } as CSSProperties}><Cube x={31} y={36} s={2.6} /></g> },
  {
    id: 'classic',
    name: 'Classic rules',
    text: 'Solids or stripes. Pot your own and shoot again. Once yours are gone, every ball pays.',
    mark: (
      <>
        <Ball x={21} y={24} r={15} n={3} c={COLOR[3]} />
        <Ball x={42} y={40} r={15} n={10} c={COLOR[2]} stripe />
      </>
    ),
  },
];

const inkVars = ([g, k, w, a, b]: Bill['inks']) => ({ '--g': g, '--k': k, '--w': w, '--a': a, '--b': b }) as CSSProperties;

/** Bills for the three games, taped up over the table. The two with an opponent then ask how good he should be. */
export function ModeWall({ onStart, onBack }: { onStart: (mode: Mode, level?: Level, rules?: Rules) => void; onBack: () => void }) {
  const [picked, setPicked] = useState<'devil' | 'classic' | null>(null);
  const [rules, setRules] = useState<Rules | null>(null); // the Devil asks this before the difficulty
  const bill = BILLS.find((b) => b.mode === picked);

  // each bill lands with a slap, see .bill in index.css
  useEffect(() => {
    if (picked) return;
    const slaps = BILLS.map((_, i) => setTimeout(sfx.stamp, 150 + i * 130));
    return () => slaps.forEach(clearTimeout);
  }, [picked]);

  return (
    <div className="wall flex flex-col items-center gap-7 phone:gap-5">
      <h2 className="chalked font-display text-[72px] leading-[0.8]">{picked === 'devil' ? (rules ? 'How bad do you want it?' : 'Whose rules?') : picked ? 'How good is the bot?' : 'Pick a game'}</h2>
      {!bill || !picked ? (
        <div className="flex gap-7 max-[860px]:gap-3">
          {BILLS.map((b, i) => (
            <button
              key={b.mode}
              className="bill"
              style={{ ...inkVars(b.inks), rotate: `${b.tilt}deg`, animationDelay: `${i * 130}ms` }}
              onPointerEnter={() => sfx.card()}
              onClick={() => {
                if (b.mode === 'chalked') return onStart('chalked');
                if (b.mode === 'devil') sfx.gunshot();
                else sfx.clack(300);
                setPicked(b.mode);
              }}
            >
              <Printed bill={b} />
            </button>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-9 max-[860px]:gap-5" style={{ ...inkVars(bill.inks), '--stub': picked === 'classic' ? FELT : bill.inks[0] } as CSSProperties}>
          <div className="bill bill-on" style={{ rotate: `${bill.tilt}deg` }}>
            <Printed bill={bill} />
          </div>
          <div className="flex flex-col gap-4">
            {picked === 'devil' && !rules
              ? RULES.map((r, i) => (
                  <button key={r.id} autoFocus={i === 0} className="ticket stock-in" style={{ animationDelay: `${120 + i * 70}ms` }} onPointerEnter={() => sfx.card()} onClick={() => (sfx.stamp(), setRules(r.id))}>
                    <svg viewBox="0 0 62 62" className="ticket-mark" aria-hidden>
                      {r.mark}
                    </svg>
                    <span className="flex-1 py-3 pl-4 pr-5">
                      <span className="block font-display text-[34px] leading-[0.9]">{r.name}</span>
                      <span className="mt-1 block text-[14px] leading-[18px] phone:text-[17px] phone:leading-[20px]">{r.text}</span>
                    </span>
                  </button>
                ))
              : LEVELS.map((name, i) => (
              <button key={name} autoFocus={i === 0} className="ticket stock-in" style={{ animationDelay: `${120 + i * 70}ms` }} onPointerEnter={() => sfx.card()} onClick={() => onStart(picked, i as Level, rules ?? undefined)}>
                <svg viewBox="0 0 62 62" className="ticket-mark" aria-hidden>
                  {HOW[picked][i].mark}
                </svg>
                <span className="flex-1 py-3 pl-4 pr-5">
                  <span className="flex items-center justify-between">
                    <span className="font-display text-[34px] leading-[0.9]">{name}</span>
                    {/* how much trouble you are in */}
                    <span className="flex gap-0.5 text-[#a3211c]" aria-hidden>
                      {Array.from({ length: i + 1 }, (_, k) =>
                        picked === 'devil' ? <BossIcon key={k} className="size-6" /> : <BallSwatch key={k} ident={{ number: 8, suit: 'eight' }} />,
                      )}
                    </span>
                  </span>
                  <span className="mt-1 block text-[14px] leading-[18px] phone:text-[17px] phone:leading-[20px]">{HOW[picked][i].text}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      <button
        className="plaque phone:h-14! phone:px-10! phone:text-[28px]!"
        onClick={() => {
          sfx.click();
          if (rules) setRules(null);
          else if (picked) setPicked(null);
          else onBack();
        }}
      >
        Back
      </button>
    </div>
  );
}

function Printed({ bill }: { bill: Bill }) {
  return (
    <>
      <span className="bill-sheet">
        <svg viewBox="0 0 250 262" className="block w-full" aria-hidden>
          {bill.art}
        </svg>
        {bill.mode === 'devil' && (
          <span className="bill-skull" aria-hidden>
            <BossIcon className="block size-full overflow-visible" />
          </span>
        )}
        <span className="bill-text">
          <span className="bill-name" style={{ fontSize: bill.name.length > 8 ? 47 : 76 }}>
            {bill.name}
          </span>
          <span className="mt-1.5 block text-balance text-[14px] font-medium leading-[18px] phone:text-[16px] phone:leading-[19px]">{bill.text}</span>
        </span>
      </span>
      <span className="tape bill-tape" aria-hidden />
    </>
  );
}
