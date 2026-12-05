const USER_PROMPTS = [
  'What are the turf rates?',
  'Which slots are booked?',
  'Show my bookings',
  'What is the total revenue?',
];

const ADMIN_PROMPTS = [
  'What is our total revenue & net profit?',
  'Break down revenue by arena',
  'Show total expenses',
  'How many confirmed bookings?',
];

export default function QuickPrompts({ role, onSelectPrompt }) {
  const prompts = role === 'admin' ? ADMIN_PROMPTS : USER_PROMPTS;

  return (
    <div className="border-t border-[#27493B] bg-[#101820] px-3 py-2.5">
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-[#A7B0AA]">
        Suggested {role === 'admin' ? 'Admin' : 'Player'} Queries
      </p>
      <div className="flex flex-wrap gap-1.5">
        {prompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => onSelectPrompt(prompt)}
            className="rounded-full border border-[#27493B] bg-[#172F25] px-2.5 py-1 text-left text-[11px] font-medium text-[#A7B0AA] transition-colors hover:border-[#22C55E] hover:text-[#A3FF12] cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}
