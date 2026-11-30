// "What TreadFleet is worth to you": every number is computed from the shop's own records, and every assumption is shown and editable.
import { useMemo, useState } from 'react';
import { Clock, DollarSign, ShieldCheck, Recycle, Zap, FileCheck2, Info } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { jobSubtotal, money } from '../data/selectors';
import { totals } from '../domain/invoice';
import { Card, PageHeader, Tabs } from './kit';

export function useValue(days: number) {
  const s = useStore(x => x);
  return useMemo(() => {
    const since = Date.now() - days * 864e5;
    const jobs = s.jobs.filter(j => Date.parse(j.createdAt) >= since);
    const done = jobs.filter(j => j.completedAt || j.approvedAt);
    const invoiced = jobs.filter(j => j.approvedAt);
    const revenue = invoiced.reduce((a, j) => a + jobSubtotal(j), 0);
    const v = s.value;
    const adminHours = (done.length * v.paperMinPerJob) / 60;
    const adminDollars = Math.round(adminHours * v.officeRate * 100);
    const voiceLines = jobs.flatMap(j => j.lines.filter(l => l.evidence));
    const capturedFees = invoiced.flatMap(j => j.lines).filter(l => { const p = s.prices.find(x => x.id === l.priceItemId); return p && (p.kind === 'fee' || /after|surcharge|disposal|valve/i.test(p.description)); }).reduce((a, l) => a + Math.round(l.qty * l.unitPriceCents), 0);
    const leakage = Math.round(revenue * (v.missedLinePct / 100));
    const timed = s.jobs.filter(j => j.completedAt && j.sentAt);
    const hrsToInvoice = timed.length ? timed.reduce((a, j) => a + (Date.parse(j.sentAt!) - Date.parse(j.completedAt!)) / 36e5, 0) / timed.length : 0;
    const daysSooner = Math.max(0, v.paperDaysToInvoice - hrsToInvoice / 24);
    const cashSooner = Math.round((revenue / Math.max(1, days)) * daysSooner);
    const installs = jobs.flatMap(j => j.extracted?.wheels.filter(w => w.installedSize) ?? []).length;
    const torqueRecs = jobs.flatMap(j => j.torque);
    const confirmed = torqueRecs.filter(t => t.retorqueConfirmedAt).length;
    const casingCredits = s.casings.filter(c => c.creditedAt && Date.parse(c.creditedAt) >= since).reduce((a, c) => a + (c.creditCents ?? 0), 0);
    const quotesWon = s.quotes.filter(q => q.status === 'approved' && q.decidedAt && Date.parse(q.decidedAt) >= since).reduce((a, q) => a + totals(q).subtotalCents, 0);
    const total = adminDollars + leakage + casingCredits;
    return { jobs, done, invoiced, revenue, adminHours, adminDollars, voiceLines, capturedFees, leakage, hrsToInvoice, daysSooner, cashSooner, installs, torqueRecs, confirmed, casingCredits, quotesWon, total };
  }, [s, days]);
}

export function ValuePage() {
  const { tt, lang } = useT(); const v = useStore(s => s.value);
  const [range, setRange] = useState<'30' | '90' | '365'>('90');
  const days = +range; const x = useValue(days);
  const per = (n: number) => money(Math.round(n), lang);
  return (
    <>
      <PageHeader title={tt('Value', 'Valeur')} sub={tt('What TreadFleet returned to the business, from your own records. Assumptions are at the bottom; change them to match your shop.', 'Ce que TreadFleet a rapporté, selon vos propres données. Les hypothèses sont en bas; ajustez-les à votre atelier.')} />
      <Tabs value={range} onChange={setRange} items={[['30', tt('Last 30 days', '30 derniers jours')], ['90', tt('Last 90 days', '90 derniers jours')], ['365', tt('Last 12 months', '12 derniers mois')]]} />
      <div className="value-hero">
        <div><div className="vh-l">{tt('Estimated value returned', 'Valeur estimée rapportée')}</div><div className="vh-v">{per(x.total)}</div>
          <div className="vh-s">{tt(`office time saved + billing leakage avoided + casing credits recovered, over ${days} days`, `temps de bureau économisé + pertes de facturation évitées + crédits de carcasse, sur ${days} jours`)}</div></div>
        <div className="vh-side"><div><b>{x.done.length}</b><span>{tt('jobs completed', 'travaux terminés')}</span></div><div><b>{per(x.revenue)}</b><span>{tt('invoiced', 'facturé')}</span></div><div><b>{x.hrsToInvoice ? `${x.hrsToInvoice.toFixed(1)} h` : '—'}</b><span>{tt('job to invoice', 'travail à facture')}</span></div></div>
      </div>
      <div className="value-grid">
        <ValueCard icon={<Clock size={20} />} title={tt('Office time saved', 'Temps de bureau économisé')} big={`${x.adminHours.toFixed(0)} h`} sub={per(x.adminDollars)}
          how={tt(`${x.done.length} jobs × ${v.paperMinPerJob} min of retyping paper work orders × $${v.officeRate}/h`, `${x.done.length} travaux × ${v.paperMinPerJob} min de ressaisie × ${v.officeRate} $/h`)} />
        <ValueCard icon={<DollarSign size={20} />} title={tt('Billing leakage avoided', 'Pertes de facturation évitées')} big={per(x.leakage)} sub={tt(`${x.voiceLines.length} lines priced straight from voice notes`, `${x.voiceLines.length} lignes tarifées depuis les notes vocales`)}
          how={tt(`${v.missedLinePct}% of invoiced work typically missed on handwritten tickets (fees, surcharges, extra labour). Fees and surcharges captured in this period: ${per(x.capturedFees)}.`, `${v.missedLinePct} % du travail facturé est souvent oublié sur papier. Frais et suppléments captés : ${per(x.capturedFees)}.`)} />
        <ValueCard icon={<Zap size={20} />} title={tt('Paid sooner', 'Payé plus tôt')} big={tt(`${x.daysSooner.toFixed(1)} days`, `${x.daysSooner.toFixed(1)} jours`)} sub={tt(`${per(x.cashSooner)} of cash in hand earlier`, `${per(x.cashSooner)} encaissés plus tôt`)}
          how={tt(`Invoices go out ${x.hrsToInvoice.toFixed(1)} h after the job, versus ${v.paperDaysToInvoice} days with paper. Cash = average daily billing × days saved.`, `Factures envoyées ${x.hrsToInvoice.toFixed(1)} h après le travail, contre ${v.paperDaysToInvoice} jours sur papier.`)} />
        <ValueCard icon={<ShieldCheck size={20} />} title={tt('Wheel-off protection', 'Protection contre les pertes de roue')} big={`${x.torqueRecs.length}`} sub={tt(`torque records · ${x.confirmed} re-torques confirmed`, `registres de couple · ${x.confirmed} resserrages confirmés`)}
          how={tt('Every value is read back to the technician, checked against the wheel spec, and stored with time and name. This is your evidence if a wheel ever separates (Ontario fines run C$2,000-50,000).', 'Chaque valeur est relue, vérifiée selon la spécification et conservée avec heure et nom. C’est votre preuve en cas de perte de roue.')} />
        <ValueCard icon={<Recycle size={20} />} title={tt('Casing credits recovered', 'Crédits de carcasse récupérés')} big={per(x.casingCredits)} sub={tt('tracked from removal to credit', 'suivis du retrait au crédit')}
          how={tt('Casings sent to the retreader are tracked until the credit arrives, so none are forgotten.', 'Les carcasses envoyées au rechapeur sont suivies jusqu’au crédit.')} />
        <ValueCard icon={<FileCheck2 size={20} />} title={tt('Quotes approved online', 'Devis approuvés en ligne')} big={per(x.quotesWon)} sub={tt('approved by fleets in their portal', 'approuvés par les flottes dans leur portail')}
          how={tt('No phone tag for approvals: the fleet approves the quote and it becomes a job.', 'Plus de messages manqués : la flotte approuve et le devis devient un travail.')} />
      </div>
      <Card title={<span className="row tight"><Info size={16} />{tt('Assumptions (edit to match your shop)', 'Hypothèses (ajustez à votre atelier)')}</span>}>
        <div className="grid4">
          <label className="f">{tt('Minutes to retype a paper work order', 'Minutes pour ressaisir un bon papier')}<input type="number" min={0} value={v.paperMinPerJob} onChange={e => actions.setValue({ paperMinPerJob: +e.target.value })} /></label>
          <label className="f">{tt('Office cost per hour ($)', 'Coût horaire du bureau ($)')}<input type="number" min={0} value={v.officeRate} onChange={e => actions.setValue({ officeRate: +e.target.value })} /></label>
          <label className="f">{tt('% of work missed on paper tickets', '% du travail oublié sur papier')}<input type="number" min={0} max={20} step={0.5} value={v.missedLinePct} onChange={e => actions.setValue({ missedLinePct: +e.target.value })} /></label>
          <label className="f">{tt('Days from job to invoice on paper', 'Jours du travail à la facture sur papier')}<input type="number" min={0} value={v.paperDaysToInvoice} onChange={e => actions.setValue({ paperDaysToInvoice: +e.target.value })} /></label>
        </div>
        <p className="muted small">{tt('Defaults are conservative starting points, not measured results. Measure your own: time a week of paperwork before and after.', 'Les valeurs par défaut sont des points de départ prudents, pas des résultats mesurés.')}</p>
      </Card>
    </>
  );
}

function ValueCard({ icon, title, big, sub, how }: { icon: React.ReactNode; title: string; big: string; sub: string; how: string }) {
  return <section className="vcard"><div className="vc-h">{icon}<span>{title}</span></div><div className="vc-big">{big}</div><div className="vc-sub">{sub}</div><p className="vc-how">{how}</p></section>;
}
