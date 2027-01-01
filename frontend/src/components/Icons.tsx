interface IconProps {
  className?: string;
  style?: React.CSSProperties;
}

export function IconUpload({ className = "w-4 h-4", style }: IconProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M10 13V3m0 0L6.5 6.5M10 3l3.5 3.5" strokeLinecap="square" />
      <path d="M3 13v4h14v-4" strokeLinecap="square" />
    </svg>
  );
}

export function IconFile({ className = "w-4 h-4", style }: IconProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M4 2.5h8l4 4v11H4v-15z" strokeLinejoin="miter" />
      <path d="M12 2.5v4h4" strokeLinejoin="miter" />
    </svg>
  );
}

export function IconDownload({ className = "w-4 h-4", style }: IconProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M10 3v10m0 0l-3.5-3.5M10 13l3.5-3.5" strokeLinecap="square" />
      <path d="M3 15v2h14v-2" strokeLinecap="square" />
    </svg>
  );
}

export function IconAlert({ className = "w-4 h-4", style }: IconProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M10 2.5L2 17h16L10 2.5z" strokeLinejoin="miter" />
      <path d="M10 8v4.5M10 14.5v.5" strokeLinecap="square" />
    </svg>
  );
}

export function IconCheck({ className = "w-4 h-4", style }: IconProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M3 3h14v14H3V3z" />
      <path d="M6.5 10.2l2.3 2.3 4.7-5" strokeLinecap="square" />
    </svg>
  );
}

export function IconChevron({ className = "w-4 h-4", style }: IconProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M6 8l4 4 4-4" strokeLinecap="square" />
    </svg>
  );
}

export function IconSun({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <rect x="7" y="7" width="6" height="6" />
      <path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M15.7 4.3l-1.4 1.4M5.7 14.3l-1.4 1.4" />
    </svg>
  );
}

export function IconMoon({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M15.5 12.7A6.5 6.5 0 017.3 4.5a6.5 6.5 0 108.2 8.2z" />
    </svg>
  );
}

export function IconRefresh({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M16 10a6 6 0 11-1.76-4.24" strokeLinecap="square" />
      <path d="M16 3v3.5h-3.5" strokeLinecap="square" />
    </svg>
  );
}

export function IconEye({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M2 10s3-5 8-5 8 5 8 5-3 5-8 5-8-5-8-5z" />
      <rect x="8.25" y="8.25" width="3.5" height="3.5" />
    </svg>
  );
}

export function IconCube({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M10 2l7 4v8l-7 4-7-4V6l7-4z" strokeLinejoin="miter" />
      <path d="M3 6l7 4 7-4M10 10v8" strokeLinejoin="miter" />
    </svg>
  );
}

export function IconScan({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M3 7V3h4M13 3h4v4M17 13v4h-4M7 17H3v-4" strokeLinecap="square" />
      <path d="M3 10h14" strokeLinecap="square" />
    </svg>
  );
}

export function IconTest({ className = "w-4 h-4" }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M7 3h6M8.5 3v5L4 16.5h12L11.5 8V3" strokeLinejoin="miter" />
      <path d="M6.5 13h7" strokeLinecap="square" />
    </svg>
  );
}

export function IconShield({ className = "w-4 h-4", style }: IconProps) {
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      aria-hidden="true"
    >
      <path d="M10 2.5l6.5 2.5v5.5c0 3.7-2.7 6.1-6.5 7-3.8-.9-6.5-3.3-6.5-7V5L10 2.5z" />
    </svg>
  );
}
