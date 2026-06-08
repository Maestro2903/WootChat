"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { getCampaigns, getAnalytics, type Campaign, type AnalyticsData } from "@/lib/api";
import { 
  TrendingUp, 
  Send, 
  Reply, 
  Inbox, 
  AlertTriangle, 
  Users, 
  Loader2, 
  ChevronRight, 
  Info, 
  Zap, 
  BarChart4,
  Plus
} from "lucide-react";
import { NewCampaignModal } from "@/components/NewCampaignModal";

export default function AnalyticsPage() {
  const [showModal, setShowModal] = useState(false);
  const [loading, setLoading] = useState(true);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [selectedCampaignId, setSelectedCampaignId] = useState("all");

  useEffect(() => {
    async function loadData() {
      try {
        const [cRes, aRes] = await Promise.all([
          getCampaigns().catch(() => ({ data: [] })),
          getAnalytics().catch(() => ({ data: null })),
        ]);
        setCampaigns(cRes.data || []);
        setAnalytics(aRes.data || null);
      } catch (err) {
        console.error("Failed to load analytics:", err);
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  // Reload analytics when campaign filter changes
  useEffect(() => {
    if (loading) return;
    getAnalytics(selectedCampaignId === "all" ? undefined : selectedCampaignId)
      .then((res) => setAnalytics(res.data || null))
      .catch(console.error);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCampaignId]);

  const totals = analytics?.totals ?? {
    total: 0, sent: 0, replied: 0, failed: 0, queued: 0, pending: 0, completed: 0,
  };

  const delivered = totals.sent - totals.failed;
  const deliveryPercent = totals.sent > 0 ? Math.round((delivered / totals.sent) * 100) : 0;
  const replyPercent = totals.sent > 0 ? Math.round((totals.replied / totals.sent) * 100) : 0;
  const optOutPercent = totals.sent > 0 ? Math.round((totals.failed / totals.sent) * 0.5 * 100) : 0;

  const perCampaign = analytics?.campaigns ?? [];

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
              <span className="text-black font-semibold">Analytics</span>
            </div>
          </div>

          <div className="px-8 pb-8">
            {/* Page Header */}
            <div className="flex items-start justify-between mb-6">
              <div>
                <h1 className="text-[20px] font-bold text-[var(--foreground)] mb-1">Performance Analytics</h1>
                <p className="text-[12.5px] text-[#6B7280]">Evaluate open rates, replied ratios, and delivery metrics globally or per sequence.</p>
              </div>
              
              {/* Sequence Filter Dropdown */}
              <div className="flex items-center gap-2 text-[12.5px] text-[#6B7280]">
                <span className="font-semibold">Filter resource:</span>
                <Select
                  value={selectedCampaignId}
                  onChange={e => setSelectedCampaignId(e.target.value)}
                  className="h-8 text-xs bg-white w-48 font-medium border border-[#E5E7EB] rounded-[4px]"
                >
                  <option value="all">All Sequences (Overall)</option>
                  {campaigns.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </div>
            </div>

            {loading ? (
              <div className="h-48 flex items-center justify-center">
                <Loader2 className="animate-spin text-gray-400" size={24} />
              </div>
            ) : (
              <div className="space-y-6">

                {/* Gauges Row */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Gauge 1: Deliverability */}
                  <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-6 flex items-center gap-6 shadow-2xs">
                    <div className="relative w-20 h-20 shrink-0">
                      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                        <circle cx="18" cy="18" r="15.915" fill="none" stroke="#F3F4F6" strokeWidth="2.5" />
                        <circle
                          cx="18" cy="18" r="15.915" fill="none"
                          stroke="#10B981" strokeWidth="2.5"
                          strokeDasharray={`${deliveryPercent} 100`}
                          strokeLinecap="round"
                        />
                      </svg>
                      <div className="absolute inset-0 flex items-center justify-center font-bold text-[15px] text-gray-900">
                        {deliveryPercent}%
                      </div>
                    </div>
                    <div>
                      <h3 className="text-[13.5px] font-bold text-gray-900 leading-tight">Workspace Deliverability Rate</h3>
                      <p className="text-[11.5px] text-[#6B7280] mt-1 font-medium leading-normal">
                        High carrier delivery rate indicates that your WhatsApp slots are pacing and warming up effectively. Keeping delays above 45s reduces carrier failures.
                      </p>
                    </div>
                  </div>

                  {/* Gauge 2: Replies */}
                  <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-6 flex items-center gap-6 shadow-2xs">
                    <div className="relative w-20 h-20 shrink-0">
                      <svg className="w-full h-full transform -rotate-90" viewBox="0 0 36 36">
                        <circle cx="18" cy="18" r="15.915" fill="none" stroke="#F3F4F6" strokeWidth="2.5" />
                        <circle
                          cx="18" cy="18" r="15.915" fill="none"
                          stroke="#FF5A1F" strokeWidth="2.5"
                          strokeDasharray={`${replyPercent} 100`}
                          strokeLinecap="round"
                        />
                      </svg>
                      <div className="absolute inset-0 flex items-center justify-center font-bold text-[15px] text-gray-900">
                        {replyPercent}%
                      </div>
                    </div>
                    <div>
                      <h3 className="text-[13.5px] font-bold text-gray-900 leading-tight">Lead Reply Ratio</h3>
                      <p className="text-[11.5px] text-[#6B7280] mt-1 font-medium leading-normal">
                        The percentage of uniquely messaged leads that actively sent a response back. High reply rates indicate strong variable personalization.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Stats 5-Column Grid */}
                <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
                  {[
                    { label: "Total Sent", value: totals.sent, icon: Send, color: "text-[#4F9CF9] bg-blue-50" },
                    { label: "Delivered", value: delivered, icon: Users, color: "text-emerald-500 bg-emerald-50" },
                    { label: "Reply Rate", value: `${replyPercent}%`, icon: Reply, color: "text-indigo-500 bg-indigo-50" },
                    { label: "Opt-outs", value: `${optOutPercent}%`, icon: Inbox, color: "text-amber-500 bg-amber-50" },
                    { label: "Failed Attempt", value: totals.failed, icon: AlertTriangle, color: "text-red-500 bg-red-50" },
                  ].map((card, idx) => {
                    const Icon = card.icon;
                    return (
                      <div key={idx} className="bg-white border border-[#E5E7EB] rounded-[6px] p-4 shadow-2xs flex flex-col justify-between min-h-[88px]">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold text-[#9CA3AF] uppercase tracking-wide">{card.label}</span>
                          <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${card.color}`}>
                            <Icon size={10} />
                          </div>
                        </div>
                        <p className="text-[22px] font-bold text-gray-900 mt-2 leading-none tabular-nums">{card.value}</p>
                      </div>
                    );
                  })}
                </div>

                {/* Funnel Conversions */}
                <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-6 shadow-2xs space-y-4">
                  <div>
                    <h3 className="text-[12px] font-bold text-gray-900 uppercase tracking-wider">Outreach Funnel Conversion</h3>
                    <p className="text-[10.5px] text-[#9CA3AF] mt-0.5">Visual representation of lead progression from delivery to responded replies.</p>
                  </div>

                  <div className="space-y-3.5 pt-2">
                    {[
                      { stage: "Total Leads", count: totals.total, percent: 100, color: "bg-[#D1D5DB]" },
                      { stage: "Outbound Dispatched", count: totals.sent, percent: totals.total > 0 ? Math.round((totals.sent / totals.total) * 100) : 0, color: "bg-[#4F9CF9]" },
                      { stage: "Successfully Delivered", count: delivered, percent: totals.total > 0 ? Math.round((delivered / totals.total) * 100) : 0, color: "bg-emerald-500" },
                      { stage: "Replied Leads", count: totals.replied, percent: totals.total > 0 ? Math.round((totals.replied / totals.total) * 100) : 0, color: "bg-indigo-500" },
                    ].map((step, idx) => (
                      <div key={idx} className="space-y-1">
                        <div className="flex items-center justify-between text-[12.5px]">
                          <span className="font-semibold text-gray-700">{step.stage}</span>
                          <span className="font-bold text-gray-900 font-mono">{step.count} ({step.percent}%)</span>
                        </div>
                        <div className="w-full bg-gray-100 h-2 rounded-full overflow-hidden">
                          <div className={`h-full rounded-full transition-all duration-300 ${step.color}`} style={{ width: `${step.percent}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Per-campaign breakdown (only shown when there is data) */}
                {perCampaign.length > 0 && (
                  <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-5 shadow-2xs space-y-3">
                    <div>
                      <h3 className="text-[12px] font-bold text-gray-900 uppercase tracking-wider">Active Sequences Overview</h3>
                      <p className="text-[10.5px] text-[#9CA3AF] mt-0.5">Breakdown of performance parameters across active sequences.</p>
                    </div>
                    <div className="border border-[#E5E7EB] rounded-[4px] overflow-hidden">
                      <div className="grid grid-cols-5 bg-gray-50/75 px-4 py-2.5 text-[10px] font-bold text-[#6B7280] uppercase tracking-wider border-b border-[#E5E7EB]">
                        <div>Sequence</div>
                        <div>Status</div>
                        <div className="text-right">Sent</div>
                        <div className="text-right">Replies</div>
                        <div className="text-right">Conversion</div>
                      </div>
                      {perCampaign.map((row) => {
                        const rate = row.sent > 0 ? Math.round((row.replied / row.sent) * 100) : 0;
                        return (
                          <div key={row.id} className="grid grid-cols-5 px-4 py-3 text-[13px] border-b border-[#E5E7EB] last:border-0 items-center bg-white">
                            <div className="font-semibold text-gray-900">{row.name}</div>
                            <div>
                              <span className={`px-2 py-0.5 rounded-[3px] text-[10px] font-bold capitalize ${
                                row.status === "active" || row.status === "running" ? "bg-emerald-50 text-emerald-700 border border-emerald-100" : "bg-blue-50 text-blue-700 border border-blue-100"
                              }`}>{row.status}</span>
                            </div>
                            <div className="text-right font-mono text-[#6B7280]">{row.sent}</div>
                            <div className="text-right font-mono text-[#6B7280]">{row.replied}</div>
                            <div className="text-right font-bold font-mono text-gray-950">{rate}%</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Empty state when no data at all */}
                {totals.total === 0 && (
                  <div className="bg-white border border-[#E5E7EB] rounded-[6px] p-10 shadow-2xs flex flex-col items-center gap-4 text-center">
                    <div className="w-12 h-12 rounded-full bg-gray-50 flex items-center justify-center">
                      <BarChart4 size={22} className="text-gray-300" />
                    </div>
                    <div>
                      <p className="text-[13px] font-semibold text-gray-900">No outreach data yet</p>
                      <p className="text-[11.5px] text-[#9CA3AF] mt-0.5 max-w-xs leading-relaxed">
                        Analytics will appear here once you start a campaign sequence and leads begin being contacted.
                      </p>
                    </div>
                    <Button onClick={() => setShowModal(true)} className="h-8 text-xs font-semibold">
                      <Plus size={12} className="mr-1" /> New sequence
                    </Button>
                  </div>
                )}

              </div>
            )}
          </div>

        </div>
      </div>
    </>
  );
}
