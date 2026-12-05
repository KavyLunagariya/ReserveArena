import { ArrowRight, Check, Flame, Star } from 'lucide-react'

const FALLBACK_IMAGE =
  'https://images.unsplash.com/photo-1522947961977-67fe74257c16?auto=format&fit=crop&w=1200&q=80'

export default function ArenaCard({ arena, isSelected, onSelect }) {
  return (
    <article
      className={`group flex flex-col bg-[#172F25] rounded-2xl border transition-all duration-200 overflow-hidden ${
        isSelected
          ? 'border-[#22C55E] ring-2 ring-[#A3FF12]/30 shadow-md'
          : 'border-[#27493B] hover:border-[#22C55E]/60 shadow-xs hover:shadow-md'
      }`}
    >
      {/* Venue Photo */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#101820]">
        <img
          src={arena.image}
          alt={arena.name}
          onError={(e) => {
            if (e.currentTarget.src !== FALLBACK_IMAGE) {
              e.currentTarget.src = FALLBACK_IMAGE
            }
          }}
          className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#101820]/75 via-transparent to-transparent" />

        {/* Sport Badge Pill */}
        <span className="absolute top-3.5 left-3.5 inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold tracking-wide bg-[#101820]/90 text-[#A3FF12] border border-[#22C55E]/35 shadow-xs">
          {arena.sport}
        </span>

        {/* Rating Badge */}
        <span className="absolute top-3.5 right-3.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-[#101820]/85 text-white border border-[#27493B] backdrop-blur-xs">
          <Star className="w-3.5 h-3.5 fill-[#A3FF12] text-[#A3FF12]" />
          <span>{arena.rating}</span>
        </span>
      </div>

      {/* Card Body */}
      <div className="flex flex-1 flex-col p-5 sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl font-semibold text-white leading-snug">
              {arena.name}
            </h3>
            {arena.surface && (
              <p className="text-xs text-[#A7B0AA] mt-1">{arena.surface}</p>
            )}
          </div>
          <div className="text-right shrink-0">
            <div className="text-xl font-bold text-[#A3FF12] tracking-tight">
              ₹{arena.baseRate.toLocaleString('en-IN')}
            </div>
            <div className="text-[11px] font-medium text-[#A7B0AA]">per hour</div>
          </div>
        </div>

        {/* Specs Row */}
        <div className="mt-4 flex flex-wrap gap-1.5">
          {arena.specs.map((spec) => (
            <span
              key={spec}
              className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-medium bg-[#101820] text-[#A7B0AA] border border-[#27493B]"
            >
              {spec}
            </span>
          ))}
        </div>

        {/* Evening Peak Rate Note */}
        <div className="mt-4 flex items-center justify-between gap-2 rounded-xl bg-[#101820] border border-[#22C55E]/30 px-3.5 py-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A7B0AA]">
            <Flame className="w-3.5 h-3.5 text-[#A3FF12] shrink-0" />
            Evening Peak (7 PM – 10 PM)
          </span>
          <span className="text-xs font-bold text-[#A3FF12]">
            ₹{arena.peakRate.toLocaleString('en-IN')}/hr
          </span>
        </div>

        {/* CTA */}
        <div className="mt-5 pt-4 border-t border-[#27493B]">
          <button
            type="button"
            onClick={() => onSelect(arena.id)}
            className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all cursor-pointer ${
              isSelected
                ? 'bg-[#A3FF12] text-[#101820] hover:bg-[#8CE600]'
                : 'bg-[#22C55E] text-[#101820] hover:bg-[#16A34A] shadow-xs'
            }`}
          >
            {isSelected ? (
              <>
                <Check className="w-4 h-4" />
                <span>Selected — Pick Time Slot</span>
              </>
            ) : (
              <>
                <span>Book Now</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  )
}
