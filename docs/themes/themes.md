# Two extra themes for the trainer ride screen

Both themes only change the semantic tokens, the two font roles (`--font-display` for numbers and titles, `--font-body` for everything else) and a few decorative rules. The decorative rules hook onto the Tailwind utilities the app already generates from the tokens: `.bg-panel`, `.bg-panel-raised`, `.bg-zone-1` to `.bg-zone-5`, `.font-display` and `kbd`. If the app uses other class names for panels or numbers, only the selectors change. The `data-theme` values stay `arcade` and `futuristic` as stable keys; the picked names are display names for the theme switcher.

Files: `arcade.css`, `futuristic.css` (paste-ready), `arcade.html`, `futuristic.html` (ride screen at 1440 x 900 with the token swatches below the frame).

## Arcade theme

### Names

1. Insert Coin (pick)
2. High Score
3. Neon Cabinet

I pick Insert Coin: it says arcade in two words and fits the moment you start a ride.

### Mood

A dark cabinet screen at night: near black with a violet cast, warm phosphor white for the numbers, and neon green, amber and red for the power state, the way an old score counter flips colour when you are about to lose a life. Numbers use a tall pixel scoreboard font, panels get square corners with a thin neon frame and a soft magenta halo, and faint scanlines run behind the content but never over it. The glow on digits is tight so the edges stay sharp from the saddle.

### Tokens

| Token | Value | Use |
|---|---|---|
| bg | #07050F | screen background |
| panel | #110C24 | panels |
| panel-raised | #1A1433 | pills, keycaps, tags |
| fg | #FFF8E7 | main text, numbers |
| muted | #B3A6E0 | labels, units |
| accent | #FF3DD8 | ERG dot, links, panel halo |
| border | #3D2C7A | panel frame, keycaps |
| in-range | #3DFF7A | power inside the margin |
| near | #FFB020 | just outside |
| out | #FF3355 | far outside |
| zone-1 | #837AAE | recovery, grey violet |
| zone-2 | #45BCFF | endurance, neon blue |
| zone-3 | #2EE86A | tempo, neon green |
| zone-4 | #FFF04D | threshold, neon yellow |
| zone-5 | #FF6666 | VO2 and above, neon red |
| on-zone | #07050F | text on a zone colour |

### Fonts

- Display: Jersey 10 (Google Fonts), a tall, narrow pixel scoreboard face. I tried Pixelify Sans first and dropped it: its 3, 5 and 8 look alike at a distance. Press Start 2P and Silkscreen are clear but too wide for the 52 px tiles. Jersey 10 has one weight, so the theme turns off faux bold. It renders smaller than Space Grotesk at the same font size; the 220 px power number is still about as tall, but the 26 px workout title reads small.
- Body: Space Mono 400 and 700, a monospace with a terminal feel that stays readable at 13 px.

```html
<link href="https://fonts.googleapis.com/css2?family=Jersey+10&family=Space+Mono:wght@400;700&display=swap" rel="stylesheet">
```

### Decorative effects

```css
/* Screen: deep black with a faint CRT vignette and scanlines */
[data-theme="arcade"] body {
  background-color: var(--bg);
  background-image:
    var(--scanlines),
    radial-gradient(ellipse at center, rgba(61, 44, 122, 0.22) 0%, transparent 70%);
}

/* Panels: square cabinet frame, outer neon line, scanlines behind content */
[data-theme="arcade"] .bg-panel,
[data-theme="arcade"] .bg-panel-raised {
  border-radius: 6px;
  background-image: var(--scanlines);
  box-shadow:
    inset 0 0 0 2px var(--border),
    0 0 0 3px var(--bg),
    0 0 0 4px color-mix(in srgb, var(--accent) 30%, transparent),
    0 0 28px -8px color-mix(in srgb, var(--accent) 45%, transparent);
}
[data-theme="arcade"] .bg-panel-raised {
  box-shadow: inset 0 0 0 1px var(--border);
}

/* Phosphor glow on the big numbers, kept tight so digits stay sharp */
[data-theme="arcade"] .font-display {
  font-synthesis-weight: none; /* Jersey 10 has one weight, no faux bold */
  text-shadow:
    0 0 1px currentColor,
    0 0 14px color-mix(in srgb, currentColor 45%, transparent);
}

/* Zone blocks glow in their own colour; dark text on them gets no glow */
[data-theme="arcade"] .bg-zone-1 { box-shadow: 0 0 26px -6px var(--zone-1); }
[data-theme="arcade"] .bg-zone-2 { box-shadow: 0 0 26px -6px var(--zone-2); }
[data-theme="arcade"] .bg-zone-3 { box-shadow: 0 0 26px -6px var(--zone-3); }
[data-theme="arcade"] .bg-zone-4 { box-shadow: 0 0 26px -6px var(--zone-4); }
[data-theme="arcade"] .bg-zone-5 { box-shadow: 0 0 26px -6px var(--zone-5); }
[data-theme="arcade"] [class*="bg-zone-"] { border-radius: 6px; }
[data-theme="arcade"] [class*="bg-zone-"] .font-display { text-shadow: none; }

/* Keycaps in the shortcut bar look like cabinet buttons */
[data-theme="arcade"] kbd {
  font-family: var(--font-body);
  border-radius: 4px;
  box-shadow: 0 2px 0 var(--border);
}

/* A slow refresh band rolls down the screen once every 9 s.
   It sits behind content and is switched off for reduced motion. */
@keyframes arcade-refresh {
  from { transform: translateY(-20vh); }
  to   { transform: translateY(120vh); }
}
[data-theme="arcade"] body::before {
  content: "";
  position: fixed;
  left: 0;
  right: 0;
  top: 0;
  height: 18vh;
  z-index: -1;
  pointer-events: none;
  background: linear-gradient(to bottom, transparent, rgba(180, 166, 224, 0.05), transparent);
  animation: arcade-refresh 9s linear infinite;
}
@media (prefers-reduced-motion: reduce) {
  [data-theme="arcade"] body::before { animation: none; display: none; }
}
```

### Contrast checks

WCAG 2 contrast ratios, computed from the hex values.

| Pair | Ratio | Result |
|---|---|---|
| fg on bg | 19.11 | pass |
| fg on panel | 18.00 | pass |
| fg on panel-raised | 16.64 | pass |
| muted on bg / panel / panel-raised | 9.10 / 8.57 / 7.93 | pass |
| accent on panel | 6.27 | pass |
| in-range on panel | 14.32 | pass |
| near on panel | 10.42 | pass |
| out on panel | 5.32 | pass |
| out on panel-raised | 4.91 | pass |
| on-zone on zone-1 | 5.17 | pass |
| on-zone on zone-2 | 9.53 | pass |
| on-zone on zone-3 | 12.40 | pass |
| on-zone on zone-4 | 17.18 | pass |
| on-zone on zone-5 | 7.08 | pass |

Zone lightness (CIE L*): zone-1 53.8, zone-5 63.1, zone-2 72.5, zone-3 81.5, zone-4 93.5. Every pair is at least 9 L* apart, so the zones stay apart in greyscale. Zone-5 sits between zone-1 and zone-2 in lightness rather than at the top, because a red cannot be both very light and still read as red; hue carries the step from zone-4 to zone-5.

Power states: in-range green L* 88.9, near amber L* 77.5, out red L* 56.4. They differ in hue (green, amber, red) and out is clearly darker as well.

Scanlines are drawn as a background image behind text, not as an overlay, so they do not lower any of these ratios.

## Futuristic theme

### Names

1. Cryo (pick)
2. Hologrid
3. Vanta Glass

I pick Cryo: short, cold and clean, which is what the palette does.

### Mood

A cockpit HUD seen through cold glass: blue black with a fine grid, panels as dark glass with a hairline cyan rim, a sheen along the top edge and small corner brackets, and numbers in a squared technical face with a soft ice glow. The power state uses mint, amber and coral, so the in-range colour feels calm and the warning colours stand out against the blue. One thin light line sweeps across each panel every few seconds; nothing else moves.

### Tokens

| Token | Value | Use |
|---|---|---|
| bg | #04070C | screen background |
| panel | #0A1220 | glass panels |
| panel-raised | #101B2C | pills, keycaps, tags |
| fg | #E6F3FF | main text, numbers |
| muted | #8CA3BD | labels, units |
| accent | #5CE1FF | ERG dot, links, panel rims, brackets |
| border | #1E3550 | keycaps, profile frame |
| in-range | #5CF5C8 | power inside the margin |
| near | #FFB547 | just outside |
| out | #FF5C7C | far outside |
| zone-1 | #6F8199 | recovery, steel |
| zone-2 | #62B6FF | endurance, sky blue |
| zone-3 | #45E8B0 | tempo, mint |
| zone-4 | #FFF08F | threshold, pale gold |
| zone-5 | #FF6383 | VO2 and above, coral |
| on-zone | #04070C | text on a zone colour |

### Fonts

- Display: Oxanium 600 and 700 (Google Fonts), squared technical numerals with open counters, normal width, so all number sizes fit their tiles. I passed on Orbitron because it is too wide for the 52 px tiles.
- Body: Exo 2 400 to 700, a clean technical sans that holds up at 13 px.

```html
<link href="https://fonts.googleapis.com/css2?family=Oxanium:wght@500;600;700&family=Exo+2:wght@400;500;600;700&display=swap" rel="stylesheet">
```

### Decorative effects

The glass rules set `position: relative` and `overflow: hidden` on `.bg-panel` and `.bg-panel-raised` for the brackets and the sweep. If a panel in the app holds a popover that must overflow it, drop `overflow: hidden` for that panel.

```css
/* Backdrop: fine HUD grid with a cold glow from the top */
[data-theme="futuristic"] body {
  background-color: var(--bg);
  background-image:
    radial-gradient(ellipse 80% 50% at 50% 0%, rgba(92, 225, 255, 0.10), transparent 70%),
    linear-gradient(rgba(92, 225, 255, 0.045) 1px, transparent 1px),
    linear-gradient(90deg, rgba(92, 225, 255, 0.045) 1px, transparent 1px);
  background-size: 100% 100%, 40px 40px, 40px 40px;
}

/* Glass panels: hairline border, faint top sheen, corner brackets */
[data-theme="futuristic"] .bg-panel,
[data-theme="futuristic"] .bg-panel-raised {
  position: relative;
  overflow: hidden;
  background-image: linear-gradient(180deg, rgba(92, 225, 255, 0.07), rgba(92, 225, 255, 0) 45%);
  -webkit-backdrop-filter: blur(10px);
  backdrop-filter: blur(10px);
  box-shadow:
    inset 0 0 0 1px color-mix(in srgb, var(--accent) 22%, transparent),
    inset 0 1px 0 color-mix(in srgb, var(--accent) 45%, transparent),
    0 0 32px -12px color-mix(in srgb, var(--accent) 40%, transparent);
}
[data-theme="futuristic"] .bg-panel::before {
  content: "";
  position: absolute;
  inset: 10px;
  pointer-events: none;
  --c: color-mix(in srgb, var(--accent) 70%, transparent);
  background:
    linear-gradient(var(--c), var(--c)) top left / 18px 1px,
    linear-gradient(var(--c), var(--c)) top left / 1px 18px,
    linear-gradient(var(--c), var(--c)) top right / 18px 1px,
    linear-gradient(var(--c), var(--c)) top right / 1px 18px,
    linear-gradient(var(--c), var(--c)) bottom left / 18px 1px,
    linear-gradient(var(--c), var(--c)) bottom left / 1px 18px,
    linear-gradient(var(--c), var(--c)) bottom right / 18px 1px,
    linear-gradient(var(--c), var(--c)) bottom right / 1px 18px;
  background-repeat: no-repeat;
}

/* Soft cold glow on the big numbers */
[data-theme="futuristic"] .font-display {
  letter-spacing: 0.01em;
  text-shadow: 0 0 22px color-mix(in srgb, currentColor 35%, transparent);
}

/* Zone blocks: solid colour, light rim, halo in their own colour */
[data-theme="futuristic"] .bg-zone-1 { box-shadow: inset 0 1px 0 rgba(255,255,255,0.45), 0 0 30px -8px var(--zone-1); }
[data-theme="futuristic"] .bg-zone-2 { box-shadow: inset 0 1px 0 rgba(255,255,255,0.45), 0 0 30px -8px var(--zone-2); }
[data-theme="futuristic"] .bg-zone-3 { box-shadow: inset 0 1px 0 rgba(255,255,255,0.45), 0 0 30px -8px var(--zone-3); }
[data-theme="futuristic"] .bg-zone-4 { box-shadow: inset 0 1px 0 rgba(255,255,255,0.45), 0 0 30px -8px var(--zone-4); }
[data-theme="futuristic"] .bg-zone-5 { box-shadow: inset 0 1px 0 rgba(255,255,255,0.45), 0 0 30px -8px var(--zone-5); }
[data-theme="futuristic"] [class*="bg-zone-"] .font-display { text-shadow: none; }

[data-theme="futuristic"] kbd {
  font-family: var(--font-body);
  box-shadow: inset 0 1px 0 color-mix(in srgb, var(--accent) 30%, transparent);
}

/* A thin light sweep crosses each panel every 7 s, behind nothing important:
   it is a 1px line at low opacity. Off for reduced motion. */
@keyframes hud-sweep {
  0%   { transform: translateX(-100%); opacity: 0; }
  10%  { opacity: 1; }
  60%  { transform: translateX(100%); opacity: 0; }
  100% { transform: translateX(100%); opacity: 0; }
}
[data-theme="futuristic"] .bg-panel::after {
  content: "";
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 1px;
  pointer-events: none;
  background: linear-gradient(90deg, transparent, var(--accent), transparent);
  animation: hud-sweep 7s ease-in-out infinite;
}
@media (prefers-reduced-motion: reduce) {
  [data-theme="futuristic"] .bg-panel::after { animation: none; opacity: 0; }
}
```

### Contrast checks

| Pair | Ratio | Result |
|---|---|---|
| fg on bg | 17.90 | pass |
| fg on panel | 16.63 | pass |
| fg on panel-raised | 15.33 | pass |
| muted on bg / panel / panel-raised | 7.77 / 7.22 / 6.66 | pass |
| accent on panel | 12.20 | pass |
| in-range on panel | 13.70 | pass |
| near on panel | 10.67 | pass |
| out on panel | 6.31 | pass |
| out on panel-raised | 5.82 | pass |
| on-zone on zone-1 | 5.07 | pass |
| on-zone on zone-2 | 9.28 | pass |
| on-zone on zone-3 | 12.90 | pass |
| on-zone on zone-4 | 17.40 | pass |
| on-zone on zone-5 | 7.08 | pass |

Panel ratios are measured on the flat panel colour. The glass sheen adds at most 7 percent cyan at the top edge, which lightens the panel slightly; fg on the lightest point of the sheen (#102030) is 14.65:1.

Zone lightness (CIE L*): zone-1 53.4, zone-5 63.2, zone-2 71.7, zone-3 83.0, zone-4 94.1. Every pair is at least 8.5 L* apart. As in Insert Coin, zone-5 is darker than zone-2 and zone-3, and its hue (coral) carries the step from zone-4.

Power states: in-range mint L* 87.8, near amber L* 78.9, out coral L* 62.0, three clearly different hues.

## Motion

Each theme has one ambient animation: a faint refresh band rolling down the screen behind the content (Insert Coin, every 9 s) and a 1 px light line sweeping along the top of each panel (Cryo, every 7 s). Both are switched off under `prefers-reduced-motion: reduce`. The scanlines, glows and brackets are static. The block-change pulse from the app keeps working in both themes because it uses the zone tokens.

## Compromises

- Zone-1 is the tightest pair: 5.17:1 in Insert Coin and 5.07:1 in Cryo. Making zone-1 lighter would push it into zone-5's lightness, so I kept it near the 4.5:1 floor.
- Zone lightness does not rise in zone order: zone-5 (red) sits between zone-1 and zone-2. The five values are all distinct, but a rider used to "darker means harder" will not get that cue.
- Insert Coin's pixel font renders smaller than Space Grotesk at the same font size. The big numbers stay large; the workout title at 26 px is the one place it reads small.
