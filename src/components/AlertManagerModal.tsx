import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  CheckCircle2,
  Plus,
  RotateCcw,
  Trash2,
  TrendingDown,
  TrendingUp,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AlertCondition,
  CoinMeta,
  CoinSymbol,
  CurrencyCode,
  PriceAlert,
  TickerItem,
} from '../types/crypto.ts';
import { formatPrice } from '../utils/format.ts';
import { playAlertSound } from '../utils/alertSound.ts';
import { CoinEmblem } from './CoinEmblem.tsx';

interface AlertManagerModalProps {
  open: boolean;
  initialSymbol: CoinSymbol;
  coins: CoinMeta[];
  alerts: PriceAlert[];
  tickersBySymbol: Record<string, TickerItem>;
  currency: CurrencyCode;
  usdBrl: number;
  onClose: () => void;
  onCreateAlert: (input: {
    symbol: CoinSymbol;
    targetPrice: number;
    currency: CurrencyCode;
    condition: AlertCondition;
    soundEnabled: boolean;
  }) => void;
  onToggleAlert: (id: string) => void;
  onRearmAlert: (id: string) => void;
  onDeleteAlert: (id: string) => void;
}

function getAllCoinOptions(coins: CoinMeta[]): CoinMeta[] {
  return [
    ...coins,
    { symbol: 'USDBRL', name: 'Dólar Brasileiro', pair: 'USD/BRL', quoteCurrency: 'BRL' },
    { symbol: 'USDTBRL', name: 'Dólar USDT', pair: 'USDT/BRL', quoteCurrency: 'BRL' },
  ];
}

function parseNumericInput(raw: string): number {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return NaN;
  // Support pt-BR comma decimals and optional thousand separators
  if (cleaned.includes(',') && cleaned.includes('.')) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    return Number(normalized);
  }
  if (cleaned.includes(',')) {
    return Number(cleaned.replace(',', '.'));
  }
  return Number(cleaned);
}

export function AlertManagerModal({
  open,
  initialSymbol,
  coins,
  alerts,
  tickersBySymbol,
  currency,
  usdBrl,
  onClose,
  onCreateAlert,
  onToggleAlert,
  onRearmAlert,
  onDeleteAlert,
}: AlertManagerModalProps) {
  const [symbol, setSymbol] = useState<CoinSymbol>(initialSymbol);
  const [alertCurrency, setAlertCurrency] = useState<CurrencyCode>(currency);
  const [condition, setCondition] = useState<AlertCondition>('above');
  const [manualCondition, setManualCondition] = useState<boolean>(false);
  const [priceInput, setPriceInput] = useState<string>('');
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [filterScope, setFilterScope] = useState<'coin' | 'all'>('coin');

  const inputRef = useRef<HTMLInputElement | null>(null);

  const coinOptions = useMemo(() => getAllCoinOptions(coins), [coins]);

  const selectedMeta = useMemo(
    () => coinOptions.find((c) => c.symbol === symbol) ?? coinOptions[0],
    [coinOptions, symbol],
  );

  const isBrlOnly = selectedMeta?.quoteCurrency === 'BRL';
  const effectiveAlertCurrency: CurrencyCode = isBrlOnly ? 'BRL' : alertCurrency;
  const effectiveUsdBrl = isBrlOnly ? 1 : usdBrl;

  const currentLivePriceInAlertCurrency = useMemo(() => {
    const raw = tickersBySymbol[symbol]?.price;
    if (!raw || !Number.isFinite(raw)) return null;
    if (isBrlOnly) return raw;
    return effectiveAlertCurrency === 'BRL' ? raw * usdBrl : raw;
  }, [tickersBySymbol, symbol, isBrlOnly, effectiveAlertCurrency, usdBrl]);

  // Reset form defaults whenever modal opens or initialSymbol changes on open
  useEffect(() => {
    if (!open) return;
    setSymbol(initialSymbol);
    const meta = coinOptions.find((c) => c.symbol === initialSymbol);
    const initCurr: CurrencyCode = meta?.quoteCurrency === 'BRL' ? 'BRL' : currency;
    setAlertCurrency(initCurr);
    setCondition('above');
    setManualCondition(false);
    setSoundEnabled(true);
    setFormError(null);
    setFilterScope('coin');

    const rawPrice = tickersBySymbol[initialSymbol]?.price;
    if (rawPrice && Number.isFinite(rawPrice)) {
      const displayVal =
        meta?.quoteCurrency === 'BRL'
          ? rawPrice
          : initCurr === 'BRL'
            ? rawPrice * usdBrl
            : rawPrice;
      const decimals = meta?.quoteCurrency === 'BRL' ? 4 : rawPrice >= 10 ? 2 : 4;
      setPriceInput(displayVal.toFixed(decimals).replace('.', ','));
    } else {
      setPriceInput('');
    }

    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 40);
    return () => window.clearTimeout(timer);
  }, [open, initialSymbol]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handlePriceInputChange = (val: string) => {
    setPriceInput(val);
    setFormError(null);
    if (!manualCondition && currentLivePriceInAlertCurrency !== null) {
      const parsed = parseNumericInput(val);
      if (Number.isFinite(parsed) && parsed > 0) {
        setCondition(parsed < currentLivePriceInAlertCurrency ? 'below' : 'above');
      }
    }
  };

  const handleSymbolChange = (nextSym: CoinSymbol) => {
    setSymbol(nextSym);
    setManualCondition(false);
    setFormError(null);
    const meta = coinOptions.find((c) => c.symbol === nextSym);
    const nextCurr: CurrencyCode = meta?.quoteCurrency === 'BRL' ? 'BRL' : alertCurrency;
    if (meta?.quoteCurrency === 'BRL') {
      setAlertCurrency('BRL');
    }
    const rawPrice = tickersBySymbol[nextSym]?.price;
    if (rawPrice && Number.isFinite(rawPrice)) {
      const displayVal =
        meta?.quoteCurrency === 'BRL'
          ? rawPrice
          : nextCurr === 'BRL'
            ? rawPrice * usdBrl
            : rawPrice;
      const decimals = meta?.quoteCurrency === 'BRL' ? 4 : rawPrice >= 10 ? 2 : 4;
      setPriceInput(displayVal.toFixed(decimals).replace('.', ','));
    } else {
      setPriceInput('');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetPrice = parseNumericInput(priceInput);
    if (!Number.isFinite(targetPrice) || targetPrice <= 0) {
      setFormError('Informe um valor numérico maior que zero.');
      return;
    }

    onCreateAlert({
      symbol,
      targetPrice,
      currency: effectiveAlertCurrency,
      condition,
      soundEnabled,
    });
    void playAlertSound(false);
    setFormError(null);
  };

  const visibleAlerts = useMemo(() => {
    const base =
      filterScope === 'coin'
        ? alerts.filter((a) => a.symbol === symbol)
        : alerts;
    return base.slice().sort((a, b) => b.createdAt - a.createdAt);
  }, [alerts, filterScope, symbol]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="alert-manager-title"
        className="flex max-h-[90vh] w-full max-w-[460px] flex-col overflow-hidden rounded-md border border-[#3F3F46]/70 bg-[#121215] shadow-[0_24px_60px_rgba(0,0,0,0.85)]"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#27272A] bg-[#18181B] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[#3B82F6]/30 bg-[#3B82F6]/12 text-[#60A5FA]">
              <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="alert-manager-title"
                className="truncate text-sm font-semibold text-[#F4F4F5]"
              >
                Gerenciador de Alertas
              </h2>
              <p className="truncate text-[11px] text-[#71717A]">
                {selectedMeta?.name ?? symbol}
                {tickersBySymbol[symbol]?.price ? (
                  <>
                    {' · '}
                    <span className="font-mono-tabular text-[#A1A1AA]">
                      Atual:{' '}
                      {formatPrice(
                        tickersBySymbol[symbol].price,
                        effectiveAlertCurrency,
                        effectiveUsdBrl,
                        isBrlOnly ? 4 : undefined,
                      )}
                    </span>
                  </>
                ) : null}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar gerenciador de alertas"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Create Alert Form */}
        <form onSubmit={handleSubmit} className="border-b border-[#27272A] p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Coin Select */}
            <div>
              <label
                htmlFor="alert-coin-select"
                className="mb-1 block text-[11px] font-medium text-[#A1A1AA]"
              >
                Moeda
              </label>
              <select
                id="alert-coin-select"
                value={symbol}
                onChange={(e) => handleSymbolChange(e.target.value)}
                className="h-9 w-full rounded border border-[#27272A] bg-[#18181B] px-2.5 text-xs font-medium text-[#F4F4F5] focus:border-[#3B82F6] focus:outline-none"
              >
                {coinOptions.map((opt) => (
                  <option key={opt.symbol} value={opt.symbol} className="bg-[#18181B]">
                    {opt.symbol} — {opt.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Condition Toggle */}
            <div>
              <span className="mb-1 block text-[11px] font-medium text-[#A1A1AA]">
                Quando o valor passar
              </span>
              <div
                role="group"
                aria-label="Condição do alerta"
                className="grid h-9 grid-cols-2 gap-1 rounded border border-[#27272A] bg-[#18181B] p-0.5"
              >
                <button
                  type="button"
                  onClick={() => {
                    setManualCondition(true);
                    setCondition('above');
                  }}
                  aria-pressed={condition === 'above'}
                  className={`inline-flex items-center justify-center gap-1 rounded-sm px-2 text-[11px] font-medium transition-colors ${
                    condition === 'above'
                      ? 'bg-[#6B8E23]/25 text-[#84A93C]'
                      : 'text-[#71717A] hover:text-[#E4E4E7]'
                  }`}
                >
                  <TrendingUp className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Acima de
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setManualCondition(true);
                    setCondition('below');
                  }}
                  aria-pressed={condition === 'below'}
                  className={`inline-flex items-center justify-center gap-1 rounded-sm px-2 text-[11px] font-medium transition-colors ${
                    condition === 'below'
                      ? 'bg-[#EF4444]/20 text-[#F87171]'
                      : 'text-[#71717A] hover:text-[#E4E4E7]'
                  }`}
                >
                  <TrendingDown className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Abaixo de
                </button>
              </div>
            </div>
          </div>

          {/* Target Value + Currency */}
          <div className="mt-3">
            <label
              htmlFor="alert-target-price"
              className="mb-1 block text-[11px] font-medium text-[#A1A1AA]"
            >
              Valor de disparo ({effectiveAlertCurrency})
            </label>
            <div className="flex items-stretch gap-2">
              <div className="relative flex-1">
                <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 font-mono-tabular text-xs font-medium text-[#71717A]">
                  {effectiveAlertCurrency === 'BRL' ? 'R$' : 'US$'}
                </span>
                <input
                  ref={inputRef}
                  id="alert-target-price"
                  type="text"
                  inputMode="decimal"
                  value={priceInput}
                  onChange={(e) => handlePriceInputChange(e.target.value)}
                  placeholder="0,00"
                  className="h-9 w-full rounded border border-[#27272A] bg-[#18181B] pr-3 pl-10 font-mono-tabular text-xs font-semibold text-[#F4F4F5] placeholder-[#52525B] focus:border-[#3B82F6] focus:outline-none"
                />
              </div>

              {!isBrlOnly && (
                <div
                  role="group"
                  aria-label="Moeda do alerta"
                  className="flex items-center rounded border border-[#27272A] bg-[#18181B] p-0.5"
                >
                  {(['USD', 'BRL'] as CurrencyCode[]).map((curr) => (
                    <button
                      key={curr}
                      type="button"
                      onClick={() => setAlertCurrency(curr)}
                      className={`rounded-sm px-2.5 py-1 font-mono-tabular text-[11px] font-medium transition-colors ${
                        alertCurrency === curr
                          ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                          : 'text-[#71717A] hover:text-[#E4E4E7]'
                      }`}
                    >
                      {curr}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {formError && (
              <p className="mt-1.5 text-[11px] font-medium text-[#F87171]">
                {formError}
              </p>
            )}
          </div>

          {/* System Sound Toggle + Test Button + Save */}
          <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSoundEnabled((prev) => !prev)}
                aria-pressed={soundEnabled}
                className={`inline-flex h-8 items-center gap-1.5 rounded border px-2.5 text-[11px] font-medium transition-colors ${
                  soundEnabled
                    ? 'border-[#3B82F6]/40 bg-[#3B82F6]/12 text-[#60A5FA]'
                    : 'border-[#27272A] bg-[#18181B] text-[#71717A] hover:text-[#E4E4E7]'
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                Som no sistema: {soundEnabled ? 'Ativo' : 'Mudo'}
              </button>

              <button
                type="button"
                onClick={() => void playAlertSound(false)}
                className="inline-flex h-8 items-center gap-1 rounded border border-[#27272A] bg-[#18181B] px-2.5 text-[11px] font-medium text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5]"
              >
                Testar som
              </button>
            </div>

            <button
              type="submit"
              className="inline-flex h-8 items-center gap-1.5 rounded bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#3B82F6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Salvar alerta
            </button>
          </div>
        </form>

        {/* Saved Alerts List */}
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-[#27272A] bg-[#151519] px-4 py-2">
            <span className="text-[11px] font-medium text-[#A1A1AA]">
              Alertas configurados ({visibleAlerts.length})
            </span>
            <div className="flex items-center gap-1 rounded border border-[#27272A] bg-[#121215] p-0.5">
              <button
                type="button"
                onClick={() => setFilterScope('coin')}
                className={`rounded-sm px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                  filterScope === 'coin'
                    ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                    : 'text-[#71717A] hover:text-[#E4E4E7]'
                }`}
              >
                {symbol}
              </button>
              <button
                type="button"
                onClick={() => setFilterScope('all')}
                className={`rounded-sm px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                  filterScope === 'all'
                    ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                    : 'text-[#71717A] hover:text-[#E4E4E7]'
                }`}
              >
                Todos ({alerts.length})
              </button>
            </div>
          </div>

          <div className="max-h-[240px] overflow-y-auto p-2.5">
            {visibleAlerts.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#71717A]">
                Nenhum alerta configurado{filterScope === 'coin' ? ` para ${symbol}` : ''}.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {visibleAlerts.map((item) => {
                  const isTriggered = item.triggeredAt !== null;
                  const itemBrlOnly = item.symbol === 'USDBRL' || item.symbol === 'USDTBRL';
                  const formattedTarget = formatPrice(
                    item.targetPrice,
                    item.currency,
                    1,
                    itemBrlOnly ? 4 : item.targetPrice >= 10 ? 2 : 4,
                  );

                  return (
                    <div
                      key={item.id}
                      className={`flex items-center justify-between gap-2 rounded border px-2.5 py-2 ${
                        item.enabled
                          ? 'border-[#27272A] bg-[#18181B]'
                          : isTriggered
                            ? 'border-[#84A93C]/35 bg-[#6B8E23]/10'
                            : 'border-[#27272A]/60 bg-[#141417] opacity-70'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <CoinEmblem symbol={item.symbol} colored />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-tabular text-xs font-semibold text-[#F4F4F5]">
                              {item.symbol}
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                item.condition === 'above'
                                  ? 'text-[#84A93C]'
                                  : 'text-[#F87171]'
                              }`}
                            >
                              {item.condition === 'above' ? '≥' : '≤'}
                            </span>
                            <span className="truncate font-mono-tabular text-xs font-semibold text-[#F4F4F5]">
                              {formattedTarget}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 text-[10.5px] text-[#71717A]">
                            {isTriggered ? (
                              <span className="inline-flex items-center gap-1 font-medium text-[#84A93C]">
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                Disparado
                              </span>
                            ) : item.enabled ? (
                              <span className="text-[#60A5FA]">Ativo</span>
                            ) : (
                              <span>Pausado</span>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>{item.soundEnabled ? 'Com som' : 'Silencioso'}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        {isTriggered ? (
                          <button
                            type="button"
                            onClick={() => onRearmAlert(item.id)}
                            title="Reativar alerta"
                            aria-label="Reativar alerta"
                            className="inline-flex h-7 items-center gap-1 rounded border border-[#3B82F6]/40 bg-[#3B82F6]/12 px-2 text-[11px] font-medium text-[#60A5FA] transition-colors hover:bg-[#3B82F6]/20"
                          >
                            <RotateCcw className="h-3 w-3" aria-hidden="true" />
                            Reativar
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onToggleAlert(item.id)}
                            title={item.enabled ? 'Pausar alerta' : 'Ativar alerta'}
                            aria-label={item.enabled ? 'Pausar alerta' : 'Ativar alerta'}
                            className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5]"
                          >
                            {item.enabled ? (
                              <Bell className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
                            ) : (
                              <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onDeleteAlert(item.id)}
                          title="Excluir alerta"
                          aria-label="Excluir alerta"
                          className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#71717A] transition-colors hover:border-[#EF4444]/40 hover:bg-[#EF4444]/10 hover:text-[#F87171]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
