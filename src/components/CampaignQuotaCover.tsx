import { Check } from 'lucide-react';

export function CampaignQuotaCover() {
  return (
    <span className="pointer-events-none absolute inset-0 z-10 flex items-start bg-emerald-800/35 p-2 ring-2 ring-inset ring-emerald-600">
      <span className="flex max-w-full items-center gap-1 rounded-full bg-emerald-950 px-2 py-1 text-xs font-bold leading-4 text-emerald-50 shadow-md">
        <Check aria-hidden="true" className="size-4 shrink-0 text-emerald-300" strokeWidth={3} />
        به حد نصاب رسیده
      </span>
    </span>
  );
}
