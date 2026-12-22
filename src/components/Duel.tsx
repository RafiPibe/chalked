import { useEffect } from 'react';
import { useShallow } from 'zustand/shallow';
import { sfx } from '../game/audio';
import { suitForNumber } from '../game/config';
import { otherGroup, type Group } from '../game/classic';
import { DEAL_BY_ID } from '../game/content';
import { loanStart, useGameStore } from '../store/gameStore';
import { BallSwatch } from './BallSwatch';
import { CardView } from './CardView';
import { Heading, Ink, Item, Paper } from './Menu';
import { BossIcon } from './RelicIcon';
import { SpinControl } from './SpinControl';

/** Hard only: before every rack the Devil puts a contract on the table. */
export function DealScreen() {
  const s = useGameStore(useShallow((st) => ({ deal: st.phase === 'DEAL' ? st.deal : null, answer: st.answerDeal, start: loanStart(st) })));
  if (!s.deal) return null;
  const d = DEAL_BY_ID[s.deal];
  const curse = d.id === 'loan' ? `He starts this rack with ${s.start.toLocaleString()} points.` : d.curse;
  return (
    <div className="absolute inset-0 z-30 flex overflow-auto bg-black/60 p-6">
      <div className="m-auto">
        <Paper>
          <div className="text-center" role="dialog" aria-label={`The Devil offers a deal: ${d.name}`}>
            <Ink>
              <BossIcon className="mx-auto size-16 text-[#96201a]" />
            </Ink>
            <Heading>{d.name}</Heading>
            <Ink order={1}>
              <dl className="mt-5 space-y-3 text-left text-[16px] leading-6">
                <div>
                  <dt className="font-semibold">You get</dt>
                  <dd>{d.gain}</dd>
                </div>
                <div className="text-[#96201a]">
                  <dt className="font-semibold">You owe</dt>
                  <dd>{curse}</dd>
                </div>
              </dl>
            </Ink>
            <Ink order={2} className="mt-7">
              <Item primary onClick={() => s.answer(true)}>
                Sign it
              </Item>
            </Ink>
            <Ink order={3} className="mt-2">
              <Item onClick={() => s.answer(false)}>No deal</Item>
            </Ink>
          </div>
        </Paper>
      </div>
    </div>
  );
}

/** The Devil's cards land beside the table as he plays them, and stay until his shot is over. */
export function DevilCards() {
  const played = useGameStore((s) => (s.turn === 'bot' && s.phase !== 'SCORING' ? s.played : null));
  if (!played?.length) return null;
  return (
    <div className="absolute right-4 top-4 z-20 flex flex-col phone:[zoom:0.65]" aria-live="polite">
      <p className="mb-3 flex items-center gap-2 text-[14px] text-[#ff5a52] phone:sr-only">
        <BossIcon className="size-6" />
        The Devil plays
      </p>
      {played.map((c, i) => (
        <div key={c.uid} tabIndex={0} className="card-peek pop-in relative rounded hover:z-10 focus-visible:z-10" style={{ marginTop: i ? -52 : 0, rotate: `${i % 2 ? 2.5 : -2.5}deg` }}>
          <CardView cardId={c.cardId} finish={c.finish} />
        </div>
      ))}
    </div>
  );
}

/** Classic has no cards, so the dock is just who has which balls left, and the spin. */
export function ClassicDock() {
  const s = useGameStore(useShallow((st) => ({ group: st.classic.group, turn: st.turn, table: st.tableIds, over: !st.hasRun })));
  // the last word of a finished game stays with the end screen
  useEffect(() => {
    if (!s.over && s.group) sfx.chalkBrush();
  }, [s.group, s.over]);
  return (
    <footer className="relative z-10 flex h-28 shrink-0 items-center justify-between gap-6 border-t border-line bg-base px-6 phone:h-full phone:w-[108px] phone:flex-col phone:items-center phone:gap-2 phone:border-l phone:border-t-0 phone:p-2">
      <Balls name="You" group={s.group} table={s.table} up={s.turn === 'you' && !s.over} />
      <SpinControl />
      <Balls name="The bot" group={otherGroup(s.group)} table={s.table} up={s.turn === 'bot' && !s.over} right />
    </footer>
  );
}

function Balls({ name, group, table, up, right }: { name: string; group: Group | null; table: number[]; up: boolean; right?: boolean }) {
  const own = group && Array.from({ length: 15 }, (_, i) => i + 1).filter((id) => suitForNumber(id) === group);
  const cleared = !!own && !own.some((id) => table.includes(id));
  return (
    <div className={`w-[340px] min-w-0 phone:w-full phone:text-left ${right ? 'text-right phone:order-2' : ''}`}>
      <p className="text-[14px]">
        <span className={`font-display text-[26px] leading-none ${up ? 'text-chalk' : ''}`}>{name}</span>
        <span className="ml-2 text-fg-2 phone:ml-0 phone:block phone:text-[12px]">{group ? (cleared ? 'on the 8' : `${group}s`) : 'open table'}</span>
      </p>
      <div className={`mt-2 flex h-8 gap-1.5 phone:h-[60px] phone:flex-wrap phone:content-start phone:justify-start phone:gap-1 phone:[zoom:0.62] ${right ? 'justify-end' : ''}`}>
        {own &&
          [...own, 8].map((id) => (
            <span key={id} className={`transition-opacity duration-300 ${table.includes(id) && (id !== 8 || cleared) ? '' : 'opacity-20'}`}>
              <BallSwatch ident={{ number: id, suit: suitForNumber(id) }} size={32} />
            </span>
          ))}
      </div>
    </div>
  );
}
