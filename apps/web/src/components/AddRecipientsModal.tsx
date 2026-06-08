"use client";

import { useState, useEffect, useCallback } from "react";
import { getClerkSupabaseClient } from "@/utils/supabase/browser-singleton";
import { getClerkUserId } from "@/utils/clerk/token";
import {
  X,
  Users,
  UploadCloud,
  Pencil,
  ChevronLeft,
  Search,
  Loader2,
  Building2,
  CheckCircle2,
  HelpCircle,
  AlertCircle,
  Sliders
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

interface AddRecipientsModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaignId: string;
  leadsCount: number;
  onUploadCsv: () => void;
  onAddManually: () => void;
  onSuccess: () => void;
}

interface Person {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string;
  company?: {
    id: string;
    name: string;
  } | null;
}

export function AddRecipientsModal({
  isOpen,
  onClose,
  campaignId,
  leadsCount,
  onUploadCsv,
  onAddManually,
  onSuccess
}: AddRecipientsModalProps) {
  const [view, setView] = useState<"options" | "from-leads">("options");
  
  // Contacts data state
  const [people, setPeople] = useState<Person[]>([]);
  const [existingPhones, setExistingPhones] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPeopleIds, setSelectedPeopleIds] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  // Reset modal state on open/close changes
  useEffect(() => {
    if (isOpen) {
      setView("options");
      setSelectedPeopleIds(new Set());
      setSearchQuery("");
      setError("");
      setSuccess(false);
    }
  }, [isOpen]);

  // Fetch people and existing leads
  const fetchContactsData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const userId = await getClerkUserId();
      if (!userId) return;

      const supabase = await getClerkSupabaseClient();

      // 1. Fetch existing leads in this campaign to prevent duplicates
      const { data: existingLeads, error: leadsErr } = await supabase
        .from("leads")
        .select("phone_number")
        .eq("campaign_id", campaignId);

      if (leadsErr) throw leadsErr;
      const phones = new Set((existingLeads || []).map((l: any) => l.phone_number));
      setExistingPhones(phones);

      // 2. Fetch general contacts (people) with their companies
      const { data: peopleData, error: peopleErr } = await supabase
        .from("people")
        .select(`
          id,
          first_name,
          last_name,
          email,
          phone,
          company:companies(id, name)
        `)
        .eq("owner_id", userId);

      if (peopleErr) throw peopleErr;
      setPeople((peopleData || []) as unknown as Person[]);
    } catch (err: any) {
      console.error("Error loading contacts:", err);
      setError(err?.message || "Failed to load contacts.");
    } finally {
      setLoading(false);
    }
  }, [campaignId]);

  // Load contacts when transitioning to "from-leads" view
  useEffect(() => {
    if (view === "from-leads" && isOpen) {
      fetchContactsData();
    }
  }, [view, isOpen, fetchContactsData]);

  // Filter people based on search query
  const filteredPeople = people.filter(p => {
    const name = `${p.first_name || ""} ${p.last_name || ""}`.toLowerCase();
    const email = (p.email || "").toLowerCase();
    const phone = p.phone;
    const company = (p.company?.name || "").toLowerCase();
    const query = searchQuery.toLowerCase();

    return (
      name.includes(query) ||
      email.includes(query) ||
      phone.includes(query) ||
      company.includes(query)
    );
  });

  const toggleSelectPerson = (id: string, phone: string) => {
    if (existingPhones.has(phone)) return; // Prevent selecting already added phone numbers
    setSelectedPeopleIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    const selectable = filteredPeople.filter(p => !existingPhones.has(p.phone));
    const allSelected = selectable.every(p => selectedPeopleIds.has(p.id));

    setSelectedPeopleIds(prev => {
      const next = new Set(prev);
      if (allSelected) {
        selectable.forEach(p => next.delete(p.id));
      } else {
        selectable.forEach(p => next.add(p.id));
      }
      return next;
    });
  };

  const handleImportLeads = async () => {
    if (selectedPeopleIds.size === 0) return;
    setImporting(true);
    setError("");
    try {
      const userId = await getClerkUserId();
      if (!userId) return;

      const supabase = await getClerkSupabaseClient();
      const peopleToImport = people.filter(p => selectedPeopleIds.has(p.id));

      const leadsToInsert = peopleToImport.map(p => {
        const fullName = `${p.first_name || ""} ${p.last_name || ""}`.trim();
        const businessName = p.company?.name || fullName || p.phone || "Contact";

        return {
          campaign_id: campaignId,
          owner_id: userId,
          business_name: businessName,
          phone_number: p.phone,
          status: "pending",
          person_id: p.id
        };
      });

      const { error: insertErr } = await supabase
        .from("leads")
        .insert(leadsToInsert);

      if (insertErr) throw insertErr;

      setSuccess(true);
      onSuccess();
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (err: any) {
      console.error("Error importing leads:", err);
      setError(err?.message || "Failed to import selected leads.");
    } finally {
      setImporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs animate-fade-in">
      {/* Outer click dismissal */}
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative bg-white border border-gray-200 rounded-[12px] shadow-2xl w-full max-w-2xl overflow-hidden z-10 flex flex-col max-h-[85vh] animate-slide-in">
        {/* Header bar */}
        <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100 shrink-0 bg-white">
          <div className="flex items-center gap-3">
            {view === "from-leads" && (
              <button
                onClick={() => setView("options")}
                className="text-gray-400 hover:text-gray-900 hover:bg-gray-50 border border-gray-200/50 rounded-full p-1 transition-colors"
                title="Go back"
              >
                <ChevronLeft size={16} />
              </button>
            )}
            <div>
              <h2 className="text-[16px] font-bold text-gray-900 leading-tight">
                {view === "options" ? "Add Leads" : "Select Saved Leads"}
              </h2>
              <p className="text-[11.5px] text-gray-500 mt-1 font-medium">
                {view === "options" 
                  ? "Choose where this sequence should enroll leads from." 
                  : "Choose leads to enroll in this sequence."}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-[#9CA3AF] hover:text-gray-950 hover:bg-gray-100 rounded-full p-1.5 transition-colors border border-transparent hover:border-gray-200"
          >
            <X size={16} />
          </button>
        </div>

        {/* Success Splash rendering */}
        {success ? (
          <div className="flex-1 flex flex-col items-center justify-center p-12 text-center space-y-4 animate-fade-in bg-white">
            <div className="w-16 h-16 rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center shadow-2xs">
              <CheckCircle2 size={30} className="text-emerald-500" />
            </div>
            <div>
              <p className="text-base font-bold text-gray-900">Recipients Enrolled!</p>
              <p className="text-[12.5px] text-gray-500 mt-1 font-medium">Successfully imported selected contacts into your active sequence queue.</p>
            </div>
          </div>
        ) : (
          <>
            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 min-h-0 bg-[#FAFAFA]/50">
              {error && (
                <div className="mb-4 flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-semibold shadow-2xs">
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">Error:</span> {error}
                  </div>
                </div>
              )}

              {/* View 1: Redesigned 3 Options Cards Selector */}
              {view === "options" && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-1.5">
                    
                    {/* Card 1: From Leads */}
                    <button
                      onClick={() => setView("from-leads")}
                      className="group border border-gray-200 hover:border-[var(--primary)] hover:shadow-md rounded-xl p-5 flex flex-col items-center text-center transition-all bg-white hover:-translate-y-0.5 duration-200 ease-out"
                    >
                      <div className="w-12 h-12 rounded-full bg-red-50 border border-red-100/50 flex items-center justify-center text-[var(--primary)] group-hover:scale-105 transition-transform mb-4 shadow-2xs">
                        <Users size={20} className="stroke-[2]" />
                      </div>
                      <span className="text-[13.5px] font-bold text-gray-900">Saved Leads</span>
                      <span className="text-[11px] text-gray-400 mt-1.5 leading-relaxed font-medium">
                        Select leads saved in your workspace.
                      </span>
                    </button>

                    {/* Card 2: Upload CSV */}
                    <button
                      onClick={() => {
                        onClose();
                        onUploadCsv();
                      }}
                      className="group border border-gray-200 hover:border-[var(--primary)] hover:shadow-md rounded-xl p-5 flex flex-col items-center text-center transition-all bg-white hover:-translate-y-0.5 duration-200 ease-out"
                    >
                      <div className="w-12 h-12 rounded-full bg-red-50 border border-red-100/50 flex items-center justify-center text-[var(--primary)] group-hover:scale-105 transition-transform mb-4 shadow-2xs">
                        <UploadCloud size={20} className="stroke-[2]" />
                      </div>
                      <span className="text-[13.5px] font-bold text-gray-900">Upload spreadsheet</span>
                      <span className="text-[11px] text-gray-400 mt-1.5 leading-relaxed font-medium">
                        Import leads from a CSV list.
                      </span>
                    </button>

                    {/* Card 3: Manually */}
                    <button
                      onClick={() => {
                        onClose();
                        onAddManually();
                      }}
                      className="group border border-gray-200 hover:border-[var(--primary)] hover:shadow-md rounded-xl p-5 flex flex-col items-center text-center transition-all bg-white hover:-translate-y-0.5 duration-200 ease-out"
                    >
                      <div className="w-12 h-12 rounded-full bg-red-50 border border-red-100/50 flex items-center justify-center text-[var(--primary)] group-hover:scale-105 transition-transform mb-4 shadow-2xs">
                        <Pencil size={18} className="stroke-[2]" />
                      </div>
                      <span className="text-[13.5px] font-bold text-gray-900">Add Manually</span>
                      <span className="text-[11px] text-gray-400 mt-1.5 leading-relaxed font-medium">
                        Add lead phone numbers directly.
                      </span>
                    </button>

                  </div>

                  {/* Redesigned Progress indicator Bar */}
                  <div className="py-4 px-1.5 border-t border-b border-gray-100 bg-white rounded-lg border shadow-3xs space-y-2">
                    <div className="flex justify-between items-center text-[11.5px] font-bold text-gray-700 px-1">
                      <span className="flex items-center gap-1.5">
                        <Sliders size={13} className="text-gray-400" />
                        Sequence Recipients Limit
                      </span>
                      <span className="font-mono text-[var(--primary)] bg-red-50 border border-red-100 px-2 py-0.5 rounded">
                        {leadsCount} / 500 enrolled
                      </span>
                    </div>
                    <div className="w-full bg-gray-100 rounded-full h-2 overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-[var(--primary)] to-orange-400 rounded-full transition-all duration-300"
                        style={{ width: `${Math.min((leadsCount / 500) * 100, 100)}%` }}
                      />
                    </div>
                  </div>

                  {/* Webhook API Footer */}
                  <p className="text-[10.5px] text-gray-400 text-center leading-relaxed mt-2 font-medium flex items-center justify-center gap-1">
                    <HelpCircle size={12} className="opacity-70" />
                    API imports can enroll leads from your own workflows.
                  </p>
                </div>
              )}

              {/* View 2: Redesigned Saved Leads Table Contact Selector */}
              {view === "from-leads" && (
                <div className="flex flex-col h-full space-y-3.5 bg-white border border-gray-200 rounded-lg p-4 shadow-3xs">
                  {/* Toolbar: Search input */}
                  <div className="relative">
                    <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <Input
                      placeholder="Search saved leads"
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="pl-9 h-9 text-xs border-gray-200 font-semibold"
                    />
                  </div>

                  {/* Table area with exact Sequences styling */}
                  <div className="border border-gray-200 rounded-lg overflow-y-auto min-h-[300px] bg-gray-50/20 max-h-[40vh]">
                    {loading ? (
                      <div className="flex flex-col items-center justify-center py-20 gap-3">
                        <Loader2 className="animate-spin text-[var(--primary)]" size={24} />
                        <span className="text-xs text-gray-500 font-bold">Loading leads...</span>
                      </div>
                    ) : filteredPeople.length === 0 ? (
                      <div className="flex flex-col items-center justify-center py-20 text-center px-4">
                        <Users size={30} className="text-gray-300 mb-2 stroke-[1.5]" />
                        <p className="text-xs font-bold text-gray-800">No matching leads</p>
                        <p className="text-[11px] text-gray-400 mt-1 max-w-xs leading-relaxed font-medium">
                          {searchQuery ? "Try another search." : "No saved leads found in your workspace."}
                        </p>
                      </div>
                    ) : (
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-[#FAFAFA] border-b border-gray-200 sticky top-0 z-10 text-[11px] font-bold uppercase tracking-wider text-[#9CA3AF]">
                          <tr>
                            <th className="py-2.5 px-4 w-12 text-center">
                              <input
                                type="checkbox"
                                className="rounded-[3px] border-gray-300 text-gray-800 focus:ring-0 w-3.5 h-3.5 cursor-pointer accent-[#E04B2A]"
                                checked={
                                  filteredPeople.filter(p => !existingPhones.has(p.phone)).length > 0 &&
                                  filteredPeople.filter(p => !existingPhones.has(p.phone)).every(p => selectedPeopleIds.has(p.id))
                                }
                                onChange={toggleSelectAll}
                              />
                            </th>
                            <th className="py-2.5 px-3">Lead</th>
                            <th className="py-2.5 px-3">Company</th>
                            <th className="py-2.5 px-3">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-150 bg-white">
                          {filteredPeople.map(p => {
                            const fullName = `${p.first_name || ""} ${p.last_name || ""}`.trim() || "Contact";
                            const isAdded = existingPhones.has(p.phone);
                            const isSelected = selectedPeopleIds.has(p.id);

                            return (
                              <tr
                                key={p.id}
                                onClick={() => toggleSelectPerson(p.id, p.phone)}
                                className={`hover:bg-[#FAFAFA] transition-colors cursor-pointer text-gray-700 font-medium ${
                                  isAdded ? "opacity-60 bg-gray-50/30" : isSelected ? "bg-red-50/10" : ""
                                }`}
                              >
                                <td className="py-2.5 px-4 text-center" onClick={e => e.stopPropagation()}>
                                  <input
                                    type="checkbox"
                                    className="rounded-[3px] border-gray-300 text-gray-800 focus:ring-0 w-3.5 h-3.5 cursor-pointer accent-[#E04B2A]"
                                    checked={isSelected || isAdded}
                                    disabled={isAdded}
                                    onChange={() => toggleSelectPerson(p.id, p.phone)}
                                  />
                                </td>
                                <td className="py-2.5 px-3 text-[12px]">
                                  <div className="font-bold text-gray-900 leading-tight">{fullName}</div>
                                  <div className="text-[10px] text-gray-400 mt-0.5 font-mono font-semibold">{p.phone}</div>
                                  {p.email && <div className="text-[10px] text-gray-400 leading-none mt-0.5">{p.email}</div>}
                                </td>
                                <td className="py-2.5 px-3 text-[12px]">
                                  {p.company ? (
                                    <div className="flex items-center gap-1 text-gray-700 font-semibold">
                                      <Building2 size={11} className="text-gray-400 shrink-0" />
                                      <span className="truncate max-w-[120px]">{p.company.name}</span>
                                    </div>
                                  ) : (
                                    <span className="text-gray-400">—</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 font-semibold text-[11px]">
                                  {isAdded ? (
                                    <span className="inline-flex px-2 py-0.5 rounded-[3px] bg-gray-100 text-gray-500 border border-gray-200 capitalize">
                                      Enrolled
                                    </span>
                                  ) : (
                                    <span className="inline-flex px-2 py-0.5 rounded-[3px] bg-emerald-50 text-emerald-700 border border-emerald-200 capitalize">
                                      Available
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Redesigned Leads import Footer */}
            {view === "from-leads" && (
              <div className="flex items-center justify-between px-6 py-4 bg-gray-50 border-t border-gray-100 shrink-0">
                <span className="text-[11.5px] font-bold text-[var(--primary)] bg-red-50 border border-red-100/50 px-2.5 py-1 rounded">
                  {selectedPeopleIds.size} selected lead{selectedPeopleIds.size !== 1 ? "s" : ""}
                </span>
                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    className="h-8.5 px-3.5 text-xs font-semibold border-gray-200 hover:bg-gray-150 bg-white"
                    onClick={() => setView("options")}
                    disabled={importing}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="default"
                    className="h-8.5 px-4 text-xs font-bold text-white shadow-xs"
                    onClick={handleImportLeads}
                    disabled={selectedPeopleIds.size === 0 || importing}
                  >
                    {importing ? (
                      <>
                        <Loader2 size={12} className="animate-spin mr-1.5" />                        Importing...
                      </>
                    ) : (
                      "Import Leads"
                    )}
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
