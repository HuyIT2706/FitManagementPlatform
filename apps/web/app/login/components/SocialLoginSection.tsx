"use client";

interface SocialLoginSectionProps {
  loading: boolean;
  onGoogleClick: () => void;
}

/** Divider and Google OAuth sign-in button below the credentials form. */
export function SocialLoginSection({
  loading,
  onGoogleClick,
}: SocialLoginSectionProps) {
  return (
    <>
      {/* Divider HOẶC */}
      <div className="flex items-center w-full pt-1">
        <div className="flex-1 h-px bg-outline-variant/40"></div>
        <span className="px-4 text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
          hoặc
        </span>
        <div className="flex-1 h-px bg-outline-variant/40"></div>
      </div>

      {/* Google Login Button below form */}
      <button
        type="button"
        suppressHydrationWarning
        onClick={onGoogleClick}
        disabled={loading}
        className="w-full h-11 rounded-full bg-surface-container/80 backdrop-blur-md border border-outline-variant flex items-center justify-center space-x-3 hover:bg-surface-variant transition-colors active:scale-95 disabled:opacity-50 cursor-pointer text-xs"
      >
        <svg fill="none" height="18" viewBox="0 0 24 24" width="18">
          <path
            d="M22.56 12.25C22.56 11.47 22.49 10.72 22.36 10H12V14.26H17.92C17.67 15.63 16.89 16.81 15.74 17.58V20.35H19.31C21.4 18.42 22.56 15.6 22.56 12.25Z"
            fill="#4285F4"
          ></path>
          <path
            d="M12 23C14.97 23 17.46 22.02 19.31 20.35L15.74 17.58C14.74 18.25 13.48 18.66 12 18.66C9.13001 18.66 6.70001 16.72 5.84001 14.12H2.15002V16.99C3.97002 20.61 7.74001 23 12 23Z"
            fill="#34A853"
          ></path>
          <path
            d="M5.84 14.12C5.62 13.46 5.5 12.75 5.5 12C5.5 11.25 5.62 10.54 5.84 9.88V7.01H2.15C1.4 8.52 1 10.21 1 12C1 13.79 1.4 15.48 2.15 16.99L5.84 14.12Z"
            fill="#FBBC05"
          ></path>
          <path
            d="M12 5.34C13.62 5.34 15.06 5.89 16.2 6.98L19.39 3.79C17.45 1.99 14.96 1 12 1C7.74001 1 3.97002 3.39 2.15002 7.01L5.84001 9.88C6.70001 7.28 9.13001 5.34 12 5.34Z"
            fill="#EA4335"
          ></path>
        </svg>
        <span className="text-xs font-semibold text-on-surface">
          Tiếp tục với Google
        </span>
      </button>
    </>
  );
}
