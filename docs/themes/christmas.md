# Christmas theme for the trainer ride screen

Like Insert Coin, Cryo and Open Late, this theme only changes the semantic tokens, the two font roles and a few decorative rules hooked onto `.bg-panel`, `.bg-panel-raised`, `.bg-zone-1` to `.bg-zone-5`, `.font-display` and `kbd`. The `data-theme` key is `christmas`; the picked name is the display name for the theme switcher.

Files: `christmas.css` (paste-ready), `christmas.html` (ride screen at 1440 x 900 with the token swatches below the frame, same layout block and numbers as the other three), `christmas.png` (headless Chrome screenshot, reduced motion, so the snow is caught still).

## Names

1. Sleigh Ride (pick)
2. Silent Night
3. Winter Lights

I pick Sleigh Ride: it is a ride, it says Christmas without a single decoration word, and it has some pace in it. Silent Night is lovely but reads as a cool-down. Winter Lights is the safest and would also work in January.

## Mood

A pine tree outside on a clear winter night. The screen is a blue-green night sky, a little lighter towards the horizon, with a faint snow drift along the bottom edge and small flakes falling slowly behind everything. Panels are deep pine with a frosted rim and a warm light falling on them from above, because a string of fairy lights in red, gold, green and blue hangs along the top edge of each one. Numbers are set in a warm serif, the kind used on a Christmas card, in snow white or the state colour, with a soft candle glow behind them. Zone blocks are solid colour with a snow white rim on top.

I kept it to one festive idea per layer (snow behind, lights on the edge, warm type in front) and stayed away from holly, baubles, Santa or candy cane stripes: they would fight the numbers for attention and look cheap after the first ride.

## Tokens

| Token | Value | Use |
|---|---|---|
| bg | #0B1418 | winter night |
| panel | #12231D | pine panels |
| panel-raised | #1A3028 | pills, keycaps, tags |
| fg | #FFF8EC | main text, numbers, snow white |
| muted | #B9CBBE | labels, units, frosted sage |
| accent | #F4C95D | ERG dot, links, tag edges, string light gold |
| border | #2E4A3E | keycaps, profile frame |
| in-range | #8CF0A8 | power inside the margin |
| near | #FFA94D | just outside, tangerine |
| out | #FF5C5C | far outside, cranberry |
| zone-1 | #93A0A8 | recovery, frost grey |
| zone-2 | #72BCEE | endurance, ice blue |
| zone-3 | #82EAAB | tempo, pine green |
| zone-4 | #FFF08A | threshold, candle yellow |
| zone-5 | #F0484D | VO2 and above, cranberry red |
| on-zone | #0B1418 | text on a zone colour |

The four bulb colours on the light strand (#FF7A7A, #FFD66B, #86E8A0, #86CCFF) are separate custom properties. They are decoration only and never carry power or zone state.

## Fonts

- Display: Fraunces 600 and 700 (Google Fonts), a warm, soft serif with the feel of a Christmas card. Its default optical sizing switches to a hairline display cut at 220 px, which made the diagonal of the 4 too thin to read from the saddle, so the theme pins the optical size to 36. The 1 has a clear flag and 3, 8 and 9 stay distinct at tile size. I passed on the decorative Christmas faces (Mountains of Christmas and similar): their numbers fall apart at riding distance.
- Body: Figtree 400 to 700, a friendly geometric sans that stays readable at 13 px and lets the serif carry the mood on its own.

```html
<link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Figtree:wght@400;500;600;700&display=swap" rel="stylesheet">
```

## Decorative effects

The full rules are in `christmas.css`. The panel rules set `position: relative` on `.bg-panel` and draw the light strand on `::after`. Panels must not have `overflow: hidden`, or the strand is clipped where it sits on the top edge.

- Backdrop: a vertical gradient from #0B1418 to #12222A and two faint white ellipses along the bottom as a snow drift, at most 7 percent white.
- Snowfall: two tiled layers of small flakes on a fixed sheet behind the content. The sheet is 480 px taller than the screen and slides down 480 px in 40 s with `transform` only, which is one full cycle of both tiles (2 x 240 px, 3 x 160 px), so the loop has no seam and the browser does not repaint the screen every frame.
- Panels: 20 px corners, a 1 px frosted rim, a brighter top edge, a faint gold light from above (6 percent) and a soft drop shadow.
- Light strand: a dark 1.5 px wire 28 px in from each side of the panel top, with a bulb every 38 px in red, gold, green and blue and a small warm glow. It sits on the panel edge, above the padding, so it never covers text.
- Pills, tags, keycaps: a thin gold edge at 35 percent.
- Numbers: one wide, faint halo at 28 percent of the number's own colour, no tight shadow on the glyph edge. Zone blocks drop it.
- Zone blocks: solid colour, a 2 px snow white top rim and a halo in their own colour that grows from 22 px at zone 1 to 38 px at zone 5.

## Motion

- Snowfall: 40 s linear loop on the backdrop sheet, behind all content.
- Twinkle: a 6 s loop on the light strand between 100 and 72 percent, never off.

Nothing on text or zone blocks moves. Under `prefers-reduced-motion: reduce` both loops stop: the flakes stay as a still pattern and the strand stays at full light. The block-change pulse in the app keeps working because it uses the zone tokens.

## Contrast checks

WCAG 2 contrast ratios, computed from the hex values.

| Pair | Ratio | Result |
|---|---|---|
| fg on bg / panel / panel-raised | 17.64 / 15.49 / 13.28 | pass |
| muted on bg / panel / panel-raised | 10.95 / 9.62 / 8.25 | pass |
| fg and muted on the lightest drift point (#233139) | 12.67 / 7.87 | pass |
| fg and muted on the gold light at the panel top (#202D21) | 13.64 / 8.47 | pass |
| accent on panel / panel-raised | 10.41 / 8.92 | pass |
| in-range on panel / panel-raised | 11.80 / 10.11 | pass |
| near on panel / panel-raised | 8.59 / 7.37 | pass |
| out on panel | 5.40 | pass |
| out on panel-raised | 4.63 | pass |
| on-zone on zone-1 | 6.95 | pass |
| on-zone on zone-2 | 9.00 | pass |
| on-zone on zone-3 | 12.69 | pass |
| on-zone on zone-4 | 16.04 | pass |
| on-zone on zone-5 | 5.09 | pass |

The flakes are at most 55 percent white and 3 px wide, behind content. A flake can pass behind a muted label for a moment; it never sits on the big numbers because those are inside panels, which are opaque.

Zone lightness (CIE L*): zone-5 55.8, zone-1 65.1, zone-2 73.4, zone-3 85.3, zone-4 94.1. Lightness rises from zone 1 to zone 4 and every pair is at least 8.3 L* apart (zone-1 to zone-2 is the tightest), so the zones stay apart in greyscale. As in Open Late, zone 5 sits below zone 1 because a red cannot be lighter than yellow and still read as red; hue and the largest halo carry the step to zone 5.

Power states: in-range green L* 87.4, near tangerine L* 76.2, out cranberry L* 61.4. Three different hues, and out is clearly darker.

## Differences from the other themes

| | Insert Coin | Cryo | Open Late | Sleigh Ride |
|---|---|---|---|---|
| Base | violet black screen | blue black glass | warm plum black wall | blue-green winter night |
| Panel edge | square cabinet frame | hairline cyan rim, brackets | rose tube with white core | frosted rim with a string of lights on top |
| Backdrop | scanlines and CRT vignette | HUD grid | plain wall with pink washes | falling snow and a drift at the bottom |
| Numbers | pixel scoreboard face | squared technical face | rounded monoline face | warm serif |
| Motion | refresh band rolling down | 1 px sweep on panel tops | strike on load, slow hum | slow snowfall, twinkling lights |

## Seasonal switching

The theme switcher cycles through every theme, so a Christmas theme would show up in the cycle all year. I would add it as a normal theme and leave the choice to the rider, without switching it on automatically in December: an automatic switch overrides a choice the rider made and changes fonts mid-season without warning. If you want it to feel seasonal, the cheaper option is to only include `christmas` in `THEMES` from 1 December to 6 January, and fall back to `dark` in `normalizeTheme` outside that window. That hidden cost: a rider who saved `christmas` silently loses it on 7 January.

## Compromises

- Accent gold (#F4C95D) and near tangerine (#FFA94D) are close (ratio 1.21 between them). They never share a role: the accent is on the ERG dot and tag edges, near only colours the power number and bar. The bar position and the scale label still carry the state.
- The red and green bulbs are the same hues as out and in-range. They are 8 px dots on the panel edge and never next to the power number, but a rider who glances at the edge could read them as state for a moment.
- out on panel-raised is 4.63:1, just above the 4.5:1 floor. On panels it is 5.40:1.
- Fraunces is a serif with soft, uneven strokes. It reads well at the number sizes (52 px and up); the 26 px workout title is the smallest place it is used.
- The snowfall runs for the whole ride. On a slow laptop the compositor cost is small because it uses `transform`, but riders who find it distracting have to turn on reduced motion in the OS; there is no in-app toggle for it.
