# Atlas 193

A map of everywhere you have been. Pin cities, replay your trips in order, compare maps with a friend and make a poster. Everything is saved in the browser; there is no account and no server.

Live at https://careaimat.github.io/atlas/

## Run it

```
npm install
npm run dev        # work on it locally
npm test           # engine and data tests
npm run build      # type-check, then write the finished site to dist/
npm run preview    # look at the finished site
```

`dist/` uses relative paths, so it can be uploaded to any static host or subfolder, including GitHub Pages. It must be served over http(s); opening `index.html` directly from disk will not work.

## Publish a change

The live site is the `gh-pages` branch, which holds only the built files. Run `npm run build`, then replace everything on that branch with the contents of `dist/`.

## Where things are

| Path | What it holds |
| --- | --- |
| `src/hooks/useAtlasState.ts` | All app state, undo history, saving to the browser |
| `src/engine/` | Counting rules, statistics, trip order, share-link format |
| `src/components/WorldMap.tsx` | The map: projections, zoom, touch, labels, pins |
| `src/components/PosterStudio.tsx`, `src/utils/drawPoster.ts` | The poster maker |
| `src/data/citiesCatalog.ts` | Hand-picked cities, merged with `gazetteer.ts` |
| `public/sw.js` | Offline copy. Change the `CACHE` name to force a clean one |

## Sources

- Country outlines: Natural Earth, through `world-atlas`
- Cities: hand-picked, plus GeoNames (CC BY 4.0, credit required and shown under Options)
- City photos: Wikipedia, loaded when a city is opened
- Street maps: OpenStreetMap
