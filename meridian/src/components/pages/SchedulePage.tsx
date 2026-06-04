import { useState } from 'react';
import { useBreakpoint } from '../../hooks/useBreakpoint.ts';
import { cn } from '../../lib/utils.ts';
import { ContentHeader } from '../layout/ContentHeader.tsx';
import { HeatMapGrid } from '../grid/HeatMapGrid.tsx';
import { ErrorBoundary } from '../ErrorBoundary.tsx';
import { ParticipantPanel } from '../participants/ParticipantPanel.tsx';
import { TeamFab } from '../participants/TeamBar.tsx';

export function SchedulePage() {
  const bp = useBreakpoint();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isDesktop = bp === 'desktop';
  const isMobile = bp === 'mobile';

  const mainPadding =
    isDesktop ? 'pr-[320px]' :
    bp === 'tablet' ? 'pr-[64px]' :
    'pr-0';

  const handleTeamTap = () => setDrawerOpen((v) => !v);

  return (
    <div data-component="SchedulePage" className={cn('flex-1 overflow-hidden flex flex-col', mainPadding)}>
      <ContentHeader />
      <div className={cn('flex min-h-0 flex-1 flex-col bg-surface pb-2', isMobile ? 'px-2' : 'px-8')}>
        <ErrorBoundary>
          <HeatMapGrid />
        </ErrorBoundary>
      </div>

      <ParticipantPanel
        mode={isDesktop ? 'full' : bp === 'tablet' ? 'collapsed' : 'drawer'}
        drawerOpen={drawerOpen}
        onDrawerToggle={handleTeamTap}
      />

      {isMobile && <TeamFab onTap={handleTeamTap} />}
    </div>
  );
}

export { SchedulePage as Component };
