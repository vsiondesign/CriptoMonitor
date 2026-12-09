import type React from 'react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type {
  ChartAnchor,
  ChartDrawing,
  DrawingToolType,
  IndicatorSettings,
} from '../types/chartTools.ts';
import {
  CANDLE_INTERVALS,
  type CandleInterval,
  type CandlePoint,
  type CoinMeta,
  type CurrencyCode,
  type TickerItem,
} from '../types/crypto.ts';
import {
  formatCandleAxisLabel,
  formatCompactPrice,
} from '../utils/format.ts';
import {
  computeIndicators,
  computePivotLevels,
  type EnrichedCandle,
} from '../utils/indicators.ts';
import { ChartDrawingsOverlay } from './ChartDrawingsOverlay.tsx';
import { ChartToolbar } from './ChartToolbar.tsx';

interface DailyCandlestickChartProps {
  coin: CoinMeta;
  ticker: TickerItem | undefined;
  candles: CandlePoint[];
  loading: boolean;
  loadingHistory: boolean;
  hasMoreHistory: boolean;
  error: string | null;
  interval: CandleInterval;
  onIntervalChange: (interval: CandleInterval) => void;
  currency: CurrencyCode;
  onCurrencyChange: (curr: CurrencyCode) => void;
  usdBrl: number;
  onRetry: () => void;
  onLoadMoreHistory: () => void;
  isLiveConnected: boolean;
  chartHeight: number;
  onChartHeightChange: React.Dispatch<React.SetStateAction<number>>;
  indicators: IndicatorSettings;
  onIndicatorsChange: React.Dispatch<React.SetStateAction<IndicatorSettings>>;
  drawingsByKey: Record<string, ChartDrawing[]>;
  onDrawingsByKeyChange: React.Dispatch<React.SetStateAction<Record<string, ChartDrawing[]>>>;
  activeAlertsCount: number;
  onOpenAlerts: () => void;
}

const DEFAULT_VISIBLE_COUNT = 60;
const MAX_VISIBLE_COUNT = 3500;
const DEFAULT_RIGHT_PADDING = 1.5;
const DEFAULT_CHART_HEIGHT = 640;
const MIN_CHART_HEIGHT = 200;

const INTERVAL_SECONDS: Record<CandleInterval, number> = {
  '15m': 900,
  '30m': 1800,
  '1h': 3600,
  '4h': 14400,
  '1d': 86400,
  '1w': 604800,
  '1M': 2592000,
};

function safeSetPointerCapture(el: Element | null, pointerId: number) {
  if (!el) return;
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // Ignore when pointer is synthetic or already inactive
  }
}

function safeReleasePointerCapture(el: Element | null, pointerId: number) {
  if (!el) return;
  try {
    if (el.hasPointerCapture(pointerId)) {
      el.releasePointerCapture(pointerId);
    }
  } catch {
    // Ignore when pointer capture was already released
  }
}

export function DailyCandlestickChart({
  coin,
  ticker,
  candles,
  loading,
  loadingHistory,
  hasMoreHistory,
  error,
  interval,
  onIntervalChange,
  currency,
  onCurrencyChange,
  usdBrl,
  onRetry,
  onLoadMoreHistory,
  chartHeight,
  onChartHeightChange: setChartHeight,
  indicators,
  onIndicatorsChange: setIndicators,
  drawingsByKey,
  onDrawingsByKeyChange: setDrawingsByKey,
  activeAlertsCount,
  onOpenAlerts,
}: DailyCandlestickChartProps) {
  const clipId = useId();
  const oscClipId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isResizingHeight, setIsResizingHeight] = useState<boolean>(false);
  const [chartWidth, setChartWidth] = useState<number>(960);
  const [hoveredSeriesIndex, setHoveredSeriesIndex] = useState<number | null>(null);
  const [pointerPos, setPointerPos] = useState<{ x: number; y: number } | null>(null);

  // Drawing Tool draft/selection state
  const [activeTool, setActiveTool] = useState<DrawingToolType>('pan');
  const [draftPoints, setDraftPoints] = useState<ChartAnchor[]>([]);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);

  // Free-form 2D Pan & Zoom state (unbounded)
  const [visibleCount, setVisibleCount] = useState<number>(DEFAULT_VISIBLE_COUNT);
  const [panX, setPanX] = useState<number>(0);
  const [manualYRange, setManualYRange] = useState<{ center: number; span: number } | null>(null);
  const [dragMode, setDragMode] = useState<'none' | 'pan' | 'y-zoom' | 'anchor' | 'drawing'>('none');

  const canvasDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startPanX: number;
    startCenter: number;
    startSpan: number;
    verticalActivated: boolean;
  } | null>(null);

  const yAxisDragRef = useRef<{
    pointerId: number;
    startY: number;
    startCenter: number;
    startSpan: number;
  } | null>(null);

  const anchorDragRef = useRef<{
    pointerId: number;
    drawingId: string;
    pointIndex: number;
  } | null>(null);

  const drawingDragRef = useRef<{
    pointerId: number;
    drawingId: string;
    startX: number;
    startY: number;
    startSpan: number;
    startPoints: ChartAnchor[];
    startIdxFloats: number[];
  } | null>(null);

  const heightResizeRef = useRef<{
    pointerId: number;
    startY: number;
    startHeight: number;
  } | null>(null);

  const isBrlQuoted = coin.quoteCurrency === 'BRL';
  const effectiveCurrency: CurrencyCode = isBrlQuoted ? 'BRL' : currency;
  const effectiveUsdBrl = isBrlQuoted ? 1 : usdBrl;
  const priceDecimals = isBrlQuoted ? 4 : undefined;

  const drawingKey = `${coin.symbol}:${interval}`;
  const drawings = drawingsByKey[drawingKey] ?? [];

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        setChartWidth(Math.floor(rect.width));
      }
    };

    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Merge live ticker price once for all indicators
  const mergedCandles = useMemo<CandlePoint[]>(() => {
    if (candles.length === 0) return [];
    const merged = candles.slice();
    if (ticker && Number.isFinite(ticker.price)) {
      const last = merged[merged.length - 1];
      const livePrice = ticker.price;
      merged[merged.length - 1] = {
        ...last,
        close: livePrice,
        high: Math.max(last.high, livePrice),
        low: Math.min(last.low, livePrice),
      };
    }
    return merged;
  }, [candles, ticker]);

  // Calculate Bollinger Bands, EMA 20, Stochastic RSI
  const fullSeries = useMemo<EnrichedCandle[]>(
    () => computeIndicators(mergedCandles),
    [mergedCandles],
  );

  // Pivot levels from previous completed session/candle
  const pivotLevels = useMemo(
    () => (indicators.pivot ? computePivotLevels(mergedCandles, interval) : null),
    [indicators.pivot, mergedCandles, interval],
  );

  // Continuous unbounded horizontal window [viewStart, viewEnd]
  const viewEnd = fullSeries.length + DEFAULT_RIGHT_PADDING + panX;
  const viewStart = viewEnd - visibleCount;

  // Chart geometry (reserves lower oscillator pane when Stochastic RSI is active)
  const pad = { top: 18, right: 92, bottom: 28, left: 12 };
  const oscGap = indicators.stochRsi ? 16 : 0;
  const oscHeight = indicators.stochRsi
    ? Math.max(76, Math.min(132, Math.round(chartHeight * 0.22)))
    : 0;
  const plotWidth = Math.max(120, chartWidth - pad.left - pad.right);
  const plotHeight = Math.max(
    110,
    chartHeight - pad.top - pad.bottom - oscHeight - oscGap,
  );
  const oscTop = pad.top + plotHeight + oscGap;
  const gridBottom = indicators.stochRsi ? oscTop + oscHeight : pad.top + plotHeight;
  const stepWidth = plotWidth / Math.max(0.5, visibleCount);
  const candleWidth = Math.max(1, Math.min(26, stepWidth * 0.68));

  // Auto-fit price range from candles + active overlays in view
  const autoYRange = useMemo(() => {
    if (fullSeries.length === 0) {
      return { min: 0, max: 1, center: 0.5, span: 1 };
    }

    const iStart = Math.max(0, Math.floor(viewStart));
    const iEnd = Math.min(fullSeries.length - 1, Math.ceil(viewEnd));

    let min = Infinity;
    let max = -Infinity;

    if (iEnd >= iStart) {
      for (let i = iStart; i <= iEnd; i++) {
        const item = fullSeries[i];
        if (!item) continue;
        if (item.candle.low < min) min = item.candle.low;
        if (item.candle.high > max) max = item.candle.high;
        if (indicators.bollinger && item.bb) {
          if (item.bb.lower < min) min = item.bb.lower;
          if (item.bb.upper > max) max = item.bb.upper;
        }
        if (indicators.ema && item.ema !== null) {
          if (item.ema < min) min = item.ema;
          if (item.ema > max) max = item.ema;
        }
      }
    }

    if (!Number.isFinite(min) || !Number.isFinite(max)) {
      for (const item of fullSeries) {
        if (item.candle.low < min) min = item.candle.low;
        if (item.candle.high > max) max = item.candle.high;
      }
    }

    const rawSpan = max - min || max * 0.02 || 1;
    const paddedMin = min - rawSpan * 0.08;
    const paddedMax = max + rawSpan * 0.08;
    const span = paddedMax - paddedMin || 1;
    return {
      min: paddedMin,
      max: paddedMax,
      center: (paddedMin + paddedMax) / 2,
      span,
    };
  }, [fullSeries, viewStart, viewEnd, indicators.bollinger, indicators.ema]);

  const activeCenter = manualYRange ? manualYRange.center : autoYRange.center;
  const activeSpan = manualYRange ? manualYRange.span : autoYRange.span;
  const minPrice = activeCenter - activeSpan / 2;
  const maxPrice = activeCenter + activeSpan / 2;

  // Reset viewport & draft state when switching asset or interval
  useEffect(() => {
    setHoveredSeriesIndex(null);
    setPointerPos(null);
    setVisibleCount(DEFAULT_VISIBLE_COUNT);
    setPanX(0);
    setManualYRange(null);
    setDraftPoints([]);
    setSelectedDrawingId(null);
  }, [coin.symbol, interval]);

  // Keyboard shortcuts: Escape cancels drawing draft, Delete/Backspace deletes selected drawing
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (draftPoints.length > 0 || activeTool !== 'pan') {
          setDraftPoints([]);
          setActiveTool('pan');
        } else if (selectedDrawingId) {
          setSelectedDrawingId(null);
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedDrawingId) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        e.preventDefault();
        setDrawingsByKey((prev) => ({
          ...prev,
          [drawingKey]: (prev[drawingKey] ?? []).filter((d) => d.id !== selectedDrawingId),
        }));
        setSelectedDrawingId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [draftPoints.length, activeTool, selectedDrawingId, drawingKey, setDrawingsByKey]);

  // Non-passive wheel zoom (over canvas = horizontal zoom; over Y-axis = vertical zoom)
  const wheelStateRef = useRef({
    visibleCount,
    panX,
    totalLength: fullSeries.length,
    plotWidth,
    padLeft: pad.left,
    activeCenter,
    activeSpan,
  });
  wheelStateRef.current = {
    visibleCount,
    panX,
    totalLength: fullSeries.length,
    plotWidth,
    padLeft: pad.left,
    activeCenter,
    activeSpan,
  };

  // Automatically load older historical candles whenever the visible region approaches/crosses the left edge
  useEffect(() => {
    if (
      !loading &&
      !loadingHistory &&
      hasMoreHistory &&
      fullSeries.length > 0 &&
      viewStart < 45
    ) {
      onLoadMoreHistory();
    }
  }, [loading, loadingHistory, hasMoreHistory, fullSeries.length, viewStart, onLoadMoreHistory]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const handleWheel = (e: WheelEvent) => {
      const st = wheelStateRef.current;
      if (st.totalLength === 0) return;

      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const relX = e.clientX - rect.left - st.padLeft;

      // Wheel over right Y-axis legend -> vertical zoom
      if (relX > st.plotWidth) {
        const zoomMult = Math.exp(e.deltaY * 0.0018);
        const nextSpan = Math.max(1e-8, Math.min(1e12, st.activeSpan * zoomMult));
        if (Number.isFinite(nextSpan) && Number.isFinite(st.activeCenter)) {
          setManualYRange({ center: st.activeCenter, span: nextSpan });
        }
        return;
      }

      // Wheel over chart canvas -> free horizontal zoom anchored at cursor X
      const anchorRatio = Math.min(1.5, Math.max(-0.5, relX / (st.plotWidth || 1)));
      const factor = Math.exp(e.deltaY * 0.0014);
      const nextCount = Math.max(2.5, Math.min(MAX_VISIBLE_COUNT, st.visibleCount * factor));
      const deltaCount = nextCount - st.visibleCount;

      const nextPanX = st.panX + deltaCount * (1 - anchorRatio);
      if (Number.isFinite(nextCount) && Number.isFinite(nextPanX)) {
        setVisibleCount(nextCount);
        setPanX(nextPanX);
        setHoveredSeriesIndex(null);
      }
    };

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, []);

  const indexToX = useCallback(
    (idx: number): number => {
      const rel = (idx + 0.5 - viewStart) / Math.max(0.5, visibleCount);
      return pad.left + rel * plotWidth;
    },
    [viewStart, visibleCount, pad.left, plotWidth],
  );

  const priceToY = useCallback(
    (price: number): number => {
      const ratio = (price - minPrice) / (maxPrice - minPrice || 1);
      return pad.top + plotHeight * (1 - ratio);
    },
    [minPrice, maxPrice, pad.top, plotHeight],
  );

  const yToPrice = useCallback(
    (y: number): number => {
      const ratio = 1 - (y - pad.top) / (plotHeight || 1);
      return minPrice + ratio * (maxPrice - minPrice);
    },
    [minPrice, maxPrice, pad.top, plotHeight],
  );

  const stepSec = INTERVAL_SECONDS[interval];

  const indexFloatToTime = useCallback(
    (idxFloat: number): number => {
      if (fullSeries.length === 0) return Math.floor(Date.now() / 1000);
      const lastIdx = fullSeries.length - 1;
      if (idxFloat <= 0) {
        return Math.round(fullSeries[0].candle.time + idxFloat * stepSec);
      }
      if (idxFloat >= lastIdx) {
        return Math.round(fullSeries[lastIdx].candle.time + (idxFloat - lastIdx) * stepSec);
      }
      const lo = Math.floor(idxFloat);
      const hi = Math.min(lastIdx, lo + 1);
      const frac = idxFloat - lo;
      const t0 = fullSeries[lo].candle.time;
      const t1 = fullSeries[hi].candle.time;
      return Math.round(t0 + (t1 - t0) * frac);
    },
    [fullSeries, stepSec],
  );

  const timeToIndexFloat = useCallback(
    (timeSec: number): number => {
      if (fullSeries.length === 0) return 0;
      const firstTime = fullSeries[0].candle.time;
      const lastIdx = fullSeries.length - 1;
      const lastTime = fullSeries[lastIdx].candle.time;

      if (timeSec <= firstTime) {
        return (timeSec - firstTime) / stepSec;
      }
      if (timeSec >= lastTime) {
        return lastIdx + (timeSec - lastTime) / stepSec;
      }

      // Binary search for bracketing candle timestamps
      let lo = 0;
      let hi = lastIdx;
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1;
        if (fullSeries[mid].candle.time <= timeSec) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      const t0 = fullSeries[lo].candle.time;
      const t1 = fullSeries[hi].candle.time;
      const frac = t1 > t0 ? (timeSec - t0) / (t1 - t0) : 0;
      return lo + frac;
    },
    [fullSeries, stepSec],
  );

  const timeToX = useCallback(
    (timeSec: number): number => {
      if (fullSeries.length === 0) return pad.left;
      return indexToX(timeToIndexFloat(timeSec));
    },
    [fullSeries.length, pad.left, indexToX, timeToIndexFloat],
  );

  const screenToAnchor = useCallback(
    (localX: number, localY: number): ChartAnchor => {
      const clampedX = Math.max(pad.left, Math.min(pad.left + plotWidth, localX));
      const clampedY = Math.max(pad.top, Math.min(pad.top + plotHeight, localY));
      const idxFloat = viewStart + ((clampedX - pad.left) / (plotWidth || 1)) * visibleCount;
      return {
        time: indexFloatToTime(idxFloat),
        price: Math.max(0, yToPrice(clampedY)),
      };
    },
    [pad.left, pad.top, plotWidth, plotHeight, viewStart, visibleCount, indexFloatToTime, yToPrice],
  );

  // Build Bollinger Bands paths
  const bollingerPaths = useMemo(() => {
    if (!indicators.bollinger) {
      return { areaPath: '', upperPath: '', middlePath: '', lowerPath: '' };
    }
    const pts: Array<{ x: number; upperY: number; middleY: number; lowerY: number }> = [];
    for (let i = 0; i < fullSeries.length; i++) {
      const bb = fullSeries[i].bb;
      if (!bb) continue;
      if (i < viewStart - 5 || i > viewEnd + 5) continue;
      pts.push({
        x: indexToX(i),
        upperY: priceToY(bb.upper),
        middleY: priceToY(bb.middle),
        lowerY: priceToY(bb.lower),
      });
    }

    if (pts.length < 2) {
      return { areaPath: '', upperPath: '', middlePath: '', lowerPath: '' };
    }

    const upperPath = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.upperY.toFixed(1)}`)
      .join(' ');
    const middlePath = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.middleY.toFixed(1)}`)
      .join(' ');
    const lowerPath = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.lowerY.toFixed(1)}`)
      .join(' ');
    const lowerReversed = [...pts]
      .reverse()
      .map((p) => `L ${p.x.toFixed(1)} ${p.lowerY.toFixed(1)}`)
      .join(' ');

    return {
      areaPath: `${upperPath} ${lowerReversed} Z`,
      upperPath,
      middlePath,
      lowerPath,
    };
  }, [indicators.bollinger, fullSeries, viewStart, viewEnd, indexToX, priceToY]);

  // Build EMA 20 path
  const emaPath = useMemo(() => {
    if (!indicators.ema) return '';
    const pts: string[] = [];
    for (let i = 0; i < fullSeries.length; i++) {
      const ema = fullSeries[i].ema;
      if (ema === null) continue;
      if (i < viewStart - 5 || i > viewEnd + 5) continue;
      const x = indexToX(i).toFixed(1);
      const y = priceToY(ema).toFixed(1);
      pts.push(`${pts.length === 0 ? 'M' : 'L'} ${x} ${y}`);
    }
    return pts.length >= 2 ? pts.join(' ') : '';
  }, [indicators.ema, fullSeries, viewStart, viewEnd, indexToX, priceToY]);

  // Build Stochastic RSI %K / %D paths in lower pane
  const stochPaths = useMemo(() => {
    if (!indicators.stochRsi || oscHeight <= 0) {
      return { kPath: '', dPath: '', latestK: null as number | null, latestD: null as number | null };
    }
    const kPts: string[] = [];
    const dPts: string[] = [];
    let latestK: number | null = null;
    let latestD: number | null = null;

    const valToOscY = (v: number) => oscTop + oscHeight * (1 - Math.max(0, Math.min(100, v)) / 100);

    for (let i = 0; i < fullSeries.length; i++) {
      const sr = fullSeries[i].stochRsi;
      if (!sr) continue;
      latestK = sr.k;
      latestD = sr.d;
      if (i < viewStart - 5 || i > viewEnd + 5) continue;
      const x = indexToX(i).toFixed(1);
      kPts.push(`${kPts.length === 0 ? 'M' : 'L'} ${x} ${valToOscY(sr.k).toFixed(1)}`);
      dPts.push(`${dPts.length === 0 ? 'M' : 'L'} ${x} ${valToOscY(sr.d).toFixed(1)}`);
    }

    return {
      kPath: kPts.length >= 2 ? kPts.join(' ') : '',
      dPath: dPts.length >= 2 ? dPts.join(' ') : '',
      latestK,
      latestD,
    };
  }, [indicators.stochRsi, oscHeight, oscTop, fullSeries, viewStart, viewEnd, indexToX]);

  const gridTicks = useMemo(() => {
    const count = Math.max(5, Math.min(14, Math.round(plotHeight / 95)));
    const ticks: Array<{ price: number; y: number }> = [];
    for (let i = 0; i < count; i++) {
      const ratio = i / (count - 1);
      const p = minPrice + (maxPrice - minPrice) * (1 - ratio);
      ticks.push({ price: p, y: pad.top + plotHeight * ratio });
    }
    return ticks;
  }, [minPrice, maxPrice, pad.top, plotHeight]);

  // Continuous X-axis time ticks
  const xTicks = useMemo(() => {
    if (fullSeries.length === 0) return [];
    const targetCount = chartWidth < 560 ? 4 : 6;
    const baseCandleIdx = fullSeries.length - 1;
    const baseTime = fullSeries[baseCandleIdx].candle.time;
    const visibleSpanSeconds = visibleCount * stepSec;

    const ticks: Array<{ key: string; x: number; label: string }> = [];
    for (let k = 0; k < targetCount; k++) {
      const frac = (k + 0.5) / targetCount;
      const idxFloat = viewStart + frac * visibleCount;
      const idxRounded = Math.round(idxFloat);
      const x = indexToX(idxRounded);
      if (x < pad.left + 20 || x > pad.left + plotWidth - 20) continue;

      const candle = fullSeries[idxRounded]?.candle;
      const timestamp = candle
        ? candle.time
        : Math.round(baseTime + (idxRounded - baseCandleIdx) * stepSec);

      ticks.push({
        key: `${idxRounded}_${k}`,
        x,
        label: formatCandleAxisLabel(timestamp, interval, visibleSpanSeconds),
      });
    }
    return ticks;
  }, [fullSeries, viewStart, visibleCount, interval, stepSec, chartWidth, pad.left, plotWidth, indexToX]);

  const handleToggleIndicator = (key: keyof IndicatorSettings) => {
    setIndicators((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSelectTool = (tool: DrawingToolType) => {
    setActiveTool(tool);
    setDraftPoints([]);
    if (tool !== 'pan') {
      setSelectedDrawingId(null);
    }
  };

  const handleStartAnchorDrag = (
    drawingId: string,
    pointIndex: number,
    e: React.PointerEvent<SVGCircleElement>,
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    safeSetPointerCapture(containerRef.current, e.pointerId);
    anchorDragRef.current = {
      pointerId: e.pointerId,
      drawingId,
      pointIndex,
    };
    setSelectedDrawingId(drawingId);
    setDragMode('anchor');
    setHoveredSeriesIndex(null);
  };

  const handleStartDrawingDrag = (
    drawingId: string,
    e: React.PointerEvent<SVGElement>,
  ) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const target = drawings.find((d) => d.id === drawingId);
    if (!target) return;

    safeSetPointerCapture(containerRef.current, e.pointerId);
    const startPoints = target.points.map((pt) => ({ ...pt }));
    drawingDragRef.current = {
      pointerId: e.pointerId,
      drawingId,
      startX: e.clientX,
      startY: e.clientY,
      startSpan: activeSpan,
      startPoints,
      startIdxFloats: startPoints.map((pt) => timeToIndexFloat(pt.time)),
    };
    setSelectedDrawingId(drawingId);
    setDragMode('drawing');
    setHoveredSeriesIndex(null);
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      if (activeTool !== 'pan' || draftPoints.length > 0) {
        setDraftPoints([]);
        setActiveTool('pan');
      }
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (!containerRef.current || fullSeries.length === 0) return;

    const rect = containerRef.current.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;
    const relX = localX - pad.left;

    // Ignore clicks on the Y-axis price strip (handled by Y-axis handler)
    if (relX > plotWidth) return;

    // Active drawing tool placement
    if (activeTool !== 'pan') {
      if (localY < pad.top || localY > pad.top + plotHeight || relX < 0) return;
      const anchor = screenToAnchor(localX, localY);

      if (activeTool === 'triangle') {
        if (draftPoints.length < 2) {
          setDraftPoints((prev) => [...prev, anchor]);
        } else {
          const newId = `drw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const newDrawing: ChartDrawing = {
            id: newId,
            type: 'triangle',
            points: [draftPoints[0], draftPoints[1], anchor],
          };
          setDrawingsByKey((prev) => ({
            ...prev,
            [drawingKey]: [...(prev[drawingKey] ?? []), newDrawing],
          }));
          setDraftPoints([]);
          setSelectedDrawingId(newId);
          setActiveTool('pan');
        }
        return;
      }

      // 2-point tools: date-range, price-range, trendline
      if (draftPoints.length === 0) {
        setDraftPoints([anchor]);
      } else {
        const newId = `drw_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const newDrawing: ChartDrawing = {
          id: newId,
          type: activeTool,
          points: [draftPoints[0], anchor],
        };
        setDrawingsByKey((prev) => ({
          ...prev,
          [drawingKey]: [...(prev[drawingKey] ?? []), newDrawing],
        }));
        setDraftPoints([]);
        setSelectedDrawingId(newId);
        setActiveTool('pan');
      }
      return;
    }

    // Default pan mode
    setSelectedDrawingId(null);
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    canvasDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startPanX: panX,
      startCenter: activeCenter,
      startSpan: activeSpan,
      verticalActivated: false,
    };
    setDragMode('pan');
    setHoveredSeriesIndex(null);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const localY = e.clientY - rect.top;

    // Whole drawing drag active
    if (drawingDragRef.current && drawingDragRef.current.pointerId === e.pointerId) {
      const { drawingId, startX, startY, startSpan, startPoints, startIdxFloats } =
        drawingDragRef.current;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const deltaIdx = (dx / Math.max(1, plotWidth)) * visibleCount;
      const rawDeltaPrice = -(dy / Math.max(1, plotHeight)) * startSpan;
      const minPointPrice = Math.min(...startPoints.map((pt) => pt.price));
      const deltaPrice = Math.max(-minPointPrice, rawDeltaPrice);

      const movedPoints = startPoints.map((pt, idx) => ({
        time: indexFloatToTime(startIdxFloats[idx] + deltaIdx),
        price: pt.price + deltaPrice,
      }));

      setDrawingsByKey((prev) => {
        const list = prev[drawingKey] ?? [];
        const nextList = list.map((d) => {
          if (d.id !== drawingId) return d;
          if (d.type === 'triangle' && movedPoints.length >= 3) {
            return {
              ...d,
              points: [movedPoints[0], movedPoints[1], movedPoints[2]] as [
                ChartAnchor,
                ChartAnchor,
                ChartAnchor,
              ],
            };
          }
          if (d.type !== 'triangle' && movedPoints.length >= 2) {
            return {
              ...d,
              points: [movedPoints[0], movedPoints[1]] as [ChartAnchor, ChartAnchor],
            };
          }
          return d;
        });
        return { ...prev, [drawingKey]: nextList };
      });
      return;
    }

    // Anchor handle drag active
    if (anchorDragRef.current && anchorDragRef.current.pointerId === e.pointerId) {
      const { drawingId, pointIndex } = anchorDragRef.current;
      const updatedAnchor = screenToAnchor(localX, localY);
      setDrawingsByKey((prev) => {
        const list = prev[drawingKey] ?? [];
        const nextList = list.map((d) => {
          if (d.id !== drawingId) return d;
          if (pointIndex < 0 || pointIndex >= d.points.length) return d;
          if (d.type === 'triangle') {
            const pts: [ChartAnchor, ChartAnchor, ChartAnchor] = [...d.points];
            pts[pointIndex] = updatedAnchor;
            return { ...d, points: pts };
          }
          const pts: [ChartAnchor, ChartAnchor] = [...d.points];
          pts[pointIndex] = updatedAnchor;
          return { ...d, points: pts };
        });
        return { ...prev, [drawingKey]: nextList };
      });
      return;
    }

    // Y-axis drag zoom active
    if (yAxisDragRef.current && yAxisDragRef.current.pointerId === e.pointerId) {
      const dy = e.clientY - yAxisDragRef.current.startY;
      const zoomMultiplier = Math.exp(dy * 0.0085);
      const nextSpan = Math.max(
        1e-8,
        Math.min(1e12, yAxisDragRef.current.startSpan * zoomMultiplier),
      );
      if (Number.isFinite(nextSpan) && Number.isFinite(yAxisDragRef.current.startCenter)) {
        setManualYRange({
          center: yAxisDragRef.current.startCenter,
          span: nextSpan,
        });
      }
      return;
    }

    // 2D free canvas pan active
    if (canvasDragRef.current && canvasDragRef.current.pointerId === e.pointerId) {
      const dx = e.clientX - canvasDragRef.current.startX;
      const dy = e.clientY - canvasDragRef.current.startY;

      const nextPanX = canvasDragRef.current.startPanX - dx / Math.max(1, stepWidth);
      setPanX(nextPanX);

      if (canvasDragRef.current.verticalActivated || Math.abs(dy) > 3) {
        canvasDragRef.current.verticalActivated = true;
        const priceShift = (dy / Math.max(1, plotHeight)) * canvasDragRef.current.startSpan;
        setManualYRange({
          center: canvasDragRef.current.startCenter + priceShift,
          span: canvasDragRef.current.startSpan,
        });
      }
      return;
    }

    // Hover tracking across main plot
    const relX = localX - pad.left;
    const inPlot =
      relX >= 0 &&
      relX <= plotWidth &&
      localY >= pad.top &&
      localY <= pad.top + plotHeight;

    if (!inPlot || fullSeries.length === 0) {
      setPointerPos(null);
      setHoveredSeriesIndex(null);
      return;
    }

    setPointerPos({ x: localX, y: localY });
    const exactIdx = Math.floor(viewStart + (relX / plotWidth) * visibleCount);
    if (exactIdx >= 0 && exactIdx < fullSeries.length) {
      setHoveredSeriesIndex(exactIdx);
    } else {
      setHoveredSeriesIndex(null);
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drawingDragRef.current && drawingDragRef.current.pointerId === e.pointerId) {
      safeReleasePointerCapture(e.currentTarget, e.pointerId);
      drawingDragRef.current = null;
      setDragMode('none');
    }
    if (anchorDragRef.current && anchorDragRef.current.pointerId === e.pointerId) {
      safeReleasePointerCapture(e.currentTarget, e.pointerId);
      anchorDragRef.current = null;
      setDragMode('none');
    }
    if (canvasDragRef.current && canvasDragRef.current.pointerId === e.pointerId) {
      safeReleasePointerCapture(e.currentTarget, e.pointerId);
      canvasDragRef.current = null;
      setDragMode('none');
    }
    if (yAxisDragRef.current && yAxisDragRef.current.pointerId === e.pointerId) {
      safeReleasePointerCapture(e.currentTarget, e.pointerId);
      yAxisDragRef.current = null;
      setDragMode('none');
    }
  };

  const handleYAxisPointerDown = (e: React.PointerEvent<SVGRectElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    safeSetPointerCapture(containerRef.current, e.pointerId);
    yAxisDragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startCenter: activeCenter,
      startSpan: activeSpan,
    };
    setDragMode('y-zoom');
    setHoveredSeriesIndex(null);
    setPointerPos(null);
  };

  const handleHeightResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    heightResizeRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: chartHeight,
    };
    setIsResizingHeight(true);
  };

  const handleHeightResizePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!heightResizeRef.current || heightResizeRef.current.pointerId !== e.pointerId) return;
    const dy = e.clientY - heightResizeRef.current.startY;
    const nextHeight = Math.max(MIN_CHART_HEIGHT, Math.round(heightResizeRef.current.startHeight + dy));
    setChartHeight(nextHeight);
  };

  const handleHeightResizePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!heightResizeRef.current || heightResizeRef.current.pointerId !== e.pointerId) return;
    safeReleasePointerCapture(e.currentTarget, e.pointerId);
    heightResizeRef.current = null;
    setIsResizingHeight(false);
  };

  const cursorAnchor = useMemo(
    () => (pointerPos ? screenToAnchor(pointerPos.x, pointerPos.y) : null),
    [pointerPos, screenToAnchor],
  );

  const currentPrice = ticker?.price ?? fullSeries[fullSeries.length - 1]?.candle.close ?? 0;

  const livePriceYRaw =
    currentPrice > 0 && fullSeries.length > 0 ? priceToY(currentPrice) : null;
  const livePriceInView =
    livePriceYRaw !== null &&
    livePriceYRaw >= pad.top &&
    livePriceYRaw <= pad.top + plotHeight;

  const intervalLabel =
    CANDLE_INTERVALS.find((opt) => opt.value === interval)?.label ?? '1 dia';

  return (
    <section
      aria-label={`Gráfico de velas de ${coin.name}`}
      className="flex h-full flex-col rounded-md border border-[#27272A] bg-[#18181B] px-5 pt-2.5 pb-5 sm:px-6 sm:pt-3 sm:pb-6"
    >
      {/* Drawing Tools, Indicators, Currency & Period Toolbar */}
      <ChartToolbar
        activeTool={activeTool}
        onSelectTool={handleSelectTool}
        draftPointCount={draftPoints.length}
        selectedDrawingId={selectedDrawingId}
        onDeleteSelectedDrawing={() => {
          if (!selectedDrawingId) return;
          setDrawingsByKey((prev) => ({
            ...prev,
            [drawingKey]: (prev[drawingKey] ?? []).filter((d) => d.id !== selectedDrawingId),
          }));
          setSelectedDrawingId(null);
        }}
        indicators={indicators}
        onToggleIndicator={handleToggleIndicator}
        currency={currency}
        onCurrencyChange={onCurrencyChange}
        interval={interval}
        onIntervalChange={onIntervalChange}
        activeAlertsCount={activeAlertsCount}
        onOpenAlerts={onOpenAlerts}
      />

      {/* Free-Form 2D Pan & Zoom Canvas + Drawings */}
      <div
        ref={containerRef}
        className={`relative mt-2 w-full select-none touch-none ${
          dragMode === 'y-zoom'
            ? 'cursor-ns-resize'
            : dragMode === 'anchor' || dragMode === 'drawing'
              ? 'cursor-move'
              : activeTool !== 'pan'
                ? 'cursor-crosshair'
                : dragMode === 'pan'
                  ? 'cursor-grabbing'
                  : 'cursor-grab'
        }`}
        onPointerDown={handleCanvasPointerDown}
        onPointerMove={handleCanvasPointerMove}
        onPointerUp={handleCanvasPointerUp}
        onPointerCancel={handleCanvasPointerUp}
        onContextMenu={(e) => {
          if (activeTool !== 'pan' || draftPoints.length > 0) {
            e.preventDefault();
            setDraftPoints([]);
            setActiveTool('pan');
          }
        }}
        onPointerLeave={() => {
          if (dragMode === 'none') {
            setHoveredSeriesIndex(null);
            setPointerPos(null);
          }
        }}
      >
        {loadingHistory && (
          <div className="pointer-events-none absolute top-3 left-4 z-10 inline-flex items-center gap-1.5 rounded border border-[#27272A] bg-[#18181B]/90 px-2.5 py-1 text-[11px] font-medium text-[#A1A1AA]">
            <RefreshCw className="h-3 w-3 animate-spin text-[#60A5FA]" aria-hidden="true" />
            Carregando histórico...
          </div>
        )}
        {loading && fullSeries.length === 0 ? (
          <div className="flex min-h-[380px] w-full flex-col justify-between py-4">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="flex items-center gap-4">
                <div className="h-px flex-1 bg-[#27272A]" />
                <div className="h-3 w-16 animate-pulse rounded-sm bg-[#27272A]" />
              </div>
            ))}
          </div>
        ) : error && fullSeries.length === 0 ? (
          <div className="flex min-h-[380px] w-full flex-col items-center justify-center gap-3 text-center">
            <p className="text-sm text-[#A1A1AA]">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-2 rounded border border-[#3B82F6]/40 bg-[#3B82F6]/10 px-4 py-2 text-xs font-medium text-[#60A5FA] transition-colors hover:bg-[#3B82F6]/20"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Tentar novamente
            </button>
          </div>
        ) : (
          <svg
            width={chartWidth}
            height={chartHeight}
            className="block overflow-visible"
            role="img"
            aria-label={`Velas de ${intervalLabel} para ${coin.symbol}`}
          >
            <defs>
              <clipPath id={clipId}>
                <rect x={pad.left} y={pad.top} width={plotWidth} height={plotHeight} />
              </clipPath>
              {indicators.stochRsi && (
                <clipPath id={oscClipId}>
                  <rect x={pad.left} y={oscTop} width={plotWidth} height={oscHeight} />
                </clipPath>
              )}
            </defs>

            {/* Horizontal Price Grid + Right Y-Axis Labels */}
            {gridTicks.map((tick, idx) => (
              <g key={idx}>
                <line
                  x1={pad.left}
                  y1={tick.y}
                  x2={pad.left + plotWidth}
                  y2={tick.y}
                  stroke="#232329"
                  strokeWidth={1}
                />
                <text
                  x={pad.left + plotWidth + 10}
                  y={tick.y + 4}
                  fill="#71717A"
                  fontSize={11}
                  className="font-mono-tabular pointer-events-none"
                >
                  {formatCompactPrice(Math.max(0, tick.price), effectiveCurrency, effectiveUsdBrl, priceDecimals)}
                </text>
              </g>
            ))}

            {/* Vertical Time Grid + X-Axis Dates / Times */}
            {xTicks.map((tick) => (
              <g key={tick.key}>
                <line
                  x1={tick.x}
                  y1={pad.top}
                  x2={tick.x}
                  y2={gridBottom}
                  stroke="#232329"
                  strokeWidth={1}
                />
                <text
                  x={tick.x}
                  y={chartHeight - 6}
                  textAnchor="middle"
                  fill="#71717A"
                  fontSize={11}
                  className="font-mono-tabular pointer-events-none"
                >
                  {tick.label}
                </text>
              </g>
            ))}

            {/* Clipped Main Plot Area */}
            <g clipPath={`url(#${clipId})`}>
              {/* Bollinger Bands */}
              {indicators.bollinger && bollingerPaths.areaPath && (
                <g>
                  <path
                    d={bollingerPaths.areaPath}
                    fill="rgba(59, 130, 246, 0.06)"
                  />
                  <path
                    d={bollingerPaths.upperPath}
                    fill="none"
                    stroke="rgba(96, 165, 250, 0.28)"
                    strokeWidth={1}
                  />
                  <path
                    d={bollingerPaths.middlePath}
                    fill="none"
                    stroke="rgba(147, 197, 253, 0.22)"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                  <path
                    d={bollingerPaths.lowerPath}
                    fill="none"
                    stroke="rgba(96, 165, 250, 0.28)"
                    strokeWidth={1}
                  />
                </g>
              )}

              {/* Pivot Point Horizontal Levels */}
              {indicators.pivot && pivotLevels && (
                <g className="pointer-events-none">
                  {[
                    { key: 'R2', price: pivotLevels.r2, color: 'rgba(248, 113, 113, 0.55)' },
                    { key: 'R1', price: pivotLevels.r1, color: 'rgba(248, 113, 113, 0.45)' },
                    { key: 'PP', price: pivotLevels.pp, color: 'rgba(96, 165, 250, 0.65)' },
                    { key: 'S1', price: pivotLevels.s1, color: 'rgba(52, 211, 153, 0.45)' },
                    { key: 'S2', price: pivotLevels.s2, color: 'rgba(52, 211, 153, 0.55)' },
                  ].map((lv) => {
                    const y = priceToY(lv.price);
                    if (y < pad.top - 12 || y > pad.top + plotHeight + 12) return null;
                    return (
                      <g key={lv.key}>
                        <line
                          x1={pad.left}
                          y1={y}
                          x2={pad.left + plotWidth}
                          y2={y}
                          stroke={lv.color}
                          strokeWidth={1}
                          strokeDasharray="4 4"
                        />
                        <text
                          x={pad.left + 6}
                          y={y - 3}
                          fill={lv.color}
                          fontSize={10}
                          fontWeight={600}
                          className="font-mono-tabular"
                        >
                          {lv.key} {formatCompactPrice(lv.price, effectiveCurrency, effectiveUsdBrl, priceDecimals)}
                        </text>
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Exponential Moving Average (EMA 20) */}
              {indicators.ema && emaPath && (
                <path
                  d={emaPath}
                  fill="none"
                  stroke="#F59E0B"
                  strokeOpacity={0.85}
                  strokeWidth={1.5}
                />
              )}

              {/* Free Crosshair */}
              {pointerPos && dragMode === 'none' && (
                <>
                  <line
                    x1={
                      hoveredSeriesIndex !== null
                        ? indexToX(hoveredSeriesIndex)
                        : pointerPos.x
                    }
                    y1={pad.top}
                    x2={
                      hoveredSeriesIndex !== null
                        ? indexToX(hoveredSeriesIndex)
                        : pointerPos.x
                    }
                    y2={pad.top + plotHeight}
                    stroke="#3B82F6"
                    strokeOpacity={0.35}
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                  <line
                    x1={pad.left}
                    y1={pointerPos.y}
                    x2={pad.left + plotWidth}
                    y2={pointerPos.y}
                    stroke="#3B82F6"
                    strokeOpacity={0.28}
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                </>
              )}

              {/* Candlesticks */}
              {fullSeries.map(({ candle }, idx) => {
                if (idx < viewStart - 2 || idx > viewEnd + 2) return null;
                const cx = indexToX(idx);
                const isBull = candle.close >= candle.open;
                const isHovered = hoveredSeriesIndex === idx && dragMode === 'none';

                const yHigh = priceToY(candle.high);
                const yLow = priceToY(candle.low);
                const yOpen = priceToY(candle.open);
                const yClose = priceToY(candle.close);

                const bodyTop = Math.min(yOpen, yClose);
                const bodyHeight = Math.max(2, Math.abs(yClose - yOpen));

                const wickColor = isBull
                  ? isHovered
                    ? '#A3BE67'
                    : '#84A93C'
                  : isHovered
                    ? '#FCA5A5'
                    : '#EF4444';

                const bodyFill = isBull
                  ? isHovered
                    ? '#7FA331'
                    : '#6B8E23'
                  : isHovered
                    ? '#F87171'
                    : '#EF4444';

                const bodyStroke = isBull
                  ? isHovered
                    ? '#A3BE67'
                    : '#6B8E23'
                  : isHovered
                    ? '#FCA5A5'
                    : '#EF4444';

                return (
                  <g key={candle.time}>
                    <line
                      x1={cx}
                      y1={yHigh}
                      x2={cx}
                      y2={yLow}
                      stroke={wickColor}
                      strokeWidth={stepWidth < 2 ? 1 : 1.25}
                    />
                    <rect
                      x={cx - candleWidth / 2}
                      y={bodyTop}
                      width={candleWidth}
                      height={bodyHeight}
                      rx={stepWidth < 2 ? 0 : 1}
                      fill={bodyFill}
                      stroke={stepWidth < 2 ? 'none' : bodyStroke}
                      strokeWidth={stepWidth < 2 ? 0 : 1}
                    />
                  </g>
                );
              })}

              {/* Current Live Price Horizontal Dashed Line */}
              {livePriceYRaw !== null && (
                <line
                  x1={pad.left}
                  y1={livePriceYRaw}
                  x2={pad.left + plotWidth}
                  y2={livePriceYRaw}
                  stroke="#3B82F6"
                  strokeWidth={1}
                  strokeDasharray="4 3"
                  strokeOpacity={0.8}
                />
              )}

              {/* User Drawings Layer (Date Range, Price Range, Trendline, Triangle Pattern) */}
              <ChartDrawingsOverlay
                drawings={drawings}
                draftPoints={draftPoints}
                activeTool={activeTool}
                cursorAnchor={cursorAnchor}
                selectedDrawingId={selectedDrawingId}
                timeToX={timeToX}
                priceToY={priceToY}
                currency={effectiveCurrency}
                usdBrl={effectiveUsdBrl}
                decimalsOverride={priceDecimals}
                intervalSeconds={stepSec}
                onStartDrawingDrag={handleStartDrawingDrag}
                onStartAnchorDrag={handleStartAnchorDrag}
              />
            </g>

            {/* Stochastic RSI Lower Sub-Pane */}
            {indicators.stochRsi && oscHeight > 0 && (
              <g>
                <line
                  x1={pad.left}
                  y1={oscTop - oscGap / 2}
                  x2={pad.left + plotWidth}
                  y2={oscTop - oscGap / 2}
                  stroke="#27272A"
                  strokeWidth={1}
                />
                <rect
                  x={pad.left}
                  y={oscTop + oscHeight * 0.2}
                  width={plotWidth}
                  height={oscHeight * 0.6}
                  fill="rgba(59, 130, 246, 0.04)"
                  className="pointer-events-none"
                />
                {[80, 50, 20].map((lvl) => {
                  const ly = oscTop + oscHeight * (1 - lvl / 100);
                  return (
                    <g key={lvl} className="pointer-events-none">
                      <line
                        x1={pad.left}
                        y1={ly}
                        x2={pad.left + plotWidth}
                        y2={ly}
                        stroke="#27272A"
                        strokeDasharray="3 3"
                        strokeWidth={1}
                      />
                      <text
                        x={pad.left + plotWidth + 10}
                        y={ly + 3.5}
                        fill="#71717A"
                        fontSize={10}
                        className="font-mono-tabular"
                      >
                        {lvl}
                      </text>
                    </g>
                  );
                })}
                <g clipPath={`url(#${oscClipId})`} className="pointer-events-none">
                  {stochPaths.dPath && (
                    <path
                      d={stochPaths.dPath}
                      fill="none"
                      stroke="#F59E0B"
                      strokeOpacity={0.85}
                      strokeWidth={1.2}
                    />
                  )}
                  {stochPaths.kPath && (
                    <path
                      d={stochPaths.kPath}
                      fill="none"
                      stroke="#60A5FA"
                      strokeWidth={1.4}
                    />
                  )}
                  {pointerPos && dragMode === 'none' && (
                    <line
                      x1={
                        hoveredSeriesIndex !== null
                          ? indexToX(hoveredSeriesIndex)
                          : pointerPos.x
                      }
                      y1={oscTop}
                      x2={
                        hoveredSeriesIndex !== null
                          ? indexToX(hoveredSeriesIndex)
                          : pointerPos.x
                      }
                      y2={oscTop + oscHeight}
                      stroke="#3B82F6"
                      strokeOpacity={0.35}
                      strokeDasharray="3 3"
                      strokeWidth={1}
                    />
                  )}
                </g>
                <text
                  x={pad.left + 6}
                  y={oscTop + 11}
                  fill="#A1A1AA"
                  fontSize={10}
                  className="font-mono-tabular pointer-events-none"
                >
                  Stoch RSI (14,14,3,3)
                  {stochPaths.latestK !== null ? ` · %K ${stochPaths.latestK.toFixed(1)}` : ''}
                  {stochPaths.latestD !== null ? ` · %D ${stochPaths.latestD.toFixed(1)}` : ''}
                </text>
              </g>
            )}

            {/* Current Live Price Axis Tag */}
            {livePriceInView && livePriceYRaw !== null && (
              <g className="pointer-events-none">
                <rect
                  x={pad.left + plotWidth + 4}
                  y={livePriceYRaw - 10}
                  width={Math.max(80, pad.right - 6)}
                  height={20}
                  rx={2}
                  fill="#2563EB"
                />
                <text
                  x={pad.left + plotWidth + 10}
                  y={livePriceYRaw + 4}
                  fill="#FFFFFF"
                  fontSize={11}
                  fontWeight={600}
                  className="font-mono-tabular"
                >
                  {formatCompactPrice(currentPrice, effectiveCurrency, effectiveUsdBrl, priceDecimals)}
                </text>
              </g>
            )}

            {/* Hovered Price Label on Y-Axis */}
            {pointerPos && dragMode === 'none' && (
              <g className="pointer-events-none">
                <rect
                  x={pad.left + plotWidth + 4}
                  y={pointerPos.y - 10}
                  width={Math.max(80, pad.right - 6)}
                  height={20}
                  rx={2}
                  fill="#27272A"
                  stroke="#3B82F6"
                  strokeOpacity={0.5}
                />
                <text
                  x={pad.left + plotWidth + 10}
                  y={pointerPos.y + 4}
                  fill="#F4F4F5"
                  fontSize={11}
                  className="font-mono-tabular"
                >
                  {formatCompactPrice(Math.max(0, yToPrice(pointerPos.y)), effectiveCurrency, effectiveUsdBrl, priceDecimals)}
                </text>
              </g>
            )}

            {/* Interactive Y-Axis Price Legend Hit Area (No hover highlight or tooltip) */}
            <rect
              x={pad.left + plotWidth}
              y={pad.top}
              width={pad.right}
              height={plotHeight}
              fill="transparent"
              stroke="none"
              className="cursor-ns-resize"
              onPointerDown={handleYAxisPointerDown}
              onDoubleClick={(e) => {
                e.stopPropagation();
                setManualYRange(null);
              }}
            />
          </svg>
        )}
      </div>

      {/* Bottom Unlimited Vertical Resize Bar */}
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Redimensionar altura do gráfico"
        onPointerDown={handleHeightResizePointerDown}
        onPointerMove={handleHeightResizePointerMove}
        onPointerUp={handleHeightResizePointerUp}
        onPointerCancel={handleHeightResizePointerUp}
        onDoubleClick={() => setChartHeight(DEFAULT_CHART_HEIGHT)}
        title="Arraste para cima ou para baixo para ajustar a altura livremente (duplo clique restaura)"
        className={`group mt-2 flex cursor-ns-resize select-none touch-none items-center justify-center border-t pt-3 pb-1 transition-colors duration-150 ${
          isResizingHeight
            ? 'border-[#3B82F6]'
            : 'border-[#27272A] hover:border-[#3B82F6]/60'
        }`}
      >
        <div
          className={`h-1 w-14 rounded-sm transition-colors duration-150 ${
            isResizingHeight
              ? 'bg-[#3B82F6]'
              : 'bg-[#27272A] group-hover:bg-[#3B82F6]/70'
          }`}
          aria-hidden="true"
        />
      </div>
    </section>
  );
}
