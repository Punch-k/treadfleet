import { PeopleAccess } from './People';
import { PaymentsCard, QuickBooksCard } from './Payments';
import { AppHealthCard, TextsCard } from './Texts';
import { HOSTED } from '../backend/supabase';
import { useRef, useState } from 'react';
import { Plus, Upload, Phone } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT, useStatus } from '../i18n';
import { PROVINCES, DEFAULT_TAX, formatRate, type Province } from '../domain/tax';
import { uid } from '../domain/lines';
import { parsePriceCsv } from '../domain/priceCsv';
import { money } from '../data/selectors';
import type { PriceItem } from '../domain/types';
import type { Technician } from '../domain/fleet';
import { Card, PageHeader, Pill, SearchBox, Drawer, Avatar, Tabs } from './kit';

export function TeamPage() {
  const { tt } = useT(); const st = useStatus(); const s = useStore(x => x);
  const [edit, setEdit] = useState<Technician | null>(null);
  const today = (name: string) => s.jobs.filter(j => j.techName === name && !['sent', 'closed'].includes(j.status)).length;
  return (
    <>
      <PageHeader title={tt('Team', 'Équipe')} sub={tt('Technicians, their trucks and skills. Each one signs in to the tech app on their phone.', "Techniciens, camions et compétences. Chacun se connecte à l'appli sur son téléphone.")} actions={<button className="btn primary" onClick={() => setEdit({ id: uid('t'), name: '', phone: '', truck: '', color: '#2f6fd6', skills: ['road_call'], status: 'available', lat: 43.6, lng: -79.65, shiftStart: '07:00', shiftEnd: '17:00' })}><Plus size={16} />{tt('Add technician', 'Ajouter un technicien')}</button>} />
      {HOSTED && <PeopleAccess />}
      <div className="team">{s.techs.map(t => (
        <Card key={t.id}>
          <div className="row"><Avatar name={t.name} color={t.color} size={44} /><div className="grow"><b style={{ fontSize: 16 }}>{t.name}</b><div className="muted small">{t.truck} · {t.shiftStart}–{t.shiftEnd}</div></div><Pill k={t.status} /></div>
          <div className="chips">{t.skills.map(k => <span key={k} className="chip">{st(k === 'otr' ? 'OTR' : k)}</span>)}</div>
          <div className="row" style={{ justifyContent: 'space-between' }}><span className="muted small">{today(t.name)} {tt('open jobs', 'travaux ouverts')}</span><div className="row tight"><a className="btn sm ghost" href={`tel:${t.phone}`}><Phone size={14} />{t.phone}</a><button className="btn sm" onClick={() => setEdit(t)}>{tt('Edit', 'Modifier')}</button></div></div>
        </Card>))}</div>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={tt('Technician', 'Technicien')}>
        {edit && <form className="stack" onSubmit={e => { e.preventDefault(); if (edit.name.trim()) { actions.upsertTech(edit); setEdit(null); } }}>
          <label className="f">{tt('Name', 'Nom')}<input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} required /></label>
          <div className="grid2"><label className="f">{tt('Phone', 'Téléphone')}<input value={edit.phone} onChange={e => setEdit({ ...edit, phone: e.target.value })} /></label><label className="f">{tt('Truck', 'Camion')}<input value={edit.truck} onChange={e => setEdit({ ...edit, truck: e.target.value })} /></label>
            <label className="f">{tt('Shift start', 'Début du quart')}<input type="time" value={edit.shiftStart} onChange={e => setEdit({ ...edit, shiftStart: e.target.value })} /></label><label className="f">{tt('Shift end', 'Fin du quart')}<input type="time" value={edit.shiftEnd} onChange={e => setEdit({ ...edit, shiftEnd: e.target.value })} /></label>
            <label className="f">{tt('Status', 'Statut')}<select value={edit.status} onChange={e => setEdit({ ...edit, status: e.target.value as Technician['status'] })}>{(['available', 'on_job', 'driving', 'off'] as const).map(x => <option key={x} value={x}>{st(x)}</option>)}</select></label><label className="f">{tt('Colour', 'Couleur')}<input type="color" value={edit.color} onChange={e => setEdit({ ...edit, color: e.target.value })} style={{ height: 42 }} /></label></div>
          <fieldset className="chips-edit"><legend>{tt('Skills', 'Compétences')}</legend>{(['road_call', 'yard_check', 'otr', 'retread', 'alignment'] as const).map(k => <label key={k} className="chk"><input type="checkbox" checked={edit.skills.includes(k)} onChange={e => setEdit({ ...edit, skills: e.target.checked ? [...edit.skills, k] : edit.skills.filter(x => x !== k) })} />{k === 'otr' ? 'OTR' : st(k) === k ? k : st(k)}</label>)}</fieldset>
          <button className="btn primary" type="submit">{tt('Save', 'Enregistrer')}</button>
        </form>}
      </Drawer>
    </>
  );
}

export function PricesPage() {
  const { tt, lang } = useT(); const st = useStatus(); const s = useStore(x => x);
  const [q, setQ] = useState(''); const [kind, setKind] = useState<'all' | PriceItem['kind']>('all'); const [p, setP] = useState<PriceItem | null>(null); const [msg, setMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const list = s.prices.filter(x => (kind === 'all' || x.kind === kind) && (!q || `${x.code} ${x.description} ${x.size} ${x.aliases.join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <>
      <PageHeader title={tt('Price list', 'Liste de prix')} sub={tt('The only source of prices on invoices. "Words techs use" help the voice reader match what they say.', 'La seule source des prix sur les factures. Les « mots des techniciens » aident le lecteur vocal à reconnaître ce qu’ils disent.')}
        actions={<><button className="btn" onClick={() => file.current?.click()}><Upload size={16} />{tt('Import CSV', 'Importer un CSV')}</button><input ref={file} type="file" accept=".csv,text/csv" hidden onChange={async e => { const f = e.target.files?.[0]; if (!f) return; const r = parsePriceCsv(await f.text()); actions.addPrices(r.items); setMsg(tt(`Imported ${r.items.length} items`, `${r.items.length} articles importés`) + (r.errors.length ? ` · ${r.errors.length} ✗` : '')); e.target.value = ''; }} />
          <button className="btn primary" onClick={() => setP({ id: uid('p'), kind: 'tire', code: '', description: '', unit: 'each', priceCents: 0, aliases: [], taxable: true })}><Plus size={16} />{tt('Add item', 'Ajouter un article')}</button></>} />
      {msg && <p className="pill green">{msg}</p>}
      <Tabs value={kind} onChange={setKind} items={[['all', tt('All', 'Tous'), s.prices.length], ...(['tire', 'labour', 'service', 'fee', 'credit'] as const).map(k => [k, st(k), s.prices.filter(x => x.kind === k).length] as [PriceItem['kind'], string, number])]} />
      <div className="filters"><SearchBox value={q} onChange={setQ} placeholder={tt('Code, description, size', 'Code, description, dimension')} /></div>
      <Card pad={false}><div className="tscroll" tabIndex={0}><table className="t">
        <thead><tr><th>{tt('Code', 'Code')}</th><th>{tt('Description', 'Description')}</th><th>{tt('Size', 'Dimension')}</th><th className="num">{tt('Price', 'Prix')}</th><th>{tt('Words techs use', 'Mots des techniciens')}</th></tr></thead>
        <tbody>{list.map(x => <tr key={x.id} className="click" onClick={() => setP(x)}><td className="mono small">{x.code}</td><td><b>{x.description}</b><div className="muted small">{st(x.kind)}</div></td><td>{x.size}</td><td className="num">{x.kind === 'credit' ? '−' : ''}{money(x.priceCents, lang, 2)}{x.unit !== 'each' ? <span className="muted small"> / {x.unit === 'hour' ? 'h' : tt('job', 'travail')}</span> : null}</td><td className="muted small">{x.aliases.join(', ')}</td></tr>)}</tbody>
      </table></div></Card>
      <p className="muted small">{tt('CSV columns: code, kind (tire, labour, service, fee, credit), description, size, unit (each, hour, job), price in dollars, words techs use separated by |', 'Colonnes CSV : code, type (tire, labour, service, fee, credit), description, dimension, unité (each, hour, job), prix en dollars, mots des techniciens séparés par |')}</p>
      <Drawer open={!!p} onClose={() => setP(null)} title={tt('Price item', 'Article')}>
        {p && <form className="stack" onSubmit={e => { e.preventDefault(); if (p.code && p.description) { actions.upsertPrice(p); setP(null); } }}>
          <div className="grid2">
            <label className="f">{tt('Code', 'Code')}<input value={p.code} onChange={e => setP({ ...p, code: e.target.value })} required /></label>
            <label className="f">{tt('Kind', 'Type')}<select value={p.kind} onChange={e => setP({ ...p, kind: e.target.value as PriceItem['kind'] })}>{(['tire', 'labour', 'service', 'fee', 'credit'] as const).map(k => <option key={k} value={k}>{st(k)}</option>)}</select></label>
          </div>
          <label className="f">{tt('Description', 'Description')}<input value={p.description} onChange={e => setP({ ...p, description: e.target.value })} required /></label>
          <div className="grid2">
            <label className="f">{tt('Size', 'Dimension')}<input value={p.size ?? ''} onChange={e => setP({ ...p, size: e.target.value || undefined })} placeholder="11R22.5" /></label>
            <label className="f">{tt('Unit', 'Unité')}<select value={p.unit} onChange={e => setP({ ...p, unit: e.target.value as PriceItem['unit'] })}><option value="each">{tt('each', 'chaque')}</option><option value="hour">{tt('hour', 'heure')}</option><option value="job">{tt('job', 'travail')}</option></select></label>
            <label className="f">{tt('Price (CAD)', 'Prix ($ CA)')}<input type="number" step="0.01" min={0} value={(p.priceCents / 100).toFixed(2)} onChange={e => setP({ ...p, priceCents: Math.round(+e.target.value * 100) })} /></label>
            <label className="chk" style={{ alignSelf: 'end' }}><input type="checkbox" checked={p.taxable} onChange={e => setP({ ...p, taxable: e.target.checked })} />{tt('Taxable', 'Taxable')}</label>
          </div>
          <label className="f">{tt('Words techs use (comma separated)', 'Mots des techniciens (séparés par des virgules)')}<input value={p.aliases.join(', ')} onChange={e => setP({ ...p, aliases: e.target.value.split(',').map(a => a.trim()).filter(Boolean) })} /></label>
          <div className="row"><button className="btn primary" type="submit">{tt('Save', 'Enregistrer')}</button>{s.prices.some(x => x.id === p.id) && <button className="btn ghost" type="button" style={{ color: 'var(--red)' }} onClick={() => { actions.deletePrice(p.id); setP(null); }}>{tt('Delete', 'Supprimer')}</button>}</div>
        </form>}
      </Drawer>
    </>
  );
}

export function SettingsPage() {
  const { tt } = useT(); const c = useStore(s => s.company);
  const [sure, setSure] = useState(false);
  if (!c) return null;
  const up = (p: Partial<typeof c>) => actions.saveCompany({ ...c, ...p });
  return (
    <>
      <PageHeader title={tt('Settings', 'Paramètres')} />
      <div className="grid-2">
        {HOSTED && <PaymentsCard />}
        {HOSTED && <QuickBooksCard />}
        {HOSTED && <TextsCard />}
        {HOSTED && <AppHealthCard />}
        <Card title={tt('Company', 'Entreprise')}>
          <div className="grid2">
            <label className="f">{tt('Company name', "Nom de l'entreprise")}<input value={c.name} onChange={e => up({ name: e.target.value })} /></label>
            <label className="f">{tt('Province', 'Province')}<select value={c.province} onChange={e => up({ province: e.target.value as Province })}>{PROVINCES.map(p => <option key={p}>{p}</option>)}</select></label>
            <label className="f">{tt('GST/HST number', 'Numéro de TPS/TVH')}<input value={c.gstNumber ?? ''} onChange={e => up({ gstNumber: e.target.value })} /></label>
            <label className="f">{tt('QST number (Quebec)', 'Numéro de TVQ (Québec)')}<input value={c.qstNumber ?? ''} onChange={e => up({ qstNumber: e.target.value })} /></label>
            <label className="f">{tt('Phone', 'Téléphone')}<input value={c.phone ?? ''} onChange={e => up({ phone: e.target.value })} /></label>
            <label className="f">{tt('Email', 'Courriel')}<input value={c.email ?? ''} onChange={e => up({ email: e.target.value })} /></label>
            <label className="f" style={{ gridColumn: '1 / -1' }}>{tt('Address', 'Adresse')}<input value={c.address ?? ''} onChange={e => up({ address: e.target.value })} /></label>
          </div>
        </Card>
        <div className="col">
          <Card title={tt('Invoicing', 'Facturation')}>
            <div className="grid2">
              <label className="f">{tt('Invoice prefix', 'Préfixe de facture')}<input value={c.invoicePrefix} onChange={e => up({ invoicePrefix: e.target.value })} /></label>
              <label className="f">{tt('Next invoice number', 'Prochain numéro')}<input type="number" value={c.nextInvoiceNo} onChange={e => up({ nextInvoiceNo: Math.max(1, +e.target.value || 1) })} /></label>
              <label className="f">{tt('Re-torque reminder (km)', 'Rappel de resserrage (km)')}<input type="number" min={10} value={c.retorqueKm ?? 80} onChange={e => up({ retorqueKm: Math.max(10, +e.target.value || 80) })} /></label>
              <label className="check" style={{ gridColumn: '1 / -1' }}><input type="checkbox" checked={c.techSendsInvoice !== false} onChange={e => up({ techSendsInvoice: e.target.checked })} />{tt('Technicians send the invoice from the truck (to the customer and the office at once)', 'Les techniciens envoient la facture du camion (au client et au bureau en même temps)')}</label>
              <label className="f">{tt('Tax in', 'Taxe en')} {c.province}<input disabled value={DEFAULT_TAX[c.province].map(t => `${t.code} ${formatRate(t.rate)}`).join(' + ')} /></label>
            </div>
            <p className="muted small">{tt('Default rates as of November 2026; confirm with your accountant.', 'Taux par défaut de novembre 2026; confirmez avec votre comptable.')}</p>
          </Card>
          <Card title={tt('Connections', 'Connexions')}>
            <div className="conn"><span><b>QuickBooks Online</b><span className="muted small block">{tt('CSV export today; direct sync in the pilot release.', 'Export CSV aujourd’hui; synchronisation directe dans la version pilote.')}</span></span><Pill tone="grey">{tt('Planned', 'Prévu')}</Pill></div>
            <div className="conn"><span><b>{tt('SMS to drivers', 'Textos aux chauffeurs')}</b><span className="muted small block">{tt('Re-torque reminders and job updates.', 'Rappels de resserrage et mises à jour.')}</span></span><Pill tone={HOSTED ? 'green' : 'grey'}>{HOSTED ? tt('Available', 'Disponible') : tt('Hosted plan', 'Version hébergée')}</Pill></div>
            <div className="conn"><span><b>{tt('AI voice reader', 'Lecteur vocal IA')}</b><span className="muted small block">{tt('Built-in reader in demo; AI reader when hosted.', 'Lecteur intégré en démo; lecteur IA une fois hébergé.')}</span></span><Pill tone="amber">{tt('Demo', 'Démo')}</Pill></div>
          </Card>
          {!HOSTED && <Card title={tt('Demo data', 'Données démo')}>
            <div className="row"><button className="btn" onClick={() => actions.loadDemo()}>{tt('Reload sample shop', "Recharger l'atelier exemple")}</button>
              <button className="btn ghost" style={{ color: 'var(--red)' }} onClick={() => { if (sure) { actions.reset(); setSure(false); } else setSure(true); }}>{sure ? tt('Click again to erase everything in this browser', 'Cliquez encore pour tout effacer') : tt('Start empty', 'Partir de zéro')}</button></div>
          </Card>}
        </div>
      </div>
    </>
  );
}
