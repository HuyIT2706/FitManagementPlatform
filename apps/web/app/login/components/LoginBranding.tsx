"use client";

import Image from "next/image";

/** NutriCore brand logo and tagline section on the login/register screen. */
export function LoginBranding() {
  return (
    <section className="flex flex-col items-center text-center space-y-3">
      <div className="w-16 h-16 rounded-2xl bg-surface-container-high border border-primary p-2 shadow-[0_0_24px_rgba(78,222,163,0.15)] relative overflow-hidden flex items-center justify-center">
        <Image
          alt="NutriCore Logo"
          className="w-full h-full object-cover rounded-xl"
          src="/logoApp.jpg"
          width={192}
          height={192}
        />
      </div>
      <div className="space-y-1">
        <h1 className="text-2xl font-bold font-heading text-on-surface">
          NutriCore
        </h1>
        <p className="text-xs text-on-surface-variant px-4">
          Nền tảng quản lý tập luyện & dinh dưỡng thông minh dành cho Học viên
          và PT.
        </p>
      </div>
    </section>
  );
}
