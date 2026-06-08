import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { uploadLeads } from "@outreach/core/src/leadService";

type Params = { params: Promise<{ campaignId: string }> };

export async function POST(request: Request, { params }: Params) {
  const { campaignId } = await params;
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Parse multipart form
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Failed to parse form data" }, { status: 400 });
  }

  const csvFile = formData.get("csv") as File | null;
  if (!csvFile) {
    return NextResponse.json({ error: "No CSV file provided (field name: csv)" }, { status: 400 });
  }

  try {
    const arrayBuffer = await csvFile.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Call core upload leads service method
    const res = await uploadLeads(userId, campaignId, buffer);

    return NextResponse.json({
      success: true,
      data: res,
    });
  } catch (err: any) {
    console.error(`[POST /api/leads/upload/${campaignId}]`, err);
    const status = err.status || 500;
    return NextResponse.json({ error: err.message }, { status });
  }
}
