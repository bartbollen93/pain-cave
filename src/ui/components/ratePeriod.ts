// One period of a rate icon's animation in ms for a rate per minute, or null when there is nothing to move to.
export function periodMs(perMin: number | null): number | null {
  return perMin && perMin > 0 ? Math.round(60000 / perMin) : null
}
