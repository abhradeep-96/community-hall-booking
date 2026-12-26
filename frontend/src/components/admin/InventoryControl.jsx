import { useState, useEffect, useContext, useCallback } from 'react';
import { AuthContext } from '../../context/AuthContext';
import ModalShell from '../ModalShell';
import Icon from '../Icons';
import { apiFetch } from '../../utils/api';
import { formatPrice } from '../../utils/hallHelpers';

const EMPTY_FORM = { name: '', capacity: '', price_per_day: '', amenities: '', latitude: '', longitude: '', is_active: true };

function HallForm({ hall, token, onClose, onSaved }) {
  const editing = Boolean(hall);
  const [form, setForm] = useState(
    editing
      ? {
          name: hall.name, capacity: String(hall.capacity), price_per_day: String(hall.price_per_day),
          amenities: (hall.amenities || []).join(', '), latitude: hall.latitude ?? '', longitude: hall.longitude ?? '',
          is_active: hall.is_active,
        }
      : EMPTY_FORM
  );
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setIsSaving(true);
    try {
      await apiFetch(editing ? `/api/admin/halls/${hall.id}` : '/api/admin/halls', token, {
        method: editing ? 'PUT' : 'POST',
        body: { ...form, amenities: form.amenities.split(',').map((a) => a.trim()).filter(Boolean) },
      });
      onSaved(editing ? 'Hall updated.' : 'Hall added.');
    } catch (err) {
      setError(err.message);
      setIsSaving(false);
    }
  };

  return (
    <ModalShell title={editing ? 'Edit hall' : 'Add a new hall'} subtitle={editing ? hall.name : 'It appears in the catalog as soon as you save.'} onClose={onClose} maxWidth="max-w-lg">
      <form onSubmit={submit} className="space-y-5">
        {error && <div className="alert-error">{error}</div>}

        <div>
          <label className="field-label">Hall name</label>
          <input className="field-input" value={form.name} onChange={set('name')} placeholder="e.g. Lakeview Community Hall" required maxLength={100} />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="field-label">Capacity (guests)</label>
            <input type="number" min="1" className="field-input" value={form.capacity} onChange={set('capacity')} required />
          </div>
          <div>
            <label className="field-label">Price per day (₹)</label>
            <input type="number" min="1" step="1" className="field-input" value={form.price_per_day} onChange={set('price_per_day')} required />
          </div>
        </div>
        {editing && <p className="-mt-3 text-xs text-walnut/60">A new price applies to future bookings only. Existing bookings keep the price they were made at.</p>}

        <div>
          <label className="field-label">Amenities <span className="font-normal text-walnut/50">(comma separated)</span></label>
          <input className="field-input" value={form.amenities} onChange={set('amenities')} placeholder="AC, Parking, Stage, Sound system" />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="field-label">Latitude</label>
            <input className="field-input" value={form.latitude} onChange={set('latitude')} placeholder="12.9716" inputMode="decimal" />
          </div>
          <div>
            <label className="field-label">Longitude</label>
            <input className="field-input" value={form.longitude} onChange={set('longitude')} placeholder="77.5946" inputMode="decimal" />
          </div>
        </div>
        <p className="-mt-3 text-xs text-walnut/60">Needed for the map pin. In Google Maps, right-click a place and click the coordinates to copy them.</p>

        <label className="flex cursor-pointer items-center gap-3 rounded-2xl bg-cream px-4 py-3">
          <input type="checkbox" className="h-5 w-5 accent-[#87A96B]" checked={form.is_active} onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))} />
          <span className="text-sm text-walnut">
            <span className="font-semibold">Visible to citizens.</span> Untick to hide the hall without deleting it. Existing bookings stay valid.
          </span>
        </label>

        <button type="submit" disabled={isSaving} className="btn-primary">{isSaving ? 'Saving...' : editing ? 'Save changes' : 'Add hall'}</button>
      </form>
    </ModalShell>
  );
}

export default function InventoryControl() {
  const { token } = useContext(AuthContext);
  const [halls, setHalls] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formFor, setFormFor] = useState(null); // null = closed, 'new' = add, or a hall object
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      setHalls(await apiFetch('/api/admin/halls', token));
      setLoadError('');
    } catch (err) {
      setLoadError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  return (
    <section>
      {notice && (
        <div className="alert-success mb-6 flex items-start justify-between gap-3">
          <span>{notice}</span>
          <button onClick={() => setNotice('')} aria-label="Dismiss"><Icon name="x" className="h-4 w-4" /></button>
        </div>
      )}

      <div className="mb-6 flex items-center justify-between">
        <p className="text-walnut/70">{halls.length} hall{halls.length === 1 ? '' : 's'} in your inventory</p>
        <button onClick={() => setFormFor('new')} className="flex items-center gap-2 rounded-full bg-glow px-5 py-2.5 font-bold text-white shadow-lg shadow-glow/30 transition hover:bg-glow-dark">
          <Icon name="plus" className="h-5 w-5" /> Add hall
        </button>
      </div>

      {isLoading ? (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-44 animate-pulse rounded-2xl bg-white/70" />)}</div>
      ) : loadError ? (
        <p className="py-16 text-center text-walnut/70">{loadError}</p>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {halls.map((h) => (
            <article key={h.id} className={`rounded-2xl border border-walnut/10 bg-white p-5 shadow-sm ${h.is_active ? '' : 'opacity-70'}`}>
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-serif text-xl font-bold text-walnut">{h.name}</h3>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${h.is_active ? 'bg-sage-light text-sage-dark' : 'bg-walnut/10 text-walnut/70'}`}>
                  {h.is_active ? 'Visible' : 'Hidden'}
                </span>
              </div>
              <p className="mt-3 text-2xl font-bold text-walnut">{formatPrice(h.price_per_day)} <span className="text-sm font-normal text-walnut/60">per day</span></p>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-walnut/80"><Icon name="users" className="h-4 w-4 text-sage-dark" />Up to {h.capacity} guests</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm text-walnut/80">
                <Icon name="pin" className="h-4 w-4 text-sage-dark" />
                {h.latitude && h.longitude ? `${Number(h.latitude).toFixed(4)}, ${Number(h.longitude).toFixed(4)}` : <span className="text-glow-dark">No map location yet</span>}
              </p>
              {h.amenities.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {h.amenities.slice(0, 5).map((a) => <span key={a} className="rounded-full bg-cream px-2.5 py-1 text-xs text-walnut/80">{a}</span>)}
                  {h.amenities.length > 5 && <span className="px-1 py-1 text-xs text-walnut/50">+{h.amenities.length - 5}</span>}
                </div>
              )}
              <button onClick={() => setFormFor(h)} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl border border-walnut/20 py-2.5 text-sm font-semibold text-walnut transition hover:border-sage hover:bg-sage-light">
                <Icon name="edit" className="h-4 w-4" /> Edit details & pricing
              </button>
            </article>
          ))}
        </div>
      )}

      {formFor && (
        <HallForm
          hall={formFor === 'new' ? null : formFor}
          token={token}
          onClose={() => setFormFor(null)}
          onSaved={(msg) => { setFormFor(null); setNotice(msg); load(); }}
        />
      )}
    </section>
  );
}
