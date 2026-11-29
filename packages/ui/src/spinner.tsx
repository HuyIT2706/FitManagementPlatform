import type { HTMLAttributes } from 'react';
import { joinClasses } from './utils';

export type SpinnerSize = 'sm' | 'md' | 'lg';

export interface SpinnerProps extends HTMLAttributes<HTMLDivElement> {
  /** Diameter preset for the spinner ring. Defaults to `'md'`. */
  size?: SpinnerSize;
  /** Tailwind border color class for the spinning ring. Defaults to `'border-primary'`. */
  toneClassName?: string;
}

export interface ModalLoadingOverlayProps extends HTMLAttributes<HTMLDivElement> {
  /** Tailwind z-index utility class to layer above page overlays. Defaults to `'z-[70]'`. */
  zIndexClassName?: string;
  /** Tailwind border color class passed to the centered spinner. Defaults to `'border-primary'`. */
  spinnerClassName?: string;
  /** Tailwind backdrop background and blur classes. Defaults to `'bg-black/50 backdrop-blur-xs'`. */
  backdropClassName?: string;
}

const SPINNER_SIZE_CLASSES: Record<SpinnerSize, string> = {
  sm: 'w-4 h-4 border-2',
  md: 'w-8 h-8 border-2',
  lg: 'w-12 h-12 border-2',
};

/**
 * Lightweight circular Tailwind loading spinner.
 */
export function Spinner({
  size = 'md',
  toneClassName = 'border-primary',
  className,
  ...rest
}: SpinnerProps) {
  return (
    <div
      className={joinClasses(
        SPINNER_SIZE_CLASSES[size],
        'rounded-full',
        toneClassName,
        'border-t-transparent animate-spin',
        className,
      )}
      {...rest}
    />
  );
}

/**
 * Full-screen centered loading backdrop used as a fallback for lazy-loaded modals.
 */
export function ModalLoadingOverlay({
  zIndexClassName = 'z-[70]',
  spinnerClassName = 'border-primary',
  backdropClassName = 'bg-black/50 backdrop-blur-xs',
  className,
  role = 'status',
  'aria-label': ariaLabel = 'Loading',
  ...rest
}: ModalLoadingOverlayProps) {
  return (
    <div
      role={role}
      aria-label={ariaLabel}
      className={joinClasses(
        'fixed inset-0',
        zIndexClassName,
        'flex items-center justify-center',
        backdropClassName,
        className,
      )}
      {...rest}
    >
      <Spinner size="md" toneClassName={spinnerClassName} aria-hidden="true" />
    </div>
  );
}
