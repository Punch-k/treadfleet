import { HashRouter, Route, Routes } from 'react-router-dom';
import { useStore } from './store';
import { Layout, TechLayout } from './ui/Layout';
import { Setup } from './ui/Setup';
import { Dashboard } from './ui/Dashboard';
import { Dispatch } from './ui/Dispatch';
import { InboxPage } from './ui/Inbox';
import { JobsPage } from './ui/Jobs';
import { JobDetail } from './ui/JobDetail';
import { QuotesPage, QuoteDetail } from './ui/Quotes';
import { FleetsPage, FleetDetail, UnitsPage, UnitDetail } from './ui/Fleets';
import { InvoicesPage, InvoiceView } from './ui/Money';
import { InventoryPage } from './ui/Inventory';
import { TiresPage } from './ui/Tires';
function PortalTires() { const f = useStore(s => s.portalFleetId); return <TiresPage fleetId={f} />; }
import { ReportsPage, CompliancePage } from './ui/Insights';
import { TeamPage, PricesPage, SettingsPage } from './ui/Admin';
import { ValuePage } from './ui/Value';
import { HelpPage } from './ui/Help';
import { TechToday, TechJob, TechHistory, TechMe } from './ui/Tech';
import { LiveMap } from './ui/LiveMap';
import { MaintenancePage, PortalMaintenance } from './ui/Maintenance';
import { AssetsPage, DriversPage, FuelPage, FleetAnalyticsPage, PurchasingPage, IntegrationsPage } from './ui/FleetOps';
import { PortalHome, PortalUnits, PortalUnit, PortalApprovals, PortalRequest, PortalBilling } from './ui/Portal';

export default function App() {
  const company = useStore(s => s.company); const role = useStore(s => s.role);
  if (!company) return <Setup />;
  if (role === 'tech') return (
    <HashRouter><TechLayout><Routes>
      <Route path="/jobs/:id" element={<TechJob />} />
      <Route path="/history" element={<TechHistory />} />
      <Route path="/me" element={<TechMe />} />
      <Route path="*" element={<TechToday />} />
    </Routes></TechLayout></HashRouter>
  );
  if (role === 'fleet') return (
    <HashRouter><Layout><Routes>
      <Route path="/" element={<PortalHome />} />
      <Route path="/map" element={<LiveMap />} />
      <Route path="/maintenance" element={<PortalMaintenance />} />
      <Route path="/assets" element={<AssetsPage />} />
      <Route path="/drivers" element={<DriversPage />} />
      <Route path="/fuel" element={<FuelPage />} />
      <Route path="/fleet-analytics" element={<FleetAnalyticsPage />} />
      <Route path="/units" element={<PortalUnits />} />
      <Route path="/tires" element={<PortalTires />} />
      <Route path="/units/:id" element={<PortalUnit />} />
      <Route path="/approvals" element={<PortalApprovals />} />
      <Route path="/request" element={<PortalRequest />} />
      <Route path="/billing" element={<PortalBilling />} />
      <Route path="/jobs/:id/invoice" element={<InvoiceView />} />
      <Route path="*" element={<PortalHome />} />
    </Routes></Layout></HashRouter>
  );
  return (
    <HashRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/dispatch" element={<Dispatch />} />
          <Route path="/map" element={<LiveMap />} />
          <Route path="/maintenance" element={<MaintenancePage />} />
          <Route path="/assets" element={<AssetsPage />} />
          <Route path="/drivers" element={<DriversPage />} />
          <Route path="/fuel" element={<FuelPage />} />
          <Route path="/fleet-analytics" element={<FleetAnalyticsPage />} />
          <Route path="/purchasing" element={<PurchasingPage />} />
          <Route path="/integrations" element={<IntegrationsPage />} />
          <Route path="/inbox" element={<InboxPage />} />
          <Route path="/jobs" element={<JobsPage />} />
          <Route path="/jobs/:id" element={<JobDetail />} />
          <Route path="/jobs/:id/invoice" element={<InvoiceView />} />
          <Route path="/quotes" element={<QuotesPage />} />
          <Route path="/quotes/:id" element={<QuoteDetail />} />
          <Route path="/fleets" element={<FleetsPage />} />
          <Route path="/fleets/:id" element={<FleetDetail />} />
          <Route path="/units" element={<UnitsPage />} />
          <Route path="/tires" element={<TiresPage />} />
          <Route path="/units/:id" element={<UnitDetail />} />
          <Route path="/invoices" element={<InvoicesPage />} />
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/compliance" element={<CompliancePage />} />
          <Route path="/value" element={<ValuePage />} />
          <Route path="/team" element={<TeamPage />} />
          <Route path="/prices" element={<PricesPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="*" element={<Dashboard />} />
        </Routes>
      </Layout>
    </HashRouter>
  );
}
