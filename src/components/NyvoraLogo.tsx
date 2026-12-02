import React from 'react';

export const NYVORA_OFFICIAL_LOGO_URL =
  '/assets/aistudio/file_00000000f35081f49c24e8f30329f63d_bd38492f.png';

interface NyvoraLogoProps {
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  showWordmark?: boolean;
  subtitle?: string;
  align?: 'center' | 'left';
  animateSplash?: boolean;
}

const SIZE_MAP = {
  xs: { img: 'w-6 h-6', title: 'text-base', sub: 'text-[10px]' },
  sm: { img: 'w-9 h-9', title: 'text-lg', sub: 'text-[10px]' },
  md: { img: 'w-12 h-12', title: 'text-xl', sub: 'text-[11px]' },
  lg: { img: 'w-20 h-20', title: 'text-2xl', sub: 'text-xs' },
  xl: { img: 'w-28 h-28', title: 'text-3xl', sub: 'text-xs' },
} as const;

export const NyvoraLogo: React.FC<NyvoraLogoProps> = ({
  size = 'md',
  showWordmark = true,
  subtitle,
  align = 'left',
  animateSplash = false,
}) => {
  const dims = SIZE_MAP[size];
  const isCentered = align === 'center';

  return (
    <div
      className={`inline-flex ${
        isCentered ? 'flex-col items-center text-center gap-4' : 'flex-row items-center gap-2.5'
      }`}
    >
      <div
        className={`${dims.img} aspect-square shrink-0 flex items-center justify-center ${
          animateSplash ? 'nyvora-splash-logo' : ''
        }`}
      >
        <img
          src={NYVORA_OFFICIAL_LOGO_URL}
          alt="NyvoraFD53"
          draggable={false}
          decoding="async"
          className="w-full h-full object-contain select-none"
        />
      </div>

      {showWordmark && (
        <div className={isCentered ? 'space-y-1' : 'min-w-0'}>
          <div className={`${dims.title} font-extrabold tracking-tight leading-none whitespace-nowrap`}>
            <span className="text-white">Nyvora</span>
            <span className="text-amber-400">FD53</span>
          </div>
          {subtitle ? (
            <p className={`${dims.sub} text-slate-400 font-medium leading-snug`}>{subtitle}</p>
          ) : null}
        </div>
      )}
    </div>
  );
};
