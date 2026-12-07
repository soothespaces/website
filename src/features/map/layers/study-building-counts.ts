// Hospitals, parking structures, and athletic buildings. A classroom building
// with no row in the study-space list is still a place people study.
export const NOT_STUDY_CATEGORIES = new Set(["Medical", "Parking", "Athletic"]);

// How many listed study spaces a building has, joined to FO's footprint
// record number (loc_ObjectNum).
export type StudyStep = "study-1" | "study-2" | "study-5" | "study-10";

export const STUDY_STEP_LABEL: Record<StudyStep, string> = {
  "study-1": "1 study space",
  "study-2": "2–4 study spaces",
  "study-5": "5–9 study spaces",
  "study-10": "10 or more",
};

export function studyStep(count: number): StudyStep | null {
  if (count >= 10) return "study-10";
  if (count >= 5) return "study-5";
  if (count >= 2) return "study-2";
  if (count >= 1) return "study-1";
  return null;
}

// Every footprint of a building gets its count: Hatcher's north and south
// wings are two FO footprints for one of our buildings (`records`).
export function studyCountsByRecord(
  spaces: readonly { building: { slug: string } | null }[],
  buildingsBySlug: ReadonlyMap<string, { recordNumber: string | null; records?: readonly string[] }>,
): Map<string, number> {
  const bySlug = new Map<string, number>();
  for (const space of spaces) {
    const slug = space.building?.slug;
    if (!slug) continue;
    bySlug.set(slug, (bySlug.get(slug) ?? 0) + 1);
  }
  const byRecord = new Map<string, number>();
  for (const [slug, count] of bySlug) {
    const building = buildingsBySlug.get(slug);
    if (!building || count < 1) continue;
    const records = building.records?.length ? building.records : building.recordNumber ? [building.recordNumber] : [];
    for (const record of records) byRecord.set(record, count);
  }
  return byRecord;
}

// Match footprint ids to the step color. Fallback is unused: the layer only
// draws footprints that are in the list.
export function studyColorExpression(counts: ReadonlyMap<string, number>, colors: Record<StudyStep, string>) {
  const expression: unknown[] = ["match", ["get", "loc_ObjectNum"]];
  for (const [record, count] of counts) {
    const step = studyStep(count);
    if (!step) continue;
    expression.push(record, colors[step]);
  }
  if (expression.length === 2) return null;
  expression.push(colors["study-1"]);
  return expression;
}

// Footprints the campus map already marks as a parking structure. Many of
// these, including Fletcher St. and Thayer St., are not in the buildings table.
export const PARKING_FOOTPRINT_TYPES = ["PARK"] as const;

// Underground parts of a building. FO draws them as an outline only, because
// what is on top is a lawn, a plaza, or another building: the Palmer Dr.
// structure runs under the Undergraduate Science Building, and the Law
// Library's addition is under the Law Quad. Neither color nor cross belongs
// on top of those.
export const UNDERGROUND_FOOTPRINT_TYPES = ["BLDGU", "PARKU"] as const;

const aboveGround = ["!", ["in", ["get", "Building_Type"], ["literal", [...UNDERGROUND_FOOTPRINT_TYPES]]]];

export function studyFilter(studyIds: readonly string[]) {
  return ["all", aboveGround, ["in", ["get", "loc_ObjectNum"], ["literal", [...studyIds]]]];
}

export function notStudyFilter(studyIds: readonly string[], otherIds: readonly string[]) {
  const parking = ["in", ["get", "Building_Type"], ["literal", [...PARKING_FOOTPRINT_TYPES]]];
  const marked = otherIds.length > 0 ? ["in", ["get", "loc_ObjectNum"], ["literal", [...otherIds]]] : null;
  const either = marked ? ["any", parking, marked] : parking;
  if (studyIds.length === 0) return ["all", aboveGround, either];
  return ["all", aboveGround, ["!", ["in", ["get", "loc_ObjectNum"], ["literal", [...studyIds]]]], either];
}

export function notStudyRecords(
  buildingsBySlug: ReadonlyMap<string, { recordNumber: string | null; category: string | null }>,
  studyRecords: { has(record: string): boolean },
): string[] {
  const records: string[] = [];
  for (const building of buildingsBySlug.values()) {
    if (!building.recordNumber || studyRecords.has(building.recordNumber)) continue;
    if (!NOT_STUDY_CATEGORIES.has(building.category ?? "")) continue;
    records.push(building.recordNumber);
  }
  return records;
}
