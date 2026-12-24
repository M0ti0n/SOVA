import type { ReactNode } from "react";

const D: Record<string, string> = {
  nest: "M3 5h18v14H3zM3 12h9V5M12 19v-7h9", cut: "M12 3v9M9 3h6M12 12l-4 8M12 12l4 8M4 20h16", mach: "M8 12a4 4 0 108 0a4 4 0 10-8 0M12 3v3M12 18v3M3 12h3M18 12h3M6 6l2 2M16 16l2 2M18 6l-2 2M8 16l-2 2",
  bend: "M4 6v8a4 4 0 004 4h12M4 6h3", pre: "M4 9h7v11H4zM13 4h7v16h-7z", weld: "M4 20L14 10M14 10l3-5 2 2-5 3M4 14l2 2M8 20l1-2M3 20h3", paint: "M5 4h12v5H5zM17 6h3v6h-9v3M9 15h4v6H9z",
  post: "M14 7a4 4 0 005 5l-9 9-4-4 8-8zM14 7l3-3M4 4l5 5", exit: "M9 4h6v3H9zM6 5h3M15 5h3v16H6V5M9 14l2 2 4-5", ship: "M3 6h11v10H3zM14 10h4l3 3v3h-7M7 19a2 2 0 100-4 2 2 0 000 4zM17 19a2 2 0 100-4 2 2 0 000 4z",
  out: "M3 20V9l6 4V9l6 4V5h6v15zM14 3l3-1M3 20h18", store: "M4 3v18M20 3v18M4 9h16M4 16h16M7 5h4v4H7zM13 12h4v4h-4z",
  orders: "M5 3h14v18H5zM9 8h6M9 12h6M9 16h4", people: "M5.5 8a3.5 3.5 0 107 0a3.5 3.5 0 10-7 0M2 20a7 7 0 0114 0M16 5a3.5 3.5 0 010 6.5M18 14a7 7 0 014 6", watch: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM9 12a3 3 0 106 0a3 3 0 10-6 0",
  floor: "M3 4h18v16H3zM3 12h8M11 4v16M11 15h10", flow: "M3 5h5v14H3zM10 5h5v9h-5zM17 5h4v5h-4z", key: "M8 11a4 4 0 100 8 4 4 0 000-8zM11 12l8-8M16 7l3 3", leave: "M10 4H5v16h5M9 12h11M16 8l4 4-4 4", info: "M3 12a9 9 0 1018 0a9 9 0 10-18 0M12 11v5M12 8h.01",
  gear: "M9 12a3 3 0 106 0a3 3 0 10-6 0M10.3 5.2L10.6 2.8L13.4 2.8L13.7 5.2L15.6 6.0L17.5 4.5L19.5 6.5L18.0 8.4L18.8 10.3L21.2 10.6L21.2 13.4L18.8 13.7L18.0 15.6L19.5 17.5L17.5 19.5L15.6 18.0L13.7 18.8L13.4 21.2L10.6 21.2L10.3 18.8L8.4 18.0L6.5 19.5L4.5 17.5L6.0 15.6L5.2 13.7L2.8 13.4L2.8 10.6L5.2 10.3L6.0 8.4L4.5 6.5L6.5 4.5L8.4 6.0Z",
  camera: "M3 8h4l2-3h6l2 3h4v11H3zM8.500 13a3.500 3.500 0 107 0a3.500 3.500 0 10-7 0",
  tree: "M9 3h6v5H9zM3 16h5v5H3zM16 16h5v5h-5zM12 8v4M5.500 16v-4h13v4",
  site: "M2 20h20M4 20V9l5-4 5 4v11M14 20v-8h6v8M7.500 20v-5h3v5M17 15h.01", zoomout: "M4 10.500a6.500 6.500 0 1013 0a6.500 6.500 0 10-13 0M15.300 15.300L21 21M7.500 10.500h6",
  saw: "M12 4l1.500 2 2.500-.6.300 2.500 2.500.400-.7 2.400 2 1.500-2 1.500.7 2.400-2.500.400M12 4l-1.500 2-2.500-.6-.300 2.500-2.500.400.7 2.400-2 1.500 2 1.500-.7 2.400 2.500.400M10.500 12.200a1.500 1.500 0 103 0a1.500 1.500 0 10-3 0M2 18h20M2 21h20",
  blast: "M3 9h8v6H3zM11 12h2M15 8l5-3M15 12h6M15 16l5 3", wash: "M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11zM9 15a3 3 0 003 3", heat: "M7 4c-3 4 3 5 0 9M12 4c-3 4 3 5 0 9M17 4c-3 4 3 5 0 9M4 18h16M4 21h16", measure: "M3 15L15 3l6 6L9 21zM7 11l2 2M10 8l3 3M13 5l2 2", pack: "M3 8l9-5 9 5v9l-9 5-9-5zM3 8l9 5 9-5M12 13v9", bolt: "M7 3h10l3 5-3 5H7L4 8zM9 13v8h6v-8M9 16l6-1.500M9 19l6-1.500", stages: "M3 6h4v4H3zM10 6h11M10 10h7M3 14h4v4H3zM10 14h11M10 18h7",
  person: "M8 8a4 4 0 108 0a4 4 0 10-8 0M4 21a8 8 0 0116 0",
};
export const Icon = ({ n }: { n: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={D[n] ?? D.store} /></svg>
);

const PLAN: Record<string, ReactNode> = {
  nest: <><path d="M5 55h70v28H5zM25 60h30v8H25zM95 55h70v28H95z" /><circle cx="40" cy="42" r="9" /><circle cx="130" cy="42" r="9" /></>,
  cut: <><path d="M5 10h190v75H5zM20 10v75M35 10v75M50 10v75M65 10v75M80 10v75M95 10v75M110 10v75M125 10v75M140 10v75M155 10v75M170 10v75" /><path d="M100 3h16v88h-16z" fill="currentColor" /></>,
  saw: <><path d="M5 60h190v12H5zM20 72v14M60 72v14M140 72v14M180 72v14M5 48h70v12H5z" /><circle cx="105" cy="42" r="26" /><circle cx="105" cy="42" r="5" /></>,
  mach: <><path d="M5 25h80v55H5zM110 40h85v26h-85zM110 32h24v42h-24z" /><circle cx="45" cy="52" r="14" /></>,
  bend: <path d="M5 30h190v26H5zM5 43h190M30 64h140v20H30z" />, pre: <path d="M5 20h85v60H5zM110 20h85v60h-85zM20 35h55M20 50h30M125 35h55M125 65h40" />,
  weld: <><path d="M5 25h95v55H5zM5 52h95M52 25v55M160 28h30v50h-30z" /><circle cx="135" cy="40" r="12" /></>, paint: <path d="M5 10h190v75H5zM5 10l20 15v45L5 85" />,
  post: <><path d="M20 15h160v65H20zM85 48h75" /><circle cx="60" cy="48" r="16" /></>, exit: <path d="M30 25h140v50H30zM45 35v8M60 35v5M75 35v8M90 35v5M105 35v8M120 35v5M135 35v8" />,
  ship: <path d="M5 20h130v60H5zM140 26h40v48h-40z" />, out: <path d="M110 25h85v55h-85zM5 52h85M75 40l15 12-15 12" />, store: <path d="M10 10h180v72H10zM10 34h180M10 58h180M55 10v72M100 10v72M145 10v72" />,
};
export const Plan = ({ n }: { n: string }) => <svg className="plan" viewBox="0 0 200 92" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">{PLAN[n]}</svg>;

export const Owl = ({ size = 32 }: { size?: number }) => <img src="/sova-icon.svg" width={size} height={size} alt="" />;

/** the pictures a stage can have */
export const STAGE_ICONS = ["nest", "cut", "saw", "mach", "bend", "pre", "weld", "post", "paint", "exit", "ship", "blast", "wash", "heat", "measure", "bolt", "pack"];
