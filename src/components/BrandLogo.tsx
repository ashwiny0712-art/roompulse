import React from 'react';

export const BRAND_LOGO_SRC = '/assets/aistudio/Gemini_Generated_Image_05815de2d69b9b60_427dd4be.png';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  sm: 'h-8 w-8 rounded-lg',
  md: 'h-9 w-9 rounded-xl',
  lg: 'h-12 w-12 rounded-2xl',
  xl: 'h-16 w-16 rounded-2xl',
};

export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 'md', className = '' }) => (
  <span
    className={`inline-flex shrink-0 items-center justify-center overflow-hidden bg-white ring-1 ring-slate-200/90 shadow-xs ${SIZE_CLASSES[size]} ${className}`}
  >
    <img
      src={BRAND_LOGO_SRC}
      alt="RoomPulse logo"
      className="h-full w-full scale-[1.8] object-contain"
    />
  </span>
);
