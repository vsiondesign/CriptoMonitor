import type { CoinSymbol } from '../types/crypto.ts';

interface CoinEmblemProps {
  symbol: CoinSymbol;
  active?: boolean;
  colored?: boolean;
}

const KNOWN_SYMBOLS = new Set(['BTC', 'LTC', 'ETH', 'NEO', 'SOL', 'ADA', 'QTUM', 'XTZ', 'DOT']);
const FALLBACK_PALETTE = [
  '#3B82F6',
  '#84A93C',
  '#0EA5E9',
  '#D97706',
  '#8B5CF6',
  '#EC4899',
  '#14B8A6',
  '#6366F1',
];

function getFallbackColor(symbol: string): string {
  let hash = 0;
  for (let i = 0; i < symbol.length; i++) {
    hash = (hash * 31 + symbol.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_PALETTE[hash % FALLBACK_PALETTE.length];
}

export function CoinEmblem({
  symbol,
  active = false,
  colored = false,
}: CoinEmblemProps) {
  if (colored) {
    const isKnown = KNOWN_SYMBOLS.has(symbol);
    const badgeColor = isKnown ? undefined : getFallbackColor(symbol);
    const label = symbol.slice(0, 2);

    return (
      <span
        className="inline-flex h-5 w-5 shrink-0 items-center justify-center"
        aria-hidden="true"
      >
        {symbol === 'BTC' && (
          <svg viewBox="0 0 24 24" className="h-5 w-5">
            <circle cx="12" cy="12" r="11" fill="#F7931A" />
            <path
              d="M15.4 10.6c.2-1.4-.9-2.2-2.3-2.7l.5-1.9-1.1-.3-.5 1.8-.9-.2.5-1.8-1.1-.3-.5 1.9-2.3-.6-.3 1.2s.8.2.8.2c.5.1.5.4.5.7l-.5 2.1-.8 3.2c-.1.2-.3.5-.8.4 0 0-.8-.2-.8-.2l-.5 1.3 2.2.5-.5 1.9 1.1.3.5-1.9.9.2-.5 1.9 1.1.3.5-1.9c1.9.4 3.4.2 4-1.5.5-1.4 0-2.2-1-2.7.7-.2 1.3-.7 1.4-1.7Zm-2.5 3.6c-.4 1.4-2.8.7-3.6.5l.6-2.6c.8.2 3.3.6 3 2.1Zm.4-3.6c-.3 1.3-2.3.6-3 .5l.6-2.3c.7.2 2.8.5 2.4 1.8Z"
              fill="#FFFFFF"
            />
          </svg>
        )}
        {symbol === 'LTC' && (
          <svg viewBox="0 0 24 24" className="h-5 w-5">
            <circle cx="12" cy="12" r="11" fill="#345D9D" />
            <path
              d="M10.4 6.5h2.4l-1.1 4.1 1.6-.6-.4 1.5-1.6.6-.9 3.4h4.8l-.5 2H7.6l1.2-4.7-1.3.5.4-1.5 1.3-.5 1.2-4.8Z"
              fill="#FFFFFF"
            />
          </svg>
        )}
        {symbol === 'ETH' && (
          <svg viewBox="0 0 24 24" className="h-5 w-5">
            <circle cx="12" cy="12" r="11" fill="#627EEA" />
            <path d="M12 4.5v5.6l4.7 2.1L12 4.5Z" fill="#FFFFFF" fillOpacity="0.82" />
            <path d="M12 4.5 7.3 12.2 12 10.1V4.5Z" fill="#FFFFFF" />
            <path d="M12 15.8v3.7l4.7-6.5-4.7 2.8Z" fill="#FFFFFF" fillOpacity="0.82" />
            <path d="M12 19.5v-3.7l-4.7-2.8 4.7 6.5Z" fill="#FFFFFF" />
            <path d="m12 14.9 4.7-2.7L12 10.1v4.8Z" fill="#FFFFFF" fillOpacity="0.65" />
            <path d="m7.3 12.2 4.7 2.7v-4.8l-4.7 2.1Z" fill="#FFFFFF" fillOpacity="0.9" />
          </svg>
        )}
        {symbol === 'NEO' && (
          <svg viewBox="0 0 24 24" className="h-5 w-5">
            <circle cx="12" cy="12" r="11" fill="#00E599" />
            <path d="M7.2 8.2 13 5.5l4.4 2-5.7 2.7v7.6l-4.5-2.1V8.2Z" fill="#07211B" />
            <path d="M17.4 7.8v7.6l-3.8-1.8V9.6l3.8-1.8Z" fill="#07211B" fillOpacity="0.75" />
          </svg>
        )}
        {symbol === 'SOL' && (
          <svg viewBox="0 0 24 24" className="h-5 w-5">
            <defs>
              <linearGradient id="sol-brand-grad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#9945FF" />
                <stop offset="50%" stopColor="#3B82F6" />
                <stop offset="100%" stopColor="#14F195" />
              </linearGradient>
            </defs>
            <circle cx="12" cy="12" r="11" fill="url(#sol-brand-grad)" />
            <path d="M7.5 8.8h7.7l1.3-1.5H8.8L7.5 8.8Z" fill="#FFFFFF" />
            <path d="M16.5 11.2H8.8l-1.3 1.5h7.7l1.3-1.5Z" fill="#FFFFFF" />
            <path d="M7.5 16.7h7.7l1.3-1.5H8.8l-1.3 1.5Z" fill="#FFFFFF" />
          </svg>
        )}
        {symbol === 'ADA' && (
          <svg viewBox="0 0 24 24" className="h-5 w-5">
            <circle cx="12" cy="12" r="11" fill="#0033AD" />
            <circle cx="12" cy="12" r="1.9" fill="#FFFFFF" />
            <circle cx="12" cy="6.6" r="1" fill="#FFFFFF" />
            <circle cx="12" cy="17.4" r="1" fill="#FFFFFF" />
            <circle cx="7.3" cy="9.3" r="1" fill="#FFFFFF" />
            <circle cx="16.7" cy="9.3" r="1" fill="#FFFFFF" />
            <circle cx="7.3" cy="14.7" r="1" fill="#FFFFFF" />
            <circle cx="16.7" cy="14.7" r="1" fill="#FFFFFF" />
          </svg>
        )}
        {symbol === 'QTUM' && (
          <svg viewBox="0 0 24 24" className="h-5 w-5">
            <circle cx="12" cy="12" r="11" fill="#2E9AD0" />
            <circle cx="11.5" cy="11.5" r="5.2" fill="none" stroke="#FFFFFF" strokeWidth="1.8" />
            <polygon points="11.5,8.6 14,11.5 11.5,14.4 9,11.5" fill="#FFFFFF" />
            <path d="M14.6 14.6L17.4 17.4" stroke="#FFFFFF" strokeWidth="1.9" strokeLinecap="round" />
          </svg>
        )}
        {symbol === 'DOT' && (
          <svg viewBox="0 0 24 24" className="h-5 w-5">
            <circle cx="12" cy="12" r="11" fill="#E6007A" />
            <ellipse cx="12" cy="6.4" rx="2.1" ry="1.4" fill="#FFFFFF" />
            <ellipse cx="12" cy="17.6" rx="2.1" ry="1.4" fill="#FFFFFF" />
            <ellipse cx="7.1" cy="9.2" rx="1.4" ry="2.1" transform="rotate(-60 7.1 9.2)" fill="#FFFFFF" />
            <ellipse cx="16.9" cy="14.8" rx="1.4" ry="2.1" transform="rotate(-60 16.9 14.8)" fill="#FFFFFF" />
            <ellipse cx="7.1" cy="14.8" rx="1.4" ry="2.1" transform="rotate(60 7.1 14.8)" fill="#FFFFFF" />
            <ellipse cx="16.9" cy="9.2" rx="1.4" ry="2.1" transform="rotate(60 16.9 9.2)" fill="#FFFFFF" />
          </svg>
        )}
        {symbol === 'XTZ' && (
          <svg viewBox="0 0 24 24" className="h-5 w-5">
            <circle cx="12" cy="12" r="11" fill="#2C7DF7" />
            <path
              d="M9.4 6.5v8.2a2.2 2.2 0 0 0 2.2 2.2h.4M7.5 9.4h4.5M12.2 10.6h3.8l-3.4 4.2h3.4a1.9 1.9 0 0 1-1.9 2.4c-.9 0-1.6-.4-1.9-1"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        )}
        {!isKnown && (
          <svg viewBox="0 0 24 24" className="h-5 w-5">
            <circle cx="12" cy="12" r="11" fill={badgeColor} />
            <text
              x="12"
              y="12.5"
              textAnchor="middle"
              dominantBaseline="central"
              fill="#FFFFFF"
              fontSize={label.length > 1 ? 9.5 : 11}
              fontWeight={700}
              className="font-mono-tabular"
            >
              {label}
            </text>
          </svg>
        )}
      </span>
    );
  }

  const stroke = active ? '#60A5FA' : '#A1A1AA';
  const containerClass = active
    ? 'border-[#3B82F6]/50 bg-[#3B82F6]/10'
    : 'border-[#27272A] bg-[#141417]';

  return (
    <div
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors duration-150 ${containerClass}`}
      aria-hidden="true"
    >
      {symbol === 'BTC' && (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9 6h4.5a3 3 0 0 1 0 6H9V6Z" />
          <path d="M9 12h5a3 3 0 0 1 0 6H9v-6Z" />
          <path d="M10.5 4v2M13.5 4v2M10.5 18v2M13.5 18v2M7.5 6H9M7.5 18H9" />
        </svg>
      )}
      {symbol === 'ETH' && (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="m12 3-6 9 6 3.5 6-3.5-6-9Z" />
          <path d="m6 14 6 7 6-7-6 3.5-6-3.5Z" />
        </svg>
      )}
      {symbol === 'LTC' && (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 5 8 18h8" />
          <path d="M6.5 13.5 13 11" />
        </svg>
      )}
      {symbol === 'NEO' && (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 7.5 12.5 4l5.5 2.5-6.5 3.5v9L6 16.5v-9Z" />
          <path d="M18 6.5v9l-4.5-2V9" />
        </svg>
      )}
      {symbol === 'SOL' && (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6.5 7.5h10l1.5-2H8l-1.5 2Z" />
          <path d="M17.5 12h-10L6 14h10l1.5-2Z" />
          <path d="M6.5 18.5h10l1.5-2H8l-1.5 2Z" />
        </svg>
      )}
      {symbol === 'ADA' && (
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="2.2" />
          <circle cx="12" cy="5.5" r="1" />
          <circle cx="12" cy="18.5" r="1" />
          <circle cx="6.4" cy="8.7" r="1" />
          <circle cx="17.6" cy="8.7" r="1" />
          <circle cx="6.4" cy="15.3" r="1" />
          <circle cx="17.6" cy="15.3" r="1" />
        </svg>
      )}
    </div>
  );
}
