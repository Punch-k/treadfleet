// Getting started checklist (on the dashboard) and the help centre: how a job flows, what each module does, FAQ.
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, X, Phone, Mic, ClipboardCheck, Send, CircleDollarSign, Inbox, Building2, Smartphone, FileText } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { Card, PageHeader } from './kit';

export function useSteps() {
  const { tt } = useT(); const s = useStore(x => x);
  return [
    { id: 'company', done: !!s.company?.gstNumber || !!s.company?.address, label: tt('Add your tax numbers and address', 'Ajoutez vos numéros de taxe et adresse'), to: '/settings' },
    { id: 'prices', done: s.prices.length >= 5, label: tt('Load your price list (or keep the starter list)', 'Chargez votre liste de prix (ou gardez celle de départ)'), to: '/prices' },
    { id: 'fleet', done: s.fleets.length > 0, label: tt('Add your first fleet customer and its PO rule', 'Ajoutez votre premier client flotte et sa règle de BC'), to: '/fleets' },
    { id: 'tech', done: s.techs.length > 0, label: tt('Add your technicians and trucks', 'Ajoutez vos techniciens et camions'), to: '/team' },
    { id: 'job', done: s.jobs.length > 0, label: tt('Create a job and dispatch it', 'Créez un travail et répartissez-le'), to: '/dispatch' },
    { id: 'voice', done: s.jobs.some(j => j.transcript), label: tt('Record a voice note in the Tech app', 'Enregistrez une note vocale dans l’appli tech'), to: '/help#tech' },
    { id: 'approve', done: s.jobs.some(j => j.invoiceNo), label: tt('Approve your first invoice', 'Approuvez votre première facture'), to: '/invoices' },
    { id: 'portal', done: s.onboarding.seen.includes('portal'), label: tt('Preview what your fleet sees (Fleet portal)', 'Voyez ce que voit votre flotte (portail)'), to: '/help#portal' },
  ];
}

export function GettingStarted() {
  const { tt } = useT(); const steps = useSteps(); const dismissed = useStore(s => s.onboarding.dismissed);
  const n = steps.filter(x => x.done).length;
  if (dismissed || n === steps.length) return null;
  return (
    <Card className="gs" title={tt(`Getting started · ${n} of ${steps.length}`, `Pour commencer · ${n} sur ${steps.length}`)} actions={<button className="icon-btn" aria-label={tt('Hide', 'Masquer')} onClick={() => actions.dismissOnboarding()}><X size={16} /></button>}>
      <div className="gs-bar"><i style={{ width: `${(n / steps.length) * 100}%` }} /></div>
      <ol className="gs-list">{steps.map(x => <li key={x.id} className={x.done ? 'done' : ''}>{x.done ? <CheckCircle2 size={17} /> : <Circle size={17} />}<Link to={x.to}>{x.label}</Link></li>)}</ol>
    </Card>
  );
}

export function HelpPage() {
  const { tt } = useT(); const steps = useSteps();
  const flow = [
    { i: <Phone size={18} />, t: tt('Call comes in', 'Un appel arrive'), d: tt('SMS, email, WhatsApp, voicemail or the fleet portal land in Inbox. One click turns a request into a job with fleet, unit, PO and location filled.', 'Texto, courriel, WhatsApp, message vocal ou portail arrivent dans la boîte. Un clic crée le travail.') },
    { i: <Inbox size={18} />, t: tt('Dispatch', 'Répartition'), d: tt('The board shows the queue, each technician’s day and a map. TreadFleet suggests the nearest free technician.', 'Le tableau montre la file, la journée de chaque technicien et une carte. Le plus proche est suggéré.') },
    { i: <Mic size={18} />, t: tt('Technician talks', 'Le technicien parle'), d: tt('At the truck, the technician records one voice note. It becomes priced invoice lines, a torque record per wheel and tread readings. Works with no signal.', 'Au camion, une note vocale devient lignes de facture, registre de couple et lectures d’usure. Fonctionne sans réseau.') },
    { i: <ClipboardCheck size={18} />, t: tt('Office approves', 'Le bureau approuve'), d: tt('Each invoice shows exactly which words each line came from. It cannot be approved until unit, PO and torque are in place.', 'Chaque ligne montre les mots d’origine. Impossible d’approuver sans unité, BC et couple.') },
    { i: <Send size={18} />, t: tt('Fleet gets it', 'La flotte la reçoit'), d: tt('The invoice, work order, torque record, photos and signature go to the fleet and into its portal.', 'Facture, bon de travail, couple, photos et signature vont à la flotte et dans son portail.') },
    { i: <CircleDollarSign size={18} />, t: tt('Get paid', 'Être payé'), d: tt('Track due and overdue invoices, record payments and export to QuickBooks.', 'Suivez les échéances, inscrivez les paiements, exportez vers QuickBooks.') },
  ];
  const modules: Array<[string, string, string]> = [
    ['/', tt('Dashboard', 'Tableau de bord'), tt('Today at a glance: open jobs, road calls, approvals, money and alerts.', 'La journée en un coup d’œil.')],
    ['/value', tt('Value', 'Valeur'), tt('Hours saved, billing leakage avoided and cash sooner, from your records.', 'Heures économisées, pertes évitées, encaissement plus rapide.')],
    ['/map', tt('Live map', 'Carte en direct'), tt('Every unit of every fleet on a street map: filter by company and status, geofence alerts, one-click road call to the nearest technician.', 'Toutes les unités sur une carte : filtre par entreprise et état, alertes de zones, dépannage en un clic.')],
    ['/dispatch', tt('Dispatch', 'Répartition'), tt('Assign jobs to technicians on a timeline and map.', 'Assignez les travaux sur une ligne de temps et une carte.')],
    ['/maintenance', tt('Maintenance', 'Entretien'), tt('PM due by km, engine hours or days; driver inspection defects become work orders; shop bays.', 'PM par km, heures ou jours; défauts d’inspection en bons de travail; baies.')],
    ['/assets', tt('Assets', 'Actifs'), tt('Registration, warranty, depreciation, disposal and documents per unit.', 'Immatriculation, garantie, amortissement, documents.')],
    ['/drivers', tt('Drivers & safety', 'Chauffeurs et sécurité'), tt('Safety scores, licences, incidents and claims.', 'Scores, permis, incidents et réclamations.')],
    ['/fuel', tt('Fuel & costs', 'Carburant et coûts'), tt('Fuel-card transactions, fraud flags, L/100 km, cost per km, IFTA summary.', 'Transactions, fraude, L/100 km, coût/km, IFTA.')],
    ['/fleet-analytics', tt('Fleet analytics', 'Analyse de flotte'), tt('Utilization, downtime, maintenance spend, compliance audit.', 'Utilisation, immobilisation, dépenses, conformité.')],
    ['/purchasing', tt('Purchasing', 'Achats'), tt('Vendors, price comparison, automatic purchase orders for low stock.', 'Fournisseurs, comparaison, commandes automatiques.')],
    ['/integrations', tt('Integrations', 'Intégrations'), tt('Telematics (GPS, ELD, engine codes, dashcams), fuel cards, accounting, SMS, booking, documents.', 'Télématique, cartes carburant, comptabilité, SMS, réservation, documents.')],
    ['/inbox', tt('Inbox', 'Boîte de réception'), tt('Every service request in one list.', 'Toutes les demandes dans une liste.')],
    ['/jobs', tt('Jobs', 'Travaux'), tt('Every work order with lines, tires, torque, photos and history.', 'Chaque bon de travail avec lignes, pneus, couple, photos.')],
    ['/quotes', tt('Quotes', 'Devis'), tt('Price work first; fleets approve online; approved quotes become jobs.', 'Chiffrez d’abord; la flotte approuve en ligne.')],
    ['/fleets', tt('Fleets', 'Flottes'), tt('Customers, contacts, PO rules, spend and balance.', 'Clients, contacts, règles de BC, dépenses et solde.')],
    ['/units', tt('Units & tires', 'Unités et pneus'), tt('Every truck and trailer with tires by position and replace-by forecasts.', 'Chaque unité avec pneus par position et prévisions.')],
    ['/invoices', tt('Invoices', 'Factures'), tt('Approve, send, collect, export.', 'Approuver, envoyer, encaisser, exporter.')],
    ['/inventory', tt('Inventory', 'Inventaire'), tt('Stock in the shop and on each truck; casings at the retreader.', 'Stock à l’atelier et sur chaque camion; carcasses.')],
    ['/reports', tt('Reports', 'Rapports'), tt('Revenue, technicians, tire usage, torque compliance; all export to CSV.', 'Revenus, techniciens, pneus, conformité; export CSV.')],
    ['/compliance', tt('Safety & rules', 'Sécurité et règles'), tt('Re-torque tracker and alert rules you can switch on or off.', 'Suivi des resserrages et règles d’alerte.')],
  ];
  const faq: Array<[string, string]> = [
    [tt('Is my data safe?', 'Mes données sont-elles protégées ?'), tt('In the hosted version each company’s records are walled off by row-level security in a Canadian database. This demo keeps everything in your browser only.', 'En version hébergée, les données de chaque entreprise sont isolées dans une base canadienne. Cette démo garde tout dans votre navigateur.')],
    [tt('Does the AI change prices or torque?', 'L’IA change-t-elle les prix ou le couple ?'), tt('No. Prices only come from your price list, torque is stored exactly as spoken and confirmed by the technician, and nothing is sent until you approve it.', 'Non. Les prix viennent de votre liste, le couple est conservé tel quel et confirmé, et rien n’est envoyé sans votre approbation.')],
    [tt('What if there is no signal?', 'Et sans réseau ?'), tt('The tech app saves the recording every few seconds on the phone and syncs when signal returns.', 'L’appli enregistre sur le téléphone toutes les quelques secondes et synchronise au retour du réseau.')],
    [tt('Can fleets log in?', 'Les flottes peuvent-elles se connecter ?'), tt('Yes. Each fleet gets a portal with its units, tires, approvals, requests and invoices. Use the view switch at the top to preview it.', 'Oui. Chaque flotte a un portail. Utilisez le sélecteur en haut pour le voir.')],
    [tt('Does it work in French?', 'Fonctionne-t-il en français ?'), tt('Yes: screens, invoices and voice notes, with GST/QST for Quebec.', 'Oui : écrans, factures et notes vocales, avec TPS/TVQ au Québec.')],
    [tt('How do I bring my numbers into QuickBooks?', 'Comment transférer vers QuickBooks ?'), tt('Invoices → Export for QuickBooks downloads a CSV in the QuickBooks Online import format.', 'Factures → Exporter pour QuickBooks télécharge un CSV au format d’import.')],
  ];
  return (
    <>
      <PageHeader title={tt('Help and getting started', 'Aide et démarrage')} sub={tt('Everything a new user needs: set-up steps, how a job flows, and what each screen does.', 'Tout ce qu’il faut : étapes, déroulement d’un travail, rôle de chaque écran.')} />
      <div className="grid-dash2">
        <Card title={tt('Set-up checklist', 'Liste de démarrage')}><ol className="gs-list">{steps.map(x => <li key={x.id} className={x.done ? 'done' : ''}>{x.done ? <CheckCircle2 size={17} /> : <Circle size={17} />}<Link to={x.to}>{x.label}</Link></li>)}</ol></Card>
        <Card title={tt('Three views, one system', 'Trois vues, un système')}>
          <ul className="list">
            <li><div><b className="row tight"><Building2 size={16} />{tt('Office', 'Bureau')}</b><div className="muted small">{tt('Owner and dispatcher: everything on the left menu.', 'Propriétaire et répartiteur : tout le menu.')}</div></div></li>
            <li id="tech"><div><b className="row tight"><Smartphone size={16} />{tt('Tech app', 'Appli tech')}</b><div className="muted small">{tt('Technicians on their phone: their jobs, voice note, torque, photos, signature. Switch at the top right.', 'Les techniciens sur leur téléphone. Basculez en haut à droite.')}</div></div><button className="btn sm" onClick={() => actions.setRole('tech')}>{tt('Open', 'Ouvrir')}</button></li>
            <li id="portal"><div><b className="row tight"><FileText size={16} />{tt('Fleet portal', 'Portail flotte')}</b><div className="muted small">{tt('Your fleet customers: units, tires, approvals, requests, invoices.', 'Vos clients flotte : unités, pneus, approbations, demandes, factures.')}</div></div><button className="btn sm" onClick={() => { actions.markSeen('portal'); actions.setRole('fleet'); }}>{tt('Preview', 'Aperçu')}</button></li>
          </ul>
        </Card>
      </div>
      <Card title={tt('How a job flows', 'Déroulement d’un travail')}>
        <ol className="flow">{flow.map((f, k) => <li key={k}><span className="flow-i">{f.i}</span><b>{k + 1}. {f.t}</b><p>{f.d}</p></li>)}</ol>
      </Card>
      <Card title={tt('What each screen is for', 'À quoi sert chaque écran')} pad={false}>
        <table className="t"><tbody>{modules.map(([to, t, d]) => <tr key={to}><td style={{ width: 200 }}><Link to={to}><b>{t}</b></Link></td><td className="wrap">{d}</td></tr>)}</tbody></table>
      </Card>
      <Card title={tt('Questions', 'Questions')}>
        <div className="faq">{faq.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
        <p className="muted small">{tt('Keyboard: Ctrl+K searches anything (job number, unit, PO, invoice, fleet).', 'Clavier : Ctrl+K cherche tout (travail, unité, BC, facture, flotte).')}</p>
      </Card>
    </>
  );
}
