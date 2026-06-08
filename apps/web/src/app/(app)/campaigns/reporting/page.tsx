"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getCampaignReporting, type ReportingRow } from "@/lib/api";
import { BarChart4, Loader2, TrendingUp, Send, MessageSquare, AlertTriangle } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";

function formatDate(dateStr: string): string {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(dateStr));
}

export default function ReportingPage() {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<ReportingRow[]>([]);

  useEffect(() => {
    getCampaignReporting()
      .then(res => setRows(res.data || []))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  // Totals for summary row
  const totalSent = rows.reduce((s, r) => s + r.sent, 0);
  const totalReplied = rows.reduce((s, r) => s + r.replied, 0);
  const totalFailed = rows.reduce((s, r) => s + r.failed, 0);
  const avgRate = totalSent > 0 ? Math.round((totalReplied / totalSent) * 100) : 0;

  return (
    <div className="flex h-full overflow-hidden">
      <div className="flex-1 overflow-y-auto bg-white">
        {/* Breadcrumb */}
        <div className="px-8 pt-6 mb-6">
          <div className="flex items-center gap-1.5 text-[12px] text-[#9CA3AF]">
            <Link href="/campaigns" className="hover:text-[var(--foreground)] transition-colors font-medium">Sequences</Link>
            <span>/</span>
            <span className="text-[var(--foreground)] font-semibold">Reporting</span>
          </div>
        </div>

        <div className="px-8 pb-8">
          <div className="flex items-start justify-between mb-6">
            <div>
              <h1 className="text-[20px] font-bold text-[var(--foreground)] mb-1">Reporting</h1>
              <p className="text-[12.5px] text-[#6B7280]">
                Per-sequence performance breakdown — sent, replied, failed, and reply rate.
              </p>
            </div>
          </div>

          {/* Summary cards */}
          <div className="grid grid-cols-4 gap-4 mb-6">
            {[
              { label: "Total Sent", value: totalSent, icon: Send, color: "text-blue-500 bg-blue-50" },
              { label: "Total Replied", value: totalReplied, icon: MessageSquare, color: "text-indigo-500 bg-indigo-50" },
              { label: "Total Failed", value: totalFailed, icon: AlertTriangle, color: "text-red-500 bg-red-50" },
              { label: "Avg Reply Rate", value: `${avgRate}%`, icon: TrendingUp, color: "text-emerald-500 bg-emerald-50" },
            ].map((c, idx) => {
              const Icon = c.icon;
              return (
                <div key={idx} className="bg-white border border-[#E5E7EB] rounded-[6px] p-4 shadow-2xs flex flex-col gap-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wide">{c.label}</span>
                    <div className={`w-7 h-7 rounded-full flex items-center justify-center ${c.color}`}>
                      <Icon size={13} />
                    </div>
                  </div>
                  <p className="text-[24px] font-bold text-gray-900 leading-none tabular-nums">{c.value}</p>
                </div>
              );
            })}
          </div>

          {/* Table */}
          <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden shadow-2xs">
            {loading ? (
              <div className="h-48 flex items-center justify-center">
                <Loader2 className="animate-spin text-gray-400" size={24} />
              </div>
            ) : rows.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-20 gap-4 text-center bg-white">
                <div className="w-12 h-12 rounded-full bg-gray-50 flex items-center justify-center">
                  <BarChart4 size={20} className="text-gray-300" />
                </div>
                <div>
                  <p className="text-[13px] font-semibold text-gray-900">No sequences to report</p>
                  <p className="text-[11.5px] text-[#9CA3AF] mt-0.5 max-w-xs leading-relaxed">
                    Create and run a sequence first. Reports appear as soon as leads are processed.
                  </p>
                </div>
                <Link href="/analytics" className="text-[12.5px] font-medium text-[#4F9CF9] hover:underline">
                  View Analytics →
                </Link>
              </div>
            ) : (
              <Table>
                <TableHeader className="bg-gray-50 border-b border-[#E5E7EB]">
                  <TableRow>
                    <TableHead className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280] py-3 pl-6">Sequence</TableHead>
                    <TableHead className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280] py-3">Status</TableHead>
                    <TableHead className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280] py-3">Created</TableHead>
                    <TableHead className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280] py-3 text-right">Sent</TableHead>
                    <TableHead className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280] py-3 text-right">Replied</TableHead>
                    <TableHead className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280] py-3 text-right">Failed</TableHead>
                    <TableHead className="text-[11px] font-bold uppercase tracking-wider text-[#6B7280] py-3 pr-6 text-right">Reply Rate</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id} className="border-b border-[#E5E7EB] last:border-0 hover:bg-gray-50/40 transition-colors">
                      <TableCell className="py-3.5 pl-6 font-semibold text-[13px] text-gray-900">
                        <Link href={`/campaigns/${row.id}`} className="hover:text-[#4F9CF9] transition-colors">
                          {row.name}
                        </Link>
                      </TableCell>
                      <TableCell className="py-3.5">
                        <span className={`px-2 py-0.5 rounded-[3px] text-[10px] font-bold capitalize ${
                          row.status === "active" || row.status === "running"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                            : "bg-blue-50 text-blue-700 border border-blue-100"
                        }`}>
                          {row.status}
                        </span>
                      </TableCell>
                      <TableCell className="py-3.5 text-[12px] text-[#6B7280]">{formatDate(row.createdAt)}</TableCell>
                      <TableCell className="py-3.5 text-right font-mono text-[13px] text-gray-700">{row.sent}</TableCell>
                      <TableCell className="py-3.5 text-right font-mono text-[13px] text-indigo-600 font-semibold">{row.replied}</TableCell>
                      <TableCell className="py-3.5 text-right font-mono text-[13px] text-red-500">{row.failed}</TableCell>
                      <TableCell className="py-3.5 pr-6 text-right">
                        <span className={`font-bold text-[13px] tabular-nums ${
                          row.replyRate >= 10 ? "text-emerald-600" : row.replyRate > 0 ? "text-amber-600" : "text-gray-400"
                        }`}>
                          {row.replyRate}%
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
  );
}
