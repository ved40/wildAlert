const base = 'shrink-0';

function Svg({ children, className = 'h-4 w-4', viewBox = '0 0 24 24', ...rest }) {
  return (
    <svg
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`${base} ${className}`}
      {...rest}
    >
      {children}
    </svg>
  );
}

/** Custom WildAlert emblem: botanical shield + beacon pulse */
export function BrandMark({ className = 'h-7 w-7' }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={`${base} ${className}`}>
      <rect width="32" height="32" rx="9" className="fill-forest-700" />
      <path
        d="M9 19.5C9 13.5 13 9 22.5 9.5C22.5 19 18 23 12.5 23C10.5 23 9 21.5 9 19.5Z"
        className="fill-forest-100/20 stroke-white"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M9.5 22.5L16.5 15.5" className="stroke-white" strokeWidth="1.75" strokeLinecap="round" />
      <circle cx="22.5" cy="9.5" r="2.2" className="fill-amber-400" />
    </svg>
  );
}

export const CameraIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M14.5 4h-5L7.5 6.5H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2h-3.5L14.5 4Z" />
    <circle cx="12" cy="13" r="3.5" />
  </Svg>
);

export const UploadIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" y1="3" x2="12" y2="15" />
  </Svg>
);

export const MapPinIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
    <circle cx="12" cy="10" r="3" />
  </Svg>
);

export const CrosshairIcon = ({ className }) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="7" />
    <line x1="12" y1="2" x2="12" y2="5" />
    <line x1="12" y1="19" x2="12" y2="22" />
    <line x1="2" y1="12" x2="5" y2="12" />
    <line x1="19" y1="12" x2="22" y2="12" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
  </Svg>
);

export const AlertTriangleIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
    <line x1="12" y1="9" x2="12" y2="13" />
    <line x1="12" y1="17" x2="12.01" y2="17" />
  </Svg>
);

export const ShieldCheckIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
    <path d="m9 12 2 2 4-4" />
  </Svg>
);

export const ScanIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M3 7V5a2 2 0 0 1 2-2h2" />
    <path d="M17 3h2a2 2 0 0 1 2 2v2" />
    <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
    <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
    <line x1="7" y1="12" x2="17" y2="12" />
  </Svg>
);

export const RefreshIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5" />
    <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
    <path d="M16 16h5v5" />
  </Svg>
);

export const TrashIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M3 6h18" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" />
    <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </Svg>
);

export const CheckIcon = ({ className }) => (
  <Svg className={className}>
    <polyline points="20 6 9 17 4 12" />
  </Svg>
);

export const ExternalLinkIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    <polyline points="15 3 21 3 21 9" />
    <line x1="10" y1="14" x2="21" y2="3" />
  </Svg>
);

export const PhoneIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92Z" />
  </Svg>
);

export const MenuIcon = ({ className }) => (
  <Svg className={className}>
    <line x1="4" y1="6" x2="20" y2="6" />
    <line x1="4" y1="12" x2="20" y2="12" />
    <line x1="4" y1="18" x2="20" y2="18" />
  </Svg>
);

export const CloseIcon = ({ className }) => (
  <Svg className={className}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </Svg>
);

export const SlidersIcon = ({ className }) => (
  <Svg className={className}>
    <line x1="4" y1="21" x2="4" y2="14" />
    <line x1="4" y1="10" x2="4" y2="3" />
    <line x1="12" y1="21" x2="12" y2="12" />
    <line x1="12" y1="8" x2="12" y2="3" />
    <line x1="20" y1="21" x2="20" y2="16" />
    <line x1="20" y1="12" x2="20" y2="3" />
    <line x1="2" y1="14" x2="6" y2="14" />
    <line x1="10" y1="8" x2="14" y2="8" />
    <line x1="18" y1="16" x2="22" y2="16" />
  </Svg>
);

export const ChevronLeftIcon = ({ className }) => (
  <Svg className={className}><polyline points="15 18 9 12 15 6" /></Svg>
);

export const ChevronRightIcon = ({ className }) => (
  <Svg className={className}><polyline points="9 18 15 12 9 6" /></Svg>
);

export const BellIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
  </Svg>
);

export const DownloadIcon = ({ className }) => (
  <Svg className={className}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="7 10 12 15 17 10" />
    <line x1="12" y1="15" x2="12" y2="3" />
  </Svg>
);

export const PrinterIcon = ({ className }) => (
  <Svg className={className}>
    <polyline points="6 9 6 2 18 2 18 9" />
    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
    <rect x="6" y="14" width="12" height="8" />
  </Svg>
);

export const GlobeIcon = ({ className }) => (
  <Svg className={className}>
    <circle cx="12" cy="12" r="10" />
    <line x1="2" y1="12" x2="22" y2="12" />
    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
  </Svg>
);

export const WifiOffIcon = ({ className }) => (
  <Svg className={className}>
    <line x1="2" y1="2" x2="22" y2="22" />
    <path d="M8.5 16.5a5 5 0 0 1 7 0" />
    <path d="M2 8.82a15 15 0 0 1 4.17-2.65" />
    <path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76" />
    <path d="M16.85 11.25a10 10 0 0 1 2.22 1.68" />
    <path d="M5 12.859a10 10 0 0 1 5.17-2.69" />
    <line x1="12" y1="20" x2="12.01" y2="20" />
  </Svg>
);

/** Clean vector species icons replacing OS emojis */
export function SpeciesIcon({ species, className = 'h-4 w-4' }) {
  switch (species) {
    case 'bird':
      return (
        <Svg className={className}>
          <path d="M16 7h.01" />
          <path d="M3.4 18H12a8 8 0 0 0 8-8V7a4 4 0 0 0-7.28-2.3L2 20" />
          <path d="m20 7 2 .5-2 .5" />
          <path d="M10 18v3" />
          <path d="M14 17.75V21" />
          <path d="M7 18a6 6 0 0 0 3.84-10.61" />
        </Svg>
      );
    case 'mammal':
      return (
        <Svg className={className}>
          <circle cx="11" cy="4" r="1.5" />
          <circle cx="18" cy="8" r="1.5" />
          <circle cx="6" cy="8" r="1.5" />
          <circle cx="15" cy="4" r="1.5" />
          <path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z" />
        </Svg>
      );
    case 'reptile':
      return (
        <Svg className={className}>
          <path d="M4 18c0-3 2.5-4.5 5-4.5s4.5 1.5 7 1.5c2.2 0 4-1.3 4-3.5S18.2 8 16 8c-2 0-3.5 1.2-3.5 3" />
          <path d="M19 6.5 21 5" />
          <circle cx="17.5" cy="9.5" r="0.7" fill="currentColor" stroke="none" />
          <path d="M4 18c0 1.5 1.5 2.5 3.5 2.5H15" />
        </Svg>
      );
    case 'amphibian':
      return (
        <Svg className={className}>
          <circle cx="8" cy="8" r="2" />
          <circle cx="16" cy="8" r="2" />
          <path d="M5 13c0-2.5 3-4 7-4s7 1.5 7 4c0 3.5-3 6-7 6s-7-2.5-7-6Z" />
          <path d="M6 17 3.5 20" />
          <path d="M18 17 20.5 20" />
        </Svg>
      );
    case 'marine':
      return (
        <Svg className={className}>
          <path d="M2 12c2.5-4 6-6 10-6s7.5 2 10 6c-2.5 4-6 6-10 6s-7.5-2-10-6Z" />
          <circle cx="16.5" cy="11.5" r="0.8" fill="currentColor" stroke="none" />
          <path d="M22 12 20 9.5v5L22 12Z" />
          <path d="M9 9.5a5 5 0 0 0 0 5" />
        </Svg>
      );
    default:
      return (
        <Svg className={className}>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.5a2.5 2.5 0 0 1 4.8.8c0 1.7-2.3 2.2-2.3 3.7" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </Svg>
      );
  }
}
