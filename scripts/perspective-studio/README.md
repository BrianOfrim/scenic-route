# Perspective Design Studio

Offline prototype for comparing title treatments, endpoint markers and palettes. It is separate from the app build.

From this directory, run the following with the path to your local palette study folder.

```sh
npm ci
node build.cjs /path/to/Palette-comparisons
```

The builder writes Studio.html into that folder. Open or refresh it in the same browser to retain local picks. The generated HTML embeds the imagery and route data. Keep it and exported picks private.

The reference artwork is local and excluded from Git. The builder expects these inputs under the supplied folder.

- For each ID in jobs.json, provide ID-new.webp, ID-original.webp and ID-gps.png.
- For each ID in renderings.json, provide ID.webp.
- Place the other route and theme combinations in studio-source/scenes/ using the same ID.webp naming scheme.
- Place each transparent line treatment in trails/ as ROUTE-TREATMENT.png using the treatment names in build.cjs.

Keep the theme and marker ordering stable when adjusting designs. The selection store uses array positions.
