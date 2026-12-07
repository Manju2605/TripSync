import React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

interface BrandLogoProps {
  href?: string;
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  className?: string;
  wordmarkClassName?: string;
}

const sizeClasses = {
  sm: { icon: 'h-8 w-8', text: 'text-base' },
  md: { icon: 'h-9 w-9', text: 'text-lg' },
  lg: { icon: 'h-11 w-11', text: 'text-2xl' },
} as const;

/**
 * Reusable TripSync brand mark and wordmark rendered across navigation and auth screens.
 */
export function BrandLogo({
  href = '/dashboard',
  size = 'md',
  showWordmark = true,
  className,
  wordmarkClassName,
}: BrandLogoProps) {
  const { icon, text } = sizeClasses[size];

  const content = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.png"
        alt="TripSync logo"
        className={cn(icon, 'shrink-0 object-contain')}
      />
      {showWordmark && (
        <span
          className={cn(
            text,
            'font-bold tracking-tight whitespace-nowrap text-foreground',
            wordmarkClassName
          )}
        >
          Trip<span className="text-sky">Sync</span>
        </span>
      )}
    </>
  );

  if (!href) {
    return <div className={cn('flex items-center gap-2.5', className)}>{content}</div>;
  }

  return (
    <Link href={href} className={cn('flex items-center gap-2.5 overflow-hidden', className)}>
      {content}
    </Link>
  );
}
