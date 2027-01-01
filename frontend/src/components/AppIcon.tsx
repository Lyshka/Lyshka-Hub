import { useId, type ReactNode } from 'react';

type AppIconProps = {
  slug: string;
  className?: string;
};

/**
 * Иконки приложений рисуются белым (currentColor) поверх градиентной плитки.
 * Детали делаются вырезами через <mask>: сквозь них просвечивает градиент,
 * поэтому глиф выглядит «вырезанным» из стекла, как у системных иконок iOS.
 */
function Glyph({
  className,
  shapes,
  cutouts,
  extra,
}: {
  className: string;
  shapes: ReactNode;
  cutouts?: ReactNode;
  extra?: ReactNode;
}) {
  const raw = useId();
  const id = `ai${raw.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden>
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
          <g fill="#fff" stroke="none">
            {shapes}
          </g>
          <g fill="#000" stroke="#000">
            {cutouts}
          </g>
        </mask>
      </defs>
      {extra}
      <rect width="48" height="48" fill="currentColor" mask={`url(#${id})`} />
    </svg>
  );
}

function MedsIcon({ className }: { className: string }) {
  return (
    <Glyph
      className={className}
      extra={
        <path
          d="M11 6.5c.4 2.4 1.6 3.6 4 4-2.4.4-3.6 1.6-4 4-.4-2.4-1.6-3.6-4-4 2.4-.4 3.6-1.6 4-4Z"
          fill="currentColor"
          opacity="0.75"
        />
      }
      shapes={
        <>
          <g transform="rotate(-45 22 26)">
            <path d="M21.2 18H13a8 8 0 0 0 0 16h8.2Z" />
            <path d="M22.8 18H31a8 8 0 0 1 0 16h-8.2Z" opacity="0.55" />
          </g>
          <circle cx="36.5" cy="36.5" r="6.5" opacity="0.6" />
        </>
      }
      cutouts={
        <>
          <g transform="rotate(-45 22 26)">
            <path d="M11 22h5.5" strokeWidth="2.2" strokeLinecap="round" fill="none" />
          </g>
          <path d="M32.6 40.4 40.4 32.6" strokeWidth="1.8" strokeLinecap="round" />
        </>
      }
    />
  );
}

function CatsIcon({ className }: { className: string }) {
  return (
    <Glyph
      className={className}
      extra={
        <path
          d="M3.5 27.5 11 28.6M4 33l7.4-2"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity="0.7"
        />
      }
      shapes={
        <>
          <path d="M10.5 24.5c0-3.3.8-6.3 2.2-8.8l-1.5-8c-.2-1.3 1.1-2.2 2.2-1.5l7.4 5a15.6 15.6 0 0 1 6.4 0l7.4-5c1.1-.7 2.4.2 2.2 1.5l-1.5 8c1.4 2.5 2.2 5.5 2.2 8.8 0 9-6.4 15-13.5 15s-13.5-6-13.5-15Z" />
          <path
            d="M37.5 28.6 44.5 27.5M37.1 31l7.4 2"
            stroke="#fff"
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
            opacity="0.7"
          />
        </>
      }
      cutouts={
        <>
          <ellipse cx="18.6" cy="24.6" rx="2.3" ry="3" stroke="none" />
          <ellipse cx="29.4" cy="24.6" rx="2.3" ry="3" stroke="none" />
          <path d="M22.2 29.6h3.6L24 31.8Z" strokeWidth="1" strokeLinejoin="round" />
          <path
            d="M24 31.8c-.6 1.6-2 2.3-3.4 1.8M24 31.8c.6 1.6 2 2.3 3.4 1.8"
            strokeWidth="1.5"
            strokeLinecap="round"
            fill="none"
          />
          <path d="M14.3 10.8 15 15l3-1.8Z" stroke="none" opacity="0.6" />
          <path d="M33.7 10.8 33 15l-3-1.8Z" stroke="none" opacity="0.6" />
        </>
      }
    />
  );
}

function GamesIcon({ className }: { className: string }) {
  return (
    <Glyph
      className={className}
      shapes={
        <path d="M15.5 13h17c5.2 0 8.6 3.6 9.6 8.6l1.9 9.6c.7 3.8-1.9 7-5.4 7-2 0-3.7-1-4.8-2.7L31.6 32H16.4l-2.2 3.5c-1.1 1.7-2.8 2.7-4.8 2.7-3.5 0-6.1-3.2-5.4-7l1.9-9.6c1-5 4.4-8.6 9.6-8.6Z" />
      }
      cutouts={
        <>
          <path
            d="M15.5 18.6v7.8M11.6 22.5h7.8"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="33.4" cy="19.6" r="2.1" stroke="none" />
          <circle cx="29.2" cy="24.2" r="2.1" stroke="none" />
          <circle cx="37.4" cy="24.2" r="2.1" stroke="none" opacity="0.55" />
          <path d="M22 18.2h4" strokeWidth="1.8" strokeLinecap="round" opacity="0.55" />
        </>
      }
    />
  );
}

function RatesIcon({ className }: { className: string }) {
  return (
    <Glyph
      className={className}
      shapes={
        <>
          <path d="M6 39V31.5l8.2-8.3 6.6 4.6 9.4-11.3L37 21v18Z" opacity="0.38" />
          <path
            d="M6 31.5l8.2-8.3 6.6 4.6 9.4-11.3"
            stroke="#fff"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <circle cx="35" cy="14" r="9" />
        </>
      }
      cutouts={
        <>
          <path
            d="M35 9v10M32.2 11.6c0-1.2 1.1-1.9 2.8-1.9s2.8.8 2.8 2-1 1.8-2.8 2.1-2.8 1-2.8 2.2 1.1 2 2.8 2 2.8-.7 2.8-1.9"
            strokeWidth="1.9"
            strokeLinecap="round"
            fill="none"
          />
        </>
      }
    />
  );
}

function AdminIcon({ className }: { className: string }) {
  return (
    <Glyph
      className={className}
      shapes={
        <path
          d="M24 6 38.5 11.6v10.6c0 9.4-6 16.8-14.5 19.8C15.5 39 9.5 31.6 9.5 22.2V11.6Z"
          stroke="#fff"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      }
      cutouts={
        <>
          <circle cx="24" cy="19.5" r="4.6" stroke="none" />
          <path d="M15.8 32.4c1.4-4.2 4.5-6.6 8.2-6.6s6.8 2.4 8.2 6.6Z" stroke="none" />
        </>
      }
    />
  );
}

function GiftsIcon({ className }: { className: string }) {
  return (
    <Glyph
      className={className}
      extra={
        <>
          <path
            d="M24 15.6c-2.2-5-5.4-8.2-8.6-8.2-2.4 0-3.6 1.8-3.2 3.7.6 2.7 4.6 4.5 11.8 4.5Z"
            fill="currentColor"
            opacity="0.8"
          />
          <path
            d="M24 15.6c2.2-5 5.4-8.2 8.6-8.2 2.4 0 3.6 1.8 3.2 3.7-.6 2.7-4.6 4.5-11.8 4.5Z"
            fill="currentColor"
            opacity="0.8"
          />
        </>
      }
      shapes={
        <>
          <rect x="6.5" y="15.5" width="35" height="8.5" rx="2.8" />
          <rect x="9.5" y="25.5" width="29" height="16" rx="2.8" opacity="0.8" />
        </>
      }
      cutouts={
        <>
          <rect x="22" y="15" width="4" height="27" rx="0.6" stroke="none" />
        </>
      }
    />
  );
}

function DebtsIcon({ className }: { className: string }) {
  return (
    <Glyph
      className={className}
      shapes={
        <>
          <circle cx="27" cy="14.5" r="10" />
          <path
            d="M15 29.5h8.5c2 0 3.4 1.2 3.4 2.9s-1.4 2.9-3.4 2.9H20h8.2l8.6-5.6c1.7-1.1 3.7-.7 4.6.7.9 1.4.5 3.2-1.1 4.3l-9 6.1c-1.1.8-2.4 1.2-3.8 1.2H15Z"
            opacity="0.85"
          />
          <rect x="5.5" y="27.5" width="7.5" height="16" rx="2.6" opacity="0.6" />
        </>
      }
      cutouts={
        <>
          <path
            d="M22.4 12.2h8.4M28.4 9.4l2.8 2.8-2.8 2.8"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
          <path
            d="M31.6 18H23.2"
            strokeWidth="2"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M19.5 35.3h5"
            strokeWidth="1.6"
            strokeLinecap="round"
            fill="none"
          />
        </>
      }
    />
  );
}

function ShoppingIcon({ className }: { className: string }) {
  return (
    <Glyph
      className={className}
      extra={
        <path
          d="M16.5 20v-5.5a7.5 7.5 0 0 1 15 0V20"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.7"
        />
      }
      shapes={
        <path d="M12.6 16h22.8a3 3 0 0 1 3 2.7l1.9 18.4a4.4 4.4 0 0 1-4.4 4.9H12.1a4.4 4.4 0 0 1-4.4-4.9l1.9-18.4a3 3 0 0 1 3-2.7Z" />
      }
      cutouts={
        <path
          d="m17.4 29.4 4.6 4.6 8.8-9.2"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      }
    />
  );
}

function FallbackIcon({ className }: { className: string }) {
  return (
    <Glyph
      className={className}
      shapes={<rect x="9" y="9" width="30" height="30" rx="9" />}
      cutouts={
        <path d="M18 24h12M24 18v12" strokeWidth="3" strokeLinecap="round" fill="none" />
      }
    />
  );
}

export function AppIcon({ slug, className = 'h-[56%] w-[56%]' }: AppIconProps) {
  switch (slug) {
    case 'meds':
      return <MedsIcon className={className} />;
    case 'cats':
      return <CatsIcon className={className} />;
    case 'games':
      return <GamesIcon className={className} />;
    case 'rates':
      return <RatesIcon className={className} />;
    case 'admin':
      return <AdminIcon className={className} />;
    case 'gifts':
      return <GiftsIcon className={className} />;
    case 'debts':
      return <DebtsIcon className={className} />;
    case 'shopping':
      return <ShoppingIcon className={className} />;
    default:
      return <FallbackIcon className={className} />;
  }
}

const ACCENTS: Record<string, { from: string; to: string; glow: string }> = {
  meds: { from: '#2dd4bf', to: '#0f766e', glow: 'rgba(13, 148, 136, 0.45)' },
  cats: { from: '#fdba74', to: '#ea580c', glow: 'rgba(234, 88, 12, 0.42)' },
  games: { from: '#60a5fa', to: '#1e3a8a', glow: 'rgba(30, 58, 138, 0.45)' },
  rates: { from: '#38bdf8', to: '#0369a1', glow: 'rgba(3, 105, 161, 0.42)' },
  admin: { from: '#a78bfa', to: '#4c1d95', glow: 'rgba(91, 33, 182, 0.42)' },
  gifts: { from: '#fb7185', to: '#be123c', glow: 'rgba(225, 29, 72, 0.42)' },
  debts: { from: '#4ade80', to: '#15803d', glow: 'rgba(21, 128, 61, 0.42)' },
  shopping: { from: '#e879f9', to: '#a21caf', glow: 'rgba(192, 38, 211, 0.42)' },
};

export function appAccent(slug: string, fallback: string) {
  return ACCENTS[slug] ?? { from: fallback, to: fallback, glow: 'rgba(0,0,0,0.2)' };
}

export function AppIconTile({
  slug,
  color = '#0f766e',
  size = 52,
}: {
  slug: string;
  color?: string;
  size?: number;
}) {
  const accent = appAccent(slug, color);
  const radius = Math.round(size * 0.32);
  return (
    <span
      className="relative flex shrink-0 items-center justify-center text-white"
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        background: `linear-gradient(145deg, ${accent.from} 0%, ${accent.to} 100%)`,
        boxShadow: `0 10px 22px -6px ${accent.glow}, inset 0 1px 0 rgba(255,255,255,0.35)`,
      }}
    >
      <span
        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-white/25 to-transparent"
        style={{ borderRadius: radius }}
      />
      <AppIcon slug={slug} className="relative h-[62%] w-[62%]" />
    </span>
  );
}
