'use client';

import type { ParsedFoodToken } from '../../../utils/smartFoodParser';

interface RecognizedFoodTokensProps {
  tokens: ParsedFoodToken[];
  variant: 'voice' | 'text';
}

/** Renders live parsed food-and-weight chips detected from voice or text input. */
export function RecognizedFoodTokens({
  tokens,
  variant,
}: RecognizedFoodTokensProps) {
  if (tokens.length === 0) return null;

  const isVoice = variant === 'voice';

  return (
    <div
      className={
        isVoice
          ? 'flex flex-wrap gap-1.5 justify-center mb-5 max-w-full'
          : 'flex flex-wrap gap-1.5'
      }
    >
      {tokens.map((t, idx) => (
        <span
          key={idx}
          className={`px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-1${
            isVoice ? ' max-w-full' : ''
          }`}
        >
          <span className={isVoice ? 'truncate' : undefined}>{t.query}</span>
          <span
            className={`text-primary font-black${isVoice ? ' shrink-0' : ''}`}
          >
            ({t.weight}g)
          </span>
        </span>
      ))}
    </div>
  );
}
