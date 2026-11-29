'use client';

import { Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';

interface AiAnalyzingOverlayProps {
  isAnalyzing: boolean;
  isCompressing: boolean;
}

/**
 * Animated laser scanner line and dark-glass processing badge
 * overlaid on the captured meal preview while compressing or analyzing.
 */
export function AiAnalyzingOverlay({
  isAnalyzing,
  isCompressing,
}: AiAnalyzingOverlayProps) {
  if (!isAnalyzing && !isCompressing) return null;

  return (
    <>
      {isAnalyzing && (
        <motion.div
          initial={{ top: '0%' }}
          animate={{ top: '95%' }}
          transition={{
            repeat: Infinity,
            repeatType: 'reverse',
            duration: 1.8,
            ease: 'easeInOut',
          }}
          className="absolute left-0 right-0 h-1 bg-gradient-to-r from-transparent via-[#82c91e] to-transparent shadow-[0_0_15px_#82c91e] z-10"
        />
      )}

      <div className="absolute inset-0 bg-black/45 backdrop-blur-[2px] flex flex-col items-center justify-center p-4 z-20">
        <div className="px-5 py-3 rounded-2xl bg-black/75 border border-white/20 text-white flex items-center gap-2.5 shadow-2xl">
          <Loader2 size={18} className="animate-spin text-[#82c91e]" />
          <span className="text-xs sm:text-sm font-bold">
            {isCompressing
              ? 'Đang tối ưu ảnh...'
              : 'Đang nhận diện món ăn...'}
          </span>
        </div>
      </div>
    </>
  );
}
