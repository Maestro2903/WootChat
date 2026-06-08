"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Folder, FolderOpen, List, ChevronRight, ChevronDown, Plus, Trash2, FolderPlus } from "lucide-react";
import { getFolders, createFolder, deleteFolder, Folder as APIFolder } from "@/lib/api";

export default function FoldersPage() {
  const [folders, setFolders] = useState<APIFolder[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({});
  const [isCreating, setIsCreating] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchFolders();
  }, []);

  const fetchFolders = async () => {
    try {
      const res = await getFolders();
      if (res.success && res.data) {
        setFolders(res.data);
        // Expand all by default on the folders page
        const expanded: Record<string, boolean> = {};
        res.data.forEach((f) => {
          expanded[f.id] = true;
        });
        setExpandedFolders(expanded);
      }
    } catch (err) {
      console.error("Failed to fetch folders:", err);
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
        setIsCreating(false);
      }
    } catch (err) {
      console.error("Failed to create folder:", err);
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    if (!confirm("Are you sure you want to delete this folder? All nested lists will be unlinked.")) return;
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
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between border-b border-[#E5E7EB] pb-5">
        <div>
          <h1 className="text-2xl font-bold text-[#1F2937]">Folder Management</h1>
          <p className="text-sm text-[#6B7280]">
            Organize lists of people and companies into custom folders.
          </p>
        </div>
        <button
          onClick={() => setIsCreating(!isCreating)}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-[8px] text-sm font-semibold transition-all shadow-sm"
        >
          <FolderPlus size={16} />
          <span>New Folder</span>
        </button>
      </div>

      {isCreating && (
        <form
          onSubmit={handleCreateFolder}
          className="p-4 bg-[#F9FAFB] border border-[#E5E7EB] rounded-[12px] flex items-center gap-3 max-w-md shadow-sm"
        >
          <input
            type="text"
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Enter folder name"
            className="flex-1 px-3 py-2 border border-[#E5E7EB] rounded-[8px] text-sm focus:outline-none focus:border-indigo-500 bg-white"
            autoFocus
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="px-3.5 py-2 text-sm text-[#6B7280] hover:text-[#1F2937]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-[8px]"
            >
              Create
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <span className="text-sm text-[#6B7280] italic">Loading folders...</span>
        </div>
      ) : folders.length === 0 ? (
        <div className="text-center py-16 border-2 border-dashed border-[#E5E7EB] rounded-[12px] p-6">
          <Folder size={40} className="mx-auto text-[#9CA3AF] mb-3" />
          <h3 className="text-sm font-semibold text-[#1F2937]">No folders created</h3>
          <p className="text-xs text-[#6B7280] mt-1">
            Get started by organizing your target outreach segments into folders.
          </p>
          <button
            onClick={() => setIsCreating(true)}
            className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-semibold rounded-[6px]"
          >
            <Plus size={14} />
            <span>Create Folder</span>
          </button>
        </div>
      ) : (
        <div className="grid gap-4">
          {folders.map((folder) => (
            <div
              key={folder.id}
              className="border border-[#E5E7EB] rounded-[12px] bg-white overflow-hidden shadow-sm hover:border-[#D1D5DB] transition-all"
            >
              {/* Folder Header */}
              <div
                onClick={() => toggleFolder(folder.id)}
                className="flex items-center justify-between p-4 bg-[#F9FAFB] cursor-pointer border-b border-[#E5E7EB] select-none"
              >
                <div className="flex items-center gap-3">
                  <div className="text-[#6B7280] hover:text-[#1F2937] p-0.5">
                    {expandedFolders[folder.id] ? (
                      <ChevronDown size={16} />
                    ) : (
                      <ChevronRight size={16} />
                    )}
                  </div>
                  {expandedFolders[folder.id] ? (
                    <FolderOpen className="text-amber-500" size={20} />
                  ) : (
                    <Folder className="text-amber-500" size={20} />
                  )}
                  <span className="font-semibold text-sm text-[#1F2937]">{folder.name}</span>
                  <span className="text-xs bg-[#E5E7EB] text-[#4B5563] px-2 py-0.5 rounded-full font-medium">
                    {folder.listCount} {folder.listCount === 1 ? "list" : "lists"}
                  </span>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteFolder(folder.id);
                  }}
                  className="text-[#9CA3AF] hover:text-red-600 transition-colors p-1"
                  title="Delete Folder"
                >
                  <Trash2 size={16} />
                </button>
              </div>

              {/* Folder Lists Nested */}
              {expandedFolders[folder.id] && (
                <div className="divide-y divide-[#E5E7EB]">
                  {folder.lists && folder.lists.length > 0 ? (
                    folder.lists.map((list) => (
                      <div
                        key={list.id}
                        className="flex items-center justify-between px-6 py-3 hover:bg-[#F9FAFB] transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <List size={16} className="text-[#9CA3AF]" />
                          <Link
                            href={
                              list.type === "people"
                                ? `/leads/people?listId=${list.id}`
                                : `/leads/companies?listId=${list.id}`
                            }
                            className="text-sm font-medium text-indigo-600 hover:text-indigo-800 hover:underline"
                          >
                            {list.name}
                          </Link>
                          <span className="text-[10px] uppercase font-semibold text-[#6B7280] bg-[#F3F4F6] border border-[#E5E7EB] px-1.5 py-0.2 rounded">
                            {list.type}
                          </span>
                        </div>
                        <div className="text-xs text-[#6B7280]">
                          <span className="font-semibold text-[#1F2937]">{list.memberCount}</span>{" "}
                          leads
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="p-6 text-center text-xs text-[#9CA3AF] italic">
                      This folder has no lists yet. Create or assign lists here.
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
