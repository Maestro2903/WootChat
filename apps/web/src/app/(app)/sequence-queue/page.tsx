"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { getCampaigns, getCampaignQueue, type QueueLead, type Campaign } from "@/lib/api";
import { 
  Clock, 
  Search, 
  Plus, 
  Loader2, 
  Timer, 
  Smartphone,
} from "lucide-react";
import { NewCampaignModal } from "@/components/NewCampaignModal";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";

function relativeFutureTime(dateStr: string | null): string {
  if (!dateStr) return "—";
  const now = Date.now();
  const then = new Date(dateStr).getTime();
  const diffMs = then - now;
  if (diffMs < 0) return "soon";
  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return "in less than a min";
  if (diffMins < 60) return `in ${diffMins}m`;
  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `in ${diffHours}h`;
  const diffDays = Math.floor(diffHours / 24);
  return `in ${diffDays}d`;
}

export default function QueuePage() {
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [queueItems, setQueueItems] = useState<QueueLead[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSequence, setSelectedSequence] = useState("all");

  useEffect(() => {
    async function loadData() {
      try {
        const [cRes, qRes] = await Promise.all([
          getCampaigns().catch(() => ({ data: [] })),
          getCampaignQueue({ limit: 100 }).catch(() => ({ data: [] })),
        ]);
        setCampaigns(cRes.data || []);
        setQueueItems((qRes.data || []) as QueueLead[]);
      } catch (err) {
        console.error("Failed to load queue:", err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  const filteredQueue = queueItems.filter(item => {
    const matchesSearch = 
      (item.businessName || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.phoneNumber.includes(searchQuery);

    const matchesSequence = selectedSequence === "all" || item.campaignId === selectedSequence;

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
              <span className="text-black font-semibold">Queue</span>
            </div>
          </div>

          <div className="px-8 pb-8">
            {/* Header section */}
            <div className="flex items-start justify-between mb-6">
              <div>
                <h1 className="text-[20px] font-bold text-[var(--foreground)] mb-1">Outreach Queue</h1>
                <p className="text-[12.5px] text-[#6B7280]">
                  Leads queued and scheduled for the next outreach step.
                </p>
              </div>
              <Button onClick={() => setShowModal(true)} className="h-8 text-xs font-semibold">
                <Plus size={12} className="mr-1" /> New sequence
              </Button>
            </div>

            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-white border border-[#E5E7EB] rounded-[6px] mb-6 shadow-2xs">
              <div className="flex items-center gap-4 flex-wrap">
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

            {/* Queue Table */}
            <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden bg-white shadow-2xs">
              {loading ? (
                <div className="h-48 flex items-center justify-center">
                  <Loader2 className="animate-spin text-gray-400" size={24} />
                </div>
              ) : filteredQueue.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
                  <div className="w-12 h-12 rounded-full bg-gray-50 flex items-center justify-center">
                    <Timer size={20} className="text-gray-300" />
                  </div>
                  <div>
                    <p className="text-[13px] font-semibold text-gray-900">Queue is empty</p>
                    <p className="text-[11.5px] text-[#9CA3AF] mt-0.5 max-w-xs leading-relaxed">
                      No leads are currently queued for dispatch. Start a sequence to begin outreach.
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
                      <TableHead className="text-[11px] uppercase tracking-wider text-[#6B7280] font-bold py-3 pl-6">Lead</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-wider text-[#6B7280] font-bold py-3">Sequence</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-wider text-[#6B7280] font-bold py-3">Next Step</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-wider text-[#6B7280] font-bold py-3">Scheduled</TableHead>
                      <TableHead className="text-[11px] uppercase tracking-wider text-[#6B7280] font-bold py-3 pr-6">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredQueue.map((row) => (
                      <TableRow key={row.id} className="hover:bg-gray-50/40 transition-colors border-b border-[#E5E7EB] last:border-0">
                        <TableCell className="py-3.5 pl-6">
                          <div>
                            <p className="font-semibold text-[13px] text-gray-900">{row.businessName || "Lead Contact"}</p>
                            <p className="text-[10.5px] text-[#9CA3AF] font-mono mt-0.5">{row.phoneNumber}</p>
                          </div>
                        </TableCell>
                        <TableCell className="py-3.5 text-[13px]">
                          <Link 
                            href={`/campaigns/${row.campaignId}`}
                            className="text-[#4F9CF9] hover:text-[#2563EB] font-semibold transition-colors"
                          >
                            {row.campaign?.name || "—"}
                          </Link>
                        </TableCell>
                        <TableCell className="py-3.5 text-[13px] text-[#4B5563] font-medium">
                          Step {(row.currentStepNumber || 0) + 1}
                        </TableCell>
                        <TableCell className="py-3.5 text-[13px]">
                          <div className="flex items-center gap-1.5 font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/50 rounded-full px-2.5 py-0.5 w-fit">
                            <Timer size={11} className="text-emerald-600 shrink-0" />
                            <span className="font-mono text-[10.5px]">{relativeFutureTime(row.nextScheduledAt)}</span>
                          </div>
                        </TableCell>
                        <TableCell className="py-3.5 pr-6">
                          <div className="flex items-center gap-1.5 text-[13px] text-[#4B5563] font-medium">
                            <Clock size={11} className="text-[#9CA3AF] shrink-0" />
                            <span className="text-[10px] font-bold capitalize text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-100">Queued</span>
                          </div>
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
