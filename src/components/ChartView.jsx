import { useEffect, useRef } from 'react';
import { Chart, BarController, LineController, BarElement, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Filler } from 'chart.js';
import { useApp } from '../lib/store.jsx';

Chart.register(BarController, LineController, BarElement, LineElement, PointElement, CategoryScale, LinearScale, Tooltip, Filler);

export function themeColors() {
  const s = getComputedStyle(document.documentElement);
  const v = n => s.getPropertyValue(n).trim();
  return { s1: v('--series-1'), s2: v('--series-2'), ink: v('--ink'), ink2: v('--ink-2'), ink3: v('--ink-3'), line: v('--line'), surface: v('--surface'), s1soft: v('--series-1-soft'), bg: v('--bg') };
}

/** Shared axis/tooltip styling: recessive grid, thin marks, one y axis. */
export function baseOptions(c, { yFmt = v => v.toLocaleString(), yMax, yMin = 0, tooltip = {}, xMaxTicks = 8 } = {}) {
  return {
    responsive: true, maintainAspectRatio: false, animation: { duration: 350 },
    interaction: { mode: 'index', intersect: false },
    layout: { padding: { top: 6, right: 4 } },
    scales: {
      x: { grid: { display: false }, border: { color: c.line }, ticks: { color: c.ink2, maxRotation: 0, autoSkip: true, maxTicksLimit: xMaxTicks, font: { size: 11 } } },
      y: { beginAtZero: yMin === 0, min: yMin, max: yMax, grid: { color: c.line, lineWidth: 0.6 }, border: { display: false }, ticks: { color: c.ink2, font: { size: 11 }, callback: yFmt, maxTicksLimit: 5 } }
    },
    plugins: {
      legend: { display: false },
      tooltip: {
        backgroundColor: c.ink, titleColor: c.bg, bodyColor: c.bg, padding: 10, cornerRadius: 10, displayColors: true, boxPadding: 4, usePointStyle: true,
        titleFont: { weight: '600' }, ...tooltip
      }
    }
  };
}

export default function ChartView({ build, deps = [], label, tall }) {
  const ref = useRef(null);
  const { tick } = useApp();
  useEffect(() => {
    const c = themeColors();
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    const chart = new Chart(ref.current, build(c));
    return () => chart.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, ...deps]);
  return <div className={`chart-box${tall ? ' tall' : ''}`}><canvas ref={ref} role="img" aria-label={label} /></div>;
}
