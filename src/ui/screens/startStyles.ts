import { BUTTON_DANGER_SOLID, BUTTON_GHOST, BUTTON_PRIMARY, BUTTON_SECONDARY } from '../components/buttons'

export const LABEL = 'text-sm font-semibold uppercase tracking-[0.08em] text-muted'
// One size for every button on the screen, so buttons in neighbouring cards share a height.
export const SIZE = 'inline-flex min-h-10 items-center whitespace-nowrap justify-center rounded-[10px] px-4 text-sm font-semibold'
export const SECONDARY = `${BUTTON_SECONDARY} ${SIZE}`
export const DANGER = `${BUTTON_DANGER_SOLID} ${SIZE}`
export const PRIMARY = `${BUTTON_PRIMARY} ${SIZE}`
export const RIDE = `${BUTTON_PRIMARY} ${SIZE} min-w-24`
// Device cards and workout rows share this, so the first of each column starts on one line.
export const CARD = 'theme-card rounded-2xl bg-panel px-5 py-4 min-h-24'
export const LIST = 'flex flex-col gap-3'
export const TITLE_ROW = 'flex h-10 items-center justify-between gap-4'
// The theme dropdown in the header: the same height and corners as the buttons next to it.
export const THEME_FIELD = 'min-h-10 cursor-pointer rounded-[10px] border border-border bg-panel-raised px-3 text-sm font-semibold text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
// A list as one card with divided rows, so a long list reads as one block and its columns line up.
export const LIST_CARD = 'theme-card flex flex-col divide-y divide-border rounded-2xl bg-panel'
export const LIST_ROW = 'flex min-h-24 flex-wrap items-center gap-5 px-5 py-4'
export const GHOST = `${BUTTON_GHOST} ${SIZE}`
