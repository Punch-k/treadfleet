// Suppliers: add/edit, import a supplier's price list (CSV), build purchase orders, PDF + email them.
import { useRef, useState } from 'react';
import { FileDown, Mail, Plus, Upload } from 'lucide-react';
import { actions, useStore } from '../store';
import { useT } from '../i18n';
import { money } from '../data/selectors';
import { newItemsFromCatalog, parseSupplierCsv, type CatalogResult } from '../domain/catalog';
import { buildPoPdf, type PoDoc } from '../domain/poPdf';
import { uid } from '../domain/lines';
import type { PurchaseOrder, Vendor } from '../domain/fleet';
import { HOSTED, sb } from '../backend/supabase';
import { Card, Drawer, Pill } from './kit';

export function VendorsCard() {
  const { tt, lang } = useT(); const s = useStore(x => x);
  const [edit, setEdit] = useState<Vendor | null>(null);
  const [imp, setImp] = useState<{ vendor: Vendor; r: CatalogResult } | null>(null); const [markup, setMarkup] = useState(30); const [msg, setMsg] = useState('');
  const file = useRef<HTMLInputElement>(null); const target = useRef<Vendor | null>(null);
  return (
    <Card title={tt('Suppliers', 'Fournisseurs')} actions={<button className="btn sm" onClick={() => setEdit({ id: uid('v'), name: '', leadDays: 3, prices: {} })}><Plus size={14} />{tt('Add supplier', 'Ajouter')}</button>} pad={false}>
      {msg && <div className="banner good" style={{ margin: 12 }}>{msg}</div>}
      {!s.vendors.length ? <p className="muted pad-s">{tt('Add the suppliers you buy tires and parts from, then import their price list.', 'Ajoutez vos fournisseurs, puis importez leur liste de prix.')}</p> :
        <div className="tscroll" tabIndex={0}><table className="t"><thead><tr><th>{tt('Supplier', 'Fournisseur')}</th><th className="hide-s">{tt('Email', 'Courriel')}</th><th className="num hide-s">{tt('Lead days', 'Délai (j)')}</th><th className="num hide-s">{tt('Items priced', 'Articles')}</th><th /></tr></thead>
          <tbody>{s.vendors.map(v => <tr key={v.id}><td><b>{v.name}</b><div className="muted small">{(n => `${n} ${n === 1 ? tt('item', 'article') : tt('items', 'articles')}`)(Object.keys(v.prices).length)} · {v.leadDays} {v.leadDays === 1 ? tt('day', 'jour') : tt('days', 'jours')}</div></td><td className="small hide-s">{v.email ?? <span className="muted">—</span>}</td><td className="num hide-s">{v.leadDays}</td><td className="num hide-s">{Object.keys(v.prices).length}</td>
            <td className="row tight"><button className="btn sm ghost" onClick={() => setEdit(v)}>{tt('Edit', 'Modifier')}</button><button className="btn sm" onClick={() => { target.current = v; file.current?.click(); }}><Upload size={14} />{tt('Import price list', 'Importer les prix')}</button></td></tr>)}</tbody></table></div>}
      <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f || !target.current) return; setImp({ vendor: target.current, r: parseSupplierCsv(await f.text(), s.prices) }); }} />
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={tt('Supplier', 'Fournisseur')}>
        {edit && <form className="stack" onSubmit={e => { e.preventDefault(); if (!edit.name.trim()) return; actions.upsertVendor({ ...edit, name: edit.name.trim(), email: edit.email?.trim() || undefined }); setEdit(null); }}>
          <label className="f">{tt('Name', 'Nom')}<input value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} required autoFocus maxLength={200} /></label>
          <label className="f">{tt('Order email', 'Courriel des commandes')}<input type="email" value={edit.email ?? ''} onChange={e => setEdit({ ...edit, email: e.target.value })} /></label>
          <label className="f">{tt('Phone', 'Téléphone')}<input inputMode="tel" value={edit.phone ?? ''} onChange={e => setEdit({ ...edit, phone: e.target.value || undefined })} /></label>
          <label className="f">{tt('Delivery lead time (days)', 'Délai de livraison (jours)')}<input type="number" min={0} max={120} value={edit.leadDays} onChange={e => setEdit({ ...edit, leadDays: Math.max(0, Math.min(120, Math.round(+e.target.value || 0))) })} /></label>
          <div className="row"><button className="btn primary">{tt('Save', 'Enregistrer')}</button><button type="button" className="btn ghost" onClick={() => setEdit(null)}>{tt('Cancel', 'Annuler')}</button></div>
        </form>}
      </Drawer>
      <Drawer open={!!imp} onClose={() => setImp(null)} title={tt('Import price list', 'Importer la liste de prix')}>
        {imp && <div className="stack">
          <p><b>{imp.vendor.name}</b>: {tt(`${imp.r.matched.length} items matched to your price list, ${imp.r.unmatched.length} not on your list, ${imp.r.errors.length} rows skipped.`, `${imp.r.matched.length} articles reconnus, ${imp.r.unmatched.length} absents de votre liste, ${imp.r.errors.length} lignes ignorées.`)}</p>
          {imp.r.matched.length > 0 && <div className="tscroll" tabIndex={0} style={{ maxHeight: 220 }}><table className="t"><tbody>{imp.r.matched.slice(0, 50).map(m => { const p = s.prices.find(x => x.id === m.priceItemId)!; return <tr key={m.row.line}><td className="small">{p.description}</td><td className="num muted small">{tt('sell', 'vente')} {money(p.priceCents, lang, 2)}</td><td className="num">{money(m.costCents, lang, 2)}</td></tr>; })}</tbody></table></div>}
          {imp.r.unmatched.length > 0 && <label className="f">{tt('Add the others to your price list with markup (%)', 'Ajouter les autres à votre liste avec marge (%)')}<input type="number" min={0} max={500} value={markup} onChange={e => setMarkup(Math.max(0, Math.min(500, +e.target.value || 0)))} /></label>}
          {imp.r.errors.length > 0 && <details><summary className="muted small">{tt('Skipped rows', 'Lignes ignorées')}</summary><pre className="small">{imp.r.errors.slice(0, 20).join('\n')}</pre></details>}
          <div className="row">
            <button className="btn primary" disabled={!imp.r.matched.length} onClick={() => { actions.setVendorCosts(imp.vendor.id, Object.fromEntries(imp.r.matched.map(m => [m.priceItemId, m.costCents]))); setMsg(tt(`${imp.r.matched.length} costs updated for ${imp.vendor.name}`, `${imp.r.matched.length} coûts mis à jour`)); setImp(null); }}>{tt('Update costs', 'Mettre à jour les coûts')}</button>
            {imp.r.unmatched.length > 0 && <button className="btn" onClick={() => { const items = newItemsFromCatalog(imp.r.unmatched, markup); actions.addPrices(items); actions.setVendorCosts(imp.vendor.id, Object.fromEntries([...imp.r.matched.map(m => [m.priceItemId, m.costCents] as const), ...items.map((it, i) => [it.id, imp.r.unmatched[i].costCents] as const)])); setMsg(tt(`${items.length} new items added, ${imp.r.matched.length} costs updated`, `${items.length} articles ajoutés`)); setImp(null); }}>{tt(`Also add ${imp.r.unmatched.length} new items`, `Ajouter aussi ${imp.r.unmatched.length} articles`)}</button>}
          </div>
        </div>}
      </Drawer>
    </Card>
  );
}

export function NewPoButton() {
  const { tt, lang } = useT(); const s = useStore(x => x);
  const [open, setOpen] = useState(false); const [vendorId, setVendorId] = useState(''); const [lines, setLines] = useState<PurchaseOrder['lines']>([]); const [pick, setPick] = useState('');
  const v = s.vendors.find(x => x.id === vendorId);
  const loc = s.stock[0]?.location ?? tt('Shop', 'Atelier');
  return <>
    <button className="btn" disabled={!s.vendors.length} onClick={() => { setOpen(true); setVendorId(s.vendors[0]?.id ?? ''); setLines([]); }}><Plus size={16} />{tt('New PO', 'Nouveau BC')}</button>
    <Drawer open={open} onClose={() => setOpen(false)} title={tt('New purchase order', 'Nouveau bon de commande')}>
      <div className="stack">
        <label className="f">{tt('Supplier', 'Fournisseur')}<select value={vendorId} onChange={e => { setVendorId(e.target.value); setLines([]); }}>{s.vendors.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <div className="row"><select value={pick} onChange={e => setPick(e.target.value)} aria-label={tt('Item', 'Article')}><option value="">{tt('Add an item…', 'Ajouter un article…')}</option>{s.prices.filter(p => p.kind === 'tire' || p.kind === 'fee' || p.kind === 'service').map(p => <option key={p.id} value={p.id}>{p.code} · {p.description}{v?.prices[p.id] != null ? ` · ${money(v.prices[p.id], lang, 2)}` : ''}</option>)}</select>
          <button className="btn sm" disabled={!pick} onClick={() => { setLines([...lines, { priceItemId: pick, qty: 1, costCents: v?.prices[pick] ?? 0, location: loc }]); setPick(''); }}>{tt('Add', 'Ajouter')}</button></div>
        {lines.map((l, i) => <div key={i} className="row tight"><span className="grow small">{s.prices.find(p => p.id === l.priceItemId)?.description}</span>
          <input type="number" min={1} max={9999} style={{ width: 70 }} value={l.qty} onChange={e => setLines(lines.map((x, k) => (k === i ? { ...x, qty: Math.max(1, Math.round(+e.target.value || 1)) } : x)))} aria-label={tt('Quantity', 'Quantité')} />
          <input inputMode="decimal" style={{ width: 90 }} defaultValue={(l.costCents / 100).toFixed(2)} onBlur={e => setLines(lines.map((x, k) => (k === i ? { ...x, costCents: Math.max(0, Math.round((parseFloat(e.target.value) || 0) * 100)) } : x)))} aria-label={tt('Unit cost', 'Coût unitaire')} />
          <button className="btn sm ghost" onClick={() => setLines(lines.filter((_, k) => k !== i))} aria-label={tt('Remove', 'Retirer')}>×</button></div>)}
        <div className="row"><b className="grow">{money(lines.reduce((a, l) => a + l.qty * l.costCents, 0), lang, 2)}</b>
          <button className="btn primary" disabled={!vendorId || !lines.length} onClick={() => { actions.createPo(vendorId, lines); setOpen(false); }}>{tt('Create draft PO', 'Créer le brouillon')}</button></div>
      </div>
    </Drawer>
  </>;
}

/** PDF download + (hosted) email to the supplier for one PO. */
export function PoActions({ po }: { po: PurchaseOrder }) {
  const { tt, lang } = useT(); const s = useStore(x => x); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(false);
  const v = s.vendors.find(x => x.id === po.vendorId);
  const doc = (): PoDoc => ({ lang: lang === 'fr' ? 'fr' : 'en', company: { name: s.company?.name ?? '', address: s.company?.address, phone: s.company?.phone, email: s.company?.email }, vendor: { name: v?.name ?? '', email: v?.email }, number: po.number, date: new Date(po.createdAt).toLocaleDateString(lang === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'long' }),
    lines: po.lines.map(l => { const p = s.prices.find(x => x.id === l.priceItemId); return { code: p?.code, description: p?.description ?? '?', qty: l.qty, costCents: l.costCents, location: l.location }; }) });
  const bytes = async () => buildPoPdf(doc(), await import('pdf-lib'));
  return <span className="row tight">
    <button className="btn sm ghost" onClick={async () => { const b = await bytes(); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([b as BlobPart], { type: 'application/pdf' })); a.download = `PO-${po.number}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }}><FileDown size={14} />PDF</button>
    {HOSTED && po.status !== 'received' && <button className="btn sm" disabled={busy || !v?.email} title={v?.email ? '' : tt('Add the supplier’s email first', 'Ajoutez le courriel du fournisseur')} onClick={async () => {
      setBusy(true); setMsg('');
      try { const b = await bytes(); let bin = ''; for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode(...b.subarray(i, i + 0x8000));
        const { data, error } = await sb().functions.invoke('send-po', { body: { po_id: po.id, pdf_base64: btoa(bin) } });
        if (error || data?.error) throw new Error(data?.error ?? error?.message); setMsg(tt('Emailed', 'Envoyé')); if (po.status === 'draft') actions.setPoStatus(po.id, 'sent');
      } catch (x) { setMsg(x instanceof Error ? x.message : String(x)); } finally { setBusy(false); } }}><Mail size={14} />{tt('Email', 'Courriel')}</button>}
    {msg && <Pill tone={msg === tt('Emailed', 'Envoyé') ? 'green' : 'red'}>{msg}</Pill>}
  </span>;
}
