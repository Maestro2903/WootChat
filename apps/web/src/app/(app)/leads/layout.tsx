"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Search, Plus, Users, Building2, Folder, FolderOpen, List, Upload, FolderPlus, Trash2 } from "lucide-react";
import { useState, useEffect } from "react";
import { getFolders, createFolder, deleteFolder, Folder as APIFolder } from "@/lib/api";

export default function LeadsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "";
  const [folders, setFolders] = useState<APIFolder[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [loading, setLoading] = useState(true);

  // Segment matches
  const isCompaniesActive = pathname.startsWith("/leads/companies");
  const isPeopleActive = !isCompaniesActive;

  // Exact page matches to highlight sub-lists
  const isAllPeopleActive = pathname === "/leads" || pathname === "/leads/people";
  const isAllCompaniesActive = pathname === "/leads/companies";
  const isImportsActive = pathname.startsWith("/leads/imports");
  const isListsActive = pathname.startsWith("/leads/lists");

  useEffect(() => {
    fetchFolders();
    const handleUpdate = () => fetchFolders();
    window.addEventListener("crm-folders-updated", handleUpdate);
    return () => window.removeEventListener("crm-folders-updated", handleUpdate);
  }, []);

  const fetchFolders = async () => {
    try {
      const res = await getFolders();
      if (res.success && res.data) {
        setFolders(res.data);
      }
    } catch (err) {
      console.error("Failed to load folders:", err);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      const res = await createFolder(newFolderName.trim());
      if (res.success && res.data) {
        setFolders((prev) => [res.data, ...prev]);
        setExpandedFolders((prev) => ({ ...prev, [res.data.id]: true }));
        setNewFolderName("");
        setIsCreatingFolder(false);
      }
    } catch (err) {
      console.error("Failed to create folder:", err);
    }
  };

  const handleDeleteFolder = async (folderId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm("Are you sure you want to delete this folder? Nested lists will be unlinked.")) return;
    try {
      const res = await deleteFolder(folderId);
      if (res.success) {
        setFolders((prev) => prev.filter((f) => f.id !== folderId));
      }
    } catch (err) {
      console.error("Failed to delete folder:", err);
    }
  };

  const toggleFolder = (folderId: string) => {
    setExpandedFolders((prev) => ({ ...prev, [folderId]: !prev[folderId] }));
  };

  return (
    <div className="flex h-full w-full bg-white overflow-hidden">
      {/* Hunter.io style Left Inner Sidebar */}
      <aside className="w-56 shrink-0 bg-white border-r border-[#E5E7EB] flex flex-col p-4 space-y-5 overflow-y-auto">
        
        {/* Segmented Tab Switcher */}
        <div className="bg-[#F3F4F6] p-0.5 rounded-[6px] border border-[#E5E7EB] flex">
          <Link
            href="/leads/people"
            className={`flex-1 text-center py-1 text-xs font-semibold rounded-[4px] transition-all duration-150 ${
              isPeopleActive
                ? "bg-white text-[#1F2937] shadow-sm border border-[#E5E7EB]/20"
                : "text-[#6B7280] hover:text-[#1F2937]"
            }`}
          >
            People
          </Link>
          <Link
            href="/leads/companies"
            className={`flex-1 text-center py-1 text-xs font-semibold rounded-[4px] transition-all duration-150 ${
              isCompaniesActive
                ? "bg-white text-[#1F2937] shadow-sm border border-[#E5E7EB]/20"
                : "text-[#6B7280] hover:text-[#1F2937]"
            }`}
          >
            Companies
          </Link>
        </div>

        {/* Directory Listings */}
        <div className="space-y-1">
          {isPeopleActive ? (
            <>
              <Link
                href="/leads/people"
                className={`flex items-center justify-between px-3 py-2 rounded-[8px] text-[13px] font-medium transition-all duration-150 ${
                  isAllPeopleActive
                    ? "bg-[#E5E7EB] text-[#1F2937] font-semibold"
                    : "text-[#6B7280] hover:text-[#1F2937] hover:bg-[#F3F4F6]"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Users size={14} className="shrink-0" />
                  <span>All people</span>
                </div>
              </Link>
              <Link
                href="/leads/imports"
                className={`flex items-center justify-between px-3 py-2 rounded-[8px] text-[13px] font-medium transition-all duration-150 ${
                  isImportsActive
                    ? "bg-[#E5E7EB] text-[#1F2937] font-semibold"
                    : "text-[#6B7280] hover:text-[#1F2937] hover:bg-[#F3F4F6]"
                }`}
              >
                <div className="flex items-center gap-2">
                  <Upload size={14} className="shrink-0" />
                  <span>Import logs</span>
                </div>
              </Link>
            </>
          ) : (
            <Link
              href="/leads/companies"
              className={`flex items-center justify-between px-3 py-2 rounded-[8px] text-[13px] font-medium transition-all duration-150 ${
                isAllCompaniesActive
                  ? "bg-[#E5E7EB] text-[#1F2937] font-semibold"
                  : "text-[#6B7280] hover:text-[#1F2937] hover:bg-[#F3F4F6]"
              }`}
            >
              <div className="flex items-center gap-2">
                <Building2 size={14} className="shrink-0" />
                <span>All companies</span>
              </div>
            </Link>
          )}
        </div>

        {/* Folders Section */}
        <div className="space-y-2 pt-2 border-t border-[#E5E7EB]">
          <div className="flex items-center justify-between px-2 text-[#6B7280]">
            <span className="text-[10px] font-semibold uppercase tracking-wider">Folders</span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsCreatingFolder(!isCreatingFolder)}
                className="hover:text-[#1F2937]"
                title="Create folder"
              >
                <FolderPlus size={12} />
              </button>
            </div>
          </div>

          {isCreatingFolder && (
            <form onSubmit={handleCreateFolder} className="px-2 py-1 flex items-center gap-1.5">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Enter folder name"
                className="w-full text-xs px-2 py-1 border border-[#E5E7EB] rounded focus:outline-none focus:border-[var(--primary)]"
                autoFocus
              />
              <button
                type="submit"
                className="text-[10px] font-semibold bg-[var(--primary)] text-white px-2 py-1 rounded hover:bg-[var(--primary-hover)]"
              >
                Add
              </button>
            </form>
          )}

          <div className="space-y-1">
            {loading ? (
              <div className="text-[11px] text-[#9CA3AF] pl-2 italic">Loading folders...</div>
            ) : folders.length === 0 ? (
              <div className="text-[11px] text-[#9CA3AF] pl-2">No folders yet</div>
            ) : (
              folders.map((folder) => (
                <div key={folder.id} className="space-y-0.5">
                  <div
                    onClick={() => toggleFolder(folder.id)}
                    className="flex items-center justify-between px-2.5 py-1.5 rounded-[8px] text-[13px] font-medium text-[#4B5563] hover:text-[#1F2937] hover:bg-[#F3F4F6] cursor-pointer group transition-all duration-150"
                  >
                    <div className="flex items-center gap-2 truncate">
                      {expandedFolders[folder.id] ? (
                        <FolderOpen size={14} className="shrink-0 text-amber-500" />
                      ) : (
                        <Folder size={14} className="shrink-0 text-amber-500" />
                      )}
                      <span className="truncate">{folder.name}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] bg-[#F3F4F6] text-[#6B7280] border border-[#E5E7EB] px-1.5 py-0.2 rounded-full font-semibold">
                        {folder.listCount}
                      </span>
                      <button
                        onClick={(e) => handleDeleteFolder(folder.id, e)}
                        className="opacity-0 group-hover:opacity-100 hover:text-red-600 transition-opacity p-0.5"
                        title="Delete folder"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>

                  {expandedFolders[folder.id] && (
                    <div className="pl-4 ml-3 border-l border-[#E5E7EB] space-y-0.5">
                      {folder.lists && folder.lists.length > 0 ? (
                        folder.lists.map((list) => {
                          const listUrl = list.type === "people" 
                            ? `/leads/people?listId=${list.id}` 
                            : `/leads/companies?listId=${list.id}`;
                          const isCurrentListActive = pathname.startsWith(listUrl.split("?")[0]) && pathname.includes(list.id);
                          return (
                            <Link
                              key={list.id}
                              href={listUrl}
                              className={`flex items-center justify-between px-2.5 py-1 rounded-[6px] text-[12px] font-medium transition-all duration-150 ${
                                isCurrentListActive
                                  ? "bg-[#E5E7EB] text-[#1F2937] font-semibold"
                                  : "text-[#6B7280] hover:text-[#1F2937] hover:bg-[#F3F4F6]"
                              }`}
                            >
                              <div className="flex items-center gap-1.5 truncate">
                                <List size={12} className="shrink-0 text-[#9CA3AF]" />
                                <span className="truncate">{list.name}</span>
                              </div>
                              <span className="text-[10px] text-[#9CA3AF]">
                                ({list.memberCount})
                              </span>
                            </Link>
                          );
                        })
                      ) : (
                        <div className="text-[11px] text-[#9CA3AF] pl-2.5 py-1 italic">
                          No lists
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

      </aside>

      {/* Main Workspace Area */}
      <div className="flex-1 h-full overflow-y-auto bg-white p-6 md:p-8 lg:p-10">
        {children}
      </div>
    </div>
  );
}
