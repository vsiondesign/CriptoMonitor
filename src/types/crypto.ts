import type { ChartDrawing, IndicatorSettings } from './chartTools.ts';

export type CoinSymbol = string;

export type CurrencyCode = 'USD' | 'BRL';

export type UsdtMenuSort = 'alpha' | 'gain_desc' | 'loss_desc';

export type TagColorId = 'blue' | 'green' | 'amber' | 'red' | 'purple';

export const TAG_COLOR_OPTIONS: Array<{
  id: TagColorId;
  label: string;
  bgClass: string;
}> = [
  { id: 'blue', label: 'Azul', bgClass: 'bg-[#3B82F6]' },
  { id: 'green', label: 'Verde', bgClass: 'bg-[#84A93C]' },
  { id: 'amber', label: 'Amarelo', bgClass: 'bg-[#F59E0B]' },
  { id: 'red', label: 'Vermelho', bgClass: 'bg-[#EF4444]' },
  { id: 'purple', label: 'Roxo', bgClass: 'bg-[#A855F7]' },
];

export type CandleInterval = '1m' | '5m' | '15m' | '30m' | '1h' | '4h' | '1d' | '1w' | '1M';

export interface CandleIntervalOption {
  value: CandleInterval;
  label: string;
}

export const CANDLE_INTERVALS: CandleIntervalOption[] = [
  { value: '1m', label: '1 minuto' },
  { value: '5m', label: '5 minutos' },
  { value: '15m', label: '15 minutos' },
  { value: '30m', label: '30 minutos' },
  { value: '1h', label: '1 hora' },
  { value: '4h', label: '4 horas' },
  { value: '1d', label: '1 dia' },
  { value: '1w', label: '1 semana' },
  { value: '1M', label: '1 mês' },
];

export type SortMode = 'default' | 'price_desc' | 'change_desc';

export interface CoinMeta {
  symbol: CoinSymbol;
  name: string;
  pair: string;
  quoteCurrency?: 'USD' | 'BRL';
}

export interface TickerItem {
  symbol: CoinSymbol;
  name: string;
  price: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  updatedAt: number;
}

export interface BinanceUsdtPair {
  symbol: string;
  binanceSymbol: string;
  price: number;
  change24h: number;
  quoteVolume: number;
}

export interface BinanceUsdtPairsResponse {
  pairs: BinanceUsdtPair[];
  usdBrl: number;
  updatedAt: number;
}

export interface CandlePoint {
  time: number; // Unix timestamp in seconds
  open: number;
  high: number;
  low: number;
  close: number;
  closed: boolean;
}

export interface TickerStreamPayload {
  tickers: TickerItem[];
  usdBrl: number;
  timestamp: number;
  source: string;
}

export interface CandlesResponse {
  symbol: CoinSymbol;
  interval: CandleInterval;
  candles: CandlePoint[];
  source: string;
  updatedAt: number;
  hasMore?: boolean;
}

export const COINS: CoinMeta[] = [
  { symbol: 'BTC', name: 'Bitcoin', pair: 'BTC/USDT' },
  { symbol: 'LTC', name: 'Litecoin', pair: 'LTC/USDT' },
  { symbol: 'ETH', name: 'Ethereum', pair: 'ETH/USDT' },
  { symbol: 'NEO', name: 'Neo', pair: 'NEO/USDT' },
  { symbol: 'SOL', name: 'Solana', pair: 'SOL/USDT' },
  { symbol: 'ADA', name: 'Cardano', pair: 'ADA/USDT' },
];

export type AlertCondition = 'above' | 'below';

export interface PriceAlert {
  id: string;
  symbol: CoinSymbol;
  targetPrice: number;
  currency: CurrencyCode;
  condition: AlertCondition;
  soundEnabled: boolean;
  enabled: boolean;
  triggeredAt: number | null;
  createdAt: number;
}

export interface PortfolioEntry {
  symbol: CoinSymbol;
  amount: number;
}

export type TradingStatus = 'em_execucao' | 'concluido';

export interface TradingEntry {
  id: string;
  symbol: CoinSymbol;
  entryPrice: number;
  exitPrice: number | null;
  targetGainPct: number;
  allocatedUsd?: number;
  isBot?: boolean;
  status: TradingStatus;
  createdAt: string;
}

export interface AppConfig {
  coins: CoinMeta[];
  coinTags: Record<string, TagColorId>;
  alerts: PriceAlert[];
  alertUnreadSymbols?: Record<string, boolean>;
  portfolio?: PortfolioEntry[];
  portfolioHistory?: Record<string, number>;
  hidePortfolioValues?: boolean;
  trades?: TradingEntry[];
  tradingBalanceUsd?: number;
  selectedSymbol: CoinSymbol;
  interval: CandleInterval;
  currency: CurrencyCode;
  chartHeight?: number;
  indicators: IndicatorSettings;
  drawingsByKey: Record<string, ChartDrawing[]>;
  menuSort: UsdtMenuSort;
  updatedAt: number;
}
