import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";

const COUNTRIESNOW_BASE = "https://countriesnow.space/api/v0.1/countries";

/**
 * GET /api/locations/cities?country=India
 * Returns list of cities for the given country via countriesnow.space
 */
export async function GET(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const country = req.nextUrl.searchParams.get("country");
  if (!country) {
    return NextResponse.json({ error: "Missing ?country= parameter" }, { status: 400 });
  }

  try {
    const res = await fetch(`${COUNTRIESNOW_BASE}/cities`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ country: country.toLowerCase() }),
      next: { revalidate: 86400 }, // cache for 24h
    });

    if (!res.ok) {
      throw new Error(`countriesnow API returned ${res.status}`);
    }

    const json = await res.json();

    if (json.error) {
      return NextResponse.json({ success: false, data: [], message: json.msg }, { status: 200 });
    }

    return NextResponse.json({ success: true, data: json.data as string[] });
  } catch (err: any) {
    console.error("[GET /api/locations/cities]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * GET /api/locations/countries
 * Returns all country names
 */
export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const res = await fetch(`${COUNTRIESNOW_BASE}`, {
      next: { revalidate: 86400 },
    });
    const json = await res.json();
    const countries = (json.data as { country: string }[]).map((c) => c.country);
    return NextResponse.json({ success: true, data: countries });
  } catch (err: any) {
    console.error("[POST /api/locations/cities]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
