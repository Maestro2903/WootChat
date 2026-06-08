/**
 * PUT    /api/instances/[instanceName]   — upsert instance record
 * DELETE /api/instances/[instanceName]   — delete instance record
 */

import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { upsertInstance, deleteInstance } from "@outreach/core/src/instanceService";
import { toCamelCase, toSnakeCase } from "@/lib/dbMapping";

type Params = { params: Promise<{ instanceName: string }> };

export async function PUT(req: NextRequest, { params }: Params) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { instanceName } = await params;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    // Convert input body to camelCase
    const camelBody = toCamelCase(body);
    const data = await upsertInstance(userId, instanceName, camelBody);
    return NextResponse.json({ success: true, data: toSnakeCase(data) });
  } catch (err: any) {
    console.error("[PUT /api/instances/[instanceName]]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: Params) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { instanceName } = await params;

  try {
    await deleteInstance(instanceName, userId);
    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("[DELETE /api/instances/[instanceName]]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
