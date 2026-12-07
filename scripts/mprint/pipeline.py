#!/usr/bin/env python3
"""
Run every sheet in sheets.json from MPrint PNG to map-ready GeoJSON.

For each sheet: download it (unless it is already in --sheets), fit it onto
its building footprint (alignments/<sheet>.json), and, when the fit is usable,
trace its rooms and ink into longitude/latitude
(public/floor-plans/<building>/<floor>.geojson). public/floor-plans/index.json
lists every floor with its corners, whether it is usable, and its GeoJSON.

A floor can be drawn on more than one sheet: MPrint draws Hatcher's north
and south wings separately, and both wings number their floors from 1. Every
sheet keeps its own fit and index record, and the floor's one GeoJSON holds
the rooms and ink of each of its sheets that fitted.

Each floor's GeoJSON has two kinds of feature, told apart by `layer`:
`room` (one polygon per room, `roomNumber` when the floor is labeled) and
`structure` (one MultiPolygon of the drawing's ink: walls, doors, stairs,
columns, printed text). Draw rooms as a fill and structure as a dark fill on
top; both are plain GeoJSON sources in MapLibre.

Usage (from scripts/mprint):
    python3 pipeline.py --sheets sheets/ --previews out/
"""

import argparse
import json
import os
import sys
import urllib.request
from pathlib import Path

import numpy as np

from fit_outline import fit_plan, outer_ring, render_preview as render_fit
from geom import lnglat_homography, signed_area
from read_rooms import expected_rooms, grow, write_report
from vectorize import geometry_of, render_preview, vectorize

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parent.parent / "public" / "floor-plans"
MPRINT = "https://mprint.umich.edu/assets/floorplans/{tag}/{sheet}.png"


def fetch(sheet: str, directory: Path) -> Path:
    path = directory / f"{sheet}.png"
    if not path.exists():
        directory.mkdir(parents=True, exist_ok=True)
        url = MPRINT.format(tag=sheet.rsplit("_", 1)[0], sheet=sheet)
        with urllib.request.urlopen(url, timeout=60) as response:
            path.write_bytes(response.read())
    return path


def room_names(expected: dict) -> dict[str, str]:
    """Room number -> display name: hand-kept facts first, then the Library CMS."""
    names = {}
    for number, sources in expected.items():
        name = sources.get("known", sources.get("cms"))
        if isinstance(name, str) and not name.startswith("capacity "):
            names[number] = name.split(" (")[0]
    return names


def map_features(collection: dict, names: dict[str, str] | None = None) -> list[dict]:
    """Keep what the map draws; pixel bookkeeping stays in the full export."""
    out = []
    for feature in collection["features"]:
        props = feature["properties"]
        keep = {"layer": props["layer"]}
        if props["layer"] == "outline":
            keep["sheet"] = props["sheet"]
        if props["layer"] == "room":
            keep["roomNumber"] = props["roomNumber"]
            if names and props["roomNumber"] in names:
                keep["roomName"] = names[props["roomNumber"]]
        out.append({"type": "Feature", "properties": keep, "geometry": feature["geometry"]})
    return out


def publish_footprint(footprint: str) -> str:
    """Copy the footprint the sheet was fitted to where the alignment editor can load it."""
    dest = PUBLIC / "footprints" / Path(footprint).name
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text((HERE / footprint).read_text())
    return "/" + dest.relative_to(PUBLIC.parent).as_posix()


def load_saved_alignments() -> dict[str, dict]:
    """
    Alignments admins saved from the editor (/admin/floors), from Supabase's
    public.floor_alignments. Anyone may read that table, so the publishable
    key is enough. Without SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY set this
    returns nothing and only scripts/mprint/manual/ is used.
    """
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_PUBLISHABLE_KEY")
    if not url or not key:
        print("SUPABASE_URL or SUPABASE_PUBLISHABLE_KEY not set; using scripts/mprint/manual/ only", file=sys.stderr)
        return {}
    # aligned_by (an admin's email) is not readable with the publishable key
    # since 20261108220000_hide_admin_emails; asking for it is a 401.
    request = urllib.request.Request(
        f"{url.rstrip('/')}/rest/v1/floor_alignments?select=sheet,sha256,width,height,corners,aligned_at",
        headers={"apikey": key, "Accept": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        rows = json.load(response)
    print(f"{len(rows)} saved alignment(s) in Supabase", file=sys.stderr)
    return {row["sheet"]: row for row in rows}


def run(entry: dict, sheets: Path, previews: Path | None, saved: dict[str, dict]) -> tuple[dict, list[dict] | None]:
    """Fit one sheet. Returns its index record and, when the fit is usable, its map features."""
    sheet = entry["sheet"]
    image = fetch(sheet, sheets)
    fit = fit_plan(str(image), str(HERE / entry["footprint"]), None, 200, 1.0,
                   entry.get("close", 0), entry.get("up", 0.0))
    preview = fit.pop("_preview")
    fit["footprint"] = entry["footprint"]
    fit["aligned"] = "auto"
    manual_path = HERE / "manual" / f"{sheet}.json"
    if manual_path.exists():
        # Corners someone set by hand in the alignment editor (/admin/floors)
        # replace the automatic fit; "fit" keeps the automatic fit's numbers.
        manual = json.loads(manual_path.read_text())
        if (manual["width"], manual["height"]) != (fit["width"], fit["height"]):
            sys.exit(f"{manual_path} is for a {manual['width']}×{manual['height']} sheet; {sheet} is {fit['width']}×{fit['height']}")
        fit.update(corners=manual["corners"], usable=True, aligned="manual",
                   alignedBy=manual.get("alignedBy"), alignedAt=manual.get("alignedAt"))
    row = saved.get(sheet)
    if row and (row["sha256"], row["width"], row["height"]) != (fit["sha256"], fit["width"], fit["height"]):
        # MPrint replaced the sheet since it was aligned; the old corners
        # would misplace the new drawing, so fall back and say so.
        print(f"{sheet}: saved alignment is for a different version of the sheet; ignoring it", file=sys.stderr)
    elif row:
        # Saved from the editor; newer than (and replaces) any manual/ file.
        fit.update(corners=row["corners"], usable=True, aligned="manual",
                   alignedAt=row["aligned_at"][:10])
    alignment = HERE / "alignments" / f"{sheet}.json"
    alignment.write_text(json.dumps(fit, indent=1) + "\n")
    if previews:
        render_fit(preview["plan"], preview["footprint"], preview["dropped"], previews / f"{sheet}_fit.png")

    props = json.loads((HERE / entry["footprint"]).read_text()).get("properties") or {}
    record = {
        "building": entry["building"],
        "buildingName": props.get("Label") or props.get("ObjectName") or entry["building"],
        "floor": entry["floor"],
        "sheet": sheet,
        "sha256": fit["sha256"],
        "corners": fit["corners"],
        "width": fit["width"],
        "height": fit["height"],
        "footprint": publish_footprint(entry["footprint"]),
        "aligned": fit["aligned"],
        "usable": fit["usable"],
        "fitMedianMeters": fit["fit"]["medianMeters"],
        "labeled": "labels" in entry or "readings" in entry,
        "geojson": None,
    }
    if not fit["usable"]:
        return record, None

    labels = str(HERE / entry["labels"]) if "labels" in entry else None
    names = None
    if "readings" in entry:
        # Labels come from the printed numbers each run, so they always match
        # the sheet just downloaded (see read_rooms.py and the label-floor skill).
        result, report = grow(str(image), str(HERE / entry["readings"]))
        labels = str(sheets / f"{sheet}_labels.json")
        Path(labels).write_text(json.dumps(result, indent=1) + "\n")
        expected = expected_rooms(entry)
        names = room_names(expected)
        if previews:
            write_report(report, expected, previews / f"{sheet}_report.md", sheet)
    collection, rgb, gray, room_ids, records, spec = vectorize(str(image), labels, 1.0, str(alignment))
    record["rooms"] = sum(1 for f in collection["features"] if f["properties"]["layer"] == "room")
    if previews:
        render_preview(rgb, room_ids, records, gray < spec["wall"], 1.0, previews / f"{sheet}_vector.png")
    features = map_features(collection, names)
    outline = sheet_outline(gray, entry, fit["corners"], sheet)
    if outline is not None:
        features.append(outline)
    return record, features


def sheet_outline(gray, entry: dict, corners: list, sheet: str) -> dict | None:
    """
    The floor's own outer wall, through the same corners as its rooms: the
    silhouette fit_outline.py fits to the footprint, but of this sheet. FO's
    footprint is one shape for every floor (and Shapiro's basement, say, is
    narrower), so the map paints and outlines a floor with this instead,
    and the 3D view stacks these.
    """
    try:
        ring = outer_ring(gray, 200, 2.0, entry.get("close", 0))
    except RuntimeError as error:
        print(f"{sheet}: no outline ({error})", file=sys.stderr)
        return None
    if signed_area(ring) < 0:
        ring = ring[::-1]  # an exterior, as mask_polygons hands them over
    height, width = gray.shape
    hom = lnglat_homography(width, height, np.asarray(corners, dtype=float))
    geometry = geometry_of([(ring, [])], hom, True)
    if geometry is None:
        return None
    return {"type": "Feature", "properties": {"layer": "outline", "sheet": sheet}, "geometry": geometry}


def write_outlines(floors: list[dict]) -> None:
    """
    Every drawn sheet's outline in one small file, tagged with its building,
    floor and sheet, so the 3D view can stack a building's floors without
    loading each floor's rooms. Read back from the floor GeoJSON, so a run
    with --only still lists every floor.
    """
    features = []
    cache: dict[str, dict] = {}
    for record in floors:
        path = record.get("geojson")
        if not path:
            continue
        if path not in cache:
            cache[path] = json.loads((PUBLIC.parent / path.lstrip("/")).read_text())
        for feature in cache[path]["features"]:
            props = feature["properties"]
            if props.get("layer") == "outline" and props.get("sheet") == record["sheet"]:
                features.append({
                    "type": "Feature",
                    "properties": {"building": record["building"], "floor": record["floor"], "sheet": record["sheet"]},
                    "geometry": feature["geometry"],
                })
    (PUBLIC / "outlines.geojson").write_text(
        json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":")) + "\n"
    )


def write_floor(building: str, floor: int, features: list[dict]) -> str:
    dest = PUBLIC / building / f"{floor}.geojson"
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps({"type": "FeatureCollection", "features": features}, separators=(",", ":")))
    return "/" + dest.relative_to(PUBLIC.parent).as_posix()


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--sheets", default="sheets", help="where downloaded PNGs live (downloads the missing ones)")
    parser.add_argument("--previews", help="write fit and vector preview PNGs here")
    parser.add_argument("--only", nargs="*", help="sheet names to run (default: all in sheets.json)")
    args = parser.parse_args()

    manifest = json.loads((HERE / "sheets.json").read_text())
    previews = Path(args.previews) if args.previews else None
    if previews:
        previews.mkdir(parents=True, exist_ok=True)
    index_path = PUBLIC / "index.json"
    saved = load_saved_alignments()
    index = {f["sheet"]: f for f in json.loads(index_path.read_text())["floors"]} if index_path.exists() else {}
    # A floor's GeoJSON is every sheet of that floor, so --only still runs
    # the other sheets of a floor it touches.
    wanted = {(e["building"], e["floor"]) for e in manifest if not args.only or e["sheet"] in args.only}
    groups: dict[tuple[str, int], list[dict]] = {}
    for entry in manifest:
        if (entry["building"], entry["floor"]) in wanted:
            groups.setdefault((entry["building"], entry["floor"]), []).append(entry)
    for (building, floor), entries in groups.items():
        results = [run(entry, Path(args.sheets), previews, saved) for entry in entries]
        features = [feature for _, sheet_features in results for feature in sheet_features or []]
        path = write_floor(building, floor, features) if features else None
        for record, sheet_features in results:
            if sheet_features is not None:
                record["geojson"] = path
            index[record["sheet"]] = record
            state = f"{record['rooms']} rooms -> {record['geojson']}" if record["geojson"] else "fit not usable, no GeoJSON"
            print(f"{record['sheet']}: median {record['fitMedianMeters']} m, {state}", file=sys.stderr)
    PUBLIC.mkdir(parents=True, exist_ok=True)
    floors = sorted(index.values(), key=lambda f: (f["building"], f["floor"], f["sheet"]))
    index_path.write_text(json.dumps({"floors": floors}, indent=1) + "\n")
    write_outlines(floors)


if __name__ == "__main__":
    main()
