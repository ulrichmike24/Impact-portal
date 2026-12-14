import React, { useEffect, useState } from 'react';
import { getInitials, sanitizeImageUrl } from '../../utils/helpers';

interface SafeImageProps {
  src?: string;
  alt: string;
  fallbackText?: string;
  className?: string;
  variant?: 'avatar' | 'cover';
  loading?: 'lazy' | 'eager';
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  fallbackText = 'Impact Connect',
  className = '',
  variant = 'cover',
  loading = 'lazy',
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const safeSrc = sanitizeImageUrl(src);

  if (!safeSrc || failed) {
    if (variant === 'avatar') {
      return (
        <div
          className={`flex items-center justify-center bg-[#142B4A] text-white font-display font-semibold tracking-tight select-none ${className}`}
          aria-label={alt}
        >
          {getInitials(fallbackText)}
        </div>
      );
    }
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#142B4A] via-[#1c3961] to-[#2563EB]/80 text-white p-4 select-none ${className}`}
        aria-label={alt}
      >
        <span className="font-display font-semibold text-sm text-center opacity-90 line-clamp-2">
          {fallbackText}
        </span>
      </div>
    );
  }

  return (
    <img
      src={safeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
      loading={loading}
    />
  );
};
