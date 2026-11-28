import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Icon } from './Icon';
import { percent } from '../lib/format';

export interface LineSeries {
  key: string;
  label: string;
  color: string;
  values: (number | null)[];
  dashed?: boolean;
  area?: boolean;
}

interface LineChartProps {
  labels: string[];
  series: LineSeries[];
  height?: number;
  formatValue?: (value: number) => string;
  formatTooltip?: (value: number) => string;
  yDomain?: [number, number];
  lowerIsBetter?: boolean;
  emptyTitle?: string;
  emptyHint?: string;
  ariaLabel?: string;
}

const PADDING = { top: 18, right: 18, bottom: 38, left: 48 };

function buildPath(
  values: (number | null)[],
  x: (index: number) => number,
  y: (value: number) => number,
): { line: string; segments: number[][] } {
  const segments: number[][] = [];
  let current: number[] = [];
  values.forEach((value, index) => {
    if (value === null || value === undefined || Number.isNaN(value)) {
      if (current.length) segments.push(current);
      current = [];
    } else {
      current.push(index);
    }
  });
  if (current.length) segments.push(current);
  const line = segments
    .map((segment) =>
      segment
        .map((index, i) => {
          const value = values[index] as number;
          return `${i === 0 ? 'M' : 'L'}${x(index).toFixed(2)},${y(value).toFixed(2)}`;
        })
        .join(' '),
    )
    .join(' ');
  return { line, segments };
}

export function LineChart({
  labels,
  series,
  height = 280,
  formatValue,
  formatTooltip,
  yDomain,
  lowerIsBetter = false,
  emptyTitle = '还没有可绘制的数据',
  emptyHint = '添加至少一次考试后，这里会出现趋势折线。',
  ariaLabel = '成绩趋势折线图',
}: LineChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [hover, setHover] = useState<number | null>(null);
  const gradientId = useId().replace(/:/g, '');

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const next = entries[0]?.contentRect.width;
      if (next && next > 0) setWidth(next);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const hasData = series.some((s) =>
    s.values.some((v) => typeof v === 'number' && Number.isFinite(v)),
  );

  const domain = useMemo<[number, number]>(() => {
    if (yDomain) return yDomain;
    const all = series.flatMap((s) =>
      s.values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v)),
    );
    if (!all.length) return [0, 1];
    const min = Math.min(...all);
    const max = Math.max(...all);
    if (min === max) {
      return lowerIsBetter ? [Math.max(1, min - 1), min + 1] : [Math.max(0, min - 0.1), min + 0.1];
    }
    const pad = (max - min) * 0.08;
    return lowerIsBetter
      ? [Math.max(1, min - pad), max + pad]
      : [Math.max(0, min - pad), max + pad];
  }, [series, yDomain, lowerIsBetter]);

  const chartWidth = Math.max(width, 300);
  const chartHeight = Math.max(height, 180);
  const plotWidth = Math.max(10, chartWidth - PADDING.left - PADDING.right);
  const plotHeight = Math.max(10, chartHeight - PADDING.top - PADDING.bottom);
  const [domainMin, domainMax] = domain;
  const range = domainMax - domainMin || 1;

  const x = (index: number) => {
    if (labels.length <= 1) return PADDING.left + plotWidth / 2;
    return PADDING.left + (index / (labels.length - 1)) * plotWidth;
  };
  const y = (value: number) => {
    const t = (value - domainMin) / range;
    const clamped = Math.min(1, Math.max(0, t));
    return lowerIsBetter
      ? PADDING.top + clamped * plotHeight
      : PADDING.top + (1 - clamped) * plotHeight;
  };

  const tickCount = 4;
  const ticks = Array.from({ length: tickCount + 1 }, (_, i) => domainMin + (range * i) / tickCount);
  const formatter = formatValue ?? ((value: number) => percent(value));
  const tooltipFormatter =
    formatTooltip ?? formatValue ?? ((value: number) => percent(value, 1));

  const labelIndices = useMemo(() => {
    if (labels.length <= 5) return labels.map((_, i) => i);
    return [0, Math.floor((labels.length - 1) / 2), labels.length - 1];
  }, [labels]);

  const handlePointer = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!labels.length) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = ((event.clientX - rect.left) / rect.width) * chartWidth;
    let nearest = 0;
    let distance = Infinity;
    labels.forEach((_, index) => {
      const dx = Math.abs(x(index) - px);
      if (dx < distance) {
        distance = dx;
        nearest = index;
      }
    });
    setHover(nearest);
  };

  const tooltipLeft = hover !== null ? Math.min(Math.max(x(hover) - 90, 4), Math.max(4, chartWidth - 196)) : 0;

  if (!hasData) {
    return (
      <div className="chart-empty" style={{ minHeight: `${Math.min(height, 220)}px` }}>
        <div className="chart-empty-icon">
          <Icon name="show_chart" size={30} />
        </div>
        <strong>{emptyTitle}</strong>
        <p>{emptyHint}</p>
      </div>
    );
  }

  return (
    <div className="line-chart" ref={containerRef}>
      <div className="chart-legend" role="list">
        {series.map((s) => (
          <span className="chart-legend-item" key={s.key} role="listitem">
            <span
              className={`chart-legend-line ${s.dashed ? 'is-dashed' : ''}`.trim()}
              style={{ background: s.color }}
            />
            {s.label}
          </span>
        ))}
      </div>
      <div className="chart-canvas" style={{ height: `${chartHeight}px` }}>
        <svg
          width="100%"
          height={chartHeight}
          viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          preserveAspectRatio="none"
          role="img"
          aria-label={ariaLabel}
          onPointerMove={handlePointer}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--md-sys-color-primary)" stopOpacity="0.18" />
              <stop offset="100%" stopColor="var(--md-sys-color-primary)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((tick, index) => (
            <g key={`tick-${index}`}>
              <line
                x1={PADDING.left}
                x2={chartWidth - PADDING.right}
                y1={y(tick)}
                y2={y(tick)}
                className="chart-grid-line"
              />
              <text
                x={PADDING.left - 10}
                y={y(tick) + 4}
                textAnchor="end"
                className="chart-axis-text"
              >
                {formatter(tick)}
              </text>
            </g>
          ))}

          {series.map((s) => {
            const { line, segments } = buildPath(s.values, x, y);
            if (!line) return null;
            return (
              <g key={s.key}>
                {s.area && segments.length === 1 && segments[0].length > 1 ? (
                  <path
                    d={`${line} L${x(segments[0][segments[0].length - 1]).toFixed(2)},${
                      PADDING.top + plotHeight
                    } L${x(segments[0][0]).toFixed(2)},${PADDING.top + plotHeight} Z`}
                    fill={`url(#${gradientId})`}
                    className="chart-area"
                  />
                ) : null}
                <path
                  d={line}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={s.area ? 2.75 : 2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={s.dashed ? '6 7' : undefined}
                  className={s.dashed ? 'chart-line is-dashed' : 'chart-line'}
                  pathLength={s.dashed ? undefined : 1}
                />
              </g>
            );
          })}

          {hover !== null ? (
            <line
              x1={x(hover)}
              x2={x(hover)}
              y1={PADDING.top}
              y2={PADDING.top + plotHeight}
              className="chart-hover-line"
            />
          ) : null}

          {series.map((s) =>
            s.values.map((value, index) =>
              value === null || value === undefined ? null : (
                <circle
                  key={`${s.key}-${index}`}
                  cx={x(index)}
                  cy={y(value)}
                  r={hover === index ? 5 : 3.5}
                  fill="var(--md-sys-color-surface)"
                  stroke={s.color}
                  strokeWidth={2.25}
                  className="chart-point"
                />
              ),
            ),
          )}

          {labelIndices.map((index) => (
            <text
              key={`label-${index}`}
              x={x(index)}
              y={chartHeight - 12}
              textAnchor={index === 0 ? 'start' : index === labels.length - 1 ? 'end' : 'middle'}
              className="chart-axis-text chart-x-label"
            >
              {labels[index].length > 9 ? `${labels[index].slice(0, 8)}…` : labels[index]}
            </text>
          ))}
        </svg>

        {hover !== null ? (
          <div
            className="chart-tooltip"
            style={{ left: `${tooltipLeft}px`, top: '2px' }}
            role="status"
          >
            <strong>{labels[hover]}</strong>
            {series.map((s) => {
              const value = s.values[hover];
              return (
                <span key={s.key} className="chart-tooltip-row">
                  <span className="chart-legend-dot" style={{ background: s.color }} />
                  {s.label}
                  <b>{typeof value === 'number' ? tooltipFormatter(value) : '—'}</b>
                </span>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Sparkline({
  values,
  color = 'var(--md-sys-color-primary)',
  height = 34,
  width = 92,
}: {
  values: (number | null)[];
  color?: string;
  height?: number;
  width?: number;
}) {
  const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (!valid.length) {
    return <div className="sparkline-empty" style={{ width, height }} aria-hidden="true" />;
  }
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const range = max - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  const points = values
    .map((value, index) => {
      if (typeof value !== 'number') return null;
      const px = 2 + index * step;
      const py = height - 4 - ((value - min) / range) * (height - 8);
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    })
    .filter(Boolean)
    .join(' ');
  const lastIndex = values.reduce<number>(
    (acc, value, index) => (typeof value === 'number' ? index : acc),
    -1,
  );
  const lastValue = lastIndex >= 0 ? (values[lastIndex] as number) : null;
  const lastX = 2 + lastIndex * step;
  const lastY =
    lastValue !== null ? height - 4 - ((lastValue - min) / range) * (height - 8) : height / 2;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="sparkline">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      {lastIndex >= 0 ? <circle cx={lastX} cy={lastY} r="3" fill={color} /> : null}
    </svg>
  );
}

export function CompareBar({
  rate,
  averageRate,
  tone = 'primary',
}: {
  rate: number;
  averageRate?: number | null;
  tone?: 'primary' | 'error' | 'tertiary';
}) {
  const safeRate = Math.min(1, Math.max(0, rate));
  return (
    <div className={`compare-bar tone-${tone}`}>
      <div className="compare-track">
        <div className="compare-fill" style={{ width: `${safeRate * 100}%` }} />
        {typeof averageRate === 'number' ? (
          <div
            className="compare-average"
            style={{ left: `${Math.min(100, Math.max(0, averageRate * 100))}%` }}
            title={`年级均分得分率 ${percent(averageRate)}`}
          />
        ) : null}
      </div>
    </div>
  );
}

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  slices: DonutSlice[];
  centerValue: string;
  centerLabel: string;
  formatValue?: (value: number) => string;
  ariaLabel?: string;
  emptyTitle?: string;
  emptyHint?: string;
}

const DONUT_SIZE = 240;
const DONUT_RADIUS = 84;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;

export function DonutChart({
  slices,
  centerValue,
  centerLabel,
  formatValue,
  ariaLabel = '成绩构成饼图',
  emptyTitle = '还没有可绘制的数据',
  emptyHint = '记录成绩后，这里会生成构成饼图。',
}: DonutChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const visibleSlices = slices.filter((slice) => slice.value > 0 && Number.isFinite(slice.value));
  const total = visibleSlices.reduce((sum, slice) => sum + slice.value, 0);
  const activeSlice = active !== null ? visibleSlices[active] ?? null : null;
  const valueFormatter = formatValue ?? ((value: number) => String(Math.round(value)));

  if (!visibleSlices.length || total <= 0) {
    return (
      <div className="chart-empty donut-empty">
        <div className="chart-empty-icon">
          <Icon name="pie_chart" size={30} />
        </div>
        <strong>{emptyTitle}</strong>
        <p>{emptyHint}</p>
      </div>
    );
  }

  let offset = 0;

  return (
    <div className="donut-chart">
      <div className="donut-visual">
        <svg
          viewBox={`0 0 ${DONUT_SIZE} ${DONUT_SIZE}`}
          role="img"
          aria-label={ariaLabel}
          className="donut-svg"
        >
          <circle
            cx={DONUT_SIZE / 2}
            cy={DONUT_SIZE / 2}
            r={DONUT_RADIUS}
            className="donut-track"
          />
          {visibleSlices.map((slice, index) => {
            const fraction = slice.value / total;
            const rawLength = fraction * DONUT_CIRCUMFERENCE;
            const gap = visibleSlices.length > 1 ? Math.min(4.5, rawLength * 0.16) : 0;
            const length = Math.max(0.6, rawLength - gap);
            const dashOffset = -offset;
            offset += rawLength;
            return (
              <circle
                key={slice.key}
                cx={DONUT_SIZE / 2}
                cy={DONUT_SIZE / 2}
                r={DONUT_RADIUS}
                fill="none"
                style={{ stroke: slice.color }}
                strokeWidth={active === index ? 43 : 35}
                strokeDasharray={`${length} ${DONUT_CIRCUMFERENCE - length}`}
                strokeDashoffset={dashOffset}
                transform={`rotate(-90 ${DONUT_SIZE / 2} ${DONUT_SIZE / 2})`}
                className={`donut-segment ${active === index ? 'is-active' : ''} ${
                  active !== null && active !== index ? 'is-dimmed' : ''
                }`.trim()}
                onPointerEnter={() => setActive(index)}
                onPointerLeave={() => setActive(null)}
              />
            );
          })}
        </svg>
        <div className="donut-center">
          <strong>{activeSlice ? valueFormatter(activeSlice.value) : centerValue}</strong>
          <span>
            {activeSlice
              ? `${activeSlice.label} · ${percent(activeSlice.value / total, 1)}`
              : centerLabel}
          </span>
        </div>
      </div>
      <ul className="donut-legend">
        {visibleSlices.map((slice, index) => (
          <li
            key={slice.key}
            className={`donut-legend-item ${active === index ? 'is-active' : ''}`.trim()}
            onPointerEnter={() => setActive(index)}
            onPointerLeave={() => setActive(null)}
          >
            <span className="donut-legend-dot" style={{ background: slice.color }} />
            <span className="donut-legend-label">{slice.label}</span>
            <b>{valueFormatter(slice.value)}</b>
            <small>{percent(slice.value / total, 1)}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}
