'use client';

import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { SyncyMood } from '@/lib/syncy/types';
import { cn } from '@/lib/utils';

interface SyncyAvatarProps {
  size?: number;
  mood?: SyncyMood;
  floating?: boolean;
  className?: string;
}

/**
 * Original 3D-styled cute robot companion illustration with blinking eyes,
 * friendly wave, and reduced-motion accessibility support.
 */
export function SyncyAvatar({
  size = 48,
  mood = 'idle',
  floating = false,
  className,
}: SyncyAvatarProps) {
  const prefersReduced = useReducedMotion();
  const [blinking, setBlinking] = useState(false);

  useEffect(() => {
    if (prefersReduced) return;
    let timeoutId: ReturnType<typeof setTimeout>;
    const interval = setInterval(() => {
      setBlinking(true);
      timeoutId = setTimeout(() => setBlinking(false), 160);
    }, 4200);
    return () => {
      clearInterval(interval);
      clearTimeout(timeoutId);
    };
  }, [prefersReduced]);

  const isWaving = mood === 'waving' || mood === 'celebrating';
  const isThinking = mood === 'thinking';

  return (
    <motion.div
      className={cn('relative inline-flex select-none items-center justify-center', className)}
      style={{ width: size, height: size }}
      animate={
        floating && !prefersReduced
          ? { y: [0, -3.5, 0] }
          : undefined
      }
      transition={
        floating && !prefersReduced
          ? { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }
          : undefined
      }
    >
      <svg
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full drop-shadow-[0_6px_12px_rgba(14,116,144,0.22)]"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="syncyBodyGrad" cx="38%" cy="28%" r="72%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="68%" stopColor="#EEF6FC" />
            <stop offset="100%" stopColor="#CBE3F5" />
          </radialGradient>
          <radialGradient id="syncyHeadGrad" cx="35%" cy="24%" r="76%">
            <stop offset="0%" stopColor="#FFFFFF" />
            <stop offset="72%" stopColor="#EDF5FC" />
            <stop offset="100%" stopColor="#C4DEF3" />
          </radialGradient>
          <linearGradient id="syncyVisorGrad" x1="25" y1="26" x2="95" y2="66" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#122136" />
            <stop offset="55%" stopColor="#08101D" />
            <stop offset="100%" stopColor="#040810" />
          </linearGradient>
          <linearGradient id="syncyTrimGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7DD3FC" />
            <stop offset="100%" stopColor="#2DD4BF" />
          </linearGradient>
          <filter id="syncyEyeGlow" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="2.1" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Ground Shadow */}
        <ellipse cx="60" cy="111" rx="24" ry="4.5" fill="#0F172A" opacity="0.16" />

        {/* Little Antenna */}
        <line x1="60" y1="10" x2="60" y2="19" stroke="#93C5FD" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="60" cy="8.5" r="4.2" fill="url(#syncyTrimGrad)" />
        <circle cx="58.8" cy="7.3" r="1.3" fill="#FFFFFF" opacity="0.85" />

        {/* Cute Feet */}
        <rect x="42" y="99" width="13" height="8" rx="4" fill="#B8D6EE" />
        <rect x="65" y="99" width="13" height="8" rx="4" fill="#B8D6EE" />
        <rect x="43.5" y="100" width="10" height="3.5" rx="1.75" fill="#FFFFFF" opacity="0.7" />
        <rect x="66.5" y="100" width="10" height="3.5" rx="1.75" fill="#FFFFFF" opacity="0.7" />

        {/* Left Friendly Hand */}
        <g>
          <rect x="19" y="70" width="12" height="19" rx="6" transform="rotate(14 25 79)" fill="url(#syncyBodyGrad)" stroke="#CFE4F4" strokeWidth="1" />
          <circle cx="22.5" cy="87" r="4.5" fill="#DCEEFB" />
        </g>

        {/* Right Friendly Waving Hand */}
        <motion.g
          style={{ originX: '88px', originY: '75px' }}
          animate={
            !prefersReduced && isWaving
              ? { rotate: [0, -24, 10, -22, 0] }
              : !prefersReduced
                ? { rotate: [0, -8, 0] }
                : undefined
          }
          transition={
            !prefersReduced && isWaving
              ? { duration: 1.1, repeat: Infinity, repeatDelay: 1.6, ease: 'easeInOut' }
              : { duration: 3.5, repeat: Infinity, ease: 'easeInOut' }
          }
        >
          <rect
            x="89"
            y="60"
            width="11.5"
            height="20"
            rx="5.75"
            transform="rotate(32 94 70)"
            fill="url(#syncyBodyGrad)"
            stroke="#CFE4F4"
            strokeWidth="1"
          />
          <circle cx="99" cy="60" r="4.8" fill="#E0F2FE" stroke="#BAE6FD" strokeWidth="1" />
        </motion.g>

        {/* Rounded Body */}
        <rect
          x="33"
          y="67"
          width="54"
          height="36"
          rx="18"
          fill="url(#syncyBodyGrad)"
          stroke="#D3E7F7"
          strokeWidth="1.2"
        />
        {/* Chest Turquoise Core Badge */}
        <rect x="49" y="79" width="22" height="10" rx="5" fill="#E0F2FE" />
        <circle cx="55.5" cy="84" r="2.2" fill="#22D3EE" />
        <circle cx="64.5" cy="84" r="2.2" fill="#2DD4BF" />

        {/* Ear Side Pods */}
        <rect x="18" y="34" width="8" height="20" rx="4" fill="#93C5FD" />
        <rect x="94" y="34" width="8" height="20" rx="4" fill="#93C5FD" />

        {/* Rounded Head Shell */}
        <rect
          x="23"
          y="17"
          width="74"
          height="54"
          rx="25"
          fill="url(#syncyHeadGrad)"
          stroke="#D3E7F7"
          strokeWidth="1.3"
        />

        {/* Glossy Black Digital Visor */}
        <rect x="29" y="24" width="62" height="40" rx="18" fill="url(#syncyVisorGrad)" />
        {/* Visor Top Glass Reflection */}
        <path
          d="M37 29.5C45 27 75 27 83 29.5"
          stroke="#FFFFFF"
          strokeOpacity="0.22"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* Expressive Turquoise/Cyan Glowing Eyes */}
        <g filter="url(#syncyEyeGlow)">
          {isWaving && !blinking ? (
            <>
              <path
                d="M40 44C42 39.5 48 39.5 50 44"
                stroke="#22D3EE"
                strokeWidth="3.8"
                strokeLinecap="round"
              />
              <path
                d="M70 44C72 39.5 78 39.5 80 44"
                stroke="#2DD4BF"
                strokeWidth="3.8"
                strokeLinecap="round"
              />
            </>
          ) : (
            <>
              <motion.rect
                x="40"
                y="37"
                width="9.5"
                height="13.5"
                rx="4.75"
                fill="#22D3EE"
                animate={{
                  scaleY: blinking ? 0.14 : isThinking ? [1, 0.85, 1] : 1,
                }}
                transition={{ duration: isThinking ? 0.9 : 0.12, repeat: isThinking ? Infinity : 0 }}
                style={{ originX: '44.75px', originY: '43.75px' }}
              />
              <motion.rect
                x="70.5"
                y="37"
                width="9.5"
                height="13.5"
                rx="4.75"
                fill="#2DD4BF"
                animate={{
                  scaleY: blinking ? 0.14 : isThinking ? [1, 0.85, 1] : 1,
                }}
                transition={{ duration: isThinking ? 0.9 : 0.12, repeat: isThinking ? Infinity : 0 }}
                style={{ originX: '75.25px', originY: '43.75px' }}
              />
              {!blinking && (
                <>
                  <circle cx="43.2" cy="40.5" r="1.8" fill="#E0F2FE" />
                  <circle cx="73.7" cy="40.5" r="1.8" fill="#E0F2FE" />
                </>
              )}
            </>
          )}

          {/* Friendly Subtle Smile Arc */}
          <path
            d="M53.5 53.5C56.8 56.3 63.2 56.3 66.5 53.5"
            stroke="#5EEAD4"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.92"
          />
        </g>
      </svg>
    </motion.div>
  );
}
