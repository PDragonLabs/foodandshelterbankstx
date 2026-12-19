# Texas Food Banks & Shelters — Two-Color Overlap Map

![3D scarcity map of Texas food banks and shelters](./assets/texas-3d-scarcity-map.png)

An interactive, zero-build static web map that cross-references **food banks & pantry hubs** (teal-cyan) and **shelters** (warm amber-orange) across Texas. It runs entirely in the browser with [MapLibre GL JS](https://maplibre.org/) and the free [CARTO Dark Matter](https://carto.com/basemaps/) basemap — no API key, no build step, no server-side code. Drop it into a GitHub repository and turn on GitHub Pages.

## Overview: the scarcity story

Texas has **254 counties**, yet the verified locations on this map add up to only:

| Layer | Color | Count | Made up of |
|---|---|---:|---|
| Food Banks & Pantry Hubs | Teal-cyan `#0EA5E9` | **27** | 20 Feeding Texas regional food banks + 7 major Tarrant County pantry hubs |
| Shelters | Amber-orange `#EA580C` | **37** | 31 major statewide shelters + 6 additional Tarrant County shelters |
| **Total** | | **64** | across 24 counties and 31 cities |

Most of these locations sit along the **Texas Triangle** (Dallas–Fort Worth ↔ Houston ↔ San Antonio, with Austin inside it). Outside the big metros, coverage thins to isolated points in El Paso, Amarillo, Lubbock, Abilene, Midland/Odessa, Corpus Christi, the Rio Grande Valley, Tyler and Beaumont. Large stretches of rural West Texas, the Panhandle and East Texas have no mapped major shelter or food bank headquarters at all. The stylized 3D peak map above is drawn to match these counts: sparse, countable peaks rather than dense clusters.

> **Scope note:** These are *major* locations, not a complete inventory of every pantry, soup kitchen or shelter in Texas. The map is a cross-reference of well-known sites, not a measure of total capacity.

### Statewide context

- **Feeding Texas:** 20 member food banks serve all 254 counties and feed more than 4 million Texans a year through over 4,000 local partners. In 2023 the network provided 584 million meals and distributed 701 million pounds of food.
- **HUD 2025 Point-in-Time count (Texas):** 28,031 people experiencing homelessness — 12,230 in emergency shelter (including Safe Haven), 3,640 in transitional housing and 12,161 unsheltered — across 12 Continuums of Care.
- **Need help now?** Dial **2-1-1** (or 877-541-7905) to reach [2-1-1 Texas](https://www.211texas.org/), the free, 24/7 referral line run by Texas Health and Human Services.

## Tarrant County zoom

![Tarrant County food banks and shelters cross-reference](./assets/tarrant-county-zoom.png)

The statewide datasets were extended for Tarrant County with local pantry hubs and shelters, so the county view shows **8 food locations and 8 shelters**, with street-level insets for downtown Fort Worth and central Arlington. In the web map, choose **Tarrant County (Zoom)** in the Region menu to fly to the same area.

**Confidentiality:** SafeHaven of Tarrant County and other domestic-violence shelters keep their shelter addresses confidential, so they are not mapped. Contact them through their crisis lines.

## Features

- Dark-mode, responsive single-page map (desktop and mobile)
- Two-color glowing markers: teal-cyan for food banks & pantry hubs, amber-orange for shelters
- **Layer** toggle: Both / Food Banks / Shelters
- **Region** filter: All regions, **Tarrant County (Zoom)**, Dallas–Fort Worth, and the other shared regions
- **Texas Triangle** overlay toggle (Dallas–Fort Worth ↔ Houston ↔ San Antonio)
- **2D / 3D Tilted View** toggle (pitch 0° ↔ 50°)
- Live **search** by name, city, county, address or type
- Click popups on markers, plus a side panel with a filterable directory and full details (address, county, region, phone, description, official website)
- Built-in data management: **Add Location** (with pick-on-map), **Edit**, **Delete**, **Import JSON**, **Export JSON** and **Reset data**, with changes saved in the browser

## Project structure

```text
texas-foodbanks-shelters-map/
├── index.html                       # Page layout, controls, MapLibre GL JS from CDN
├── styles.css                       # Dark-mode teal/orange styling, responsive
├── app.js                           # Map, markers, filters, search, overlays, directory, data manager
├── data.json                        # Metadata + all 64 verified locations
├── data.js                          # Same data as a <script> fallback for file:// use
├── assets/
│   ├── texas-3d-scarcity-map.png    # Stylized 3D peak map
│   └── tarrant-county-zoom.png      # Tarrant County cross-reference map
├── README.md
└── LICENSE                          # MIT
```

## Data format

`data.json` has two top-level keys: `metadata` (sources, counts, Feeding Texas stats, HUD 2025 PIT figures, the 2-1-1 helpline and the confidentiality note) and `locations` (an array of 64 records):

```json
{
  "id": "fb-tarrant",
  "category": "food_bank",
  "categoryLabel": "Food Bank / Pantry Hub",
  "name": "Tarrant Area Food Bank",
  "typeLabel": "Regional food bank (Feeding Texas)",
  "city": "Fort Worth",
  "county": "Tarrant",
  "region": "Dallas–Fort Worth",
  "address": "2600 Cullen, Ft. Worth, TX 76107",
  "lat": 32.76171,
  "lon": -97.35282,
  "phone": "(817) 857-7100",
  "details": "Serves 13 counties including Tarrant, Denton, Parker, Johnson, Hood, Wise and Erath.",
  "url": "https://www.tafb.org",
  "tarrantCounty": true,
  "addedForTarrantZoom": false
}
```

- `category` is `"food_bank"` or `"shelter"`.
- `tarrantCounty: true` marks locations shown by the **Tarrant County (Zoom)** filter.
- `addedForTarrantZoom: true` marks the local Tarrant County locations added on top of the statewide sets.

## Data sources & methodology

1. **Food banks:** the 20 Feeding Texas member food banks, from the [Feeding Texas directory](https://www.feedingtexas.org/food-banks/?display=all), [Our Network](https://www.feedingtexas.org/about-us/our-network/) and the [FY25 network map](https://www.feedingtexas.org/content/uploads/2024/11/FY-25-Map-Recolor-Nov-24.pdf). Each pin marks the food bank's headquarters.
2. **Shelters:** 31 major shelters and shelter campuses, with names, addresses, populations served and capacity notes checked against each organization's official website plus City of Austin, City of Abilene and City of Beaumont shelter listings.
3. **Tarrant County additions:** 7 pantry hubs and 6 shelters from Mission Arlington, Arlington Charities, GRACE, Community Storehouse, N.E.E.D., Community Link, 6 Stones, Journey Home, Salvation Army North Texas, True Worth Place, ACH Child & Family Services, Arlington Life Shelter, and Partnership Home's Fort Worth/Arlington shelter guide.
4. **Coordinates:** geocoded from each location's published street address (U.S. Census Bureau geocoder; OpenStreetMap for Montgomery County Food Bank).
5. **Statewide homelessness counts:** [HUD 2025 Continuum of Care Point-in-Time count, Texas](https://files.hudexchange.info/reports/published/CoC_PopSub_State_TX_2025.pdf).
6. **Confidentiality:** domestic-violence shelters such as SafeHaven of Tarrant County are omitted because their addresses are confidential.
7. **Regions:** one shared set of regions is used so the two datasets can be compared. Shelters in Bryan and Waco are grouped with Austin / Central Texas, Amarillo and Lubbock with Panhandle & South Plains, and Midland and Abilene with El Paso & West Texas.

## Deploy to GitHub Pages (3 steps)

1. **Upload files.** Create a new GitHub repository, click **Add file → Upload files**, and drag in everything from this folder (`index.html`, `app.js`, `styles.css`, `data.json`, `data.js`, `assets/`, `README.md`, `LICENSE`). Commit to `main`.
2. **Enable Pages.** Open **Settings → Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**.
3. **Pick the branch.** Choose branch **main** and folder **/ (root)**, then click **Save**. After a minute or two your map is live at `https://<username>.github.io/<repository>/`.

### Preview locally

```bash
cd texas-foodbanks-shelters-map
python3 -m http.server 8000
# then open http://localhost:8000
```

Opening `index.html` directly from disk (`file://`) also works thanks to the `data.js` fallback, but a local server is recommended. If you edit `data.json`, regenerate the fallback:

```bash
node -e "const fs=require('fs');fs.writeFileSync('data.js','window.TEXAS_DATA = '+fs.readFileSync('data.json','utf8').trim()+';\n')"
```

## Add, edit, delete, import & export data

The app has built-in, client-side data management in the **Data** row of the controls. Nothing is uploaded anywhere: edits are kept in your own browser (`localStorage`), and **Export JSON** gives you a file you can commit back to the repository.

| Button | What it does |
|---|---|
| **+ Add Location** | Opens a form for a new food bank / pantry hub or shelter: name, type, city, county, region, street address, latitude, longitude, and optional phone, website and notes. **📍 Pick on map** hides the form so you can click the map; the clicked spot fills in latitude and longitude and the form reopens. A *Tarrant County (Zoom)* checkbox controls whether the location appears in the Tarrant County view (it is checked automatically when the county is Tarrant). |
| **✎ Edit** (in the detail panel) | Select any marker or directory entry, then click **Edit** to change its fields in the same form. |
| **🗑 Delete** (in the detail panel) | Removes the selected location after a quick confirmation. |
| **Import JSON** | Choose a `.json` file in the repo's `data.json` format (or a plain array of locations). The file is validated: every record needs a name, a category (`food_bank` or `shelter`) and numeric `lat`/`lon` (`lng` is also accepted); invalid records are listed and skipped. Then choose **Merge** (add new locations and update existing ones with the same `id`) or **Replace** (use only the imported locations). |
| **Export JSON** | Downloads a formatted `data.json` with the same `metadata` + `locations` schema as the repository, with `metadata.counts` and `metadata.updated` recalculated. |
| **Reset data** | Clears the saved changes in this browser and restores the default 64 locations from `./data.json`. (**Reset filters** only clears the layer, region and search filters.) |

A **CUSTOM** badge appears next to *Data* whenever the map is showing saved changes.

### Typical workflow: update the published map

1. Open the map (locally or on GitHub Pages) and add, edit, delete or import locations.
2. Click **Export JSON** to download `data.json`.
3. In your GitHub repository, upload the new `data.json` (and regenerate `data.js` if you want the `file://` fallback to match), then commit. GitHub Pages redeploys automatically.
4. Optionally click **Reset data** to return your browser to the published defaults.

> Changes saved in the browser are local to that browser and device. Visitors to your GitHub Pages site always start from the committed `data.json` unless they have their own saved changes. Never add confidential domestic-violence shelter addresses.
## Extending the data

To add locations for more counties or cities (for example zoomed views of **Austin**, **Houston**, **San Antonio** or **DFW**):

1. Add a record to the `locations` array in `data.json`, following the format above. Use a unique `id` (e.g. `af-...` for added Austin food hubs, `hs-...` for added Houston shelters).
2. Set `category` to `"food_bank"` or `"shelter"`, and `region` to one of the values in `metadata.regions`.
3. Geocode the published street address to get `lat`/`lon` (decimal degrees; Texas longitudes are negative).
4. For a new city zoom, add a flag such as `"austinArea": true` to those records, add an option like `"Austin (Zoom)"` to the Region menu in `index.html`, and handle it in `inRegion()` and `fitTo()` in `app.js` with the city's center and zoom (Tarrant County is already handled this way).
5. Update the counts in `metadata.counts` and regenerate `data.js`.

Always verify new entries against official sources, and never publish confidential domestic-violence shelter addresses.

## Credits & license

- Basemap: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, © [CARTO](https://carto.com/attributions)
- Map library: [MapLibre GL JS](https://maplibre.org/) (BSD-3-Clause), loaded from unpkg
- Data: Feeding Texas, HUD, 2-1-1 Texas and the official websites of the listed organizations

Code released under the [MIT License](./LICENSE).
