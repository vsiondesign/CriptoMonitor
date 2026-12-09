import { useEffect, useMemo, useRef, useState } from 'react';
import { Briefcase, Check, Pencil, Plus, Trash2, X } from 'lucide-react';
import type {
  BinanceUsdtPair,
  BinanceUsdtPairsResponse,
  CoinMeta,
  CoinSymbol,
  CurrencyCode,
  PortfolioEntry,
  TickerItem,
} from '../types/crypto.ts';
import { formatCompactPrice, formatQuantity } from '../utils/format.ts';
import { CoinEmblem } from './CoinEmblem.tsx';

interface PortfolioManagerModalProps {
  open: boolean;
  coins: CoinMeta[];
  portfolio: PortfolioEntry[];
  tickersBySymbol: Record<string, TickerItem>;
  currency: CurrencyCode;
  usdBrl: number;
  onClose: () => void;
  onUpsertEntry: (symbol: CoinSymbol, amount: number) => void;
  onRemoveEntry: (symbol: CoinSymbol) => void;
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

export function PortfolioManagerModal({
  open,
  coins,
  portfolio,
  tickersBySymbol,
  currency,
  usdBrl,
  onClose,
  onUpsertEntry,
  onRemoveEntry,
}: PortfolioManagerModalProps) {
  const [symbol, setSymbol] = useState<CoinSymbol>(coins[0]?.symbol ?? 'BTC');
  const [amountInput, setAmountInput] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [editingSymbol, setEditingSymbol] = useState<CoinSymbol | null>(null);
  const [binancePairs, setBinancePairs] = useState<BinanceUsdtPair[]>([]);

  const amountInputRef = useRef<HTMLInputElement | null>(null);

  // Build deduplicated selectable coin list: watchlist coins + portfolio coins + Binance USDT pairs
  const allCoinSymbols = useMemo(() => {
    const seen = new Set<string>();
    const list: Array<{ symbol: string; label: string }> = [];

    for (const c of coins) {
      if (!seen.has(c.symbol)) {
        seen.add(c.symbol);
        list.push({ symbol: c.symbol, label: `${c.symbol} — ${c.name}` });
      }
    }
    for (const p of portfolio) {
      if (!seen.has(p.symbol)) {
        seen.add(p.symbol);
        list.push({ symbol: p.symbol, label: p.symbol });
      }
    }
    for (const b of binancePairs) {
      if (!seen.has(b.symbol)) {
        seen.add(b.symbol);
        list.push({ symbol: b.symbol, label: `${b.symbol} (Binance)` });
      }
    }
    return list;
  }, [coins, portfolio, binancePairs]);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setEditingSymbol(null);
    const defaultSym = coins[0]?.symbol ?? 'BTC';
    setSymbol(defaultSym);
    const existing = portfolio.find((p) => p.symbol === defaultSym);
    setAmountInput(existing ? String(existing.amount).replace('.', ',') : '');

    let cancelled = false;
    fetch('/api/binance/usdt-pairs')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: BinanceUsdtPairsResponse | null) => {
        if (!cancelled && data?.pairs) {
          setBinancePairs(data.pairs);
        }
      })
      .catch(() => {
        // Watchlist coins remain available
      });

    const timer = window.setTimeout(() => {
      amountInputRef.current?.focus();
    }, 40);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, coins]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const binancePriceBySymbol = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of binancePairs) {
      map.set(b.symbol, b.price);
    }
    return map;
  }, [binancePairs]);

  const getUnitPriceUsd = (sym: CoinSymbol): number => {
    const live = tickersBySymbol[sym]?.price;
    if (typeof live === 'number' && Number.isFinite(live) && live > 0) return live;
    return binancePriceBySymbol.get(sym) ?? 0;
  };

  const handleSelectSymbolChange = (nextSym: CoinSymbol) => {
    setSymbol(nextSym);
    setErrorMsg(null);
    const existing = portfolio.find((p) => p.symbol === nextSym);
    if (existing) {
      setEditingSymbol(nextSym);
      setAmountInput(String(existing.amount).replace('.', ','));
    } else {
      setEditingSymbol(null);
      setAmountInput('');
    }
  };

  const handleStartEdit = (entry: PortfolioEntry) => {
    setSymbol(entry.symbol);
    setEditingSymbol(entry.symbol);
    setAmountInput(String(entry.amount).replace('.', ','));
    setErrorMsg(null);
    window.setTimeout(() => {
      amountInputRef.current?.focus();
      amountInputRef.current?.select();
    }, 20);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseNumericInput(amountInput);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setErrorMsg('Informe uma quantidade válida maior que zero.');
      return;
    }
    onUpsertEntry(symbol, parsed);
    setEditingSymbol(null);
    setAmountInput('');
    setErrorMsg(null);
  };

  const parsedPreviewAmount = parseNumericInput(amountInput);
  const selectedUnitPrice = getUnitPriceUsd(symbol);
  const previewTotalUsd =
    Number.isFinite(parsedPreviewAmount) && parsedPreviewAmount > 0 && selectedUnitPrice > 0
      ? parsedPreviewAmount * selectedUnitPrice
      : null;

  const existingEntry = portfolio.find((p) => p.symbol === symbol);
  const isUpdating = editingSymbol === symbol || Boolean(existingEntry);

  const portfolioTotalUsd = useMemo(
    () =>
      portfolio.reduce((sum, entry) => {
        const price = getUnitPriceUsd(entry.symbol);
        return sum + entry.amount * price;
      }, 0),
    [portfolio, tickersBySymbol, binancePriceBySymbol],
  );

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
        aria-labelledby="portfolio-manager-title"
        className="flex max-h-[90vh] w-full max-w-[480px] flex-col overflow-hidden rounded-md border border-[#3F3F46]/70 bg-[#121215] shadow-[0_24px_60px_rgba(0,0,0,0.85)]"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#27272A] bg-[#18181B] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[#3B82F6]/30 bg-[#3B82F6]/12 text-[#60A5FA]">
              <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="portfolio-manager-title"
                className="truncate text-sm font-semibold text-[#F4F4F5]"
              >
                Gerenciador de Portfólio
              </h2>
              <p className="truncate text-[11px] text-[#71717A]">
                {portfolio.length}{' '}
                {portfolio.length === 1 ? 'moeda cadastrada' : 'moedas cadastradas'} · Valores em{' '}
                {currency}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar gerenciador de portfólio"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {/* Add / Edit Form */}
        <form onSubmit={handleSubmit} className="border-b border-[#27272A] bg-[#141418] p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="portfolio-symbol-select"
                className="mb-1 block text-[11px] font-medium text-[#A1A1AA]"
              >
                Moeda
              </label>
              <select
                id="portfolio-symbol-select"
                value={symbol}
                onChange={(e) => handleSelectSymbolChange(e.target.value)}
                className="h-9 w-full rounded border border-[#27272A] bg-[#18181B] px-2.5 text-xs font-medium text-[#F4F4F5] focus:border-[#3B82F6] focus:outline-none"
              >
                {allCoinSymbols.map((opt) => (
                  <option key={opt.symbol} value={opt.symbol}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="portfolio-amount-input"
                className="mb-1 block text-[11px] font-medium text-[#A1A1AA]"
              >
                Quantidade
              </label>
              <input
                ref={amountInputRef}
                id="portfolio-amount-input"
                type="text"
                inputMode="decimal"
                value={amountInput}
                onChange={(e) => {
                  setAmountInput(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder="Ex: 0,25"
                className="h-9 w-full rounded border border-[#27272A] bg-[#18181B] px-3 font-mono-tabular text-xs font-semibold text-[#F4F4F5] placeholder-[#52525B] focus:border-[#3B82F6] focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-[#71717A]">
              Cotação atual:{' '}
              <span className="font-mono-tabular font-normal text-[#A1A1AA]">
                {selectedUnitPrice > 0 ? formatCompactPrice(selectedUnitPrice, currency, usdBrl) : '—'}
              </span>
            </span>
            {previewTotalUsd !== null && (
              <span className="text-[#71717A]">
                Valor estimado:{' '}
                <span className="font-mono-tabular font-normal text-[#60A5FA]">
                  {formatCompactPrice(previewTotalUsd, currency, usdBrl)}
                </span>
              </span>
            )}
          </div>

          {errorMsg && (
            <p role="alert" className="mt-2 text-xs font-medium text-[#F87171]">
              {errorMsg}
            </p>
          )}

          <div className="mt-3 flex items-center justify-end gap-2">
            {editingSymbol && (
              <button
                type="button"
                onClick={() => {
                  setEditingSymbol(null);
                  setAmountInput('');
                  setErrorMsg(null);
                }}
                className="inline-flex h-8 items-center rounded border border-[#27272A] bg-[#18181B] px-3 text-xs font-medium text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5]"
              >
                Cancelar
              </button>
            )}
            <button
              type="submit"
              className="inline-flex h-8 items-center gap-1.5 rounded border border-[#3B82F6] bg-[#2563EB] px-3.5 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
            >
              {isUpdating ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  Atualizar moeda
                </>
              ) : (
                <>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Adicionar ao portfólio
                </>
              )}
            </button>
          </div>
        </form>

        {/* Portfolio Items List */}
        <div className="flex-1 overflow-y-auto p-4">
          {portfolio.length === 0 ? (
            <div className="rounded border border-dashed border-[#27272A] bg-[#141418]/60 py-6 text-center text-xs text-[#71717A]">
              Nenhuma moeda adicionada ao portfólio ainda.
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              {portfolio.map((entry) => {
                const unitPrice = getUnitPriceUsd(entry.symbol);
                const totalValue = unitPrice > 0 ? entry.amount * unitPrice : 0;
                const isEditingThis = editingSymbol === entry.symbol;

                return (
                  <div
                    key={entry.symbol}
                    className={`flex items-center justify-between gap-2 rounded border px-3 py-2 transition-colors ${
                      isEditingThis
                        ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                        : 'border-[#27272A] bg-[#18181B]'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <CoinEmblem symbol={entry.symbol} colored />
                      <div className="min-w-0">
                        <div className="font-mono-tabular text-xs font-normal text-[#F4F4F5]">
                          {entry.symbol}
                        </div>
                        <div className="font-mono-tabular text-[11px] font-normal text-[#A1A1AA]">
                          Qtd: {formatQuantity(entry.amount)}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <div className="text-right font-mono-tabular">
                        <div className="text-xs font-normal text-[#F4F4F5]">
                          {unitPrice > 0 ? formatCompactPrice(totalValue, currency, usdBrl) : '—'}
                        </div>
                        <div className="text-[10px] font-normal text-[#71717A]">
                          {unitPrice > 0 ? formatCompactPrice(unitPrice, currency, usdBrl) : 'Sem cotação'}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleStartEdit(entry)}
                        title={`Editar quantidade de ${entry.symbol}`}
                        aria-label={`Editar ${entry.symbol}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#3B82F6]/50 hover:text-[#60A5FA]"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (editingSymbol === entry.symbol) {
                            setEditingSymbol(null);
                            setAmountInput('');
                          }
                          onRemoveEntry(entry.symbol);
                        }}
                        title={`Remover ${entry.symbol} do portfólio`}
                        aria-label={`Remover ${entry.symbol}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#EF4444]/50 hover:text-[#F87171]"
                      >
                        <Trash2 className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer with Overall Total */}
        <div className="flex items-center justify-between border-t border-[#27272A] bg-[#18181B] px-4 py-3">
          <span className="text-xs font-normal text-[#A1A1AA]">Total do Portfólio</span>
          <span className="font-mono-tabular text-sm font-bold text-[#F4F4F5]">
            {formatCompactPrice(portfolioTotalUsd, currency, usdBrl)}
          </span>
        </div>
      </div>
    </div>
  );
}
