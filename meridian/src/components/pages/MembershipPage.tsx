import { useAuth } from '../../context/AuthContext.tsx';
import { Button } from '../ui/Button.tsx';

export function MembershipPage() {
  const { enterDemo } = useAuth();

  return (
    <div
      data-component="MembershipPage"
      className="flex h-screen w-full items-center justify-center bg-surface"
    >
      <div className="flex flex-col items-center gap-6 w-full max-w-sm px-6 text-center">
        <span className="material-symbols-outlined text-5xl text-tertiary">workspace_premium</span>

        <div className="flex flex-col gap-2">
          <h1 className="font-headline text-2xl font-extrabold text-on-surface tracking-tight">
            Premium Expired
          </h1>
          <p className="text-sm text-on-surface-variant">
            Your premium membership has expired.
            Reactivate to access all features, or continue in local mode with limited functionality.
          </p>
        </div>

        <div className="flex flex-col gap-3 w-full pt-2">
          <Button fullWidth size="pill">
            <span className="material-symbols-outlined text-lg">credit_card</span>
            Reactivate Premium
          </Button>

          <button
            type="button"
            onClick={enterDemo}
            className="w-full text-center text-sm font-medium text-primary hover:text-primary/80 transition-colors cursor-pointer py-2"
          >
            Continue in Demo Mode
          </button>
        </div>
      </div>
    </div>
  );
}
