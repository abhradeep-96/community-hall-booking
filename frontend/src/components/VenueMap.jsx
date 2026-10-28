import { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import { formatPrice } from '../utils/hallHelpers';

// Amber pin drawn inline, so no external marker images are needed
const pinIcon = L.divIcon({
  className: 'gh-pin',
  html: `<svg width="36" height="46" viewBox="0 0 36 46" xmlns="http://www.w3.org/2000/svg">
           <path d="M18 0C8.1 0 0 8 0 17.8 0 31 18 46 18 46s18-15 18-28.2C36 8 27.9 0 18 0Z" fill="#D5851F"/>
           <circle cx="18" cy="17.5" r="7" fill="#fff"/>
         </svg>`,
  iconSize: [36, 46],
  iconAnchor: [18, 46],
  popupAnchor: [0, -42],
});

function FitToHalls({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points.length) map.fitBounds(points, { padding: [50, 50], maxZoom: 14 });
  }, [map, points]);
  return null;
}

export default function VenueMap({ halls, onBook }) {
  const bengaluruCenter = [12.9716, 77.5946];
  const located = useMemo(() => (halls || []).filter((h) => h.latitude && h.longitude), [halls]);
  const points = useMemo(() => located.map((h) => [Number(h.latitude), Number(h.longitude)]), [located]);

  return (
    <div className="relative isolate h-[65vh] w-full">
      <MapContainer center={bengaluruCenter} zoom={11} className="h-full w-full">
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitToHalls points={points} />

        {located.map((hall) => (
          <Marker key={hall.id} position={[Number(hall.latitude), Number(hall.longitude)]} icon={pinIcon}>
            <Popup>
              <div className="font-serif text-lg font-bold text-walnut">{hall.name}</div>
              <div className="font-semibold text-glow">{formatPrice(hall.price_per_day)} / day</div>
              <div className="mb-3 text-xs text-walnut/70">Capacity: {hall.capacity} guests</div>
              <button
                onClick={() => onBook(hall)}
                className="w-full rounded-xl bg-glow px-3 py-2 text-sm font-bold text-white transition hover:bg-glow-dark"
              >
                Book this hall
              </button>
            </Popup>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
