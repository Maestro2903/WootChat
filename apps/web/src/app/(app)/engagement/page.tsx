"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { getCampaigns, getCampaignEngagement, type EngagementLead, type Campaign } from "@/lib/api";
import { 
  Activity, 
  Search, 
  Plus, 
  Loader2, 
  Eye, 
  Clock,
  Send
} from "lucide-react";
import { NewCampaignModal } from "@/components/NewCampaignModal";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";

function relativeTime(dateStr: string | null): string {
  if (!dateStr) return "—";
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = now - then;
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

export default function EngagementPage() {
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [engagements, setEngagements] = useState<EngagementLead[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSequence, setSelectedSequence] = useState("all");

  useEffect(() => {
    async function loadData() {
      try {
        const [cRes, eRes] = await Promise.all([
          getCampaigns().catch(() => ({ data: [] })),
          getCampaignEngagement({ limit: 100 }).catch(() => ({ data: [] })),
        ]);
        setCampaigns(cRes.data || []);
        setEngagements((eRes.data || []) as EngagementLead[]);
      } catch (err) {
        console.error("Failed to load engagement:", err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const filteredEngagements = engagements.filter(e => {
    const matchesSearch =
      (e.businessName || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
      e.phoneNumber.includes(searchQuery);

    const matchesSequence = selectedSequence === "all" || e.campaignId === selectedSequence;

    return matchesSearch && matchesSequence;
  });

  return (
    <>
      <NewCampaignModal isOpen={showModal} onClose={() => setShowModal(false)} />
      <div className="flex h-full overflow-hidden text-gray-900 bg-white">
        <div className="flex-1 overflow-y-auto bg-white">

          {/* Breadcrumb */}
          <div className="px-8 pt-6 mb-6">
            <div className="flex items-center gap-1.5 text-[12px] text-[#9CA3AF]">
              <Link href="/campaigns" className="hover:text-black transition-colors font-medium">Sequences</Link>
              <span className="text-gray-300 font-light">/</span>
              <span className="text-black font-semibold">Engagement</span>
            </div>
          </div>

          <div className="px-8 pb-8">
            {/* Page Header */}
            <div className="flex items-start justify-between mb-6">
              <div>
                <h1 className="text-[20px] font-bold text-[var(--foreground)] mb-1">Engagement Tracking</h1>
                <p className="text-[12.5px] text-[#6B7280]">Leads that have been contacted and are in the sent state across your sequences.</p>
              </div>
              <div className="flex items-center gap-2 bg-gray-50 border border-gray-100 rounded-full px-3 py-1 font-mono text-[10px] text-[#6B7280]">
                <Activity size={11} className="text-[#6B7280] animate-pulse" />
                <span>{filteredEngagements.length} sent lead{filteredEngagements.length !== 1 ? "s" : ""}</span>
              </div>
            </div>

            {/* Stats Cards Row */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
              <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-4 flex items-center gap-4 shadow-2xs">
                <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center shrink-0">
                  <Send size={16} className="text-[#4F9CF9]" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wide">Total Sent</span>
                  <p className="text-[20px] font-bold text-gray-900 mt-0.5 leading-none">{engagements.length}</p>
                </div>
              </div>
              <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-4 flex items-center gap-4 shadow-2xs">
                <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center shrink-0">
                  <Eye size={16} className="text-amber-600" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wide">Filtered Results</span>
                  <p className="text-[20px] font-bold text-gray-900 mt-0.5 leading-none">{filteredEngagements.length}</p>
                </div>
              </div>
              <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-4 flex items-center gap-4 shadow-2xs">
                <div className="w-10 h-10 rounded-full bg-emerald-50 flex items-center justify-center shrink-0">
                  <Activity size={16} className="text-emerald-600" />
                </div>
                <div>
                  <span className="text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wide">Active Sequences</span>
                  <p className="text-[20px] font-bold text-gray-900 mt-0.5 leading-none">
                    {new Set(engagements.map(e => e.campaignId)).size}
                  </p>
                </div>
              </div>
            </div>

            {/* Filters Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-white border border-[#E5E7EB] rounded-[6px] mb-6 shadow-2xs">
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex items-center gap-1.5 text-[12.5px] text-[#6B7280]">
                  <span className="font-semibold shrink-0">Sequence:</span>
                  <Select 
                    value={selectedSequence} 
                    onChange={e => setSelectedSequence(e.target.value)}
                    className="h-8 text-xs bg-white w-40 border border-[#E5E7EB] rounded-[4px]"
                  >
                    <option value="all">All Sequences</option>
                    {campaigns.map(c => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="relative w-64 shrink-0">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
                <Input
                  placeholder="Search leads"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="pl-8 h-8 text-[12.5px] bg-white border border-[#E5E7EB]"
                />
              </div>
            </div>

            {/* Table */}
            <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden bg-white shadow-2xs">
              {loading ? (
                <div className="h-48 flex items-center justify-center">
                  <Loader2 className="animate-spin text-gray-400" size={24} />
                </div>
              ) : filteredEngagements.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
                  <div className="w-12 h-12 rounded-full bg-gray-50 flex items-center justify-center">
                    <Activity size={20} className="text-gray-300" />
                  </div>
                  <div>
                    <p className="text-[13px] font-semibold text-gray-900">No sent leads yet</p>
                    <p className="text-[11.5px] text-[#9CA3AF] mt-0.5 max-w-xs leading-relaxed">
                      Leads will appear here once they have been contacted by your sequence.
                    </p>
                  </div>
                  <Button onClick={() => setShowModal(true)} className="h-8 text-xs font-semibold">
                    <Plus size={12} className="mr-1" /> New sequence
                  </Button>
                </div>
              ) : (
                <Table>
                  <TableHeader className="sticky top-0 z-10 bg-gray-50/75 border-b border-[#E5E7EB]">
                    <TableRow>
                      <TableHead className="text-[11px] uppercase tracking-wider text-[#6B7280] font-bold py-3 pl-6">Business</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-wider text-[#6B7280] font-bold py-3">Phone</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-wider text-[#6B7280] font-bold py-3">Sequence</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-wider text-[#6B7280] font-bold py-3">Last Sent</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-wider text-[#6B7280] font-bold py-3 pr-6">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredEngagements.map((row) => (
                      <TableRow key={row.id} className="hover:bg-gray-50/40 transition-colors border-b border-[#E5E7EB] last:border-0">
                        <TableCell className="py-3.5 pl-6 font-semibold text-[13px] text-gray-900">
                          {row.businessName || "—"}
                        </TableCell>
                        <TableCell className="py-3.5 text-[13px] text-[#4B5563] font-mono text-xs">
                          {row.phoneNumber}
                        </TableCell>
                        <TableCell className="py-3.5 text-[13px]">
                          <Link 
                            href={`/campaigns/${row.campaignId}`}
                            className="text-[#4F9CF9] hover:text-[#2563EB] font-semibold transition-colors"
                          >
                            {row.campaign?.name || "—"}
                          </Link>
                        </TableCell>
                        <TableCell className="py-3.5 text-[13px] text-[#9CA3AF] font-medium">
                          <div className="flex items-center gap-1.5">
                            <Clock size={11} className="text-[#9CA3AF]" />
                            <span>{relativeTime(row.lastSentAt)}</span>
                          </div>
                        </TableCell>
                        <TableCell className="py-3.5 pr-6">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-100">
                            <Send size={9} /> Sent
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </div>

        </div>
      </div>
    </>
  );
}
