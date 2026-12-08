# MPrint room extraction

## Labeling rooms (current workflow)

`label_rooms.py` segments a plan into regions and has a reader (Claude or a
teammate) supply the room numbers, since OCR can't read small labels reliably.
Needs numpy, pillow and scipy (no Tesseract).

```bash
curl -o ulib_2.png https://mprint.umich.edu/assets/floorplans/ulib/ulib_2.png
python3 label_rooms.py sheet  ulib_2.png --out out/          # numbered-region tiles
# read the tiles, write labels/ulib_2.json (region ID -> room number)
python3 label_rooms.py verify ulib_2.png labels/ulib_2.json --out out/
python3 label_rooms.py export ulib_2.png labels/ulib_2.json --out out/  # mask + json
```

`labels/` holds the committed labels, one file per floor. The export outputs are
generated, so don't commit them.

## Vector plan on the footprint

`fit_outline.py` places the sheet on a building footprint (scale, rotation, and
shift) and writes the four image corners MapLibre needs. `vectorize.py` traces
the flood-fill rooms and the drawing's ink into GeoJSON. With `--corners`, that
GeoJSON is longitude/latitude in the same corner order as `floor_plans.corners`.

```bash
curl -o ulib_1.png https://mprint.umich.edu/assets/floorplans/ulib/ulib_1.png
python3 fit_outline.py ulib_1.png footprints/shapiro.json \
    --out alignments/ulib_1.json --preview out/ulib_1_fit.png
python3 vectorize.py ulib_2.png labels/ulib_2.json \
    --corners alignments/ulib_2.json --out out/ --preview out/ulib_2_vector.png
```

Two flags cover sheets that don't trace cleanly. `--close N` seals gaps in
the outer wall before the outside is flood-filled (Shapiro floor 3 needs 6;
at 50 it also bridges Duderstadt's ring of outer columns). `--up DEG` is a
rough bearing for the sheet's top when it isn't north (East Quad: 90).

### The pipeline

`pipeline.py` runs every sheet in `sheets.json` end to end: download, fit,
and, when the fit is usable, vectorize into
`public/floor-plans/<building slug>/<floor>.geojson`.
`public/floor-plans/index.json` lists every sheet with its building, floor,
corners, whether the fit is usable, and its GeoJSON path. A floor can be
drawn on more than one sheet: MPrint draws Hatcher's north (`glibn_*`) and
south (`glibs_*`) wings separately, each numbering its floors from 1. Each
sheet keeps its own fit and index record, and the floor's one GeoJSON holds
every sheet of that floor that fitted. Sheets fitted to different footprints are
wings: the map treats each wing's floor as its own level ("North 2", "South 2";
the wings' levels don't line up), keeps the features nearest that wing's
footprint, and ties the footprint's `loc_ObjectNum` to the building (see
`src/features/map/floor-wings.ts`). A record may carry an optional `wing` label;
without one it comes from the FO names. Each GeoJSON has `layer: "room"`
polygons (with `roomNumber` when the floor has a labels file) and one
`layer: "structure"` MultiPolygon of the drawing's ink, and one `layer: "outline"`
polygon per sheet (tagged with its `sheet`): that floor's own outer wall, the
silhouette `fit_outline.py` fits, through the sheet's final corners. FO's
footprint is one shape for every floor, and floors differ (Shapiro's basement is
narrower than the floors above), so the map paints the plate under a floor and
outlines the open building with it instead of the footprint. Every outline is
also collected in `public/floor-plans/outlines.geojson` (with `building`,
`floor` and `sheet`), which the 3D view stacks into a building. In MapLibre, add it as
a GeoJSON source and draw rooms as a fill and structure as a dark fill above
it. Unlike the raster, it stays sharp at every zoom.

The `MPrint fit` workflow (`.github/workflows/mprint-fit.yml`) runs the
pipeline on a GitHub runner, because cloud dev sessions can't reach
mprint.umich.edu, and commits `alignments/` and `public/floor-plans/`. To add
a floor, add a line to `sheets.json` and push; don't commit a local run.

### Aligning a floor by hand

When the automatic fit misses (`usable: false`, as for East Quad and
Duderstadt), open `/admin/floors` on the site, pick the floor, and drag the
sheet onto the orange footprint (ADR 0005). Download the result and commit it
as `manual/<sheet>.json`; the pipeline then uses those corners instead of the
fit, marks the floor `aligned: "manual"`, and writes its GeoJSON. The fit's
own numbers stay in `alignments/<sheet>.json` under `fit`.

`alignments/` is the committed corner record (one file per sheet, with the
image sha256). A fit with `usable: false` did not land on the footprint; don't
drape that sheet from those corners. `footprints/shapiro.json` is FO's Shapiro
polygon, including the bridge to Hatcher; the fit drops that spur because it
is not drawn on the sheet. The other files in `footprints/` (Duderstadt, East
Quad, Hatcher's two wings, Mason Hall, Moore, Tappan, Taubman Library) are the
same layer for those buildings, copied from `public/campus-map/9-buildings.geojson`
by `loc_ObjectNum`, and so are the footprints added for the study spaces outside
the libraries (Chemistry, CSRB, Dana, FXB, Ford Robotics, GG Brown, Lurie
Biomedical Engineering, Palmer Commons, Pierpont Commons, School of Social Work,
USB, Weill Hall). `footprints/michigan-union.json` is the exception: the Union's
sheets also draw the east wing of West Quad, which FO keeps in West Quad's
polygon, so the file is the Union's polygon joined with that wing (West Quad
clipped to a box around it; the box is in the file's `parts`). Fitted to the
Union alone, the wing pulled every sheet a few meters off.

Some sheets share one drawing frame: MPrint's CAEN-style renders of a building
(2974×1924, `fxb_*`, `lbme_*`) put every floor on the same pixel grid, so a
floor whose outline doesn't fit can take the corners of one that does
(`manual/fxb_b.json` repeats `fxb_1`'s, with `alignedBy` saying so).

Basements are floor 0, as in the seed data's printers (`dc_b`, `ulib_b`,
Hatcher's `_b` sheets, East Quad's lower level `eq_ll`, Pierpont's `pier_ll`). Mason Hall and the
Michigan Union have both a ground floor and a basement, so `mh_g` and `unio_g` are 0 and `mh_b` and `unio_b` are -1. GeoJSON and preview PNGs are generated, same as the masks.

### Room numbers from printed labels

`read_rooms.py` labels a floor from the numbers printed on it: an agent reads
the labels from contact sheets into `readings/<sheet>.json`, and `grow` gives
each number the region it sits in and merges unnumbered pieces (furniture
splits) into the neighbor they share the most boundary with. When a
`sheets.json` entry names `readings`, the pipeline runs `grow` on the sheet it
just downloaded, so the labels always match the image. `rooms/known.json`
holds hand-kept room facts (Clark Commons is 3045); their names go on the map
as `roomName`. The step-by-step is the repo skill
[`.claude/skills/label-floor`](../../.claude/skills/label-floor/SKILL.md).

An open floor drawn without walls between its areas is one region holding
several printed numbers (Duderstadt floor 2's lobby 2420 and 2450C, its west
area 2430 and 2450A). Set `"splitShared": true` in that floor's readings and
`grow` splits each such region between its numbers, each pixel going to the
nearest one; the labels file records the splits (`splits`) so `vectorize.py`
draws the same rooms. Floors without the flag keep one room per region, named
for the number nearest its middle.

`room_names.py` classifies a printed number: plain room, lettered extension
(`2335A`), or a letter class (`2S` stair, `2C` corridor, `2E` elevator, `2V`
vestibule). Only plain rooms are matched to LibCal. `readings/dc_2.json` is
the visual read of Duderstadt floor 2 against that list.

## OCR prototype

See [`docs/technical/mprint-extraction.md`](../../docs/technical/mprint-extraction.md)
for the full writeup — what this does, what's been validated, and what's still
missing (georeferencing, OCR validation, broader building coverage).

### Setup

Requires the Tesseract OCR binary (not just the Python binding):

```bash
sudo apt-get install -y tesseract-ocr   # or the equivalent for your OS
pip install -r requirements.txt
```

### Usage

```bash
curl -o eq_1.png https://mprint.umich.edu/assets/floorplans/eq/eq_1.png
python3 extract_rooms.py eq_1.png --dilation 6 --out eq_1_rooms.json
```

Check stderr for a warning if any component is claimed by more than 2 distinct
room-number labels — that's a free signal the wall-closing dilation didn't fully
separate a corridor/open area from its neighbors at the radius given, and needs a
higher `--dilation` value or manual review, not blind trust.
