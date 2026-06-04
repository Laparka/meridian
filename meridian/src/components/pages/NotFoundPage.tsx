import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <div
      data-component="NotFoundPage"
      className="flex h-screen w-full items-center justify-center bg-surface"
    >
      <div className="flex flex-col items-center gap-6 w-full max-w-sm px-6 text-center">
        <span className="font-headline text-8xl font-extrabold text-primary/20 tracking-tighter">
          404
        </span>
        <div className="flex flex-col gap-2">
          <h1 className="font-headline text-2xl font-extrabold text-on-surface tracking-tight">
            Page not found
          </h1>
          <p className="text-sm text-on-surface-variant">
            The page you're looking for doesn't exist or has been moved.
          </p>
        </div>
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-2xl bg-primary px-6 py-3 text-sm font-semibold text-on-primary hover:bg-primary/90 transition-colors"
        >
          <span className="material-symbols-outlined text-lg">home</span>
          Return home
        </Link>
      </div>
    </div>
  );
}
