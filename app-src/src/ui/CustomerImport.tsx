// "Import customers": bring fleets + units over from a spreadsheet or another system's CSV export.
import { useRef, useState } from 'react';
import { Download, Upload } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { CUSTOMER_TEMPLATE, planCustomerImport, type ImportPlan } from '../domain/customerImport';
import { downloadText } from '../domain/accounting';
import { Drawer } from './kit';

export function CustomerImportButton() {
  const { tt } = useT(); const s = useStore(x => x);
  const [plan, setPlan] = useState<ImportPlan | null>(null); const [open, setOpen] = useState(false); const [done, setDone] = useState('');
  const file = useRef<HTMLInputElement>(null);
  return <>
    <button className="btn" onClick={() => { setOpen(true); setPlan(null); setDone(''); }}><Upload size={16} />{tt('Import customers', 'Importer des clients')}</button>
    <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setPlan(planCustomerImport(await f.text(), s.fleets, s.units)); }} />
    <Drawer open={open} onClose={() => setOpen(false)} title={tt('Import customers and units', 'Importer clients et unités')}>
      <div className="stack">
        <p className="muted small">{tt('Moving from a spreadsheet, QuickBooks or another shop system? Save your customer list as CSV, one row per unit with its fleet name. Rows without a unit just add the customer. Existing customers and units are updated, never duplicated.', 'Vous quittez un tableur, QuickBooks ou un autre logiciel? Enregistrez la liste en CSV, une ligne par unité avec le nom de la flotte. Les clients et unités existants sont mis à jour, jamais dupliqués.')}</p>
        <div className="row"><button className="btn primary" onClick={() => file.current?.click()}><Upload size={16} />{tt('Choose CSV file', 'Choisir un fichier CSV')}</button>
          <button className="btn ghost" onClick={() => downloadText('treadfleet-customers-template.csv', CUSTOMER_TEMPLATE, 'text/csv')}><Download size={16} />{tt('Template', 'Modèle')}</button></div>
        {done && <div className="banner good">{done}</div>}
        {plan && <>
          <div className="fa-kv">
            <span>{tt('New customers', 'Nouveaux clients')}</span><b>{plan.newFleets.length}</b>
            <span>{tt('Customers updated', 'Clients mis à jour')}</span><b>{plan.updatedFleets.length}</b>
            <span>{tt('New units', 'Nouvelles unités')}</span><b>{plan.newUnits.length}</b>
            <span>{tt('Units updated', 'Unités mises à jour')}</span><b>{plan.updatedUnits.length}</b>
          </div>
          {plan.newFleets.length > 0 && <p className="small">{plan.newFleets.slice(0, 8).map(f => f.name).join(', ')}{plan.newFleets.length > 8 ? '…' : ''}</p>}
          {plan.errors.length > 0 && <div className="banner warn"><b>{tt(`${plan.errors.length} row(s) skipped`, `${plan.errors.length} ligne(s) ignorée(s)`)}</b><div className="small">{plan.errors.slice(0, 6).join(' · ')}</div></div>}
          <button className="btn primary" disabled={!(plan.newFleets.length + plan.updatedFleets.length + plan.newUnits.length + plan.updatedUnits.length)} onClick={() => {
            [...plan.newFleets, ...plan.updatedFleets].forEach(actions.upsertFleet); [...plan.newUnits, ...plan.updatedUnits].forEach(actions.upsertUnit);
            setDone(tt(`Imported: ${plan.newFleets.length} new customers, ${plan.newUnits.length} new units.`, `Importé : ${plan.newFleets.length} clients, ${plan.newUnits.length} unités.`)); setPlan(null);
          }}>{tt('Import', 'Importer')}</button>
        </>}
      </div>
    </Drawer>
  </>;
}
