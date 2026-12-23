const PATHS = {
  back: "M19 12H5M11 6l-6 6 6 6",
  camera: "M3 7.5h4L8.5 5h7L17 7.5h4V19H3zM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  check: "M4.5 12.5l5 5 10-11",
  copy: "M9 9h11v11H9zM15 9V4H4v11h5",
  download: "M12 4v11M7 10.5l5 5 5-5M4 20h16",
  edit: "M4 20l1-4.5L16.5 4 20 7.5 8.5 19z",
  flag: "M5 21V4M5 4h12l-2.5 4.5L17 13H5",
  record: "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z",
  sessions: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  settings:
    "M4 7h8M18 7h2M4 17h2M12 17h8M15 4.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM9 14.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z",
  stop: "M6 6h12v12H6z",
  trash: "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13",
  warning: "M12 3.5L22 20.5H2zM12 10v5M12 17.6v.4",
} as const;

export type IconName = keyof typeof PATHS;

const FILLED: readonly IconName[] = ["record", "stop"];

export function Icon({ name }: { name: IconName }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill={FILLED.includes(name) ? "currentColor" : "none"}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
