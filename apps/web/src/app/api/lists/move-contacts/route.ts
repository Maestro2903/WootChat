import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@outreach/core/src/config/supabase";

export async function POST(req: NextRequest) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: {
    entityType: "people" | "company";
    folderId?: string;
    newFolderName?: string;
    listId?: string;
    newListName?: string;
    contactIds: string[];
    fromListId?: string;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const { entityType, folderId, newFolderName, listId, newListName, contactIds, fromListId } = body;

  if (!entityType || !["people", "company"].includes(entityType)) {
    return NextResponse.json({ error: "entityType must be 'people' or 'company'" }, { status: 400 });
  }

  if (!contactIds || !Array.isArray(contactIds) || contactIds.length === 0) {
    return NextResponse.json({ error: "contactIds must be a non-empty array" }, { status: 400 });
  }

  const supabase = getSupabaseAdmin()!;

  try {
    let resolvedFolderId = folderId || null;

    // 1. Resolve or Create Folder
    if (newFolderName?.trim()) {
      const { data: newFolder, error: folderErr } = await supabase
        .from("folders")
        .insert({ name: newFolderName.trim(), owner_id: userId })
        .select("id")
        .single();
      
      if (folderErr) throw folderErr;
      resolvedFolderId = newFolder.id;
    }

    // 2. Resolve or Create List
    let resolvedListId = listId || null;
    const listTable = entityType === "people" ? "people_lists" : "company_lists";

    if (newListName?.trim()) {
      const { data: newList, error: listErr } = await supabase
        .from(listTable)
        .insert({
          name: newListName.trim(),
          owner_id: userId,
          folder_id: resolvedFolderId || null,
        })
        .select("id")
        .single();

      if (listErr) throw listErr;
      resolvedListId = newList.id;
    } else if (resolvedFolderId && resolvedListId) {
      // Update existing list to match selected folder
      const { error: updateListErr } = await supabase
        .from(listTable)
        .update({ folder_id: resolvedFolderId })
        .eq("id", resolvedListId)
        .eq("owner_id", userId);

      if (updateListErr) throw updateListErr;
    }

    if (!resolvedListId) {
      return NextResponse.json({ error: "A list must be specified or created" }, { status: 400 });
    }

    // 3. Move members
    const membersTable = entityType === "people" ? "people_list_members" : "company_list_members";
    const contactIdColumn = entityType === "people" ? "people_id" : "company_id";

    // Delete members from the source list if fromListId is specified
    if (fromListId && fromListId !== resolvedListId) {
      const { error: deleteErr } = await supabase
        .from(membersTable)
        .delete()
        .eq("list_id", fromListId)
        .in(contactIdColumn, contactIds)
        .eq("owner_id", userId);

      if (deleteErr) throw deleteErr;
    }

    // Insert/upsert into target list
    const payloads = contactIds.map((cid) => ({
      list_id: resolvedListId,
      [contactIdColumn]: cid,
      owner_id: userId,
    }));

    const { error: insertErr } = await supabase
      .from(membersTable)
      .upsert(payloads, { onConflict: `list_id,${contactIdColumn}` });

    if (insertErr) throw insertErr;

    return NextResponse.json({ success: true, folderId: resolvedFolderId, listId: resolvedListId });
  } catch (err: any) {
    console.error("[POST /api/lists/move-contacts]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
