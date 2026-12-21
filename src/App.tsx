import { EndScreen, TitleScreen, VenueClear } from './components/Overlays';
import { HandDock } from './components/HandDock';
import { RackInspector } from './components/RackInspector';
import { ShopModal } from './components/ShopModal';
import { TableCanvas } from './components/TableCanvas';
import { TopHud } from './components/TopHud';

export default function App() {
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-base">
      <TopHud />
      <div className="relative flex min-h-0 flex-1 flex-col">
        <main className="relative min-h-0 flex-1">
          <TableCanvas />
          <TitleScreen />
        </main>
        <HandDock />
        <ShopModal />
        <VenueClear />
        <EndScreen />
        <RackInspector />
      </div>
    </div>
  );
}
