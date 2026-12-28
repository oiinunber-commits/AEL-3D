type P = { size?: number };

const base = (size: number) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.6,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
});

export const IconPlay = ({ size = 22 }: P) => (
  <svg {...base(size)}><rect x="4" y="3" width="16" height="18" rx="3" /><path d="m10 8.5 5 3.5-5 3.5Z" /></svg>
);
export const IconMenu = ({ size = 22 }: P) => (
  <svg {...base(size)}><path d="M5 6h14M5 12h14M5 18h9" /></svg>
);
export const IconCube = ({ size = 24 }: P) => (
  <svg {...base(size)}><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9Z" /><path d="M4 7.5 12 12l8-4.5M12 12v9" /></svg>
);
export const IconBag = ({ size = 22 }: P) => (
  <svg {...base(size)}><path d="M5 8h14l-1.2 12H6.2Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></svg>
);
export const IconHeart = ({ size = 26, filled = false }: P & { filled?: boolean }) => (
  <svg {...base(size)} fill={filled ? 'currentColor' : 'none'}>
    <path d="M12 20.5S4 15.6 4 9.9A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.9c0 5.7-8 10.6-8 10.6Z" />
  </svg>
);
export const IconComment = ({ size = 26 }: P) => (
  <svg {...base(size)}><path d="M4 5h16v11H9l-5 4Z" /></svg>
);
export const IconShare = ({ size = 26 }: P) => (
  <svg {...base(size)}><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" /><path d="M5 13v7h14v-7" /></svg>
);
export const IconX = ({ size = 22 }: P) => (
  <svg {...base(size)}><path d="m6 6 12 12M18 6 6 18" /></svg>
);
export const IconRotateL = ({ size = 20 }: P) => (
  <svg {...base(size)}><path d="M4.5 9A8 8 0 1 1 4 14" /><path d="M4 4v5h5" /></svg>
);
export const IconRotateR = ({ size = 20 }: P) => (
  <svg {...base(size)}><path d="M19.5 9A8 8 0 1 0 20 14" /><path d="M20 4v5h-5" /></svg>
);
export const IconQr = ({ size = 22 }: P) => (
  <svg {...base(size)}><rect x="4" y="4" width="6" height="6" /><rect x="14" y="4" width="6" height="6" /><rect x="4" y="14" width="6" height="6" /><path d="M14 14h3v3h-3zM20 17v3h-3" /></svg>
);
export const IconStore = ({ size = 22 }: P) => (
  <svg {...base(size)}><path d="M4 10 5.5 4h13L20 10M4 10v10h16V10M4 10a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M9.5 20v-5h5v5" /></svg>
);
export const IconGift = ({ size = 22 }: P) => (
  <svg {...base(size)}><rect x="4" y="10" width="16" height="4" /><path d="M6 14v7h12v-7M12 10v11M12 10a3 3 0 1 1 3-3c0 2-3 3-3 3ZM12 10a3 3 0 1 0-3-3c0 2 3 3 3 3Z" /></svg>
);
export const IconCheck = ({ size = 18 }: P) => (
  <svg {...base(size)}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);
export const IconChevronL = ({ size = 22 }: P) => (
  <svg {...base(size)}><path d="m14.5 5-7 7 7 7" /></svg>
);
export const IconChevronR = ({ size = 22 }: P) => (
  <svg {...base(size)}><path d="m9.5 5 7 7-7 7" /></svg>
);
export const IconGoogle = ({ size = 18 }: P) => (
  <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden>
    <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9Z" />
    <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7Z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44Z" />
    <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9Z" />
  </svg>
);
export const IconDownload = ({ size = 18 }: P) => (
  <svg {...base(size)}><path d="M12 4v10m0 0 4-4m-4 4-4-4" /><path d="M5 19h14" /></svg>
);

export const IconLayers = ({ size = 20 }: P) => (
  <svg {...base(size)}><path d="m12 3 9 4.5-9 4.5-9-4.5Z" /><path d="m3.5 12.5 8.5 4.25 8.5-4.25" /><path d="m3.5 17 8.5 4.25L20.5 17" /></svg>
);

export const IconCart = ({ size = 20 }: P) => (
  <svg {...base(size)}><circle cx="9" cy="20" r="1.4" /><circle cx="17" cy="20" r="1.4" /><path d="M3 4h2l2.4 11.2a1.5 1.5 0 0 0 1.5 1.2h7.9a1.5 1.5 0 0 0 1.5-1.2L20 8H6" /></svg>
);

export const IconUser = ({ size = 22 }: P) => (
  <svg {...base(size)}><circle cx="12" cy="8" r="3.6" /><path d="M5 20c1.4-3.2 4-4.8 7-4.8s5.6 1.6 7 4.8" /></svg>
);
export const IconBookmark = ({ size = 24, filled = false }: P & { filled?: boolean }) => (
  <svg {...base(size)} fill={filled ? 'currentColor' : 'none'}><path d="M7 4h10v16l-5-3.6L7 20Z" /></svg>
);
export const IconRefresh = ({ size = 18 }: P) => (
  <svg {...base(size)}><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" /><path d="M17.8 3.8v3.7h-3.7" /></svg>
);
export const IconReceipt = ({ size = 22 }: P) => (
  <svg {...base(size)}><path d="M6 3h12v18l-2-1.4L14 21l-2-1.4L10 21l-2-1.4L6 21Z" /><path d="M9 8h6M9 12h6" /></svg>
);
