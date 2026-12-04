// Public libraries and cafes in Ann Arbor. They are not U-M buildings.
// Coordinates and street addresses come from OpenStreetMap (retrieved
// 2026-12-04). The only crowd fact the app will show is a typical Google
// Maps curve on building_popular_times, and only when a row exists.

export type BusynessVenue = "library" | "cafe";

export type BusynessPlace = {
  slug: string;
  name: string;
  shortName: string;
  address: string;
  lat: number;
  lng: number;
  venue: BusynessVenue;
};

export const BUSYNESS_PLACES: readonly BusynessPlace[] = [
  {
    slug: "aadl-downtown",
    name: "Ann Arbor District Library Downtown",
    shortName: "Downtown Library",
    address: "343 South Fifth Avenue, Ann Arbor",
    lat: 42.2781734,
    lng: -83.7457081,
    venue: "library",
  },
  {
    slug: "aadl-malletts-creek",
    name: "Ann Arbor District Library Malletts Creek",
    shortName: "Malletts Creek Library",
    address: "3090 East Eisenhower Parkway, Ann Arbor",
    lat: 42.2436529,
    lng: -83.7180092,
    venue: "library",
  },
  {
    slug: "aadl-pittsfield",
    name: "Ann Arbor District Library Pittsfield",
    shortName: "Pittsfield Library",
    address: "2359 Oak Valley Drive, Ann Arbor",
    lat: 42.2525951,
    lng: -83.7779958,
    venue: "library",
  },
  {
    slug: "aadl-traverwood",
    name: "Ann Arbor District Library Traverwood",
    shortName: "Traverwood Library",
    address: "3333 Traverwood Drive, Ann Arbor",
    lat: 42.3081798,
    lng: -83.7141049,
    venue: "library",
  },
  {
    slug: "aadl-westgate",
    name: "Ann Arbor District Library Westgate",
    shortName: "Westgate Library",
    address: "2503 Jackson Avenue, Ann Arbor",
    lat: 42.2786508,
    lng: -83.7827286,
    venue: "library",
  },
  {
    slug: "starbucks-state-street",
    name: "Starbucks",
    shortName: "Starbucks on State Street",
    address: "222 South State Street, Ann Arbor",
    lat: 42.2794747,
    lng: -83.7409739,
    venue: "cafe",
  },
  {
    slug: "starbucks-ann-arbor-saline",
    name: "Starbucks",
    shortName: "Starbucks on Ann Arbor-Saline Road",
    address: "3141 Ann Arbor-Saline Road, Ann Arbor",
    lat: 42.2414024,
    lng: -83.7680244,
    venue: "cafe",
  },
  {
    slug: "starbucks-plymouth",
    name: "Starbucks",
    shortName: "Starbucks on Plymouth Road",
    address: "2793 Plymouth Road, Ann Arbor",
    lat: 42.302901,
    lng: -83.7057173,
    venue: "cafe",
  },
  {
    slug: "starbucks-waters",
    name: "Starbucks",
    shortName: "Starbucks on Waters Road",
    address: "2000 West Waters Road, Ann Arbor",
    lat: 42.2436499,
    lng: -83.7696695,
    venue: "cafe",
  },
  {
    slug: "starbucks-washtenaw",
    name: "Starbucks",
    shortName: "Starbucks on Washtenaw Avenue",
    address: "3601 Washtenaw Avenue, Ann Arbor",
    lat: 42.255706,
    lng: -83.6880809,
    venue: "cafe",
  },
  {
    slug: "starbucks-washtenaw-east",
    name: "Starbucks",
    shortName: "Starbucks on East Washtenaw Avenue",
    address: "4585 Washtenaw Avenue, Ann Arbor",
    lat: 42.2522924,
    lng: -83.6691535,
    venue: "cafe",
  },
  {
    slug: "starbucks-zeeb",
    name: "Starbucks",
    shortName: "Starbucks on Zeeb Road",
    address: "120 South Zeeb Road, Ann Arbor",
    lat: 42.2859716,
    lng: -83.8393001,
    venue: "cafe",
  },
  {
    slug: "sweetwaters-state",
    name: "Sweetwaters Coffee & Tea",
    shortName: "Sweetwaters on State Street",
    address: "530 South State Street, Ann Arbor",
    lat: 42.2751656,
    lng: -83.7414418,
    venue: "cafe",
  },
  {
    slug: "sweetwaters-kerrytown",
    name: "Sweetwaters Coffee & Tea",
    shortName: "Sweetwaters at Kerrytown",
    address: "407 North 4th Avenue, Ann Arbor",
    lat: 42.284453,
    lng: -83.7460107,
    venue: "cafe",
  },
  {
    slug: "sweetwaters-plymouth",
    name: "Sweetwaters Coffee & Tea",
    shortName: "Sweetwaters on Plymouth Road",
    address: "3393 Plymouth Road, Ann Arbor",
    lat: 42.3049518,
    lng: -83.694649,
    venue: "cafe",
  },
  {
    slug: "sweetwaters-westgate",
    name: "Sweetwaters Coffee & Tea",
    shortName: "Sweetwaters at Westgate",
    address: "2503 Jackson Avenue, Ann Arbor",
    lat: 42.2787343,
    lng: -83.78293,
    venue: "cafe",
  },
  {
    slug: "comet-coffee",
    name: "Comet Coffee",
    shortName: "Comet Coffee",
    address: "16 Nickels Arcade, Ann Arbor",
    lat: 42.2784432,
    lng: -83.7412937,
    venue: "cafe",
  },
  {
    slug: "roosroast-liberty",
    name: "RoosRoast Coffee",
    shortName: "RoosRoast Coffee",
    address: "117 East Liberty Street, Ann Arbor",
    lat: 42.2796815,
    lng: -83.7477287,
    venue: "cafe",
  },
  {
    slug: "vertex-coffee",
    name: "Vertex Coffee Roasters",
    shortName: "Vertex Coffee Roasters",
    address: "1335 South University Avenue, Ann Arbor",
    lat: 42.2751763,
    lng: -83.7318235,
    venue: "cafe",
  },
  {
    slug: "hyperion-coffee",
    name: "Hyperion Coffee Co",
    shortName: "Hyperion Coffee",
    address: "111 West Liberty Street, Ann Arbor",
    lat: 42.2795014,
    lng: -83.749177,
    venue: "cafe",
  },
  {
    slug: "lab-cafe",
    name: "Lab Cafe",
    shortName: "Lab Cafe",
    address: "East Liberty Street, Ann Arbor",
    lat: 42.279515,
    lng: -83.7426167,
    venue: "cafe",
  },
];

const BY_SLUG = new Map(BUSYNESS_PLACES.map((place) => [place.slug, place]));

export function busynessPlace(slug: string | null | undefined): BusynessPlace | null {
  if (!slug) return null;
  return BY_SLUG.get(slug) ?? null;
}

export function isBusynessPlace(slug: string | null | undefined): boolean {
  return busynessPlace(slug) != null;
}

export function venueLabel(venue: BusynessVenue): string {
  return venue === "library" ? "Public library" : "Cafe";
}

/** Name, street, and kind. Empty query matches nothing, same as building search. */
export function matchBusynessPlaces(query: string): BusynessPlace[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const matches = BUSYNESS_PLACES.filter((place) => {
    const haystack = `${place.name} ${place.shortName} ${place.address} ${venueLabel(place.venue)}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
  return matches.sort((a, b) => a.shortName.localeCompare(b.shortName)).slice(0, 8);
}
