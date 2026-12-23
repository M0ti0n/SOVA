import type { ReactNode } from "react";

const D: Record<string, string> = {
  nest: "M3 5h18v14H3zM3 12h9V5M12 19v-7h9", cut: "M12 3v9M9 3h6M12 12l-4 8M12 12l4 8M4 20h16", mach: "M8 12a4 4 0 108 0a4 4 0 10-8 0M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2",
  bend: "M4 6v8a4 4 0 004 4h12M4 6h3", pre: "M4 9h7v11H4zM13 4h7v16h-7z", weld: "M4 20L14 10M14 10l3-5 2 2-5 3M4 14l2 2M8 20l1-2M3 20h3", paint: "M5 4h12v5H5zM17 6h3v6h-9v3M9 15h4v6H9z",
  post: "M14 7a4 4 0 005 5l-9 9-4-4 8-8zM14 7l3-3M4 4l5 5", exit: "M9 4h6v3H9zM6 5h3M15 5h3v16H6V5M9 14l2 2 4-5", ship: "M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z",
  out: "M3 20V9l6 4V9l6 4V5h6v15zM14 3l3-1M3 20h18", store: "M4 3v18M20 3v18M4 9h16M4 16h16M7 5h4v4H7zM13 12h4v4h-4z",
  orders: "M5 3h14v18H5zM9 8h6M9 12h6M9 16h4", people: "M5.5 8a3.5 3.5 0 107 0a3.5 3.5 0 10-7 0M2 20a7 7 0 0114 0M16 5a3.5 3.5 0 010 6.5M18 14a7 7 0 014 6", watch: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM9 12a3 3 0 106 0a3 3 0 10-6 0",
  person: "M8 8a4 4 0 108 0a4 4 0 10-8 0M4 21a8 8 0 0116 0",
};
export const Icon = ({ n }: { n: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={D[n] ?? D.store} /></svg>
);

const PLAN: Record<string, ReactNode> = {
  nest: <><path d="M5 55h70v28H5zM25 60h30v8H25zM95 55h70v28H95z" /><circle cx="40" cy="42" r="9" /><circle cx="130" cy="42" r="9" /></>,
  cut: <><path d="M5 10h190v75H5zM20 10v75M35 10v75M50 10v75M65 10v75M80 10v75M95 10v75M110 10v75M125 10v75M140 10v75M155 10v75M170 10v75" /><path d="M100 3h16v88h-16z" fill="currentColor" /></>,
  mach: <><path d="M5 25h80v55H5zM110 40h85v26h-85zM110 32h24v42h-24z" /><circle cx="45" cy="52" r="14" /></>,
  bend: <path d="M5 30h190v26H5zM5 43h190M30 64h140v20H30z" />, pre: <path d="M5 20h85v60H5zM110 20h85v60h-85zM20 35h55M20 50h30M125 35h55M125 65h40" />,
  weld: <><path d="M5 25h95v55H5zM5 52h95M52 25v55M160 28h30v50h-30z" /><circle cx="135" cy="40" r="12" /></>, paint: <path d="M5 10h190v75H5zM5 10l20 15v45L5 85" />,
  post: <><path d="M20 15h160v65H20zM85 48h75" /><circle cx="60" cy="48" r="16" /></>, exit: <path d="M30 25h140v50H30zM45 35v8M60 35v5M75 35v8M90 35v5M105 35v8M120 35v5M135 35v8" />,
  ship: <path d="M5 20h130v60H5zM140 26h40v48h-40z" />, out: <path d="M110 25h85v55h-85zM5 52h85M75 40l15 12-15 12" />, store: <path d="M10 10h180v72H10zM10 34h180M10 58h180M55 10v72M100 10v72M145 10v72" />,
};
export const Plan = ({ n }: { n: string }) => <svg className="plan" viewBox="0 0 200 92" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">{PLAN[n]}</svg>;

export const Owl = ({ size = 32 }: { size?: number }) => <img src="/sova-icon.svg" width={size} height={size} alt="" />;
