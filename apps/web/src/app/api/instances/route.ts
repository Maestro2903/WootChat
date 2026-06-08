/**
 * GET /api/instances — fetch current user's whatsapp instance from database
 */

import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getInstance } from "@outreach/core/src/instanceService";
import { toSnakeCase } from "@/lib/dbMapping";

export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const data = await getInstance(userId);
    // Return snake_case because instances/page.tsx expects snake_case for db fields (e.g. user_id, profile_pic_url)
    return NextResponse.json({ success: true, data: data ? toSnakeCase(data) : null });
  } catch (err: any) {
    console.error("[GET /api/instances]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
