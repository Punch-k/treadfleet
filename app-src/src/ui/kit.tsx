// Shared UI building blocks.
import { useEffect, type ReactNode } from 'react';
import { X, Search } from 'lucide-react';
import { useStatus } from '../i18n';

export function PageHeader({ title, sub, actions, crumbs }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; crumbs?: ReactNode }) {
  return (
    <div className="ph">
      {crumbs && <div className="crumbs">{crumbs}</div>}
      <div className="ph-row"><div><h1>{title}</h1>{sub && <p className="ph-sub">{sub}</p>}</div>{actions && <div className="row">{actions}</div>}</div>
    </div>
  );
}

export function Card({ title, actions, children, pad = true, className = '' }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; pad?: boolean; className?: string }) {
  return (
    <section className={`card ${pad ? '' : 'nopad'} ${className}`}>
      {(title || actions) && <header className="card-h"><h2>{title}</h2>{actions && <div className="row">{actions}</div>}</header>}
      {children}
    </section>
  );
}

export function Stat({ label, value, sub, tone, icon, onClick }: { label: ReactNode; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'warn' | 'bad' | 'info'; icon?: ReactNode; onClick?: () => void }) {
  return (
    <button className={`stat ${tone ?? ''} ${onClick ? 'click' : ''}`} onClick={onClick} type="button">
      <div className="stat-top"><span className="stat-l">{label}</span>{icon && <span className="stat-i">{icon}</span>}</div>
      <div className="stat-v">{value}</div>
      {sub && <div className="stat-s">{sub}</div>}
    </button>
  );
}

const TONE: Record<string, string> = {
  new: 'grey', dispatched: 'blue', recorded: 'amber', review: 'amber', approved: 'green', sent: 'violet', closed: 'green',
  draft: 'grey', to_approve: 'amber', overdue: 'red', paid: 'green', urgent: 'red', high: 'amber', normal: 'grey',
  removed: 'grey', at_retreader: 'blue', credited: 'green', scrapped: 'red', available: 'green', on_job: 'blue', driving: 'amber', off: 'grey',
};
export function Pill({ k, children, tone }: { k?: string; children?: ReactNode; tone?: string }) {
  const s = useStatus();
  return <span className={`pill ${tone ?? TONE[k ?? ''] ?? 'grey'}`}>{children ?? (k ? s(k) : '')}</span>;
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: Array<[T, ReactNode, number?]> }) {
  return (
    <div className="tabs-bar" role="tablist">
      {items.map(([v, label, count]) => (
        <button key={v} role="tab" aria-selected={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {label}{count != null && <span className="tab-n">{count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({ icon, title, children }: { icon?: ReactNode; title: ReactNode; children?: ReactNode }) {
  return <div className="empty">{icon && <div className="empty-i">{icon}</div>}<b>{title}</b>{children && <div className="muted">{children}</div>}</div>;
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return <label className="search"><Search size={16} /><input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} /></label>;
}

export function Drawer({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <aside className={`drawer ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        <header className="drawer-h"><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></header>
        <div className="drawer-b">{children}</div>
      </aside>
    </div>
  );
}

export function Avatar({ name, color, size = 28 }: { name: string; color?: string; size?: number }) {
  const ini = name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  return <span className="avatar" style={{ width: size, height: size, background: color ?? '#39424c', fontSize: size * 0.4 }}>{ini}</span>;
}

export function Bar({ value, max, tone = 'blue' }: { value: number; max: number; tone?: string }) {
  return <span className="bar"><i className={tone} style={{ width: `${max ? Math.min(100, (value / max) * 100) : 0}%` }} /></span>;
}

/** Tread depth chip coloured by remaining 32nds. */
export function Tread({ v }: { v?: number }) {
  if (v == null) return <span className="muted">—</span>;
  const tone = v <= 4 ? 'red' : v <= 7 ? 'amber' : 'green';
  return <span className={`tread ${tone}`}>{v}/32</span>;
}

export const fmtNum = (n: number, lang: 'en' | 'fr') => n.toLocaleString(lang === 'fr' ? 'fr-CA' : 'en-CA');
