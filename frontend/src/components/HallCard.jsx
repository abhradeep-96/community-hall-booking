import { useState } from 'react';
import Icon from './Icons';
import logoIcon from '../assets/logo-icon.png';
import { getHallImage, toList, formatPrice } from '../utils/hallHelpers';

export default function HallCard({ hall, isFav, onToggleFav, onBook }) {
  const [imgFailed, setImgFailed] = useState(false);
  const amenities = toList(hall.amenities);
  const rating = hall.rating ? Number(hall.rating) : null; // shown only if your DB has a rating column
  const badge = rating >= 4.8 ? 'Guest favourite' : hall.capacity >= 500 ? 'Large venue' : null;
  const subtitle = [hall.location || hall.address, `Up to ${hall.capacity} guests`].filter(Boolean).join(' · ');

  return (
    <article
      role="button"
      tabIndex={0}
      onClick={() => onBook(hall)}
      onKeyDown={(e) => e.key === 'Enter' && onBook(hall)}
      className="group cursor-pointer rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-sage"
    >
      <div className="relative aspect-[4/3] overflow-hidden rounded-2xl bg-sage-light shadow-md shadow-walnut/10">
        {imgFailed ? (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-sage to-walnut">
            <img src={logoIcon} alt="" className="h-16 w-auto opacity-80" />
          </div>
        ) : (
          <img
            src={getHallImage(hall)}
            alt={hall.name}
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
          />
        )}

        {badge && (
          <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3.5 py-1.5 text-sm font-semibold text-sage-dark shadow">
            {badge}
          </span>
        )}

        <button
          aria-label={isFav ? 'Remove from favourites' : 'Add to favourites'}
          onClick={(e) => { e.stopPropagation(); onToggleFav(hall.id); }}
          className="absolute right-3 top-3 rounded-full p-1.5 transition hover:scale-110"
        >
          <Icon
            name="heart"
            filled
            className={`h-7 w-7 drop-shadow ${isFav ? 'text-red-500' : 'text-white/80'}`}
          />
        </button>
      </div>

      <div className="mt-3 space-y-0.5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-serif text-xl font-bold leading-snug text-walnut">{hall.name}</h3>
          {rating && (
            <span className="flex shrink-0 items-center gap-1 pt-1 text-walnut">
              <Icon name="star" filled className="h-4 w-4 text-glow" /> {rating}
            </span>
          )}
        </div>
        <p className="text-walnut/70">{subtitle}</p>
        {amenities.length > 0 && (
          <p className="flex items-center gap-1.5 truncate text-sm text-sage-dark">
            <Icon name="sparkle" className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{amenities.slice(0, 3).join(' · ')}</span>
          </p>
        )}
        <p className="pt-1 text-walnut">
          <span className="text-lg font-bold">{formatPrice(hall.price_per_day)}</span>{' '}
          <span className="text-walnut/70">per day</span>
        </p>
      </div>
    </article>
  );
}
