import { getSupabaseAdmin } from "./config/supabase";
import { toCamelCase, toSnakeCase } from "./utils/dbMapping";

export interface FolderList {
  id: string;
  name: string;
  type: "people" | "company";
  memberCount: number;
  folderId: string | null;
}

export interface Folder {
  id: string;
  ownerId: string;
  name: string;
  createdAt: string;
  lists: FolderList[];
  listCount: number;
}

export async function getFolders(ownerId: string): Promise<Folder[]> {
  const supabase = getSupabaseAdmin()!;
  
  // 1. Fetch folders
  const { data: folders, error: folderError } = await supabase
    .from("folders")
    .select("*")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false });

  if (folderError) throw folderError;

  // 2. Fetch all people lists and company lists for this owner to map lists to folders
  const { data: peopleLists, error: peopleError } = await supabase
    .from("people_lists")
    .select("*")
    .eq("owner_id", ownerId);

  if (peopleError) throw peopleError;

  const { data: companyLists, error: companyError } = await supabase
    .from("company_lists")
    .select("*")
    .eq("owner_id", ownerId);

  if (companyError) throw companyError;

  // 3. Get member counts for people lists
  const mappedPeopleLists: FolderList[] = await Promise.all(
    (peopleLists || []).map(async (list: any) => {
      const { count, error: countError } = await supabase
        .from("people_list_members")
        .select("*", { count: "exact", head: true })
        .eq("list_id", list.id);
      
      if (countError) throw countError;
      return {
        id: list.id,
        name: list.name,
        type: "people" as const,
        memberCount: count || 0,
        folderId: list.folder_id,
      };
    })
  );

  // 4. Get member counts for company lists
  const mappedCompanyLists: FolderList[] = await Promise.all(
    (companyLists || []).map(async (list: any) => {
      const { count, error: countError } = await supabase
        .from("company_list_members")
        .select("*", { count: "exact", head: true })
        .eq("list_id", list.id);
      
      if (countError) throw countError;
      return {
        id: list.id,
        name: list.name,
        type: "company" as const,
        memberCount: count || 0,
        folderId: list.folder_id,
      };
    })
  );

  const allLists = [...mappedPeopleLists, ...mappedCompanyLists];

  // 5. Structure folders with their lists nested
  const structuredFolders: Folder[] = (folders || []).map((folder: any) => {
    const listsInFolder = allLists.filter((list) => list.folderId === folder.id);
    return {
      id: folder.id,
      ownerId: folder.owner_id,
      name: folder.name,
      createdAt: folder.created_at,
      lists: listsInFolder,
      listCount: listsInFolder.length,
    };
  });

  return toCamelCase(structuredFolders);
}

export async function createFolder(ownerId: string, name: string): Promise<Folder> {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("folders")
    .insert(toSnakeCase({ ownerId, name }))
    .select()
    .single();

  if (error) throw error;
  return toCamelCase({ ...data, lists: [], listCount: 0 });
}

export async function updateFolder(id: string, ownerId: string, name: string): Promise<Folder> {
  const supabase = getSupabaseAdmin()!;
  const { data, error } = await supabase
    .from("folders")
    .update(toSnakeCase({ name }))
    .eq("id", id)
    .eq("owner_id", ownerId)
    .select()
    .single();

  if (error) throw error;
  return toCamelCase(data);
}

export async function deleteFolder(id: string, ownerId: string): Promise<{ success: boolean }> {
  const supabase = getSupabaseAdmin()!;
  const { error } = await supabase
    .from("folders")
    .delete()
    .eq("id", id)
    .eq("owner_id", ownerId);

  if (error) throw error;
  return { success: true };
}

export async function getFolderLists(folderId: string): Promise<FolderList[]> {
  const supabase = getSupabaseAdmin()!;
  
  const { data: peopleLists, error: peopleError } = await supabase
    .from("people_lists")
    .select("*")
    .eq("folder_id", folderId);

  if (peopleError) throw peopleError;

  const { data: companyLists, error: companyError } = await supabase
    .from("company_lists")
    .select("*")
    .eq("folder_id", folderId);

  if (companyError) throw companyError;

  const mappedPeopleLists = await Promise.all(
    (peopleLists || []).map(async (list: any) => {
      const { count, error: countError } = await supabase
        .from("people_list_members")
        .select("*", { count: "exact", head: true })
        .eq("list_id", list.id);
      
      if (countError) throw countError;
      return {
        id: list.id,
        name: list.name,
        type: "people" as const,
        memberCount: count || 0,
        folderId: list.folder_id,
      };
    })
  );

  const mappedCompanyLists = await Promise.all(
    (companyLists || []).map(async (list: any) => {
      const { count, error: countError } = await supabase
        .from("company_list_members")
        .select("*", { count: "exact", head: true })
        .eq("list_id", list.id);
      
      if (countError) throw countError;
      return {
        id: list.id,
        name: list.name,
        type: "company" as const,
        memberCount: count || 0,
        folderId: list.folder_id,
      };
    })
  );

  return toCamelCase([...mappedPeopleLists, ...mappedCompanyLists]);
}
