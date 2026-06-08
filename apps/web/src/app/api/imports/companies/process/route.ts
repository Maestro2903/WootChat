import { NextRequest } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { getSupabaseAdmin } from "@outreach/core/src/config/supabase";

export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return Response.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const importId = searchParams.get("importId");
    const deduplication = searchParams.get("deduplication") || "skip"; // skip, update, duplicate
    const listId = searchParams.get("listId") || "";
    const tagsParam = searchParams.get("tags") || "";

    if (!importId) {
      return Response.json({ error: "Missing importId parameter" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin()!;

    // 1. Fetch staged pending rows
    const { data: stagedRows, error: fetchRowsErr } = await supabase
      .from("company_import_rows")
      .select("*")
      .eq("import_id", importId)
      .eq("status", "pending")
      .eq("owner_id", userId);

    if (fetchRowsErr) throw fetchRowsErr;

    let successCount = 0;
    let failedCount = 0;

    const globalTags = tagsParam
      ? tagsParam.split(",").map((t) => t.trim()).filter(Boolean)
      : [];

    // 2. Loop and process staged company rows
    for (const row of stagedRows || []) {
      try {
        const data = row.row_data as Record<string, string>;
        
        const name = data.name || "";
        const website = data.website || "";
        const domain = data.domain || (website ? website.replace(/^(https?:\/\/)?(www\.)?/, "").split("/")[0] : "");
        const industry = data.industry || "";
        const companySize = data.company_size || "";
        const phone = data.phone || "";
        const linkedinUrl = data.linkedin_url || "";
        const city = data.city || "";
        const state = data.state || "";
        const country = data.country || "";

        if (!name.trim()) {
          throw new Error("Missing company name in source row data");
        }

        let finalCompanyId = null;
        let isNew = true;

        // Check duplicates
        let existingCo = null;
        const { data: matchedCos } = await supabase
          .from("companies")
          .select("id")
          .eq("owner_id", userId)
          .ilike("name", name.trim())
          .limit(1);

        if (matchedCos && matchedCos.length > 0) {
          existingCo = matchedCos[0];
        }

        if (existingCo) {
          if (deduplication === "skip") {
            // Update status & skip row
            await supabase
              .from("company_import_rows")
              .update({ status: "completed" })
              .eq("id", row.id);
            
            successCount++;
            continue;
          } else if (deduplication === "update") {
            // Update existing company properties
            const { error: updErr } = await supabase
              .from("companies")
              .update({
                website: website.trim() || undefined,
                domain: domain.trim() || undefined,
                phone: phone.trim() || undefined,
                industry: industry.trim() || undefined,
                company_size: companySize || undefined,
                linkedin_url: linkedinUrl.trim() || undefined,
                city: city.trim() || undefined,
                state: state.trim() || undefined,
                country: country.trim() || undefined,
              })
              .eq("id", existingCo.id);

            if (updErr) throw updErr;
            finalCompanyId = existingCo.id;
            isNew = false;
          }
        }

        if (isNew) {
          const { data: newCo, error: insertErr } = await supabase
            .from("companies")
            .insert({
              owner_id: userId,
              name: name.trim(),
              website: website.trim() || null,
              domain: domain.trim() || null,
              phone: phone.trim() || null,
              industry: industry.trim() || null,
              company_size: companySize || null,
              linkedin_url: linkedinUrl.trim() || null,
              city: city.trim() || null,
              state: state.trim() || null,
              country: country.trim() || null,
            })
            .select("id")
            .single();

          if (insertErr) throw insertErr;
          finalCompanyId = newCo.id;
        }

        // 3. Create List membership if provided
        if (listId && finalCompanyId) {
          try {
            await supabase
              .from("company_list_members")
              .insert({
                list_id: listId,
                company_id: finalCompanyId,
                owner_id: userId,
              });
          } catch (e) {
            // Ignore duplicate member conflicts
          }
        }

        // 4. Apply custom tags
        if (globalTags.length > 0 && finalCompanyId) {
          try {
            const tagPayloads = globalTags.map((tag) => ({
              company_id: finalCompanyId,
              tag,
              owner_id: userId,
            }));
            await supabase.from("company_tags").insert(tagPayloads);
          } catch (e) {
            // Ignore duplicate tag conflicts
          }
        }

        // 5. Update row progress state
        await supabase
          .from("company_import_rows")
          .update({ status: "completed" })
          .eq("id", row.id);

        successCount++;
      } catch (rowErr) {
        console.error("Error processing staged company row:", rowErr);
        failedCount++;
        await supabase
          .from("company_import_rows")
          .update({
            status: "failed",
            error_message: rowErr instanceof Error ? rowErr.message : "Staged row exception",
          })
          .eq("id", row.id);
      }
    }

    // 6. Update overall company imports status
    await supabase
      .from("company_imports")
      .update({
        status: "completed",
        processed_rows: stagedRows?.length || 0,
        successful_rows: successCount,
        failed_rows: failedCount,
      })
      .eq("id", importId);

    return Response.json({ success: true, successCount, failedCount });
  } catch (err) {
    console.error("Error processing company imports:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Server error processing imports" },
      { status: 500 }
    );
  }
}
