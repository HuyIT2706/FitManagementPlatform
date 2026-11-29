import React from 'react';
import dynamic from 'next/dynamic';
import LandingNavbar from '../components/landing/LandingNavbar';
import HeroSection from '../components/landing/HeroSection';
import ComparisonSection from '../components/landing/ComparisonSection';
import TestimonialsSection from '../components/landing/TestimonialsSection';
import RoleSwitcher from '../components/landing/RoleSwitcher';
import FaqSection from '../components/landing/FaqSection';
import CtaBanner from '../components/landing/CtaBanner';
import LandingFooter from '../components/landing/LandingFooter';
import RootAuthGate from '../components/landing/RootAuthGate';
import PwaInstallPrompt from '../components/landing/PwaInstallPrompt';

// app/page.tsx is a Next.js Server Component (Next 16 disallows `ssr: false` in RSC);
// dynamic() code-splits InteractiveAiScanner while keeping static landing sections server-rendered.
const InteractiveAiScanner = dynamic(
  () => import('../components/landing/InteractiveAiScanner'),
  {
    loading: () => (
      <section
        id="ai-scanner"
        className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-20 scroll-mt-20 animate-pulse"
      >
        <div className="text-center max-w-2xl mx-auto mb-10 space-y-3 flex flex-col items-center">
          <div className="h-9 w-80 max-w-full rounded-xl bg-zinc-200" />
          <div className="h-4 w-96 max-w-full rounded bg-zinc-100" />
          <div className="h-10 w-64 rounded-full bg-zinc-100 mt-3" />
        </div>
        <div className="rounded-3xl bg-white p-5 sm:p-8 shadow-sm space-y-8 border border-zinc-100">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-36 rounded-2xl bg-zinc-100" />
            ))}
          </div>
          <div className="grid md:grid-cols-12 gap-8 items-start pt-2 border-t border-zinc-100">
            <div className="md:col-span-6 aspect-4/3 rounded-2xl bg-zinc-100" />
            <div className="md:col-span-6 space-y-4">
              <div className="h-20 rounded-2xl bg-zinc-100" />
              <div className="h-14 rounded-2xl bg-zinc-100" />
              <div className="h-14 rounded-2xl bg-zinc-100" />
              <div className="h-14 rounded-2xl bg-zinc-100" />
              <div className="h-12 rounded-full bg-zinc-200" />
            </div>
          </div>
        </div>
      </section>
    ),
  },
);

export default function LandingPage() {
  return (
    <RootAuthGate>
      <div className="min-h-screen bg-white text-zinc-900 selection:bg-zinc-900 selection:text-white font-sans overflow-x-hidden antialiased">
        <LandingNavbar />
        <main>
          <HeroSection />
          <InteractiveAiScanner />
          <ComparisonSection />
          <TestimonialsSection />
          <RoleSwitcher />
          <FaqSection />
          <CtaBanner />
        </main>
        <LandingFooter />
        <PwaInstallPrompt />
      </div>
    </RootAuthGate>
  );
}
