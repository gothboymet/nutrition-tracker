"use client";

import { useRef, useState } from "react";

// A small line chart of one measurement over time (oldest left, newest right).
// Plain SVG, no chart library. Light grid with values on the left, month
// marks along the bottom. Hovering with the mouse — or touching and sliding a
// finger — shows the nearest point's value and date right next to it.

export type Point = { date: string; value: number };

const time = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const fmtDate = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;

// 3–4 "round" grid values covering min..max.
function niceTicks(min: number, max: number) {
  const span = max - min;
  const raw = span / 3;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= 4) ?? 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 100) / 100);
  return { lo, hi, ticks };
}

// First days of months between t0 and t1, thinned to at most `maxLabels`.
function monthTicks(t0: number, t1: number, maxLabels: number) {
  const start = new Date(t0);
  let y = start.getUTCFullYear();
  let m = start.getUTCMonth() + 1; // first month boundary after the start
  const all: number[] = [];
  for (;;) {
    if (m > 11) {
      m = 0;
      y++;
    }
    const t = Date.UTC(y, m, 1);
    if (t > t1) break;
    all.push(t);
    m++;
  }
  const every = [1, 2, 3, 4, 6, 12].find((n) => Math.ceil(all.length / n) <= maxLabels) ?? 12;
  // Keep months aligned to the calendar (e.g. Jan/Apr/Jul/Oct for every 3).
  return all.filter((t) => new Date(t).getUTCMonth() % every === 0);
}

export default function MeasurementChart({
  points,
  unit,
  locale,
}: {
  points: Point[];
  unit: string;
  locale: string;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  if (points.length < 2) return null;

  const W = 320;
  const H = 150;
  const padLeft = 30;
  const padRight = 8;
  const padTop = 10;
  const padBottom = 20;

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
  const { lo, hi, ticks } = niceTicks(min, max);

  const x = (t: number) => padLeft + ((t - t0) / Math.max(1, t1 - t0)) * (W - padLeft - padRight);
  const y = (v: number) => padTop + (1 - (v - lo) / (hi - lo)) * (H - padTop - padBottom);
  const path = points
    .map((p, i) => `${i ? "L" : "M"}${x(time(p.date)).toFixed(1)},${y(p.value).toFixed(1)}`)
    .join(" ");
  const fmt = (v: number) => v.toLocaleString(locale, { maximumFractionDigits: 1 });

  const months = monthTicks(t0, t1, 6);
  const monthName = (t: number) =>
    new Date(t).toLocaleDateString(locale, { month: "short", timeZone: "UTC" }).replace(".", "");
  // Year next to January and to the first label, so the timeline reads on its own.
  const monthLabel = (t: number, i: number) => {
    const d = new Date(t);
    return d.getUTCMonth() === 0 || i === 0
      ? `${monthName(t)} ${String(d.getUTCFullYear()).slice(2)}`
      : monthName(t);
  };

  const first = points[0];
  const last = points[points.length - 1];
  const change = Math.round((last.value - first.value) * 10) / 10;
  const sel = selected != null ? points[selected] ?? null : null;

  // Nearest point to the pointer along the time axis.
  const pick = (clientX: number) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || box.width === 0) return;
    const px = ((clientX - box.left) / box.width) * W;
    let best = 0;
    let bestDist = Infinity;
    points.forEach((p, i) => {
      const d = Math.abs(x(time(p.date)) - px);
      if (d < bestDist) {
        bestDist = d;
        best = i;
      }
    });
    setSelected(best);
  };

  // Tooltip box next to the selected point, kept inside the chart.
  let tip: { x: number; y: number; w: number; value: string; date: string } | null = null;
  if (sel) {
    const value = `${fmt(sel.value)} ${unit}`;
    const date = fmtDate(sel.date);
    const w = Math.max(value.length * 6.2, date.length * 5.2) + 12;
    const h = 30;
    const cx = x(time(sel.date));
    const cy = y(sel.value);
    let tx: number;
    let ty: number;
    if (cy - h - 8 >= 0) {
      // Above the point.
      tx = Math.min(Math.max(cx - w / 2, padLeft), W - padRight - w);
      ty = cy - h - 8;
    } else {
      // Near the top: beside the point, on whichever side has room.
      tx = cx + 10 + w <= W - padRight ? cx + 10 : cx - 10 - w;
      ty = Math.min(Math.max(cy - h / 2, 0), H - padBottom - h);
    }
    tip = { x: tx, y: ty, w, value, date };
  }

  return (
    <div className="space-y-1">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-auto text-foreground select-none touch-pan-y"
        onPointerMove={(e) => pick(e.clientX)}
        onPointerDown={(e) => pick(e.clientX)}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setSelected(null);
        }}
        role="img"
        aria-label={`${fmt(first.value)} → ${fmt(last.value)} ${unit}`}
      >
        {ticks.map((v) => (
          <g key={v}>
            <line
              x1={padLeft}
              x2={W - padRight}
              y1={y(v)}
              y2={y(v)}
              className="stroke-zinc-200 dark:stroke-zinc-800"
              strokeWidth="1"
              strokeDasharray={v === lo ? undefined : "2 3"}
            />
            <text x={padLeft - 4} y={y(v) + 3} fontSize="9" textAnchor="end" className="fill-zinc-400 tabular-nums">
              {fmt(v)}
            </text>
          </g>
        ))}

        {months.map((t, i) => (
          <g key={t}>
            <line
              x1={x(t)}
              x2={x(t)}
              y1={H - padBottom}
              y2={H - padBottom + 3}
              className="stroke-zinc-300 dark:stroke-zinc-700"
              strokeWidth="1"
            />
            <text x={x(t)} y={H - 5} fontSize="9" textAnchor="middle" className="fill-zinc-400">
              {monthLabel(t, i)}
            </text>
          </g>
        ))}

        <path d={path} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />

        {sel && (
          <line
            x1={x(time(sel.date))}
            x2={x(time(sel.date))}
            y1={padTop}
            y2={H - padBottom}
            className="stroke-zinc-400"
            strokeWidth="1"
            strokeDasharray="2 2"
          />
        )}

        {points.map((p, i) => (
          <circle
            key={p.date}
            cx={x(time(p.date))}
            cy={y(p.value)}
            r={selected === i ? 4 : 2.5}
            fill="currentColor"
          />
        ))}

        {tip && (
          <g pointerEvents="none">
            <rect
              x={tip.x}
              y={tip.y}
              width={tip.w}
              height={30}
              rx={5}
              className="fill-white dark:fill-neutral-900 stroke-zinc-300 dark:stroke-zinc-700"
              strokeWidth="1"
            />
            <text x={tip.x + tip.w / 2} y={tip.y + 13} fontSize="10.5" fontWeight="600" textAnchor="middle" fill="currentColor" className="tabular-nums">
              {tip.value}
            </text>
            <text x={tip.x + tip.w / 2} y={tip.y + 24} fontSize="8.5" textAnchor="middle" className="fill-zinc-500 tabular-nums">
              {tip.date}
            </text>
          </g>
        )}
      </svg>
      <div className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
        {fmt(first.value)} → {fmt(last.value)} {unit} ({change > 0 ? "+" : change < 0 ? "−" : "±"}
        {fmt(Math.abs(change))}) · {fmtDate(first.date)} – {fmtDate(last.date)}
      </div>
    </div>
  );
}
