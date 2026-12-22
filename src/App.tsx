import { DealScreen } from './components/Duel';
import { DoomIntro } from './components/DoomIntro';
import { TextureDefs, TitleScreen } from './components/Menu';
import { EndScreen } from './components/Overlays';
import { HandDock } from './components/HandDock';
import { RackInspector } from './components/RackInspector';
import { RelicRail } from './components/RelicRack';
import { RackSummary } from './components/RackSummary';
import { ShopModal } from './components/ShopModal';
import { TableCanvas } from './components/TableCanvas';
import { TopHud } from './components/TopHud';

export default function App() {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-base phone:flex-row">
      <TextureDefs />
      <TopHud />
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col phone:flex-row">
        <main className="relative flex min-h-0 min-w-0 flex-1 phone:flex-col">
          <RelicRail />
          <div className="min-h-0 min-w-0 flex-1">
            <TableCanvas />
          </div>
          <TitleScreen />
        </main>
        <HandDock />
        <DoomIntro />
        <ShopModal />
        <RackSummary />
        <DealScreen />
        <EndScreen />
        <RackInspector />
      </div>
    </div>
  );
}
