import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@outreach/core/src/config/supabase";

export async function POST(req: NextRequest) {
  try {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const importId = searchParams.get("importId");
    const deduplication = searchParams.get("deduplication") || "skip"; // skip, update, duplicate
    const campaignId = searchParams.get("campaignId") || "";
    const listId = searchParams.get("listId") || "";
    const tagsParam = searchParams.get("tags") || "";

    if (!importId) {
      return Response.json({ error: "Missing importId parameter" }, { status: 400 });
    }

    const supabase = getSupabaseAdmin()!;

    // 1. Fetch staged pending rows
    const { data: stagedRows, error: fetchRowsErr } = await supabase
      .from("people_import_rows")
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

    // 2. Loop and process each row
    for (const row of stagedRows || []) {
      try {
        const data = row.row_data as Record<string, string>;
        
        const firstName = data.first_name || "";
        const lastName = data.last_name || "";
        const email = data.email || "";
        const phone = data.phone || "";
        const companyName = data.company_name || "";
        const jobTitle = data.job_title || "";
        const website = data.website || "";
        const linkedinUrl = data.linkedin_url || "";
        const city = data.city || "";
        const state = data.state || "";
        const country = data.country || "";

        let companyId = null;

        // Resolve or create company if present
        if (companyName.trim()) {
          const { data: existingCo } = await supabase
            .from("companies")
            .select("id")
            .eq("owner_id", userId)
            .ilike("name", companyName.trim())
            .limit(1);

          if (existingCo && existingCo.length > 0) {
            companyId = existingCo[0].id;
          } else {
            // Auto create company
            const { data: newCo, error: coErr } = await supabase
              .from("companies")
              .insert({
                owner_id: userId,
                name: companyName.trim(),
                website: website.trim() || null,
                domain: website.trim() ? website.trim().replace(/^(https?:\/\/)?(www\.)?/, "").split("/")[0] : null,
              })
              .select("id")
              .single();

            if (!coErr && newCo) {
              companyId = newCo.id;
            }
          }
        }

        const fullName = `${firstName.trim()} ${lastName.trim()}`.trim() || null;
        let finalPersonId = null;
        let isNew = true;

        // Check if contact already exists in CRM (by email or phone)
        let existingPerson = null;
        if (email.trim() || phone.trim()) {
          let personQuery = supabase
            .from("people")
            .select("id, email, phone")
            .eq("owner_id", userId);

          const orConditions = [];
          if (email.trim()) orConditions.push(`email.eq.${email.trim()}`);
          if (phone.trim()) orConditions.push(`phone.eq.${phone.trim()}`);
          
          if (orConditions.length > 0) {
            personQuery = personQuery.or(orConditions.join(","));
          }

          const { data: matchedPeople } = await personQuery.limit(1);
          if (matchedPeople && matchedPeople.length > 0) {
            existingPerson = matchedPeople[0];
          }
        }

        // Deduplication Handling
        if (existingPerson) {
          if (deduplication === "skip") {
            // Update status & skip
            await supabase
              .from("people_import_rows")
              .update({ status: "completed" })
              .eq("id", row.id);
            
            successCount++;
            continue; // Go to next staged row
          } else if (deduplication === "update") {
            // Update existing record
            const { error: updErr } = await supabase
              .from("people")
              .update({
                first_name: firstName.trim() || undefined,
                last_name: lastName.trim() || undefined,
                full_name: fullName || undefined,
                job_title: jobTitle.trim() || undefined,
                company_id: companyId || undefined,
                linkedin_url: linkedinUrl.trim() || undefined,
                website: website.trim() || undefined,
                city: city.trim() || undefined,
                state: state.trim() || undefined,
                country: country.trim() || undefined,
              })
              .eq("id", existingPerson.id);

            if (updErr) throw updErr;
            finalPersonId = existingPerson.id;
            isNew = false;
          }
        }

        // Create new contact if duplicate allowed or no existing found
        if (isNew) {
          const { data: newPerson, error: insertErr } = await supabase
            .from("people")
            .insert({
              owner_id: userId,
              first_name: firstName.trim() || null,
              last_name: lastName.trim() || null,
              full_name: fullName,
              email: email.trim() || null,
              phone: phone.trim() || null,
              job_title: jobTitle.trim() || null,
              company_id: companyId,
              linkedin_url: linkedinUrl.trim() || null,
              website: website.trim() || null,
              city: city.trim() || null,
              state: state.trim() || null,
              country: country.trim() || null,
            })
            .select("id")
            .single();

          if (insertErr) throw insertErr;
          finalPersonId = newPerson.id;
        }

        // 3. Create Custom List membership if provided
        if (listId && finalPersonId) {
          try {
            await supabase
              .from("people_list_members")
              .insert({
                list_id: listId,
                people_id: finalPersonId,
                owner_id: userId,
              });
          } catch (e) {
            // Ignore duplicate member conflicts
          }
        }

        // 4. Apply custom tags
        if (globalTags.length > 0 && finalPersonId) {
          try {
            const tagPayloads = globalTags.map((tag) => ({
              people_id: finalPersonId,
              tag,
              owner_id: userId,
            }));
            await supabase.from("people_tags").insert(tagPayloads);
          } catch (e) {
            // Ignore duplicate tag conflicts
          }
        }

        // 5. Link Campaign Membership
        if (campaignId && finalPersonId) {
          try {
            // Normalize phone mapping for campaign leads constraint
            const normalizedPhone = phone.trim().replace(/[\s\-\(\)]/g, "");
            const cleanPhone = normalizedPhone.startsWith("+") ? normalizedPhone : `+${normalizedPhone}`;
            
            await supabase
              .from("leads")
              .insert({
                owner_id: userId,
                campaign_id: campaignId,
                person_id: finalPersonId,
                business_name: companyName.trim() || fullName || "CRM Lead",
                phone_number: cleanPhone,
                status: "pending",
              });
          } catch (e) {
            // Ignore duplicate campaign memberships
          }
        }

        // 6. Update row progress state
        await supabase
          .from("people_import_rows")
          .update({ status: "completed" })
          .eq("id", row.id);

        successCount++;
      } catch (rowErr) {
        console.error("Error processing staged row:", rowErr);
        failedCount++;
        await supabase
          .from("people_import_rows")
          .update({
            status: "failed",
            error_message: rowErr instanceof Error ? rowErr.message : "Staged row exception",
          })
          .eq("id", row.id);
      }
    }

    // 7. Update overall imports manager stats
    await supabase
      .from("people_imports")
      .update({
        status: "completed",
        processed_rows: stagedRows?.length || 0,
        successful_rows: successCount,
        failed_rows: failedCount,
      })
      .eq("id", importId);

    return NextResponse.json({ success: true, successCount, failedCount });
  } catch (err) {
    console.error("Error processing people imports:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Server error processing imports" },
      { status: 500 }
    );
  }
}
