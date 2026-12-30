import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Map, Inbox, Wrench, Building2, Truck, Receipt, Package, BarChart3, ShieldCheck, Users, Tag, Settings, Bell, Search, Plus, Menu, X, CircleDot, FileText, TrendingUp, LifeBuoy, ClipboardCheck, Siren, MapPinned, CalendarClock, Boxes, UserCheck, Fuel, Gauge, ShoppingCart, Plug, LogOut } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { alerts } from '../data/selectors';
import { HOSTED } from '../services';

export const Logo = ({ size = 26 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeWidth="5" strokeDasharray="5 2.4" /><circle cx="16" cy="16" r="4.5" fill="#ffc21a" /></svg>
);

type NavItem = { to: string; icon: ReactNode; en: string; fr: string; badge?: number };

function useNav(): Array<{ en: string; fr: string; items: NavItem[] }> {
  const s = useStore(x => x);
  const newReq = s.requests.filter(r => r.status === 'new').length;
  const review = s.jobs.filter(j => j.status === 'review').length;
  if (s.role === 'fleet') {
    const waiting = s.quotes.filter(q => q.fleetId === s.portalFleetId && q.status === 'sent').length;
    return [
      { en: 'Fleet portal', fr: 'Portail flotte', items: [
        { to: '/', icon: <LayoutDashboard size={18} />, en: 'Dashboard', fr: 'Tableau de bord' },
        { to: '/map', icon: <MapPinned size={18} />, en: 'Live map', fr: 'Carte en direct' },
        { to: '/units', icon: <Truck size={18} />, en: 'Units', fr: 'Unités' },
        { to: '/tires', icon: <CircleDot size={18} />, en: 'Tires', fr: 'Pneus' },
        { to: '/maintenance', icon: <CalendarClock size={18} />, en: 'Maintenance & inspections', fr: 'Entretien et inspections' },
        { to: '/assets', icon: <Boxes size={18} />, en: 'Assets', fr: 'Actifs' },
        { to: '/drivers', icon: <UserCheck size={18} />, en: 'Drivers & safety', fr: 'Chauffeurs et sécurité' },
        { to: '/fuel', icon: <Fuel size={18} />, en: 'Fuel & costs', fr: 'Carburant et coûts' },
        { to: '/fleet-analytics', icon: <BarChart3 size={18} />, en: 'Fleet analytics', fr: 'Analyse de flotte' },
        { to: '/approvals', icon: <ClipboardCheck size={18} />, en: 'Approvals', fr: 'Approbations', badge: waiting },
        { to: '/request', icon: <Siren size={18} />, en: 'Request service', fr: 'Demander un service' },
        { to: '/billing', icon: <Receipt size={18} />, en: 'Invoices', fr: 'Factures' },
      ] },
    ];
  }
  const sentQ = s.quotes.filter(q => q.status === 'approved' && !q.jobId).length;
  return [
    { en: 'Operations', fr: 'Opérations', items: [
      { to: '/', icon: <LayoutDashboard size={18} />, en: 'Dashboard', fr: 'Tableau de bord' },
      { to: '/map', icon: <MapPinned size={18} />, en: 'Live map', fr: 'Carte en direct' },
      { to: '/dispatch', icon: <Map size={18} />, en: 'Dispatch', fr: 'Répartition' },
      { to: '/inbox', icon: <Inbox size={18} />, en: 'Inbox', fr: 'Boîte de réception', badge: newReq },
      { to: '/jobs', icon: <Wrench size={18} />, en: 'Jobs', fr: 'Travaux', badge: review },
      { to: '/quotes', icon: <FileText size={18} />, en: 'Quotes', fr: 'Devis', badge: sentQ },
      { to: '/maintenance', icon: <CalendarClock size={18} />, en: 'Maintenance', fr: 'Entretien', badge: s.dvirs.filter(d => d.status === 'open').length },
    ] },
    { en: 'Customers', fr: 'Clients', items: [
      { to: '/fleets', icon: <Building2 size={18} />, en: 'Fleets', fr: 'Flottes' },
      { to: '/units', icon: <Truck size={18} />, en: 'Units', fr: 'Unités' },
      { to: '/tires', icon: <CircleDot size={18} />, en: 'Tires', fr: 'Pneus', badge: s.tires.filter(t => t.status === 'mounted' && t.tread32 != null && t.tread32 < (t.posKey?.startsWith('steer') ? 4 : 2)).length },
    ] },
    { en: 'Fleet management', fr: 'Gestion de flotte', items: [
      { to: '/assets', icon: <Boxes size={18} />, en: 'Assets', fr: 'Actifs' },
      { to: '/drivers', icon: <UserCheck size={18} />, en: 'Drivers & safety', fr: 'Chauffeurs et sécurité' },
      { to: '/fuel', icon: <Fuel size={18} />, en: 'Fuel & costs', fr: 'Carburant et coûts' },
      { to: '/fleet-analytics', icon: <Gauge size={18} />, en: 'Fleet analytics', fr: 'Analyse de flotte' },
    ] },
    { en: 'Money', fr: 'Argent', items: [
      { to: '/invoices', icon: <Receipt size={18} />, en: 'Invoices', fr: 'Factures' },
      { to: '/inventory', icon: <Package size={18} />, en: 'Inventory', fr: 'Inventaire' },
      { to: '/purchasing', icon: <ShoppingCart size={18} />, en: 'Purchasing', fr: 'Achats' },
    ] },
    { en: 'Insights', fr: 'Analyse', items: [
      { to: '/value', icon: <TrendingUp size={18} />, en: 'Value', fr: 'Valeur' },
      { to: '/reports', icon: <BarChart3 size={18} />, en: 'Reports', fr: 'Rapports' },
      { to: '/compliance', icon: <ShieldCheck size={18} />, en: 'Safety & rules', fr: 'Sécurité et règles' },
    ] },
    { en: 'Admin', fr: 'Administration', items: [
      { to: '/team', icon: <Users size={18} />, en: 'Team', fr: 'Équipe' },
      { to: '/prices', icon: <Tag size={18} />, en: 'Price list', fr: 'Liste de prix' },
      { to: '/integrations', icon: <Plug size={18} />, en: 'Integrations', fr: 'Intégrations' },
      { to: '/settings', icon: <Settings size={18} />, en: 'Settings', fr: 'Paramètres' },
      { to: '/help', icon: <LifeBuoy size={18} />, en: 'Help & getting started', fr: 'Aide et démarrage' },
    ] },
  ];
}

export function RoleLang({ dark }: { dark?: boolean }) {
  const { tt, lang } = useT(); const role = useStore(s => s.role);
  return (
    <div className={`row tight ${dark ? 'on-dark' : ''}`}>
      {HOSTED ? <button className="btn ghost sm" onClick={() => { void import('../backend/sync').then(m => m.signOut()); }}><LogOut size={14} />{tt('Sign out', 'Se déconnecter')}</button> : <div className="seg" role="group" aria-label="View">
        <button className={role === 'owner' ? 'on' : ''} onClick={() => actions.setRole('owner')}>{tt('Office', 'Bureau')}</button>
        <button className={role === 'tech' ? 'on' : ''} onClick={() => actions.setRole('tech')}>{tt('Tech app', 'Appli tech')}</button>
        <button className={role === 'fleet' ? 'on' : ''} onClick={() => { actions.markSeen('portal'); actions.setRole('fleet'); }}>{tt('Fleet portal', 'Portail flotte')}</button>
      </div>}
      <div className="seg" role="group" aria-label="Language">
        <button className={lang === 'en' ? 'on' : ''} onClick={() => actions.setLang('en')}>EN</button>
        <button className={lang === 'fr' ? 'on' : ''} onClick={() => actions.setLang('fr')}>FR</button>
      </div>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { tt, lang } = useT(); const nav = useNav(); const navigate = useNavigate();
  const company = useStore(s => s.company); const st = useStore(s => s);
  const al = useMemo(() => alerts(st), [st]);
  const [menu, setMenu] = useState(false); const [bell, setBell] = useState(false); const [palette, setPalette] = useState(false);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p); } };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  return (
    <div className={`app ${menu ? 'menu-open' : ''}`}>
      <aside className="sidebar">
        <div className="sb-brand"><Logo /><span>TreadFleet</span><button className="icon-btn sb-close" onClick={() => setMenu(false)} aria-label="Close menu"><X size={18} /></button></div>
        {st.role === 'fleet'
          ? <label className="sb-co"><span className="muted small">{tt('Signed in as fleet', 'Connecté comme flotte')}</span><select value={st.portalFleetId ?? ''} onChange={e => actions.setPortalFleet(e.target.value)}>{st.fleets.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
          : <div className="sb-co"><CircleDot size={14} /><span>{company?.name}</span></div>}
        <nav className="sb-nav" onClick={() => setMenu(false)}>
          {nav.map(g => (
            <div key={g.en} className="sb-group">
              <div className="sb-gl">{tt(g.en, g.fr)}</div>
              {g.items.map(i => (
                <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => `sb-link${isActive ? ' active' : ''}`}>
                  {i.icon}<span>{tt(i.en, i.fr)}</span>{!!i.badge && <span className="sb-badge">{i.badge}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sb-rl"><RoleLang /></div>
        <div className="sb-foot">{st.role === 'fleet' && <span className="demo-tag">{tt(`Portal view of ${company?.name}'s customer`, `Vue portail d'un client de ${company?.name}`)}</span>}{!HOSTED && <span className="demo-tag">{tt('Demo data · stays in this browser', 'Données démo · restent dans ce navigateur')}</span>}</div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button className="icon-btn burger" onClick={() => setMenu(true)} aria-label="Menu"><Menu size={20} /></button>
          {st.role !== 'fleet' && <button className="tb-search" aria-label={`${tt("Search jobs, fleets, units, invoices…", "Rechercher travaux, flottes, unités, factures…")} Ctrl K`} onClick={() => setPalette(true)}><Search size={16} /><span>{tt('Search jobs, fleets, units, invoices…', 'Rechercher travaux, flottes, unités, factures…')}</span><kbd>Ctrl K</kbd></button>}
          <div className="tb-right">
            {st.role === 'fleet' ? <button className="btn primary sm" onClick={() => navigate('/request')}><Siren size={16} />{tt('Request service', 'Demander un service')}</button>
              : <button className="btn primary sm" onClick={() => navigate('/jobs?new=1')}><Plus size={16} />{tt('New job', 'Nouveau travail')}</button>}
            {st.role !== 'fleet' && <div className="bell-wrap">
              <button className="icon-btn" onClick={() => setBell(b => !b)} aria-label={`${tt('Alerts', 'Alertes')}${al.length ? ` ${al.length > 99 ? '99+' : al.length}` : ''}`}><Bell size={19} />{al.length > 0 && <span className="dot-n">{al.length > 99 ? '99+' : al.length}</span>}</button>
              {bell && (
                <div className="popover" onMouseLeave={() => setBell(false)}>
                  <div className="pop-h"><b>{tt('Alerts', 'Alertes')}</b><NavLink to="/compliance" onClick={() => setBell(false)}>{tt('Rules', 'Règles')}</NavLink></div>
                  {al.slice(0, 12).map(a => <button key={a.id} className={`alert-row ${a.severity}`} onClick={() => { setBell(false); navigate(a.href); }}>{a.text[lang]}</button>)}
                  {!al.length && <div className="muted" style={{ padding: 14 }}>{tt('All clear.', 'Rien à signaler.')}</div>}
                </div>
              )}
            </div>}
            <div className="tb-rl"><RoleLang /></div>
          </div>
        </header>
        <main className="content">{children}</main>
      </div>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}
      {palette && st.role !== 'fleet' && <Palette onClose={() => setPalette(false)} />}
    </div>
  );
}

function Palette({ onClose }: { onClose: () => void }) {
  const { tt } = useT(); const navigate = useNavigate(); const s = useStore(x => x);
  const [q, setQ] = useState(''); const [i, setI] = useState(0); const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);
  const results = useMemo(() => {
    const ql = q.trim().toLowerCase(); if (!ql) return [] as Array<{ label: string; sub: string; href: string }>;
    const fl = (id?: string) => s.fleets.find(f => f.id === id)?.name ?? '';
    const out: Array<{ label: string; sub: string; href: string }> = [];
    for (const j of s.jobs) if (`${j.number} ${j.unit} ${j.po} ${j.invoiceNo ?? ''} ${fl(j.fleetId)} ${j.location} ${j.description}`.toLowerCase().includes(ql)) out.push({ label: `${tt('Job', 'Travail')} ${j.number}${j.invoiceNo ? ` · ${j.invoiceNo}` : ''}`, sub: `${fl(j.fleetId)} · ${j.unit || ''} ${j.description ?? ''}`, href: `/jobs/${j.id}` });
    for (const f of s.fleets) if (f.name.toLowerCase().includes(ql)) out.push({ label: f.name, sub: tt('Fleet', 'Flotte'), href: `/fleets/${f.id}` });
    for (const u of s.units) if (u.number.toLowerCase().includes(ql)) out.push({ label: `${tt('Unit', 'Unité')} ${u.number}`, sub: `${fl(u.fleetId)} · ${u.make ?? ''}`, href: `/units/${u.id}` });
    return out.slice(0, 12);
  }, [q, s, tt]);
  return (
    <div className="overlay center" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="palette" role="dialog" aria-modal="true">
        <label className="pal-in"><Search size={18} /><input ref={input} value={q} onChange={e => { setQ(e.target.value); setI(0); }} placeholder={tt('Job #, unit, PO, invoice, fleet…', 'N° de travail, unité, BC, facture, flotte…')}
          onKeyDown={e => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowDown') setI(x => Math.min(x + 1, results.length - 1)); if (e.key === 'ArrowUp') setI(x => Math.max(x - 1, 0)); if (e.key === 'Enter' && results[i]) { navigate(results[i].href); onClose(); } }} /></label>
        <div className="pal-list">
          {results.map((r, k) => <button key={r.href + k} className={k === i ? 'on' : ''} onMouseEnter={() => setI(k)} onClick={() => { navigate(r.href); onClose(); }}><b>{r.label}</b><span>{r.sub}</span></button>)}
          {q && !results.length && <div className="muted" style={{ padding: 16 }}>{tt('No matches.', 'Aucun résultat.')}</div>}
          {!q && <div className="muted" style={{ padding: 16 }}>{tt('Type to search. Enter to open, Esc to close.', 'Tapez pour chercher. Entrée pour ouvrir, Échap pour fermer.')}</div>}
        </div>
      </div>
    </div>
  );
}

/** Technician app shell: an iPhone on desktop (so the office can see exactly what techs see), full screen on a real phone. */
export function TechLayout({ children }: { children: ReactNode }) {
  const { tt } = useT(); const [clock, setClock] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 30000); return () => clearInterval(t); }, []);
  return (
    <div className="tech-stage">
      <div className="tech-stage-bar"><span className="brand-dark"><Logo size={22} />TreadFleet</span><span className="muted small">{tt('Technician app, as it appears on the phone. Open this page on a phone to use it full screen, or add it to the home screen.', "Appli technicien, telle qu'elle apparaît sur le téléphone. Ouvrez cette page sur un téléphone pour l'utiliser en plein écran.")}</span><RoleLang /></div>
      <div className="iphone">
        <div className="iphone-screen">
          <div className="ios-status"><b>{clock.getHours() % 12 || 12}:{String(clock.getMinutes()).padStart(2, '0')}</b><span className="island" /><span className="ios-icons"><svg width="18" height="11" viewBox="0 0 18 11"><rect x="0" y="7" width="3" height="4" rx="1" /><rect x="5" y="5" width="3" height="6" rx="1" /><rect x="10" y="2.5" width="3" height="8.5" rx="1" /><rect x="15" y="0" width="3" height="11" rx="1" /></svg><svg width="26" height="12" viewBox="0 0 26 12"><rect x=".5" y=".5" width="22" height="11" rx="3" fill="none" stroke="currentColor" opacity=".4" /><rect x="2" y="2" width="17" height="8" rx="2" /><rect x="23.5" y="4" width="1.8" height="4" rx=".9" opacity=".4" /></svg></span></div>
          <main className="tech-main">{children}</main>
          <TechTabs />
          <span className="home-ind" />
        </div>
      </div>
    </div>
  );
}

function TechTabs() {
  const { tt } = useT();
  const items: Array<[string, ReactNode, string]> = [['/', <Wrench size={21} key="w" />, tt('Jobs', 'Travaux')], ['/history', <ClipboardCheck size={21} key="h" />, tt('Done', 'Terminés')], ['/me', <Users size={21} key="m" />, tt('Me', 'Moi')]];
  return <nav className="ios-tabs">{items.map(([to, icon, label]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}>{icon}<span>{label}</span></NavLink>)}</nav>;
}
