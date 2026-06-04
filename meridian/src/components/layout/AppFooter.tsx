import { LEGAL_PAGES, LINKEDIN_URL, TAGLINE } from '../../lib/app-meta.ts';

export function AppFooter() {
  return (
    <footer
      data-component="AppFooter"
      className="fixed bottom-0 left-0 right-0 z-[var(--z-nav)] flex items-center justify-between gap-4 border-t border-outline-variant/40 bg-surface-container-lowest px-6 text-xs text-on-surface-variant"
      style={{ height: 'var(--footer-h)' }}
    >
      <span className="truncate">{TAGLINE}</span>
      <nav className="flex shrink-0 items-center gap-4">
        {LEGAL_PAGES.map((page) => (
          <a
            key={page.href}
            href={page.href}
            className="whitespace-nowrap hover:text-primary hover:underline underline-offset-2"
          >
            {page.label}
          </a>
        ))}
        <a
          href={LINKEDIN_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Contact the author on LinkedIn"
          className="inline-flex items-center gap-1.5 whitespace-nowrap hover:text-primary"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            aria-hidden="true"
            fill="currentColor"
          >
            <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.38-1.85 3.61 0 4.27 2.38 4.27 5.47v6.27zM5.34 7.43a2.07 2.07 0 1 1 0-4.14 2.07 2.07 0 0 1 0 4.14zM7.12 20.45H3.56V9h3.56v11.45z" />
          </svg>
          <span>LinkedIn</span>
        </a>
      </nav>
    </footer>
  );
}
