import { DoomIntro } from './components/DoomIntro';
import { TextureDefs, TitleScreen } from './components/Menu';
import { EndScreen } from './components/Overlays';
import { HandDock } from './components/HandDock';
import { RackInspector } from './components/RackInspector';
import { RelicRail } from './components/RelicRack';
import { PottedRail } from './components/PottedRail';
import { RackSummary } from './components/RackSummary';
import { ShopModal } from './components/ShopModal';
import { TableCanvas } from './components/TableCanvas';
import { TopHud } from './components/TopHud';

export default function App() {
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-base">
      <TextureDefs />
      <TopHud />
      <div className="relative flex min-h-0 flex-1 flex-col">
        <main className="relative flex min-h-0 flex-1">
          <RelicRail />
          <div className="flex min-w-0 flex-1 flex-col items-center [container-type:size]">
            <div className="min-h-0 w-full flex-1">
              <TableCanvas />
            </div>
            <PottedRail />
          </div>
          <TitleScreen />
        </main>
        <HandDock />
        <DoomIntro />
        <ShopModal />
        <RackSummary />
        <EndScreen />
        <RackInspector />
      </div>
    </div>
  );
}
