import { Check, PackagePlus } from 'lucide-react'

export default function EquipmentAddon({ equipmentList = [], selectedIds, onToggle }) {
  const selectedTotal = equipmentList
    .filter((item) => selectedIds.includes(item.id))
    .reduce((sum, item) => sum + item.price, 0)

  return (
    <div className="rounded-2xl bg-[#101820] border border-[#27493B] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
        <div className="flex items-center gap-2">
          <PackagePlus className="w-4 h-4 text-[#22C55E]" />
          <h4 className="text-sm font-semibold text-white">
            Optional Equipment Add-ons
          </h4>
        </div>
        <span className="text-xs font-medium text-[#A7B0AA]">
          {selectedIds.length > 0 ? (
            <>
              Selected:{' '}
              <strong className="text-[#A3FF12]">
                +₹{selectedTotal.toLocaleString('en-IN')}
              </strong>
            </>
          ) : (
            'Tap to include gear with your court'
          )}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {equipmentList.map((item) => {
          const isChecked = selectedIds.includes(item.id)
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onToggle(item.id)}
              aria-pressed={isChecked}
              className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${isChecked
                ? 'bg-[#172F25] border-[#22C55E] ring-1 ring-[#A3FF12]/40 shadow-xs'
                : 'bg-[#172F25]/70 border-[#27493B] hover:border-[#22C55E]/50'
                }`}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-white truncate">
                    {item.name}
                  </span>
                </div>
                <p className="text-xs text-[#A7B0AA] mt-0.5 line-clamp-1">
                  {item.description}
                </p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="text-xs font-bold text-[#A3FF12]">
                    +₹{item.price}
                  </span>
                  <span className="text-[11px] text-[#A7B0AA]/80">· {item.sportTag}</span>
                </div>
              </div>

              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${isChecked
                  ? 'bg-[#22C55E] border-[#22C55E] text-[#101820]'
                  : 'bg-[#101820] border-[#27493B] text-transparent'
                  }`}
              >
                <Check className="w-3.5 h-3.5 stroke-[2.5]" />
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
