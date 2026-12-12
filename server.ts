import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import type { ChartAnchor, ChartDrawing } from './src/types/chartTools.ts';
import {
  TAG_COLOR_OPTIONS,
  type AppConfig,
  type BinanceUsdtPair,
  type BinanceUsdtPairsResponse,
  type CandleInterval,
  type CandlePoint,
  type CoinMeta,
  type CoinSymbol,
  type PortfolioEntry,
  type PriceAlert,
  type TagColorId,
  type TickerItem,
  type TickerStreamPayload,
  type TradingEntry,
  type UsdtMenuSort,
} from './src/types/crypto.ts';

const APP_ROOT =
  typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const CONFIG_DIR = process.env.CRIPTO_DATA_DIR
  ? path.resolve(process.env.CRIPTO_DATA_DIR)
  : path.resolve(APP_ROOT, 'data');
const CONFIG_FILE_PATH = path.join(CONFIG_DIR, 'cripto-config.json');

const COIN_CATALOG: Array<{
  symbol: CoinSymbol;
  name: string;
  binanceSymbol: string;
  bitfinexSymbol: string;
}> = [
  { symbol: 'BTC', name: 'Bitcoin', binanceSymbol: 'BTCUSDT', bitfinexSymbol: 'tBTCUSD' },
  { symbol: 'LTC', name: 'Litecoin', binanceSymbol: 'LTCUSDT', bitfinexSymbol: 'tLTCUSD' },
  { symbol: 'ETH', name: 'Ethereum', binanceSymbol: 'ETHUSDT', bitfinexSymbol: 'tETHUSD' },
  { symbol: 'NEO', name: 'Neo', binanceSymbol: 'NEOUSDT', bitfinexSymbol: 'tNEOUSD' },
  { symbol: 'SOL', name: 'Solana', binanceSymbol: 'SOLUSDT', bitfinexSymbol: 'tSOLUSD' },
  { symbol: 'ADA', name: 'Cardano', binanceSymbol: 'ADAUSDT', bitfinexSymbol: 'tADAUSD' },
];

const DEFAULT_SYMBOLS = COIN_CATALOG.map((c) => c.symbol);
const CATALOG_BY_SYMBOL = new Map(COIN_CATALOG.map((c) => [c.symbol, c]));
const SYMBOL_REGEX = /^[A-Z0-9]{1,20}$/;
const VALID_TAG_COLORS = new Set<string>(TAG_COLOR_OPTIONS.map((t) => t.id));

const INTERVAL_MAP: Record<CandleInterval, { binance: string; bitfinex: string; ttlMs: number }> = {
  '1m': { binance: '1m', bitfinex: '1m', ttlMs: 2000 },
  '5m': { binance: '5m', bitfinex: '5m', ttlMs: 3000 },
  '15m': { binance: '15m', bitfinex: '15m', ttlMs: 4000 },
  '30m': { binance: '30m', bitfinex: '30m', ttlMs: 5000 },
  '1h': { binance: '1h', bitfinex: '1h', ttlMs: 8000 },
  '4h': { binance: '4h', bitfinex: '4h', ttlMs: 10000 },
  '1d': { binance: '1d', bitfinex: '1D', ttlMs: 15000 },
  '1w': { binance: '1w', bitfinex: '7D', ttlMs: 15000 },
  '1M': { binance: '1M', bitfinex: '1M', ttlMs: 20000 },
};

const tickerCacheByKey = new Map<string, { data: TickerStreamPayload; expiresAt: number }>();
let usdBrlCache: { rate: number; expiresAt: number } = { rate: 5.75, expiresAt: 0 };
const candleCache = new Map<string, { data: CandlePoint[]; source: string; hasMore: boolean; expiresAt: number }>();
let exchangeUsdtCache: {
  byBinanceSymbol: Map<string, string>;
  expiresAt: number;
} | null = null;
let allUsdtPairsCache: {
  data: BinanceUsdtPairsResponse;
  expiresAt: number;
} | null = null;

function parseRequestedSymbols(raw: unknown): CoinSymbol[] {
  if (typeof raw !== 'string' || !raw.trim()) {
    return DEFAULT_SYMBOLS;
  }
  const seen = new Set<string>();
  const result: CoinSymbol[] = [];
  for (const part of raw.split(',')) {
    const sym = part.trim().toUpperCase();
    if (SYMBOL_REGEX.test(sym) && !seen.has(sym)) {
      seen.add(sym);
      result.push(sym);
      if (result.length >= 60) break;
    }
  }
  return result.length > 0 ? result : DEFAULT_SYMBOLS;
}

function getCoinDisplayName(symbol: string): string {
  if (symbol === 'USDBRL') return 'Dólar Brasileiro';
  if (symbol === 'USDTBRL') return 'Dólar USDT';
  return CATALOG_BY_SYMBOL.get(symbol)?.name ?? symbol;
}

function getBinanceSymbol(symbol: string): string {
  if (symbol === 'USDTBRL') return 'USDTBRL';
  return CATALOG_BY_SYMBOL.get(symbol)?.binanceSymbol ?? `${symbol}USDT`;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 6000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

interface YahooChartResponse {
  chart?: {
    result?: Array<{
      meta?: {
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
      };
      timestamp?: number[];
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
        }>;
      };
    }>;
  };
}

let usdBrlTickerCache: { item: TickerItem; expiresAt: number } | null = null;

async function fetchUsdBrlTicker(): Promise<TickerItem> {
  const now = Date.now();
  if (usdBrlTickerCache && now < usdBrlTickerCache.expiresAt) {
    return usdBrlTickerCache.item;
  }

  try {
    const json = (await fetchJsonWithTimeout(
      'https://economia.awesomeapi.com.br/json/last/USD-BRL',
      4000,
    )) as {
      USDBRL?: {
        bid?: string;
        high?: string;
        low?: string;
        pctChange?: string;
      };
    };
    const row = json?.USDBRL;
    const price = Number(row?.bid);
    const change24h = Number(row?.pctChange);
    const high24h = Number(row?.high);
    const low24h = Number(row?.low);

    if (Number.isFinite(price) && price > 0) {
      usdBrlCache = { rate: price, expiresAt: now + 60 * 1000 };
      const item: TickerItem = {
        symbol: 'USDBRL',
        name: 'Dólar Brasileiro',
        price,
        change24h: Number.isFinite(change24h) ? Number(change24h.toFixed(3)) : 0,
        high24h: Number.isFinite(high24h) ? high24h : price,
        low24h: Number.isFinite(low24h) ? low24h : price,
        volume24h: 0,
        updatedAt: now,
      };
      usdBrlTickerCache = { item, expiresAt: now + 15000 };
      return item;
    }
  } catch {
    // Fallback to Yahoo Finance 1d below
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(
        'https://query1.finance.yahoo.com/v8/finance/chart/BRL=X?interval=1d&range=1d',
        {
          signal: controller.signal,
          headers: {
            Accept: 'application/json',
            'User-Agent': 'Mozilla/5.0',
          },
        },
      );
      if (res.ok) {
        const json = (await res.json()) as YahooChartResponse;
        const result = json.chart?.result?.[0];
        const meta = result?.meta;
        const quote = result?.indicators?.quote?.[0];
        const closes = (quote?.close ?? []).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
        const highs = (quote?.high ?? []).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
        const lows = (quote?.low ?? []).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
        const price =
          typeof meta?.regularMarketPrice === 'number' && Number.isFinite(meta.regularMarketPrice)
            ? meta.regularMarketPrice
            : closes[closes.length - 1];
        const prevClose =
          typeof meta?.chartPreviousClose === 'number' && meta.chartPreviousClose > 0
            ? meta.chartPreviousClose
            : price;

        if (typeof price === 'number' && Number.isFinite(price) && price > 0) {
          usdBrlCache = { rate: price, expiresAt: now + 60 * 1000 };
          const change24h = prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : 0;
          const item: TickerItem = {
            symbol: 'USDBRL',
            name: 'Dólar Brasileiro',
            price,
            change24h: Number(change24h.toFixed(3)),
            high24h: highs.length > 0 ? highs[highs.length - 1] : price,
            low24h: lows.length > 0 ? lows[lows.length - 1] : price,
            volume24h: 0,
            updatedAt: now,
          };
          usdBrlTickerCache = { item, expiresAt: now + 15000 };
          return item;
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Fallback to open.er-api.com below
  }

  const rate = await getUsdBrlRate();
  const fallbackItem: TickerItem = {
    symbol: 'USDBRL',
    name: 'Dólar Brasileiro',
    price: rate,
    change24h: 0,
    high24h: rate,
    low24h: rate,
    volume24h: 0,
    updatedAt: now,
  };
  usdBrlTickerCache = { item: fallbackItem, expiresAt: now + 15000 };
  return fallbackItem;
}

async function getUsdBrlRate(): Promise<number> {
  const now = Date.now();
  if (now < usdBrlCache.expiresAt) {
    return usdBrlCache.rate;
  }
  try {
    const json = (await fetchJsonWithTimeout('https://open.er-api.com/v6/latest/USD', 4000)) as {
      rates?: { BRL?: number };
    };
    const rate = json?.rates?.BRL;
    if (typeof rate === 'number' && Number.isFinite(rate) && rate > 0) {
      usdBrlCache = { rate, expiresAt: now + 5 * 60 * 1000 };
      return rate;
    }
  } catch {
    // Keep previous cached rate on transient error
  }
  usdBrlCache.expiresAt = now + 60 * 1000;
  return usdBrlCache.rate;
}

interface BinanceTickerRestRaw {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  highPrice: string;
  lowPrice: string;
  quoteVolume: string;
}

interface BinanceTickerWsRaw {
  s: string; // Symbol (e.g. BTCUSDT)
  c: string; // Last price
  P: string; // Price change percent
  h: string; // High price
  l: string; // Low price
  q: string; // Quote volume
}

interface BinanceExchangeInfoRaw {
  symbols?: Array<{
    symbol: string;
    status: string;
    baseAsset: string;
    quoteAsset: string;
  }>;
}

async function getActiveBinanceUsdtMap(): Promise<Map<string, string>> {
  const now = Date.now();
  if (exchangeUsdtCache && now < exchangeUsdtCache.expiresAt) {
    return exchangeUsdtCache.byBinanceSymbol;
  }
  const info = (await fetchJsonWithTimeout(
    'https://data-api.binance.vision/api/v3/exchangeInfo?permissions=SPOT',
    10000,
  )) as BinanceExchangeInfoRaw;

  const byBinanceSymbol = new Map<string, string>();
  for (const s of info.symbols ?? []) {
    if (s.status === 'TRADING' && s.quoteAsset === 'USDT' && s.baseAsset) {
      byBinanceSymbol.set(s.symbol, s.baseAsset);
    }
  }
  exchangeUsdtCache = {
    byBinanceSymbol,
    expiresAt: now + 10 * 60 * 1000,
  };
  return byBinanceSymbol;
}

async function getAllBinanceUsdtPairs(): Promise<BinanceUsdtPairsResponse> {
  const now = Date.now();
  if (allUsdtPairsCache && now < allUsdtPairsCache.expiresAt) {
    return allUsdtPairsCache.data;
  }

  const [usdtMap, rawTickers, usdBrl] = await Promise.all([
    getActiveBinanceUsdtMap(),
    fetchJsonWithTimeout(
      'https://data-api.binance.vision/api/v3/ticker/24hr',
      10000,
    ) as Promise<BinanceTickerRestRaw[]>,
    getUsdBrlRate(),
  ]);

  const pairs: BinanceUsdtPair[] = [];
  for (const row of rawTickers) {
    const baseAsset = usdtMap.get(row.symbol);
    if (!baseAsset) continue;
    const price = Number(row.lastPrice);
    const change24h = Number(row.priceChangePercent);
    const quoteVolume = Number(row.quoteVolume);
    if (!Number.isFinite(price) || price <= 0) continue;

    pairs.push({
      symbol: baseAsset,
      binanceSymbol: row.symbol,
      price,
      change24h: Number.isFinite(change24h) ? change24h : 0,
      quoteVolume: Number.isFinite(quoteVolume) ? quoteVolume : 0,
    });
  }

  pairs.sort((a, b) => a.symbol.localeCompare(b.symbol));

  const payload: BinanceUsdtPairsResponse = {
    pairs,
    usdBrl,
    updatedAt: Date.now(),
  };

  allUsdtPairsCache = {
    data: payload,
    expiresAt: Date.now() + 5000,
  };
  return payload;
}

async function fetchTickersFromBinance(symbols: CoinSymbol[]): Promise<TickerItem[]> {
  const hasUsdBrl = symbols.includes('USDBRL');
  const binanceTargetSymbols = symbols.filter((sym) => sym !== 'USDBRL');
  const items: TickerItem[] = [];

  if (binanceTargetSymbols.length > 0) {
    const binanceSymbols = binanceTargetSymbols.map((sym) => getBinanceSymbol(sym));
    let bySymbol = new Map<string, BinanceTickerRestRaw>();
    try {
      const symbolsParam = JSON.stringify(binanceSymbols);
      const url = `https://data-api.binance.vision/api/v3/ticker/24hr?symbols=${encodeURIComponent(symbolsParam)}`;
      const raw = await fetchJsonWithTimeout(url, 6000);
      if (!Array.isArray(raw)) {
        throw new Error('Unexpected Binance batch ticker response');
      }
      for (const row of raw as BinanceTickerRestRaw[]) {
        if (row && typeof row.symbol === 'string') {
          bySymbol.set(row.symbol, row);
        }
      }
    } catch {
      // If one dynamically added symbol fails batch lookup, fallback to full ticker list
      const allRaw = await fetchJsonWithTimeout(
        'https://data-api.binance.vision/api/v3/ticker/24hr',
        8000,
      );
      if (Array.isArray(allRaw)) {
        const wanted = new Set(binanceSymbols);
        for (const row of allRaw as BinanceTickerRestRaw[]) {
          if (row && typeof row.symbol === 'string' && wanted.has(row.symbol)) {
            bySymbol.set(row.symbol, row);
          }
        }
      }
    }
    const now = Date.now();
    for (const sym of binanceTargetSymbols) {
      const row = bySymbol.get(getBinanceSymbol(sym));
      if (!row) continue;
      const price = Number(row.lastPrice);
      if (!Number.isFinite(price)) continue;
      items.push({
        symbol: sym,
        name: getCoinDisplayName(sym),
        price,
        change24h: Number.isFinite(Number(row.priceChangePercent))
          ? Number(row.priceChangePercent)
          : 0,
        high24h: Number.isFinite(Number(row.highPrice)) ? Number(row.highPrice) : price,
        low24h: Number.isFinite(Number(row.lowPrice)) ? Number(row.lowPrice) : price,
        volume24h: Number.isFinite(Number(row.quoteVolume)) ? Number(row.quoteVolume) : 0,
        updatedAt: now,
      });
    }
  }

  if (hasUsdBrl) {
    items.push(await fetchUsdBrlTicker());
  }

  if (items.length === 0) {
    throw new Error('No matching symbols returned from Binance');
  }
  return items;
}

async function fetchTickersFromBitfinex(symbols: CoinSymbol[]): Promise<TickerItem[]> {
  const catalogCoins = symbols
    .map((s) => CATALOG_BY_SYMBOL.get(s))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));
  if (catalogCoins.length === 0) {
    throw new Error('No Bitfinex fallback available for requested symbols');
  }

  const symbolsParam = catalogCoins.map((c) => c.bitfinexSymbol).join(',');
  const raw = (await fetchJsonWithTimeout(
    `https://api-pub.bitfinex.com/v2/tickers?symbols=${encodeURIComponent(symbolsParam)}`,
    6000,
  )) as Array<Array<number | string>>;

  const bySymbol = new Map<string, Array<number | string>>();
  for (const row of raw) {
    if (typeof row[0] === 'string') {
      bySymbol.set(row[0], row);
    }
  }
  const now = Date.now();
  return catalogCoins.map((coin) => {
    const row = bySymbol.get(coin.bitfinexSymbol);
    if (!row) {
      throw new Error(`Missing ${coin.bitfinexSymbol} in Bitfinex tickers`);
    }
    const lastPrice = Number(row[7]);
    const changePct = Number(row[6]) * 100;
    const baseVolume = Number(row[8]);
    const high24h = Number(row[9]);
    const low24h = Number(row[10]);
    return {
      symbol: coin.symbol,
      name: coin.name,
      price: lastPrice,
      change24h: Number(changePct.toFixed(2)),
      high24h,
      low24h,
      volume24h: baseVolume * lastPrice,
      updatedAt: now,
    };
  });
}

async function getLatestTickers(symbols: CoinSymbol[] = DEFAULT_SYMBOLS): Promise<TickerStreamPayload> {
  const cacheKey = [...symbols].sort().join(',');
  const now = Date.now();
  const cached = tickerCacheByKey.get(cacheKey);
  if (cached && now < cached.expiresAt) {
    return cached.data;
  }

  const usdBrl = await getUsdBrlRate();
  let tickers: TickerItem[];
  let source = 'Binance';

  try {
    tickers = await fetchTickersFromBinance(symbols);
  } catch {
    tickers = await fetchTickersFromBitfinex(symbols);
    source = 'Bitfinex';
  }

  const payload: TickerStreamPayload = {
    tickers,
    usdBrl,
    timestamp: Date.now(),
    source,
  };

  tickerCacheByKey.set(cacheKey, {
    data: payload,
    expiresAt: Date.now() + 400,
  });

  return payload;
}

function dedupeAndSortCandles(candles: CandlePoint[], beforeSec?: number): CandlePoint[] {
  const byTime = new Map<number, CandlePoint>();
  for (const c of candles) {
    if (
      !Number.isFinite(c.time) ||
      !Number.isFinite(c.open) ||
      !Number.isFinite(c.high) ||
      !Number.isFinite(c.low) ||
      !Number.isFinite(c.close)
    ) {
      continue;
    }
    if (beforeSec !== undefined && c.time >= beforeSec) {
      continue;
    }
    byTime.set(c.time, c);
  }
  return Array.from(byTime.values()).sort((a, b) => a.time - b.time);
}

async function fetchCandlesFromBinance(
  binanceSymbol: string,
  binanceInterval: string,
  limit: number,
  beforeSec?: number,
): Promise<CandlePoint[]> {
  let url = `https://data-api.binance.vision/api/v3/klines?symbol=${encodeURIComponent(binanceSymbol)}&interval=${encodeURIComponent(binanceInterval)}&limit=${limit}`;
  if (beforeSec !== undefined) {
    url += `&endTime=${Math.max(1, Math.floor(beforeSec * 1000) - 1)}`;
  }
  const raw = (await fetchJsonWithTimeout(url, 8000)) as Array<Array<number | string>>;
  const nowMs = Date.now();
  const candles: CandlePoint[] = raw.map((k) => ({
    time: Math.floor(Number(k[0]) / 1000),
    open: Number(k[1]),
    high: Number(k[2]),
    low: Number(k[3]),
    close: Number(k[4]),
    closed: Number(k[6]) < nowMs,
  }));

  return dedupeAndSortCandles(candles, beforeSec);
}

async function fetchCandlesFromBitfinex(
  bitfinexSymbol: string,
  bitfinexInterval: string,
  limit: number,
  beforeSec?: number,
): Promise<CandlePoint[]> {
  let url = `https://api-pub.bitfinex.com/v2/candles/trade:${encodeURIComponent(bitfinexInterval)}:${encodeURIComponent(bitfinexSymbol)}/hist?limit=${limit}`;
  if (beforeSec !== undefined) {
    url += `&end=${Math.max(1, Math.floor(beforeSec * 1000) - 1)}`;
  }
  const raw = (await fetchJsonWithTimeout(url, 8000)) as Array<Array<number>>;
  const candles: CandlePoint[] = raw.map((c, idx) => ({
    time: Math.floor(Number(c[0]) / 1000),
    open: Number(c[1]),
    close: Number(c[2]),
    high: Number(c[3]),
    low: Number(c[4]),
    closed: beforeSec !== undefined ? true : idx !== 0,
  }));

  return dedupeAndSortCandles(candles, beforeSec);
}

async function fetchUsdBrlCandlesFromYahoo(
  interval: CandleInterval,
  limit: number,
  beforeSec?: number,
): Promise<{ candles: CandlePoint[]; hasMore: boolean }> {
  const yahooConfig: Record<CandleInterval, { yInterval: string; range: string; aggregate4h?: boolean }> = {
    '1m': { yInterval: '1m', range: '7d' },
    '5m': { yInterval: '5m', range: '60d' },
    '15m': { yInterval: '15m', range: '60d' },
    '30m': { yInterval: '30m', range: '60d' },
    '1h': { yInterval: '1h', range: '730d' },
    '4h': { yInterval: '1h', range: '730d', aggregate4h: true },
    '1d': { yInterval: '1d', range: '10y' },
    '1w': { yInterval: '1wk', range: '10y' },
    '1M': { yInterval: '1mo', range: '10y' },
  };
  const cfg = yahooConfig[interval];
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/BRL=X?interval=${encodeURIComponent(cfg.yInterval)}&range=${encodeURIComponent(cfg.range)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  let json: YahooChartResponse;
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0',
      },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from Yahoo Finance`);
    }
    json = (await res.json()) as YahooChartResponse;
  } finally {
    clearTimeout(timer);
  }

  const result = json.chart?.result?.[0];
  const timestamps = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0];
  const opens = quote?.open ?? [];
  const highs = quote?.high ?? [];
  const lows = quote?.low ?? [];
  const closes = quote?.close ?? [];

  let rawCandles: CandlePoint[] = [];
  for (let i = 0; i < timestamps.length; i++) {
    const time = timestamps[i];
    const open = opens[i];
    const high = highs[i];
    const low = lows[i];
    const close = closes[i];
    if (
      typeof time !== 'number' ||
      typeof open !== 'number' ||
      typeof high !== 'number' ||
      typeof low !== 'number' ||
      typeof close !== 'number' ||
      !Number.isFinite(open) ||
      !Number.isFinite(close)
    ) {
      continue;
    }
    rawCandles.push({
      time: Math.floor(time),
      open,
      high,
      low,
      close,
      closed: i < timestamps.length - 1,
    });
  }

  if (cfg.aggregate4h && rawCandles.length > 0) {
    const bucketMap = new Map<number, CandlePoint>();
    for (const c of rawCandles) {
      const bucketTime = Math.floor(c.time / 14400) * 14400;
      const existing = bucketMap.get(bucketTime);
      if (!existing) {
        bucketMap.set(bucketTime, { ...c, time: bucketTime });
      } else {
        existing.high = Math.max(existing.high, c.high);
        existing.low = Math.min(existing.low, c.low);
        existing.close = c.close;
        existing.closed = existing.closed && c.closed;
      }
    }
    rawCandles = Array.from(bucketMap.values()).sort((a, b) => a.time - b.time);
  }

  const sorted = dedupeAndSortCandles(rawCandles, beforeSec);
  const sliced = sorted.length > limit ? sorted.slice(sorted.length - limit) : sorted;
  const hasMore = sorted.length > sliced.length;
  return { candles: sliced, hasMore };
}

async function getCandles(
  symbol: CoinSymbol,
  interval: CandleInterval,
  beforeSec?: number,
  requestedLimit?: number,
): Promise<{ candles: CandlePoint[]; source: string; hasMore: boolean }> {
  const defaultLimit = beforeSec !== undefined ? 1000 : 320;
  const limit = Math.max(20, Math.min(1000, Math.floor(requestedLimit ?? defaultLimit)));
  const key =
    beforeSec !== undefined
      ? `${symbol}_${interval}_before_${Math.floor(beforeSec)}_${limit}`
      : `${symbol}_${interval}_latest_${limit}`;
  const now = Date.now();
  const cached = candleCache.get(key);
  if (cached && now < cached.expiresAt) {
    return { candles: cached.data, source: cached.source, hasMore: cached.hasMore };
  }

  const mapped = INTERVAL_MAP[interval];

  if (symbol === 'USDBRL') {
    const { candles, hasMore } = await fetchUsdBrlCandlesFromYahoo(interval, limit, beforeSec);
    const ttlMs = beforeSec !== undefined ? 10 * 60 * 1000 : mapped.ttlMs;
    candleCache.set(key, {
      data: candles,
      source: 'Yahoo Finance',
      hasMore,
      expiresAt: now + ttlMs,
    });
    return { candles, source: 'Yahoo Finance', hasMore };
  }

  const catalogCoin = CATALOG_BY_SYMBOL.get(symbol);
  const binanceSymbol = getBinanceSymbol(symbol);
  let candles: CandlePoint[];
  let source = 'Binance';

  try {
    candles = await fetchCandlesFromBinance(binanceSymbol, mapped.binance, limit, beforeSec);
  } catch (err) {
    if (catalogCoin) {
      candles = await fetchCandlesFromBitfinex(
        catalogCoin.bitfinexSymbol,
        mapped.bitfinex,
        limit,
        beforeSec,
      );
      source = 'Bitfinex';
    } else {
      throw err;
    }
  }

  const hasMore = candles.length > 0;
  const ttlMs = beforeSec !== undefined ? 10 * 60 * 1000 : mapped.ttlMs;
  candleCache.set(key, {
    data: candles,
    source,
    hasMore,
    expiresAt: now + ttlMs,
  });

  return { candles, source, hasMore };
}

function getDefaultConfig(): AppConfig {
  const defaultCoins: CoinMeta[] = COIN_CATALOG.map((c) => ({
    symbol: c.symbol,
    name: c.name,
    pair: `${c.symbol}/USDT`,
  }));
  return {
    coins: defaultCoins,
    coinTags: {},
    alerts: [],
    alertUnreadSymbols: {},
    portfolio: [],
    portfolioHistory: {},
    hidePortfolioValues: false,
    trades: [],
    tradingBalanceUsd: 100,
    selectedSymbol: defaultCoins[0].symbol,
    interval: '1d',
    currency: 'USD',
    chartHeight: 640,
    indicators: {
      bollinger: true,
      stochRsi: false,
      pivot: false,
      ema: false,
    },
    drawingsByKey: {},
    menuSort: 'alpha',
    updatedAt: Date.now(),
  };
}

function isValidAnchor(raw: unknown): raw is ChartAnchor {
  if (!raw || typeof raw !== 'object') return false;
  const pt = raw as Partial<ChartAnchor>;
  return (
    typeof pt.time === 'number' &&
    Number.isFinite(pt.time) &&
    typeof pt.price === 'number' &&
    Number.isFinite(pt.price) &&
    pt.price >= 0
  );
}

function sanitizeConfig(raw: unknown): AppConfig {
  const defaults = getDefaultConfig();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }
  const src = raw as Partial<AppConfig>;

  // Coins
  let coins: CoinMeta[] = [];
  if (Array.isArray(src.coins)) {
    const seen = new Set<string>();
    for (const item of src.coins) {
      if (!item || typeof item !== 'object') continue;
      const sym = String((item as Partial<CoinMeta>).symbol || '').trim().toUpperCase();
      if (!SYMBOL_REGEX.test(sym) || seen.has(sym)) continue;
      seen.add(sym);
      const rawName = String((item as Partial<CoinMeta>).name || sym).trim();
      const name = rawName ? rawName.slice(0, 48) : sym;
      coins.push({
        symbol: sym,
        name,
        pair: `${sym}/USDT`,
      });
      if (coins.length >= 100) break;
    }
  }
  if (coins.length === 0) {
    coins = defaults.coins;
  }

  // Coin color tags
  const coinTags: Record<string, TagColorId> = {};
  if (src.coinTags && typeof src.coinTags === 'object' && !Array.isArray(src.coinTags)) {
    let count = 0;
    for (const [rawSym, rawColor] of Object.entries(src.coinTags)) {
      const sym = String(rawSym || '').trim().toUpperCase();
      if (!SYMBOL_REGEX.test(sym)) continue;
      if (typeof rawColor === 'string' && VALID_TAG_COLORS.has(rawColor)) {
        coinTags[sym] = rawColor as TagColorId;
        count += 1;
        if (count >= 200) break;
      }
    }
  }

  // Selected symbol
  const rawSelected = String(src.selectedSymbol || '').trim().toUpperCase();
  const isDollarPair = rawSelected === 'USDBRL' || rawSelected === 'USDTBRL';
  const selectedSymbol =
    isDollarPair || coins.some((c) => c.symbol === rawSelected)
      ? rawSelected
      : coins[0].symbol;

  // Interval
  const rawInterval = String(src.interval || '1d') as CandleInterval;
  const interval: CandleInterval = Object.prototype.hasOwnProperty.call(INTERVAL_MAP, rawInterval)
    ? rawInterval
    : '1d';

  // Currency
  const currency = src.currency === 'BRL' ? 'BRL' : 'USD';

  // Chart height
  const rawHeight = Number(src.chartHeight);
  const chartHeight =
    Number.isFinite(rawHeight) && rawHeight >= 200
      ? Math.min(4000, Math.round(rawHeight))
      : defaults.chartHeight;

  // Indicators
  const indSrc = (src.indicators && typeof src.indicators === 'object' ? src.indicators : {}) as Record<string, unknown>;
  const indicators = {
    bollinger: typeof indSrc.bollinger === 'boolean' ? indSrc.bollinger : defaults.indicators.bollinger,
    stochRsi: typeof indSrc.stochRsi === 'boolean' ? indSrc.stochRsi : defaults.indicators.stochRsi,
    pivot: typeof indSrc.pivot === 'boolean' ? indSrc.pivot : defaults.indicators.pivot,
    ema: typeof indSrc.ema === 'boolean' ? indSrc.ema : defaults.indicators.ema,
  };

  // Drawings by key
  const drawingsByKey: Record<string, ChartDrawing[]> = {};
  if (src.drawingsByKey && typeof src.drawingsByKey === 'object') {
    for (const [key, list] of Object.entries(src.drawingsByKey)) {
      if (typeof key !== 'string' || !/^[A-Z0-9]{1,20}:[a-zA-Z0-9]+$/.test(key)) continue;
      if (!Array.isArray(list)) continue;
      const validList: ChartDrawing[] = [];
      for (const d of list) {
        if (!d || typeof d !== 'object') continue;
        const item = d as Partial<ChartDrawing>;
        if (typeof item.id !== 'string' || !item.id.trim()) continue;
        const pts = item.points as unknown;
        if (!Array.isArray(pts)) continue;
        if (
          (item.type === 'date-range' || item.type === 'price-range' || item.type === 'trendline') &&
          pts.length === 2 &&
          isValidAnchor(pts[0]) &&
          isValidAnchor(pts[1])
        ) {
          validList.push({
            id: item.id.slice(0, 64),
            type: item.type,
            points: [
              { time: pts[0].time, price: pts[0].price },
              { time: pts[1].time, price: pts[1].price },
            ],
          });
        } else if (
          item.type === 'triangle' &&
          pts.length === 3 &&
          isValidAnchor(pts[0]) &&
          isValidAnchor(pts[1]) &&
          isValidAnchor(pts[2])
        ) {
          validList.push({
            id: item.id.slice(0, 64),
            type: 'triangle',
            points: [
              { time: pts[0].time, price: pts[0].price },
              { time: pts[1].time, price: pts[1].price },
              { time: pts[2].time, price: pts[2].price },
            ],
          });
        }
        if (validList.length >= 200) break;
      }
      if (validList.length > 0) {
        drawingsByKey[key] = validList;
      }
    }
  }

  // Menu sort
  const menuSort: UsdtMenuSort =
    src.menuSort === 'gain_desc' || src.menuSort === 'loss_desc' ? src.menuSort : 'alpha';

  // Price alerts
  const alerts: PriceAlert[] = [];
  if (Array.isArray(src.alerts)) {
    const seenIds = new Set<string>();
    for (const rawAlert of src.alerts) {
      if (!rawAlert || typeof rawAlert !== 'object') continue;
      const a = rawAlert as Partial<PriceAlert>;
      const id = typeof a.id === 'string' ? a.id.trim().slice(0, 64) : '';
      const sym = String(a.symbol || '').trim().toUpperCase();
      if (!id || seenIds.has(id) || !SYMBOL_REGEX.test(sym)) continue;
      if (typeof a.targetPrice !== 'number' || !Number.isFinite(a.targetPrice) || a.targetPrice <= 0) {
        continue;
      }
      seenIds.add(id);
      const alertCurr = a.currency === 'BRL' ? 'BRL' : 'USD';
      const cond = a.condition === 'below' ? 'below' : 'above';
      alerts.push({
        id,
        symbol: sym,
        targetPrice: a.targetPrice,
        currency: sym === 'USDBRL' || sym === 'USDTBRL' ? 'BRL' : alertCurr,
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
      if (alerts.length >= 200) break;
    }
  }

  // Portfolio entries
  const portfolio: PortfolioEntry[] = [];
  if (Array.isArray(src.portfolio)) {
    const seenPortfolio = new Set<string>();
    for (const rawEntry of src.portfolio) {
      if (!rawEntry || typeof rawEntry !== 'object') continue;
      const e = rawEntry as Partial<PortfolioEntry>;
      const sym = String(e.symbol || '').trim().toUpperCase();
      if (!sym || seenPortfolio.has(sym) || !SYMBOL_REGEX.test(sym)) continue;
      const amount = Number(e.amount);
      if (!Number.isFinite(amount) || amount <= 0) continue;
      seenPortfolio.add(sym);
      portfolio.push({ symbol: sym, amount });
      if (portfolio.length >= 200) break;
    }
  }

  // Unread alert badges
  const alertUnreadSymbols: Record<string, boolean> = {};
  if (src.alertUnreadSymbols && typeof src.alertUnreadSymbols === 'object' && !Array.isArray(src.alertUnreadSymbols)) {
    for (const [rawSym, flag] of Object.entries(src.alertUnreadSymbols as Record<string, unknown>)) {
      const sym = rawSym.trim().toUpperCase();
      if (flag === true && SYMBOL_REGEX.test(sym)) {
        alertUnreadSymbols[sym] = true;
      }
    }
  }

  const portfolioHistory: Record<string, number> = {};
  if (src.portfolioHistory && typeof src.portfolioHistory === 'object' && !Array.isArray(src.portfolioHistory)) {
    const entries = Object.entries(src.portfolioHistory as Record<string, unknown>)
      .filter(([k, v]) => /^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'number' && Number.isFinite(v) && v >= 0)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-90);
    for (const [k, v] of entries) {
      portfolioHistory[k] = Number(v);
    }
  }

  const hidePortfolioValues = Boolean(src.hidePortfolioValues);

  // Trading entries
  const trades: TradingEntry[] = [];
  if (Array.isArray(src.trades)) {
    const seenTradeIds = new Set<string>();
    for (const rawTrade of src.trades) {
      if (!rawTrade || typeof rawTrade !== 'object') continue;
      const t = rawTrade as Partial<TradingEntry>;
      const id = typeof t.id === 'string' ? t.id.trim().slice(0, 64) : '';
      const sym = String(t.symbol || '').trim().toUpperCase();
      if (!id || seenTradeIds.has(id) || !SYMBOL_REGEX.test(sym)) continue;
      const entryPrice = Number(t.entryPrice);
      const targetGainPct = Number(t.targetGainPct);
      if (!Number.isFinite(entryPrice) || entryPrice <= 0) continue;
      if (!Number.isFinite(targetGainPct)) continue;
      const exitPriceRaw = t.exitPrice === null || t.exitPrice === undefined ? null : Number(t.exitPrice);
      const exitPrice =
        exitPriceRaw !== null && Number.isFinite(exitPriceRaw) && exitPriceRaw > 0
          ? exitPriceRaw
          : null;
      const status = t.status === 'concluido' ? 'concluido' : 'em_execucao';
      const allocatedRaw = Number(t.allocatedUsd);
      const allocatedUsd =
        Number.isFinite(allocatedRaw) && allocatedRaw > 0 ? allocatedRaw : undefined;
      const isBot = Boolean(t.isBot);
      const createdAt =
        typeof t.createdAt === 'string' && t.createdAt.trim()
          ? t.createdAt.trim().slice(0, 40)
          : new Date().toISOString();
      seenTradeIds.add(id);
      trades.push({
        id,
        symbol: sym,
        entryPrice,
        exitPrice,
        targetGainPct,
        allocatedUsd,
        isBot,
        status,
        createdAt,
      });
      if (trades.length >= 500) break;
    }
  }

  const rawTradingBalance = Number(src.tradingBalanceUsd);
  const tradingBalanceUsd =
    Number.isFinite(rawTradingBalance) && rawTradingBalance >= 0 ? rawTradingBalance : 100;

  return {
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
    chartHeight,
    indicators,
    drawingsByKey,
    menuSort,
    updatedAt: Date.now(),
  };
}

let configWriteQueue: Promise<void> = Promise.resolve();

async function readConfigFromFile(): Promise<{ exists: boolean; config: AppConfig }> {
  try {
    const raw = await fs.readFile(CONFIG_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    return { exists: true, config: sanitizeConfig(parsed) };
  } catch (err) {
    const code = (err as NodeJS.ErrnoException | null)?.code;
    if (code === 'ENOENT') {
      return { exists: false, config: getDefaultConfig() };
    }
    return { exists: false, config: getDefaultConfig() };
  }
}

async function writeConfigToFile(rawConfig: unknown): Promise<AppConfig> {
  const sanitized = sanitizeConfig(rawConfig);
  const nextWrite = configWriteQueue.then(async () => {
    await fs.mkdir(CONFIG_DIR, { recursive: true });
    const tmpPath = `${CONFIG_FILE_PATH}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, `${JSON.stringify(sanitized, null, 2)}\n`, 'utf8');
    await fs.rename(tmpPath, CONFIG_FILE_PATH);
  });
  configWriteQueue = nextWrite.catch(() => {
    // Keep queue alive for subsequent writes
  });
  await nextWrite;
  return sanitized;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/config', async (_req, res) => {
    try {
      const result = await readConfigFromFile();
      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao ler arquivo de configurações';
      res.status(500).json({ error: message });
    }
  });

  const handleSaveConfig = async (req: express.Request, res: express.Response) => {
    const body = req.body as unknown;
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length === 0) {
      res.status(400).json({ error: 'Payload de configuração inválido.' });
      return;
    }
    try {
      const saved = await writeConfigToFile(body);
      res.json({ ok: true, config: saved });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao salvar arquivo de configurações';
      res.status(500).json({ error: message });
    }
  };

  app.put('/api/config', handleSaveConfig);
  app.post('/api/config', handleSaveConfig);

  app.get('/api/binance/usdt-pairs', async (_req, res) => {
    try {
      const data = await getAllBinanceUsdtPairs();
      res.json(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao listar pares USDT da Binance';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/tickers', async (req, res) => {
    try {
      const symbols = parseRequestedSymbols(req.query.symbols);
      const data = await getLatestTickers(symbols);
      res.json(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao buscar cotações';
      res.status(502).json({ error: message });
    }
  });

  app.get('/api/candles/:symbol', async (req, res) => {
    const rawSymbol = String(req.params.symbol || '').trim().toUpperCase();
    if (!SYMBOL_REGEX.test(rawSymbol)) {
      res.status(400).json({ error: 'Símbolo inválido.' });
      return;
    }

    const rawInterval = String(req.query.interval || '1d') as CandleInterval;
    const interval: CandleInterval = Object.prototype.hasOwnProperty.call(INTERVAL_MAP, rawInterval)
      ? rawInterval
      : '1d';

    const rawBefore = req.query.before !== undefined ? Number(req.query.before) : undefined;
    const beforeSec =
      rawBefore !== undefined && Number.isFinite(rawBefore) && rawBefore > 0
        ? Math.floor(rawBefore)
        : undefined;

    const rawLimit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const requestedLimit =
      rawLimit !== undefined && Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.floor(rawLimit)
        : undefined;

    try {
      const symbol = rawSymbol as CoinSymbol;
      const { candles, source, hasMore } = await getCandles(
        symbol,
        interval,
        beforeSec,
        requestedLimit,
      );
      res.json({
        symbol,
        interval,
        candles,
        source,
        updatedAt: Date.now(),
        hasMore,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Erro ao buscar velas';
      res.status(502).json({ error: message });
    }
  });

  // Live WebSocket feed + 1-second SSE stream for real-time updates across active watched coins
  const sseClients = new Map<express.Response, CoinSymbol[]>();
  const liveTickers = new Map<CoinSymbol, TickerItem>();
  let liveSource = 'Binance';
  let streamTimer: ReturnType<typeof setInterval> | null = null;
  let ws: WebSocket | null = null;
  let wsSubscribedKey = '';
  let wsReconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let lastWsMessageAt = 0;

  const getAllWatchedSymbols = (): CoinSymbol[] => {
    const union = new Set<string>([...DEFAULT_SYMBOLS, 'USDBRL', 'USDTBRL']);
    for (const syms of sseClients.values()) {
      for (const s of syms) {
        union.add(s);
      }
    }
    return Array.from(union).slice(0, 80);
  };

  const ensureSeededTickers = async (symbols: CoinSymbol[]): Promise<TickerStreamPayload> => {
    const missing = symbols.filter((s) => !liveTickers.has(s));
    if (missing.length > 0) {
      const data = await getLatestTickers(symbols);
      for (const t of data.tickers) {
        if (!liveTickers.has(t.symbol)) {
          liveTickers.set(t.symbol, t);
        }
      }
      liveSource = data.source;
      return {
        tickers: symbols
          .map((s) => liveTickers.get(s))
          .filter((t): t is TickerItem => Boolean(t)),
        usdBrl: data.usdBrl,
        timestamp: Date.now(),
        source: liveSource,
      };
    }

    const usdBrl = await getUsdBrlRate();
    return {
      tickers: symbols
        .map((s) => liveTickers.get(s))
        .filter((t): t is TickerItem => Boolean(t)),
      usdBrl,
      timestamp: Date.now(),
      source: liveSource,
    };
  };

  const connectMarketWebSocket = (forceReconnect = false) => {
    if (typeof WebSocket === 'undefined') return;
    const watched = getAllWatchedSymbols().filter((s) => s !== 'USDBRL');
    const nextKey = [...watched].sort().join(',');

    if (
      !forceReconnect &&
      ws &&
      wsSubscribedKey === nextKey &&
      (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
    ) {
      return;
    }

    if (ws) {
      try {
        ws.close();
      } catch {
        // Ignore close errors
      }
      ws = null;
    }

    if (watched.length === 0) return;

    try {
      const streams = watched.map((sym) => `${getBinanceSymbol(sym).toLowerCase()}@ticker`).join('/');
      const socket = new WebSocket(`wss://data-stream.binance.vision/stream?streams=${streams}`);
      ws = socket;
      wsSubscribedKey = nextKey;

      socket.addEventListener('message', (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            stream?: string;
            data?: BinanceTickerWsRaw;
          };
          const row = msg.data;
          if (row && row.s) {
            let sym: string | null = null;
            if (row.s === 'USDTBRL') {
              sym = 'USDTBRL';
            } else if (row.s.endsWith('USDT')) {
              sym = row.s.slice(0, -4);
            }
            if (sym) {
              const price = Number(row.c);
              const change24h = Number(row.P);
              const high24h = Number(row.h);
              const low24h = Number(row.l);
              const volume24h = Number(row.q);
              if (Number.isFinite(price) && price > 0) {
                liveTickers.set(sym, {
                  symbol: sym,
                  name: getCoinDisplayName(sym),
                  price,
                  change24h: Number.isFinite(change24h) ? change24h : 0,
                  high24h: Number.isFinite(high24h) ? high24h : price,
                  low24h: Number.isFinite(low24h) ? low24h : price,
                  volume24h: Number.isFinite(volume24h) ? volume24h : 0,
                  updatedAt: Date.now(),
                });
                lastWsMessageAt = Date.now();
                liveSource = 'Binance WS';
              }
            }
          }
        } catch {
          // Ignore malformed WS message
        }
      });

      socket.addEventListener('close', () => {
        if (ws === socket) {
          ws = null;
        }
        if (sseClients.size > 0 && !wsReconnectTimer) {
          wsReconnectTimer = setTimeout(() => {
            wsReconnectTimer = null;
            connectMarketWebSocket();
          }, 2000);
        }
      });

      socket.addEventListener('error', () => {
        try {
          if (socket.readyState === WebSocket.OPEN) {
            socket.close();
          }
        } catch {
          // Ignore close errors when handshake has not completed
        }
      });
    } catch {
      // Fallback polling still keeps SSE active
    }
  };

  let isPolling = false;
  const broadcastTickers = async () => {
    if (sseClients.size === 0 || isPolling) return;
    isPolling = true;
    try {
      const watched = getAllWatchedSymbols();
      const wsActive =
        typeof WebSocket !== 'undefined' &&
        ws !== null &&
        ws.readyState === WebSocket.OPEN &&
        Date.now() - lastWsMessageAt < 3000;

      if (!wsActive) {
        const fresh = await getLatestTickers(watched);
        for (const t of fresh.tickers) {
          liveTickers.set(t.symbol, t);
        }
        liveSource = fresh.source;
      } else {
        await ensureSeededTickers(watched);
        if (watched.includes('USDBRL')) {
          liveTickers.set('USDBRL', await fetchUsdBrlTicker());
        }
      }
      const usdBrl = await getUsdBrlRate();

      for (const [client, clientSymbols] of sseClients.entries()) {
        if (client.writableEnded || client.destroyed) {
          sseClients.delete(client);
          continue;
        }
        const payload: TickerStreamPayload = {
          tickers: clientSymbols
            .map((s) => liveTickers.get(s))
            .filter((t): t is TickerItem => Boolean(t)),
          usdBrl,
          timestamp: Date.now(),
          source: liveSource,
        };
        try {
          client.write(`event: ticker\ndata: ${JSON.stringify(payload)}\n\n`);
        } catch {
          sseClients.delete(client);
        }
      }
    } catch {
      // Keep SSE connection alive on transient upstream hiccups
    } finally {
      isPolling = false;
    }
  };

  app.get('/api/stream', async (req, res) => {
    const clientSymbols = parseRequestedSymbols(req.query.symbols);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sseClients.set(res, clientSymbols);
    connectMarketWebSocket();

    if (!streamTimer) {
      streamTimer = setInterval(() => {
        void broadcastTickers();
      }, 500);
    }

    try {
      const initial = await ensureSeededTickers(clientSymbols);
      if (!res.writableEnded && !res.destroyed) {
        res.write(`event: ticker\ndata: ${JSON.stringify(initial)}\n\n`);
      }
    } catch {
      if (!res.writableEnded && !res.destroyed) {
        try {
          res.write(`event: status\ndata: ${JSON.stringify({ ok: false })}\n\n`);
        } catch {
          // Ignore write errors on closed response
        }
      }
    }

    req.on('close', () => {
      sseClients.delete(res);
      if (sseClients.size === 0 && streamTimer) {
        clearInterval(streamTimer);
        streamTimer = null;
      }
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = process.env.CRIPTO_DIST_DIR
      ? path.resolve(process.env.CRIPTO_DIST_DIR)
      : path.resolve(APP_ROOT, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return await new Promise<{ port: number }>((resolve) => {
    const server = app.listen(PORT, '0.0.0.0', () => {
      const addr = server.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : PORT;
      console.log(`Cripto server listening on http://0.0.0.0:${actualPort}`);
      resolve({ port: actualPort });
    });
  });
}

export { startServer };

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
});

if (process.env.CRIPTO_ELECTRON !== '1') {
  void startServer();
}
