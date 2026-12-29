import React from 'react';

interface BrandLogoProps {
  compact?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({ compact = false }) => (
  <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 select-none">
    <svg
      width={compact ? 26 : 30}
      height={compact ? 26 : 30}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <polygon
        points="20,2.5 35.5,11.2 35.5,28.8 20,37.5 4.5,28.8 4.5,11.2"
        fill="#0E1525"
        stroke="#10F07A"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <path
        d="M11 21H15.5L18 14.5L22 25.5L24.5 19H29"
        stroke="#10F07A"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
    <span
      className={`font-display font-extrabold tracking-tight text-white ${
        compact ? 'text-lg' : 'text-xl'
      }`}
    >
      PUNDIT
    </span>
  </span>
);
