// "Export for accounting" drawer: QuickBooks Online invoice import, invoice register (Sage/Xero/Excel), payments.
import { useState } from 'react';
import { Download } from 'lucide-react';
import { useStore } from '../store';
import { useT } from '../i18n';
import { downloadText, invoiceRegisterCsv, paymentsCsv, qboInvoicesCsv, type ExportInput } from '../domain/accounting';
import { monthRange } from '../domain/accounts';
import { Drawer } from './kit';

type Fmt = 'qbo' | 'register' | 'payments';

export function AccountingExport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tt, lang } = useT(); const s = useStore(x => x);
  const now = new Date();
  const months = Array.from({ length: 13 }, (_, i) => new Date(now.getFullYear(), now.getMonth() - i, 1));
  const [m, setM] = useState(1); const [fmt, setFmt] = useState<Fmt>('qbo');
  const [from, to] = m === -1 ? [new Date(now.getFullYear(), 0, 1), new Date(now.getFullYear() + 1, 0, 1)] : monthRange(months[m].getFullYear(), months[m].getMonth());
  const label = (d: Date) => d.toLocaleDateString(lang === 'fr' ? 'fr-CA' : 'en-CA', { month: 'long', year: 'numeric' });
  const run = () => {
    if (!s.company) return;
    const x: ExportInput = { company: s.company, fleets: s.fleets, jobs: s.jobs, payments: s.payments, prices: s.prices, from, to };
    const tag = m === -1 ? String(now.getFullYear()) : `${from.getFullYear()}-${String(from.getMonth() + 1).padStart(2, '0')}`;
    if (fmt === 'qbo') downloadText(`quickbooks_invoices_${tag}.csv`, qboInvoicesCsv(x));
    if (fmt === 'register') downloadText(`invoice_register_${tag}.csv`, invoiceRegisterCsv(x));
    if (fmt === 'payments') downloadText(`payments_${tag}.csv`, paymentsCsv(x));
  };
  const opts: Array<[Fmt, string, string]> = [
    ['qbo', tt('QuickBooks Online: invoices', 'QuickBooks Online : factures'), tt('One row per line with tax codes (HST ON, GST/QST QC…). QuickBooks: Settings → Import data → Invoices.', 'Une ligne par article avec codes de taxe. QuickBooks : Paramètres → Importer des données → Factures.')],
    ['register', tt('Invoice register (Sage, Xero, Excel)', 'Registre des factures (Sage, Xero, Excel)'), tt('One row per invoice: subtotal, GST/HST, PST/QST, total, paid, balance.', 'Une ligne par facture : sous-total, TPS/TVH, TVP/TVQ, total, payé, solde.')],
    ['payments', tt('Payments received', 'Paiements reçus'), tt('For bank reconciliation and "Receive payment" in your books.', 'Pour le rapprochement bancaire.')],
  ];
  return (
    <Drawer open={open} onClose={onClose} title={tt('Export for accounting', 'Exporter vers la comptabilité')}>
      <div className="stack">
        <label className="f">{tt('Period', 'Période')}<select value={m} onChange={e => setM(+e.target.value)}>
          {months.map((d, i) => <option key={i} value={i}>{label(d)}</option>)}
          <option value={-1}>{tt('This year', 'Cette année')} ({now.getFullYear()})</option>
        </select></label>
        <fieldset className="stack tight" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="muted small">{tt('Format', 'Format')}</legend>
          {opts.map(([k, t, d]) => <label key={k} className={`opt-card ${fmt === k ? 'on' : ''}`}><input type="radio" name="fmt" checked={fmt === k} onChange={() => setFmt(k)} /><span><b>{t}</b><span className="muted small">{d}</span></span></label>)}
        </fieldset>
        <button className="btn primary" onClick={run}><Download size={16} />{tt('Download CSV', 'Télécharger le CSV')}</button>
      </div>
    </Drawer>
  );
}
