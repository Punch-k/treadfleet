// Opening stock / stock count from a CSV (item code or size, location, qty, min).
import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { parseStockCsv } from '../domain/catalog';

export function StockImportButton() {
  const { tt } = useT(); const prices = useStore(s => s.prices); const [msg, setMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);
  return <>
    <button className="btn" title={tt('CSV columns: code (or tire size), location, qty, min', 'Colonnes CSV : code (ou taille), emplacement, qté, min')} onClick={() => file.current?.click()}><Upload size={16} />{tt('Import stock count', 'Importer un inventaire')}</button>
    <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={async e => {
      const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
      const r = parseStockCsv(await f.text(), prices);
      if (r.rows.length) actions.importStock(r.rows);
      setMsg(tt(`${r.rows.length} stock lines updated${r.errors.length ? `, ${r.errors.length} skipped: ${r.errors.slice(0, 3).join('; ')}` : ''}`, `${r.rows.length} lignes mises à jour${r.errors.length ? `, ${r.errors.length} ignorées : ${r.errors.slice(0, 3).join('; ')}` : ''}`));
    }} />
    {msg && <span className="muted small" role="status">{msg}</span>}
  </>;
}
