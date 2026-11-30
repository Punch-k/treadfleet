// Top-down axle diagram. Each tire is clickable and coloured by tread depth.
import type { AxleConfig, TireState } from '../domain/fleet';
import { AXLES, posKey } from '../domain/fleet';
import type { WheelPosition } from '../domain/types';
import { useT, useStatus } from '../i18n';

const tone = (t?: number) => (t == null ? '#cfccc1' : t <= 4 ? '#d9461e' : t <= 7 ? '#e2a400' : '#1f9d5a');

export function WheelDiagram({ config, tires, selected, onSelect, highlight = [], compact }: {
  config: AxleConfig; tires: Record<string, TireState | undefined>; selected?: string; onSelect?: (key: string, p: WheelPosition) => void; highlight?: string[]; compact?: boolean;
}) {
  const { tt } = useT(); const st = useStatus();
  const axles = AXLES[config];
  const W = 300, rowH = compact ? 70 : 86, top = 34, h = top + axles.length * rowH + 20;
  const tw = 26, th = compact ? 44 : 52;
  const cx = W / 2;
  return (
    <svg viewBox={`0 0 ${W} ${h}`} className="wheels" role="img" aria-label={tt('Wheel positions', 'Positions des roues')}>
      <rect x={cx - 34} y={10} width={68} height={h - 24} rx={14} fill="#f1efe8" stroke="#cfccc1" />
      <text x={cx} y={26} textAnchor="middle" fontSize="10" fill="#6c757c">{config.startsWith('trailer') ? tt('FRONT (KINGPIN)', 'AVANT (PIVOT)') : tt('FRONT', 'AVANT')}</text>
      {axles.map((a, i) => {
        const y = top + i * rowH + rowH / 2;
        const wheels: Array<{ p: WheelPosition; x: number }> = a.dual
          ? [{ p: { axle: a.axle, axleNo: a.no, side: 'left', pos: 'outer' }, x: cx - 112 }, { p: { axle: a.axle, axleNo: a.no, side: 'left', pos: 'inner' }, x: cx - 82 }, { p: { axle: a.axle, axleNo: a.no, side: 'right', pos: 'inner' }, x: cx + 56 }, { p: { axle: a.axle, axleNo: a.no, side: 'right', pos: 'outer' }, x: cx + 86 }]
          : [{ p: { axle: a.axle, axleNo: a.no, side: 'left' }, x: cx - 96 }, { p: { axle: a.axle, axleNo: a.no, side: 'right' }, x: cx + 70 }];
        return (
          <g key={i}>
            <line x1={cx - 90} x2={cx + 90} y1={y} y2={y} stroke="#9aa5ad" strokeWidth={4} />
            <text x={cx} y={y - 8} textAnchor="middle" fontSize="10" fontWeight={700} fill="#3b434a">{st(a.axle)} {a.axle === 'steer' ? '' : a.no}</text>
            {wheels.map(({ p, x }) => {
              const k = posKey(p); const t = tires[k]; const on = selected === k; const hi = highlight.includes(k);
              return (
                <g key={k} className="tire" onClick={() => onSelect?.(k, p)} style={{ cursor: onSelect ? 'pointer' : 'default' }}>
                  <rect x={x} y={y - th / 2} width={tw} height={th} rx={6} fill={tone(t?.tread32)} stroke={on ? '#14181b' : hi ? '#2f6fd6' : '#fff'} strokeWidth={on || hi ? 3 : 1.5} />
                  {!compact && <text x={x + tw / 2} y={y + 4} textAnchor="middle" fontSize="10" fontWeight={800} fill="#fff">{t?.tread32 ?? '–'}</text>}
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

export function TreadLegend() {
  const { tt } = useT();
  return <div className="legend"><span><i style={{ background: '#1f9d5a' }} />{tt('8/32 and up', '8/32 et plus')}</span><span><i style={{ background: '#e2a400' }} />5–7/32</span><span><i style={{ background: '#d9461e' }} />{tt('4/32 or less', '4/32 ou moins')}</span></div>;
}
