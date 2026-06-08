import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";

const COUNTRIESNOW_BASE = "https://countriesnow.space/api/v0.1/countries";

/**
 * Fetch cities for a given country from countriesnow.space.
 * Returns a lowercase Set for O(1) lookups.
 */
async function getCitiesForCountry(country: string): Promise<Set<string>> {
  try {
    const res = await fetch(`${COUNTRIESNOW_BASE}/cities`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ country: country.toLowerCase() }),
    });
    const json = await res.json();
    if (json.error || !Array.isArray(json.data)) return new Set();
    return new Set((json.data as string[]).map((c) => c.toLowerCase()));
  } catch {
    return new Set();
  }
}

/**
 * Fetch all countries (used when no country column in the row).
 * Returns a map of cityLower → canonicalCityName for matching.
 * We limit to a broad call only when needed.
 */
async function getBroadCitySet(): Promise<Map<string, string>> {
  try {
    const res = await fetch(`${COUNTRIESNOW_BASE}`, {
      next: { revalidate: 86400 } as any,
    });
    const json = await res.json();
    const map = new Map<string, string>();
    if (!Array.isArray(json.data)) return map;
    for (const entry of json.data as { country: string; cities: string[] }[]) {
      for (const city of entry.cities || []) {
        if (!map.has(city.toLowerCase())) {
          map.set(city.toLowerCase(), city);
        }
      }
    }
    return map;
  } catch {
    return new Map();
  }
}

const INDUSTRY_KEYWORDS: [string, string[]][] = [
  ["Real Estate", ["real estate", "realty", "property", "builder", "developer", "broker", "housing", "construction"]],
  ["Interior Design", ["interior", "design", "decor", "furnishing", "architect"]],
  ["IT Services", ["software", "tech", "it services", "digital", "solutions", "systems", "cloud", "saas", "data"]],
  ["Healthcare", ["health", "medical", "clinic", "hospital", "pharma", "care", "dental", "diagnostics"]],
  ["Finance", ["finance", "capital", "invest", "bank", "wealth", "insurance", "fintech", "accounting"]],
  ["Retail", ["retail", "shop", "store", "mart", "trading", "commerce", "ecommerce", "merchant"]],
  ["Education", ["education", "school", "college", "university", "academy", "training", "institute", "learning"]],
  ["Manufacturing", ["manufacturing", "industries", "factory", "production", "industrial", "fabrication"]],
  ["Media", ["media", "publishing", "news", "broadcast", "entertainment", "advertising", "pr"]],
  ["Logistics", ["logistics", "transport", "shipping", "courier", "cargo", "supply chain", "freight"]],
];

function detectIndustry(row: Record<string, string>): string | null {
  const nameStr = (row.company_name || row.name || "").toLowerCase();
  for (const [industry, keywords] of INDUSTRY_KEYWORDS) {
    if (keywords.some((kw) => nameStr.includes(kw))) {
      return industry;
    }
  }
  return null;
}

function detectWebsite(row: Record<string, string>): string | null {
  const urlPattern = /https?:\/\/[^\s,]+|www\.[^\s,]+/i;
  for (const val of Object.values(row)) {
    const match = val.match(urlPattern);
    if (match) return match[0];
  }
  return null;
}

function detectGoogleRating(row: Record<string, string>): string | null {
  const ratingFields = ["rating", "google_rating", "google rating", "score", "stars"];
  for (const field of ratingFields) {
    const val = (row[field] || "").trim();
    const num = parseFloat(val);
    if (!isNaN(num) && num >= 1 && num <= 5) return val;
  }
  return null;
}

/**
 * Detect city from a row using the given city set/map.
 * Checks city, location, address, area, region, state columns.
 */
function detectCityFromSet(
  row: Record<string, string>,
  citySet: Set<string> | Map<string, string>
): string | null {
  const checkFields = ["city", "location", "address", "area", "region", "state", "district"];
  for (const field of checkFields) {
    const val = (row[field] || "").trim();
    if (!val) continue;
    const valLower = val.toLowerCase();

    // Exact match
    if (citySet instanceof Set) {
      if (citySet.has(valLower)) return val;
    } else {
      if (citySet.has(valLower)) return citySet.get(valLower)!;
    }

    // Partial match — find a city name within the field value
    if (citySet instanceof Map) {
      for (const [cityLower, cityName] of citySet.entries()) {
        if (valLower.includes(cityLower)) return cityName;
      }
    } else {
      for (const cityLower of citySet.values()) {
        if (valLower.includes(cityLower)) return val;
      }
    }
  }
  return null;
}

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    rows: Record<string, string>[];
    entityType: "people" | "company";
    features: {
      autoCity: boolean;
      autoIndustry: boolean;
      autoWebsite: boolean;
      autoRating: boolean;
    };
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { rows, features } = body;
  if (!Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json({ error: "No rows provided" }, { status: 400 });
  }

  // ── Build the city lookup structure ──────────────────────────────────
  // If the data has a 'country' column and all rows have the same country,
  // we do a targeted lookup for just that country (fast + accurate).
  // Otherwise fall back to the broad global city map.
  let cityLookup: Set<string> | Map<string, string> = new Map();

  if (features.autoCity) {
    const countries = [...new Set(rows.map((r) => (r.country || "").trim().toLowerCase()).filter(Boolean))];

    if (countries.length === 1 && countries[0]) {
      // Single known country — fast targeted lookup
      cityLookup = await getCitiesForCountry(countries[0]);
    } else {
      // Multiple or unknown countries — use the global map
      cityLookup = await getBroadCitySet();
    }
  }

  // ── Process rows ─────────────────────────────────────────────────────
  let cityDetectedCount = 0;
  let industryDetectedCount = 0;
  let websiteDetectedCount = 0;
  let ratingDetectedCount = 0;

  const previewLimit = Math.min(rows.length, 5);
  const previewRows = rows.slice(0, previewLimit).map((row) => {
    const enriched = { ...row };

    if (features.autoCity) {
      if (row.city) {
        cityDetectedCount++;
      } else {
        const city = detectCityFromSet(row, cityLookup);
        if (city) {
          enriched._detected_city = city;
          cityDetectedCount++;
        }
      }
    }

    if (features.autoIndustry) {
      if (row.industry) {
        industryDetectedCount++;
      } else {
        const industry = detectIndustry(row);
        if (industry) {
          enriched._detected_industry = industry;
          industryDetectedCount++;
        }
      }
    }

    if (features.autoWebsite) {
      if (row.website) {
        websiteDetectedCount++;
      } else {
        const site = detectWebsite(row);
        if (site) {
          enriched._detected_website = site;
          websiteDetectedCount++;
        }
      }
    }

    if (features.autoRating) {
      const rating = detectGoogleRating(row);
      if (rating) {
        enriched._detected_rating = rating;
        ratingDetectedCount++;
      }
    }

    return enriched;
  });

  // Count enrichments across remaining rows (lightweight pass)
  for (const row of rows.slice(previewLimit)) {
    if (features.autoCity) {
      if (row.city) cityDetectedCount++;
      else if (detectCityFromSet(row, cityLookup)) cityDetectedCount++;
    }
    if (features.autoIndustry) {
      if (row.industry) industryDetectedCount++;
      else if (detectIndustry(row)) industryDetectedCount++;
    }
    if (features.autoWebsite) {
      if (row.website) websiteDetectedCount++;
      else if (detectWebsite(row)) websiteDetectedCount++;
    }
    if (features.autoRating && detectGoogleRating(row)) ratingDetectedCount++;
  }

  return NextResponse.json({
    success: true,
    data: {
      counts: {
        city: cityDetectedCount,
        industry: industryDetectedCount,
        website: websiteDetectedCount,
        rating: ratingDetectedCount,
      },
      preview: previewRows,
    },
  });
}
