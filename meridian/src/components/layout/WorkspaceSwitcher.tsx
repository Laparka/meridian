import { useState } from 'react';
import { useNavigate } from 'react-router';
import { cn } from '../../lib/utils.ts';

interface WorkspaceSwitcherProps {
  workspaces: Array<{ id: string; name: string; mode?: string }>;
  activeId: string;
  onSwitch: (id: string) => void;
  isMobile: boolean;
  canCreate?: boolean;
}

export function WorkspaceSwitcher({ workspaces, activeId, onSwitch, isMobile, canCreate }: WorkspaceSwitcherProps) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const activeName = workspaces.find((w) => w.id === activeId)?.name ?? '';

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        className={cn(
          'inline-flex items-center gap-1 font-label text-on-surface-variant bg-surface-container rounded-full cursor-pointer transition-colors hover:bg-surface-container-highest',
          isMobile ? 'text-xs px-2 py-0.5' : 'text-sm px-3 py-1',
        )}
      >
        {activeName}
        <span className={cn(
          'material-symbols-outlined transition-transform',
          isMobile ? 'text-xs' : 'text-sm',
          open && 'rotate-180',
        )}>
          expand_more
        </span>
      </button>

      {open && (
        <div className={cn(
          'absolute left-0 top-full z-50 mt-1.5 min-w-[200px] rounded-xl border border-outline-variant/30',
          'bg-surface-container-lowest ambient-shadow overflow-hidden',
        )}>
          {workspaces.map((ws) => (
            <button
              key={ws.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (ws.id !== activeId) onSwitch(ws.id);
                setOpen(false);
              }}
              className={cn(
                'flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm transition-colors cursor-pointer',
                ws.id === activeId
                  ? 'bg-primary/8 text-primary font-semibold'
                  : 'text-on-surface hover:bg-surface-container',
              )}
            >
              <span className="material-symbols-outlined text-base">
                {ws.id === activeId ? 'check_circle' : ws.mode === 'local' ? 'cloud_off' : 'workspaces'}
              </span>
              {ws.name}
            </button>
          ))}

          {canCreate && (
            <>
              <div className="border-t border-outline-variant/15 mx-2" />
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setOpen(false);
                  navigate('/create-workspace');
                }}
                className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-primary hover:bg-surface-container transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">add_circle</span>
                Create Workspace
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
