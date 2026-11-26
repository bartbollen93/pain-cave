# Neon theme for the trainer ride screen

Like Insert Coin and Cryo, this theme only changes the semantic tokens, the two font roles and a few decorative rules hooked onto `.bg-panel`, `.bg-panel-raised`, `.bg-zone-1` to `.bg-zone-5`, `.font-display` and `kbd`. The `data-theme` key is `neon`; the picked name is the display name for the theme switcher.

Files: `neon.css` (paste-ready), `neon.html` (ride screen at 1440 x 900 with the token swatches below the frame, same layout block and numbers as `arcade.html` and `futuristic.html`), `neon.png` (headless Chrome screenshot).

## Names

1. Open Late (pick)
2. Afterglow
3. Night Sign

I pick Open Late: it is the phrase you read in a lit tube on a shop window at night, and it fits the late evening ride on the trainer. Afterglow is a good second but sounds like a cool-down, not a ride.

## Mood

A neon sign hanging on a dark wall after closing time. The wall is warm black with a plum cast, and each panel is framed by a bent glass tube in rose pink: a near-white core inside coloured glass, a tight glow around the glass and a wide, faint halo that bleeds onto the wall behind. At the lower left bend of every panel the tube breaks for its electrode, the small gap every real bent tube has. Numbers are set in a rounded monoline face whose strokes look like bent tube, warm white or state colour, with a soft halo behind them that starts wide and faint so the digits stay crisp. The heart rate block is a lit lightbox whose halo grows with the zone. When the screen loads the tubes catch like a sign being switched on, then they hum: a slow breathing of the halo with one faint dip every 11 seconds. Text never moves or dims.

## Tokens

| Token | Value | Use |
|---|---|---|
| bg | #0F0A0D | the wall, warm black |
| panel | #1A1218 | panels inside the tube |
| panel-raised | #261A23 | pills, keycaps, tags |
| fg | #FFF3F7 | main text, numbers, warm white |
| muted | #CDAFC2 | labels, units, dusty rose |
| accent | #FF4FA3 | the tube, ERG dot, wall halo |
| border | #4A2B40 | keycaps, profile frame |
| in-range | #5CFF8F | power inside the margin |
| near | #FFC93C | just outside, sodium yellow |
| out | #FF4B2B | far outside, neon gas orange red |
| zone-1 | #A39DAD | recovery, unlit grey glass |
| zone-2 | #74C0FF | endurance, argon blue |
| zone-3 | #63E89E | tempo, green |
| zone-4 | #FFEE55 | threshold, yellow |
| zone-5 | #FF2E2E | VO2 and above, full red |
| on-zone | #0F0A0D | text on a zone colour |

## Fonts

- Display: Quicksand 600 and 700 (Google Fonts). A rounded monoline face with round terminals, so the digits read as bent tube without being a decorative neon face. The 1 has a clear flag, 3, 5 and 8 have open, distinct shapes, and it fits the 52 px tiles at normal width. I passed on Monoton and other tube display faces: they look like neon but their numbers break apart at riding distance. Comfortaa was the other candidate; it is wider and its geometric 6 and 9 are closer to 0.
- Body: Manrope 400 to 700, a neutral grotesque that stays readable at 13 px and keeps the tube look for the numbers alone.

```html
<link href="https://fonts.googleapis.com/css2?family=Quicksand:wght@500;600;700&family=Manrope:wght@400;500;600;700&display=swap" rel="stylesheet">
```

## Decorative effects

The tube rules set `position: relative` on `.bg-panel` and draw the tube on `::before` and the electrode gap on `::after`. The tube uses inset rings that cover only the outer 2 px of the panel and outset shadows, which never paint inside the box, so the tube light never sits on text. If a panel in the app already uses `::before` or `::after`, move the tube to a wrapper. Panels must not have `overflow: hidden`, or the halo is clipped.

- Wall: warm black with two faint rose washes where the panels hang and a darker floor towards the bottom. No grid, no scanlines, no texture.
- Panel tube: 1 px near-white core centred in a 4 to 5 px rose tube on the panel edge, 24 px rounded bends, glow of 8 px, wall halo of 36 px and 90 px at 26 and 11 percent. A faint pink spill on the inner edge of the panel sits below the content.
- Electrode gap: a 22 px break in the tube at the lower left bend with two bright tube ends.
- Pills, tags, keycaps: a thin single rose line with a 12 px halo, no animation.
- Numbers: two wide halos at 38 and 18 percent of the number's own colour, no tight shadow on the glyph edge. Zone blocks drop the halo on their dark text.
- Zone blocks: lightboxes with a 1 px white rim and a halo that grows with the zone, from 6 px at zone 1 to 56 px plus 8 px spread at zone 5.

```css
[data-theme="neon"] .bg-panel::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  box-shadow:
    inset 0 0 0 1px var(--tube-core),
    0 0 0 1px var(--tube-core),
    inset 0 0 0 2px var(--accent),
    0 0 0 2.5px var(--accent),
    0 0 8px 2px color-mix(in srgb, var(--accent) 65%, transparent),
    0 0 36px 4px color-mix(in srgb, var(--accent) 26%, transparent),
    0 0 90px 12px color-mix(in srgb, var(--accent) 11%, transparent);
  animation:
    neon-strike 2.4s steps(1, end) 1,
    neon-hum 11s ease-in-out 2.4s infinite;
}
```

The full set of rules is in `neon.css`.

## Motion

Both animations run on the tube pseudo element only, never on text or on the zone blocks.

- Strike: once on load, 2.4 s, the tube light steps through 15, 60, 35, 85, 60 and 100 percent, about two and a half changes per second, never down to zero.
- Hum: an 11 s loop that breathes the tube light between 100 and 86 percent, with one 0.2 s dip to 78 percent near the end of each loop.

Under `prefers-reduced-motion: reduce` both are off and the tube stays at full light. The block-change pulse in the app keeps working because it uses the zone tokens.

## Contrast checks

WCAG 2 contrast ratios, computed from the hex values.

| Pair | Ratio | Result |
|---|---|---|
| fg on bg | 18.15 | pass |
| fg on panel | 16.98 | pass |
| fg on panel-raised | 15.48 | pass |
| fg on the pink spill at its strongest (#4C1F37, bound) | 12.46 | pass |
| muted on bg / panel / panel-raised | 9.82 / 9.19 / 8.38 | pass |
| muted on the pink spill at its strongest | 6.74 | pass |
| accent on bg / panel / panel-raised | 6.45 / 6.03 / 5.50 | pass |
| in-range on panel | 14.13 | pass |
| near on panel | 11.95 | pass |
| out on panel | 5.50 | pass |
| out on panel-raised | 5.02 | pass |
| on-zone on zone-1 | 7.46 | pass |
| on-zone on zone-2 | 10.03 | pass |
| on-zone on zone-3 | 12.68 | pass |
| on-zone on zone-4 | 16.47 | pass |
| on-zone on zone-5 | 5.31 | pass |

The spill bound assumes 22 percent accent over the panel, more than the inset shadow ever reaches; text sits at least 20 px from the edge where the spill is already much fainter.

Zones (CIE L* and LCH chroma):

| Zone | L* | Chroma | Halo |
|---|---|---|---|
| zone-1 | 65.7 | 9.2 | 6 px |
| zone-2 | 75.2 | 38.7 | 18 px |
| zone-3 | 83.4 | 58.7 | 28 px |
| zone-4 | 93.0 | 73.8 | 40 px |
| zone-5 | 55.5 | 91.3 | 56 px |

Intensity rises strictly from zone 1 to zone 5: chroma goes from a grey, unlit tube to full red, and the halo grows at every step. Lightness rises from zone 1 to zone 4. Zone 5 is the one exception: a red cannot be lighter than yellow and still read as red, so I put it below zone 1 (10.2 L* lower) rather than between zone 1 and zone 2 as Insert Coin and Cryo do. Every pair is at least 8.2 L* apart (zone-2 to zone-3 is the tightest), so the zones stay apart in greyscale.

Power states: in-range green L* 89.8, near yellow L* 83.6, out orange red L* 58.5. Three different hues, and out is clearly darker.

## Differences from Insert Coin and Cryo

| | Insert Coin | Cryo | Open Late |
|---|---|---|---|
| Base | violet black screen | blue black glass | warm plum black wall |
| Panel edge | square cabinet frame, thin outer line | hairline cyan rim, corner brackets | thick rose tube with white core, round bends, electrode gap |
| Light | phosphor glow on digits | cold sheen on glass | wide halo bleeding onto the wall around every panel |
| Backdrop | scanlines and CRT vignette | HUD grid | plain wall with soft pink washes |
| Numbers | pixel scoreboard face | squared technical face | rounded monoline tube face |
| Motion | refresh band rolling down | 1 px sweep on panel tops | tubes strike on load, then a slow hum |
| Zones | lightness order 1, 5, 2, 3, 4 | same as Insert Coin | lightness rises 1 to 4, chroma and halo rise 1 to 5 |

## Compromises

- Zone 5 breaks the lightness order: it is the darkest zone, carried by the strongest chroma and the biggest halo. A rider who reads "lighter means harder" gets that cue for zones 1 to 4 only.
- Zone 2 and zone 3 are 8.2 L* apart, a little closer than the 9 L* minimum in Insert Coin.
- Out (#FF4B2B) and the accent tube (#FF4FA3) have almost the same lightness (ratio 1.10) and are told apart by hue alone. When power is far out of range the number turns orange red inside a pink tube. For riders with a red weakness these two can look alike; the margin bar position and the scale label still carry the state.
- In-range and near are 6.2 L* apart, so in greyscale they lean on hue (green and yellow), as in the other two themes.
- The wall halo spreads up to about 100 px. Wrappers around panels with their own background or `overflow: hidden` clip it.
