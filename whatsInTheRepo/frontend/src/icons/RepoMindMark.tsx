interface RepoMindMarkProps {
  className?: string
}

export function RepoMindMark({ className }: RepoMindMarkProps) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      viewBox="0 0 24 24"
    >
      <path
        d="m12 2.75 9.25 9.25L12 21.25 2.75 12 12 2.75Z"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path d="m12 8.5 3.5 3.5-3.5 3.5L8.5 12 12 8.5Z" fill="currentColor" />
    </svg>
  )
}
