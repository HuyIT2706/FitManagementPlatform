"use client";

import { Loader2 } from "lucide-react";

interface MobileAuthRedirectScreenProps {
  redirectUrl: string;
}

/**
 * Fallback interstitial screen shown on mobile browsers while returning
 * an OAuth token back into the native Capacitor app via deep link.
 */
export function MobileAuthRedirectScreen({
  redirectUrl,
}: MobileAuthRedirectScreenProps) {
  return (
    <div className="bg-background text-on-background min-h-screen flex flex-col justify-center items-center px-6">
      <div className="max-w-sm w-full bg-surface-container-high border border-outline-variant rounded-3xl p-6 text-center space-y-4 shadow-xl">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-primary/20 text-primary flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin" />
        </div>
        <h2 className="text-xl font-bold text-on-surface">
          Đang kết nối lại ứng dụng...
        </h2>
        <p className="text-xs text-on-surface-variant">
          Đăng nhập thành công! Hệ thống đang chuyển hướng về ứng dụng NutriCore
          trên điện thoại của bạn.
        </p>
        <a
          href={redirectUrl}
          className="inline-block w-full py-3 px-4 bg-primary text-on-primary font-semibold rounded-xl text-sm shadow-md active:scale-95 transition-transform"
        >
          Mở ứng dụng NutriCore
        </a>
      </div>
    </div>
  );
}
