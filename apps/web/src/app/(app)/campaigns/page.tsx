"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { getCampaigns, deleteCampaign, updateCampaign, type Campaign } from "@/lib/api"
import { getBrowserClient } from "@/utils/supabase/browser-singleton"
import { Trash2, Edit2, Loader2, Plus, Search, Megaphone, ChevronRight, Activity, ShieldCheck, UploadCloud } from "lucide-react"
import { Badge } from "@/components/ui/Badge"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"
import { NewCampaignModal } from "@/components/NewCampaignModal"

const STATUS_FILTERS = ["all", "running", "draft", "paused", "completed", "failed"] as const
type StatusFilter = (typeof STATUS_FILTERS)[number]

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, "success" | "warning" | "default" | "secondary" | "destructive" | "accent"> = {
    running: "accent",
    paused: "warning",
    draft: "secondary",
    completed: "success",
    failed: "destructive",
  }
  return (
    <Badge variant={map[status] || "secondary"} className="capitalize text-[11px] font-medium px-2 py-0.5 shadow-none ring-1 ring-inset ring-black/5">
      {status === "running" && (
        <span className="w-1.5 h-1.5 mr-1.5 rounded-full bg-current animate-pulse-dot inline-block" />
      )}
      {status}
    </Badge>
  )
}

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([])
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState("")
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const fetchData = async () => {
    try {
      const res = await getCampaigns().catch(() => ({ data: [] }))
      setCampaigns((res.data as Campaign[]) || [])
    } catch (err) {
      console.error("Failed to fetch campaigns:", err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()

    // Use the singleton — never recreate the browser client
    const supabase = getBrowserClient()
    
    // Subscribe to changes to campaigns or leads
    const channel = supabase
      .channel('schema-db-changes')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'campaigns' },
        () => {
          fetchData()
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'leads' },
        () => {
          fetchData()
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [])

  const handleDelete = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id)
      return
    }
    setActionLoading(id)
    setConfirmDeleteId(null)
    try {
      await deleteCampaign(id)
      await fetchData()
    } catch (err) {
      console.error("Failed to delete", err)
    } finally {
      setActionLoading(null)
    }
  }

  const handleSaveRename = async (id: string) => {
    if (!editName.trim()) {
      setEditingId(null)
      return
    }
    setActionLoading(`rename-${id}`)
    try {
      await updateCampaign(id, { name: editName })
      await fetchData()
    } catch (err) {
      console.error("Failed to rename", err)
    } finally {
      setEditingId(null)
      setActionLoading(null)
    }
  }

  const filteredCampaigns = campaigns.filter((c) => {
    const matchesSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesStatus = statusFilter === "all" || c.status === statusFilter
    return matchesSearch && matchesStatus
  })

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-48 skeleton" />
        <div className="h-10 w-full skeleton" />
        <div className="h-64 skeleton" />
      </div>
    )
  }

  return (
    <>
      <NewCampaignModal isOpen={showModal} onClose={() => setShowModal(false)} />
      <div className="space-y-6 animate-fade-in">
        {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)]">Campaigns</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">
            {campaigns.length} {campaigns.length === 1 ? "campaign" : "campaigns"} · Manage your WhatsApp outreach
          </p>
        </div>
        <Button onClick={() => setShowModal(true)} id="campaigns-new-btn">
          <Plus size={16} className="mr-1.5" aria-hidden="true" />
          New Campaign
        </Button>
      </div>

      {/* Toolbar: search + status tabs */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="relative w-full sm:w-72">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]"
            aria-hidden="true"
          />
          <Input
            id="campaigns-search"
            placeholder="Search campaigns..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
            aria-label="Search campaigns"
          />
        </div>

        {/* Status filter tabs */}
        <div
          className="flex items-center gap-0.5 bg-[var(--muted)] rounded-lg p-1"
          role="tablist"
          aria-label="Filter by status"
        >
          {STATUS_FILTERS.map((s) => (
            <button
              key={s}
              role="tab"
              aria-selected={statusFilter === s}
              onClick={() => setStatusFilter(s)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] ${
                statusFilter === s
                  ? "bg-[var(--card)] text-[var(--foreground)]"
                  : "text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
              }`}
            >
              {s === "all" ? "All" : s}
            </button>
          ))}
        </div>
      </div>

      {/* Campaign Health Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-2">
        <div className="bg-[var(--card)] rounded-xl p-4 flex items-center justify-between shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
          <div className="flex items-center gap-3">
            <Activity size={16} className="text-[var(--primary)]" aria-hidden="true" />
            <span className="text-[13px] font-medium text-[var(--foreground)]">Running</span>
          </div>
          <span className="font-bold tabular-nums text-lg">{campaigns.filter((c) => c.status === "running").length}</span>
        </div>
        <div className="bg-[var(--card)] rounded-xl p-4 flex items-center justify-between shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
          <div className="flex items-center gap-3">
            <ShieldCheck size={16} className="text-[#16a34a]" aria-hidden="true" />
            <span className="text-[13px] font-medium text-[var(--foreground)]">Drafts</span>
          </div>
          <span className="font-bold tabular-nums text-lg">{campaigns.filter((c) => c.status === "draft").length}</span>
        </div>
        <div className="bg-[var(--card)] rounded-xl p-4 flex items-center justify-between shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
          <div className="flex items-center gap-3">
            <UploadCloud size={16} className="text-[var(--muted-foreground)]" aria-hidden="true" />
            <span className="text-[13px] font-medium text-[var(--foreground)]">Total</span>
          </div>
          <span className="font-bold tabular-nums text-lg">{campaigns.length}</span>
        </div>
      </div>

      <div className="flex flex-col gap-5">
      {/* Table */}
      <div className="bg-[var(--card)] rounded-2xl overflow-hidden ring-1 ring-black/[0.04]">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Campaign Name</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Leads</TableHead>
              <TableHead className="text-right">Pending</TableHead>
              <TableHead className="text-right">Sent</TableHead>
              <TableHead className="text-right">Failed</TableHead>
              <TableHead className="text-right">Daily Limit</TableHead>
              <TableHead>Created</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredCampaigns.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-center py-16">
                  <div className="flex flex-col items-center gap-3">
                    <Megaphone size={36} className="text-[var(--border)]" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-medium text-[var(--foreground)]">
                        {searchQuery || statusFilter !== "all" ? "No campaigns match" : "No campaigns yet"}
                      </p>
                      <p className="text-xs text-[var(--muted-foreground)] mt-1">
                        {searchQuery || statusFilter !== "all"
                          ? "Try adjusting your search or filter"
                          : "Create your first campaign to get started"}
                      </p>
                    </div>
                    {!searchQuery && statusFilter === "all" && (
                      <Button size="sm" onClick={() => setShowModal(true)}>
                        <Plus size={14} className="mr-1.5" aria-hidden="true" />
                        New Campaign
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredCampaigns.map((campaign) => {
                const total = campaign.leadStats?.total || campaign._count?.leads || 0
                const pending = campaign.leadStats?.pending || 0
                const sent = campaign.leadStats?.sent || 0
                const failed = campaign.leadStats?.failed || 0
                const isRenaming = editingId === campaign.id
                const isConfirmingDelete = confirmDeleteId === campaign.id

                return (
                  <TableRow
                    key={campaign.id}
                    className="group/row cursor-pointer"
                    onClick={(e) => {
                      const target = e.target as HTMLElement
                      if (target.closest("button") || target.closest("input")) return
                      window.location.href = `/campaigns/${campaign.id}`
                    }}
                  >
                    <TableCell>
                      <div className="flex items-center gap-2 min-w-0">
                        {isRenaming ? (
                          <Input
                            className="h-7 text-sm font-medium w-full max-w-[200px]"
                            value={editName}
                            aria-label="Campaign name"
                            onChange={(e) => setEditName(e.target.value)}
                            onBlur={() => handleSaveRename(campaign.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") handleSaveRename(campaign.id)
                              if (e.key === "Escape") setEditingId(null)
                            }}
                            autoFocus
                            onClick={(e) => e.stopPropagation()}
                          />
                        ) : (
                          <>
                            <Link
                              href={`/campaigns/${campaign.id}`}
                              className="font-medium text-[var(--foreground)] group-hover/row:text-[var(--primary)] transition-colors truncate max-w-[200px]"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {campaign.name}
                            </Link>
                            <button
                              aria-label={`Rename ${campaign.name}`}
                              onClick={(e) => {
                                e.stopPropagation()
                                setEditingId(campaign.id)
                                setEditName(campaign.name)
                              }}
                              className="rounded p-0.5 text-[var(--muted-foreground)] hover:bg-[var(--muted)] hover:text-[var(--foreground)] flex-shrink-0 transition-colors"
                            >
                              <Edit2 size={12} />
                            </button>
                          </>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={campaign.status} />
                    </TableCell>
                    <TableCell className="tabular-nums text-[var(--foreground)] text-right">
                      {new Intl.NumberFormat().format(total)}
                    </TableCell>
                    <TableCell className="tabular-nums text-[var(--muted-foreground)] text-right">
                      {new Intl.NumberFormat().format(pending)}
                    </TableCell>
                    <TableCell className="tabular-nums text-[#16a34a] font-medium text-right">
                      {new Intl.NumberFormat().format(sent)}
                    </TableCell>
                    <TableCell className="tabular-nums text-red-500 text-right">
                      {new Intl.NumberFormat().format(failed)}
                    </TableCell>
                    <TableCell className="text-[var(--muted-foreground)] tabular-nums text-right">
                      {new Intl.NumberFormat().format(campaign.dailyLimit)}/day
                    </TableCell>
                    <TableCell className="text-[var(--muted-foreground)]">
                      {new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(
                        new Date(campaign.createdAt)
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div
                        className="flex items-center justify-end gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button variant="ghost" size="icon" asChild>
                          <Link href={`/campaigns/${campaign.id}`} aria-label={`Open ${campaign.name}`}>
                            <ChevronRight size={14} />
                          </Link>
                        </Button>
                        {isConfirmingDelete ? (
                          <button
                            className="text-xs font-medium text-red-500 hover:text-[#b91c1c] px-2 py-1 rounded hover:bg-red-500/10 transition-colors whitespace-nowrap"
                            onClick={() => handleDelete(campaign.id)}
                            disabled={actionLoading === campaign.id}
                            aria-label={`Confirm delete ${campaign.name}`}
                          >
                            {actionLoading === campaign.id ? (
                              <Loader2 size={12} className="animate-spin" />
                            ) : (
                              "Confirm?"
                            )}
                          </button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-[var(--muted-foreground)] hover:text-red-500 hover:bg-red-500/10"
                            disabled={actionLoading === campaign.id}
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDelete(campaign.id)
                            }}
                            aria-label={`Delete ${campaign.name}`}
                          >
                            <Trash2 size={14} />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
        
        {filteredCampaigns.length > 0 && (
          <div className="px-4 py-3 border-t border-[var(--border)]/60 bg-black/[0.01]">
            <p className="text-xs text-[var(--muted-foreground)] font-medium">
              Showing {new Intl.NumberFormat().format(filteredCampaigns.length)} of{" "}
              {new Intl.NumberFormat().format(campaigns.length)} campaigns
            </p>
          </div>
        )}
      </div>

      </div>
    </div>
    </>
  )
}
