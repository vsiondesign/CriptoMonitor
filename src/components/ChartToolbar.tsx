import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Bell,
  CalendarRange,
  Check,
  ChevronDown,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  Triangle,
} from 'lucide-react';
import type { DrawingToolType, IndicatorSettings } from '../types/chartTools.ts';
import {
  CANDLE_INTERVALS,
  type CandleInterval,
  type CurrencyCode,
} from '../types/crypto.ts';

interface ChartToolbarProps {
  activeTool: DrawingToolType;
  onSelectTool: (tool: DrawingToolType) => void;
  draftPointCount: number;
  selectedDrawingId: string | null;
  onDeleteSelectedDrawing: () => void;
  indicators: IndicatorSettings;
  onToggleIndicator: (key: keyof IndicatorSettings) => void;
  currency: CurrencyCode;
  onCurrencyChange: (curr: CurrencyCode) => void;
  interval: CandleInterval;
  onIntervalChange: (interval: CandleInterval) => void;
  activeAlertsCount: number;
  onOpenAlerts: () => void;
}

const INDICATOR_OPTIONS: Array<{
  key: keyof IndicatorSettings;
  label: string;
  subtitle: string;
  accent: string;
}> = [
  {
    key: 'bollinger',
    label: 'Bollinger Bands',
    subtitle: '20 períodos · 2 desvios',
    accent: 'bg-[#60A5FA]',
  },
  {
    key: 'stochRsi',
    label: 'Stochastic RSI',
    subtitle: '14, 14, 3, 3 (painel inferior)',
    accent: 'bg-[#3B82F6]',
  },
  {
    key: 'pivot',
    label: 'Pivot Point',
    subtitle: 'PP, R1, R2, S1, S2',
    accent: 'bg-[#34D399]',
  },
  {
    key: 'ema',
    label: 'Exponential Moving Average',
    subtitle: 'EMA 20 períodos',
    accent: 'bg-[#F59E0B]',
  },
];

const DRAWING_TOOLS: Array<{
  id: Exclude<DrawingToolType, 'pan'>;
  label: string;
  icon: typeof CalendarRange;
}> = [
  {
    id: 'date-range',
    label: 'Date Range',
    icon: CalendarRange,
  },
  {
    id: 'price-range',
    label: 'Price Range',
    icon: ArrowUpDown,
  },
  {
    id: 'trendline',
    label: 'Trendline',
    icon: TrendingUp,
  },
  {
    id: 'triangle',
    label: 'Triangle Pattern',
    icon: Triangle,
  },
];

export function ChartToolbar({
  activeTool,
  onSelectTool,
  draftPointCount,
  selectedDrawingId,
  onDeleteSelectedDrawing,
  indicators,
  onToggleIndicator,
  currency,
  onCurrencyChange,
  interval,
  onIntervalChange,
  activeAlertsCount,
  onOpenAlerts,
}: ChartToolbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const activeIndicatorCount = Object.values(indicators).filter(Boolean).length;

  const draftHint =
    activeTool === 'pan'
      ? null
      : activeTool === 'triangle'
        ? `Clique no vértice ${draftPointCount + 1}/3`
        : `Clique no ponto ${draftPointCount + 1}/2`;

  return (
    <div
      role="toolbar"
      aria-label="Ferramentas de desenho e indicadores"
      className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#27272A] py-2"
    >
      {/* Drawing Tools (Icons only with hover name tag) */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex items-center gap-1 rounded border border-[#27272A] bg-[#121215] p-0.5">
          {DRAWING_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const isActive = activeTool === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onSelectTool(isActive ? 'pan' : tool.id)}
                aria-label={tool.label}
                aria-pressed={isActive}
                className={`group relative inline-flex h-[26px] w-[26px] items-center justify-center rounded-sm transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#3B82F6] ${
                  isActive
                    ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                    : 'text-[#A1A1AA] hover:bg-[#1E1E24] hover:text-[#F4F4F5]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span
                  role="tooltip"
                  className="pointer-events-none absolute top-full left-1/2 z-40 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded border border-[#27272A] bg-[#18181B] px-2 py-1 text-[11px] font-medium text-[#F4F4F5] opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
                >
                  {tool.label}
                </span>
              </button>
            );
          })}
        </div>

        {draftHint && (
          <span className="font-mono-tabular text-[11px] text-[#60A5FA]">
            {draftHint}
          </span>
        )}

        {selectedDrawingId && (
          <button
            type="button"
            onClick={onDeleteSelectedDrawing}
            title="Remover desenho selecionado"
            className="inline-flex h-[30px] items-center gap-1 rounded border border-[#27272A] bg-[#121215] px-2 text-[11px] font-medium text-[#F87171] transition-colors hover:border-[#F87171]/40 hover:bg-[#EF4444]/10"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            Excluir
          </button>
        )}
      </div>

      {/* Right Controls: Alerts + Indicators + USD/BRL + Period Selector */}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onOpenAlerts}
          title="Abrir gerenciador de alertas"
          className="inline-flex h-[30px] items-center gap-1.5 rounded border border-[#27272A] bg-[#121215] px-2.5 text-[11px] font-medium text-[#E4E4E7] transition-colors duration-150 hover:border-[#3F3F46] hover:text-[#F4F4F5] focus-visible:outline-2 focus-visible:outline-[#3B82F6]"
        >
          <Bell className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
          <span>Alertas</span>
          {activeAlertsCount > 0 && (
            <span className="font-mono-tabular text-[10px] font-semibold text-[#60A5FA]">
              · {activeAlertsCount}
            </span>
          )}
        </button>

        {/* Indicators Dropdown Selector */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className={`inline-flex h-[30px] items-center gap-2 rounded border px-2.5 text-[11px] font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#3B82F6] ${
              menuOpen
                ? 'border-[#3B82F6] bg-[#1E1E24] text-[#F4F4F5]'
                : 'border-[#27272A] bg-[#121215] text-[#E4E4E7] hover:border-[#3F3F46]'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#60A5FA]" aria-hidden="true" />
            <span>Indicadores</span>
            <span className="rounded-sm bg-[#3B82F6]/20 px-1.5 py-0.2 font-mono-tabular text-[10px] font-semibold text-[#60A5FA]">
              {activeIndicatorCount}
            </span>
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label="Selecionar indicadores técnicos"
              className="absolute right-0 z-30 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded border border-[#27272A] bg-[#18181B] p-1.5 shadow-xl"
            >
              <div className="px-2 py-1 text-[10px] font-medium tracking-wide text-[#71717A] uppercase">
                Indicadores no gráfico
              </div>
              <div className="mt-0.5 flex flex-col gap-0.5">
                {INDICATOR_OPTIONS.map((item) => {
                  const enabled = indicators[item.key];
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={enabled}
                      onClick={() => onToggleIndicator(item.key)}
                      className={`flex w-full items-center justify-between gap-2 rounded-sm px-2.5 py-2 text-left transition-colors ${
                        enabled
                          ? 'bg-[#3B82F6]/12 text-[#F4F4F5]'
                          : 'text-[#A1A1AA] hover:bg-[#202024] hover:text-[#F4F4F5]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-sm ${item.accent} ${
                            enabled ? 'opacity-100' : 'opacity-35'
                          }`}
                          aria-hidden="true"
                        />
                        <div>
                          <div className="text-xs font-medium leading-tight">
                            {item.label}
                          </div>
                          <div className="text-[10px] text-[#71717A]">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border transition-colors ${
                          enabled
                            ? 'border-[#3B82F6] bg-[#3B82F6] text-white'
                            : 'border-[#3F3F46] bg-[#121215] text-transparent'
                        }`}
                      >
                        <Check className="h-3 w-3" aria-hidden="true" />
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* USD / BRL Currency Switcher */}
        <div
          role="group"
          aria-label="Moeda de exibição"
          className="flex h-[30px] items-center rounded border border-[#27272A] bg-[#121215] p-0.5"
        >
          {(['USD', 'BRL'] as CurrencyCode[]).map((curr) => (
            <button
              key={curr}
              type="button"
              onClick={() => onCurrencyChange(curr)}
              className={`whitespace-nowrap shrink-0 rounded-sm px-2 py-1 font-mono-tabular text-[11px] font-medium leading-none transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3B82F6] ${
                currency === curr
                  ? 'bg-[#3B82F6]/20 text-[#60A5FA]'
                  : 'text-[#71717A] hover:text-[#E4E4E7]'
              }`}
            >
              {curr}
            </button>
          ))}
        </div>

        {/* Period Interval Selector */}
        <div className="relative">
          <select
            aria-label="Intervalo das velas"
            value={interval}
            onChange={(e) => onIntervalChange(e.target.value as CandleInterval)}
            className="h-[30px] appearance-none rounded border border-[#27272A] bg-[#121215] py-1 pr-7 pl-2.5 text-[11px] font-medium text-[#E4E4E7] transition-colors duration-150 hover:border-[#3F3F46] focus-visible:border-[#3B82F6] focus-visible:outline-none"
          >
            {CANDLE_INTERVALS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[#18181B] text-[#E4E4E7]">
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown
            className="pointer-events-none absolute top-1/2 right-2 h-3.5 w-3.5 -translate-y-1/2 text-[#71717A]"
            aria-hidden="true"
          />
        </div>
      </div>
    </div>
  );
}
