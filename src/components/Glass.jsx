import { fmtNum } from '../lib/time.js';

// Wave path 400 units wide (two 100-unit wavelengths per 200), animated by 200 units for a seamless loop.
function wavePath(amp, phase = 0) {
  let d = `M0 ${amp}`;
  for (let x = 0; x <= 400; x += 10) d += ` L${x} ${(Math.sin(((x + phase) / 100) * Math.PI * 2) * amp).toFixed(2)}`;
  return `${d} L400 220 L0 220 Z`;
}
const WAVE_A = wavePath(4.5), WAVE_B = wavePath(3.2, 35);

export default function Glass({ intakeMl, targetMl }) {
  const ratio = targetMl > 0 ? intakeMl / targetMl : 0;
  const pct = Math.round(ratio * 100);
  const fill = Math.min(1, ratio);
  const R = 96, C = 2 * Math.PI * R;
  const y = 14 + (1 - fill) * 172;   // 14 = top of the inner circle, 186 = bottom
  const reached = ratio >= 1;
  return (
    <div className="glass" role="img" aria-label={`${fmtNum(intakeMl)} millilitres logged of ${fmtNum(targetMl)}, ${pct} percent`}>
      <svg viewBox="0 0 200 200">
        <defs><clipPath id="glass-clip"><circle cx="100" cy="100" r="86" /></clipPath></defs>
        <circle cx="100" cy="100" r="86" fill="var(--surface)" />
        <g clipPath="url(#glass-clip)">
          <g style={{ transform: `translateY(${y}px)`, transition: 'transform .9s cubic-bezier(.2,.8,.2,1)' }}>
            <g className="wave-b"><path d={WAVE_B} style={{ fill: 'var(--water-fill)' }} /></g>
            <g className="wave-a"><path d={WAVE_A} style={{ fill: 'var(--water-fill)' }} /></g>
            <rect x="0" y="-1.2" width="400" height="0" />
          </g>
        </g>
        <circle cx="100" cy="100" r={R} fill="none" stroke="var(--surface-3)" strokeWidth="5" />
        <circle cx="100" cy="100" r={R} fill="none" stroke={reached ? 'var(--good)' : 'var(--series-1)'} strokeWidth="5" strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C * (1 - fill)} transform="rotate(-90 100 100)" style={{ transition: 'stroke-dashoffset .9s cubic-bezier(.2,.8,.2,1)' }} />
      </svg>
      <div className="glass-text">
        <div className="big num">{fmtNum(intakeMl)}<small>mL</small></div>
        <div className="of num">of {fmtNum(targetMl)} mL</div>
        <div className="pct num">{pct}%</div>
      </div>
    </div>
  );
}
