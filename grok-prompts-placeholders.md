# Grok prompts: pages that still have placeholder art

Pages below still use PIL-drawn placeholder logos (flat shapes, no polish). Checked by looking at every `mes.fm/<slug>/img/logo.png` on 2026-10-31 and comparing with the CLAUDE.md "placeholder until Grok art lands" notes. Ordered roughly by traffic / importance. Every tool needs two images: an icon and a share image.

## How to import

1. Generate each image in Grok and save it to `~/Downloads/` with the exact file name shown above its prompt (`<slug>-icon.jpg`, `<slug>-share.jpg`).
2. Run `python3 import_grok_art.py <slug> --apply` (it writes `mes.fm/<slug>/img/logo.png` 512, `logo-big.png` 1200x630 and `mes.fm/img/<slug>-logo.png` 352; dry-runs without `--apply`).
3. Bump the `?v=` on the tool's card in `mes.fm/calculators.html` or `mes.fm/tools.html`, then commit.

Style for every prompt: bold, flat-ish modern app-icon look, one strong symbol, rounded-square tile filled edge to edge with the tool's brand colour, about 90% fill, centred, no text on icons.

## MES Geometry and Angle Lab: https://mes.fm/geometry

`~/Downloads/geometry-icon.jpg`

```
Square 1:1 app icon, 1024 x 1024. A rounded-square tile filled edge to edge with a flat blue background (hex #2563eb, with a very subtle lighter gradient toward the top). In the centre, filling about 90% of the tile, one bold modern symbol: a white triangle with a circle through its corners and a small angle arc marked at one corner. Clean flat-ish app-icon style with soft shading, crisp edges, high contrast, white and one accent colour only. No text, no letters unless part of the symbol described, no border, no drop shadow outside the tile, no watermark.
```

`~/Downloads/geometry-share.jpg`

```
Wide social share image, 1200 x 630 pixels (aspect ratio 1.91:1). Solid blue background (hex #2563eb) with a subtle darker gradient at the edges. On the left, the same bold app-icon symbol: a white triangle with a circle through its corners and a small angle arc marked at one corner, drawn large and flat-ish in white and one accent colour. On the right, the words "MES Geometry and Angle Lab" in very large, clear, bold white sans-serif text, left aligned, with the line "mes.fm/geometry" in smaller white text underneath. Everything inside safe margins, plenty of contrast, no photos, no other text, no watermark.
```

## MES Chords & Scales: https://mes.fm/chords

`~/Downloads/chords-icon.jpg`

```
Square 1:1 app icon, 1024 x 1024. A glossy 3D wheel with 12 wedges, three big glowing balls in orange, blue and green joined by lines into a triangle on it, and a few piano keys along the bottom edge, big and centred, filling about 90% of the square. Rich violet (hex #6d3fc0) gradient background filling the whole square edge to edge, no border, no rounded corners. Playful polished 3D style, bold simple shapes readable at small size. No text, no letters.
```

`~/Downloads/chords-share.jpg`

```
Wide social share image, 16:9. Rich violet (hex #6d3fc0) gradient background. On the left, large: a glossy 3D wheel with 12 wedges, three big glowing balls in orange, blue and green joined by lines into a triangle on it, and a few piano keys along the bottom edge. On the right, big bold white text "Chords & Scales", under it smaller white text "See it, hear it, play it. Piano, guitar, bass, ukulele", and at the bottom "mes.fm/chords". Playful polished 3D style, nothing near the edges, spell the text exactly.
```

## MES Metronome: https://mes.fm/metronome

`~/Downloads/metronome-icon.jpg`

```
Square 1:1 app icon, 1024 x 1024. One classic pyramid-shaped wooden metronome in glossy 3D, its arm swung to the right with a glowing motion trail, big and centred, filling about 90% of the square. Rich burnt orange (hex #b4400e) gradient background filling the whole square edge to edge, no border, no rounded corners. Playful polished 3D style, bold simple shapes readable at small size. No text, no letters.
```

`~/Downloads/metronome-share.jpg`

```
Wide social share image, 16:9. Rich burnt orange (hex #b4400e) gradient background. On the left, large: one classic pyramid-shaped wooden metronome in glossy 3D, its arm swung to the right with a glowing motion trail. On the right, big bold white text "Metronome", under it smaller white text "A steady beat, 20 to 300. Tap, accents, swing, trainer", and at the bottom "mes.fm/metronome". Playful polished 3D style, nothing near the edges, spell the text exactly.
```

## MES Tuner: https://mes.fm/tuner

`~/Downloads/tuner-icon.jpg`

```
Square 1:1 app icon, 1024 x 1024. A glossy 3D tuner dial with a white needle pointing at a green zone in the middle, and the head of a guitar with its tuning pegs behind it, big and centred, filling about 90% of the square. Rich teal green (hex #0b7a63) gradient background filling the whole square edge to edge, no border, no rounded corners. Playful polished 3D style, bold simple shapes readable at small size. No text, no letters.
```

`~/Downloads/tuner-share.jpg`

```
Wide social share image, 16:9. Rich teal green (hex #0b7a63) gradient background. On the left, large: a glossy 3D tuner dial with a white needle pointing at a green zone in the middle, and the head of a guitar with its tuning pegs behind it. On the right, big bold white text "Tuner", under it smaller white text "Guitar, bass, ukulele, violin or any note. Exact to a cent", and at the bottom "mes.fm/tuner". Playful polished 3D style, nothing near the edges, spell the text exactly.
```
