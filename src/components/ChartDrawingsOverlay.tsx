import type React from 'react';
import type { ChartAnchor, ChartDrawing } from '../types/chartTools.ts';
import type { CurrencyCode } from '../types/crypto.ts';
import {
  formatCompactPrice,
  formatDurationSeconds,
  formatPercent,
} from '../utils/format.ts';

interface ChartDrawingsOverlayProps {
  drawings: ChartDrawing[];
  draftPoints: ChartAnchor[];
  activeTool: string;
  cursorAnchor: ChartAnchor | null;
  selectedDrawingId: string | null;
  timeToX: (time: number) => number;
  priceToY: (price: number) => number;
  currency: CurrencyCode;
  usdBrl: number;
  decimalsOverride?: number;
  intervalSeconds: number;
  onStartDrawingDrag: (
    drawingId: string,
    e: React.PointerEvent<SVGElement>,
  ) => void;
  onStartAnchorDrag: (
    drawingId: string,
    pointIndex: number,
    e: React.PointerEvent<SVGCircleElement>,
  ) => void;
}

function renderEndpointHandle(
  key: string,
  cx: number,
  cy: number,
  active: boolean,
  interactive: boolean,
  onPointerDown?: (e: React.PointerEvent<SVGCircleElement>) => void,
) {
  return (
    <circle
      key={key}
      cx={cx}
      cy={cy}
      r={active ? 5 : 4}
      fill="#18181B"
      stroke="#60A5FA"
      strokeWidth={1.75}
      className={interactive ? 'cursor-move' : 'pointer-events-none'}
      onPointerDown={interactive ? onPointerDown : undefined}
    />
  );
}

export function ChartDrawingsOverlay({
  drawings,
  draftPoints,
  activeTool,
  cursorAnchor,
  selectedDrawingId,
  timeToX,
  priceToY,
  currency,
  usdBrl,
  decimalsOverride,
  intervalSeconds,
  onStartDrawingDrag,
  onStartAnchorDrag,
}: ChartDrawingsOverlayProps) {
  const renderDrawing = (
    drawing: ChartDrawing,
    isDraft: boolean,
  ) => {
    if (!drawing || !Array.isArray(drawing.points)) return null;
    const requiredPoints = drawing.type === 'triangle' ? 3 : 2;
    if (drawing.points.length < requiredPoints) return null;

    const isSelected = !isDraft && drawing.id === selectedDrawingId;
    const interactive = !isDraft && activeTool === 'pan';

    if (drawing.type === 'date-range') {
      const [p1, p2] = drawing.points;
      const x1 = timeToX(p1.time);
      const x2 = timeToX(p2.time);
      const y1 = priceToY(p1.price);
      const y2 = priceToY(p2.price);
      if (![x1, x2, y1, y2].every(Number.isFinite)) return null;

      const left = Math.min(x1, x2);
      const width = Math.max(1, Math.abs(x2 - x1));
      const rawTop = Math.min(y1, y2);
      const rawBottom = Math.max(y1, y2);
      const height = Math.max(28, rawBottom - rawTop);
      const top = (rawTop + rawBottom) / 2 - height / 2;
      const midY = top + height / 2;
      const midX = (x1 + x2) / 2;

      const deltaSec = Math.abs(p2.time - p1.time);
      const bars = Math.max(1, Math.round(deltaSec / Math.max(1, intervalSeconds)));
      const labelText = `${bars} ${bars === 1 ? 'vela' : 'velas'} · ${formatDurationSeconds(deltaSec)}`;
      const labelWidth = Math.max(108, labelText.length * 6.5 + 16);

      return (
        <g
          key={drawing.id}
          opacity={isDraft ? 0.85 : 1}
          onPointerDown={
            interactive
              ? (e) => {
                  e.stopPropagation();
                  onStartDrawingDrag(drawing.id, e);
                }
              : undefined
          }
          className={interactive ? 'cursor-move' : 'pointer-events-none'}
        >
          <rect
            x={left}
            y={top}
            width={width}
            height={height}
            fill="rgba(59, 130, 246, 0.09)"
            stroke="#3B82F6"
            strokeOpacity={isSelected ? 0.85 : 0.45}
            strokeWidth={isSelected ? 1.5 : 1}
            strokeDasharray="3 3"
          />
          <line
            x1={x1}
            y1={top}
            x2={x1}
            y2={top + height}
            stroke="#60A5FA"
            strokeWidth={1.25}
          />
          <line
            x1={x2}
            y1={top}
            x2={x2}
            y2={top + height}
            stroke="#60A5FA"
            strokeWidth={1.25}
          />
          {width > 14 && (
            <>
              <line
                x1={left + 3}
                y1={midY}
                x2={left + width - 3}
                y2={midY}
                stroke="#60A5FA"
                strokeWidth={1.25}
              />
              <path
                d={`M ${left + 8} ${midY - 3.5} L ${left + 2} ${midY} L ${left + 8} ${midY + 3.5}`}
                fill="none"
                stroke="#60A5FA"
                strokeWidth={1.25}
              />
              <path
                d={`M ${left + width - 8} ${midY - 3.5} L ${left + width - 2} ${midY} L ${left + width - 8} ${midY + 3.5}`}
                fill="none"
                stroke="#60A5FA"
                strokeWidth={1.25}
              />
            </>
          )}
          <rect
            x={midX - labelWidth / 2}
            y={top + height + 6}
            width={labelWidth}
            height={20}
            rx={2}
            fill="#18181B"
            stroke="#3B82F6"
            strokeOpacity={0.65}
          />
          <text
            x={midX}
            y={top + height + 19}
            textAnchor="middle"
            fill="#F4F4F5"
            fontSize={10.5}
            className="font-mono-tabular pointer-events-none"
          >
            {labelText}
          </text>
          {renderEndpointHandle(`${drawing.id}-0`, x1, y1, isSelected, interactive, (e) => {
            e.stopPropagation();
            onStartAnchorDrag(drawing.id, 0, e);
          })}
          {renderEndpointHandle(`${drawing.id}-1`, x2, y2, isSelected, interactive, (e) => {
            e.stopPropagation();
            onStartAnchorDrag(drawing.id, 1, e);
          })}
        </g>
      );
    }

    if (drawing.type === 'price-range') {
      const [p1, p2] = drawing.points;
      const x1 = timeToX(p1.time);
      const x2 = timeToX(p2.time);
      const y1 = priceToY(p1.price);
      const y2 = priceToY(p2.price);
      if (![x1, x2, y1, y2].every(Number.isFinite)) return null;

      const left = Math.min(x1, x2);
      const width = Math.max(24, Math.abs(x2 - x1));
      const top = Math.min(y1, y2);
      const height = Math.max(1, Math.abs(y2 - y1));
      const midX = (x1 + x2) / 2;

      const diff = p2.price - p1.price;
      const isGain = diff >= 0;
      const pct = p1.price > 0 ? (diff / p1.price) * 100 : 0;
      const sign = diff > 0 ? '+' : diff < 0 ? '-' : '';
      const prefix = currency === 'BRL' ? 'R$ ' : 'US$ ';
      const absStr = formatCompactPrice(Math.abs(diff), currency, usdBrl, decimalsOverride);
      const labelText = `${sign}${prefix}${absStr} (${formatPercent(pct)})`;
      const labelWidth = Math.max(132, labelText.length * 6.5 + 16);

      const accent = isGain ? '#84A93C' : '#F87171';
      const fillRgba = isGain ? 'rgba(107, 142, 35, 0.12)' : 'rgba(239, 68, 68, 0.10)';
      const arrowDir = y2 <= y1 ? -1 : 1;

      return (
        <g
          key={drawing.id}
          opacity={isDraft ? 0.85 : 1}
          onPointerDown={
            interactive
              ? (e) => {
                  e.stopPropagation();
                  onStartDrawingDrag(drawing.id, e);
                }
              : undefined
          }
          className={interactive ? 'cursor-move' : 'pointer-events-none'}
        >
          <rect
            x={left}
            y={top}
            width={width}
            height={height}
            fill={fillRgba}
            stroke={accent}
            strokeOpacity={isSelected ? 0.85 : 0.45}
            strokeWidth={isSelected ? 1.5 : 1}
          />
          <line
            x1={left}
            y1={y1}
            x2={left + width}
            y2={y1}
            stroke={accent}
            strokeDasharray="3 3"
            strokeWidth={1}
          />
          <line
            x1={left}
            y1={y2}
            x2={left + width}
            y2={y2}
            stroke={accent}
            strokeDasharray="3 3"
            strokeWidth={1}
          />
          {height > 12 && (
            <>
              <line
                x1={midX}
                y1={y1}
                x2={midX}
                y2={y2}
                stroke={accent}
                strokeWidth={1.35}
              />
              <path
                d={`M ${midX - 4} ${y2 - arrowDir * 6} L ${midX} ${y2} L ${midX + 4} ${y2 - arrowDir * 6}`}
                fill="none"
                stroke={accent}
                strokeWidth={1.35}
              />
            </>
          )}
          <rect
            x={midX - labelWidth / 2}
            y={y2 <= y1 ? top - 26 : top + height + 6}
            width={labelWidth}
            height={20}
            rx={2}
            fill="#18181B"
            stroke={accent}
            strokeOpacity={0.75}
          />
          <text
            x={midX}
            y={y2 <= y1 ? top - 13 : top + height + 19}
            textAnchor="middle"
            fill={accent}
            fontSize={10.5}
            fontWeight={600}
            className="font-mono-tabular pointer-events-none"
          >
            {labelText}
          </text>
          {renderEndpointHandle(`${drawing.id}-0`, x1, y1, isSelected, interactive, (e) => {
            e.stopPropagation();
            onStartAnchorDrag(drawing.id, 0, e);
          })}
          {renderEndpointHandle(`${drawing.id}-1`, x2, y2, isSelected, interactive, (e) => {
            e.stopPropagation();
            onStartAnchorDrag(drawing.id, 1, e);
          })}
        </g>
      );
    }

    if (drawing.type === 'trendline') {
      const [p1, p2] = drawing.points;
      const x1 = timeToX(p1.time);
      const y1 = priceToY(p1.price);
      const x2 = timeToX(p2.time);
      const y2 = priceToY(p2.price);
      if (![x1, y1, x2, y2].every(Number.isFinite)) return null;

      return (
        <g key={drawing.id} opacity={isDraft ? 0.85 : 1}>
          {interactive && (
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="transparent"
              strokeWidth={14}
              className="cursor-move"
              onPointerDown={(e) => {
                e.stopPropagation();
                onStartDrawingDrag(drawing.id, e);
              }}
            />
          )}
          <line
            x1={x1}
            y1={y1}
            x2={x2}
            y2={y2}
            stroke={isSelected ? '#93C5FD' : '#60A5FA'}
            strokeWidth={isSelected ? 2.25 : 1.75}
            className="pointer-events-none"
          />
          {renderEndpointHandle(`${drawing.id}-0`, x1, y1, isSelected, interactive, (e) => {
            e.stopPropagation();
            onStartAnchorDrag(drawing.id, 0, e);
          })}
          {renderEndpointHandle(`${drawing.id}-1`, x2, y2, isSelected, interactive, (e) => {
            e.stopPropagation();
            onStartAnchorDrag(drawing.id, 1, e);
          })}
        </g>
      );
    }

    // Triangle Pattern (3 vertices)
    const [p1, p2, p3] = drawing.points;
    const x1 = timeToX(p1.time);
    const y1 = priceToY(p1.price);
    const x2 = timeToX(p2.time);
    const y2 = priceToY(p2.price);
    const x3 = timeToX(p3.time);
    const y3 = priceToY(p3.price);
    if (![x1, y1, x2, y2, x3, y3].every(Number.isFinite)) return null;

    return (
      <g key={drawing.id} opacity={isDraft ? 0.85 : 1}>
        <g
          className={interactive ? 'cursor-move' : 'pointer-events-none'}
          onPointerDown={
            interactive
              ? (e) => {
                  e.stopPropagation();
                  onStartDrawingDrag(drawing.id, e);
                }
              : undefined
          }
        >
          <polygon
            points={`${x1},${y1} ${x2},${y2} ${x3},${y3}`}
            fill="rgba(59, 130, 246, 0.10)"
            stroke={isSelected ? '#93C5FD' : '#60A5FA'}
            strokeWidth={isSelected ? 2 : 1.5}
            strokeLinejoin="round"
          />
          {interactive && (
            <polygon
              points={`${x1},${y1} ${x2},${y2} ${x3},${y3}`}
              fill="none"
              stroke="transparent"
              strokeWidth={12}
              strokeLinejoin="round"
            />
          )}
        </g>
        {renderEndpointHandle(`${drawing.id}-0`, x1, y1, isSelected, interactive, (e) => {
          e.stopPropagation();
          onStartAnchorDrag(drawing.id, 0, e);
        })}
        {renderEndpointHandle(`${drawing.id}-1`, x2, y2, isSelected, interactive, (e) => {
          e.stopPropagation();
          onStartAnchorDrag(drawing.id, 1, e);
        })}
        {renderEndpointHandle(`${drawing.id}-2`, x3, y3, isSelected, interactive, (e) => {
          e.stopPropagation();
          onStartAnchorDrag(drawing.id, 2, e);
        })}
      </g>
    );
  };

  // Build live draft preview while user is placing points
  let draftNode: React.ReactNode = null;
  if (draftPoints.length > 0 && cursorAnchor && activeTool !== 'pan') {
    if (activeTool === 'date-range' || activeTool === 'price-range' || activeTool === 'trendline') {
      draftNode = renderDrawing(
        {
          id: '__draft__',
          type: activeTool,
          points: [draftPoints[0], cursorAnchor],
        },
        true,
      );
    } else if (activeTool === 'triangle') {
      if (draftPoints.length === 1) {
        const x1 = timeToX(draftPoints[0].time);
        const y1 = priceToY(draftPoints[0].price);
        const x2 = timeToX(cursorAnchor.time);
        const y2 = priceToY(cursorAnchor.price);
        draftNode = (
          <g opacity={0.85} className="pointer-events-none">
            <line
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="#60A5FA"
              strokeWidth={1.5}
              strokeDasharray="4 3"
            />
            {renderEndpointHandle('__draft-0', x1, y1, true, false)}
            {renderEndpointHandle('__draft-1', x2, y2, false, false)}
          </g>
        );
      } else if (draftPoints.length === 2) {
        draftNode = renderDrawing(
          {
            id: '__draft__',
            type: 'triangle',
            points: [draftPoints[0], draftPoints[1], cursorAnchor],
          },
          true,
        );
      }
    }
  }

  return (
    <g>
      {drawings.map((d) => renderDrawing(d, false))}
      {draftNode}
    </g>
  );
}
