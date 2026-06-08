"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  getCompanies,
  createCompany,
  bulkDeleteCompanies,
  getCompanyIndustries,
  getFolders,
  moveContactsToList,
  type Company,
  type Folder
} from "@/lib/api";
import {
  Loader2,
  Search,
  Building2,
  Plus,
  Globe,
  Users,
  Linkedin,
  MapPin,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Filter,
  PlusCircle,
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

function CompaniesCRMPageContent() {
  const searchParams = useSearchParams();
  const listIdParam = searchParams?.get("listId") || "";

  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [sizeFilter, setSizeFilter] = useState("all");
  const [industryFilter, setIndustryFilter] = useState("all");
  const [allIndustries, setAllIndustries] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const limit = 15;

  // Add Modal State
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [industry, setIndustry] = useState("");
  const [companySize, setCompanySize] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [country, setCountry] = useState("");
  const [state, setState] = useState("");
  const [city, setCity] = useState("");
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

  const fetchCompanies = async () => {
    setLoading(true);
    try {
      const res = await getCompanies({
        search: debouncedSearch || undefined,
        sizeFilter: sizeFilter !== "all" ? sizeFilter : undefined,
        industryFilter: industryFilter !== "all" ? industryFilter : undefined,
        listId: listIdParam || undefined,
        page,
        limit,
      });
      setCompanies((res.data || []) as Company[]);
      setTotalCount(res.total || 0);
      setTotalPages(res.totalPages || 1);
    } catch (err) {
      console.error("Error fetching companies:", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchFilters = async () => {
    try {
      const res = await getCompanyIndustries();
      setAllIndustries(res.data || []);
    } catch (err) {
      console.error("Error fetching industries:", err);
    }
  };

  useEffect(() => {
    fetchCompanies();
  }, [page, debouncedSearch, sizeFilter, industryFilter, listIdParam]);

  useEffect(() => {
    fetchFilters();
  }, []);

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(companies.map((c) => c.id));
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
    if (!confirm(`Delete ${selectedIds.length} selected companies? Leads will be unlinked.`)) return;
    try {
      await bulkDeleteCompanies(selectedIds);
      setSelectedIds([]);
      fetchCompanies();
      fetchFilters();
    } catch (err) {
      alert("Failed to delete companies");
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

  const handleMoveCompanies = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsMoving(true);
    try {
      const res = await moveContactsToList({
        entityType: "company",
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
        fetchCompanies();
        fetchFilters();
        // Dispatch sidebar folders tree updates
        window.dispatchEvent(new Event("crm-folders-updated"));
      }
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : "Failed to move companies");
    } finally {
      setIsMoving(false);
    }
  };

  const handleAddCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSubmitting(true);

    try {
      await createCompany({
        name: name.trim(),
        website: website.trim() || undefined,
        industry: industry.trim() || undefined,
        companySize: companySize || undefined,
        linkedinUrl: linkedinUrl.trim() || undefined,
        country: country.trim() || undefined,
        state: state.trim() || undefined,
        city: city.trim() || undefined,
      });

      setIsAddOpen(false);
      setName("");
      setWebsite("");
      setIndustry("");
      setCompanySize("");
      setLinkedinUrl("");
      setCountry("");
      setState("");
      setCity("");
      fetchCompanies();
      fetchFilters();
    } catch (err) {
      console.error(err);
      alert(err instanceof Error ? err.message : "Failed to create company");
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
            {listIdParam ? "Custom List View" : "Companies Directory"}
          </h1>
          <p className="text-xs text-[var(--muted-foreground)] mt-0.5">
            {new Intl.NumberFormat().format(totalCount)} organizations mapped in your workspace
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" asChild className="flex items-center gap-2 h-9 px-3.5">
            <Link href="/leads/imports">
              <Plus size={14} />
              <span>Import companies</span>
            </Link>
          </Button>
          <Button onClick={() => setIsAddOpen(true)} className="flex items-center gap-2 h-9 px-3.5 bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)]">
            <Plus size={14} />
            <span>New company</span>
          </Button>
        </div>
      </div>

      {/* Hunter.io style Empty State */}
      {companies.length === 0 && !loading && !searchQuery && sizeFilter === "all" && industryFilter === "all" ? (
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
            <h2 className="text-lg font-semibold text-[var(--foreground)]">Start saving companies</h2>
            <p className="text-[13px] text-[var(--muted-foreground)]">
              Import companies, group them into lists, then connect them to lead outreach.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <Button asChild className="h-9 px-4 bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)]">
              <Link href="/campaigns">Create sequence</Link>
            </Button>
            <Button variant="outline" asChild className="h-9 px-4">
              <Link href="/leads/imports">Import companies</Link>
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
                  size={15}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]"
                />
                <Input
                  id="crm-companies-search"
                  placeholder="Search companies"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  className="pl-9 w-full"
                />
              </div>

              <div className="flex items-center gap-3">
                <Filter size={15} className="text-[var(--muted-foreground)] shrink-0" />
                <Select
                  id="crm-size-filter"
                  value={sizeFilter}
                  onChange={(e) => {
                    setSizeFilter(e.target.value);
                    setPage(1);
                  }}
                  className="min-w-[140px]"
                >
                  <option value="all">All Sizes</option>
                  <option value="1-10">1-10 employees</option>
                  <option value="11-50">11-50 employees</option>
                  <option value="51-200">51-200 employees</option>
                  <option value="201-500">201-500 employees</option>
                  <option value="501-1000">501-1000 employees</option>
                  <option value="1000+">1000+ employees</option>
                </Select>

                <Select
                  id="crm-industry-filter"
                  value={industryFilter}
                  onChange={(e) => {
                    setIndustryFilter(e.target.value);
                    setPage(1);
                  }}
                  className="min-w-[140px]"
                >
                  <option value="all">All Industries</option>
                  {allIndustries.map((ind) => (
                    <option key={ind} value={ind}>
                      {ind}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            {selectedIds.length > 0 && (
              <div className="flex items-center gap-3 animate-scale-in">
                <span className="text-xs text-[var(--muted-foreground)]">
                  {selectedIds.length} company/companies selected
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
                  className="flex items-center gap-1.5"
                >
                  <Trash2 size={13} />
                  <span>Delete Selected</span>
                </Button>
              </div>
            )}
          </div>

          {/* Grid Table */}
          <div className="bg-[var(--card)] rounded-[8px] overflow-hidden shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12 text-center">
                    <input
                      type="checkbox"
                      className="rounded border-[var(--border)] text-[var(--primary)] focus:ring-[var(--primary)]"
                      checked={companies.length > 0 && selectedIds.length === companies.length}
                      onChange={(e) => handleSelectAll(e.target.checked)}
                    />
                  </TableHead>
                  <TableHead>Company Name</TableHead>
                  <TableHead>Website & Domain</TableHead>
                  <TableHead>Industry</TableHead>
                  <TableHead>Company Size</TableHead>
                  <TableHead>Associated Leads</TableHead>
                  <TableHead>Headquarters</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12">
                      <Loader2 size={24} className="animate-spin mx-auto text-[var(--muted-foreground)]" />
                    </TableCell>
                  </TableRow>
                ) : companies.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-16">
                      <div className="flex flex-col items-center gap-3">
                        <Building2 size={36} className="text-[var(--border)]" />
                        <div>
                          <p className="text-sm font-medium text-[var(--foreground)]">No companies mapped</p>
                          <p className="text-xs text-[var(--muted-foreground)] mt-1">
                            {searchQuery || sizeFilter !== "all" || industryFilter !== "all" || listIdParam
                              ? "Adjust your filters to see more results"
                              : "Upload a CSV in Imports or click Add Company to start"}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  companies.map((co) => (
                    <TableRow key={co.id} className="group">
                      <TableCell className="text-center">
                        <input
                          type="checkbox"
                          className="rounded border-[var(--border)] text-[var(--primary)] focus:ring-[var(--primary)]"
                          checked={selectedIds.includes(co.id)}
                          onChange={(e) => handleSelectOne(co.id, e.target.checked)}
                        />
                      </TableCell>
                      <TableCell className="font-semibold text-[var(--foreground)] flex items-center gap-2">
                        <Building2 size={15} className="text-[var(--muted-foreground)]" />
                        <span>{co.name}</span>
                        {co.linkedinUrl && (
                          <a href={co.linkedinUrl} target="_blank" rel="noreferrer" className="text-blue-500 hover:text-blue-600">
                            <Linkedin size={12} />
                          </a>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {co.website ? (
                          <a
                             href={co.website.startsWith("http") ? co.website : `https://${co.website}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[var(--primary)] hover:underline flex items-center gap-1.5"
                          >
                            <Globe size={12} />
                            <span className="max-w-[180px] truncate">{co.domain || co.website}</span>
                          </a>
                        ) : (
                          <span className="text-[var(--muted-foreground)]">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-sm text-[var(--muted-foreground)]">
                        {co.industry || "—"}
                      </TableCell>
                      <TableCell>
                        {co.companySize ? (
                          <Badge variant="secondary" className="text-xs">
                            {co.companySize} employees
                          </Badge>
                        ) : (
                          <span className="text-[var(--muted-foreground)]">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Link href={`/leads?company=${co.id}`}>
                          <Badge variant={co.peopleCount && co.peopleCount > 0 ? "accent" : "secondary"} className="cursor-pointer hover:opacity-85 flex items-center gap-1.5 w-fit">
                            <Users size={11} />
                            <span>{co.peopleCount || 0} Leads</span>
                          </Badge>
                        </Link>
                      </TableCell>
                      <TableCell className="text-xs text-[var(--muted-foreground)]">
                        {co.city || co.country ? (
                          <div className="flex items-center gap-1">
                            <MapPin size={11} className="shrink-0" />
                            <span>
                              {[co.city, co.state, co.country].filter(Boolean).join(", ")}
                            </span>
                          </div>
                        ) : (
                          <span>—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          {!loading && totalPages > 1 && (
            <div className="flex justify-between items-center text-sm">
              <p className="text-xs text-[var(--muted-foreground)]">
                Showing Page {page} of {totalPages} ({totalCount} total companies)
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

      {/* Add Company Modal */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen} size="md">
        <DialogContent onClose={() => setIsAddOpen(false)}>
          <DialogHeader>
            <DialogTitle>New Company</DialogTitle>
            <DialogDescription>Add a new organization to your workspace.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddCompany} id="new-company-form" className="px-6 pb-0 space-y-5">
            <FormField label="Company Name" required>
              <Input
                placeholder="Enter company name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>

            <div className="grid grid-cols-2 gap-4">
              <FormField label="Website URL">
                <Input
                  placeholder="https://company.com"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </FormField>
              <FormField label="LinkedIn Page URL">
                <Input
                  placeholder="https://linkedin.com/company/..."
                  value={linkedinUrl}
                  onChange={(e) => setLinkedinUrl(e.target.value)}
                />
              </FormField>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField label="Industry">
                <Input
                  placeholder="e.g. SaaS, Healthcare"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                />
              </FormField>
              <FormField label="Company Size">
                <Select
                  value={companySize}
                  onChange={(e) => setCompanySize(e.target.value)}
                >
                  <option value="">Select size</option>
                  <option value="1-10">1-10 employees</option>
                  <option value="11-50">11-50 employees</option>
                  <option value="51-200">51-200 employees</option>
                  <option value="201-500">201-500 employees</option>
                  <option value="501-1000">501-1000 employees</option>
                  <option value="1000+">1000+ employees</option>
                </Select>
              </FormField>
            </div>

            <FormSection title="Headquarters">
              <div className="grid grid-cols-3 gap-3">
                <FormField label="City">
                  <Input
                    placeholder="Enter city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                  />
                </FormField>
                <FormField label="State / Region">
                  <Input
                    placeholder="Enter state"
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                  />
                </FormField>
                <FormField label="Country">
                  <Input
                    placeholder="Enter country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                  />
                </FormField>
              </div>
            </FormSection>
          </form>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsAddOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form="new-company-form" disabled={isSubmitting}>
              {isSubmitting ? (
                <><Loader2 size={14} className="mr-1.5 animate-spin" />Saving…</>
              ) : (
                "Save Company"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Move to Folder / List Dialog */}
      <Dialog open={isMoveOpen} onOpenChange={setIsMoveOpen} size="sm">
        <DialogContent onClose={() => setIsMoveOpen(false)}>
          <DialogHeader>
            <DialogTitle>Move Companies</DialogTitle>
            <DialogDescription>Assign the selected companies to a folder or list.</DialogDescription>
          </DialogHeader>

          <form onSubmit={handleMoveCompanies} id="move-companies-form" className="px-6 pb-0 space-y-4">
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
                      ?.filter((l) => l.type === "company")
                      .map((l) => (
                        <option key={l.id} value={l.id}>{l.name}</option>
                      ));
                  } else {
                    const allLists = folders.flatMap((f) => f.lists || []).filter((l) => l.type === "company");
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
            <Button type="submit" form="move-companies-form" disabled={isMoving || (!moveListId && moveListId !== "new")}>
              {isMoving ? (
                <><Loader2 size={14} className="animate-spin mr-1.5" />Moving…</>
              ) : (
                `Move ${selectedIds.length} Companies`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

import { Suspense } from "react";

export default function CompaniesCRMPage() {
  return (
    <Suspense fallback={
      <div className="flex h-48 items-center justify-center">
        <Loader2 className="animate-spin text-[var(--muted-foreground)]" size={24} />
      </div>
    }>
      <CompaniesCRMPageContent />
    </Suspense>
  );
}
