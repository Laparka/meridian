import { useParticipantContext } from '../../context/ParticipantContext.tsx';

interface TeamFabProps {
  onTap: () => void;
}

export function TeamFab({ onTap }: TeamFabProps) {
  const { selectedIds } = useParticipantContext();
  const count = selectedIds.size;

  return (
    <button
      data-component="TeamFab"
      type="button"
      aria-label={`${count} participants selected. Open participant panel.`}
      onClick={onTap}
      className="fixed z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-on-primary ambient-shadow cursor-pointer transition-transform active:scale-95 hover:shadow-lg"
      style={{ bottom: 'calc(var(--bottom-bar-h) + 0.75rem)', right: '1rem' }}
    >
      <span className="material-symbols-outlined text-2xl">group</span>
      {count > 0 && (
        <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-tertiary-container text-on-tertiary-container text-[10px] font-bold px-1">
          {count}
        </span>
      )}
    </button>
  );
}
