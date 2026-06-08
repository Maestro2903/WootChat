"use client";

import { useEffect, useState } from "react";
import {
  Loader2,
  ListFilter,
  Plus,
  Trash2,
  FolderOpen,
  ArrowRight,
  Sparkles,
  Users,
  Building,
  Sliders,
  Settings,
  Calendar
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Badge } from "@/components/ui/Badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import { Button } from "@/components/ui/Button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  FormField,
} from "@/components/ui/Dialog";
import {
  getLists,
  createList,
  deleteList,
  testSegment,
  type CustomList,
} from "@/lib/api";

export default function ListsCRMPage() {
  const [activeTab, setActiveTab] = useState<"people" | "company">("people");
  const [lists, setLists] = useState<CustomList[]>([]);
  const [loading, setLoading] = useState(true);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Dynamic Segment Builder State
  const [industryRule, setIndustryRule] = useState("");
  const [sizeRule, setSizeRule] = useState("");
  const [matchingCount, setMatchingCount] = useState<number | null>(null);
  const [calculating, setCalculating] = useState(false);

  const fetchLists = async () => {
    setLoading(true);
    try {
      const res = await getLists(activeTab);
      setLists(res.data || []);
    } catch (err) {
      console.error("Error fetching lists:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLists();
  }, [activeTab]);

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    setIsSubmitting(true);

    try {
      await createList(newListName.trim(), activeTab);
      setIsCreateOpen(false);
      setNewListName("");
      fetchLists();
    } catch (err) {
      console.error(err);
      alert("Failed to create list");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteList = async (id: string) => {
    if (!confirm("Are you sure you want to delete this list? Members are not deleted from your CRM.")) return;
    try {
      await deleteList(id, activeTab);
      fetchLists();
    } catch (err) {
      console.error(err);
      alert("Failed to delete list");
    }
  };

  const handleTestSegment = async () => {
    setCalculating(true);
    try {
      const res = await testSegment(
        industryRule.trim() || undefined,
        sizeRule || undefined
      );
      setMatchingCount(res.data?.count ?? 0);
    } catch (err) {
      console.error(err);
    } finally {
      setCalculating(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)] font-sans">Custom Lists & Segments</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">
            Organize static CRM contacts and build dynamic rule-based target audiences
          </p>
        </div>
        <Button onClick={() => setIsCreateOpen(true)} className="flex items-center gap-2">
          <Plus size={16} />
          <span>New List</span>
        </Button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[#e5e3df]/60 gap-4">
        <button
          onClick={() => setActiveTab("people")}
          className={`pb-3 text-sm font-semibold transition-colors flex items-center gap-2 ${
            activeTab === "people"
              ? "border-b-2 border-[#f05a3b] text-[#191919]"
              : "text-[#6b6b6b] hover:text-[#191919]"
          }`}
        >
          <Users size={16} />
          <span>People Lists</span>
        </button>
        <button
          onClick={() => setActiveTab("company")}
          className={`pb-3 text-sm font-semibold transition-colors flex items-center gap-2 ${
            activeTab === "company"
              ? "border-b-2 border-[#f05a3b] text-[#191919]"
              : "text-[#6b6b6b] hover:text-[#191919]"
          }`}
        >
          <Building size={16} />
          <span>Company Lists</span>
        </button>
      </div>

      {/* Main content grid split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left lists table */}
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-[var(--card)] rounded-[8px] overflow-hidden shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>List Name</TableHead>
                  <TableHead>Target Type</TableHead>
                  <TableHead>Member Count</TableHead>
                  <TableHead>Created At</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-12">
                      <Loader2 size={24} className="animate-spin mx-auto text-[var(--muted-foreground)]" />
                    </TableCell>
                  </TableRow>
                ) : lists.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-16">
                      <div className="flex flex-col items-center gap-3">
                        <FolderOpen size={36} className="text-[var(--border)]" />
                        <div>
                          <p className="text-sm font-medium text-[var(--foreground)]">No lists created yet</p>
                          <p className="text-xs text-[var(--muted-foreground)] mt-1">
                            Click "New List" above to create static CRM list collections
                          </p>
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  lists.map((list) => (
                    <TableRow key={list.id} className="group">
                      <TableCell className="font-semibold text-[var(--foreground)]">
                        {list.name}
                      </TableCell>
                      <TableCell className="capitalize text-sm text-[var(--muted-foreground)]">
                        {list.type}
                      </TableCell>
                      <TableCell>
                        <Badge variant="accent" className="font-medium text-xs">
                          {list.memberCount} records
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-[var(--muted-foreground)] font-mono">
                        <div className="flex items-center gap-1">
                          <Calendar size={11} />
                          <span>
                            {new Intl.DateTimeFormat("en-US", {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            }).format(new Date(list.createdAt))}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleDeleteList(list.id)}
                          className="text-[var(--muted-foreground)] hover:text-red-500 hover:bg-red-50"
                        >
                          <Trash2 size={14} />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>

        {/* Right segment builder */}
        <div className="space-y-4">
          <div className="bg-white rounded-[8px] p-5 border border-[#e5e3df]/60 shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-[#f05a3b]" />
              <h2 className="font-bold text-sm text-[#191919]">Dynamic Segment Builder</h2>
            </div>
            <p className="text-xs text-[#6b6b6b] leading-normal">
              Preview matching leads before saving this list
            </p>

            <div className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-[#6b6b6b] uppercase">Industry Rule</label>
                <Input
                  placeholder="Enter industry"
                  value={industryRule}
                  onChange={(e) => setIndustryRule(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-[#6b6b6b] uppercase">Company Size</label>
                <select
                  value={sizeRule}
                  onChange={(e) => setSizeRule(e.target.value)}
                  className="w-full rounded-[8px] border border-[#e5e3df] bg-white px-3 py-2 text-sm text-[var(--foreground)] focus:border-[var(--primary)] focus:ring-1 focus:ring-[var(--primary)] focus-visible:outline-none"
                >
                  <option value="">All sizes</option>
                  <option value="1-10">1-10 employees</option>
                  <option value="11-50">11-50 employees</option>
                  <option value="51-200">51-200 employees</option>
                  <option value="201-500">201-500 employees</option>
                  <option value="501-1000">501-1000 employees</option>
                  <option value="1000+">1000+ employees</option>
                </select>
              </div>
            </div>

            <Button
              onClick={handleTestSegment}
              disabled={calculating}
              className="w-full flex items-center justify-center gap-2 mt-2"
            >
              {calculating ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Calculating...</span>
                </>
              ) : (
                <>
                  <Sliders size={14} />
                  <span>Calculate Matching Audience</span>
                </>
              )}
            </Button>

            {matchingCount !== null && (
              <div className="bg-[#faf9f7] rounded-[8px] p-3.5 border border-[#e5e3df]/60 flex items-center justify-between text-xs text-[#191919] animate-fade-in mt-1">
                <span>Matching Audience:</span>
                <span className="font-bold text-sm text-[#f05a3b]">{matchingCount} companies</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Create List Modal */}
      <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen} size="sm">
        <DialogContent onClose={() => setIsCreateOpen(false)}>
          <DialogHeader>
            <DialogTitle>Create Static List</DialogTitle>
            <DialogDescription>
              List type will match the current tab: <span className="font-semibold capitalize">{activeTab}</span>.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateList} id="create-list-form" className="px-6 pb-0 space-y-4">
            <FormField label="List Name" required>
              <Input
                placeholder="e.g. Q3 Prospects"
                value={newListName}
                onChange={(e) => setNewListName(e.target.value)}
                required
              />
            </FormField>
          </form>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="create-list-form" disabled={isSubmitting}>
              {isSubmitting ? (
                <><Loader2 size={14} className="mr-1.5 animate-spin" />Creating…</>
              ) : (
                "Create List"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
