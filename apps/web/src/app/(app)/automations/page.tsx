"use client"

import { Plus, Network, Play, Pause, Settings2 } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"

export default function AutomationsPage() {
  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)]">Automations</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">
            0 automations · Manage your automated workflows and chat sequences
          </p>
        </div>
        <Button id="automations-new-btn" disabled>
          <Plus size={16} className="mr-1.5" aria-hidden="true" />
          New Automation
        </Button>
      </div>

      {/* Campaign Health Strip placeholder */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-2">
        <div className="bg-[var(--card)] rounded-xl p-4 flex items-center justify-between shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent opacity-80">
          <div className="flex items-center gap-3">
            <Play size={16} className="text-[var(--primary)]" aria-hidden="true" />
            <span className="text-[13px] font-medium text-[var(--foreground)]">Active</span>
          </div>
          <span className="font-bold tabular-nums text-lg">0</span>
        </div>
        <div className="bg-[var(--card)] rounded-xl p-4 flex items-center justify-between shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent opacity-80">
          <div className="flex items-center gap-3">
            <Pause size={16} className="text-[var(--warning)]" aria-hidden="true" />
            <span className="text-[13px] font-medium text-[var(--foreground)]">Paused</span>
          </div>
          <span className="font-bold tabular-nums text-lg">0</span>
        </div>
        <div className="bg-[var(--card)] rounded-xl p-4 flex items-center justify-between shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent opacity-80">
          <div className="flex items-center gap-3">
            <Settings2 size={16} className="text-[var(--muted-foreground)]" aria-hidden="true" />
            <span className="text-[13px] font-medium text-[var(--foreground)]">Drafts</span>
          </div>
          <span className="font-bold tabular-nums text-lg">0</span>
        </div>
      </div>

      <div className="flex flex-col gap-5">
        {/* Table placeholder */}
        <div className="bg-[var(--card)] rounded-2xl overflow-hidden ring-1 ring-black/[0.04]">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Automation Name</TableHead>
                <TableHead>Trigger</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Runs</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell colSpan={6} className="text-center py-20">
                  <div className="flex flex-col items-center gap-3 max-w-sm mx-auto">
                    <div className="w-14 h-14 rounded-full bg-[var(--primary)]/10 flex items-center justify-center mb-2">
                      <Network size={28} className="text-[var(--primary)]" aria-hidden="true" />
                    </div>
                    <div>
                      <p className="text-base font-semibold text-[var(--foreground)]">
                        No automations yet
                      </p>
                      <p className="text-sm text-[var(--muted-foreground)] mt-2 leading-relaxed">
                        Create automated workflows to handle incoming messages, schedule follow-ups, and trigger events based on specific conditions.
                      </p>
                    </div>
                    <Button className="mt-4" disabled>
                      <Plus size={14} className="mr-1.5" aria-hidden="true" />
                      Create Automation
                    </Button>
                    <p className="text-xs text-[var(--muted-foreground)] mt-2">
                      Coming soon...
                    </p>
                  </div>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  )
}
