// Shared button styles. A screen adds its own size (padding, radius, text) next to a kind.
// Hover never changes size: only colour, border colour, shadow and a 1px press shift.
// Theme CSS (src/theme/themes) hooks into the `btn` marker and `btn-primary|secondary|danger`.

export const BUTTON = 'btn'

// The shared behaviour (cursor, press shift, focus ring, disabled) without a colour kind.
export const BUTTON_BASE = [
  BUTTON,
  'border',
  'cursor-pointer',
  'transition duration-150 ease-out',
  'motion-reduce:transition-none',
  'active:translate-y-px motion-reduce:active:translate-y-0',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'disabled:cursor-not-allowed disabled:opacity-50 disabled:translate-y-0',
].join(' ')

const LIFT = 'hover:bg-[color-mix(in_oklab,var(--panel-raised)_85%,var(--fg))]'

export const BUTTON_PRIMARY = [
  BUTTON_BASE,
  'btn-primary border-transparent bg-accent text-bg',
  'hover:brightness-110 hover:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_35%,transparent)]',
  'disabled:hover:brightness-100 disabled:hover:shadow-none',
].join(' ')

export const BUTTON_SECONDARY = [
  BUTTON_BASE,
  'btn-secondary border-border bg-panel-raised text-fg',
  `${LIFT} hover:border-accent`,
  'disabled:hover:border-border disabled:hover:bg-panel-raised',
].join(' ')

export const BUTTON_DANGER = [
  BUTTON_BASE,
  'btn-danger border-out bg-panel-raised text-out',
  'hover:bg-out hover:text-bg hover:shadow-[0_0_0_3px_color-mix(in_oklab,var(--out)_30%,transparent)]',
  'disabled:hover:bg-panel-raised disabled:hover:text-out disabled:hover:shadow-none',
].join(' ')

// The final confirm step (Yes, delete / Yes, discard): solid out fill, text-bg on it.
export const BUTTON_DANGER_SOLID = [
  BUTTON_BASE,
  'btn-danger btn-danger-solid border-out bg-out text-bg',
  'hover:brightness-110 hover:shadow-[0_0_0_3px_color-mix(in_oklab,var(--out)_35%,transparent)]',
  'disabled:hover:brightness-100 disabled:hover:shadow-none',
].join(' ')

// A quiet action next to the main one on a row (Delete next to Ride): muted text, no fill until hover.
export const BUTTON_GHOST = [
  BUTTON_BASE,
  'btn-ghost border-transparent bg-transparent text-muted',
  `${LIFT} hover:text-fg`,
  'disabled:hover:bg-transparent disabled:hover:text-muted',
].join(' ')
