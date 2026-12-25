import type { ReactNode, ToggleEvent } from 'react';
import { SCORE, TABLE_CLEAR_BONUS } from '../game/config';
import { flushBonus, formatNumber } from '../game/scoring';
import { afterStep, tourStep, useGameStore } from '../store/gameStore';

const ball = (x: number, y = 15, n?: number, r = 6) => (
  <>
    <circle cx={x} cy={y} r={r} />
    {n !== undefined && (
      <text x={x} y={y + 3.4} textAnchor="middle" fontSize="9.5" fill="currentColor" stroke="none" fontFamily="var(--font-display)">
        {n}
      </text>
    )}
  </>
);
const x = (n: number) => `${formatNumber(n)}×`;

/** Everything that scores extra without a card or relic: sketch, name, what to do, what it pays. */
const COMBOS: [sketch: ReactNode, name: string, how: string, pays: string][] = [
  [<>{ball(8)}<path d="M18 15h12m-4-3.500 4 3.500-4 3.500M42 7a8.500 8.500 0 0 0 0 16" /></>, 'Clean pocket', 'Straight in, no cushion', `+${SCORE.clean}`],
  [<>{ball(8, 22)}<path d="M2 3h40M13 17l9-13 11 17m-1-5.500 1 5.500-5-2.500" /></>, 'Bank shot', 'Off a cushion and in', `+${x(SCORE.bank)}`],
  [<circle cx="22" cy="15" r="8" fill="currentColor" />, 'Solid', 'Pot any solid, 1 to 7', `+${x(SCORE.solid)}`],
  [<>{ball(8)}{ball(21)}<path d="M30 15h12m-4-3.500 4 3.500-4 3.500" /></>, 'Combination', 'Ball sinks ball, not on the break', `+${x(SCORE.combo)}`],
  [<>{ball(8, 8)}{ball(8, 23)}<path d="M18 8h20m-4-3.500 4 3.500-4 3.500M18 23h20m-4-3.500 4 3.500-4 3.500" /></>, 'Multi-pot', 'Each extra ball in one shot', `+${x(SCORE.multiPot)}`],
  [<>{ball(8, 20, 3)}{ball(22, 15, 4)}{ball(36, 10, 5)}</>, 'Run', 'Next number up', `+${[1, 2, 3].map((n) => formatNumber(n * SCORE.runStep)).join(', ')}×…`],
  [<>{ball(8, 15)}{ball(22, 15)}{ball(36, 15)}<path d="M4 13h8M4 17h8M18 13h8M18 17h8M32 13h8M32 17h8" /></>, 'Flush', 'Solids or stripes in a row', `+${[2, 3].map((n) => formatNumber(flushBonus(n))).join(', ')}×…`],
  [<>{ball(15, 15, 5, 7)}{ball(31, 15, 5, 7)}</>, 'Pair', 'Same number twice in a rack', `+${x(SCORE.pair)}`],
  [<>{ball(9, 15, 7)}{ball(22, 15, 7)}{ball(35, 15, 7)}</>, 'Three of a kind', 'And again, and it keeps growing', `+${x(SCORE.pair * 2)}`],
  [<>{ball(22, 15, 8, 9)}<path d="M6 8l4 3M5 17h4M38 8l-4 3M39 17h-4" /></>, 'Finish on an 8', 'Win the rack with an 8', 'Double pay'],
  [<path d="M22 3l16 24H6zM30 8l5-4M34 13l6-2" />, 'Clear the table', 'If you are still short', `+${TABLE_CLEAR_BONUS} × rack`],
];

/** During the tour, closing the board moves it on. */
const onToggle = (e: ToggleEvent<HTMLElement>) => {
  const s = useGameStore.getState();
  if (e.newState === 'closed' && tourStep(s) === 'combos') s.setSettings({ hint: afterStep(s) });
};

/** Button that hangs the house chalkboard over the right side of the table. The browser closes it on Esc or a click elsewhere. */
export function ComboBoard() {
  return (
    <>
      <button popoverTarget="combos" data-tour="combos" className="plaque w-full phone:order-5 phone:h-9! phone:w-[43px] phone:px-0!">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#e0b871" strokeWidth="2.4" strokeLinejoin="round" aria-hidden>
          <path d="M2.500 4h19v13h-19zM7 21l2-4M17 21l-2-4" />
          <path d="M6.500 8.500h11M6.500 12.500h7" stroke="#f6e3bf" strokeWidth="1.800" />
        </svg>
        <span className="phone:sr-only">Combos</span>
      </button>
      <div id="combos" popover="auto" onToggle={onToggle} className="chalkboard" aria-label="Combos">
        <h2 className="mb-2 font-display text-[28px] leading-none">Combos</h2>
        <ul>
          {COMBOS.map(([sketch, name, how, pays]) => (
            <li key={name} className="flex items-center gap-3 py-[3px]">
              <svg width="44" height="30" viewBox="0 0 44 30" fill="none" stroke="currentColor" strokeWidth="1.600" strokeLinecap="round" strokeLinejoin="round" className="shrink-0" aria-hidden>
                {sketch}
              </svg>
              <span className="min-w-0 flex-1">
                <span className="block font-display text-[18px] leading-[18px]">{name}</span>
                <span className="block text-[12px] leading-[15px] opacity-75">{how}</span>
              </span>
              <span className="font-display text-[20px] leading-none text-[#ffd98a]">{pays}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
