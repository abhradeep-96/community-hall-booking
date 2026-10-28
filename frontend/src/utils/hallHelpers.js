import rvitmHall from '../assets/halls/rvitm-hall.jpg';

// Remote stock photos. If any fail to load, HallCard shows a branded fallback.
const photo = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=900&q=75`;

const IMG = {
  banquet: photo('1519167758481-83f550bb49b3'),
  garden: photo('1464366400600-7168b8af9bc3'),
  conference: photo('1540575467063-178a50c2df87'),
  rooftop: photo('1414235077428-338989a2e8c0'),
  reception: photo('1511795409834-ef04bbd61622'),
  meeting: photo('1431540015161-0bf868a2d407'),
};

// First matching rule wins. Edit these to match your real hall names.
const RULES = [
  [/rvitm|rv institute|r\.?v\.? institute/i, rvitmHall],
  [/lawn|garden|meadow|park|outdoor/i, IMG.garden],
  [/rooftop|lounge|terrace|sky/i, IMG.rooftop],
  [/conference|executive|seminar|meeting|business|tech/i, IMG.conference],
  [/banquet|palace|royal|grand|wedding|ballroom/i, IMG.banquet],
];
const ROTATION = [IMG.banquet, IMG.reception, IMG.garden, IMG.meeting, IMG.conference, IMG.rooftop];

export function getHallImage(hall) {
  if (hall.image_url) return hall.image_url; // use this if you add an image column later
  const hit = RULES.find(([re]) => re.test(hall.name || ''));
  if (hit) return hit[1];
  return ROTATION[(Number(hall.id) || 0) % ROTATION.length];
}

export function toList(amenities) {
  if (Array.isArray(amenities)) return amenities;
  if (typeof amenities === 'string' && amenities.trim()) {
    try {
      const parsed = JSON.parse(amenities);
      if (Array.isArray(parsed)) return parsed;
    } catch { /* not JSON, fall through */ }
    return amenities.split(',').map((a) => a.trim()).filter(Boolean);
  }
  return [];
}

export const formatPrice = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
