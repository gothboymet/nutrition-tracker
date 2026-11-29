"use client";

// A small line chart of one measurement over time (oldest left, newest right).
// Plain SVG, no chart library.

export type Point = { date: string; value: number };

const fmtShort = (d: string) => `${d.slice(5, 7)}.${d.slice(2, 4)}`;

export default function MeasurementChart({
  points,
  unit,
  locale,
}: {
  points: Point[];
  unit: string;
  locale: string;
}) {
  if (points.length < 2) return null;

  const W = 320;
  const H = 140;
  const padX = 8;
  const padTop = 18;
  const padBottom = 22;

  const time = (d: string) =>
    Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
  const t0 = time(points[0].date);
  const t1 = time(points[points.length - 1].date);
  const values = points.map((p) => p.value);
  let min = Math.min(...values);
  let max = Math.max(...values);
  if (max - min < 1) {
    const mid = (max + min) / 2;
    min = mid - 0.5;
    max = mid + 0.5;
  }

  const x = (d: string) => padX + ((time(d) - t0) / Math.max(1, t1 - t0)) * (W - padX * 2);
  const y = (v: number) => padTop + (1 - (v - min) / (max - min)) * (H - padTop - padBottom);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(" ");
  const fmt = (v: number) => v.toLocaleString(locale, { maximumFractionDigits: 1 });

  const first = points[0];
  const last = points[points.length - 1];
  const change = Math.round((last.value - first.value) * 10) / 10;

  return (
    <div className="space-y-1">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto text-foreground" role="img"
        aria-label={`${fmt(first.value)} → ${fmt(last.value)} ${unit}`}>
        <line x1={padX} x2={W - padX} y1={H - padBottom} y2={H - padBottom} className="stroke-zinc-200 dark:stroke-zinc-800" strokeWidth="1" />
        <path d={path} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p) => (
          <circle key={p.date} cx={x(p.date)} cy={y(p.value)} r="2.5" fill="currentColor">
            <title>{`${p.date.slice(8, 10)}.${p.date.slice(5, 7)}.${p.date.slice(0, 4)}: ${fmt(p.value)} ${unit}`}</title>
          </circle>
        ))}
        <text x={x(first.date)} y={y(first.value) - 6} fontSize="10" textAnchor="start" className="fill-zinc-500">{fmt(first.value)}</text>
        <text x={x(last.date)} y={y(last.value) - 6} fontSize="10" textAnchor="end" className="fill-zinc-500">{fmt(last.value)}</text>
        <text x={padX} y={H - 6} fontSize="10" textAnchor="start" className="fill-zinc-400">{fmtShort(first.date)}</text>
        <text x={W - padX} y={H - 6} fontSize="10" textAnchor="end" className="fill-zinc-400">{fmtShort(last.date)}</text>
      </svg>
      <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
        {fmt(first.value)} → {fmt(last.value)} {unit} ({change > 0 ? "+" : change < 0 ? "−" : "±"}
        {fmt(Math.abs(change))})
      </div>
    </div>
  );
}
