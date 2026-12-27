import { useState, useEffect, useMemo } from 'react';
import BookingForm from './BookingForm';
import VenueMap from './VenueMap';
import HallCard from './HallCard';
import ModalShell from './ModalShell';
import Icon from './Icons';

const CAPACITY_FILTERS = [
  { value: '', label: 'Any size' },
  { value: '100', label: '100+' },
  { value: '300', label: '300+' },
  { value: '500', label: '500+' },
];

export default function FacilityCatalog({ isMapOpen, onCloseMap }) {
  const [halls, setHalls] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [minCapacity, setMinCapacity] = useState('');
  const [selectedHall, setSelectedHall] = useState(null);
  const [favs, setFavs] = useState(() => {
    try { return JSON.parse(localStorage.getItem('gatherhall_favs') || '[]'); } catch { return []; }
  });

  useEffect(() => {
    fetch('http://localhost:5000/api/halls')
      .then((res) => res.json())
      .then((data) => setHalls(Array.isArray(data) ? data : []))
      .catch((err) => { console.error('Error fetching halls from backend:', err); setLoadError(true); })
      .finally(() => setIsLoading(false));
  }, []);

  const toggleFav = (id) =>
    setFavs((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try { localStorage.setItem('gatherhall_favs', JSON.stringify(next)); } catch { /* ignore */ }
      return next;
    });

  const filteredHalls = useMemo(
    () =>
      halls.filter((hall) => {
        const matchesSearch = hall.name.toLowerCase().includes(searchTerm.toLowerCase());
        const matchesCapacity = minCapacity === '' || hall.capacity >= parseInt(minCapacity, 10);
        return matchesSearch && matchesCapacity;
      }),
    [halls, searchTerm, minCapacity]
  );

  return (
    <>
      {/* Search band */}
      <section className="border-b border-walnut/5 bg-white/60 pb-8 pt-2">
        <form
          onSubmit={(e) => e.preventDefault()}
          className="mx-auto flex max-w-3xl items-center rounded-full border border-walnut/10 bg-white py-2.5 pl-7 pr-2.5 shadow-lg shadow-walnut/10 focus-within:ring-2 focus-within:ring-sage/50"
          style={{ width: 'calc(100% - 3rem)' }}
        >
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search Halls..."
            aria-label="Search halls by name"
            className="flex-1 bg-transparent text-lg text-walnut placeholder:text-walnut/50 focus:outline-none"
          />
          <button type="submit" aria-label="Search" className="flex h-12 w-12 items-center justify-center rounded-full bg-glow text-white transition hover:bg-glow-dark">
            <Icon name="search" className="h-6 w-6" />
          </button>
        </form>
      </section>

      {/* Hall grid */}
      <main className="min-h-screen bg-gradient-to-br from-sage/20 via-cream to-glow/10 pb-16 pt-8 sm:pt-10">
        <div className="mx-auto max-w-7xl px-6">
          <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <h2 className="font-serif text-3xl font-bold text-walnut sm:text-4xl">Available Halls for you</h2>
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter by capacity">
              <Icon name="users" className="h-5 w-5 text-sage-dark" />
              {CAPACITY_FILTERS.map((f) => (
                <button
                  key={f.value}
                  onClick={() => setMinCapacity(f.value)}
                  className={`rounded-full border px-4 py-1.5 text-sm font-semibold transition ${
                    minCapacity === f.value
                      ? 'border-walnut bg-walnut text-white'
                      : 'border-walnut/20 bg-white text-walnut hover:border-sage hover:bg-sage-light'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {isLoading ? (
            <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="animate-pulse">
                  <div className="aspect-[4/3] rounded-2xl bg-sage/20" />
                  <div className="mt-3 h-5 w-3/4 rounded bg-walnut/10" />
                  <div className="mt-2 h-4 w-1/2 rounded bg-walnut/10" />
                </div>
              ))}
            </div>
          ) : loadError ? (
            <p className="py-16 text-center text-walnut/70">
              We couldn't reach the server. Please make sure the backend is running and refresh.
            </p>
          ) : filteredHalls.length === 0 ? (
            <p className="py-16 text-center text-walnut/70">No halls match your search criteria.</p>
          ) : (
            <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {filteredHalls.map((hall) => (
                <HallCard
                  key={hall.id}
                  hall={hall}
                  isFav={favs.includes(hall.id)}
                  onToggleFav={toggleFav}
                  onBook={setSelectedHall}
                />
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Leaflet map: only mounted when the location button is clicked */}
      {isMapOpen && (
        <ModalShell
          title="Halls on the map"
          subtitle="Tap a pin to see details and book."
          onClose={onCloseMap}
          maxWidth="max-w-5xl"
          bodyClass="p-0"
        >
          <VenueMap
            halls={filteredHalls}
            onBook={(hall) => { onCloseMap(); setSelectedHall(hall); }}
          />
        </ModalShell>
      )}

      {selectedHall && <BookingForm hall={selectedHall} onClose={() => setSelectedHall(null)} />}
    </>
  );
}
