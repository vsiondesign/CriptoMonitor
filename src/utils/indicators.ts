import type { CandleInterval, CandlePoint } from '../types/crypto.ts';

export interface BollingerPoint {
  upper: number;
  middle: number;
  lower: number;
}

export interface StochRsiPoint {
  k: number;
  d: number;
}

export interface PivotLevels {
  pp: number;
  r1: number;
  r2: number;
  s1: number;
  s2: number;
}

export interface EnrichedCandle {
  candle: CandlePoint;
  bb: BollingerPoint | null;
  ema: number | null;
  stochRsi: StochRsiPoint | null;
}

const BOLLINGER_PERIOD = 20;
const BOLLINGER_STD_MULT = 2;
const EMA_PERIOD = 20;
const RSI_PERIOD = 14;
const STOCH_PERIOD = 14;
const STOCH_SMOOTH_K = 3;
const STOCH_SMOOTH_D = 3;

export function computeIndicators(candles: CandlePoint[]): EnrichedCandle[] {
  const n = candles.length;
  if (n === 0) return [];

  // 1. Bollinger Bands (20, 2)
  const bbList: Array<BollingerPoint | null> = new Array(n).fill(null);
  for (let i = BOLLINGER_PERIOD - 1; i < n; i++) {
    let sum = 0;
    for (let j = i - BOLLINGER_PERIOD + 1; j <= i; j++) {
      sum += candles[j].close;
    }
    const mean = sum / BOLLINGER_PERIOD;
    let sqDiff = 0;
    for (let j = i - BOLLINGER_PERIOD + 1; j <= i; j++) {
      const d = candles[j].close - mean;
      sqDiff += d * d;
    }
    const std = Math.sqrt(sqDiff / BOLLINGER_PERIOD);
    bbList[i] = {
      middle: mean,
      upper: mean + BOLLINGER_STD_MULT * std,
      lower: Math.max(0, mean - BOLLINGER_STD_MULT * std),
    };
  }

  // 2. Exponential Moving Average (EMA 20)
  const emaList: Array<number | null> = new Array(n).fill(null);
  if (n >= EMA_PERIOD) {
    let seedSum = 0;
    for (let i = 0; i < EMA_PERIOD; i++) {
      seedSum += candles[i].close;
    }
    let prevEma = seedSum / EMA_PERIOD;
    emaList[EMA_PERIOD - 1] = prevEma;
    const k = 2 / (EMA_PERIOD + 1);
    for (let i = EMA_PERIOD; i < n; i++) {
      prevEma = candles[i].close * k + prevEma * (1 - k);
      emaList[i] = prevEma;
    }
  }

  // 3. Stochastic RSI (14, 14, 3, 3)
  const rsiList: Array<number | null> = new Array(n).fill(null);
  if (n > RSI_PERIOD) {
    let gainSum = 0;
    let lossSum = 0;
    for (let i = 1; i <= RSI_PERIOD; i++) {
      const diff = candles[i].close - candles[i - 1].close;
      if (diff >= 0) gainSum += diff;
      else lossSum += -diff;
    }
    let avgGain = gainSum / RSI_PERIOD;
    let avgLoss = lossSum / RSI_PERIOD;
    rsiList[RSI_PERIOD] =
      avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

    for (let i = RSI_PERIOD + 1; i < n; i++) {
      const diff = candles[i].close - candles[i - 1].close;
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      avgGain = (avgGain * (RSI_PERIOD - 1) + gain) / RSI_PERIOD;
      avgLoss = (avgLoss * (RSI_PERIOD - 1) + loss) / RSI_PERIOD;
      rsiList[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }
  }

  const rawStoch: Array<number | null> = new Array(n).fill(null);
  for (let i = RSI_PERIOD + STOCH_PERIOD - 1; i < n; i++) {
    let minRsi = Infinity;
    let maxRsi = -Infinity;
    let valid = true;
    for (let j = i - STOCH_PERIOD + 1; j <= i; j++) {
      const r = rsiList[j];
      if (r === null) {
        valid = false;
        break;
      }
      if (r < minRsi) minRsi = r;
      if (r > maxRsi) maxRsi = r;
    }
    if (!valid) continue;
    const currRsi = rsiList[i]!;
    const span = maxRsi - minRsi;
    rawStoch[i] = span <= 1e-9 ? 50 : ((currRsi - minRsi) / span) * 100;
  }

  const kList: Array<number | null> = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (i < STOCH_SMOOTH_K - 1) continue;
    let sum = 0;
    let valid = true;
    for (let j = i - STOCH_SMOOTH_K + 1; j <= i; j++) {
      const v = rawStoch[j];
      if (v === null) {
        valid = false;
        break;
      }
      sum += v;
    }
    if (valid) kList[i] = sum / STOCH_SMOOTH_K;
  }

  const stochList: Array<StochRsiPoint | null> = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (i < STOCH_SMOOTH_D - 1) continue;
    let sum = 0;
    let valid = true;
    for (let j = i - STOCH_SMOOTH_D + 1; j <= i; j++) {
      const v = kList[j];
      if (v === null) {
        valid = false;
        break;
      }
      sum += v;
    }
    if (valid && kList[i] !== null) {
      stochList[i] = { k: kList[i]!, d: sum / STOCH_SMOOTH_D };
    }
  }

  const enriched: EnrichedCandle[] = candles.map((candle, i) => ({
    candle,
    bb: bbList[i],
    ema: emaList[i],
    stochRsi: stochList[i],
  }));

  if (enriched.length > BOLLINGER_PERIOD + 12) {
    return enriched.slice(BOLLINGER_PERIOD - 1);
  }
  return enriched;
}

export function computePivotLevels(
  candles: CandlePoint[],
  interval: CandleInterval,
): PivotLevels | null {
  if (candles.length < 2) return null;

  let refHigh = 0;
  let refLow = Infinity;
  let refClose = 0;

  const isIntraday =
    interval === '1m' ||
    interval === '5m' ||
    interval === '15m' ||
    interval === '30m' ||
    interval === '1h' ||
    interval === '4h';

  if (isIntraday) {
    // Aggregate previous completed UTC calendar day when available
    const lastDayStart = Math.floor(candles[candles.length - 1].time / 86400) * 86400;
    const prevDayStart = lastDayStart - 86400;
    const prevDayCandles = candles.filter(
      (c) => c.time >= prevDayStart && c.time < lastDayStart,
    );

    if (prevDayCandles.length > 0) {
      for (const c of prevDayCandles) {
        if (c.high > refHigh) refHigh = c.high;
        if (c.low < refLow) refLow = c.low;
      }
      refClose = prevDayCandles[prevDayCandles.length - 1].close;
    } else {
      const prev = candles[candles.length - 2];
      refHigh = prev.high;
      refLow = prev.low;
      refClose = prev.close;
    }
  } else {
    const prev = candles[candles.length - 2];
    refHigh = prev.high;
    refLow = prev.low;
    refClose = prev.close;
  }

  if (!Number.isFinite(refLow) || refHigh <= 0 || refClose <= 0) {
    return null;
  }

  const pp = (refHigh + refLow + refClose) / 3;
  const r1 = 2 * pp - refLow;
  const s1 = 2 * pp - refHigh;
  const r2 = pp + (refHigh - refLow);
  const s2 = pp - (refHigh - refLow);

  return { pp, r1, r2, s1, s2 };
}
