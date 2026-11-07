interface BranchGraphProps {
  className?: string;
}

export function BranchGraph({ className }: BranchGraphProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 360 240"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <g stroke="var(--rm-outline)">
        <path d="M0 36h82c58 0 48 84 110 84H319M0 120H192" />
        <path d="M0 212h102c65 0 58-92 126-92" />
        <path d="M0 166h50c43 0 42-46 97-46M0 78h38c36 0 36-42 72-42h49" />
        <g fill="var(--rm-canvas)">
          <circle cx="82" cy="36" r="6" />
          <circle cx="159" cy="36" r="6" />
          <circle cx="50" cy="166" r="6" />
          <circle cx="102" cy="212" r="6" />
          <circle cx="37" cy="78" r="6" />
        </g>
      </g>
      <g stroke="currentColor" strokeWidth="3">
        <path d="M0 120h94c54 0 54 52 103 52h23c51 0 52-52 99-52h41" />
        <g fill="var(--rm-canvas)">
          <circle cx="62" cy="120" r="7" />
          <circle cx="207" cy="172" r="7" />
          <circle cx="319" cy="120" r="9" />
        </g>
      </g>
      <circle cx="319" cy="120" r="4" fill="currentColor" />
    </svg>
  );
}
