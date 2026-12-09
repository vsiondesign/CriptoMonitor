export type DrawingToolType =
  | 'pan'
  | 'date-range'
  | 'price-range'
  | 'trendline'
  | 'triangle';

export interface ChartAnchor {
  time: number; // Unix timestamp in seconds
  price: number;
}

export interface DateRangeDrawing {
  id: string;
  type: 'date-range';
  points: [ChartAnchor, ChartAnchor];
}

export interface PriceRangeDrawing {
  id: string;
  type: 'price-range';
  points: [ChartAnchor, ChartAnchor];
}

export interface TrendlineDrawing {
  id: string;
  type: 'trendline';
  points: [ChartAnchor, ChartAnchor];
}

export interface TriangleDrawing {
  id: string;
  type: 'triangle';
  points: [ChartAnchor, ChartAnchor, ChartAnchor];
}

export type ChartDrawing =
  | DateRangeDrawing
  | PriceRangeDrawing
  | TrendlineDrawing
  | TriangleDrawing;

export interface IndicatorSettings {
  bollinger: boolean;
  stochRsi: boolean;
  pivot: boolean;
  ema: boolean;
}
