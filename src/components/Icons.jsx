const P = ({ d, children, ...p }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>{d ? <path d={d} /> : children}</svg>
);
export const IHome = p => <P {...p}><path d="M3.5 11 12 4l8.5 7" /><path d="M5.5 9.5V20h13V9.5" /><path d="M10 20v-5.5h4V20" /></P>;
export const IHistory = p => <P {...p}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></P>;
export const IChart = p => <P {...p}><path d="M4 20V10M10 20V4M16 20v-7M21 20H3" /></P>;
export const IActivity = p => <P {...p}><path d="M13 3 5 13.5h6L10 21l8-10.5h-6L13 3z" /></P>;
export const ISettings = p => <P {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></P>;
export const IPlus = p => <P {...p}><path d="M12 5v14M5 12h14" /></P>;
export const ICheck = p => <P {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></P>;
export const IChevL = p => <P {...p}><path d="m15 5-7 7 7 7" /></P>;
export const IChevR = p => <P {...p}><path d="m9 5 7 7-7 7" /></P>;
export const IInfo = p => <P {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></P>;
export const IDrop = p => <P {...p}><path d="M12 3.5c3.6 4.3 6 7.2 6 10.5a6 6 0 0 1-12 0c0-3.300 2.400-6.200 6-10.500z" /></P>;
export const ITrash = p => <P {...p}><path d="M4 7h16M9 7V4.500h6V7M6.500 7l1 13h9l1-13" /></P>;
export const IClose = p => <P {...p}><path d="M6 6l12 12M18 6 6 18" /></P>;
export const IDownload = p => <P {...p}><path d="M12 4v11M7.500 11 12 15.500 16.500 11M5 20h14" /></P>;
export const IUpload = p => <P {...p}><path d="M12 16V5M7.500 9 12 4.500 16.500 9M5 20h14" /></P>;
export const IBell = p => <P {...p}><path d="M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15L6 16zM10 20.500h4" /></P>;
export const ISun = p => <P {...p}><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M5.600 18.400 7 17M17 7l1.400-1.400" /></P>;
export const IWarn = p => <P {...p}><path d="M12 4 2.500 20h19L12 4zM12 10v4.500M12 17.500h.01" /></P>;
