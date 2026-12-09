import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Bell, Briefcase, Check, Eye, EyeOff, Minus, Plus, RefreshCw, Search, Settings, Trash2, X } from 'lucide-react';
import {
  TAG_COLOR_OPTIONS,
  type BinanceUsdtPair,
  type BinanceUsdtPairsResponse,
  type CoinMeta,
  type CoinSymbol,
  type CurrencyCode,
  type PortfolioEntry,
  type TagColorId,
  type TickerItem,
  type UsdtMenuSort,
} from '../types/crypto.ts';
import { formatCompactPrice, formatPercent, formatPrice, formatQuantity } from '../utils/format.ts';
import { CoinEmblem } from './CoinEmblem.tsx';

const TAG_BG_BY_ID: Record<TagColorId, string> = Object.fromEntries(
  TAG_COLOR_OPTIONS.map((t) => [t.id, t.bgClass]),
) as Record<TagColorId, string>;

interface SlotRect {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const HORIZONTAL_POS_CLASSES = [
  'left-0',
  'left-4',
  'left-8',
  'left-12',
  'left-16',
  'left-20',
  'left-24',
  'left-28',
  'left-32',
] as const;

interface ContextMenuState {
  symbol: CoinSymbol;
  horizontalClass: string;
  verticalClass: string;
}

interface CoinSidebarItemProps {
  coin: CoinMeta;
  ticker: TickerItem | undefined;
  selected: boolean;
  isAlertFlashing: boolean;
  hasAlertUnread: boolean;
  tagColor: TagColorId | undefined;
  isPressed: boolean;
  isDragging: boolean;
  isAnyDragging: boolean;
  contextMenu: ContextMenuState | null;
  canRemove: boolean;
  currency: CurrencyCode;
  usdBrl: number;
  slotRef: (el: HTMLDivElement | null) => void;
  contextMenuRef: (el: HTMLDivElement | null) => void;
  onPointerDown: (symbol: CoinSymbol, e: React.PointerEvent<HTMLButtonElement>) => void;
  onClickSelect: (symbol: CoinSymbol) => void;
  onContextMenu: (symbol: CoinSymbol, index: number, e: React.MouseEvent<HTMLButtonElement>) => void;
  onRemoveCoin: (symbol: CoinSymbol) => void;
  onSetCoinTag: (symbol: CoinSymbol, color: TagColorId | null) => void;
  onOpenAlertManager: (symbol: CoinSymbol) => void;
  onCloseContextMenu: () => void;
  index: number;
}

function CoinSidebarItem({
  coin,
  ticker,
  selected,
  isAlertFlashing,
  hasAlertUnread,
  tagColor,
  isPressed,
  isDragging,
  isAnyDragging,
  contextMenu,
  canRemove,
  currency,
  usdBrl,
  slotRef,
  contextMenuRef,
  onPointerDown,
  onClickSelect,
  onContextMenu,
  onRemoveCoin,
  onSetCoinTag,
  onOpenAlertManager,
  onCloseContextMenu,
  index,
}: CoinSidebarItemProps) {
  const [flash, setFlash] = useState<'up' | 'down' | null>(null);
  const prevPriceRef = useRef<number | null>(null);

  useEffect(() => {
    if (!ticker) return;
    if (prevPriceRef.current !== null && prevPriceRef.current !== ticker.price) {
      setFlash(ticker.price > prevPriceRef.current ? 'up' : 'down');
      const timer = setTimeout(() => setFlash(null), 420);
      prevPriceRef.current = ticker.price;
      return () => clearTimeout(timer);
    }
    prevPriceRef.current = ticker.price;
  }, [ticker?.price]);

  const price = ticker?.price ?? 0;
  const change24h = ticker?.change24h ?? 0;
  const isPositive = change24h >= 0;
  const contextMenuOpen = contextMenu !== null;

  return (
    <div
      ref={slotRef}
      className={
        contextMenuOpen
          ? 'relative z-40'
          : isDragging
            ? 'relative z-20'
            : isPressed
              ? 'relative z-10'
              : 'relative'
      }
    >
      <button
        type="button"
        onPointerDown={(e) => onPointerDown(coin.symbol, e)}
        onClick={() => onClickSelect(coin.symbol)}
        onContextMenu={(e) => onContextMenu(coin.symbol, index, e)}
        aria-pressed={selected}
        aria-label={`${coin.name} (${coin.symbol})`}
        title={`${coin.name} — arraste para reordenar ou clique com o botão direito`}
        className={`relative grid w-full select-none grid-cols-[78px_minmax(0,1fr)_56px] xl:grid-cols-[84px_minmax(0,1fr)_60px] items-center justify-items-start gap-2 overflow-hidden rounded border py-1.5 pr-2.5 pl-3 text-left transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
          isDragging
            ? 'scale-[1.06] cursor-grabbing border-[#3B82F6] bg-[#23232B] shadow-xl shadow-black/50'
            : isAlertFlashing
              ? 'animate-alert-red scale-100 cursor-grab border-[#EF4444] bg-[#EF4444]/25'
              : isPressed
                ? 'scale-[1.03] cursor-grabbing border-[#3B82F6]/75 bg-[#202028] shadow-md shadow-black/40'
                : isAnyDragging
                  ? 'scale-[0.97] cursor-grabbing border-[#27272A] bg-[#18181B] opacity-85'
                  : selected
                    ? 'scale-100 cursor-grab border-[#3B82F6] bg-[#0B0B0E] shadow-inner shadow-black/60'
                    : 'scale-100 cursor-grab border-[#27272A] bg-[#18181B] hover:border-[#3F3F46] hover:bg-[#202024]'
        }`}
      >
        {/* Left-edge vertical line color tag */}
        {tagColor && (
          <span
            aria-hidden="true"
            className={`absolute inset-y-0 left-0 w-1 ${TAG_BG_BY_ID[tagColor] ?? 'bg-[#3B82F6]'}`}
          />
        )}

        {/* Small red circle after alert animation until user clicks the box */}
        {!isAlertFlashing && hasAlertUnread && (
          <span
            aria-label="Alerta disparado — clique para confirmar visualização"
            title="Alerta disparado — clique para confirmar"
            className="absolute top-1 right-1 h-2 w-2 rounded-full bg-[#EF4444] shadow-[0_0_6px_rgba(239,68,68,0.85)]"
          />
        )}

        {/* Column 1: Icon + Coin Name/Symbol */}
        <div className="flex w-full min-w-0 items-center justify-start gap-2">
          <CoinEmblem symbol={coin.symbol} colored />
          <span className="truncate font-mono-tabular text-xs font-semibold tracking-wide text-[#F4F4F5]">
            {coin.symbol}
          </span>
        </div>

        {/* Column 2: Current Value (numbers only, left-aligned) */}
        <div className="w-full min-w-0 text-left">
          {ticker ? (
            <span
              className={`block truncate font-mono-tabular text-[11.5px] leading-tight font-medium text-[#F4F4F5] ${
                flash === 'up'
                  ? 'animate-tick-up'
                  : flash === 'down'
                    ? 'animate-tick-down'
                    : ''
              }`}
            >
              {formatCompactPrice(price, currency, usdBrl)}
            </span>
          ) : (
            <div className="h-3.5 w-16 animate-pulse rounded-sm bg-[#27272A]" />
          )}
        </div>

        {/* Column 3: Current Percentage (left-aligned) */}
        <div className="w-full min-w-0 text-left">
          {ticker ? (
            <span
              className={`block truncate font-mono-tabular text-xs leading-tight font-semibold ${
                isPositive ? 'text-[#84A93C]' : 'text-[#F87171]'
              }`}
            >
              {formatPercent(change24h, false)}
            </span>
          ) : (
            <div className="h-3.5 w-10 animate-pulse rounded-sm bg-[#27272A]" />
          )}
        </div>
      </button>

      {contextMenu && (
        <div
          ref={contextMenuRef}
          role="menu"
          aria-label={`Opções para ${coin.symbol}`}
          className={`absolute z-50 w-40 rounded-md border border-[#3F3F46]/70 bg-[#09090B] p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.88)] ${contextMenu.horizontalClass} ${contextMenu.verticalClass}`}
        >
          {/* 5 Circular Color Tag Swatches (no title) */}
          <div className="flex items-center justify-between gap-2 px-1.5 py-1.5">
            {TAG_COLOR_OPTIONS.map((option) => {
              const isActive = tagColor === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  aria-label={`Tag ${option.label}`}
                  title={isActive ? `Remover tag ${option.label}` : `Aplicar tag ${option.label}`}
                  onClick={() => {
                    onSetCoinTag(coin.symbol, option.id);
                    onCloseContextMenu();
                  }}
                  className={`inline-flex h-4 w-4 items-center justify-center rounded-full transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${option.bgClass} ${
                    isActive
                      ? 'ring-2 ring-[#F4F4F5] ring-offset-1 ring-offset-[#09090B]'
                      : 'opacity-85 hover:opacity-100'
                  }`}
                >
                  {isActive && (
                    <Check className="h-2.5 w-2.5 text-[#09090B]" strokeWidth={3} aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="my-1 border-t border-[#27272A]/80" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onOpenAlertManager(coin.symbol);
              onCloseContextMenu();
            }}
            className="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs font-medium text-[#E4E4E7] transition-colors hover:bg-[#1E1E24] hover:text-[#60A5FA]"
          >
            <Bell className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" aria-hidden="true" />
            Inserir alerta
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={!canRemove}
            title={
              canRemove
                ? `Remover ${coin.symbol} da listagem`
                : 'Mantenha ao menos uma moeda na listagem'
            }
            onClick={() => {
              if (!canRemove) return;
              onRemoveCoin(coin.symbol);
              onCloseContextMenu();
            }}
            className={`flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-xs font-medium transition-colors ${
              canRemove
                ? 'text-[#F87171] hover:bg-[#EF4444]/15'
                : 'cursor-not-allowed text-[#52525B]'
            }`}
          >
            <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Remover
          </button>
        </div>
      )}
    </div>
  );
}

interface CoinSidebarProps {
  coins: CoinMeta[];
  coinTags: Record<string, TagColorId>;
  tickersBySymbol: Record<string, TickerItem>;
  selectedSymbol: CoinSymbol;
  onSelectSymbol: (symbol: CoinSymbol) => void;
  onAddCoin: (pair: BinanceUsdtPair) => void;
  onRemoveCoin: (symbol: CoinSymbol) => void;
  onSetCoinTag: (symbol: CoinSymbol, color: TagColorId | null) => void;
  onReorderCoins: (sourceSymbol: CoinSymbol, targetSymbol: CoinSymbol) => void;
  onOpenAlertManager: (symbol: CoinSymbol) => void;
  onOpenSettings: () => void;
  portfolio: PortfolioEntry[];
  hidePortfolioValues: boolean;
  onToggleHidePortfolioValues: () => void;
  onOpenPortfolioManager: () => void;
  activeAlertsCount?: number;
  alertFlashSymbols?: Record<string, number>;
  alertUnreadSymbols?: Record<string, boolean>;
  currency: CurrencyCode;
  usdBrl: number;
  menuSort: UsdtMenuSort;
  onMenuSortChange: (sort: UsdtMenuSort) => void;
}

export function CoinSidebar({
  coins,
  coinTags,
  tickersBySymbol,
  selectedSymbol,
  onSelectSymbol,
  onAddCoin,
  onRemoveCoin,
  onSetCoinTag,
  onReorderCoins,
  onOpenAlertManager,
  onOpenSettings,
  portfolio,
  hidePortfolioValues,
  onToggleHidePortfolioValues,
  onOpenPortfolioManager,
  activeAlertsCount = 0,
  alertFlashSymbols = {},
  alertUnreadSymbols = {},
  currency,
  usdBrl,
  menuSort,
  onMenuSortChange,
}: CoinSidebarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pairs, setPairs] = useState<BinanceUsdtPair[]>([]);
  const [loadingPairs, setLoadingPairs] = useState(false);
  const [pairsError, setPairsError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [pressedSymbol, setPressedSymbol] = useState<CoinSymbol | null>(null);
  const [draggingSymbol, setDraggingSymbol] = useState<CoinSymbol | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);

  const menuContainerRef = useRef<HTMLDivElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const slotRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const prevOffsetsRef = useRef<Record<string, { left: number; top: number }>>({});
  const flipAnimsRef = useRef<Record<string, Animation>>({});
  const coinsRef = useRef<CoinMeta[]>(coins);
  coinsRef.current = coins;

  const dragStateRef = useRef<{
    symbol: CoinSymbol;
    pointerId: number;
    startX: number;
    startY: number;
    active: boolean;
    slotRects: SlotRect[];
  } | null>(null);
  const suppressClickRef = useRef(false);

  const coinsOrderKey = useMemo(
    () => coins.map((c) => c.symbol).join(','),
    [coins],
  );

  // Smooth FLIP slide animation on outer slots using un-transformed offsetLeft/offsetTop
  useLayoutEffect(() => {
    const currentCoins = coinsRef.current;
    const nextOffsets: Record<string, { left: number; top: number }> = {};

    for (const coin of currentCoins) {
      const slotEl = slotRefs.current[coin.symbol];
      if (!slotEl) continue;

      const left = slotEl.offsetLeft;
      const top = slotEl.offsetTop;
      nextOffsets[coin.symbol] = { left, top };

      const prev = prevOffsetsRef.current[coin.symbol];
      if (prev) {
        const dx = prev.left - left;
        const dy = prev.top - top;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          try {
            flipAnimsRef.current[coin.symbol]?.cancel();
            if (typeof slotEl.animate === 'function') {
              flipAnimsRef.current[coin.symbol] = slotEl.animate(
                [
                  { transform: `translate3d(${dx}px, ${dy}px, 0)` },
                  { transform: 'translate3d(0px, 0px, 0)' },
                ],
                {
                  duration: 260,
                  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                },
              );
            }
          } catch {
            // Ignore animation errors on detached or unsupported nodes
          }
        }
      }
    }
    prevOffsetsRef.current = nextOffsets;
  }, [coinsOrderKey]);

  const loadUsdtPairs = useCallback(async () => {
    setLoadingPairs(true);
    setPairsError(null);
    try {
      const res = await fetch('/api/binance/usdt-pairs');
      if (!res.ok) {
        throw new Error('Não foi possível carregar as moedas da Binance.');
      }
      const data = (await res.json()) as BinanceUsdtPairsResponse;
      setPairs(data.pairs ?? []);
    } catch (err) {
      setPairsError(
        err instanceof Error ? err.message : 'Erro ao carregar moedas.',
      );
    } finally {
      setLoadingPairs(false);
    }
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    void loadUsdtPairs();
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [menuOpen, loadUsdtPairs]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  // Fixed-slot pointer drag-to-reorder (no mid-animation rect jitter or listener churn)
  useEffect(() => {
    const captureSlotRects = (): SlotRect[] =>
      coinsRef.current.map((coin) => {
        const slotEl = slotRefs.current[coin.symbol];
        if (!slotEl) {
          return { left: 0, right: 0, top: 0, bottom: 0 };
        }
        const r = slotEl.getBoundingClientRect();
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
      });

    const handleWindowPointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;

      if (!drag.active) {
        const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
        if (dist < 4) return;
        drag.active = true;
        drag.slotRects = captureSlotRects();
        suppressClickRef.current = true;
        setDraggingSymbol(drag.symbol);
      }

      const currentCoins = coinsRef.current;
      const rects = drag.slotRects;
      let targetIdx = -1;

      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (
          e.clientX >= r.left - 4 &&
          e.clientX <= r.right + 4 &&
          e.clientY >= r.top - 4 &&
          e.clientY <= r.bottom + 4
        ) {
          targetIdx = i;
          break;
        }
      }

      if (targetIdx !== -1 && targetIdx < currentCoins.length) {
        const targetSymbol = currentCoins[targetIdx].symbol;
        if (targetSymbol !== drag.symbol) {
          onReorderCoins(drag.symbol, targetSymbol);
        }
      }
    };

    const finishDrag = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const wasActive = drag.active;
      dragStateRef.current = null;
      setPressedSymbol(null);
      if (wasActive) {
        setDraggingSymbol(null);
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
    };

    const resetAllDrag = () => {
      if (!dragStateRef.current) return;
      dragStateRef.current = null;
      setPressedSymbol(null);
      setDraggingSymbol(null);
      suppressClickRef.current = false;
    };

    window.addEventListener('pointermove', handleWindowPointerMove);
    window.addEventListener('pointerup', finishDrag);
    window.addEventListener('pointercancel', finishDrag);
    window.addEventListener('blur', resetAllDrag);
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
      window.removeEventListener('pointerup', finishDrag);
      window.removeEventListener('pointercancel', finishDrag);
      window.removeEventListener('blur', resetAllDrag);
    };
  }, [onReorderCoins]);

  const handleCardPointerDown = (
    symbol: CoinSymbol,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    setContextMenu(null);
    setPressedSymbol(symbol);
    dragStateRef.current = {
      symbol,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      active: false,
      slotRects: [],
    };
  };

  const handleCardContextMenu = (
    symbol: CoinSymbol,
    index: number,
    e: React.MouseEvent<HTMLButtonElement>,
  ) => {
    e.preventDefault();
    setMenuOpen(false);
    setPressedSymbol(null);

    const rect = e.currentTarget.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;
    const menuWidth = 160;
    const desiredLeft = Math.max(0, Math.min(rect.width - menuWidth, relX - 16));
    const horizontalClass =
      desiredLeft >= rect.width - menuWidth - 4
        ? 'right-0'
        : HORIZONTAL_POS_CLASSES[
            Math.min(
              HORIZONTAL_POS_CLASSES.length - 1,
              Math.max(0, Math.round(desiredLeft / 16)),
            )
          ];

    const nearViewportBottom = window.innerHeight - e.clientY < 165;
    const openUpward = nearViewportBottom || (coinsRef.current.length > 3 && index >= coinsRef.current.length - 1);
    const verticalClass = openUpward
      ? relY <= 14
        ? 'bottom-7'
        : relY <= 24
          ? 'bottom-5'
          : 'bottom-3'
      : relY <= 10
        ? 'top-3'
        : relY <= 18
          ? 'top-5'
          : relY <= 26
            ? 'top-7'
            : 'top-9';

    setContextMenu((prev) =>
      prev?.symbol === symbol
        ? null
        : {
            symbol,
            horizontalClass,
            verticalClass,
          },
    );
  };

  const contextMenuSymbol = contextMenu?.symbol ?? null;

  useEffect(() => {
    if (!contextMenuSymbol) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        contextMenuRef.current &&
        !contextMenuRef.current.contains(e.target as Node)
      ) {
        setContextMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [contextMenuSymbol]);

  const handleCardClickSelect = (symbol: CoinSymbol) => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    onSelectSymbol(symbol);
  };

  const existingSymbols = useMemo(
    () => new Set(coins.map((c) => c.symbol)),
    [coins],
  );

  const filteredPairs = useMemo(() => {
    const q = searchQuery.trim().toUpperCase();
    const list = q ? pairs.filter((p) => p.symbol.includes(q)) : pairs;
    const sorted = list.slice();
    if (menuSort === 'gain_desc') {
      sorted.sort(
        (a, b) => b.change24h - a.change24h || a.symbol.localeCompare(b.symbol),
      );
    } else if (menuSort === 'loss_desc') {
      sorted.sort(
        (a, b) => a.change24h - b.change24h || a.symbol.localeCompare(b.symbol),
      );
    } else {
      sorted.sort((a, b) => a.symbol.localeCompare(b.symbol));
    }
    return sorted;
  }, [pairs, searchQuery, menuSort]);

  const sortedPortfolio = useMemo(
    () => portfolio.slice().sort((a, b) => a.symbol.localeCompare(b.symbol)),
    [portfolio],
  );

  const handleSelectMenuSort = (sort: UsdtMenuSort) => {
    onMenuSortChange(sort);
    listScrollRef.current?.scrollTo({ top: 0 });
  };

  return (
    <aside
      aria-label="Listagem de criptomoedas"
      className="flex w-full shrink-0 flex-col md:h-full md:min-h-0 md:w-[258px] lg:w-[280px] xl:w-[292px]"
    >
      {/* Top Row: "+" + Alert Bell + Settings Buttons */}
      <div ref={menuContainerRef} className="relative mb-1.5 flex shrink-0 items-center justify-end gap-1">
        <button
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-expanded={menuOpen}
          aria-haspopup="dialog"
          aria-label="Adicionar ou remover moeda Binance USDT"
          title="Adicionar ou remover moeda"
          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
            menuOpen
              ? 'border-[#3B82F6] bg-[#0B0B0E] text-[#60A5FA]'
              : 'border-[#27272A] bg-[#18181B] text-[#E4E4E7] hover:border-[#3F3F46] hover:bg-[#202024]'
          }`}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            setContextMenu(null);
            onOpenAlertManager(selectedSymbol);
          }}
          aria-label={
            activeAlertsCount > 0
              ? `Gerenciar alertas (${activeAlertsCount} ativos)`
              : 'Gerenciar alertas'
          }
          title={
            activeAlertsCount > 0
              ? `Gerenciar alertas (${activeAlertsCount} ativo${activeAlertsCount === 1 ? '' : 's'})`
              : 'Gerenciar alertas'
          }
          className={`relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
            activeAlertsCount > 0
              ? 'border-[#3B82F6]/45 bg-[#3B82F6]/12 text-[#60A5FA] hover:border-[#3B82F6]/70 hover:bg-[#3B82F6]/20'
              : 'border-[#27272A] bg-[#18181B] text-[#E4E4E7] hover:border-[#3F3F46] hover:bg-[#202024]'
          }`}
        >
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
          {activeAlertsCount > 0 && (
            <span
              aria-hidden="true"
              className="absolute top-1 right-1 h-1.5 w-1.5 rounded-full bg-[#60A5FA]"
            />
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setMenuOpen(false);
            setContextMenu(null);
            onOpenSettings();
          }}
          aria-label="Abrir configurações"
          title="Configurações"
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[#27272A] bg-[#18181B] text-[#E4E4E7] transition-colors duration-150 hover:border-[#3F3F46] hover:bg-[#202024] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
        >
          <Settings className="h-3.5 w-3.5" aria-hidden="true" />
        </button>

        {menuOpen && (
          <div
            role="dialog"
            aria-label="Moedas disponíveis na Binance (USDT)"
            className="absolute top-full left-0 z-40 mt-1.5 flex w-[340px] max-w-[calc(100vw-1.5rem)] flex-col rounded-md border border-[#27272A] bg-[#18181B] shadow-2xl sm:w-[376px]"
          >
            {/* Search & Refresh bar */}
            <div className="flex items-center gap-1.5 border-b border-[#27272A] p-2">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar moeda (ex: XRP, BNB, DOGE)..."
                  aria-label="Buscar moeda na Binance USDT"
                  className="h-8 w-full rounded border border-[#27272A] bg-[#121215] pr-7 pl-8 text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#3B82F6] focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Limpar busca"
                    className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-sm p-0.5 text-[#71717A] hover:text-[#E4E4E7]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => void loadUsdtPairs()}
                disabled={loadingPairs}
                title="Atualizar lista"
                aria-label="Atualizar lista de moedas"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5] disabled:opacity-50"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingPairs ? 'animate-spin text-[#60A5FA]' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>

            {/* Organization Filter Bar */}
            <div
              role="group"
              aria-label="Ordenar lista de moedas"
              className="grid grid-cols-3 gap-1 border-b border-[#27272A] bg-[#141418] p-1.5"
            >
              <button
                type="button"
                onClick={() => handleSelectMenuSort('alpha')}
                aria-pressed={menuSort === 'alpha'}
                className={`rounded-sm px-2 py-1 text-[11px] font-medium transition-colors ${
                  menuSort === 'alpha'
                    ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                    : 'text-[#71717A] hover:bg-[#202026] hover:text-[#E4E4E7]'
                }`}
              >
                Alfabético
              </button>
              <button
                type="button"
                onClick={() => handleSelectMenuSort('gain_desc')}
                aria-pressed={menuSort === 'gain_desc'}
                className={`rounded-sm px-2 py-1 text-[11px] font-medium transition-colors ${
                  menuSort === 'gain_desc'
                    ? 'bg-[#6B8E23]/20 text-[#84A93C]'
                    : 'text-[#71717A] hover:bg-[#202026] hover:text-[#E4E4E7]'
                }`}
              >
                Maior ganho
              </button>
              <button
                type="button"
                onClick={() => handleSelectMenuSort('loss_desc')}
                aria-pressed={menuSort === 'loss_desc'}
                className={`rounded-sm px-2 py-1 text-[11px] font-medium transition-colors ${
                  menuSort === 'loss_desc'
                    ? 'bg-[#EF4444]/15 text-[#F87171]'
                    : 'text-[#71717A] hover:bg-[#202026] hover:text-[#E4E4E7]'
                }`}
              >
                Maior perda
              </button>
            </div>

            {/* Pairs List */}
            <div
              ref={listScrollRef}
              className="max-h-[min(360px,calc(100dvh-11rem))] overflow-y-auto p-1.5"
            >
              {loadingPairs && pairs.length === 0 ? (
                <div className="flex flex-col gap-1.5 p-2">
                  {[0, 1, 2, 3, 4].map((row) => (
                    <div
                      key={row}
                      className="h-9 w-full animate-pulse rounded bg-[#27272A]/60"
                    />
                  ))}
                </div>
              ) : pairsError && pairs.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-6 text-center">
                  <p className="text-xs text-[#A1A1AA]">{pairsError}</p>
                  <button
                    type="button"
                    onClick={() => void loadUsdtPairs()}
                    className="rounded border border-[#3B82F6]/40 bg-[#3B82F6]/10 px-3 py-1 text-xs font-medium text-[#60A5FA] hover:bg-[#3B82F6]/20"
                  >
                    Tentar novamente
                  </button>
                </div>
              ) : filteredPairs.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#71717A]">
                  Nenhuma moeda encontrada.
                </p>
              ) : (
                <div className="flex flex-col gap-1">
                  {filteredPairs.map((pair) => {
                    const isAdded = existingSymbols.has(pair.symbol);
                    const isLastCoin = isAdded && coins.length <= 1;
                    const isGain = pair.change24h >= 0;

                    return (
                      <div
                        key={pair.binanceSymbol}
                        className="flex items-center justify-between gap-2 rounded px-2 py-1.5 transition-colors hover:bg-[#202026]"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <span className="w-14 shrink-0 truncate font-mono-tabular text-xs font-semibold text-[#F4F4F5]">
                            {pair.symbol}
                          </span>
                          <div className="flex min-w-0 flex-col items-start">
                            <span className="truncate font-mono-tabular text-[11px] font-medium text-[#F4F4F5]">
                              {formatPrice(pair.price, currency, usdBrl)}
                            </span>
                            <span
                              className={`font-mono-tabular text-[10px] font-medium ${
                                isGain ? 'text-[#84A93C]' : 'text-[#F87171]'
                              }`}
                            >
                              {formatPercent(pair.change24h, false)}
                            </span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isLastCoin}
                          title={
                            isLastCoin
                              ? 'Mantenha ao menos uma moeda na lista'
                              : isAdded
                                ? `Remover ${pair.symbol} da lista principal`
                                : `Adicionar ${pair.symbol} à lista principal`
                          }
                          onClick={() => {
                            if (isAdded) {
                              onRemoveCoin(pair.symbol);
                            } else {
                              onAddCoin(pair);
                            }
                          }}
                          className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                            isLastCoin
                              ? 'cursor-not-allowed border-[#27272A] bg-[#121215] text-[#52525B]'
                              : isAdded
                                ? 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#F87171] hover:border-[#EF4444] hover:bg-[#EF4444]/20'
                                : 'border-[#3B82F6]/40 bg-[#3B82F6]/12 text-[#60A5FA] hover:border-[#3B82F6] hover:bg-[#3B82F6]/20'
                          }`}
                        >
                          {isAdded ? (
                            <>
                              <Minus className="h-3 w-3" aria-hidden="true" />
                              Remover
                            </>
                          ) : (
                            <>
                              <Plus className="h-3 w-3" aria-hidden="true" />
                              Adicionar
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Second Row: Dollar Quotes (USDBRL & USDTBRL) */}
      <div
        role="group"
        aria-label="Cotação do Dólar"
        className="mb-1.5 grid w-full shrink-0 grid-cols-2 divide-x divide-[#2E3446] overflow-hidden rounded border border-[#303648] bg-[#1D212D]"
      >
        <button
          type="button"
          onClick={() => onSelectSymbol('USDBRL')}
          onContextMenu={(e) => {
            e.preventDefault();
            onOpenAlertManager('USDBRL');
          }}
          aria-pressed={selectedSymbol === 'USDBRL'}
          title="Abrir gráfico do Dólar Brasileiro (botão direito para alerta)"
          className={`relative flex min-w-0 flex-col items-start justify-center gap-1 px-2.5 py-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#3B82F6] ${
            alertFlashSymbols.USDBRL
              ? 'animate-alert-red bg-[#EF4444]/25 text-[#F4F4F5]'
              : selectedSymbol === 'USDBRL'
                ? 'bg-[#0B0D13] text-[#F4F4F5] shadow-[inset_0_0_0_1px_#3B82F6]'
                : 'hover:bg-[#242938]'
          }`}
        >
          {!alertFlashSymbols.USDBRL && alertUnreadSymbols.USDBRL && (
            <span
              aria-label="Alerta disparado — clique para confirmar visualização"
              className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-[#EF4444]"
            />
          )}
          <span className="truncate text-[10px] font-medium leading-none text-[#A1A1AA]">
            Dólar BR
          </span>
          <div className="flex w-full min-w-0 items-baseline gap-1 font-mono-tabular leading-none">
            <span className="shrink-0 text-[11px] font-semibold text-[#F4F4F5]">
              {formatCompactPrice(
                tickersBySymbol.USDBRL?.price ?? usdBrl,
                'BRL',
                1,
                4,
              )}
            </span>
            {tickersBySymbol.USDBRL && (
              <span
                className={`truncate text-[10px] font-semibold ${
                  tickersBySymbol.USDBRL.change24h >= 0
                    ? 'text-[#84A93C]'
                    : 'text-[#F87171]'
                }`}
              >
                ({formatPercent(tickersBySymbol.USDBRL.change24h, true)})
              </span>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onSelectSymbol('USDTBRL')}
          onContextMenu={(e) => {
            e.preventDefault();
            onOpenAlertManager('USDTBRL');
          }}
          aria-pressed={selectedSymbol === 'USDTBRL'}
          title="Abrir gráfico do Dólar USDT (botão direito para alerta)"
          className={`relative flex min-w-0 flex-col items-start justify-center gap-1 px-2.5 py-2 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#3B82F6] ${
            alertFlashSymbols.USDTBRL
              ? 'animate-alert-red bg-[#EF4444]/25 text-[#F4F4F5]'
              : selectedSymbol === 'USDTBRL'
                ? 'bg-[#0B0D13] text-[#F4F4F5] shadow-[inset_0_0_0_1px_#3B82F6]'
                : 'hover:bg-[#242938]'
          }`}
        >
          {!alertFlashSymbols.USDTBRL && alertUnreadSymbols.USDTBRL && (
            <span
              aria-label="Alerta disparado — clique para confirmar visualização"
              className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-[#EF4444]"
            />
          )}
          <span className="truncate text-[10px] font-medium leading-none text-[#A1A1AA]">
            Dólar USDT
          </span>
          <div className="flex w-full min-w-0 items-baseline gap-1 font-mono-tabular leading-none">
            <span className="shrink-0 text-[11px] font-semibold text-[#F4F4F5]">
              {tickersBySymbol.USDTBRL?.price
                ? formatCompactPrice(tickersBySymbol.USDTBRL.price, 'BRL', 1, 4)
                : '—'}
            </span>
            {tickersBySymbol.USDTBRL && (
              <span
                className={`truncate text-[10px] font-semibold ${
                  tickersBySymbol.USDTBRL.change24h >= 0
                    ? 'text-[#84A93C]'
                    : 'text-[#F87171]'
                }`}
              >
                ({formatPercent(tickersBySymbol.USDTBRL.change24h, true)})
              </span>
            )}
          </div>
        </button>
      </div>

      <div className="max-h-[34dvh] overflow-y-auto px-0.5 py-0.5 md:min-h-0 md:max-h-none md:flex-1">
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2 md:grid-cols-1">
          {coins.map((coin, index) => (
            <CoinSidebarItem
              key={coin.symbol}
              index={index}
              coin={coin}
              ticker={tickersBySymbol[coin.symbol]}
              selected={selectedSymbol === coin.symbol}
              isAlertFlashing={Boolean(alertFlashSymbols[coin.symbol])}
              hasAlertUnread={Boolean(alertUnreadSymbols[coin.symbol])}
              tagColor={coinTags[coin.symbol]}
              isPressed={pressedSymbol === coin.symbol}
              isDragging={draggingSymbol === coin.symbol}
              isAnyDragging={draggingSymbol !== null}
              contextMenu={
                contextMenu?.symbol === coin.symbol ? contextMenu : null
              }
              canRemove={coins.length > 1}
              currency={currency}
              usdBrl={usdBrl}
              slotRef={(el) => {
                slotRefs.current[coin.symbol] = el;
              }}
              contextMenuRef={(el) => {
                if (contextMenuSymbol === coin.symbol) {
                  contextMenuRef.current = el;
                }
              }}
              onPointerDown={handleCardPointerDown}
              onClickSelect={handleCardClickSelect}
              onContextMenu={handleCardContextMenu}
              onRemoveCoin={onRemoveCoin}
              onSetCoinTag={onSetCoinTag}
              onOpenAlertManager={onOpenAlertManager}
              onCloseContextMenu={() => setContextMenu(null)}
            />
          ))}
        </div>
      </div>

      {/* Mini Portfolio Manager */}
      <section
        aria-label="Mini gestor de portfólio"
        className="mt-2 flex shrink-0 flex-col rounded border border-[#27272A] bg-[#18181B]"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#27272A] px-2.5 py-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <Briefcase className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" aria-hidden="true" />
            <h2 className="truncate text-xs font-semibold text-[#F4F4F5]">Portfólio</h2>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onToggleHidePortfolioValues}
              aria-label={hidePortfolioValues ? 'Mostrar valores do portfólio' : 'Ocultar valores do portfólio'}
              title={hidePortfolioValues ? 'Mostrar valores' : 'Ocultar valores'}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3B82F6]"
            >
              {hidePortfolioValues ? (
                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenPortfolioManager}
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded border border-[#3B82F6]/40 bg-[#3B82F6]/12 px-2 text-[11px] font-medium text-[#60A5FA] transition-colors hover:border-[#3B82F6] hover:bg-[#3B82F6]/20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3B82F6]"
            >
              Gerir
            </button>
          </div>
        </div>

        {sortedPortfolio.length === 0 ? (
          <div className="px-2.5 py-3 text-center text-[11px] font-normal text-[#71717A]">
            Nenhuma moeda no portfólio.
          </div>
        ) : (
          <div className="max-h-[28dvh] overflow-y-auto px-2 py-1.5">
            <div className="flex flex-col gap-0.5">
              {sortedPortfolio.map((entry) => {
                const unitPrice = tickersBySymbol[entry.symbol]?.price ?? 0;
                const totalValue = unitPrice > 0 ? entry.amount * unitPrice : 0;
                return (
                  <div
                    key={entry.symbol}
                    className="grid w-full grid-cols-[54px_minmax(0,1fr)_auto] items-center gap-1.5 px-1 py-1 text-left font-normal"
                  >
                    <span className="truncate font-mono-tabular text-[11px] font-normal text-[#F4F4F5]">
                      {entry.symbol}
                    </span>
                    <span className="truncate text-right font-mono-tabular text-[9px] font-normal text-[#71717A]">
                      {formatQuantity(entry.amount)}
                    </span>
                    <span className="shrink-0 text-right font-mono-tabular text-[11px] font-normal text-[#F4F4F5]">
                      {hidePortfolioValues
                        ? '•••••'
                        : unitPrice > 0
                          ? formatCompactPrice(totalValue, currency, usdBrl)
                          : '—'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-[#27272A] bg-[#141418] px-2.5 py-1.5">
          <span className="text-[11px] font-normal text-[#A1A1AA]">Total</span>
          <span className="font-mono-tabular text-xs font-bold text-[#60A5FA]">
            {hidePortfolioValues
              ? '•••••'
              : formatCompactPrice(
                  sortedPortfolio.reduce((sum, entry) => {
                    const price = tickersBySymbol[entry.symbol]?.price ?? 0;
                    return sum + (price > 0 ? entry.amount * price : 0);
                  }, 0),
                  currency,
                  usdBrl,
                )}
          </span>
        </div>
      </section>
    </aside>
  );
}
