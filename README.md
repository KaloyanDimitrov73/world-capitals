# Pin the Capital

A geography quiz with all 195 world capitals (193 UN members plus Vatican City and
Palestine) on unlabelled satellite imagery. Built with Vite and Leaflet, no framework.

## Modes

- **Pin it** — you see a capital's name; click the satellite map where you think it is,
  then lock in your pin.
- **Name it** — the map opens locked right above a capital at city scale. Work out which
  capital it is. Easy and Medium give four choices (keys `1`–`4`); Hard and World ask you
  to type the name, with suggestions as you type (case, accents and a few common
  alternate spellings like *Kiev* or *Peking* are accepted). **Zoom out** (`Z`) steps the
  view outward (zoom 12 → 9 → 6 → 4) for a points cost.

Each round is 10 capitals, 30 seconds each, at one of four levels: Easy, Medium, Hard
or World (all 195). The clock pauses while the tab is hidden. Best scores are kept per
mode and level in `localStorage`.

## Scoring

| | Pin it | Name it |
|---|---|---|
| Base | up to 2,000 for accuracy (falls off with distance) | 2,000 for a correct answer, minus 400 per zoom-out |
| Speed bonus | up to 1,000 × time left × accuracy share | up to 1,000 × time left × base share |
| Miss | 0 if no pin | 0 for a wrong or missing answer |

So a perfect question is worth 3,000 points in either mode.

Keyboard: `Space`/`Enter` locks a pin or moves on, `1`–`4` pick a choice, `Enter`
submits a typed answer, `Z` zooms out.

## Develop

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # outputs dist/
npm run preview  # serves dist/ on http://localhost:4173
```

`vite.config.js` uses `base: './'`, so the build works from any sub-path.
Pushing to `main` deploys to GitHub Pages via `.github/workflows/deploy.yml` (in the repo
settings, set **Pages → Source** to **GitHub Actions**).

## Data and imagery

- Capital coordinates from Wikidata; country list from mledoze/countries.
- Satellite imagery: Esri World Imagery — © Esri, Maxar, Earthstar Geographics and the
  GIS User Community. Tiles are loaded directly from Esri's public tile service; please
  respect its [terms of use](https://www.esri.com/en-us/legal/terms/full-master-agreement).
