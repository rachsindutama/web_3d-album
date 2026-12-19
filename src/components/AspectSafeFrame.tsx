import React from 'react';
import { AspectRatioMode, PromoOverlayConfig } from '../types';

interface AspectSafeFrameProps {
  aspectRatio: AspectRatioMode;
  promoOverlay: PromoOverlayConfig;
  hudCollapsed: boolean;
}

export const AspectSafeFrame: React.FC<AspectSafeFrameProps> = ({
  aspectRatio,
  promoOverlay,
  hudCollapsed,
}) => {
  const isConstrained = aspectRatio !== 'free';

  // Compute safe-frame dimensions that gracefully fit inside the viewport
  const frameStyle: React.CSSProperties =
    aspectRatio === '9:16'
      ? {
          aspectRatio: '9 / 16',
          height: hudCollapsed ? '86vh' : '74vh',
          maxWidth: '92vw',
        }
      : aspectRatio === '16:9'
        ? {
            aspectRatio: '16 / 9',
            width: 'min(86vw, 1140px)',
            maxHeight: hudCollapsed ? '84vh' : '72vh',
          }
        : {};

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center overflow-hidden">
      {isConstrained ? (
        <div
          style={frameStyle}
          className="relative flex flex-col justify-end border border-[#E5C158]/35 shadow-[0_0_0_9999px_rgba(7,6,6,0.72)] transition-all duration-300"
        >
          {/* Crisp viewfinder corner brackets */}
          <span className="absolute -top-px -left-px h-4 w-4 border-t-2 border-l-2 border-[#E5C158]" />
          <span className="absolute -top-px -right-px h-4 w-4 border-t-2 border-r-2 border-[#E5C158]" />
          <span className="absolute -bottom-px -left-px h-4 w-4 border-b-2 border-l-2 border-[#E5C158]" />
          <span className="absolute -bottom-px -right-px h-4 w-4 border-b-2 border-r-2 border-[#E5C158]" />

          {/* Clean top frame ratio indicator (unboxed metadata typography) */}
          <div className="absolute top-3 left-4 flex items-center gap-2 font-mono text-[11px] tracking-wider text-[#F5F1EA]/75 tabular-nums">
            <span>{aspectRatio}</span>
            <span aria-hidden="true">·</span>
            <span>{aspectRatio === '9:16' ? 'Reels & TikTok' : 'YouTube & Web'}</span>
          </div>

          {promoOverlay.enabled && (
            <div className="bg-gradient-to-t from-[#0B0A09]/90 via-[#0B0A09]/55 to-transparent px-6 pt-16 pb-7 text-center">
              {promoOverlay.brandName.trim() && (
                <h2 className="font-serif text-2xl font-medium tracking-wide text-[#F7F2E8] md:text-3xl [text-wrap:balance]">
                  {promoOverlay.brandName}
                </h2>
              )}
              {promoOverlay.tagline.trim() && (
                <p className="mt-1.5 text-xs tracking-wide text-[#DDD4C6]/85 md:text-sm">
                  {promoOverlay.tagline}
                </p>
              )}
              {promoOverlay.ctaText.trim() && (
                <p className="mt-2.5 text-xs font-medium tracking-wider text-[#E5C158]">
                  {promoOverlay.ctaText}
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        promoOverlay.enabled && (
          <div
            className={`absolute inset-x-0 text-center transition-all duration-300 ${
              hudCollapsed ? 'bottom-12' : 'bottom-44 md:bottom-40'
            }`}
          >
            <div className="mx-auto max-w-xl px-6">
              {promoOverlay.brandName.trim() && (
                <h2 className="font-serif text-2xl font-medium tracking-wide text-[#F7F2E8] drop-shadow-[0_2px_12px_rgba(0,0,0,0.8)] md:text-3xl [text-wrap:balance]">
                  {promoOverlay.brandName}
                </h2>
              )}
              {promoOverlay.tagline.trim() && (
                <p className="mt-1 text-xs tracking-wide text-[#E5DDD0]/85 drop-shadow-[0_1px_8px_rgba(0,0,0,0.8)] md:text-sm">
                  {promoOverlay.tagline}
                </p>
              )}
              {promoOverlay.ctaText.trim() && (
                <p className="mt-2 text-xs font-medium tracking-wider text-[#E5C158] drop-shadow-[0_1px_8px_rgba(0,0,0,0.9)]">
                  {promoOverlay.ctaText}
                </p>
              )}
            </div>
          </div>
        )
      )}
    </div>
  );
};
