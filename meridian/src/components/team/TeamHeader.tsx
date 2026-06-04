interface TeamHeaderProps {
  memberCount: number;
  searchQuery: string;
  onSearchChange: (query: string) => void;
}

export function TeamHeader({ memberCount, searchQuery, onSearchChange }: TeamHeaderProps) {
  return (
    <div data-component="TeamHeader" className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <h1 className="font-headline text-3xl font-extrabold text-primary tracking-tighter">
          Team
        </h1>
        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-primary/10 px-2 text-xs font-bold text-primary">
          {memberCount}
        </span>
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-outline-variant/40 bg-surface-container px-3 py-2">
        <span className="material-symbols-outlined text-lg text-on-surface-variant">search</span>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="Search members..."
          className="flex-1 bg-transparent text-sm text-on-surface placeholder:text-on-surface-variant/50 outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-surface-container-highest transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-sm text-on-surface-variant">close</span>
          </button>
        )}
      </div>
    </div>
  );
}
