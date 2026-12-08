// Tavin Terminal mark: a purple "T" on a rounded tile.
export function LogoMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="8" fill="rgb(var(--accent))" />
      <path d="M9 9.5h14v3.6h-5.1V23h-3.8v-9.9H9z" fill="#fff" />
    </svg>
  );
}
