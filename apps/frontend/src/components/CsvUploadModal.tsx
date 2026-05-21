"use client"

import { useState, useRef } from "react"
import { uploadLeads, type UploadResult } from "@/lib/api"
import { Loader2, UploadCloud, CheckCircle2, FileText, AlertTriangle } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/Dialog"
import { Button } from "@/components/ui/Button"

export function CsvUploadModal({
  isOpen,
  onClose,
  campaignId,
  onSuccess,
}: {
  isOpen: boolean
  onClose: () => void
  campaignId: string
  onSuccess: () => void
}) {
  const [uploading, setUploading] = useState(false)
  const [uploadResult, setUploadResult] = useState<UploadResult | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [uploadError, setUploadError] = useState("")
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFile = async (file: File) => {
    if (!file.name.endsWith(".csv")) {
      setUploadError("Only .csv files are accepted.")
      return
    }
    setUploading(true)
    setUploadResult(null)
    setUploadError("")
    try {
      const formData = new FormData()
      formData.append("csv", file)
      const res = await uploadLeads(campaignId, formData)
      setUploadResult(res.data)
      onSuccess()
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Upload failed. Please try again.")
    } finally {
      setUploading(false)
    }
  }

  const handleClose = () => {
    setUploadResult(null)
    setUploadError("")
    setDragOver(false)
    onClose()
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent onClose={handleClose}>
        <DialogHeader>
          <DialogTitle>Import Leads</DialogTitle>
          <DialogDescription>
            Upload a CSV file to import leads into this campaign
          </DialogDescription>
        </DialogHeader>

        <div aria-live="polite">
          {uploadResult ? (
            /* ── Success State ── */
            <div className="py-4 space-y-4">
              <div className="flex flex-col items-center text-center py-4">
                <div className="w-12 h-12 rounded-full bg-[#dcfce7] flex items-center justify-center mb-3">
                  <CheckCircle2 size={24} className="text-[#16a34a]" aria-hidden="true" />
                </div>
                <p className="text-base font-semibold text-[var(--foreground)]">Import Complete</p>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="text-center p-3 bg-[#dcfce7] rounded-xl">
                  <p className="text-2xl font-bold text-[#16a34a] tabular-nums">{new Intl.NumberFormat().format(uploadResult.inserted)}</p>
                  <p className="text-[11px] font-medium text-[#16a34a] mt-0.5">Inserted</p>
                </div>
                <div className="text-center p-3 bg-[#fef3c7] rounded-xl">
                  <p className="text-2xl font-bold text-[#d97706] tabular-nums">{new Intl.NumberFormat().format(uploadResult.skipped)}</p>
                  <p className="text-[11px] font-medium text-[#d97706] mt-0.5">Skipped</p>
                </div>
                <div className="text-center p-3 bg-red-500/10 rounded-xl">
                  <p className="text-2xl font-bold text-red-500 tabular-nums">{new Intl.NumberFormat().format(uploadResult.invalid?.length || 0)}</p>
                  <p className="text-[11px] font-medium text-red-500 mt-0.5">Invalid</p>
                </div>
              </div>

              {uploadResult.invalid && uploadResult.invalid.length > 0 && (
                <div className="bg-[#fff7ed] border border-[#fed7aa] rounded-xl p-3">
                  <div className="flex items-center gap-2 mb-2">
                    <AlertTriangle size={13} className="text-[#d97706]" aria-hidden="true" />
                    <p className="text-xs font-semibold text-[#d97706]">Invalid Rows</p>
                  </div>
                  <ul className="space-y-0.5">
                    {uploadResult.invalid.slice(0, 5).map((inv) => (
                      <li key={inv.row} className="text-xs text-[var(--muted-foreground)]">
                        Row {inv.row}: {inv.reason}
                      </li>
                    ))}
                    {uploadResult.invalid.length > 5 && (
                      <li className="text-xs text-[var(--muted-foreground)]">…and {uploadResult.invalid.length - 5} more</li>
                    )}
                  </ul>
                </div>
              )}

              <Button onClick={handleClose} className="w-full">Close</Button>
            </div>
          ) : (
            /* ── Upload State ── */
            <div className="py-4 space-y-4">
              {uploadError && (
                <div
                  className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-500"
                  role="alert"
                >
                  <AlertTriangle size={14} aria-hidden="true" />
                  {uploadError}
                </div>
              )}

              {/* Drop zone */}
              <button
                type="button"
                className={`w-full border-2 border-dashed rounded-xl p-10 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
                  dragOver
                    ? "border-[var(--primary)] bg-[var(--primary-subtle)]"
                    : "border-[var(--border)] bg-[var(--background)] hover:border-[var(--primary)] hover:bg-[var(--primary-subtle)]"
                }`}
                onClick={() => !uploading && fileInputRef.current?.click()}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragOver(false)
                  const file = e.dataTransfer.files[0]
                  if (file) handleFile(file)
                }}
                aria-label="Drop CSV file here or click to browse"
                disabled={uploading}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv"
                  className="hidden"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (file) handleFile(file)
                    e.target.value = ""
                  }}
                />
                {uploading ? (
                  <>
                    <Loader2 size={28} className="text-[var(--primary)] animate-spin mb-3" aria-hidden="true" />
                    <p className="text-sm font-medium text-[var(--foreground)]">Importing leads…</p>
                  </>
                ) : (
                  <>
                    <div className="w-12 h-12 rounded-xl bg-[var(--primary-subtle)] flex items-center justify-center mb-3" aria-hidden="true">
                      <UploadCloud size={22} className="text-[var(--primary)]" />
                    </div>
                    <p className="text-sm font-medium text-[var(--foreground)]">
                      Drop your CSV here or{" "}
                      <span className="text-[var(--primary)] underline">browse</span>
                    </p>
                    <p className="text-xs text-[var(--muted-foreground)] mt-1">Accepts .csv files only</p>
                  </>
                )}
              </button>

              {/* Required columns */}
              <div className="bg-[var(--accent)] border border-[var(--border)] rounded-xl p-4">
                <div className="flex items-center gap-2 mb-2">
                  <FileText size={13} className="text-[var(--muted-foreground)]" aria-hidden="true" />
                  <p className="text-xs font-semibold text-[var(--foreground)]">Required Columns</p>
                </div>
                <div className="flex items-center gap-2">
                  <code className="bg-[var(--card)] border border-[var(--border)] text-[var(--primary)] text-[11px] font-mono px-2.5 py-1 rounded-lg">
                    business_name
                  </code>
                  <code className="bg-[var(--card)] border border-[var(--border)] text-[var(--primary)] text-[11px] font-mono px-2.5 py-1 rounded-lg">
                    phone_number
                  </code>
                </div>
                <p className="text-xs text-[var(--muted-foreground)] mt-2">
                  Phone numbers should include country code (e.g., <span className="font-mono">+1234567890</span>)
                </p>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
