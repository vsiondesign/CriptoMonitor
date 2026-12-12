import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, RotateCcw, Settings, X } from 'lucide-react';
import pkg from '../package.json';
import { AlertManagerModal } from './components/AlertManagerModal.tsx';
import { CoinSidebar } from './components/CoinSidebar.tsx';
import { DailyCandlestickChart } from './components/DailyCandlestickChart.tsx';
import { PortfolioManagerModal } from './components/PortfolioManagerModal.tsx';
import { PortfolioPanel } from './components/PortfolioPanel.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { TradingPanel, type BotAnalysisSnapshot } from './components/TradingPanel.tsx';
import type { ChartDrawing, IndicatorSettings } from './types/chartTools.ts';
import {
  CANDLE_INTERVALS,
  COINS,
  TAG_COLOR_OPTIONS,
  type AlertCondition,
  type AppConfig,
  type BinanceUsdtPair,
  type CandleInterval,
  type CandlePoint,
  type CandlesResponse,
  type CoinMeta,
  type CoinSymbol,
  type CurrencyCode,
  type PortfolioEntry,
  type PriceAlert,
  type TagColorId,
  type TickerItem,
  type TickerStreamPayload,
  type TradingEntry,
  type UsdtMenuSort,
} from './types/crypto.ts';
import { bindAudioUnlockOnce, playAlertSound } from './utils/alertSound.ts';
import { formatPrice } from './utils/format.ts';
import { computeIndicators } from './utils/indicators.ts';

const DEFAULT_INDICATORS: IndicatorSettings = {
  bollinger: true,
  stochRsi: false,
  pivot: false,
  ema: false,
};

function mergeCandles(existing: CandlePoint[], incoming: CandlePoint[]): CandlePoint[] {
  if (incoming.length === 0) return existing;
  if (existing.length === 0) return incoming.slice().sort((a, b) => a.time - b.time);

  const byTime = new Map<number, CandlePoint>();
  for (const c of existing) {
    byTime.set(c.time, c);
  }
  for (const c of incoming) {
    byTime.set(c.time, c);
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

function readStoredCoins(): CoinMeta[] {
  try {
    const raw = localStorage.getItem('cripto_coins_v1');
    if (!raw) return COINS;
    const parsed = JSON.parse(raw) as CoinMeta[];
    if (Array.isArray(parsed) && parsed.length > 0) {
      const valid = parsed.filter(
        (c) => c && typeof c.symbol === 'string' && typeof c.name === 'string',
      );
      if (valid.length > 0) return valid;
    }
  } catch {
    // Fallback to default catalog
  }
  return COINS;
}

function readStoredSymbol(coins: CoinMeta[]): CoinSymbol {
  try {
    const saved = localStorage.getItem('criptomonitor_symbol');
    if (
      saved &&
      (saved === 'USDBRL' || saved === 'USDTBRL' || coins.some((c) => c.symbol === saved))
    ) {
      return saved;
    }
  } catch {
    // Fallback when storage is unavailable
  }
  return coins[0]?.symbol ?? 'BTC';
}

function readStoredInterval(): CandleInterval {
  try {
    const saved = localStorage.getItem('cripto_interval');
    if (saved && CANDLE_INTERVALS.some((opt) => opt.value === saved)) {
      return saved as CandleInterval;
    }
  } catch {
    // Fallback when storage is unavailable
  }
  return '1d';
}

function readStoredCurrency(): CurrencyCode {
  try {
    const saved = localStorage.getItem('criptomonitor_currency');
    return saved === 'BRL' ? 'BRL' : 'USD';
  } catch {
    return 'USD';
  }
}

const VALID_TAG_COLOR_IDS = new Set<string>(TAG_COLOR_OPTIONS.map((t) => t.id));

function readStoredCoinTags(): Record<string, TagColorId> {
  try {
    const raw = localStorage.getItem('cripto_coin_tags_v1');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const next: Record<string, TagColorId> = {};
      for (const [sym, color] of Object.entries(parsed)) {
        if (typeof color === 'string' && VALID_TAG_COLOR_IDS.has(color)) {
          next[sym] = color as TagColorId;
        }
      }
      return next;
    }
  } catch {
    // Ignore storage parse error
  }
  return {};
}

function readStoredIndicators(): IndicatorSettings {
  try {
    const raw = localStorage.getItem('cripto_indicators');
    if (!raw) return DEFAULT_INDICATORS;
    const parsed = JSON.parse(raw) as Partial<IndicatorSettings>;
    return {
      bollinger: typeof parsed.bollinger === 'boolean' ? parsed.bollinger : true,
      stochRsi: typeof parsed.stochRsi === 'boolean' ? parsed.stochRsi : false,
      pivot: typeof parsed.pivot === 'boolean' ? parsed.pivot : false,
      ema: typeof parsed.ema === 'boolean' ? parsed.ema : false,
    };
  } catch {
    return DEFAULT_INDICATORS;
  }
}

function isValidChartAnchor(pt: unknown): boolean {
  if (!pt || typeof pt !== 'object') return false;
  const candidate = pt as { time?: unknown; price?: unknown };
  return (
    typeof candidate.time === 'number' &&
    Number.isFinite(candidate.time) &&
    typeof candidate.price === 'number' &&
    Number.isFinite(candidate.price) &&
    candidate.price >= 0
  );
}

function readStoredDrawings(): Record<string, ChartDrawing[]> {
  try {
    const raw = localStorage.getItem('cripto_drawings_v1');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const sanitized: Record<string, ChartDrawing[]> = {};
    for (const [key, list] of Object.entries(parsed)) {
      if (!Array.isArray(list)) continue;
      const validList: ChartDrawing[] = [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const d = item as Partial<ChartDrawing>;
        if (typeof d.id !== 'string' || !d.id.trim() || !Array.isArray(d.points)) continue;
        if (
          (d.type === 'date-range' || d.type === 'price-range' || d.type === 'trendline') &&
          d.points.length === 2 &&
          isValidChartAnchor(d.points[0]) &&
          isValidChartAnchor(d.points[1])
        ) {
          validList.push({
            id: d.id,
            type: d.type,
            points: [d.points[0], d.points[1]],
          });
        } else if (
          d.type === 'triangle' &&
          d.points.length === 3 &&
          isValidChartAnchor(d.points[0]) &&
          isValidChartAnchor(d.points[1]) &&
          isValidChartAnchor(d.points[2])
        ) {
          validList.push({
            id: d.id,
            type: 'triangle',
            points: [d.points[0], d.points[1], d.points[2]],
          });
        }
      }
      if (validList.length > 0) {
        sanitized[key] = validList;
      }
    }
    return sanitized;
  } catch {
    return {};
  }
}

function readStoredMenuSort(): UsdtMenuSort {
  try {
    const saved = localStorage.getItem('cripto_menu_sort');
    if (saved === 'gain_desc' || saved === 'loss_desc') {
      return saved;
    }
  } catch {
    // Fallback when storage is unavailable
  }
  return 'alpha';
}

function readStoredAlerts(): PriceAlert[] {
  try {
    const raw = localStorage.getItem('cripto_alerts_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const valid: PriceAlert[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const a = item as Partial<PriceAlert>;
      if (typeof a.id !== 'string' || !a.id.trim()) continue;
      if (typeof a.symbol !== 'string' || !/^[A-Z0-9]{2,15}$/.test(a.symbol.trim())) continue;
      if (typeof a.targetPrice !== 'number' || !Number.isFinite(a.targetPrice) || a.targetPrice <= 0) {
        continue;
      }
      const cond: AlertCondition = a.condition === 'below' ? 'below' : 'above';
      const curr: CurrencyCode = a.currency === 'BRL' ? 'BRL' : 'USD';
      valid.push({
        id: a.id.trim().slice(0, 64),
        symbol: a.symbol.trim(),
        targetPrice: a.targetPrice,
        currency: curr,
        condition: cond,
        soundEnabled: typeof a.soundEnabled === 'boolean' ? a.soundEnabled : true,
        enabled: typeof a.enabled === 'boolean' ? a.enabled : true,
        triggeredAt:
          typeof a.triggeredAt === 'number' && Number.isFinite(a.triggeredAt)
            ? a.triggeredAt
            : null,
        createdAt:
          typeof a.createdAt === 'number' && Number.isFinite(a.createdAt)
            ? a.createdAt
            : Date.now(),
      });
      if (valid.length >= 200) break;
    }
    return valid;
  } catch {
    return [];
  }
}

function readStoredAlertUnread(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem('cripto_alert_unread_v1');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const next: Record<string, boolean> = {};
    for (const [sym, flag] of Object.entries(parsed)) {
      if (flag === true && /^[A-Z0-9]{2,15}$/.test(sym)) {
        next[sym] = true;
      }
    }
    return next;
  } catch {
    return {};
  }
}

function readStoredPortfolio(): PortfolioEntry[] {
  try {
    const raw = localStorage.getItem('cripto_portfolio_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const valid: PortfolioEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const p = item as Partial<PortfolioEntry>;
      const sym = typeof p.symbol === 'string' ? p.symbol.trim().toUpperCase() : '';
      if (!sym || seen.has(sym) || !/^[A-Z0-9]{1,20}$/.test(sym)) continue;
      const amount = Number(p.amount);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      seen.add(sym);
      valid.push({ symbol: sym, amount });
      if (valid.length >= 200) break;
    }
    return valid;
  } catch {
    return [];
  }
}

function readStoredPortfolioHistory(): Record<string, number> {
  try {
    const raw = localStorage.getItem('cripto_portfolio_history_v1');
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const next: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0) {
        next[k] = v;
      }
    }
    return next;
  } catch {
    return {};
  }
}

function readStoredTrades(): TradingEntry[] {
  try {
    const raw = localStorage.getItem('cripto_trades_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (t): t is TradingEntry =>
        Boolean(t) &&
        typeof t === 'object' &&
        typeof (t as TradingEntry).id === 'string' &&
        typeof (t as TradingEntry).symbol === 'string' &&
        typeof (t as TradingEntry).entryPrice === 'number',
    );
  } catch {
    return [];
  }
}

function serializeConfigFields(cfg: Omit<AppConfig, 'updatedAt'>): string {
  return JSON.stringify(cfg);
}

export default function App() {
  const [coins, setCoins] = useState<CoinMeta[]>(readStoredCoins);
  const [coinTags, setCoinTags] = useState<Record<string, TagColorId>>(readStoredCoinTags);
  const [alerts, setAlerts] = useState<PriceAlert[]>(readStoredAlerts);
  const [alertModalSymbol, setAlertModalSymbol] = useState<CoinSymbol | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioEntry[]>(readStoredPortfolio);
  const [portfolioCandlesBySymbol, setPortfolioCandlesBySymbol] = useState<
    Record<string, CandlePoint[]>
  >({});
  const [portfolioHistory, setPortfolioHistory] = useState<Record<string, number>>(
    readStoredPortfolioHistory,
  );
  const [hidePortfolioValues, setHidePortfolioValues] = useState<boolean>(() => {
    try {
      return localStorage.getItem('cripto_hide_portfolio_v1') === 'true';
    } catch {
      return false;
    }
  });
  const [portfolioModalOpen, setPortfolioModalOpen] = useState<boolean>(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState<boolean>(false);
  const [trades, setTrades] = useState<TradingEntry[]>(readStoredTrades);
  const [tradingBalanceUsd, setTradingBalanceUsd] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('cripto_trading_balance_v1'));
      return Number.isFinite(saved) && saved >= 0 ? saved : 100;
    } catch {
      return 100;
    }
  });
  const [activeTab, setActiveTab] = useState<'monitor' | 'portfolio' | 'trading'>('monitor');
  const [botEnabled, setBotEnabled] = useState(false);
  const [botSymbol, setBotSymbol] = useState<CoinSymbol>(() => readStoredCoins()[0]?.symbol ?? 'BTC');
  const [botAllocPct, setBotAllocPct] = useState<25 | 50 | 100>(50);
  const [botStopLossPct, setBotStopLossPct] = useState<number>(1.5);
  const [botStartedAt, setBotStartedAt] = useState<number | null>(null);
  const [botAnalysis, setBotAnalysis] = useState<BotAnalysisSnapshot | null>(null);
  const botLastActionAtRef = useRef<number>(0);
  const [firedAlerts, setFiredAlerts] = useState<PriceAlert[]>([]);
  const [alertFlashSymbols, setAlertFlashSymbols] = useState<Record<string, number>>({});
  const [alertUnreadSymbols, setAlertUnreadSymbols] = useState<Record<string, boolean>>(
    readStoredAlertUnread,
  );
  const [selectedSymbol, setSelectedSymbol] = useState<CoinSymbol>(() =>
    readStoredSymbol(readStoredCoins()),
  );
  const [interval, setIntervalValue] = useState<CandleInterval>(readStoredInterval);
  const [currency, setCurrency] = useState<CurrencyCode>(readStoredCurrency);
  const [indicators, setIndicators] = useState<IndicatorSettings>(readStoredIndicators);
  const [drawingsByKey, setDrawingsByKey] = useState<Record<string, ChartDrawing[]>>(
    readStoredDrawings,
  );
  const [menuSort, setMenuSort] = useState<UsdtMenuSort>(readStoredMenuSort);
  const [configHydrated, setConfigHydrated] = useState<boolean>(false);

  const [tickersBySymbol, setTickersBySymbol] = useState<Record<string, TickerItem>>({});
  const [usdBrl, setUsdBrl] = useState<number>(5.75);
  const [isLiveConnected, setIsLiveConnected] = useState<boolean>(false);

  const [candles, setCandles] = useState<CandlePoint[]>([]);
  const [candlesLoading, setCandlesLoading] = useState<boolean>(true);
  const [candlesError, setCandlesError] = useState<string | null>(null);
  const [hasMoreHistory, setHasMoreHistory] = useState<boolean>(true);
  const [loadingHistory, setLoadingHistory] = useState<boolean>(false);

  const activeViewKeyRef = useRef<string>(`${selectedSymbol}:${interval}`);
  const candlesRef = useRef<CandlePoint[]>(candles);
  const hasMoreHistoryRef = useRef<boolean>(hasMoreHistory);
  const inFlightHistoryRef = useRef<string | null>(null);
  const historyCooldownUntilRef = useRef<number>(0);

  const userModifiedRef = useRef<boolean>(false);
  const lastSavedSignatureRef = useRef<string>('');
  const inFlightSaveRef = useRef<boolean>(false);
  const queuedSaveRef = useRef<boolean>(false);
  const retrySaveTimerRef = useRef<number | null>(null);
  const alertFlashTimersRef = useRef<Map<string, number>>(new Map());
  const pendingUnreadSymbolsRef = useRef<Set<string>>(new Set());

  activeViewKeyRef.current = `${selectedSymbol}:${interval}`;
  candlesRef.current = candles;
  hasMoreHistoryRef.current = hasMoreHistory;

  const currentConfigSnapshot = useMemo<Omit<AppConfig, 'updatedAt'>>(
    () => ({
      coins,
      coinTags,
      alerts,
      alertUnreadSymbols,
      portfolio,
      portfolioHistory,
      hidePortfolioValues,
      trades,
      tradingBalanceUsd,
      selectedSymbol,
      interval,
      currency,
      indicators,
      drawingsByKey,
      menuSort,
    }),
    [
      coins,
      coinTags,
      alerts,
      alertUnreadSymbols,
      portfolio,
      portfolioHistory,
      hidePortfolioValues,
      trades,
      tradingBalanceUsd,
      selectedSymbol,
      interval,
      currency,
      indicators,
      drawingsByKey,
      menuSort,
    ],
  );

  const currentConfigRef = useRef(currentConfigSnapshot);
  currentConfigRef.current = currentConfigSnapshot;

  const coinSymbolsParam = useMemo(() => {
    const syms = new Set(coins.map((c) => c.symbol));
    for (const entry of portfolio) {
      syms.add(entry.symbol);
    }
    for (const trade of trades) {
      syms.add(trade.symbol);
    }
    syms.add('USDBRL');
    syms.add('USDTBRL');
    return Array.from(syms).join(',');
  }, [coins, portfolio, trades]);

  const triggerServerSave = useCallback(async () => {
    if (inFlightSaveRef.current) {
      queuedSaveRef.current = true;
      return;
    }
    if (retrySaveTimerRef.current !== null) {
      window.clearTimeout(retrySaveTimerRef.current);
      retrySaveTimerRef.current = null;
    }

    inFlightSaveRef.current = true;
    try {
      while (true) {
        queuedSaveRef.current = false;
        const signature = serializeConfigFields(currentConfigRef.current);
        if (signature === lastSavedSignatureRef.current) {
          break;
        }
        const res = await fetch('/api/config', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: signature,
          keepalive: signature.length < 60000,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        lastSavedSignatureRef.current = signature;
      }
    } catch {
      if (retrySaveTimerRef.current === null) {
        retrySaveTimerRef.current = window.setTimeout(() => {
          retrySaveTimerRef.current = null;
          void triggerServerSave();
        }, 1500);
      }
    } finally {
      inFlightSaveRef.current = false;
      if (
        queuedSaveRef.current ||
        serializeConfigFields(currentConfigRef.current) !== lastSavedSignatureRef.current
      ) {
        if (retrySaveTimerRef.current === null) {
          void triggerServerSave();
        }
      }
    }
  }, []);

  // Load persisted config file on startup (migrating localStorage if file does not exist yet)
  useEffect(() => {
    let cancelled = false;
    const loadServerConfig = async () => {
      try {
        const res = await fetch('/api/config');
        if (!res.ok) {
          setConfigHydrated(true);
          return;
        }
        const data = (await res.json()) as { exists: boolean; config: AppConfig };
        if (cancelled) return;

        if (data.exists && data.config && !userModifiedRef.current) {
          const cfg = data.config;
          const safeCoins = Array.isArray(cfg.coins) && cfg.coins.length > 0 ? cfg.coins : COINS;
          const safeDrawings =
            cfg.drawingsByKey && typeof cfg.drawingsByKey === 'object' ? cfg.drawingsByKey : {};
          const safeIndicators =
            cfg.indicators && typeof cfg.indicators === 'object'
              ? cfg.indicators
              : DEFAULT_INDICATORS;
          const hydratedSnapshot: Omit<AppConfig, 'updatedAt'> = {
            coins: safeCoins,
            coinTags: cfg.coinTags ?? {},
            alerts: Array.isArray(cfg.alerts) ? cfg.alerts : [],
            alertUnreadSymbols:
              cfg.alertUnreadSymbols && typeof cfg.alertUnreadSymbols === 'object'
                ? cfg.alertUnreadSymbols
                : {},
            portfolio: Array.isArray(cfg.portfolio) ? cfg.portfolio : [],
            portfolioHistory:
              cfg.portfolioHistory && typeof cfg.portfolioHistory === 'object'
                ? cfg.portfolioHistory
                : {},
            hidePortfolioValues: Boolean(cfg.hidePortfolioValues),
            trades: Array.isArray(cfg.trades) ? cfg.trades : [],
            tradingBalanceUsd:
              typeof cfg.tradingBalanceUsd === 'number' &&
              Number.isFinite(cfg.tradingBalanceUsd) &&
              cfg.tradingBalanceUsd >= 0
                ? cfg.tradingBalanceUsd
                : 100,
            selectedSymbol: cfg.selectedSymbol ?? safeCoins[0].symbol,
            interval: cfg.interval ?? '1d',
            currency: cfg.currency === 'BRL' ? 'BRL' : 'USD',
            indicators: safeIndicators,
            drawingsByKey: safeDrawings,
            menuSort: cfg.menuSort ?? 'alpha',
          };
          lastSavedSignatureRef.current = serializeConfigFields(hydratedSnapshot);

          setCoins(hydratedSnapshot.coins);
          setCoinTags(hydratedSnapshot.coinTags);
          setAlerts(hydratedSnapshot.alerts);
          setAlertUnreadSymbols(hydratedSnapshot.alertUnreadSymbols ?? {});
          setPortfolio(hydratedSnapshot.portfolio ?? []);
          setPortfolioHistory(hydratedSnapshot.portfolioHistory ?? {});
          setHidePortfolioValues(Boolean(hydratedSnapshot.hidePortfolioValues));
          setTrades(hydratedSnapshot.trades ?? []);
          setTradingBalanceUsd(hydratedSnapshot.tradingBalanceUsd ?? 100);
          setSelectedSymbol(hydratedSnapshot.selectedSymbol);
          setIntervalValue(hydratedSnapshot.interval);
          setCurrency(hydratedSnapshot.currency);
          setIndicators(hydratedSnapshot.indicators);
          setDrawingsByKey(hydratedSnapshot.drawingsByKey);
          setMenuSort(hydratedSnapshot.menuSort);
        } else if (!data.exists) {
          await triggerServerSave();
        }
      } catch {
        // Fallback smoothly to localStorage
      } finally {
        if (!cancelled) {
          setConfigHydrated(true);
        }
      }
    };

    void loadServerConfig();
    return () => {
      cancelled = true;
    };
  }, [triggerServerSave]);

  // Mirror all settings to localStorage immediately
  useEffect(() => {
    try {
      localStorage.setItem('cripto_coins_v1', JSON.stringify(coins));
    } catch {
      // Ignore storage quota errors
    }
  }, [coins]);

  useEffect(() => {
    try {
      localStorage.setItem('cripto_coin_tags_v1', JSON.stringify(coinTags));
    } catch {
      // Ignore storage quota errors
    }
  }, [coinTags]);

  useEffect(() => {
    try {
      localStorage.setItem('criptomonitor_symbol', selectedSymbol);
    } catch {
      // Ignore storage quota errors
    }
  }, [selectedSymbol]);

  useEffect(() => {
    try {
      localStorage.setItem('cripto_interval', interval);
    } catch {
      // Ignore storage quota errors
    }
  }, [interval]);

  useEffect(() => {
    try {
      localStorage.setItem('criptomonitor_currency', currency);
    } catch {
      // Ignore storage quota errors
    }
  }, [currency]);

  useEffect(() => {
    try {
      localStorage.setItem('cripto_indicators', JSON.stringify(indicators));
    } catch {
      // Ignore storage quota errors
    }
  }, [indicators]);

  useEffect(() => {
    try {
      localStorage.setItem('cripto_drawings_v1', JSON.stringify(drawingsByKey));
    } catch {
      // Ignore storage quota errors
    }
  }, [drawingsByKey]);

  useEffect(() => {
    try {
      localStorage.setItem('cripto_menu_sort', menuSort);
    } catch {
      // Ignore storage quota errors
    }
  }, [menuSort]);

  useEffect(() => {
    try {
      localStorage.setItem('cripto_alerts_v1', JSON.stringify(alerts));
    } catch {
      // Ignore storage quota errors
    }
  }, [alerts]);

  useEffect(() => {
    try {
      localStorage.setItem('cripto_portfolio_v1', JSON.stringify(portfolio));
    } catch {
      // Ignore storage quota errors
    }
  }, [portfolio]);

  useEffect(() => {
    try {
      localStorage.setItem('cripto_portfolio_history_v1', JSON.stringify(portfolioHistory));
    } catch {
      // Ignore storage quota errors
    }
  }, [portfolioHistory]);

  const portfolioSymbolsKey = useMemo(
    () => portfolio.map((p) => p.symbol).sort().join(','),
    [portfolio],
  );

  // Pre-fetch 30-day daily candles for portfolio coins so switching to the Portfolio tab is instant
  useEffect(() => {
    if (!portfolioSymbolsKey) {
      setPortfolioCandlesBySymbol({});
      return;
    }
    const symbols = portfolioSymbolsKey.split(',').filter(Boolean);
    let cancelled = false;

    void Promise.all(
      symbols.map(async (sym) => {
        try {
          const res = await fetch(`/api/candles/${encodeURIComponent(sym)}?interval=1d&limit=31`);
          if (!res.ok) return [sym, [] as CandlePoint[]] as const;
          const data = (await res.json()) as CandlesResponse;
          return [sym, Array.isArray(data.candles) ? data.candles : ([] as CandlePoint[])] as const;
        } catch {
          return [sym, [] as CandlePoint[]] as const;
        }
      }),
    ).then((results) => {
      if (cancelled) return;
      const next: Record<string, CandlePoint[]> = {};
      for (const [sym, list] of results) {
        next[sym] = list;
      }
      setPortfolioCandlesBySymbol(next);
    });

    return () => {
      cancelled = true;
    };
  }, [portfolioSymbolsKey]);

  // Record today's portfolio total USD snapshot for 1-day comparison
  useEffect(() => {
    if (portfolio.length === 0) return;
    let total = 0;
    let hasAnyPrice = false;
    for (const entry of portfolio) {
      const price = tickersBySymbol[entry.symbol]?.price ?? 0;
      if (price > 0) {
        hasAnyPrice = true;
        total += entry.amount * price;
      }
    }
    if (!hasAnyPrice || total <= 0) return;

    const todayKey = new Date().toISOString().slice(0, 10);
    setPortfolioHistory((prev) => {
      const existing = prev[todayKey];
      if (existing !== undefined && Math.abs(existing - total) < 0.01) {
        return prev;
      }
      const next: Record<string, number> = { ...prev, [todayKey]: Number(total.toFixed(2)) };
      const keys = Object.keys(next).sort();
      if (keys.length > 90) {
        for (const oldKey of keys.slice(0, keys.length - 90)) {
          delete next[oldKey];
        }
      }
      return next;
    });
  }, [portfolio, tickersBySymbol]);

  useEffect(() => {
    try {
      localStorage.setItem('cripto_hide_portfolio_v1', String(hidePortfolioValues));
    } catch {
      // Ignore storage quota errors
    }
  }, [hidePortfolioValues]);

  useEffect(() => {
    try {
      localStorage.setItem('cripto_trades_v1', JSON.stringify(trades));
    } catch {
      // Ignore storage quota errors
    }
  }, [trades]);

  useEffect(() => {
    try {
      localStorage.setItem('cripto_trading_balance_v1', String(tradingBalanceUsd));
    } catch {
      // Ignore storage quota errors
    }
  }, [tradingBalanceUsd]);

  useEffect(() => {
    try {
      localStorage.setItem('cripto_alert_unread_v1', JSON.stringify(alertUnreadSymbols));
    } catch {
      // Ignore storage quota errors
    }
  }, [alertUnreadSymbols]);

  useEffect(() => {
    document.title = `CriptoMonitor v${pkg.version} — Painel de Cotações em Tempo Real`;
  }, []);

  useEffect(() => bindAudioUnlockOnce(), []);

  useEffect(() => {
    const timersMap = alertFlashTimersRef.current;
    return () => {
      for (const timerId of timersMap.values()) {
        window.clearTimeout(timerId);
      }
      timersMap.clear();
    };
  }, []);

  const triggerCoinAlertFlash = useCallback((symbol: CoinSymbol) => {
    const existing = alertFlashTimersRef.current.get(symbol);
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }

    pendingUnreadSymbolsRef.current.add(symbol);

    setAlertFlashSymbols((prev) => ({
      ...prev,
      [symbol]: Date.now(),
    }));

    const timerId = window.setTimeout(() => {
      alertFlashTimersRef.current.delete(symbol);
      setAlertFlashSymbols((prev) => {
        if (!(symbol in prev)) return prev;
        const next = { ...prev };
        delete next[symbol];
        return next;
      });
      if (pendingUnreadSymbolsRef.current.has(symbol)) {
        pendingUnreadSymbolsRef.current.delete(symbol);
        setAlertUnreadSymbols((prev) =>
          prev[symbol] ? prev : { ...prev, [symbol]: true },
        );
      }
    }, 5000);

    alertFlashTimersRef.current.set(symbol, timerId);
  }, []);

  // Evaluate armed price alerts against live ticker updates and fire system sound + 5s red flash
  useEffect(() => {
    const armed = alerts.filter((a) => a.enabled && a.triggeredAt === null);
    if (armed.length === 0) return;

    const triggeredIds = new Set<string>();
    const newlyTriggered: PriceAlert[] = [];
    const now = Date.now();

    for (const alert of armed) {
      const ticker = tickersBySymbol[alert.symbol];
      if (!ticker || !Number.isFinite(ticker.price) || ticker.price <= 0) continue;

      const isBrlOnly = alert.symbol === 'USDBRL' || alert.symbol === 'USDTBRL';
      const currentValue = isBrlOnly
        ? ticker.price
        : alert.currency === 'BRL'
          ? ticker.price * usdBrl
          : ticker.price;

      const hit =
        alert.condition === 'above'
          ? currentValue >= alert.targetPrice
          : currentValue <= alert.targetPrice;

      if (hit) {
        triggeredIds.add(alert.id);
        newlyTriggered.push({
          ...alert,
          enabled: false,
          triggeredAt: now,
        });
      }
    }

    if (triggeredIds.size === 0) return;

    userModifiedRef.current = true;
    setAlerts((prev) =>
      prev.map((a) =>
        triggeredIds.has(a.id) ? { ...a, enabled: false, triggeredAt: now } : a,
      ),
    );
    setFiredAlerts((prev) => [...newlyTriggered, ...prev].slice(0, 5));

    for (const triggered of newlyTriggered) {
      triggerCoinAlertFlash(triggered.symbol);
    }

    if (newlyTriggered.some((a) => a.soundEnabled)) {
      void playAlertSound(true);
    }
  }, [alerts, tickersBySymbol, usdBrl, triggerCoinAlertFlash]);

  // Immediate auto-save to server config file on every UI interaction
  useEffect(() => {
    if (!configHydrated) return;
    const signature = serializeConfigFields(currentConfigSnapshot);
    if (signature === lastSavedSignatureRef.current) return;
    void triggerServerSave();
  }, [configHydrated, currentConfigSnapshot, triggerServerSave]);

  // Flush any pending unsaved settings when switching tabs, hiding, or refreshing
  useEffect(() => {
    const flushConfig = () => {
      const signature = serializeConfigFields(currentConfigRef.current);
      if (signature === lastSavedSignatureRef.current) return;
      if (signature.length < 60000 && typeof navigator.sendBeacon === 'function') {
        const queued = navigator.sendBeacon(
          '/api/config',
          new Blob([signature], { type: 'application/json' }),
        );
        if (queued) {
          lastSavedSignatureRef.current = signature;
          return;
        }
      }
      void fetch('/api/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: signature,
        keepalive: signature.length < 60000,
      })
        .then((res) => {
          if (res.ok) {
            lastSavedSignatureRef.current = signature;
          }
        })
        .catch(() => {
          // Already mirrored in localStorage
        });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushConfig();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', flushConfig);
    window.addEventListener('beforeunload', flushConfig);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', flushConfig);
      window.removeEventListener('beforeunload', flushConfig);
      if (retrySaveTimerRef.current !== null) {
        window.clearTimeout(retrySaveTimerRef.current);
        retrySaveTimerRef.current = null;
      }
    };
  }, []);

  const applyTickerPayload = useCallback((payload: TickerStreamPayload) => {
    setTickersBySymbol((prev) => {
      const next = { ...prev };
      for (const item of payload.tickers) {
        next[item.symbol] = item;
      }
      return next;
    });
    if (Number.isFinite(payload.usdBrl) && payload.usdBrl > 0) {
      setUsdBrl(payload.usdBrl);
    }
  }, []);

  const fetchTickers = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/tickers?symbols=${encodeURIComponent(coinSymbolsParam)}`,
      );
      if (!res.ok) return;
      const data = (await res.json()) as TickerStreamPayload;
      applyTickerPayload(data);
    } catch {
      // Handled gracefully by SSE reconnect or next poll
    }
  }, [applyTickerPayload, coinSymbolsParam]);

  const fetchCandles = useCallback(
    async (symbol: CoinSymbol, iv: CandleInterval, silent = false) => {
      const viewKey = `${symbol}:${iv}`;
      if (!silent) {
        setCandles([]);
        setCandlesLoading(true);
        setCandlesError(null);
        setHasMoreHistory(true);
        setLoadingHistory(false);
        inFlightHistoryRef.current = null;
        historyCooldownUntilRef.current = 0;
      }
      try {
        const res = await fetch(`/api/candles/${symbol}?interval=${encodeURIComponent(iv)}`);
        if (!res.ok) {
          throw new Error('Não foi possível carregar o histórico de velas.');
        }
        const data = (await res.json()) as CandlesResponse;
        if (activeViewKeyRef.current !== viewKey) return;

        if (silent) {
          setCandles((prev) => mergeCandles(prev, data.candles));
        } else {
          setCandles(data.candles);
          setHasMoreHistory(data.hasMore ?? data.candles.length > 0);
        }
        setCandlesError(null);
      } catch (err) {
        if (activeViewKeyRef.current !== viewKey) return;
        if (!silent) {
          const msg =
            err instanceof Error
              ? err.message
              : 'Erro ao carregar velas.';
          setCandlesError(msg);
        }
      } finally {
        if (!silent && activeViewKeyRef.current === viewKey) {
          setCandlesLoading(false);
        }
      }
    },
    [],
  );

  const loadOlderHistory = useCallback(async () => {
    const currentCandles = candlesRef.current;
    if (
      candlesLoading ||
      currentCandles.length === 0 ||
      !hasMoreHistoryRef.current ||
      Date.now() < historyCooldownUntilRef.current
    ) {
      return;
    }

    const symbol = selectedSymbol;
    const iv = interval;
    const viewKey = `${symbol}:${iv}`;
    const earliestTime = currentCandles[0].time;
    const requestKey = `${viewKey}:${earliestTime}`;

    if (inFlightHistoryRef.current === requestKey) {
      return;
    }

    inFlightHistoryRef.current = requestKey;
    setLoadingHistory(true);

    try {
      const res = await fetch(
        `/api/candles/${symbol}?interval=${encodeURIComponent(iv)}&before=${earliestTime}&limit=1000`,
      );
      if (!res.ok) {
        throw new Error('Não foi possível carregar histórico anterior.');
      }
      const data = (await res.json()) as CandlesResponse;
      if (activeViewKeyRef.current !== viewKey) return;

      const olderCandles = data.candles.filter((c) => c.time < earliestTime);
      if (olderCandles.length === 0) {
        setHasMoreHistory(false);
        return;
      }

      setCandles((prev) => mergeCandles(prev, olderCandles));
      if (data.hasMore === false) {
        setHasMoreHistory(false);
      }
    } catch {
      if (activeViewKeyRef.current === viewKey) {
        historyCooldownUntilRef.current = Date.now() + 4000;
      }
    } finally {
      if (inFlightHistoryRef.current === requestKey) {
        inFlightHistoryRef.current = null;
      }
      if (activeViewKeyRef.current === viewKey) {
        setLoadingHistory(false);
      }
    }
  }, [selectedSymbol, interval, candlesLoading]);

  // Initial candles load & updates on symbol/interval switch + background sync
  useEffect(() => {
    void fetchCandles(selectedSymbol, interval, false);
    const refreshMs =
      interval === '1m' || interval === '5m'
        ? 4000
        : interval === '15m' || interval === '30m' || interval === '1h'
          ? 8000
          : 15000;
    const refreshTimer = window.setInterval(() => {
      void fetchCandles(selectedSymbol, interval, true);
    }, refreshMs);
    return () => window.clearInterval(refreshTimer);
  }, [selectedSymbol, interval, fetchCandles]);

  // Real-time SSE stream for live prices across all displayed coins
  useEffect(() => {
    let closed = false;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;

    void fetchTickers();

    const eventSource = new EventSource(
      `/api/stream?symbols=${encodeURIComponent(coinSymbolsParam)}`,
    );

    eventSource.addEventListener('open', () => {
      if (!closed) setIsLiveConnected(true);
    });

    eventSource.addEventListener('ticker', (event) => {
      if (closed) return;
      try {
        const payload = JSON.parse((event as MessageEvent).data) as TickerStreamPayload;
        applyTickerPayload(payload);
        setIsLiveConnected(true);
      } catch {
        // Ignore malformed frame
      }
    });

    eventSource.onerror = () => {
      if (closed) return;
      setIsLiveConnected(false);
      if (!fallbackTimer) {
        fallbackTimer = setInterval(() => {
          void fetchTickers();
        }, 4000);
      }
    };

    return () => {
      closed = true;
      eventSource.close();
      if (fallbackTimer) clearInterval(fallbackTimer);
    };
  }, [applyTickerPayload, fetchTickers, coinSymbolsParam]);

  const handleSelectSymbol = useCallback((symbol: CoinSymbol) => {
    userModifiedRef.current = true;
    setSelectedSymbol(symbol);
    pendingUnreadSymbolsRef.current.delete(symbol);
    setAlertUnreadSymbols((prev) => {
      if (!prev[symbol]) return prev;
      const next = { ...prev };
      delete next[symbol];
      return next;
    });
  }, []);

  const handleIntervalChange = useCallback((nextInterval: CandleInterval) => {
    userModifiedRef.current = true;
    setIntervalValue(nextInterval);
  }, []);

  const handleCurrencyChange = useCallback((nextCurrency: CurrencyCode) => {
    userModifiedRef.current = true;
    setCurrency(nextCurrency);
  }, []);

  const handleIndicatorsChange: React.Dispatch<React.SetStateAction<IndicatorSettings>> =
    useCallback((action) => {
      userModifiedRef.current = true;
      setIndicators(action);
    }, []);

  const handleDrawingsByKeyChange: React.Dispatch<
    React.SetStateAction<Record<string, ChartDrawing[]>>
  > = useCallback((action) => {
    userModifiedRef.current = true;
    setDrawingsByKey(action);
  }, []);

  const handleMenuSortChange = useCallback((sort: UsdtMenuSort) => {
    userModifiedRef.current = true;
    setMenuSort(sort);
  }, []);

  const handleAddCoin = useCallback((pair: BinanceUsdtPair) => {
    userModifiedRef.current = true;
    setCoins((prev) => {
      if (prev.some((c) => c.symbol === pair.symbol)) return prev;
      return [
        ...prev,
        {
          symbol: pair.symbol,
          name: pair.symbol,
          pair: `${pair.symbol}/USDT`,
        },
      ];
    });
    setTickersBySymbol((prev) => {
      if (prev[pair.symbol]) return prev;
      return {
        ...prev,
        [pair.symbol]: {
          symbol: pair.symbol,
          name: pair.symbol,
          price: pair.price,
          change24h: pair.change24h,
          high24h: pair.price,
          low24h: pair.price,
          volume24h: pair.quoteVolume,
          updatedAt: Date.now(),
        },
      };
    });
  }, []);

  const handleRemoveCoin = useCallback((symbol: CoinSymbol) => {
    userModifiedRef.current = true;
    setCoins((prev) => {
      if (prev.length <= 1) return prev;
      return prev.filter((c) => c.symbol !== symbol);
    });
  }, []);

  const handleSetCoinTag = useCallback(
    (symbol: CoinSymbol, color: TagColorId | null) => {
      userModifiedRef.current = true;
      setCoinTags((prev) => {
        const next = { ...prev };
        if (color === null || prev[symbol] === color) {
          delete next[symbol];
        } else {
          next[symbol] = color;
        }
        return next;
      });
    },
    [],
  );

  const handleReorderCoins = useCallback(
    (sourceSymbol: CoinSymbol, targetSymbol: CoinSymbol) => {
      if (sourceSymbol === targetSymbol) return;
      userModifiedRef.current = true;
      setCoins((prev) => {
        const fromIdx = prev.findIndex((c) => c.symbol === sourceSymbol);
        const toIdx = prev.findIndex((c) => c.symbol === targetSymbol);
        if (fromIdx === -1 || toIdx === -1 || fromIdx === toIdx) return prev;
        const next = prev.slice();
        const [moved] = next.splice(fromIdx, 1);
        next.splice(toIdx, 0, moved);
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    const isDollarPair = selectedSymbol === 'USDBRL' || selectedSymbol === 'USDTBRL';
    if (!isDollarPair && coins.length > 0 && !coins.some((c) => c.symbol === selectedSymbol)) {
      setSelectedSymbol(coins[0].symbol);
    }
  }, [coins, selectedSymbol]);

  const selectedCoin = useMemo<CoinMeta>(() => {
    if (selectedSymbol === 'USDBRL') {
      return {
        symbol: 'USDBRL',
        name: 'Dólar Brasileiro',
        pair: 'USD/BRL',
        quoteCurrency: 'BRL',
      };
    }
    if (selectedSymbol === 'USDTBRL') {
      return {
        symbol: 'USDTBRL',
        name: 'Dólar USDT',
        pair: 'USDT/BRL',
        quoteCurrency: 'BRL',
      };
    }
    return coins.find((c) => c.symbol === selectedSymbol) ?? coins[0] ?? COINS[0];
  }, [coins, selectedSymbol]);

  const handleOpenAlertManager = useCallback((symbol: CoinSymbol) => {
    setAlertModalSymbol(symbol);
  }, []);

  const handleCreateAlert = useCallback(
    (input: {
      symbol: CoinSymbol;
      targetPrice: number;
      currency: CurrencyCode;
      condition: AlertCondition;
      soundEnabled: boolean;
    }) => {
      userModifiedRef.current = true;
      const id =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `alert-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const nextAlert: PriceAlert = {
        id,
        symbol: input.symbol,
        targetPrice: input.targetPrice,
        currency: input.currency,
        condition: input.condition,
        soundEnabled: input.soundEnabled,
        enabled: true,
        triggeredAt: null,
        createdAt: Date.now(),
      };
      setAlerts((prev) => [nextAlert, ...prev].slice(0, 200));
    },
    [],
  );

  const handleToggleAlert = useCallback((id: string) => {
    userModifiedRef.current = true;
    setAlerts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)),
    );
  }, []);

  const handleRearmAlert = useCallback((id: string) => {
    userModifiedRef.current = true;
    setAlerts((prev) =>
      prev.map((a) => (a.id === id ? { ...a, enabled: true, triggeredAt: null } : a)),
    );
    setFiredAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const handleDeleteAlert = useCallback((id: string) => {
    userModifiedRef.current = true;
    setAlerts((prev) => prev.filter((a) => a.id !== id));
    setFiredAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const handleDismissFiredAlert = useCallback((id: string) => {
    setFiredAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const handleUpsertPortfolioEntry = useCallback((symbol: CoinSymbol, amount: number) => {
    userModifiedRef.current = true;
    const normalizedSym = symbol.trim().toUpperCase();
    setPortfolio((prev) => {
      const idx = prev.findIndex((p) => p.symbol === normalizedSym);
      if (idx !== -1) {
        const next = prev.slice();
        next[idx] = { symbol: normalizedSym, amount };
        return next;
      }
      return [...prev, { symbol: normalizedSym, amount }];
    });
  }, []);

  const handleRemovePortfolioEntry = useCallback((symbol: CoinSymbol) => {
    userModifiedRef.current = true;
    setPortfolio((prev) => prev.filter((p) => p.symbol !== symbol));
  }, []);

  const handleAddTrade = useCallback((input: Omit<TradingEntry, 'id'>) => {
    userModifiedRef.current = true;
    const id =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `trade-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setTrades((prev) => [{ id, ...input }, ...prev]);
  }, []);

  const handleUpdateTrade = useCallback((updated: TradingEntry) => {
    userModifiedRef.current = true;
    setTrades((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  }, []);

  const handleDeleteTrade = useCallback((id: string) => {
    userModifiedRef.current = true;
    setTrades((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Trading Bot: 5m market analysis loop (persists across tab switches)
  useEffect(() => {
    if (!botEnabled) return;
    let cancelled = false;

    const analyzeMarket = async () => {
      try {
        const res = await fetch(`/api/candles/${encodeURIComponent(botSymbol)}?interval=5m&limit=60`);
        if (!res.ok || cancelled) return;
        const data = (await res.json()) as CandlesResponse;
        const candlesList: CandlePoint[] = Array.isArray(data.candles) ? data.candles : [];
        if (candlesList.length < 22 || cancelled) return;

        const livePrice = tickersBySymbol[botSymbol]?.price ?? candlesList[candlesList.length - 1].close;
        const enriched = computeIndicators(candlesList);
        const last = enriched[enriched.length - 1];
        const prev = enriched[enriched.length - 2];

        const rsiK = last.stochRsi?.k ?? null;
        const rsiD = last.stochRsi?.d ?? null;
        const prevK = prev?.stochRsi?.k ?? null;
        const ema20 = last.ema ?? null;
        const bbLower = last.bb?.lower ?? null;
        const bbMiddle = last.bb?.middle ?? null;
        const bbUpper = last.bb?.upper ?? null;

        const bandSpreadPct =
          bbUpper && bbLower && bbMiddle && bbMiddle > 0
            ? ((bbUpper - bbLower) / bbMiddle) * 100
            : 2.0;
        const targetPct = Number(Math.max(0.8, Math.min(2.5, bandSpreadPct * 0.45)).toFixed(2));

        let signal: 'buy' | 'wait' = 'wait';
        let reason = 'Aguardando ponto ideal de entrada...';

        const oversoldBounce =
          rsiK !== null &&
          rsiK < 28 &&
          bbLower !== null &&
          livePrice <= bbLower * 1.006;

        const momentumBreakout =
          rsiK !== null &&
          rsiD !== null &&
          rsiK > rsiD &&
          rsiK >= 28 &&
          rsiK <= 55 &&
          ema20 !== null &&
          livePrice > ema20 &&
          (bbUpper === null || livePrice < bbUpper * 0.995);

        if (oversoldBounce) {
          signal = 'buy';
          reason = 'Sobre-venda (Stoch RSI) + suporte na Banda Inferior';
        } else if (momentumBreakout) {
          signal = 'buy';
          reason = 'Momentum de alta acima da EMA 20';
        }

        if (!cancelled) {
          setBotAnalysis({
            rsiK,
            rsiD,
            ema20,
            bbLower,
            bbUpper,
            targetPct,
            signal,
            reason,
            updatedAt: Date.now(),
          });
        }

        const hasOpenBotTrade = trades.some(
          (t) => t.isBot && t.status === 'em_execucao',
        );
        const now = Date.now();
        if (
          signal === 'buy' &&
          !hasOpenBotTrade &&
          tradingBalanceUsd >= 5 &&
          now - botLastActionAtRef.current > 10000
        ) {
          const allocatedUsd = Number(
            Math.min(tradingBalanceUsd, Math.max(5, (tradingBalanceUsd * botAllocPct) / 100)).toFixed(2),
          );
          botLastActionAtRef.current = now;
          userModifiedRef.current = true;
          setTradingBalanceUsd((prev) => Math.max(0, Number((prev - allocatedUsd).toFixed(2))));
          handleAddTrade({
            symbol: botSymbol,
            entryPrice: livePrice,
            exitPrice: null,
            targetGainPct: targetPct,
            allocatedUsd,
            isBot: true,
            status: 'em_execucao',
            createdAt: new Date().toISOString(),
          });
        }
      } catch {
        // Ignore transient network errors
      }
    };

    void analyzeMarket();
    const timer = window.setInterval(() => {
      void analyzeMarket();
    }, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [botEnabled, botSymbol, botAllocPct, trades, tradingBalanceUsd, tickersBySymbol, handleAddTrade]);

  // Trading Bot: 0.5s live Take Profit / Stop Loss monitor (persists across tab switches)
  useEffect(() => {
    if (!botEnabled) return;
    const openBotTrades = trades.filter(
      (t) => t.isBot && t.status === 'em_execucao' && t.exitPrice === null,
    );
    if (openBotTrades.length === 0) return;

    for (const trade of openBotTrades) {
      const livePrice = tickersBySymbol[trade.symbol]?.price;
      if (!livePrice || livePrice <= 0 || trade.entryPrice <= 0) continue;
      const gainPct = ((livePrice - trade.entryPrice) / trade.entryPrice) * 100;

      if (gainPct >= trade.targetGainPct || gainPct <= -botStopLossPct) {
        const allocated = trade.allocatedUsd ?? 0;
        const returnedUsd = allocated * (1 + gainPct / 100);
        if (allocated > 0) {
          userModifiedRef.current = true;
          setTradingBalanceUsd((prev) => Math.max(0, Number((prev + returnedUsd).toFixed(2))));
        }
        handleUpdateTrade({
          ...trade,
          exitPrice: livePrice,
          status: 'concluido',
        });
      }
    }
  }, [botEnabled, trades, tickersBySymbol, botStopLossPct, handleUpdateTrade]);

  const handleRestoreBackup = useCallback(async (rawConfig: unknown): Promise<boolean> => {
    if (!rawConfig || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
      return false;
    }
    const candidate = rawConfig as Partial<AppConfig>;
    if (!Array.isArray(candidate.coins) || candidate.coins.length === 0) {
      return false;
    }

    try {
      const res = await fetch('/api/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(rawConfig),
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { ok?: boolean; config?: AppConfig };
      const cfg = data.config ?? (candidate as AppConfig);

      const safeCoins = Array.isArray(cfg.coins) && cfg.coins.length > 0 ? cfg.coins : COINS;
      const safeDrawings =
        cfg.drawingsByKey && typeof cfg.drawingsByKey === 'object' ? cfg.drawingsByKey : {};
      const safeIndicators =
        cfg.indicators && typeof cfg.indicators === 'object'
          ? cfg.indicators
          : DEFAULT_INDICATORS;

      const restoredSnapshot: Omit<AppConfig, 'updatedAt'> = {
        coins: safeCoins,
        coinTags: cfg.coinTags ?? {},
        alerts: Array.isArray(cfg.alerts) ? cfg.alerts : [],
        alertUnreadSymbols:
          cfg.alertUnreadSymbols && typeof cfg.alertUnreadSymbols === 'object'
            ? cfg.alertUnreadSymbols
            : {},
        portfolio: Array.isArray(cfg.portfolio) ? cfg.portfolio : [],
        portfolioHistory:
          cfg.portfolioHistory && typeof cfg.portfolioHistory === 'object'
            ? cfg.portfolioHistory
            : {},
        hidePortfolioValues: Boolean(cfg.hidePortfolioValues),
        trades: Array.isArray(cfg.trades) ? cfg.trades : [],
        tradingBalanceUsd:
          typeof cfg.tradingBalanceUsd === 'number' &&
          Number.isFinite(cfg.tradingBalanceUsd) &&
          cfg.tradingBalanceUsd >= 0
            ? cfg.tradingBalanceUsd
            : 100,
        selectedSymbol: cfg.selectedSymbol ?? safeCoins[0].symbol,
        interval: cfg.interval ?? '1d',
        currency: cfg.currency === 'BRL' ? 'BRL' : 'USD',
        indicators: safeIndicators,
        drawingsByKey: safeDrawings,
        menuSort: cfg.menuSort ?? 'alpha',
      };

      userModifiedRef.current = true;
      lastSavedSignatureRef.current = serializeConfigFields(restoredSnapshot);

      setCoins(restoredSnapshot.coins);
      setCoinTags(restoredSnapshot.coinTags);
      setAlerts(restoredSnapshot.alerts);
      setAlertUnreadSymbols(restoredSnapshot.alertUnreadSymbols ?? {});
      setPortfolio(restoredSnapshot.portfolio ?? []);
      setPortfolioHistory(restoredSnapshot.portfolioHistory ?? {});
      setHidePortfolioValues(Boolean(restoredSnapshot.hidePortfolioValues));
      setTrades(restoredSnapshot.trades ?? []);
      setTradingBalanceUsd(restoredSnapshot.tradingBalanceUsd ?? 100);
      setSelectedSymbol(restoredSnapshot.selectedSymbol);
      setIntervalValue(restoredSnapshot.interval);
      setCurrency(restoredSnapshot.currency);
      setIndicators(restoredSnapshot.indicators);
      setDrawingsByKey(restoredSnapshot.drawingsByKey);
      setMenuSort(restoredSnapshot.menuSort);
      return true;
    } catch {
      return false;
    }
  }, []);

  const activeAlertsCount = useMemo(
    () => alerts.filter((a) => a.enabled && a.triggeredAt === null).length,
    [alerts],
  );

  return (
    <div className="flex min-h-dvh w-full flex-col bg-[#111113] text-[#F4F4F5] md:h-dvh md:overflow-hidden">
      {/* Top Navigation Tabs + Right Action Buttons */}
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-[#27272A] px-2.5 py-2 sm:px-3">
        <nav
          role="tablist"
          aria-label="Painéis principais"
          className="inline-flex items-center gap-1 rounded-lg border border-[#27272A] bg-[#18181B] p-1"
        >
          {(
            [
              { id: 'monitor', label: 'Monitor' },
              { id: 'portfolio', label: 'Portfolio' },
              { id: 'trading', label: 'Trading' },
            ] as const
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3B82F6] ${
                  isActive
                    ? 'bg-[#2563EB] text-white shadow-sm'
                    : 'text-[#A1A1AA] hover:bg-[#202026] hover:text-[#F4F4F5]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleOpenAlertManager(selectedSymbol)}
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
            className={`relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
              activeAlertsCount > 0
                ? 'border-[#3B82F6]/45 bg-[#3B82F6]/12 text-[#60A5FA] hover:border-[#3B82F6]/70 hover:bg-[#3B82F6]/20'
                : 'border-[#27272A] bg-[#18181B] text-[#E4E4E7] hover:border-[#3F3F46] hover:bg-[#202024]'
            }`}
          >
            <Bell className="h-4 w-4" aria-hidden="true" />
            {activeAlertsCount > 0 && (
              <span
                aria-hidden="true"
                className="absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[#60A5FA]"
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            aria-label="Abrir configurações"
            title="Configurações"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#27272A] bg-[#18181B] text-[#E4E4E7] transition-colors duration-150 hover:border-[#3F3F46] hover:bg-[#202024] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex min-h-0 w-full flex-1 flex-col gap-3 p-2.5 sm:p-3 md:flex-row md:items-stretch">
        {activeTab === 'monitor' && (
          <>
            <CoinSidebar
              coins={coins}
              coinTags={coinTags}
              tickersBySymbol={tickersBySymbol}
              selectedSymbol={selectedSymbol}
              onSelectSymbol={handleSelectSymbol}
              onAddCoin={handleAddCoin}
              onRemoveCoin={handleRemoveCoin}
              onSetCoinTag={handleSetCoinTag}
              onReorderCoins={handleReorderCoins}
              onOpenAlertManager={handleOpenAlertManager}
              alertFlashSymbols={alertFlashSymbols}
              alertUnreadSymbols={alertUnreadSymbols}
              currency={currency}
              usdBrl={usdBrl}
              menuSort={menuSort}
              onMenuSortChange={handleMenuSortChange}
            />

            <div className="flex min-h-[60dvh] w-full min-w-0 flex-1 flex-col md:h-full md:min-h-0">
              <DailyCandlestickChart
                coin={selectedCoin}
                ticker={tickersBySymbol[selectedSymbol]}
                candles={candles}
                loading={candlesLoading}
                loadingHistory={loadingHistory}
                hasMoreHistory={hasMoreHistory}
                error={candlesError}
                interval={interval}
                onIntervalChange={handleIntervalChange}
                currency={currency}
                onCurrencyChange={handleCurrencyChange}
                usdBrl={usdBrl}
                onRetry={() => void fetchCandles(selectedSymbol, interval)}
                onLoadMoreHistory={() => void loadOlderHistory()}
                isLiveConnected={isLiveConnected}
                indicators={indicators}
                onIndicatorsChange={handleIndicatorsChange}
                drawingsByKey={drawingsByKey}
                onDrawingsByKeyChange={handleDrawingsByKeyChange}
                activeAlertsCount={activeAlertsCount}
                onOpenAlerts={() => handleOpenAlertManager(selectedSymbol)}
              />
            </div>
          </>
        )}

        {activeTab === 'portfolio' && (
          <PortfolioPanel
            portfolio={portfolio}
            portfolioHistory={portfolioHistory}
            candlesBySymbol={portfolioCandlesBySymbol}
            tickersBySymbol={tickersBySymbol}
            currency={currency}
            onCurrencyChange={handleCurrencyChange}
            usdBrl={usdBrl}
            hidePortfolioValues={hidePortfolioValues}
            onToggleHidePortfolioValues={() => {
              userModifiedRef.current = true;
              setHidePortfolioValues((prev) => !prev);
            }}
            onOpenPortfolioManager={() => setPortfolioModalOpen(true)}
          />
        )}

        {activeTab === 'trading' && (
          <TradingPanel
            coins={coins}
            trades={trades}
            tradingBalanceUsd={tradingBalanceUsd}
            onUpdateTradingBalance={(nextUsd) => {
              userModifiedRef.current = true;
              setTradingBalanceUsd(nextUsd);
            }}
            tickersBySymbol={tickersBySymbol}
            currency={currency}
            onCurrencyChange={handleCurrencyChange}
            usdBrl={usdBrl}
            onAddTrade={handleAddTrade}
            onUpdateTrade={handleUpdateTrade}
            onDeleteTrade={handleDeleteTrade}
            botEnabled={botEnabled}
            onToggleBot={() =>
              setBotEnabled((prev) => {
                const next = !prev;
                setBotStartedAt(next ? Date.now() : null);
                return next;
              })
            }
            botStartedAt={botStartedAt}
            botSymbol={botSymbol}
            onBotSymbolChange={setBotSymbol}
            botAllocPct={botAllocPct}
            onBotAllocPctChange={setBotAllocPct}
            botStopLossPct={botStopLossPct}
            onBotStopLossPctChange={setBotStopLossPct}
            botAnalysis={botAnalysis}
          />
        )}
      </main>

      <AlertManagerModal
        open={alertModalSymbol !== null}
        initialSymbol={alertModalSymbol ?? selectedSymbol}
        coins={coins}
        alerts={alerts}
        tickersBySymbol={tickersBySymbol}
        currency={currency}
        usdBrl={usdBrl}
        onClose={() => setAlertModalSymbol(null)}
        onCreateAlert={handleCreateAlert}
        onToggleAlert={handleToggleAlert}
        onRearmAlert={handleRearmAlert}
        onDeleteAlert={handleDeleteAlert}
      />

      <PortfolioManagerModal
        open={portfolioModalOpen}
        coins={coins}
        portfolio={portfolio}
        tickersBySymbol={tickersBySymbol}
        currency={currency}
        usdBrl={usdBrl}
        onClose={() => setPortfolioModalOpen(false)}
        onUpsertEntry={handleUpsertPortfolioEntry}
        onRemoveEntry={handleRemovePortfolioEntry}
      />

      <SettingsModal
        open={settingsModalOpen}
        configSnapshot={currentConfigSnapshot}
        onClose={() => setSettingsModalOpen(false)}
        onRestoreBackup={handleRestoreBackup}
      />

      {firedAlerts.length > 0 && (
        <div
          aria-live="assertive"
          className="fixed right-4 bottom-4 z-50 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2"
        >
          {firedAlerts.map((alert) => {
            const isBrlOnly = alert.symbol === 'USDBRL' || alert.symbol === 'USDTBRL';
            const formattedTarget = formatPrice(
              alert.targetPrice,
              alert.currency,
              1,
              isBrlOnly ? 4 : alert.targetPrice >= 10 ? 2 : 4,
            );
            return (
              <div
                key={alert.id}
                role="alert"
                className="flex items-start justify-between gap-2.5 rounded-md border border-[#3B82F6]/50 bg-[#09090B] p-3 shadow-[0_14px_36px_rgba(0,0,0,0.85)]"
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded border border-[#3B82F6]/40 bg-[#3B82F6]/15 text-[#60A5FA]">
                    <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => handleSelectSymbol(alert.symbol)}
                      className="text-left text-xs font-semibold text-[#F4F4F5] hover:text-[#60A5FA]"
                    >
                      Alerta: {alert.symbol}
                    </button>
                    <p className="mt-0.5 font-mono-tabular text-[11px] text-[#A1A1AA]">
                      {alert.condition === 'above' ? 'Passou acima de ' : 'Passou abaixo de '}
                      <span className="font-semibold text-[#F4F4F5]">{formattedTarget}</span>
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleRearmAlert(alert.id)}
                    title="Reativar alerta"
                    aria-label="Reativar alerta"
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#27272A] bg-[#141418] text-[#60A5FA] transition-colors hover:border-[#3B82F6]/40 hover:bg-[#3B82F6]/15"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissFiredAlert(alert.id)}
                    title="Fechar aviso"
                    aria-label="Fechar aviso"
                    className="inline-flex h-6 w-6 items-center justify-center rounded border border-[#27272A] bg-[#141418] text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
