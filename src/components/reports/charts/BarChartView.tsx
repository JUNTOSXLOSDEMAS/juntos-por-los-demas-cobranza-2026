"use client";

import { useSyncExternalStore } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const SURFACE = '#ffffff';
const GRID = '#e1e0d9';
const AXIS = '#c3c2b7';
const MUTED_INK = '#898781';

export type BarSeries = {
  key: string;
  name: string;
  color: string;
  stackId?: string;
};

type Props = {
  data: Record<string, string | number>[];
  categoryKey: string;
  series: BarSeries[];
  orientation?: 'columns' | 'bars';
  valueFormat?: 'currency' | 'count';
  showValueLabels?: boolean;
  height?: number;
  ariaLabel: string;
};

const currencyFull = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });

function formatValue(value: number, format: 'currency' | 'count') {
  return format === 'currency' ? currencyFull.format(value) : value.toLocaleString('es-MX');
}

function formatTick(value: number, format: 'currency' | 'count') {
  if (format === 'count') return value.toLocaleString('es-MX');
  if (Math.abs(value) >= 1000) return `$${(value / 1000).toLocaleString('es-MX', { maximumFractionDigits: 1 })}k`;
  return `$${value}`;
}

// en el celular las etiquetas de las barras horizontales usan menos ancho para dejarle espacio a las barras
const NARROW_QUERY = '(max-width: 639px)';
function useNarrowScreen() {
  return useSyncExternalStore(
    (notify) => {
      const query = window.matchMedia(NARROW_QUERY);
      query.addEventListener('change', notify);
      return () => query.removeEventListener('change', notify);
    },
    () => window.matchMedia(NARROW_QUERY).matches,
    () => false
  );
}

export function BarChartView({
  data,
  categoryKey,
  series,
  orientation = 'columns',
  valueFormat = 'count',
  showValueLabels = false,
  height = 288,
  ariaLabel,
}: Props) {
  const narrow = useNarrowScreen();
  const horizontal = orientation === 'bars';

  // solo el ultimo segmento de cada pila lleva el extremo redondeado; la base queda recta
  const isStackTop = (index: number) => {
    const stackId = series[index].stackId;
    if (!stackId) return true;
    return !series.slice(index + 1).some(s => s.stackId === stackId);
  };
  const radiusFor = (index: number): [number, number, number, number] => {
    if (!isStackTop(index)) return [0, 0, 0, 0];
    return horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0];
  };

  const valueAxis = {
    type: 'number' as const,
    tick: { fill: MUTED_INK, fontSize: 12 },
    tickLine: false,
    axisLine: false,
    allowDecimals: valueFormat !== 'count',
    tickFormatter: (v: number) => formatTick(v, valueFormat),
  };
  const categoryAxis = {
    type: 'category' as const,
    dataKey: categoryKey,
    tick: { fill: MUTED_INK, fontSize: 12 },
    tickLine: false,
    axisLine: { stroke: AXIS },
  };

  return (
    <div role="img" aria-label={ariaLabel} style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout={horizontal ? 'vertical' : 'horizontal'}
          margin={{ top: 8, right: showValueLabels ? 40 : 16, bottom: 0, left: 0 }}
          barGap={2}
        >
          <CartesianGrid stroke={GRID} vertical={horizontal} horizontal={!horizontal} />
          {horizontal ? (
            <>
              <XAxis {...valueAxis} />
              <YAxis {...categoryAxis} width={narrow ? 105 : 190} />
            </>
          ) : (
            <>
              <XAxis {...categoryAxis} />
              <YAxis {...valueAxis} width={64} />
            </>
          )}
          <Tooltip
            cursor={{ fill: '#f1f5f9' }}
            formatter={(value, name) => [formatValue(Number(value), valueFormat), name]}
            contentStyle={{ borderRadius: 12, borderColor: GRID, fontSize: 13 }}
            labelStyle={{ color: '#0b0b0b', fontWeight: 600 }}
            itemStyle={{ color: '#52514e' }}
          />
          {series.length >= 2 && (
            <Legend
              iconType="circle"
              iconSize={10}
              formatter={(value) => <span className="text-sm text-slate-600">{value}</span>}
            />
          )}
          {series.map((s, index) => (
            <Bar
              key={s.key}
              dataKey={s.key}
              name={s.name}
              fill={s.color}
              stackId={s.stackId}
              maxBarSize={24}
              radius={radiusFor(index)}
              stroke={SURFACE}
              strokeWidth={s.stackId ? 2 : 0}
              isAnimationActive={false}
            >
              {showValueLabels && (
                <LabelList
                  dataKey={s.key}
                  position={horizontal ? 'right' : 'top'}
                  fill="#52514e"
                  fontSize={12}
                  formatter={(v: unknown) => formatValue(Number(v), valueFormat)}
                />
              )}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
