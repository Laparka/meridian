import { useAuth } from '../../context/AuthContext.tsx';
import { AppFooter } from '../layout/AppFooter.tsx';

export function LoginPage() {
  const { loginRedirect, enterDemo } = useAuth();

  return (
    <div
      data-component="LoginPage"
      className="flex h-screen w-full items-center justify-center bg-surface"
      style={{ paddingBottom: 'var(--footer-h)' }}
    >
      <div className="flex flex-col items-center gap-8 w-full max-w-sm px-6">
        <div className="flex flex-col items-center gap-2">
          <div className="flex items-center gap-3">
            <img src="/favicon.svg" alt="" aria-hidden="true" className="h-12 w-12" />
            <span className="font-headline text-5xl font-extrabold text-primary tracking-tighter">
              Meridian
            </span>
          </div>
          <p className="text-sm text-on-surface-variant text-center">
            Find the perfect meeting time for your team
          </p>
        </div>

        <div className="flex flex-col items-center gap-3 w-full">
          <button
            type="button"
            onClick={loginRedirect}
            className="flex items-center justify-center gap-3 w-full max-w-[320px] h-[44px] rounded-full border border-outline-variant bg-white text-sm font-medium text-[#1f1f1f] shadow-sm hover:shadow-md transition-shadow cursor-pointer"
          >
            <svg width="20" height="20" viewBox="0 0 48 48" className="shrink-0">
              <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
              <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
              <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
              <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
              <path fill="none" d="M0 0h48v48H0z"/>
            </svg>
            Sign in with Google
          </button>

          <div className="flex items-center gap-3 w-full">
            <div className="flex-1 h-px bg-outline-variant/30" />
            <span className="text-xs text-on-surface-variant/60">or</span>
            <div className="flex-1 h-px bg-outline-variant/30" />
          </div>

          <button
            type="button"
            onClick={enterDemo}
            className="w-full text-center text-sm font-medium text-primary hover:text-primary/80 transition-colors cursor-pointer py-2"
          >
            See Demo
          </button>
        </div>

        <p className="text-[10px] text-on-surface-variant/40 text-center max-w-[240px]">
          By signing in you agree to the{' '}
          <a href="/terms.html" className="underline hover:text-on-surface-variant/60">Terms of Service</a>
          {' '}and{' '}
          <a href="/privacy.html" className="underline hover:text-on-surface-variant/60">Privacy Policy</a>
        </p>
      </div>
      <AppFooter />
    </div>
  );
}
