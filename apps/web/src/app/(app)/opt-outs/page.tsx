"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ShieldOff, Search, Loader2, Trash2, CheckCircle2 } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table";
import { getOptOuts, removeOptOut, type OptOutLead } from "@/lib/api";

export default function OptOutsPage() {
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [leads, setLeads] = useState<OptOutLead[]>([]);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchOptOutLeads = async () => {
    try {
      const res = await getOptOuts();
      setLeads(res.data || []);
    } catch (err: any) {
      console.error("Error fetching opt-outs:", err?.message || err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOptOutLeads();
  }, []);

  const handleRemoveOptOut = async (leadId: string) => {
    setActionLoading(leadId);
    try {
      await removeOptOut(leadId);
      setLeads((prev) => prev.filter((l) => l.id !== leadId));
    } catch (err) {
      console.error("Error removing lead from opt-outs:", err);
      alert("Failed to remove contact from opt-out list.");
    } finally {
      setActionLoading(null);
    }
  };

  const filteredLeads = leads.filter((l) => {
    const query = searchQuery.toLowerCase();
    return (
      (l.businessName || "").toLowerCase().includes(query) ||
      l.phoneNumber.includes(query) ||
      (l.campaign?.name || "").toLowerCase().includes(query)
    );
  });

  return (
    <div className="flex h-full overflow-hidden text-gray-900 bg-white">
      <div className="flex-1 overflow-y-auto bg-white">
        {/* Breadcrumb */}
        <div className="px-8 pt-6 mb-6">
          <div className="flex items-center gap-1.5 text-[12px] text-[#9CA3AF]">
            <Link href="/campaigns" className="hover:text-black transition-colors font-medium">Sequences</Link>
            <span className="text-gray-300 font-light">/</span>
            <span className="text-black font-semibold">Opt-outs</span>
          </div>
        </div>

        <div className="px-8">
          <div className="flex items-start justify-between mb-6">
            <div>
              <h1 className="text-[20px] font-bold text-[var(--foreground)] mb-1">Opt-outs</h1>
              <p className="text-[12.5px] text-[#6B7280]">
                Leads who replied with a stop keyword or have been opted out and removed from future sequence schedules.
              </p>
            </div>
          </div>

          {/* Info banner */}
          <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-200 rounded-[6px] mb-5 shadow-2xs">
            <ShieldOff size={15} className="text-amber-600 shrink-0 mt-0.5" />
            <p className="text-[12px] text-amber-700 leading-normal">
              Leads in this list will <strong>never</strong> receive automated messages. Removing them resets their status back to pending to re-enable outreach.
            </p>
          </div>

          {/* Toolbar */}
          <div className="flex items-center justify-between mb-4">
            <div className="relative w-64">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
              <Input
                type="search"
                placeholder="Search opt-outs"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 h-8 text-[12.5px] border border-[#E5E7EB] bg-white"
              />
            </div>
            <div className="text-[11.5px] font-medium text-gray-500">
              {filteredLeads.length} record{filteredLeads.length !== 1 ? "s" : ""} found
            </div>
          </div>

          {/* Table */}
          <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-[#FAFAFA] hover:bg-[#FAFAFA] border-b border-[#E5E7EB]">
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5 pl-4">Name</TableHead>
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">Phone</TableHead>
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">Reason</TableHead>
                  <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">Sequence</TableHead>
                  <TableHead className="w-28 text-right pr-4" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-12 text-center">
                      <Loader2 size={24} className="animate-spin mx-auto text-gray-400" />
                    </TableCell>
                  </TableRow>
                ) : filteredLeads.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="py-16 text-center">
                      <div className="flex flex-col items-center gap-3">
                        <div className="w-12 h-12 rounded-full bg-[#F3F4F6] flex items-center justify-center">
                          <ShieldOff size={20} className="text-[#D1D5DB]" />
                        </div>
                        <div className="text-center">
                          <p className="text-[13px] font-medium text-[var(--foreground)]">No opt-outs yet</p>
                          <p className="text-[12px] text-[#9CA3AF] mt-0.5 max-w-xs leading-relaxed">
                            When a lead replies with a stop keyword or is opted out, they'll appear here automatically.
                          </p>
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredLeads.map((lead) => (
                    <TableRow key={lead.id} className="hover:bg-gray-50/40 border-b border-[#F3F4F6] last:border-b-0 transition-colors">
                      <TableCell className="py-3 pl-4 font-semibold text-xs text-gray-900">
                        {lead.businessName || "Lead Contact"}
                      </TableCell>
                      <TableCell className="py-3 text-xs font-mono text-gray-500">
                        {lead.phoneNumber}
                      </TableCell>
                      <TableCell className="py-3 text-xs">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[3px] text-[10px] font-semibold bg-red-50 text-red-700 border border-red-150 capitalize">
                          {lead.stoppedReason === "inbound_reply" ? "reply stop" : lead.stoppedReason || "opted out"}
                        </span>
                      </TableCell>
                      <TableCell className="py-3 text-xs font-medium">
                        {lead.campaign ? (
                          <Link href={`/campaigns/${lead.campaignId}`} className="text-blue-600 hover:underline">
                            {lead.campaign.name}
                          </Link>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-3 pr-4 text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={actionLoading === lead.id}
                          onClick={() => handleRemoveOptOut(lead.id)}
                          className="h-7 text-[11px] font-semibold text-[#6B7280] hover:text-red-500 hover:bg-red-50/50"
                        >
                          {actionLoading === lead.id ? (
                            <Loader2 size={11} className="animate-spin" />
                          ) : (
                            "Re-enable"
                          )}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>
    </div>
  );
}
