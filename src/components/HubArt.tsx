'use client';

import React from 'react';

/**
 * Minimal flat vector art for the home hub cards.
 * All colors come from the accent CSS variables (the --cap and --caw ramps) so every
 * illustration follows the active theme accent AND stays readable on both
 * light and dark surfaces. Pure SVG = crisp on any DPI, ~1KB each.
 */

interface ArtProps {
  className?: string;
}

/** Four-point sparkle star used as filler decor in every scene. */
const Sparkle: React.FC<{ x: number; y: number; s?: number; fill?: string; opacity?: number }> = ({
  x,
  y,
  s = 1,
  fill = 'var(--cap-300)',
  opacity = 1
}) => (
  <path
    d={`M${x} ${y - 8 * s} L${x + 2 * s} ${y - 2 * s} L${x + 8 * s} ${y} L${x + 2 * s} ${y + 2 * s} L${x} ${y + 8 * s} L${x - 2 * s} ${y + 2 * s} L${x - 8 * s} ${y} L${x - 2 * s} ${y - 2 * s} Z`}
    fill={fill}
    opacity={opacity}
  />
);

const ArtFrame: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <svg
    viewBox="0 0 320 300"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    focusable="false"
    className={className}
  >
    {children}
  </svg>
);

/** پیش‌خرید و کیک‌استارتر — rocket launch on a dashed orbit */
export const KickstarterArt: React.FC<ArtProps> = ({ className }) => (
  <ArtFrame className={className}>
    <circle cx="150" cy="150" r="128" fill="var(--caw-400)" opacity="0.12" />
    <circle cx="150" cy="150" r="118" stroke="var(--caw-300)" strokeOpacity="0.4" strokeWidth="2" strokeDasharray="5 12" />
    <circle cx="262" cy="216" r="13" fill="var(--caw-500)" opacity="0.45" />
    <g transform="rotate(45 152 140)">
      {/* flame */}
      <path d="M152 196 C138 216 146 232 152 244 C158 232 166 216 152 196 Z" fill="var(--caw-400)" />
      <path d="M152 206 C146 218 150 228 152 236 C154 228 158 218 152 206 Z" fill="#fde68a" />
      {/* body */}
      <rect x="130" y="60" width="44" height="140" rx="22" fill="#ffffff" />
      <path d="M152 60 C132 74 128 92 128 104 L176 104 C176 92 172 74 152 60 Z" fill="var(--caw-300)" />
      <circle cx="152" cy="118" r="13" fill="var(--caw-700)" stroke="#ffffff" strokeWidth="4" />
      {/* fins */}
      <path d="M130 150 C112 158 106 176 104 194 C118 188 130 184 136 182 Z" fill="var(--caw-400)" />
      <path d="M174 150 C192 158 198 176 200 194 C186 188 174 184 168 182 Z" fill="var(--caw-600)" />
    </g>
    <Sparkle x={52} y={62} s={1.2} fill="var(--caw-200)" />
    <Sparkle x={252} y={78} s={0.9} fill="var(--caw-300)" />
    <Sparkle x={222} y={34} s={0.7} fill="var(--caw-200)" opacity={0.8} />
  </ArtFrame>
);

/** فروشگاه — shopping bag with a die peeking out */
export const ShopArt: React.FC<ArtProps> = ({ className }) => (
  <ArtFrame className={className}>
    <circle cx="162" cy="164" r="112" fill="var(--cap-400)" opacity="0.14" />
    {/* die */}
    <g transform="rotate(12 214 92)">
      <rect x="180" y="58" width="66" height="66" rx="16" fill="#ffffff" stroke="var(--cap-300)" strokeWidth="3" />
      <circle cx="197" cy="76" r="6.5" fill="var(--cap-700)" />
      <circle cx="213" cy="91" r="6.5" fill="var(--cap-700)" />
      <circle cx="229" cy="106" r="6.5" fill="var(--cap-700)" />
    </g>
    {/* bag */}
    <path d="M126 118 v-14 a36 36 0 0 1 72 0 v14" stroke="var(--cap-600)" strokeWidth="13" strokeLinecap="round" fill="none" />
    <rect x="92" y="116" width="140" height="132" rx="26" fill="var(--cap-500)" />
    <rect x="107" y="134" width="15" height="96" rx="7.5" fill="#ffffff" opacity="0.28" />
    <Sparkle x={62} y={72} s={1.1} fill="var(--cap-300)" />
    <Sparkle x={258} y={186} s={0.8} fill="var(--cap-200)" opacity={0.9} />
  </ArtFrame>
);

/** موزیک — equalizer bars and a note */
export const MusicArt: React.FC<ArtProps> = ({ className }) => (
  <ArtFrame className={className}>
    <circle cx="160" cy="158" r="112" fill="var(--cap-400)" opacity="0.14" />
    <rect x="64" y="140" width="22" height="72" rx="11" fill="var(--cap-300)" />
    <rect x="98" y="108" width="22" height="104" rx="11" fill="var(--cap-500)" />
    <rect x="132" y="66" width="22" height="146" rx="11" fill="var(--cap-600)" />
    <rect x="166" y="118" width="22" height="94" rx="11" fill="var(--cap-400)" />
    <rect x="200" y="86" width="22" height="126" rx="11" fill="var(--cap-500)" />
    {/* eighth note */}
    <circle cx="244" cy="216" r="15" fill="var(--cap-700)" />
    <rect x="253" y="130" width="9" height="90" rx="4.5" fill="var(--cap-700)" />
    <path d="M262 130 C286 138 292 158 286 174 C282 158 272 150 262 148 Z" fill="var(--cap-600)" />
    <Sparkle x={58} y={92} s={1.1} fill="var(--cap-300)" />
    <Sparkle x={252} y={72} s={0.8} fill="var(--cap-200)" opacity={0.9} />
  </ArtFrame>
);

/** مرجع و دیتابیس — fanned catalog cards with a star */
export const DatabaseArt: React.FC<ArtProps> = ({ className }) => (
  <ArtFrame className={className}>
    <circle cx="160" cy="164" r="112" fill="var(--cap-400)" opacity="0.14" />
    <rect x="72" y="172" width="180" height="46" rx="15" fill="var(--cap-600)" />
    <rect x="60" y="130" width="180" height="46" rx="15" fill="var(--cap-400)" />
    <rect x="88" y="146" width="26" height="9" rx="4.5" fill="#ffffff" opacity="0.55" />
    <rect x="88" y="161" width="52" height="9" rx="4.5" fill="#ffffff" opacity="0.35" />
    <rect x="48" y="88" width="180" height="46" rx="15" fill="#ffffff" stroke="var(--cap-200)" strokeWidth="2" />
    <polygon
      points="92,94 95.5,103.1 105.3,103.7 97.7,109.9 100.2,119.3 92,114 83.8,119.3 86.3,109.9 78.7,103.7 88.5,103.1"
      fill="var(--cap-500)"
    />
    <rect x="122" y="102" width="72" height="8" rx="4" fill="var(--cap-300)" />
    <rect x="122" y="116" width="46" height="8" rx="4" fill="var(--cap-200)" />
    <Sparkle x={252} y={80} s={1.1} fill="var(--cap-300)" />
    <Sparkle x={56} y={236} s={0.8} fill="var(--cap-200)" opacity={0.9} />
  </ArtFrame>
);

/** ناشران و استودیوها — two buildings with windows and a flag */
export const VendorsArt: React.FC<ArtProps> = ({ className }) => (
  <ArtFrame className={className}>
    <circle cx="160" cy="164" r="112" fill="var(--cap-400)" opacity="0.14" />
    <rect x="56" y="238" width="212" height="8" rx="4" fill="var(--cap-500)" opacity="0.5" />
    {/* tall building */}
    <rect x="70" y="92" width="92" height="148" rx="13" fill="var(--cap-600)" />
    <rect x="85" y="106" width="17" height="14" rx="4" fill="#ffffff" opacity="0.9" />
    <rect x="112" y="106" width="17" height="14" rx="4" fill="#ffffff" opacity="0.7" />
    <rect x="139" y="106" width="8" height="14" rx="4" fill="#ffffff" opacity="0.5" />
    <rect x="85" y="136" width="17" height="14" rx="4" fill="#ffffff" opacity="0.7" />
    <rect x="112" y="136" width="17" height="14" rx="4" fill="#ffffff" opacity="0.9" />
    <rect x="139" y="136" width="8" height="14" rx="4" fill="#ffffff" opacity="0.5" />
    <rect x="85" y="166" width="17" height="14" rx="4" fill="#ffffff" opacity="0.5" />
    <rect x="112" y="166" width="17" height="14" rx="4" fill="#ffffff" opacity="0.7" />
    <rect x="112" y="196" width="17" height="14" rx="4" fill="#ffffff" opacity="0.9" />
    {/* door */}
    <rect x="139" y="204" width="17" height="36" rx="6" fill="var(--cap-300)" />
    {/* shorter building */}
    <rect x="172" y="142" width="82" height="98" rx="13" fill="var(--cap-400)" />
    <rect x="187" y="158" width="17" height="14" rx="4" fill="#ffffff" opacity="0.85" />
    <rect x="216" y="158" width="17" height="14" rx="4" fill="#ffffff" opacity="0.65" />
    <rect x="187" y="188" width="17" height="14" rx="4" fill="#ffffff" opacity="0.65" />
    <rect x="216" y="188" width="17" height="14" rx="4" fill="#ffffff" opacity="0.85" />
    <rect x="201" y="216" width="17" height="24" rx="6" fill="var(--cap-200)" />
    {/* flag */}
    <rect x="113" y="60" width="5" height="34" rx="2.5" fill="var(--cap-700)" />
    <path d="M118 60 L146 69 L118 78 Z" fill="var(--cap-300)" />
    <Sparkle x={260} y={92} s={0.9} fill="var(--cap-300)" />
  </ArtFrame>
);
