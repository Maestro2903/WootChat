"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getPeople, createPerson, deletePeople, getPeopleTags, getCompanies, createCompany, getFolders, moveContactsToList, type Folder } from "@/lib/api";
import {
  Loader2,
  Search,
  Users,
  Plus,
  Trash2,
  Mail,
  Phone,
  Building2,
  Tag as TagIcon,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Filter,
  UserPlus,
  FolderOpen
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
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
  FormSection,
} from "@/components/ui/Dialog";

interface Company {
  id: string;
  name: string;
}

interface Person {
  id: string;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  job_title: string | null;
  company_id: string | null;
  company?: Company;
  tags?: { tag: string }[];
  leads?: {
    id: string;
    campaign_id: string;
    status: string;
    campaign?: { name: string };
  }[];
  created_at: string;
}

function PeopleCRMPageContent() {
  const searchParams = useSearchParams();
  const listIdParam = searchParams?.get("listId") || "";

  const [people, setPeople] = useState<Person[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [companyFilter, setCompanyFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [allTags, setAllTags] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const limit = 15;

  // Add Modal State
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [selectedCompanyId, setSelectedCompanyId] = useState("");
  const [newCompanyName, setNewCompanyName] = useState("");
  const [personTags, setPersonTags] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Move Modal State
  const [isMoveOpen, setIsMoveOpen] = useState(false);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [moveFolderId, setMoveFolderId] = useState("");
  const [moveNewFolderName, setMoveNewFolderName] = useState("");
  const [moveListId, setMoveListId] = useState("");
  const [moveNewListName, setMoveNewListName] = useState("");
  const [isMoving, setIsMoving] = useState(false);

  // Debounced search
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 400);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchPeople = async () => {
    setLoading(true);
    try {
      const res = await getPeople({
        search: debouncedSearch,
        companyId: companyFilter,
        tag: tagFilter,
        listId: listIdParam || undefined,
        page,
        limit,
      });

      setPeople(res.data || []);
      setTotalCount(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err) {
      console.error("Error fetching people:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchFilters = async () => {
    try {
      // Companies list
      const cosRes = await getCompanies({ limit: 200 });
      setCompanies(cosRes.data || []);

      // Unique tags
      const tagsRes = await getPeopleTags();
      setAllTags(tagsRes.data || []);
    } catch (err) {
      console.error("Error fetching filter data:", err);
    }
  };

  useEffect(() => {
    fetchPeople();
  }, [page, debouncedSearch, companyFilter, tagFilter, listIdParam]);

  useEffect(() => {
    fetchFilters();
  }, []);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(people.map((p) => p.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id: string, checked: boolean) => {
    if (checked) {
      setSelectedIds((prev) => [...prev, id]);
    } else {
      setSelectedIds((prev) => prev.filter((item) => item !== id));
    }
  };

  const handleDeleteSelected = async () => {
    if (!confirm(`Delete ${selectedIds.length} selected leads?`)) return;
    try {
      await deletePeople(selectedIds);
      setSelectedIds([]);
      fetchPeople();
      fetchFilters();
    } catch (err) {
      alert("Failed to delete leads");
    }
  };

  const handleOpenMoveDialog = async () => {
    setIsMoveOpen(true);
    try {
      const res = await getFolders();
      setFolders(res.data || []);
    } catch (err) {
      console.error("Failed to load folders:", err);
    }
  };

  const handleMoveContacts = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsMoving(true);
    try {
      const res = await moveContactsToList({
        entityType: "people",
        folderId: moveFolderId === "new" ? undefined : (moveFolderId || undefined),
        newFolderName: moveFolderId === "new" ? moveNewFolderName : undefined,
        listId: moveListId === "new" ? undefined : (moveListId || undefined),
        newListName: moveListId === "new" ? moveNewListName : undefined,
        contactIds: selectedIds,
        fromListId: listIdParam || undefined,
      });

      if (res.success) {
        setIsMoveOpen(false);
        setMoveFolderId("");
        setMoveNewFolderName("");
        setMoveListId("");
        setMoveNewListName("");
        setSelectedIds([]);
        fetchPeople();
        fetchFilters();
        // Dispatch sidebar folders tree updates
        window.dispatchEvent(new Event("crm-folders-updated"));
      }
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : "Failed to move leads");
    } finally {
      setIsMoving(false);
    }
  };

  const handleAddPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      let finalCompanyId = selectedCompanyId || null;

      // Handle new company creation
      if (newCompanyName.trim()) {
        const coRes = await createCompany({
          name: newCompanyName.trim(),
        });
        finalCompanyId = coRes.data.id;
      }

      const tagsArr = personTags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      // Create lead
      await createPerson({
        firstName: firstName.trim() || null,
        lastName: lastName.trim() || null,
        email: email.trim() || null,
        phone: phone.trim() || null,
        jobTitle: jobTitle.trim() || null,
        companyId: finalCompanyId,
        tags: tagsArr,
      });

      // Reset state and fetch
      setIsAddOpen(false);
      setFirstName("");
      setLastName("");
      setEmail("");
      setPhone("");
      setJobTitle("");
      setSelectedCompanyId("");
      setNewCompanyName("");
      setPersonTags("");
      fetchPeople();
      fetchFilters();
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : "Failed to create lead");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 animate-fade-in text-[var(--foreground)]">
      {/* Page Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold text-[var(--foreground)]">
            {listIdParam ? "Custom List View" : "All people"}
          </h1>
          <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
            {new Intl.NumberFormat().format(totalCount)} leads saved in your workspace
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" asChild className="flex items-center gap-2 h-9 px-3.5">
            <Link href="/leads/imports">
              <Plus size={14} />
              <span>Import leads</span>
            </Link>
          </Button>
          <Button onClick={() => setIsAddOpen(true)} className="flex items-center gap-2 h-9 px-3.5 bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)]">
            <Plus size={14} />
            <span>New lead</span>
          </Button>
        </div>
      </div>

      {/* Hunter.io style Empty State */}
      {people.length === 0 && !loading && !searchQuery && companyFilter === "all" && tagFilter === "all" ? (
        <div className="flex flex-col items-center justify-center py-24 text-center space-y-6 bg-white rounded-[8px] border border-[#E5E7EB]">
          <svg width="220" height="200" viewBox="0 0 220 200" fill="none" xmlns="http://www.w3.org/2000/svg" className="mx-auto opacity-95">
            <path d="M110 30 C110 30 115 15 125 20 C135 25 130 40 120 45 C110 50 100 45 95 35 C90 25 100 15 110 30 Z" stroke="#1F2937" strokeWidth="1.5" strokeLinecap="round"/>
            <path d="M120 45 C120 45 135 55 145 75 C155 95 160 120 162 140" stroke="#1F2937" strokeWidth="1.5" strokeLinecap="round"/>
            <path d="M98 38 C98 38 80 50 70 70 C60 90 55 115 54 135" stroke="#1F2937" strokeWidth="1.5" strokeLinecap="round"/>
            <path d="M102 45 C115 55 128 70 135 90 C140 105 138 120 135 135" stroke="#168eea" strokeWidth="2.5" strokeLinecap="round" opacity="0.6"/>
            <path d="M88 45 C80 60 78 80 82 100" stroke="#168eea" strokeWidth="2" strokeLinecap="round" opacity="0.6"/>
            <path d="M142 85 C142 85 152 87 158 92 C164 97 165 102 160 105 C155 108 145 102 140 98" stroke="#1F2937" strokeWidth="1.5" strokeLinecap="round"/>
            <path d="M78 82 C78 82 66 85 60 90 C54 95 53 100 58 103 C63 106 72 101 76 97" stroke="#1F2937" strokeWidth="1.5" strokeLinecap="round"/>
            <path d="M40 170 L180 170" stroke="#E5E7EB" strokeWidth="2" strokeLinecap="round"/>
          </svg>
          <div className="space-y-2 max-w-sm">
            <h2 className="text-lg font-semibold text-[var(--foreground)]">Start saving leads</h2>
            <p className="text-[13px] text-[var(--muted-foreground)]">
              Import a focused lead list, then enroll it in a WhatsApp sequence.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button asChild className="h-9 px-4 bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)]">
              <Link href="/campaigns">Discover leads</Link>
            </Button>
            <Button variant="outline" asChild className="h-9 px-4">
              <Link href="/leads/imports">Import leads</Link>
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* Toolbar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex flex-1 flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="relative flex-1 max-w-md">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]"
                />
                <Input
                  id="crm-people-search"
                  placeholder="Search leads"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  className="pl-9 w-full h-9"
                />
              </div>

              <div className="flex items-center gap-3">
                <Filter size={14} className="text-[var(--muted-foreground)] shrink-0" />
                <Select
                  id="crm-company-filter"
                  value={companyFilter}
                  onChange={(e) => {
                    setCompanyFilter(e.target.value);
                    setPage(1);
                  }}
                  className="min-w-[140px] h-9"
                >
                  <option value="all">All Companies</option>
                  {companies.map((co) => (
                    <option key={co.id} value={co.id}>
                      {co.name}
                    </option>
                  ))}
                </Select>

                <Select
                  id="crm-tag-filter"
                  value={tagFilter}
                  onChange={(e) => {
                    setTagFilter(e.target.value);
                    setPage(1);
                  }}
                  className="min-w-[140px] h-9"
                >
                  <option value="all">All Tags</option>
                  {allTags.map((tag) => (
                    <option key={tag} value={tag}>
                      {tag}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {selectedIds.length > 0 && (
              <div className="flex items-center gap-3 animate-scale-in">
                <span className="text-xs text-[var(--muted-foreground)]">
                  {selectedIds.length} leads selected
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleOpenMoveDialog}
                  className="flex items-center gap-1.5 h-8 border-[#E5E7EB] hover:bg-gray-50 text-gray-700 text-xs font-semibold px-3.5"
                >
                  <FolderOpen size={13} className="text-gray-500" />
                  <span>Move to Folder/List</span>
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  onClick={handleDeleteSelected}
                  className="flex items-center gap-1.5 h-8"
                >
                  <Trash2 size={13} />
                  <span>Delete Selected</span>
                </Button>
              </div>
            )}
          </div>

          {/* Main CRM Grid */}
          <div className="bg-white rounded-[8px] overflow-hidden border border-[#E5E7EB]">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12 text-center">
                    <input
                      type="checkbox"
                      className="rounded border-[var(--border)] text-[var(--primary)] focus:ring-[var(--primary)]"
                      checked={people.length > 0 && selectedIds.length === people.length}
                      onChange={(e) => handleSelectAll(e.target.checked)}
                    />
                  </TableHead>
                  <TableHead>Lead Name</TableHead>
                  <TableHead>Email / Phone</TableHead>
                  <TableHead>Company</TableHead>
                  <TableHead>Title</TableHead>
                  <TableHead>Tags</TableHead>
                  <TableHead>Sequences</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12">
                      <Loader2 size={24} className="animate-spin mx-auto text-[var(--muted-foreground)]" />
                    </TableCell>
                  </TableRow>
                ) : people.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-16">
                      <div className="flex flex-col items-center gap-3">
                        <Users size={36} className="text-[var(--border)]" />
                        <div>
                          <p className="text-sm font-medium text-[var(--foreground)]">No leads found</p>
                          <p className="text-xs text-[var(--muted-foreground)] mt-1">
                            {searchQuery || companyFilter !== "all" || tagFilter !== "all" || listIdParam
                              ? "Adjust your filters to see more results"
                              : "Import leads or add your first lead manually"}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  people.map((person) => {
                    const displayName = person.full_name || `${person.first_name || ""} ${person.last_name || ""}`.trim() || "Unnamed Lead";
                    return (
                      <TableRow key={person.id} className="group">
                        <TableCell className="text-center">
                          <input
                            type="checkbox"
                            className="rounded border-[var(--border)] text-[var(--primary)] focus:ring-[var(--primary)]"
                            checked={selectedIds.includes(person.id)}
                            onChange={(e) => handleSelectOne(person.id, e.target.checked)}
                          />
                        </TableCell>
                        <TableCell className="font-semibold text-[var(--foreground)]">
                          {displayName}
                        </TableCell>
                        <TableCell className="text-xs space-y-1">
                          {person.email && (
                            <div className="flex items-center gap-1.5 text-[var(--muted-foreground)]">
                              <Mail size={12} className="shrink-0" />
                              <span>{person.email}</span>
                            </div>
                          )}
                          {person.phone && (
                            <div className="flex items-center gap-1.5 font-mono text-[var(--muted-foreground)]">
                              <Phone size={12} className="shrink-0" />
                              <span>{person.phone}</span>
                            </div>
                          )}
                          {!person.email && !person.phone && (
                            <span className="text-[var(--muted-foreground)]">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">
                          {person.company ? (
                            <div className="flex items-center gap-1.5">
                              <Building2 size={13} className="text-[var(--muted-foreground)] shrink-0" />
                              <span className="text-[var(--foreground)] font-medium">
                                {person.company.name}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[var(--muted-foreground)]">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-[var(--muted-foreground)]">
                          {person.job_title || "—"}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {person.tags && person.tags.length > 0 ? (
                              person.tags.map((t, idx) => (
                                <Badge key={idx} variant="secondary" className="text-[10px] py-0 px-1.5">
                                  {t.tag}
                                </Badge>
                              ))
                            ) : (
                              <span className="text-xs text-[var(--muted-foreground)]">—</span>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {person.leads && person.leads.length > 0 ? (
                              person.leads.map((l) => (
                                <Link key={l.id} href={`/campaigns/${l.campaign_id}`} className="inline-flex">
                                  <Badge variant="accent" className="text-[10px] py-0 px-1.5 cursor-pointer hover:opacity-85 transition-opacity flex items-center gap-1">
                                    <span>{l.campaign?.name || "Sequence"}</span>
                                    <ExternalLink size={8} />
                                  </Badge>
                                </Link>
                              ))
                            ) : (
                              <span className="text-xs text-[var(--muted-foreground)]">—</span>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          {!loading && totalPages > 1 && (
            <div className="flex justify-between items-center text-sm">
              <p className="text-xs text-[var(--muted-foreground)]">
                Showing Page {page} of {totalPages} ({totalCount} total leads)
              </p>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="flex items-center gap-1"
                >
                  <ChevronLeft size={14} />
                  <span>Previous</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="flex items-center gap-1"
                >
                  <span>Next</span>
                  <ChevronRight size={14} />
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Create Lead Modal */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen} size="md">
        <DialogContent onClose={() => setIsAddOpen(false)}>
          <DialogHeader>
            <DialogTitle>New Lead</DialogTitle>
            <DialogDescription>Add a new contact to your workspace.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddPerson} id="new-lead-form" className="px-6 pb-0 space-y-5">
            <div className="grid grid-cols-2 gap-4">
              <FormField label="First Name">
                <Input
                  placeholder="Enter first name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
              </FormField>
              <FormField label="Last Name">
                <Input
                  placeholder="Enter last name"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField label="Email">
                <Input
                  type="email"
                  placeholder="Enter email address"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </FormField>
              <FormField label="Phone Number">
                <Input
                  placeholder="e.g. +1 555 000 0000"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </FormField>
            </div>

            <FormField label="Job Title">
              <Input
                placeholder="Enter job title"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
              />
            </FormField>

            <FormSection title="Company">
              <div className="grid grid-cols-2 gap-4">
                <FormField label="Existing Company">
                  <Select
                    value={selectedCompanyId}
                    onChange={(e) => {
                      setSelectedCompanyId(e.target.value);
                      if (e.target.value) setNewCompanyName("");
                    }}
                  >
                    <option value="">None / Select Company</option>
                    {companies.map((co) => (
                      <option key={co.id} value={co.id}>
                        {co.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Or Create New">
                  <Input
                    placeholder="Enter company name"
                    value={newCompanyName}
                    onChange={(e) => {
                      setNewCompanyName(e.target.value);
                      if (e.target.value) setSelectedCompanyId("");
                    }}
                  />
                </FormField>
              </div>
            </FormSection>

            <FormField label="Tags">
              <Input
                placeholder="e.g. vip, prospect, warm"
                value={personTags}
                onChange={(e) => setPersonTags(e.target.value)}
              />
            </FormField>
          </form>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="new-lead-form" disabled={isSubmitting}>
              {isSubmitting ? (
                <><Loader2 size={14} className="mr-1.5 animate-spin" />Saving…</>
              ) : (
                "Save Lead"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Move to Folder / List Dialog */}
      <Dialog open={isMoveOpen} onOpenChange={setIsMoveOpen} size="sm">
        <DialogContent onClose={() => setIsMoveOpen(false)}>
          <DialogHeader>
            <DialogTitle>Move Leads</DialogTitle>
            <DialogDescription>Assign the selected leads to a folder or list.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleMoveContacts} id="move-leads-form" className="px-6 pb-0 space-y-4">
            <FormField label="Folder">
              <Select
                value={moveFolderId}
                onChange={(e) => {
                  setMoveFolderId(e.target.value);
                  setMoveListId("");
                  if (e.target.value !== "new") setMoveNewFolderName("");
                }}
              >
                <option value="">— No Folder / Root —</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
                <option value="new">+ Create New Folder</option>
              </Select>
            </FormField>

            {moveFolderId === "new" && (
              <FormField label="New Folder Name">
                <Input
                  placeholder="Enter folder name"
                  value={moveNewFolderName}
                  onChange={(e) => setMoveNewFolderName(e.target.value)}
                  required
                />
              </FormField>
            )}

            <FormField label="List">
              <Select
                value={moveListId}
                onChange={(e) => {
                  setMoveListId(e.target.value);
                  if (e.target.value !== "new") setMoveNewListName("");
                }}
              >
                <option value="">— Select List —</option>
                {(() => {
                  if (moveFolderId && moveFolderId !== "new") {
                    const folder = folders.find((f) => f.id === moveFolderId);
                    return folder?.lists
                      ?.filter((l) => l.type === "people")
                      .map((l) => (
                        <option key={l.id} value={l.id}>{l.name}</option>
                      ));
                  } else {
                    const allLists = folders.flatMap((f) => f.lists || []).filter((l) => l.type === "people");
                    const uniqueLists = Array.from(new Map(allLists.map(l => [l.id, l])).values());
                    return uniqueLists.map((l) => (
                      <option key={l.id} value={l.id}>{l.name}</option>
                    ));
                  }
                })()}
                <option value="new">+ Create New List</option>
              </Select>
            </FormField>

            {moveListId === "new" && (
              <FormField label="New List Name">
                <Input
                  placeholder="Enter list name"
                  value={moveNewListName}
                  onChange={(e) => setMoveNewListName(e.target.value)}
                  required
                />
              </FormField>
            )}
          </form>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsMoveOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="move-leads-form" disabled={isMoving || (!moveListId && moveListId !== "new")}>
              {isMoving ? (
                <><Loader2 size={14} className="animate-spin mr-1.5" />Moving…</>
              ) : (
                `Move ${selectedIds.length} Leads`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { Suspense } from "react";

export default function PeopleCRMPage() {
  return (
    <Suspense fallback={
      <div className="flex h-48 items-center justify-center">
        <Loader2 className="animate-spin text-[var(--muted-foreground)]" size={24} />
      </div>
    }>
      <PeopleCRMPageContent />
    </Suspense>
  );
}
