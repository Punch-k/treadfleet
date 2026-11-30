// First run: explore the sample shop, or set up your own company in four short steps.
import { useState } from 'react';
import { Check, ArrowRight, ArrowLeft, Building2, Tag, Truck, Users, PlayCircle } from 'lucide-react';
import { actions } from '../store';
import { useT } from '../i18n';
import { PROVINCES, type Province } from '../domain/tax';
import { uid } from '../domain/lines';
import { buildDemo } from '../data/seed';
import { parsePriceCsv } from '../domain/priceCsv';
import { Logo, RoleLang } from './Layout';

export function Setup() {
  const { tt, lang } = useT();
  const [step, setStep] = useState(0);
  const [co, setCo] = useState({ name: '', province: 'ON' as Province, phone: '', address: '', email: '', gst: '', qst: '', prefix: 'INV-', next: 1001, retorqueKm: 80 });
  const [starter, setStarter] = useState(true); const [csv, setCsv] = useState('');
  const [fleet, setFleet] = useState({ name: '', apEmail: '', phone: '', poRequired: true, notes: '' });
  const [techs, setTechs] = useState([{ name: '', phone: '', truck: 'Truck 1' }, { name: '', phone: '', truck: 'Truck 2' }]);
  const parsed = parsePriceCsv(csv); const imported = parsed.items;
  const finish = () => {
    actions.saveCompany({ id: uid('c'), name: co.name.trim(), province: co.province, phone: co.phone || undefined, address: co.address || undefined, email: co.email || undefined, gstNumber: co.gst || undefined, qstNumber: co.qst || undefined, invoicePrefix: co.prefix || 'INV-', nextInvoiceNo: co.next, defaultLang: lang, retorqueKm: co.retorqueKm });
    actions.addPrices([...(starter ? buildDemo().prices.map(p => ({ ...p, id: uid('p') })) : []), ...imported]);
    if (fleet.name.trim()) actions.upsertFleet({ id: uid('f'), name: fleet.name.trim(), apEmail: fleet.apEmail || undefined, phone: fleet.phone || undefined, poRequired: fleet.poRequired, notes: fleet.notes || undefined });
    const colors = ['#2457c5', '#1f8a4c', '#c4540f', '#7a4fd6'];
    techs.filter(t => t.name.trim()).forEach((t, i) => actions.upsertTech({ id: uid('t'), name: t.name.trim(), phone: t.phone, truck: t.truck || 'Shop', color: colors[i % 4], skills: ['road_call', 'yard_check'], status: 'available', lat: 43.6, lng: -79.6, shiftStart: '07:00', shiftEnd: '17:00' }));
  };
  const steps = [
    { i: <Building2 size={16} />, t: tt('Company', 'Entreprise') }, { i: <Tag size={16} />, t: tt('Prices', 'Prix') },
    { i: <Truck size={16} />, t: tt('First fleet', 'Première flotte') }, { i: <Users size={16} />, t: tt('Technicians', 'Techniciens') },
  ];
  return (
    <div className="setup">
      <div className="setup-card">
        <div className="row spread" style={{ marginBottom: 22 }}><span className="brand-dark"><Logo />TreadFleet</span><RoleLang /></div>
        {step === 0 && <>
          <h1>{tt('Welcome to TreadFleet', 'Bienvenue dans TreadFleet')}</h1>
          <p className="muted">{tt('Field-service software for commercial tire shops: dispatch, voice-to-invoice for technicians, torque records and a portal for your fleet customers.', 'Logiciel de service pour ateliers de pneus commerciaux : répartition, voix-à-facture, registres de couple et portail pour vos flottes.')}</p>
          <div className="choice">
            <button className="choice-card" onClick={() => actions.loadDemo()}><PlayCircle size={26} /><b>{tt('Explore a sample shop', 'Explorer un atelier exemple')}</b><span>{tt('6 fleets, 4 technicians, 12 weeks of jobs. Nothing to type. Best way to see the value in 5 minutes.', '6 flottes, 4 techniciens, 12 semaines de travaux. Rien à saisir.')}</span></button>
            <button className="choice-card" onClick={() => setStep(1)}><Building2 size={26} /><b>{tt('Set up my shop', 'Configurer mon atelier')}</b><span>{tt('Four short steps: company, prices, first fleet, technicians. About 5 minutes.', 'Quatre étapes courtes : entreprise, prix, flotte, techniciens. Environ 5 minutes.')}</span></button>
          </div>
          <p className="muted small">{tt('This demo keeps all data in this browser only.', 'Cette démo garde toutes les données dans ce navigateur seulement.')}</p>
        </>}
        {step > 0 && <ol className="wiz-steps">{steps.map((s, k) => <li key={k} className={k + 1 === step ? 'on' : k + 1 < step ? 'done' : ''}>{k + 1 < step ? <Check size={14} /> : s.i}{s.t}</li>)}</ol>}
        {step === 1 && <form className="stack" onSubmit={e => { e.preventDefault(); setStep(2); }}>
          <h2>{tt('Your company', 'Votre entreprise')}</h2>
          <div className="grid2">
            <label className="f">{tt('Company name', "Nom de l'entreprise")} *<input required autoFocus value={co.name} onChange={e => setCo({ ...co, name: e.target.value })} /></label>
            <label className="f">{tt('Province (sets taxes)', 'Province (taxes)')}<select value={co.province} onChange={e => setCo({ ...co, province: e.target.value as Province })}>{PROVINCES.map(p => <option key={p}>{p}</option>)}</select></label>
            <label className="f">{tt('Phone', 'Téléphone')}<input value={co.phone} onChange={e => setCo({ ...co, phone: e.target.value })} /></label>
            <label className="f">{tt('Email for invoices', 'Courriel des factures')}<input type="email" value={co.email} onChange={e => setCo({ ...co, email: e.target.value })} /></label>
          </div>
          <label className="f">{tt('Address', 'Adresse')}<input value={co.address} onChange={e => setCo({ ...co, address: e.target.value })} /></label>
          <div className="grid2">
            <label className="f">{tt('GST/HST number', 'N° TPS/TVH')}<input value={co.gst} onChange={e => setCo({ ...co, gst: e.target.value })} placeholder="123456789 RT0001" /></label>
            {co.province === 'QC' ? <label className="f">{tt('QST number', 'N° TVQ')}<input value={co.qst} onChange={e => setCo({ ...co, qst: e.target.value })} /></label> : <span />}
            <label className="f">{tt('Invoice prefix', 'Préfixe de facture')}<input value={co.prefix} onChange={e => setCo({ ...co, prefix: e.target.value })} /></label>
            <label className="f">{tt('Next invoice number', 'Prochain numéro')}<input type="number" min={1} value={co.next} onChange={e => setCo({ ...co, next: Math.max(1, +e.target.value || 1) })} /></label>
          </div>
          <Nav back={() => setStep(0)} />
        </form>}
        {step === 2 && <div className="stack">
          <h2>{tt('Your prices', 'Vos prix')}</h2>
          <p className="muted small">{tt('Invoices are priced only from this list, so it must match what you charge. You can edit every item later under Price list.', 'Les factures sont tarifées uniquement selon cette liste. Modifiable plus tard.')}</p>
          <label className="check"><input type="checkbox" checked={starter} onChange={e => setStarter(e.target.checked)} />{tt('Start with the 17-item starter list (common tire sizes, road call, labour, disposal, casing credits)', 'Commencer avec la liste de départ de 17 articles')}</label>
          <label className="f">{tt('Or paste your own: code, kind, description, size, unit, price', 'Ou collez la vôtre : code, type, description, dimension, unité, prix')}<textarea rows={5} value={csv} onChange={e => setCsv(e.target.value)} placeholder={'DR-11225,tire,11R22.5 16-ply drive,11R22.5,each,589.00\nRC,service,Road call,,job,95\nLAB,labour,Labour,,hour,126'} /></label>
          {csv && <p className="small">{tt(`${imported.length} items read`, `${imported.length} articles lus`)}{parsed.errors.length ? ` · ${parsed.errors.length} ${tt('rows skipped', 'lignes ignorées')}: ${parsed.errors[0]}` : ''}</p>}
          <Nav back={() => setStep(1)} next={() => setStep(3)} disabled={!starter && !imported.length} />
        </div>}
        {step === 3 && <div className="stack">
          <h2>{tt('Your first fleet customer', 'Votre premier client flotte')}</h2>
          <div className="grid2">
            <label className="f">{tt('Fleet name', 'Nom de la flotte')}<input value={fleet.name} onChange={e => setFleet({ ...fleet, name: e.target.value })} /></label>
            <label className="f">{tt('Accounts payable email', 'Courriel des comptes fournisseurs')}<input type="email" value={fleet.apEmail} onChange={e => setFleet({ ...fleet, apEmail: e.target.value })} /></label>
            <label className="f">{tt('Dispatch phone', 'Téléphone de répartition')}<input value={fleet.phone} onChange={e => setFleet({ ...fleet, phone: e.target.value })} /></label>
            <label className="f">{tt('Billing notes (e.g. Net 30, PO format)', 'Notes (ex. Net 30, format BC)')}<input value={fleet.notes} onChange={e => setFleet({ ...fleet, notes: e.target.value })} /></label>
          </div>
          <label className="check"><input type="checkbox" checked={fleet.poRequired} onChange={e => setFleet({ ...fleet, poRequired: e.target.checked })} />{tt('This fleet requires a PO on every invoice', 'Cette flotte exige un BC sur chaque facture')}</label>
          <Nav back={() => setStep(2)} next={() => setStep(4)} nextLabel={fleet.name ? undefined : tt('Skip for now', 'Passer')} />
        </div>}
        {step === 4 && <div className="stack">
          <h2>{tt('Your technicians', 'Vos techniciens')}</h2>
          <p className="muted small">{tt('Each technician gets the phone app. Add more later under Team.', 'Chaque technicien reçoit l’appli. Ajoutez-en plus tard dans Équipe.')}</p>
          {techs.map((t, k) => <div key={k} className="grid3">
            <input placeholder={tt('Name', 'Nom')} value={t.name} onChange={e => setTechs(techs.map((x, i) => (i === k ? { ...x, name: e.target.value } : x)))} />
            <input placeholder={tt('Mobile', 'Cellulaire')} value={t.phone} onChange={e => setTechs(techs.map((x, i) => (i === k ? { ...x, phone: e.target.value } : x)))} />
            <input placeholder={tt('Service truck', 'Camion de service')} value={t.truck} onChange={e => setTechs(techs.map((x, i) => (i === k ? { ...x, truck: e.target.value } : x)))} />
          </div>)}
          <button className="btn sm ghost" onClick={() => setTechs([...techs, { name: '', phone: '', truck: `Truck ${techs.length + 1}` }])}>+ {tt('Another technician', 'Autre technicien')}</button>
          <Nav back={() => setStep(3)} next={finish} nextLabel={tt('Finish and open TreadFleet', 'Terminer et ouvrir TreadFleet')} />
        </div>}
      </div>
    </div>
  );
}

function Nav({ back, next, disabled, nextLabel }: { back: () => void; next?: () => void; disabled?: boolean; nextLabel?: string }) {
  const { tt } = useT();
  return <div className="row spread" style={{ marginTop: 8 }}><button type="button" className="btn ghost" onClick={back}><ArrowLeft size={16} />{tt('Back', 'Retour')}</button>
    <button type={next ? 'button' : 'submit'} className="btn primary" disabled={disabled} onClick={next}>{nextLabel ?? tt('Continue', 'Continuer')}<ArrowRight size={16} /></button></div>;
}
