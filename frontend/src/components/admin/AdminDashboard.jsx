import { useState, useContext } from 'react';
import { AuthContext } from '../../context/AuthContext';
import Icon from '../Icons';
import RequestQueue from './RequestQueue';
import InventoryControl from './InventoryControl';
import MaintenanceScheduler from './MaintenanceScheduler';
import Analytics from './Analytics';

const TABS = [
  { id: 'requests', label: 'Request Queue', icon: 'inbox' },
  { id: 'inventory', label: 'Inventory', icon: 'building' },
  { id: 'maintenance', label: 'Maintenance', icon: 'wrench' },
  { id: 'analytics', label: 'Analytics', icon: 'chart' },
];

export default function AdminDashboard() {
  const { user } = useContext(AuthContext);
  const [tab, setTab] = useState('requests');

  return (
    <main className="min-h-screen bg-gradient-to-br from-sage/20 via-cream to-glow/10 pb-16 pt-10">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mb-8">
          <p className="text-sm font-semibold uppercase tracking-wide text-glow-dark">Administrator</p>
          <h1 className="font-serif text-3xl font-bold text-walnut sm:text-4xl">Admin Console</h1>
          <p className="mt-1 text-walnut/70">
            Welcome, {user?.full_name || user?.email}. Manage requests, halls, blocked dates and see how the system is doing.
          </p>
        </div>

        <div className="mb-8 flex flex-wrap gap-2" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`flex items-center gap-2 rounded-full border px-5 py-2.5 font-semibold transition ${
                tab === t.id
                  ? 'border-walnut bg-walnut text-white shadow-md'
                  : 'border-walnut/20 bg-white text-walnut hover:border-sage hover:bg-sage-light'
              }`}
            >
              <Icon name={t.icon} className="h-5 w-5" />
              {t.label}
            </button>
          ))}
        </div>

        {tab === 'requests' && <RequestQueue />}
        {tab === 'inventory' && <InventoryControl />}
        {tab === 'maintenance' && <MaintenanceScheduler />}
        {tab === 'analytics' && <Analytics />}
      </div>
    </main>
  );
}
