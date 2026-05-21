"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { getAllLeads, sendLead, type Lead } from "@/lib/api"
import { Loader2, Search, Send, RefreshCw, Users, Filter, UploadCloud, Activity } from "lucide-react"
import { Input } from "@/components/ui/Input"
import { Select } from "@/components/ui/Select"
import { Badge } from "@/components/ui/Badge"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"
import { Button } from "@/components/ui/Button"

interface GlobalLead extends Lead {
  campaign?: { name: string }
}

function LeadStatusBadge({ status }: { status: string }) {
  const map: Record<string, "success" | "warning" | "default" | "secondary" | "destructive" | "accent"> = {
    sent: "success",
    sending: "accent",
    failed: "destructive",
    queued: "warning",
    pending: "secondary",
  }
  return (
    <Badge variant={map[status] || "secondary"} className="capitalize text-[11px]">
      {status}
    </Badge>
  )
}

export default function LeadsPage() {
  const [leads, setLeads] = useState<GlobalLead[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState("")
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [total, setTotal] = useState(0)
  const [sendingLeadId, setSendingLeadId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState("all")

  const [debouncedSearch, setDebouncedSearch] = useState("")
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchQuery), 400)
    return () => clearTimeout(timer)
  }, [searchQuery])

  const fetchLeads = async () => {
    setLoading(true)
    try {
      const res = await getAllLeads(page, 50, debouncedSearch)
      setLeads(res.data)
      setTotalPages(res.totalPages || 1)
      setTotal(res.total || 0)
    } catch (err) {
      console.error("Failed to fetch leads", err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchLeads()
  }, [page, debouncedSearch])

  const handleSingleRun = async (lead: GlobalLead) => {
    if (lead.status === "sent") {
      if (!confirm("This lead was already sent to. Send again?")) return
    }
    setSendingLeadId(lead.id)
    try {
      await sendLead(lead.id, true)
      setLeads((prev) => prev.map((l) => (l.id === lead.id ? { ...l, status: "queued", errorMessage: null } : l)))
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to send to lead")
    } finally {
      setSendingLeadId(null)
    }
  }

  const filteredLeads = leads.filter((l) => statusFilter === "all" || l.status === statusFilter)

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)]">All Leads</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">
            {new Intl.NumberFormat().format(total)} leads across all campaigns
          </p>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" aria-hidden="true" />
          <Input
            id="leads-global-search"
            placeholder="Search leads..."
            value={searchQuery}
            onChange={(e) => { setSearchQuery(e.target.value); setPage(1) }}
            className="pl-9"
            aria-label="Search all leads"
          />
        </div>

        <label htmlFor="leads-status-filter" className="sr-only">Filter by status</label>
        <Select
          id="leads-status-filter"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="queued">Queued</option>
          <option value="sending">Sending</option>
          <option value="sent">Sent</option>
          <option value="failed">Failed</option>
        </Select>
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
      {/* Table */}
      <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Business Name</TableHead>
              <TableHead>Phone Number</TableHead>
              <TableHead>Campaign</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Last Sent</TableHead>
              <TableHead>Error</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12">
                  <Loader2 size={24} className="animate-spin mx-auto text-[var(--muted-foreground)]" aria-label="Loading leads" />
                </TableCell>
              </TableRow>
            ) : filteredLeads.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-16">
                  <div className="flex flex-col items-center gap-3">
                    <Users size={36} className="text-[var(--border)]" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-medium text-[var(--foreground)]">No leads found</p>
                      <p className="text-xs text-[var(--muted-foreground)] mt-1">
                        {searchQuery ? "Try adjusting your search" : "Leads appear here after uploading CSVs to campaigns"}
                      </p>
                    </div>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredLeads.map((lead) => (
                <TableRow key={lead.id} className="group">
                  <TableCell className="font-medium text-[var(--foreground)] max-w-[180px] truncate">
                    {lead.businessName}
                  </TableCell>
                  <TableCell className="font-mono text-xs text-[var(--muted-foreground)]">
                    {lead.phoneNumber}
                  </TableCell>
                  <TableCell>
                    {lead.campaign ? (
                      <Link
                        href={`/campaigns/${lead.campaignId}`}
                        className="text-sm text-[var(--muted-foreground)] hover:text-[var(--primary)] transition-colors truncate max-w-[160px] block"
                      >
                        {lead.campaign.name}
                      </Link>
                    ) : (
                      <span className="text-sm text-[var(--muted-foreground)]">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <LeadStatusBadge status={lead.status} />
                  </TableCell>
                  <TableCell className="text-xs text-[var(--muted-foreground)] tabular-nums">
                    {lead.lastSentAt
                      ? new Intl.DateTimeFormat("en-US", {
                          month: "short",
                          day: "numeric",
                          hour: "numeric",
                          minute: "2-digit",
                        }).format(new Date(lead.lastSentAt))
                      : "—"}
                  </TableCell>
                  <TableCell>
                    {lead.errorMessage ? (
                      <span
                        className="text-xs text-red-500 max-w-[160px] truncate block"
                        title={lead.errorMessage}
                      >
                        {lead.errorMessage}
                      </span>
                    ) : (
                      <span className="text-xs text-[var(--muted-foreground)]">—</span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleSingleRun(lead)}
                      disabled={sendingLeadId === lead.id}
                      aria-label={
                        lead.status === "failed"
                          ? `Retry ${lead.businessName}`
                          : `Send to ${lead.businessName}`
                      }
                      className="text-[var(--muted-foreground)] hover:text-[var(--primary)] hover:bg-[var(--primary-subtle)]"
                    >
                      {sendingLeadId === lead.id ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : lead.status === "failed" ? (
                        <RefreshCw size={14} />
                      ) : (
                        <Send size={14} />
                      )}
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

        <aside className="space-y-4">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
            <div className="flex items-center gap-2">
              <Filter size={16} className="text-[var(--primary)]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Lead Segments</h2>
            </div>
            <div className="mt-4 space-y-3 text-sm">
              {["pending", "queued", "sent", "failed"].map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setStatusFilter(status)}
                  className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-[var(--muted-foreground)] transition-colors hover:bg-[var(--accent)] hover:text-[var(--foreground)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                >
                  <span className="capitalize">{status}</span>
                  <span className="font-semibold tabular-nums">
                    {new Intl.NumberFormat().format(leads.filter((lead) => lead.status === status).length)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-5">
            <div className="flex items-center gap-2">
              <Activity size={16} className="text-[#16a34a]" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-[var(--foreground)]">Visible Results</h2>
            </div>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[var(--foreground)]">
              {new Intl.NumberFormat().format(filteredLeads.length)}
            </p>
            <p className="mt-1 text-xs text-[var(--muted-foreground)]">Leads matching the current search and status filter.</p>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--primary-subtle)] p-5">
            <div className="flex items-start gap-3">
              <UploadCloud size={17} className="mt-0.5 text-[var(--primary)]" aria-hidden="true" />
              <div>
                <h2 className="text-sm font-semibold text-[var(--foreground)]">Import Leads</h2>
                <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">
                  Upload CSVs from a campaign page so every lead stays attached to the right outreach workflow.
                </p>
              </div>
            </div>
          </div>
        </aside>
      </div>

      {/* Pagination */}
      {!loading && totalPages > 1 && (
        <div className="flex justify-between items-center text-sm">
          <p className="text-xs text-[var(--muted-foreground)]">
            Page {page} of {totalPages}
          </p>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              aria-label="Previous page"
            >
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              aria-label="Next page"
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
