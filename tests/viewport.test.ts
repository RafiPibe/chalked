import { expect, it, vi } from 'vitest';

it('turns pointers with the page on an upright phone', async () => {
  const root = { toggleAttribute: vi.fn(), style: { setProperty: vi.fn() } };
  vi.stubGlobal('window', { matchMedia: () => ({ matches: true }), innerWidth: 390, innerHeight: 750 });
  vi.stubGlobal('document', { documentElement: root });
  const { fitViewport, pageStep, pointIn } = await import('../src/viewport');
  const box = (left: number, top: number, width: number, height: number) => ({ getBoundingClientRect: () => ({ left, top, width, height, right: left + width, bottom: top + height }) }) as unknown as Element;

  fitViewport();
  expect(root.style.setProperty).toHaveBeenCalledWith('--app-w', '750px');
  // the page's top left corner is the screen's top right one, and its x runs down the screen
  expect(pointIn(box(0, 0, 390, 750), { clientX: 390, clientY: 0 })).toEqual({ x: 0, y: 0, w: 750, h: 390 });
  expect(pointIn(box(40, 100, 300, 500), { clientX: 330, clientY: 160 })).toMatchObject({ x: 60, y: 10 });
  expect(pageStep(-5, 20)).toEqual({ x: 20, y: 5 });

  Object.assign(window, { innerWidth: 750, innerHeight: 390 });
  fitViewport();
  expect(pointIn(box(40, 100, 300, 200), { clientX: 60, clientY: 110 })).toMatchObject({ x: 20, y: 10 });
  expect(pageStep(-5, 20)).toEqual({ x: -5, y: 20 });
});
