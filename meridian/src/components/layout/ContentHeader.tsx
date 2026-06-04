import { useBreakpoint } from '../../hooks/useBreakpoint.ts';
import { BestSlotsBar } from '../insights/BestSlotsBar.tsx';

export function ContentHeader() {
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';

  if (isMobile) {
    return (
      <div data-component="ContentHeader" className="flex flex-col gap-3 px-4 pt-4 pb-2">
        <div>
          <h1 className="font-headline text-3xl font-extrabold text-primary tracking-tighter">
            My Availability
          </h1>
          <p className="mt-0.5 text-sm text-on-surface-variant font-medium">
            Drag on the grid to set your availability
          </p>
        </div>
        <div className="overflow-x-auto -mx-4 px-4">
          <div className="min-w-max">
            <BestSlotsBar />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div data-component="ContentHeader" className="flex items-start justify-between px-8 pt-6 pb-2">
      <div>
        <h1 className="font-headline text-5xl font-extrabold text-primary tracking-tighter">
          My Availability
        </h1>
        <p className="mt-1 text-on-surface-variant font-medium">
          Drag on the grid to set your availability
        </p>
      </div>

      <BestSlotsBar />
    </div>
  );
}
