import { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Play,
  Plus,
  Square,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CoinMeta,
  CoinSymbol,
  CurrencyCode,
  TickerItem,
  TradingEntry,
  TradingStatus,
} from '../types/crypto.ts';
import { formatPercent, formatPrice } from '../utils/format.ts';
import { CoinEmblem } from './CoinEmblem.tsx';

export interface BotAnalysisSnapshot {
  rsiK: number | null;
  rsiD: number | null;
  ema20: number | null;
  bbLower: number | null;
  bbUpper: number | null;
  targetPct: number;
  signal: 'buy' | 'wait';
  reason: string;
  updatedAt: number;
}

interface TradingPanelProps {
  coins: CoinMeta[];
  trades: TradingEntry[];
  tradingBalanceUsd: number;
  onUpdateTradingBalance: (nextUsd: number) => void;
  tickersBySymbol: Record<string, TickerItem>;
  currency: CurrencyCode;
  onCurrencyChange: (curr: CurrencyCode) => void;
  usdBrl: number;
  onAddTrade: (trade: Omit<TradingEntry, 'id'>) => void;
  onUpdateTrade: (trade: TradingEntry) => void;
  onDeleteTrade: (id: string) => void;
  botEnabled: boolean;
  onToggleBot: () => void;
  botStartedAt: number | null;
  botSymbol: CoinSymbol;
  onBotSymbolChange: (sym: CoinSymbol) => void;
  botAllocPct: 25 | 50 | 100;
  onBotAllocPctChange: (pct: 25 | 50 | 100) => void;
  botStopLossPct: number;
  onBotStopLossPctChange: (pct: number) => void;
  botAnalysis: BotAnalysisSnapshot | null;
}

function parseNumericInput(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return NaN;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    return Number(cleaned.replace(/\./g, '').replace(',', '.'));
  }
  if (cleaned.includes(',')) {
    return Number(cleaned.replace(',', '.'));
  }
  return Number(cleaned);
}

function toLocalDateTimeInputValue(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatDateTimeDisplay(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function TradingPanel({
  coins,
  trades,
  tradingBalanceUsd,
  onUpdateTradingBalance,
  tickersBySymbol,
  currency,
  onCurrencyChange,
  usdBrl,
  onAddTrade,
  onUpdateTrade,
  onDeleteTrade,
  botEnabled,
  onToggleBot,
  botStartedAt,
  botSymbol,
  onBotSymbolChange,
  botAllocPct,
  onBotAllocPctChange,
  botStopLossPct,
  onBotStopLossPctChange,
  botAnalysis,
}: TradingPanelProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [symbol, setSymbol] = useState<CoinSymbol>(coins[0]?.symbol ?? 'BTC');
  const [entryPriceInput, setEntryPriceInput] = useState('');
  const [exitPriceInput, setExitPriceInput] = useState('');
  const [targetGainInput, setTargetGainInput] = useState('5');
  const [status, setStatus] = useState<TradingStatus>('em_execucao');
  const [dateTimeInput, setDateTimeInput] = useState(() =>
    toLocalDateTimeInputValue(new Date().toISOString()),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [editingBalance, setEditingBalance] = useState(false);
  const [balanceInput, setBalanceInput] = useState('');
  const [criteriaExpanded, setCriteriaExpanded] = useState(false);
  const [botCollapsed, setBotCollapsed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!botEnabled || botStartedAt === null) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [botEnabled, botStartedAt]);

  const botElapsedLabel = useMemo(() => {
    if (!botEnabled || botStartedAt === null) return '00:00:00';
    const totalSec = Math.max(0, Math.floor((nowMs - botStartedAt) / 1000));
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(h)}:${pad(m)}:${pad(s)}`;
  }, [botEnabled, botStartedAt, nowMs]);

  const safeUsdBrl = Number.isFinite(usdBrl) && usdBrl > 0 ? usdBrl : 5.75;

  const coinOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: CoinMeta[] = [];
    for (const c of coins) {
      if (!seen.has(c.symbol)) {
        seen.add(c.symbol);
        list.push(c);
      }
    }
    for (const t of trades) {
      if (!seen.has(t.symbol)) {
        seen.add(t.symbol);
        list.push({ symbol: t.symbol, name: t.symbol, pair: `${t.symbol}/USDT` });
      }
    }
    return list;
  }, [coins, trades]);

  const runningCount = useMemo(
    () => trades.filter((t) => t.status === 'em_execucao').length,
    [trades],
  );
  const completedCount = useMemo(
    () => trades.filter((t) => t.status === 'concluido').length,
    [trades],
  );

  const openNewForm = () => {
    const defaultSym = coins[0]?.symbol ?? 'BTC';
    const livePrice = tickersBySymbol[defaultSym]?.price;
    const displayPrice =
      livePrice && livePrice > 0
        ? (currency === 'BRL' ? livePrice * safeUsdBrl : livePrice).toFixed(2).replace('.', ',')
        : '';
    setEditingId(null);
    setSymbol(defaultSym);
    setEntryPriceInput(displayPrice);
    setExitPriceInput('');
    setTargetGainInput('5');
    setStatus('em_execucao');
    setDateTimeInput(toLocalDateTimeInputValue(new Date().toISOString()));
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (trade: TradingEntry) => {
    const mult = currency === 'BRL' ? safeUsdBrl : 1;
    setEditingId(trade.id);
    setSymbol(trade.symbol);
    setEntryPriceInput((trade.entryPrice * mult).toFixed(trade.entryPrice < 1 ? 4 : 2).replace('.', ','));
    setExitPriceInput(
      trade.exitPrice !== null
        ? (trade.exitPrice * mult).toFixed(trade.exitPrice < 1 ? 4 : 2).replace('.', ',')
        : '',
    );
    setTargetGainInput(String(trade.targetGainPct).replace('.', ','));
    setStatus(trade.status);
    setDateTimeInput(toLocalDateTimeInputValue(trade.createdAt));
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const rawEntry = parseNumericInput(entryPriceInput);
    if (!Number.isFinite(rawEntry) || rawEntry <= 0) {
      setFormError('Informe um valor de entrada válido maior que zero.');
      return;
    }

    const rawTarget = parseNumericInput(targetGainInput);
    if (!Number.isFinite(rawTarget)) {
      setFormError('Informe uma porcentagem de ganho objetivo válida.');
      return;
    }

    let exitPriceUsd: number | null = null;
    if (exitPriceInput.trim()) {
      const rawExit = parseNumericInput(exitPriceInput);
      if (!Number.isFinite(rawExit) || rawExit <= 0) {
        setFormError('Informe um valor de saída válido maior que zero (ou deixe em branco).');
        return;
      }
      exitPriceUsd = currency === 'BRL' ? rawExit / safeUsdBrl : rawExit;
    }

    const entryPriceUsd = currency === 'BRL' ? rawEntry / safeUsdBrl : rawEntry;
    const parsedDate = dateTimeInput ? new Date(dateTimeInput) : new Date();
    const createdAt = Number.isNaN(parsedDate.getTime())
      ? new Date().toISOString()
      : parsedDate.toISOString();

    if (editingId) {
      onUpdateTrade({
        id: editingId,
        symbol,
        entryPrice: entryPriceUsd,
        exitPrice: exitPriceUsd,
        targetGainPct: rawTarget,
        status,
        createdAt,
      });
    } else {
      onAddTrade({
        symbol,
        entryPrice: entryPriceUsd,
        exitPrice: exitPriceUsd,
        targetGainPct: rawTarget,
        status,
        createdAt,
      });
    }

    setFormOpen(false);
    setEditingId(null);
    setFormError(null);
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col gap-3 lg:flex-row lg:items-stretch">
      {/* Left Sidebar: Smart Trading Bot (collapsible to the left) */}
      {botCollapsed ? (
        <aside
          aria-label="Bot de Trading Automático (recolhido)"
          className="flex w-full shrink-0 items-center justify-between rounded-md border border-[#27272A] bg-[#18181B] px-3 py-2 lg:h-full lg:w-11 lg:flex-col lg:justify-start lg:gap-3 lg:px-0 lg:py-3"
        >
          <button
            type="button"
            onClick={() => setBotCollapsed(false)}
            title="Expandir Bot de Trading"
            aria-label="Expandir Bot de Trading"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#3B82F6]/50 hover:text-[#60A5FA]"
          >
            <PanelLeftOpen className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <div className="relative flex items-center justify-center">
            <Bot className="h-4 w-4 text-[#60A5FA]" aria-hidden="true" />
            {botEnabled && (
              <span
                title="Bot ativo"
                className="absolute -top-1 -right-1 h-2 w-2 animate-pulse rounded-full bg-[#84A93C]"
              />
            )}
          </div>
        </aside>
      ) : (
        <aside
          aria-label="Bot de Trading Automático"
          className="flex w-full shrink-0 flex-col rounded-md border border-[#27272A] bg-[#18181B] lg:h-full lg:min-h-0 lg:w-[310px] xl:w-[330px]"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#27272A] px-3.5 py-2.5">
            <div className="flex min-w-0 items-center gap-2">
              <Bot className="h-4 w-4 shrink-0 text-[#60A5FA]" aria-hidden="true" />
              <h2 className="truncate text-xs font-semibold text-[#F4F4F5]">Bot de Trading (USDT)</h2>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleBot}
                className={`inline-flex h-7 items-center gap-1.5 rounded border px-2.5 text-[11px] font-semibold transition-colors ${
                  botEnabled
                    ? 'border-[#EF4444]/50 bg-[#EF4444]/15 text-[#F87171] hover:bg-[#EF4444]/25'
                    : 'border-[#84A93C]/50 bg-[#84A93C]/15 text-[#84A93C] hover:bg-[#84A93C]/25'
                }`}
              >
                {botEnabled ? (
                  <>
                    <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                    Desativar
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                    Ativar Bot
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setBotCollapsed(true)}
                title="Ocultar painel do Bot"
                aria-label="Ocultar painel do Bot"
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5]"
              >
                <PanelLeftClose className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3.5">
          {/* Coin Selector */}
          <div>
            <label
              htmlFor="bot-symbol"
              className="mb-1 block text-[11px] font-medium text-[#A1A1AA]"
            >
              Moeda monitorada (USDT)
            </label>
            <select
              id="bot-symbol"
              value={botSymbol}
              onChange={(e) => onBotSymbolChange(e.target.value)}
              className="h-8 w-full rounded border border-[#27272A] bg-[#121215] px-2.5 text-xs font-medium text-[#F4F4F5] focus:border-[#3B82F6] focus:outline-none"
            >
              {coinOptions.map((c) => (
                <option key={c.symbol} value={c.symbol}>
                  {c.symbol}/USDT — {c.name}
                </option>
              ))}
            </select>
          </div>

          {/* Allocation & Stop Loss */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="mb-1 block text-[11px] font-medium text-[#A1A1AA]">
                Entrada (% do saldo)
              </span>
              <div className="grid grid-cols-3 gap-1 rounded border border-[#27272A] bg-[#121215] p-0.5">
                {([25, 50, 100] as const).map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => onBotAllocPctChange(pct)}
                    className={`rounded-sm py-1 font-mono-tabular text-[11px] font-medium transition-colors ${
                      botAllocPct === pct
                        ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                        : 'text-[#71717A] hover:text-[#E4E4E7]'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="bot-stoploss"
                className="mb-1 block text-[11px] font-medium text-[#A1A1AA]"
              >
                Stop Loss (%)
              </label>
              <select
                id="bot-stoploss"
                value={botStopLossPct}
                onChange={(e) => onBotStopLossPctChange(Number(e.target.value))}
                className="h-8 w-full rounded border border-[#27272A] bg-[#121215] px-2 font-mono-tabular text-xs text-[#F4F4F5] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value={1}>-1,0%</option>
                <option value={1.5}>-1,5%</option>
                <option value={2}>-2,0%</option>
                <option value={3}>-3,0%</option>
              </select>
            </div>
          </div>

          {/* Live Bot Status & Indicators */}
          <div className="rounded-md border border-[#27272A] bg-[#121215] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#A1A1AA]">Status do Bot</span>
              <span
                className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-[10px] font-semibold ${
                  botEnabled
                    ? 'bg-[#84A93C]/15 text-[#84A93C]'
                    : 'bg-[#27272A] text-[#A1A1AA]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    botEnabled ? 'animate-pulse bg-[#84A93C]' : 'bg-[#71717A]'
                  }`}
                />
                {botEnabled ? 'Ativo' : 'Desativado'}
              </span>
            </div>

            <p className="mt-2 text-[11px] leading-relaxed text-[#E4E4E7]">
              {!botEnabled
                ? 'Ative o bot para analisar Bollinger Bands, EMA 20 e Stochastic RSI (5m) automaticamente.'
                : botAnalysis?.reason ?? 'Analisando mercado em tempo real...'}
            </p>

            {botEnabled && (
              <div className="mt-2 flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#A1A1AA]">
                <Clock className="h-3 w-3 text-[#60A5FA]" aria-hidden="true" />
                <span>Tempo ativo:</span>
                <span className="font-semibold text-[#F4F4F5]">{botElapsedLabel}</span>
              </div>
            )}

            {botEnabled && botAnalysis && (() => {
              const livePrice = tickersBySymbol[botSymbol]?.price ?? null;
              const rsiK = botAnalysis.rsiK;
              const rsiD = botAnalysis.rsiD;
              const ema20 = botAnalysis.ema20;
              const bbLower = botAnalysis.bbLower;
              const bbUpper = botAnalysis.bbUpper;

              const isOversoldRsi = rsiK !== null && rsiK < 28;
              const isMomentumRsi =
                rsiK !== null && rsiD !== null && rsiK > rsiD && rsiK >= 28 && rsiK <= 55;
              const isNearLowerBb =
                livePrice !== null && bbLower !== null && livePrice <= bbLower * 1.006;
              const isAboveEma = livePrice !== null && ema20 !== null && livePrice > ema20;

              const isPriceOk = isNearLowerBb || isAboveEma;
              const isRsiOk = isOversoldRsi || isMomentumRsi;
              const isEmaOk = isAboveEma;
              const isBbOk =
                isNearLowerBb ||
                (livePrice !== null && bbUpper !== null && livePrice < bbUpper * 0.995);

              // Compute each indicator's individual readiness percentage (0-100%), then average all 4
              let pricePct = 0;
              if (isPriceOk) {
                pricePct = 100;
              } else if (livePrice !== null && (bbLower !== null || ema20 !== null)) {
                const distBb = bbLower ? Math.abs(livePrice - bbLower * 1.006) / livePrice : 1;
                const distEma = ema20 ? Math.abs(ema20 - livePrice) / ema20 : 1;
                const minDist = Math.min(distBb, distEma);
                pricePct = Math.max(0, 100 * (1 - minDist / 0.02));
              }

              let rsiPct = 0;
              if (isRsiOk) {
                rsiPct = 100;
              } else if (rsiK !== null) {
                rsiPct = rsiK > 55 ? Math.max(0, 100 * (1 - (rsiK - 55) / 45)) : 48;
              }

              let emaPct = 0;
              if (isAboveEma) {
                emaPct = 100;
              } else if (livePrice !== null && ema20 !== null && ema20 > 0) {
                const dist = Math.max(0, (ema20 - livePrice) / ema20);
                emaPct = Math.max(0, 100 * (1 - dist / 0.02));
              }

              let bbPct = 0;
              if (isBbOk) {
                bbPct = 100;
              } else if (livePrice !== null && bbUpper !== null && bbUpper > 0) {
                const dist = Math.max(0, (livePrice - bbUpper * 0.995) / bbUpper);
                bbPct = Math.max(0, 100 * (1 - dist / 0.02));
              }

              const readinessPct = Math.round(
                Math.max(0, Math.min(100, (pricePct + rsiPct + emaPct + bbPct) / 4)),
              );

              return (
                <div className="mt-2.5">
                  <div className="mb-1 flex items-center justify-between font-mono-tabular text-[11px]">
                    <span className="text-[#A1A1AA]">Status da análise</span>
                    <span
                      className={`font-semibold ${
                        readinessPct >= 75
                          ? 'text-[#84A93C]'
                          : readinessPct >= 40
                            ? 'text-[#F59E0B]'
                            : 'text-[#F87171]'
                      }`}
                    >
                      {readinessPct}%
                    </span>
                  </div>
                  <div
                    role="progressbar"
                    aria-valuenow={readinessPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Porcentagem do status da análise do bot"
                    className="h-2.5 w-full overflow-hidden rounded-full border border-[#27272A] bg-[#18181B]"
                  >
                    <div
                      style={{
                        width: `${readinessPct}%`,
                        background: 'linear-gradient(90deg, #EF4444 0%, #84A93C 100%)',
                      }}
                      className="h-full rounded-full transition-[width] duration-300 ease-out"
                    />
                  </div>
                </div>
              );
            })()}

            {botEnabled && botAnalysis && (
              <>
                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#27272A] pt-2.5 font-mono-tabular text-[11px]">
                  <div>
                    <span className="text-[10px] text-[#71717A]">Stoch RSI %K</span>
                    <div className="font-semibold text-[#F4F4F5]">
                      {botAnalysis.rsiK !== null ? botAnalysis.rsiK.toFixed(1) : '—'}
                    </div>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#71717A]">Objetivo (TP)</span>
                    <div className="font-semibold text-[#84A93C]">
                      +{botAnalysis.targetPct.toFixed(2).replace('.', ',')}%
                    </div>
                  </div>
                </div>

                {/* Collapsible Real-Time Entry Criteria List */}
                <div className="mt-2.5 border-t border-[#27272A] pt-2">
                  <button
                    type="button"
                    onClick={() => setCriteriaExpanded((prev) => !prev)}
                    aria-expanded={criteriaExpanded}
                    className="flex w-full items-center justify-between gap-2 text-left text-[11px] font-medium text-[#A1A1AA] transition-colors hover:text-[#F4F4F5]"
                  >
                    <span>Critérios de entrada (tempo real)</span>
                    {criteriaExpanded ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#60A5FA]" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#71717A]" aria-hidden="true" />
                    )}
                  </button>

                  {criteriaExpanded && (() => {
                    const livePrice = tickersBySymbol[botSymbol]?.price ?? null;
                    const rsiK = botAnalysis.rsiK;
                    const rsiD = botAnalysis.rsiD;
                    const ema20 = botAnalysis.ema20;
                    const bbLower = botAnalysis.bbLower;
                    const bbUpper = botAnalysis.bbUpper;

                    const isOversoldRsi = rsiK !== null && rsiK < 28;
                    const isMomentumRsi =
                      rsiK !== null && rsiD !== null && rsiK > rsiD && rsiK >= 28 && rsiK <= 55;
                    const isNearLowerBb =
                      livePrice !== null && bbLower !== null && livePrice <= bbLower * 1.006;
                    const isAboveEma =
                      livePrice !== null && ema20 !== null && livePrice > ema20;

                    const isPriceOk = isNearLowerBb || isAboveEma;
                    const isRsiOk = isOversoldRsi || isMomentumRsi;
                    const isEmaOk = isAboveEma;
                    const isBbOk =
                      isNearLowerBb ||
                      (livePrice !== null && bbUpper !== null && livePrice < bbUpper * 0.995);

                    const criteriaItems = [
                      {
                        key: 'price',
                        ok: isPriceOk,
                        label: `Preço atual (${botSymbol})`,
                        value: livePrice ? formatPrice(livePrice, currency, usdBrl) : '—',
                        target: `Objetivo: ${bbLower ? `≤ ${formatPrice(bbLower * 1.006, currency, usdBrl)}` : '—'} (reversão) ou ${ema20 ? `> ${formatPrice(ema20, currency, usdBrl)}` : '—'} (alta)`,
                      },
                      {
                        key: 'rsi',
                        ok: isRsiOk,
                        label: 'Stoch RSI %K / %D',
                        value: `${rsiK !== null ? rsiK.toFixed(1) : '—'} / ${rsiD !== null ? rsiD.toFixed(1) : '—'}`,
                        target: 'Objetivo: < 28 (sobre-venda) ou 28–55 com %K > %D',
                      },
                      {
                        key: 'ema',
                        ok: isEmaOk,
                        label: 'EMA 20',
                        value: ema20 ? formatPrice(ema20, currency, usdBrl) : '—',
                        target: 'Objetivo: preço acima da EMA 20 (momentum)',
                      },
                      {
                        key: 'bb',
                        ok: isBbOk,
                        label: 'Bollinger (Inf / Sup)',
                        value: `${bbLower ? formatPrice(bbLower, currency, usdBrl) : '—'} / ${bbUpper ? formatPrice(bbUpper, currency, usdBrl) : '—'}`,
                        target: 'Objetivo: tocar Banda Inf. (reversão) ou < Banda Sup.',
                      },
                    ];

                    return (
                      <div className="relative mt-2.5 flex flex-col gap-2 pl-5 font-mono-tabular text-[10px]">
                        {/* Vertical connecting line */}
                        <span
                          aria-hidden="true"
                          className="absolute top-3 bottom-3 left-[7px] w-px bg-[#27272A]"
                        />

                        {criteriaItems.map((item) => (
                          <div key={item.key} className="relative">
                            {/* Circle on the vertical line with green check when OK */}
                            <span
                              aria-hidden="true"
                              className={`absolute top-2.5 -left-5 flex h-4 w-4 items-center justify-center rounded-full border transition-colors ${
                                item.ok
                                  ? 'border-[#84A93C] bg-[#84A93C]/20 text-[#84A93C]'
                                  : 'border-[#3F3F46] bg-[#121215]'
                              }`}
                            >
                              {item.ok && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                            </span>

                            <div className="rounded border border-[#27272A] bg-[#18181B] px-2 py-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[#A1A1AA]">{item.label}</span>
                                <span
                                  className={`font-semibold ${
                                    item.ok ? 'text-[#84A93C]' : 'text-[#F4F4F5]'
                                  }`}
                                >
                                  {item.value}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[#71717A]">{item.target}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </>
            )}
          </div>
        </div>
      </aside>
      )}

      {/* Right Main Area: Trading Management */}
      <section
        aria-label="Gestão de Trading"
        className="flex h-full min-h-0 w-full min-w-0 flex-1 flex-col rounded-md border border-[#27272A] bg-[#18181B]"
      >
      {/* Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[#27272A] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 shrink-0 text-[#60A5FA]" aria-hidden="true" />
            <h2 className="text-xs font-semibold text-[#F4F4F5]">Gestão de Trading</h2>
          </div>

          <div className="h-4 w-px bg-[#27272A]" aria-hidden="true" />

          {/* Trading Balance */}
          {editingBalance ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parseNumericInput(balanceInput);
                if (Number.isFinite(parsed) && parsed >= 0) {
                  onUpdateTradingBalance(currency === 'BRL' ? parsed / safeUsdBrl : parsed);
                  setEditingBalance(false);
                }
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                inputMode="decimal"
                autoFocus
                value={balanceInput}
                onChange={(e) => setBalanceInput(e.target.value)}
                className="h-7 w-28 rounded border border-[#3B82F6] bg-[#121215] px-2 font-mono-tabular text-xs font-semibold text-[#F4F4F5] focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Salvar saldo"
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#3B82F6] bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setEditingBalance(false)}
                aria-label="Cancelar edição do saldo"
                className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => {
                const displayVal =
                  currency === 'BRL' ? tradingBalanceUsd * safeUsdBrl : tradingBalanceUsd;
                setBalanceInput(displayVal.toFixed(2).replace('.', ','));
                setEditingBalance(true);
              }}
              title="Clique para editar o saldo de trading"
              className="inline-flex items-center gap-2 rounded-md border border-[#303648] bg-[#1D212D] px-2.5 py-1 transition-colors hover:border-[#3B82F6]/60"
            >
              <Wallet className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
              <span className="text-[11px] font-normal text-[#A1A1AA]">Saldo</span>
              <span className="font-mono-tabular text-xs font-bold text-[#60A5FA]">
                {formatPrice(tradingBalanceUsd, currency, usdBrl, 2)}
              </span>
              <Pencil className="h-3 w-3 text-[#71717A]" aria-hidden="true" />
            </button>
          )}

          <div className="flex items-center gap-2 text-[11px]">
            <span className="rounded border border-[#3B82F6]/30 bg-[#3B82F6]/10 px-2 py-0.5 font-mono-tabular text-[#60A5FA]">
              Em execução: {runningCount}
            </span>
            <span className="rounded border border-[#84A93C]/30 bg-[#84A93C]/10 px-2 py-0.5 font-mono-tabular text-[#84A93C]">
              Concluídos: {completedCount}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* USD / BRL Switcher */}
          <div
            role="group"
            aria-label="Moeda da planilha de trading"
            className="flex h-7 items-center rounded border border-[#27272A] bg-[#121215] p-0.5"
          >
            {(['USD', 'BRL'] as CurrencyCode[]).map((curr) => (
              <button
                key={curr}
                type="button"
                onClick={() => onCurrencyChange(curr)}
                className={`rounded-sm px-2 py-1 font-mono-tabular text-[11px] font-medium leading-none transition-colors ${
                  currency === curr
                    ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                    : 'text-[#71717A] hover:text-[#E4E4E7]'
                }`}
              >
                {curr}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={openNewForm}
            className="inline-flex h-7 items-center gap-1.5 rounded border border-[#3B82F6] bg-[#2563EB] px-3 text-[11px] font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Novo Trading
          </button>
        </div>
      </div>

      {/* Add / Edit Inline Form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className="shrink-0 border-b border-[#27272A] bg-[#141418] px-4 py-3"
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div>
              <label
                htmlFor="trade-symbol"
                className="mb-1 block text-[11px] font-medium text-[#A1A1AA]"
              >
                Moeda comprada
              </label>
              <select
                id="trade-symbol"
                value={symbol}
                onChange={(e) => setSymbol(e.target.value)}
                className="h-8 w-full rounded border border-[#27272A] bg-[#18181B] px-2 text-xs font-medium text-[#F4F4F5] focus:border-[#3B82F6] focus:outline-none"
              >
                {coinOptions.map((c) => (
                  <option key={c.symbol} value={c.symbol}>
                    {c.symbol} — {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="trade-entry"
                className="mb-1 block text-[11px] font-medium text-[#A1A1AA]"
              >
                Valor entrada ({currency})
              </label>
              <input
                id="trade-entry"
                type="text"
                inputMode="decimal"
                value={entryPriceInput}
                onChange={(e) => {
                  setEntryPriceInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Ex: 50000,00"
                className="h-8 w-full rounded border border-[#27272A] bg-[#18181B] px-2.5 font-mono-tabular text-xs text-[#F4F4F5] placeholder-[#52525B] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="trade-exit"
                className="mb-1 block text-[11px] font-medium text-[#A1A1AA]"
              >
                Valor saída ({currency})
              </label>
              <input
                id="trade-exit"
                type="text"
                inputMode="decimal"
                value={exitPriceInput}
                onChange={(e) => {
                  setExitPriceInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Opcional"
                className="h-8 w-full rounded border border-[#27272A] bg-[#18181B] px-2.5 font-mono-tabular text-xs text-[#F4F4F5] placeholder-[#52525B] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="trade-target"
                className="mb-1 block text-[11px] font-medium text-[#A1A1AA]"
              >
                Ganho objetivo (%)
              </label>
              <input
                id="trade-target"
                type="text"
                inputMode="decimal"
                value={targetGainInput}
                onChange={(e) => {
                  setTargetGainInput(e.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="Ex: 5"
                className="h-8 w-full rounded border border-[#27272A] bg-[#18181B] px-2.5 font-mono-tabular text-xs text-[#F4F4F5] placeholder-[#52525B] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="trade-status"
                className="mb-1 block text-[11px] font-medium text-[#A1A1AA]"
              >
                Status
              </label>
              <select
                id="trade-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as TradingStatus)}
                className="h-8 w-full rounded border border-[#27272A] bg-[#18181B] px-2 text-xs font-medium text-[#F4F4F5] focus:border-[#3B82F6] focus:outline-none"
              >
                <option value="em_execucao">Em execução</option>
                <option value="concluido">Concluído</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="trade-datetime"
                className="mb-1 block text-[11px] font-medium text-[#A1A1AA]"
              >
                Data e hora
              </label>
              <input
                id="trade-datetime"
                type="datetime-local"
                value={dateTimeInput}
                onChange={(e) => setDateTimeInput(e.target.value)}
                className="h-8 w-full rounded border border-[#27272A] bg-[#18181B] px-2 font-mono-tabular text-xs text-[#F4F4F5] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
          </div>

          {formError && (
            <p role="alert" className="mt-2 text-xs font-medium text-[#F87171]">
              {formError}
            </p>
          )}

          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
                setFormError(null);
              }}
              className="inline-flex h-7 items-center gap-1 rounded border border-[#27272A] bg-[#18181B] px-3 text-xs font-medium text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex h-7 items-center gap-1 rounded border border-[#3B82F6] bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              {editingId ? 'Salvar alterações' : 'Adicionar'}
            </button>
          </div>
        </form>
      )}

      {/* Spreadsheet Table */}
      <div className="min-h-0 flex-1 overflow-auto">
        {trades.length === 0 ? (
          <div className="flex h-full min-h-[240px] items-center justify-center px-4 text-center text-xs text-[#71717A]">
            Nenhum registro de trading ainda. Clique em{' '}
            <strong className="mx-1 font-medium text-[#60A5FA]">Novo Trading</strong> para
            começar.
          </div>
        ) : (
          <table className="w-full min-w-[780px] border-collapse text-left">
            <thead className="sticky top-0 z-10 border-b border-[#27272A] bg-[#141418] text-[11px] font-medium text-[#A1A1AA]">
              <tr>
                <th className="px-4 py-2.5">Moeda</th>
                <th className="px-4 py-2.5">Capital</th>
                <th className="px-4 py-2.5">Valor Entrada</th>
                <th className="px-4 py-2.5">Valor Saída</th>
                <th className="px-4 py-2.5">Ganho Objetivo</th>
                <th className="px-4 py-2.5">Valor de objetivo para saída</th>
                <th className="min-w-[230px] px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">Data e Hora</th>
                <th className="px-4 py-2.5">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A]/80 text-xs">
              {trades.map((trade) => {
                const livePrice = tickersBySymbol[trade.symbol]?.price;
                const refExit =
                  trade.exitPrice !== null
                    ? trade.exitPrice
                    : trade.status === 'em_execucao' && livePrice && livePrice > 0
                      ? livePrice
                      : null;
                const gainPct =
                  refExit !== null && trade.entryPrice > 0
                    ? ((refExit - trade.entryPrice) / trade.entryPrice) * 100
                    : null;
                const isGain = gainPct !== null && gainPct >= 0;

                return (
                  <tr
                    key={trade.id}
                    className="transition-colors hover:bg-[#202026]/60"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="origin-left scale-75">
                          <CoinEmblem symbol={trade.symbol} colored />
                        </div>
                        <span className="-ml-1 font-mono-tabular font-semibold text-[#F4F4F5]">
                          {trade.symbol}
                        </span>
                        {trade.isBot && (
                          <span className="rounded border border-[#3B82F6]/40 bg-[#3B82F6]/15 px-1 py-0.5 text-[9px] font-semibold text-[#60A5FA]">
                            BOT
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-2.5 font-mono-tabular text-[#A1A1AA]">
                      {trade.allocatedUsd
                        ? formatPrice(trade.allocatedUsd, currency, usdBrl, 2)
                        : '—'}
                    </td>

                    <td className="px-4 py-2.5 font-mono-tabular text-[#F4F4F5]">
                      {formatPrice(trade.entryPrice, currency, usdBrl)}
                    </td>

                    <td className="px-4 py-2.5 font-mono-tabular text-[#F4F4F5]">
                      {trade.exitPrice !== null
                        ? formatPrice(trade.exitPrice, currency, usdBrl)
                        : '—'}
                    </td>

                    <td className="px-4 py-2.5 font-mono-tabular text-[#60A5FA]">
                      {trade.allocatedUsd ? (
                        <div className="flex flex-col items-start">
                          <span className="font-semibold">
                            +{formatPrice(trade.allocatedUsd * (trade.targetGainPct / 100), currency, usdBrl, 2)}
                          </span>
                          <span className="text-[10px] text-[#71717A]">
                            ({formatPercent(trade.targetGainPct, true)})
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-start">
                          <span className="font-semibold">
                            {formatPrice(trade.entryPrice * (1 + trade.targetGainPct / 100), currency, usdBrl)}
                          </span>
                          <span className="text-[10px] text-[#71717A]">
                            ({formatPercent(trade.targetGainPct, true)})
                          </span>
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-2.5 font-mono-tabular font-semibold text-[#F4F4F5]">
                      {trade.entryPrice > 0
                        ? formatPrice(
                            trade.entryPrice * (1 + trade.targetGainPct / 100),
                            currency,
                            usdBrl,
                          )
                        : '—'}
                    </td>

                    <td className="px-4 py-2.5 text-left">
                      {trade.status === 'concluido' ? (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateTrade({
                              ...trade,
                              status: 'em_execucao',
                            })
                          }
                          title="Clique para reabrir operação"
                          className="inline-flex items-center rounded border border-[#84A93C]/40 bg-[#84A93C]/15 px-2 py-0.5 text-[11px] font-medium text-[#84A93C] transition-colors hover:bg-[#84A93C]/25"
                        >
                          Concluído
                        </button>
                      ) : gainPct !== null ? (
                        (() => {
                          const target = Math.max(0.1, trade.targetGainPct);
                          const stop = Math.max(0.1, botStopLossPct);
                          const isGood = gainPct >= 0;
                          const completionPct = Math.round(
                            Math.min(100, isGood ? (gainPct / target) * 100 : (Math.abs(gainPct) / stop) * 100),
                          );
                          const moneyDiffUsd = trade.allocatedUsd
                            ? trade.allocatedUsd * (gainPct / 100)
                            : refExit !== null
                              ? refExit - trade.entryPrice
                              : 0;
                          return (
                            <div className="flex flex-col items-start gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateTrade({
                                    ...trade,
                                    status: 'concluido',
                                  })
                                }
                                title="Em execução — clique para marcar como concluído"
                                className="flex w-52 items-center rounded py-0.5 transition-opacity hover:opacity-90"
                              >
                                <div
                                  role="progressbar"
                                  aria-valuenow={isGood ? completionPct : -completionPct}
                                  aria-valuemin={-100}
                                  aria-valuemax={100}
                                  aria-label="Progresso bidirecional da operação em execução"
                                  className="relative flex h-3.5 w-full overflow-hidden rounded-full border border-[#27272A] bg-[#121215]"
                                >
                                  {/* Left half: Negative / Stop Loss (grows from center to left) */}
                                  <div className="flex h-full w-1/2 justify-end border-r border-[#3F3F46]">
                                    <div
                                      style={{
                                        width: `${!isGood ? completionPct : 0}%`,
                                        background: 'linear-gradient(270deg, #DC2626 0%, #F87171 100%)',
                                      }}
                                      className="h-full transition-[width] duration-300 ease-out"
                                    />
                                  </div>
                                  {/* Right half: Positive / Take Profit (grows from center to right) */}
                                  <div className="flex h-full w-1/2 justify-start">
                                    <div
                                      style={{
                                        width: `${isGood ? completionPct : 0}%`,
                                        background: 'linear-gradient(90deg, #6B8E23 0%, #84A93C 100%)',
                                      }}
                                      className="h-full transition-[width] duration-300 ease-out"
                                    />
                                  </div>
                                </div>
                              </button>

                              <span
                                className={`font-mono-tabular text-[10px] font-medium ${
                                  isGood ? 'text-[#84A93C]' : 'text-[#F87171]'
                                }`}
                              >
                                {isGood ? '+' : '-'}
                                {formatPrice(Math.abs(moneyDiffUsd), currency, usdBrl, 2)} (
                                {formatPercent(gainPct, true)})
                              </span>
                            </div>
                          );
                        })()
                      ) : (
                        <span className="text-[11px] text-[#71717A]">—</span>
                      )}
                    </td>

                    <td className="px-4 py-2.5 font-mono-tabular text-[11px] text-[#A1A1AA]">
                      {formatDateTimeDisplay(trade.createdAt)}
                    </td>

                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-start gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditForm(trade)}
                          title="Editar registro"
                          aria-label={`Editar trading de ${trade.symbol}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#3B82F6]/50 hover:text-[#60A5FA]"
                        >
                          <Pencil className="h-3 w-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteTrade(trade.id)}
                          title="Remover registro"
                          aria-label={`Remover trading de ${trade.symbol}`}
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#EF4444]/50 hover:text-[#F87171]"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
    </div>
  );
}
