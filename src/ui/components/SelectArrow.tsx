// The arrow on every dropdown. The select itself drops the browser arrow (appearance-none) and makes room with pr-9,
// so dropdowns look the same in every browser and theme. Wrap both in a relative element.
export function SelectArrow() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted">
      <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
