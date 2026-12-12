import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleDollarSign, Eye, EyeOff } from 'lucide-react';
import type {
  CandlePoint,
  CurrencyCode,
  PortfolioEntry,
  TickerItem,
} from '../types/crypto.ts';
import { formatPercent, formatPrice, formatQuantity } from '../utils/format.ts';
import { CoinEmblem } from './CoinEmblem.tsx';

interface PortfolioPanelProps {
  portfolio: PortfolioEntry[];
  portfolioHistory: Record<string, number>;
  candlesBySymbol: Record<string, CandlePoint[]>;
  tickersBySymbol: Record<string, TickerItem>;
  currency: CurrencyCode;
  onCurrencyChange: (curr: CurrencyCode) => void;
  usdBrl: number;
  hidePortfolioValues: boolean;
  onToggleHidePortfolioValues: () => void;
  onOpenPortfolioManager: () => void;
}

type ChartMetricMode = 'value' | 'quantity';

const SEGMENT_COLORS = [
  '#3B82F6', // Blue
  '#84A93C', // Green
  '#F59E0B', // Amber
  '#A855F7', // Purple
  '#06B6D4', // Cyan
  '#EC4899', // Pink
  '#EF4444', // Red
  '#10B981', // Emerald
  '#F97316', // Orange
  '#6366F1', // Indigo
];

export function PortfolioPanel({
  portfolio,
  portfolioHistory,
  candlesBySymbol,
  tickersBySymbol,
  currency,
  onCurrencyChange,
  usdBrl,
  hidePortfolioValues,
  onToggleHidePortfolioValues,
  onOpenPortfolioManager,
}: PortfolioPanelProps) {
  const [chartMode, setChartMode] = useState<ChartMetricMode>('value');
  const [hoveredSymbol, setHoveredSymbol] = useState<string | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number } | null>(null);
  const [hoveredHistoryIdx, setHoveredHistoryIdx] = useState<number | null>(null);
  const historyChartRef = useRef<HTMLDivElement | null>(null);
  const historyCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const connectorWrapRef = useRef<HTMLDivElement | null>(null);
  const segmentRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [connectorPaths, setConnectorPaths] = useState<
    Array<{ symbol: string; color: string; d: string; x1: number; y1: number; x2: number; y2: number }>
  >([]);
  const [connectorSize, setConnectorSize] = useState<{ width: number; height: number }>({
    width: 0,
    height: 0,
  });
  const [historyChartSize, setHistoryChartSize] = useState<{ width: number; height: number }>({
    width: 800,
    height: 208,
  });

  useEffect(() => {
    const el = historyChartRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      if (w > 0 && h > 0) {
        setHistoryChartSize((prev) =>
          prev.width === w && prev.height === h ? prev : { width: w, height: h },
        );
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [portfolio.length]);

  const sortedPortfolio = useMemo(
    () => portfolio.slice().sort((a, b) => a.symbol.localeCompare(b.symbol)),
    [portfolio],
  );

  const enrichedEntries = useMemo(() => {
    return sortedPortfolio.map((entry, idx) => {
      const unitPrice = tickersBySymbol[entry.symbol]?.price ?? 0;
      const totalUsd = unitPrice > 0 ? entry.amount * unitPrice : 0;
      return {
        ...entry,
        unitPrice,
        totalUsd,
        color: SEGMENT_COLORS[idx % SEGMENT_COLORS.length],
      };
    });
  }, [sortedPortfolio, tickersBySymbol]);

  const totalUsd = useMemo(
    () => enrichedEntries.reduce((sum, item) => sum + item.totalUsd, 0),
    [enrichedEntries],
  );

  const history30dPoints = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 29);
    const cutoffKey = cutoff.toISOString().slice(0, 10);

    // Build per-coin date -> close map from 30d daily candles
    const dateSet = new Set<string>();
    const closeBySymbolDate: Record<string, Record<string, number>> = {};

    for (const entry of portfolio) {
      const list = candlesBySymbol[entry.symbol] ?? [];
      const map: Record<string, number> = {};
      for (const c of list) {
        const dKey = new Date(c.time * 1000).toISOString().slice(0, 10);
        if (dKey >= cutoffKey && dKey <= todayKey && Number.isFinite(c.close) && c.close > 0) {
          map[dKey] = c.close;
          dateSet.add(dKey);
        }
      }
      closeBySymbolDate[entry.symbol] = map;
    }

    if (totalUsd > 0) {
      dateSet.add(todayKey);
    }

    const sortedDates = Array.from(dateSet).sort();
    const lastKnownClose: Record<string, number> = {};

    return sortedDates
      .map((date) => {
        let dayTotal = 0;
        if (date === todayKey && totalUsd > 0) {
          dayTotal = totalUsd;
        } else {
          for (const entry of portfolio) {
            const close = closeBySymbolDate[entry.symbol]?.[date] ?? lastKnownClose[entry.symbol];
            if (close && close > 0) {
              lastKnownClose[entry.symbol] = close;
              dayTotal += entry.amount * close;
            }
          }
          if (dayTotal <= 0 && portfolioHistory[date] > 0) {
            dayTotal = portfolioHistory[date];
          }
        }
        const [, m, d] = date.split('-');
        return {
          date,
          label: `${d}/${m}`,
          valueUsd: dayTotal,
        };
      })
      .filter((pt) => pt.valueUsd > 0);
  }, [portfolio, candlesBySymbol, portfolioHistory, totalUsd]);

  const historyChartLayout = useMemo(() => {
    const svgW = historyChartSize.width;
    const svgH = historyChartSize.height;
    const padL = 8;
    const padR = 8;
    const padT = 12;
    const padB = 12;
    const plotW = Math.max(40, svgW - padL - padR);
    const plotH = Math.max(40, svgH - padT - padB);

    if (history30dPoints.length === 0) {
      return { svgW, svgH, padL, padR, padT, padB, plotW, plotH, minV: 0, maxV: 0, yMin: 0, yMax: 1, coords: [] };
    }

    const vals = history30dPoints.map((p) => p.valueUsd);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = maxV - minV || maxV * 0.04 || 1;
    const yMin = minV - span * 0.15;
    const yMax = maxV + span * 0.15;

    const coords = history30dPoints.map((pt, idx) => {
      const x =
        history30dPoints.length === 1
          ? padL + plotW / 2
          : padL + (idx / (history30dPoints.length - 1)) * plotW;
      const y = padT + plotH * (1 - (pt.valueUsd - yMin) / (yMax - yMin || 1));
      return { ...pt, x, y };
    });

    return { svgW, svgH, padL, padR, padT, padB, plotW, plotH, minV, maxV, yMin, yMax, coords };
  }, [history30dPoints, historyChartSize]);

  // Draw 30-day chart on a 2x+ supersampled HiDPI Canvas for ultra-smooth anti-aliasing
  useEffect(() => {
    const canvas = historyCanvasRef.current;
    if (!canvas) return;
    const { svgW, svgH, padL, padT, plotW, plotH, coords } = historyChartLayout;
    if (coords.length === 0 || svgW <= 0 || svgH <= 0) return;

    const dpr = Math.max(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(svgW * dpr);
    canvas.height = Math.round(svgH * dpr);

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, svgW, svgH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (coords.length === 1) {
      ctx.save();
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(padL, coords[0].y);
      ctx.lineTo(padL + plotW, coords[0].y);
      ctx.stroke();
      ctx.restore();
    } else {
      const traceSmoothCurve = () => {
        ctx.beginPath();
        ctx.moveTo(coords[0].x, coords[0].y);
        for (let i = 0; i < coords.length - 1; i++) {
          const p0 = coords[Math.max(0, i - 1)];
          const p1 = coords[i];
          const p2 = coords[i + 1];
          const p3 = coords[Math.min(coords.length - 1, i + 2)];
          const cp1x = p1.x + (p2.x - p0.x) / 6;
          const cp1y = p1.y + (p2.y - p0.y) / 6;
          const cp2x = p2.x - (p3.x - p1.x) / 6;
          const cp2y = p2.y - (p3.y - p1.y) / 6;
          ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
        }
      };

      // Area gradient fill
      traceSmoothCurve();
      ctx.lineTo(coords[coords.length - 1].x, padT + plotH);
      ctx.lineTo(coords[0].x, padT + plotH);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
      grad.addColorStop(0, 'rgba(59, 130, 246, 0.28)');
      grad.addColorStop(1, 'rgba(59, 130, 246, 0.0)');
      ctx.fillStyle = grad;
      ctx.fill();

      // Smooth anti-aliased line
      ctx.save();
      traceSmoothCurve();
      ctx.strokeStyle = '#3B82F6';
      ctx.lineWidth = 2.25;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // Thin blue vertical gradient solid lines from each circular point down to the bottom
    ctx.save();
    ctx.lineWidth = 1;
    for (const pt of coords) {
      const lx = Math.round(pt.x) + 0.5;
      const vGrad = ctx.createLinearGradient(0, pt.y, 0, svgH);
      vGrad.addColorStop(0, 'rgba(59, 130, 246, 0.48)');
      vGrad.addColorStop(1, 'rgba(59, 130, 246, 0.04)');
      ctx.strokeStyle = vGrad;
      ctx.beginPath();
      ctx.moveTo(lx, pt.y);
      ctx.lineTo(lx, svgH);
      ctx.stroke();
    }
    ctx.restore();

    // Active vertical crosshair
    if (hoveredHistoryIdx !== null && coords[hoveredHistoryIdx]) {
      const activePt = coords[hoveredHistoryIdx];
      ctx.save();
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(activePt.x, padT);
      ctx.lineTo(activePt.x, padT + plotH);
      ctx.stroke();
      ctx.restore();
    }
  }, [historyChartLayout, hoveredHistoryIdx]);

  const previousDayTotalUsd = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const prevKeys = Object.keys(portfolioHistory)
      .filter((k) => k < todayKey && portfolioHistory[k] > 0)
      .sort();
    if (prevKeys.length > 0) {
      return portfolioHistory[prevKeys[prevKeys.length - 1]];
    }
    if (history30dPoints.length >= 2) {
      return history30dPoints[history30dPoints.length - 2].valueUsd;
    }
    return null;
  }, [portfolioHistory, history30dPoints]);

  const totalDailyDiffUsd = useMemo(() => {
    if (previousDayTotalUsd === null || previousDayTotalUsd <= 0 || totalUsd <= 0) return null;
    return totalUsd - previousDayTotalUsd;
  }, [totalUsd, previousDayTotalUsd]);

  const totalQuantity = useMemo(
    () => enrichedEntries.reduce((sum, item) => sum + item.amount, 0),
    [enrichedEntries],
  );

  const chartSegments = useMemo(() => {
    const denom = chartMode === 'value' ? totalUsd : totalQuantity;
    return enrichedEntries.map((item) => {
      const metric = chartMode === 'value' ? item.totalUsd : item.amount;
      const pct = denom > 0 ? (metric / denom) * 100 : 0;
      return {
        ...item,
        pct,
      };
    });
  }, [enrichedEntries, chartMode, totalUsd, totalQuantity]);

  // Measure bar segments and coin cards to draw smooth S-curve connectors
  useEffect(() => {
    const wrap = connectorWrapRef.current;
    if (!wrap || chartSegments.length === 0) {
      setConnectorPaths([]);
      return;
    }

    const computeConnectors = () => {
      const wrapRect = wrap.getBoundingClientRect();
      if (wrapRect.width <= 0 || wrapRect.height <= 0) return;

      const nextPaths: Array<{
        symbol: string;
        color: string;
        d: string;
        x1: number;
        y1: number;
        x2: number;
        y2: number;
      }> = [];

      for (const seg of chartSegments) {
        const segEl = segmentRefs.current[seg.symbol];
        const cardEl = cardRefs.current[seg.symbol];
        if (!segEl || !cardEl) continue;

        const segRect = segEl.getBoundingClientRect();
        const cardRect = cardEl.getBoundingClientRect();
        if (segRect.width <= 0 || cardRect.width <= 0) continue;

        const x1 = segRect.left + segRect.width / 2 - wrapRect.left;
        const y1 = segRect.bottom - wrapRect.top;
        const x2 = cardRect.left + cardRect.width / 2 - wrapRect.left;
        const y2 = cardRect.top - wrapRect.top;
        const midY = (y1 + y2) / 2;

        const d = `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${x1.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${midY.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
        nextPaths.push({ symbol: seg.symbol, color: seg.color, d, x1, y1, x2, y2 });
      }

      setConnectorSize({ width: wrapRect.width, height: wrapRect.height });
      setConnectorPaths(nextPaths);
    };

    const rafId = window.requestAnimationFrame(computeConnectors);
    const observer = new ResizeObserver(computeConnectors);
    observer.observe(wrap);
    window.addEventListener('resize', computeConnectors);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', computeConnectors);
    };
  }, [chartSegments]);

  return (
    <section
      aria-label="Gestor de portfólio"
      className="flex h-full min-h-0 w-full flex-1 flex-col rounded-md border border-[#27272A] bg-[#18181B]"
    >
      {/* Single Panel Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-b border-[#27272A] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Chart Metric Switcher */}
          <div
            role="group"
            aria-label="Métrica do gráfico"
            className="flex h-7 items-center rounded border border-[#27272A] bg-[#121215] p-0.5"
          >
            <button
              type="button"
              onClick={() => setChartMode('value')}
              className={`rounded-sm px-2.5 py-1 text-[11px] font-medium transition-colors ${
                chartMode === 'value'
                  ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                  : 'text-[#71717A] hover:text-[#E4E4E7]'
              }`}
            >
              Valor (R$)
            </button>
            <button
              type="button"
              onClick={() => setChartMode('quantity')}
              className={`rounded-sm px-2.5 py-1 text-[11px] font-medium transition-colors ${
                chartMode === 'quantity'
                  ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                  : 'text-[#71717A] hover:text-[#E4E4E7]'
              }`}
            >
              Quantidade
            </button>
          </div>

          {/* USD / BRL Switcher */}
          <div
            role="group"
            aria-label="Moeda do portfólio"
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
            onClick={onToggleHidePortfolioValues}
            aria-label={
              hidePortfolioValues ? 'Mostrar valores do portfólio' : 'Ocultar valores do portfólio'
            }
            title={hidePortfolioValues ? 'Mostrar valores' : 'Ocultar valores'}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded border border-[#27272A] bg-[#121215] text-[#A1A1AA] transition-colors hover:border-[#3F3F46] hover:text-[#F4F4F5] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3B82F6]"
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
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded border border-[#3B82F6]/40 bg-[#3B82F6]/12 px-2.5 text-[11px] font-medium text-[#60A5FA] transition-colors hover:border-[#3B82F6] hover:bg-[#3B82F6]/20 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3B82F6]"
          >
            Gerir
          </button>
        </div>
      </div>

      {/* Main Content: Coin Blocks Row Above + Stacked Horizontal Bar Chart Below */}
      {enrichedEntries.length === 0 ? (
        <div className="flex flex-1 items-center justify-center px-4 py-10 text-center text-xs font-normal text-[#71717A]">
          Nenhuma moeda no portfólio. Clique em <strong className="mx-1 font-medium text-[#60A5FA]">Gerir</strong> para adicionar.
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col justify-start gap-3 overflow-y-auto p-4">
          {/* Top Row: Left Total Balance Block + Right 30-Day Value Chart */}
          <div className="flex w-full flex-col gap-3 lg:flex-row lg:items-stretch">
            {/* Left Total Balance Block (distinct background, centered with thin coin icon) */}
            <div className="flex w-full shrink-0 flex-col items-center justify-center gap-2.5 rounded-md border border-[#303648] bg-[#1D212D] px-5 py-4 text-center lg:w-64 xl:w-72">
              <CircleDollarSign className="mb-3 h-16 w-16 text-[#60A5FA]" strokeWidth={1.25} aria-hidden="true" />
              <span className="font-mono-tabular text-[28px] font-bold leading-none text-[#60A5FA] xl:text-[32px]">
                {hidePortfolioValues ? '•••••' : formatPrice(totalUsd, currency, usdBrl)}
              </span>

              {!hidePortfolioValues && totalDailyDiffUsd !== null && previousDayTotalUsd !== null && (
                <span
                  title="Variação do saldo em relação ao dia anterior"
                  className={`inline-flex items-center gap-1.5 font-mono-tabular text-sm font-semibold ${
                    totalDailyDiffUsd >= 0 ? 'text-[#84A93C]' : 'text-[#F87171]'
                  }`}
                >
                  <span>
                    {totalDailyDiffUsd >= 0 ? '+' : '-'}
                    {formatPrice(Math.abs(totalDailyDiffUsd), currency, usdBrl, 2)}
                  </span>
                  <span
                    className={`rounded border px-1.5 py-0.5 text-[11px] font-normal leading-none ${
                      totalDailyDiffUsd >= 0
                        ? 'border-[#84A93C]/45 bg-[#84A93C]/15'
                        : 'border-[#F87171]/45 bg-[#F87171]/15'
                    }`}
                  >
                    {formatPercent((totalDailyDiffUsd / previousDayTotalUsd) * 100, true)}
                  </span>
                </span>
              )}
            </div>

            {/* Right: 30-Day Portfolio Value Chart */}
            {history30dPoints.length > 0 && (() => {
              const { svgW, svgH, coords } = historyChartLayout;
              const activePt =
                hoveredHistoryIdx !== null && coords[hoveredHistoryIdx]
                  ? coords[hoveredHistoryIdx]
                  : null;

              return (
                <div className="min-w-0 flex-1 rounded-md border border-[#27272A] bg-[#121215] px-4 py-3">
                <div className="flex items-stretch gap-2">
                  {/* Chart Area + Floating Tooltip */}
                  <div ref={historyChartRef} className="relative h-48 min-w-0 flex-1 sm:h-52">
                    {activePt && (() => {
                      const pctX = (activePt.x / svgW) * 100;
                      const alignClass =
                        pctX <= 10
                          ? 'translate-x-0'
                          : pctX >= 90
                            ? '-translate-x-full'
                            : '-translate-x-1/2';
                      return (
                        <div
                          role="tooltip"
                          style={{
                            left: `${pctX}%`,
                            top: `${Math.max(8, (activePt.y / svgH) * 100)}%`,
                          }}
                          className={`pointer-events-none absolute z-20 ${alignClass} -translate-y-full -mt-2 flex items-center gap-2 whitespace-nowrap rounded-md border border-[#3F3F46] bg-[#09090B] px-2.5 py-1.5 shadow-xl`}
                        >
                          <span className="font-mono-tabular text-[11px] text-[#A1A1AA]">
                            {activePt.label}
                          </span>
                          <span className="font-mono-tabular text-xs font-semibold text-[#60A5FA]">
                            {hidePortfolioValues
                              ? '•••••'
                              : formatPrice(activePt.valueUsd, currency, usdBrl, 2)}
                          </span>
                        </div>
                      );
                    })()}

                    <canvas
                      ref={historyCanvasRef}
                      role="img"
                      aria-label="Gráfico de saldo do portfólio nos últimos 30 dias"
                      className="block h-full w-full select-none"
                      onMouseLeave={() => setHoveredHistoryIdx(null)}
                      onMouseMove={(e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        if (rect.width <= 0 || coords.length === 0) return;
                        const relX = e.clientX - rect.left;
                        let bestIdx = 0;
                        let bestDist = Infinity;
                        for (let i = 0; i < coords.length; i++) {
                          const d = Math.abs(coords[i].x - relX);
                          if (d < bestDist) {
                            bestDist = d;
                            bestIdx = i;
                          }
                        }
                        setHoveredHistoryIdx(bestIdx);
                      }}
                    />

                    {/* Circular Point Markers for Each Day */}
                    {coords.map((c, idx) => {
                      const isActive = hoveredHistoryIdx === idx;
                      return (
                        <span
                          key={c.date}
                          aria-hidden="true"
                          style={{
                            left: `${(c.x / svgW) * 100}%`,
                            top: `${(c.y / svgH) * 100}%`,
                          }}
                          className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform ${
                            isActive
                              ? 'z-10 h-3 w-3 bg-[#60A5FA] ring-2 ring-[#3B82F6]/40'
                              : 'h-2 w-2 bg-[#3B82F6]'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Bottom X-Axis Date Legend (All 30 days) */}
                {coords.length > 0 && (
                  <div className="mt-1 flex items-center justify-between gap-0.5 overflow-x-auto font-mono-tabular text-[9px] text-[#71717A]">
                    {coords.map((c, idx) => {
                      const isActive = hoveredHistoryIdx === idx;
                      return (
                        <span
                          key={c.date}
                          className={`shrink-0 rounded border px-1 py-0.5 transition-colors duration-150 ${
                            isActive
                              ? 'border-[#3B82F6]/60 bg-[#3B82F6]/15 font-semibold text-[#60A5FA]'
                              : 'border-transparent'
                          }`}
                        >
                          {c.label}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}
          </div>

          {/* Percentage Bar + Curved Connectors + Coin Blocks */}
          <div ref={connectorWrapRef} className="relative flex flex-col gap-10 pt-2">
            {/* Curved SVG Connectors Overlay */}
            {connectorSize.width > 0 && connectorPaths.length > 0 && (
              <svg
                width={connectorSize.width}
                height={connectorSize.height}
                className="pointer-events-none absolute inset-0 z-10 overflow-visible"
                aria-hidden="true"
              >
                {connectorPaths.map((conn) => {
                  const isHighlighted = hoveredSymbol === conn.symbol;
                  const isDimmed = hoveredSymbol !== null && !isHighlighted;
                  return (
                    <g key={conn.symbol}>
                      <path
                        d={conn.d}
                        fill="none"
                        stroke={conn.color}
                        strokeWidth={isHighlighted ? 2.75 : 1.75}
                        strokeOpacity={isDimmed ? 0.2 : isHighlighted ? 1 : 0.65}
                        strokeLinecap="round"
                        className="transition-all duration-200"
                      />
                      <circle
                        cx={conn.x1}
                        cy={conn.y1}
                        r={isHighlighted ? 4 : 3}
                        fill={conn.color}
                        fillOpacity={isDimmed ? 0.25 : 1}
                      />
                      <circle
                        cx={conn.x2}
                        cy={conn.y2}
                        r={isHighlighted ? 4 : 3}
                        fill={conn.color}
                        fillOpacity={isDimmed ? 0.25 : 1}
                      />
                    </g>
                  );
                })}
              </svg>
            )}

            {/* Single Horizontal Stacked Bar (50% width, centered) + Floating Percentage Circle */}
            <div className="relative z-20 mx-auto w-full md:w-1/2">
              {hoveredSymbol && (() => {
                const segIdx = chartSegments.findIndex((s) => s.symbol === hoveredSymbol);
                if (segIdx === -1) return null;
                const seg = chartSegments[segIdx];
                const leftPct =
                  chartSegments.slice(0, segIdx).reduce((acc, s) => acc + Math.max(0, s.pct), 0) +
                  Math.max(0, seg.pct) / 2;
                return (
                  <div
                    role="tooltip"
                    style={{ left: `${leftPct}%` }}
                    className="pointer-events-none absolute -top-2 z-30 flex -translate-x-1/2 -translate-y-full flex-col items-center transition-all duration-200"
                  >
                    <div
                      style={{ backgroundColor: seg.color }}
                      className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-[#111113] font-mono-tabular text-[11px] font-bold text-white shadow-[0_8px_24px_rgba(0,0,0,0.65)]"
                    >
                      {seg.pct.toFixed(1).replace('.', ',')}%
                    </div>
                    <div
                      style={{ borderTopColor: seg.color }}
                      className="h-0 w-0 border-x-[6px] border-t-[7px] border-x-transparent"
                      aria-hidden="true"
                    />
                  </div>
                );
              })()}

              <div
                role="img"
                aria-label="Barra única de porcentagem das moedas no portfólio"
                onMouseLeave={() => {
                  setHoveredSymbol(null);
                  setTooltipPos(null);
                }}
                className="flex h-12 w-full overflow-hidden rounded-md border border-[#27272A] bg-[#121215]"
              >
                {chartSegments.map((seg) => {
                  const isHighlighted = hoveredSymbol === seg.symbol;
                  const isDimmed = hoveredSymbol !== null && !isHighlighted;
                  return (
                    <div
                      key={seg.symbol}
                      ref={(el) => {
                        segmentRefs.current[seg.symbol] = el;
                      }}
                      style={{
                        width: `${Math.max(0, seg.pct)}%`,
                        backgroundColor: seg.color,
                      }}
                      onMouseMove={(e) => {
                        const parentRect = e.currentTarget.parentElement?.getBoundingClientRect();
                        if (!parentRect) return;
                        setHoveredSymbol(seg.symbol);
                        setTooltipPos({
                          x: e.clientX - parentRect.left,
                          y: 0,
                        });
                      }}
                      className={`flex h-full items-center justify-center overflow-hidden border-r border-[#111113]/50 last:border-r-0 transition-all duration-300 ease-out ${
                        isDimmed ? 'opacity-20' : 'opacity-100'
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Coin Blocks in a Single Full-Width Row */}
            <div className="relative z-20 w-full overflow-x-auto py-2">
              <div
                style={{
                  gridTemplateColumns: `repeat(${enrichedEntries.length}, minmax(120px, 1fr))`,
                }}
                className="grid w-full gap-3"
              >
                {enrichedEntries.map((entry) => {
                  const isHovered = hoveredSymbol === entry.symbol;
                  return (
                    <div
                      key={entry.symbol}
                      ref={(el) => {
                        cardRefs.current[entry.symbol] = el;
                      }}
                      onMouseEnter={() => setHoveredSymbol(entry.symbol)}
                      onMouseLeave={() => setHoveredSymbol(null)}
                      style={{
                        borderColor: isHovered ? entry.color : undefined,
                        boxShadow: isHovered
                          ? `inset 0 0 0 1px ${entry.color}, 0 10px 28px ${entry.color}2E`
                          : undefined,
                      }}
                      className="relative flex min-h-[300px] flex-col items-center justify-center gap-1.5 rounded-md border border-[#27272A] bg-[#121215] px-3 py-6 text-center transition-all duration-200 ease-out hover:-translate-y-1 hover:bg-[#181820] sm:min-h-[340px]"
                    >
                  <div className="flex h-20 items-center justify-center">
                    <div className="scale-[3]">
                      <CoinEmblem symbol={entry.symbol} colored />
                    </div>
                  </div>
                  <span className="font-mono-tabular text-base font-semibold text-[#F4F4F5] sm:text-lg">
                    {entry.symbol}
                  </span>
                  <span className="font-mono-tabular text-[20px] font-normal leading-tight text-[#71717A]">
                    {formatQuantity(entry.amount)}
                  </span>
                  <span className="font-mono-tabular text-2xl font-normal leading-tight text-[#F4F4F5]">
                    {hidePortfolioValues
                      ? '•••••'
                      : entry.unitPrice > 0
                        ? formatPrice(entry.totalUsd, currency, usdBrl)
                        : '—'}
                  </span>
                  {!hidePortfolioValues && tickersBySymbol[entry.symbol] && entry.totalUsd > 0 && (() => {
                    const chg = tickersBySymbol[entry.symbol].change24h;
                    const prevUsd = 1 + chg / 100 > 0 ? entry.totalUsd / (1 + chg / 100) : entry.totalUsd;
                    const diffUsd = entry.totalUsd - prevUsd;
                    const isUp = diffUsd >= 0;
                    return (
                      <span
                        className={`mt-1 inline-flex items-center gap-1.5 font-mono-tabular text-sm font-semibold ${
                          isUp ? 'text-[#84A93C]' : 'text-[#F87171]'
                        }`}
                      >
                        <span>
                          {isUp ? '+' : '-'}
                          {formatPrice(Math.abs(diffUsd), currency, usdBrl, 2)}
                        </span>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[11px] font-normal leading-none ${
                            isUp
                              ? 'border-[#84A93C]/45 bg-[#84A93C]/15'
                              : 'border-[#F87171]/45 bg-[#F87171]/15'
                          }`}
                        >
                          {formatPercent(chg, true)}
                        </span>
                      </span>
                    );
                  })()}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
