"use client"

import { useCallback, useEffect, useMemo, useState, useRef } from "react"
import { createPortal } from "react-dom"
import { getTemplates, createTemplate, updateTemplate, deleteTemplate, type Template } from "@/lib/api"
import {
  Trash2,
  Edit2,
  Loader2,
  Plus,
  Search,
  FileText,
  ArrowUpDown,
  Paperclip,
  Image as ImageIcon,
  Link2,
  Save,
  Bold,
  Italic,
  Strikethrough,
  List,
  ListOrdered,
  ChevronDown,
  X,
  Eye,
  Upload,
  Video,
  File as FileIcon,
  CheckCircle2,
  AlertCircle,
} from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { Select } from "@/components/ui/Select"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/Table"

// ─── Mock lead for preview hydration ─────────────────────────────────────────

const MOCK_LEAD: Record<string, string> = {
  first_name:   "Alex",
  company_name: "Acme Corp",
  city:         "New York",
  industry:     "Technology",
  website:      "acmecorp.com",
  email:        "alex@acmecorp.com",
  phone:        "+1234567890",
}

// ─── Content parser / serializer ─────────────────────────────────────────────

function parseTemplateContent(content: string): { text: string; mediaUrl: string | null; mediaType: string | null } {
  if (!content) return { text: "", mediaUrl: null, mediaType: null }
  const separator = "\n\n[===media===]\n"
  const parts = content.split(separator)
  if (parts.length > 1) {
    try {
      const media = JSON.parse(parts[1])
      return { text: parts[0], mediaUrl: media.url || null, mediaType: media.type || null }
    } catch {
      return { text: content, mediaUrl: null, mediaType: null }
    }
  }
  return { text: content, mediaUrl: null, mediaType: null }
}

function serializeTemplateContent(text: string, mediaUrl: string | null, mediaType: string | null): string {
  if (!mediaUrl || !mediaUrl.trim()) return text
  const separator = "\n\n[===media===]\n"
  return `${text}${separator}${JSON.stringify({ url: mediaUrl.trim(), type: mediaType || "image" })}`
}

// ─── Type badge ───────────────────────────────────────────────────────────────

function TypeBadge({ hasVars, hasMedia }: { hasVars: boolean; hasMedia: boolean }) {
  return (
    <div className="flex items-center gap-1">
      {hasVars ? (
        <span className="inline-flex items-center px-2 py-0.5 rounded-[3px] text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
          Personalized
        </span>
      ) : (
        <span className="inline-flex items-center px-2 py-0.5 rounded-[3px] text-[11px] font-semibold bg-gray-100 text-gray-600 border border-gray-200">
          Standard
        </span>
      )}
      {hasMedia && (
        <span className="inline-flex items-center px-2 py-0.5 rounded-[3px] text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
          Media
        </span>
      )}
    </div>
  )
}

// ─── WhatsApp text formatter (for preview tab) ────────────────────────────────

function WhatsAppPreview({ text }: { text: string }) {
  if (!text.trim()) {
    return <span className="text-[#9CA3AF] italic text-[13px]">Start typing to see a preview…</span>
  }
  let html = text
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/\*([^* \n][^*\n]*?)\*/g, "<strong>$1</strong>")
    .replace(/_([^_ \n][^_\n]*?)_/g, "<em>$1</em>")
    .replace(/~([^~ \n][^~\n]*?)~/g, "<del>$1</del>")
  return (
    <div
      className="text-[13.5px] text-[#111827] leading-[1.75] whitespace-pre-wrap font-sans"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}

// ─── Media attachment component ──────────────────────────────────────────────

type AttachMode = "url" | "image" | "pdf" | "video"

type UploadState =
  | { status: "idle" }
  | { status: "uploading"; progress: number }
  | { status: "done"; url: string; name: string; mime: string; size: number }
  | { status: "error"; message: string }

function MediaAttachment({
  mediaUrl,
  mediaType,
  onUrlChange,
  onTypeChange,
  onClear,
}: {
  mediaUrl: string
  mediaType: string
  onUrlChange: (url: string, type: string) => void
  onTypeChange: (type: string) => void
  onClear: () => void
}) {
  const [mode, setMode] = useState<AttachMode>("url")
  const [urlInput, setUrlInput] = useState(mediaUrl)
  const [upload, setUpload] = useState<UploadState>({ status: "idle" })
  const [dragOver, setDragOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  // Sync external mediaUrl into local url input when it changes
  useEffect(() => {
    if (mediaUrl && !mediaUrl.startsWith("data:")) setUrlInput(mediaUrl)
  }, [mediaUrl])

  const acceptFor: Record<AttachMode, string> = {
    url:   "",
    image: "image/jpeg,image/png,image/gif,image/webp",
    pdf:   "application/pdf",
    video: "video/mp4,video/webm,video/quicktime",
  }

  const typeFor: Record<AttachMode, string> = {
    url:   mediaType || "image",
    image: "image",
    pdf:   "document",
    video: "video",
  }

  async function uploadFile(file: File) {
    setUpload({ status: "uploading", progress: 0 })

    const form = new FormData()
    form.append("file", file)
    form.append("type", "media")

    try {
      // Simulate progress (XHR gives real progress, fetch doesn't)
      const ticker = setInterval(() => {
        setUpload(prev => prev.status === "uploading"
          ? { status: "uploading", progress: Math.min(prev.progress + 12, 88) }
          : prev
        )
      }, 180)

      const res = await fetch("/api/messages/upload", { method: "POST", body: form })
      clearInterval(ticker)

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        setUpload({ status: "error", message: err.error || "Upload failed" })
        return
      }

      const data = await res.json()
      const finalUrl = data.url || data.base64
      const detectedType = file.type.startsWith("image/") ? "image"
        : file.type === "application/pdf" ? "document"
        : file.type.startsWith("video/") ? "video"
        : "document"

      setUpload({ status: "done", url: finalUrl, name: file.name, mime: file.type, size: file.size })
      onUrlChange(finalUrl, detectedType)
    } catch (e) {
      setUpload({ status: "error", message: "Network error — please try again" })
    }
  }

  function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return
    uploadFile(files[0])
  }

  const modes: { id: AttachMode; label: string; icon: React.ReactNode }[] = [
    { id: "url",   label: "URL",   icon: <Link2 size={12} /> },
    { id: "image", label: "Image", icon: <ImageIcon size={12} /> },
    { id: "pdf",   label: "PDF",   icon: <FileText size={12} /> },
    { id: "video", label: "Video", icon: <Video size={12} /> },
  ]

  function formatBytes(b: number) {
    if (b < 1024) return `${b} B`
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`
    return `${(b / 1024 / 1024).toFixed(1)} MB`
  }

  return (
    <div className="border border-[#E5E7EB] rounded-[7px] bg-white overflow-hidden">
      {/* Mode tabs */}
      <div className="flex items-center border-b border-[#F3F4F6] px-1 pt-1">
        {modes.map(m => (
          <button
            key={m.id}
            type="button"
            onClick={() => { setMode(m.id); setUpload({ status: "idle" }) }}
            className={`flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium rounded-t-[4px] border-b-2 transition-colors ${
              mode === m.id
                ? "border-[#111827] text-[#111827] bg-[#F3F4F6]"
                : "border-transparent text-[#6B7280] hover:text-[#374151] hover:bg-[#F9FAFB]"
            }`}
          >
            {m.icon}
            {m.label}
          </button>
        ))}

        {/* Clear button */}
        {mediaUrl && (
          <button
            type="button"
            onClick={() => { onClear(); setUrlInput(""); setUpload({ status: "idle" }) }}
            className="ml-auto mr-2 flex items-center gap-1 text-[11px] text-[#9CA3AF] hover:text-red-500 transition-colors"
          >
            <X size={11} /> Remove
          </button>
        )}
      </div>

      {/* Content */}
      <div className="p-3">

        {mode === "url" ? (
          /* URL input */
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Link2 size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
              <input
                type="url"
                value={urlInput}
                onChange={e => {
                  setUrlInput(e.target.value)
                  onUrlChange(e.target.value, mediaType)
                }}
                placeholder="Enter media URL"
                className="w-full pl-7 pr-3 h-8 text-[12.5px] border border-[#E5E7EB] rounded-[5px] outline-none placeholder:text-[#D1D5DB] transition-all"
              />
            </div>
            <select
              value={mediaType}
              onChange={e => onTypeChange(e.target.value)}
              className="h-8 text-[12px] border border-[#E5E7EB] rounded-[5px] px-2 bg-white outline-none shrink-0 w-[90px]"
            >
              <option value="image">Image</option>
              <option value="document">PDF</option>
              <option value="video">Video</option>
            </select>
          </div>
        ) : (
          /* Upload area */
          <div>
            {upload.status === "idle" || upload.status === "error" ? (
              <div
                onDragOver={e => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={e => { e.preventDefault(); setDragOver(false); handleFiles(e.dataTransfer.files) }}
                onClick={() => fileRef.current?.click()}
                className={`flex flex-col items-center justify-center gap-2.5 py-6 border-2 border-dashed rounded-[6px] cursor-pointer transition-colors ${
                  dragOver
                    ? "border-[var(--primary)] bg-[#FFF4F1]"
                    : "border-[#E5E7EB] hover:border-[#D1D5DB] hover:bg-[#FAFAFA]"
                }`}
              >
                <div className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors ${
                  dragOver ? "bg-[var(--primary)]/10" : "bg-[#F3F4F6]"
                }`}>
                  <Upload size={16} className={dragOver ? "text-[var(--primary)]" : "text-[#9CA3AF]"} />
                </div>
                <div className="text-center">
                  <p className="text-[12.5px] font-medium text-[#374151]">
                    {dragOver ? "Drop to upload" : `Upload ${mode === "image" ? "image" : mode === "pdf" ? "PDF" : "video"}`}
                  </p>
                  <p className="text-[11px] text-[#9CA3AF] mt-0.5">
                    {mode === "image" ? "JPG, PNG, GIF, WEBP — max 64 MB" :
                     mode === "pdf" ? "PDF files — max 64 MB" :
                     "MP4, WebM, MOV — max 64 MB"}
                  </p>
                </div>
                <button
                  type="button"
                  className="text-[12px] font-medium text-[var(--primary)] hover:underline"
                  onClick={e => { e.stopPropagation(); fileRef.current?.click() }}
                >
                  Choose file
                </button>

                {upload.status === "error" && (
                  <div className="flex items-center gap-1.5 text-[11.5px] text-red-600 bg-red-50 border border-red-200 rounded-[5px] px-3 py-1.5 mt-1">
                    <AlertCircle size={12} className="shrink-0" />
                    {upload.message}
                  </div>
                )}
              </div>
            ) : upload.status === "uploading" ? (
              /* Upload progress */
              <div className="py-4 px-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[12px] font-medium text-[#374151]">Uploading…</span>
                  <span className="text-[11px] text-[#9CA3AF] tabular-nums">{upload.progress}%</span>
                </div>
                <div className="h-1.5 bg-[#F3F4F6] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[var(--primary)] rounded-full transition-all duration-200"
                    style={{ width: `${upload.progress}%` }}
                  />
                </div>
              </div>
            ) : (
              /* Done */
              <div className="flex items-center gap-3 py-2 px-1">
                <div className="w-9 h-9 rounded-[6px] bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[12.5px] font-semibold text-[#111827] truncate">{upload.name}</p>
                  <p className="text-[11px] text-[#9CA3AF]">{formatBytes(upload.size)} · {upload.mime.split("/").pop()?.toUpperCase()}</p>
                </div>
                <button
                  type="button"
                  onClick={() => { setUpload({ status: "idle" }); onClear() }}
                  className="w-7 h-7 rounded-[4px] flex items-center justify-center text-[#9CA3AF] hover:text-red-500 hover:bg-red-50 transition-colors shrink-0"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            <input
              ref={fileRef}
              type="file"
              accept={acceptFor[mode]}
              className="hidden"
              onChange={e => handleFiles(e.target.files)}
            />
          </div>
        )}
      </div>
    </div>
  )
}



function TemplateDrawer({
  open,
  editingId,
  templateName,
  messageContent,
  mediaUrl,
  mediaType,
  actionLoading,
  confirmDeleteId,
  onClose,
  onNameChange,
  onContentChange,
  onMediaUrlChange,
  onMediaTypeChange,
  onSave,
  onDelete,
  onInsertVariable,
  onWrapSelection,
  textareaRef,
}: {
  open: boolean
  editingId: string | null
  templateName: string
  messageContent: string
  mediaUrl: string
  mediaType: string
  actionLoading: string | null
  confirmDeleteId: string | null
  onClose: () => void
  onNameChange: (v: string) => void
  onContentChange: (v: string) => void
  onMediaUrlChange: (v: string) => void
  onMediaTypeChange: (v: string) => void
  onSave: () => void
  onDelete: () => void
  onInsertVariable: (tag: string) => void
  onWrapSelection: (before: string, after: string) => void
  textareaRef: React.RefObject<HTMLTextAreaElement>
}) {
  const [activeTab, setActiveTab] = useState<"message" | "preview">("message")
  const [showAttach, setShowAttach] = useState(false)

  // Reset tab when opened
  useEffect(() => {
    if (open) {
      setActiveTab("message")
      setShowAttach(!!mediaUrl)
    }
  }, [open, mediaUrl])

  const variables = [
    { label: "First Name",   tag: "first_name" },
    { label: "Company",      tag: "company_name" },
    { label: "City",         tag: "city" },
    { label: "Industry",     tag: "industry" },
    { label: "Phone",        tag: "phone" },
  ]

  const hydratedPreview = useMemo(() => {
    if (!messageContent.trim()) return ""
    return messageContent.replace(/\{\{(\w+)\}\}/g, (match, key) =>
      MOCK_LEAD[key] || match
    )
  }, [messageContent])

  // Detect which variables are used
  const usedVariables = useMemo(() => {
    const matches = [...messageContent.matchAll(/\{\{(\w+)\}\}/g)]
    return [...new Set(matches.map(m => m[1]))]
  }, [messageContent])

  const [mounted, setMounted] = useState(false)
  useEffect(() => {
    setMounted(true)
  }, [])

  // Listen for Escape key to close modal
  useEffect(() => {
    if (!open) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [open, onClose])

  if (!open || !mounted) return null

  return createPortal(
    <>
      {/* Backdrop — darker with blur */}
      <div
        className="fixed inset-0 z-[100] bg-black/55 backdrop-blur-[2px] animate-fade-in"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Slide-over panel */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={editingId ? "Edit template" : "New template"}
        className="fixed inset-y-0 right-0 z-[100] w-full sm:max-w-[650px] bg-white shadow-[-8px_0_32px_rgba(0,0,0,0.15)] flex flex-col h-full overflow-hidden animate-slide-in-right border-l border-[#E5E7EB]"
      >
        {/* Fixed Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E5E7EB] shrink-0 bg-white z-10">
          <div className="flex items-center gap-2">
            <span className="text-[16px] font-bold text-[#111827]">
              {editingId ? "Edit template" : "New template"}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-[6px] text-[#9CA3AF] hover:text-[#374151] hover:bg-[#F3F4F6] transition-colors"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Content Area */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 min-h-0 bg-white">
          {/* Section: Template Name */}
          <div className="space-y-1.5">
            <label htmlFor="tmpl-name" className="text-[12px] font-semibold text-[#4B5563] tracking-wide uppercase">
              Template name
            </label>
            <input
              id="tmpl-name"
              type="text"
              value={templateName}
              onChange={e => onNameChange(e.target.value)}
              placeholder="Enter template name"
              className="w-full px-3 py-2 text-[14px] font-medium text-[#111827] bg-[#FAFAFA] border border-[#E5E7EB] rounded-[6px] outline-none focus:bg-white transition-all placeholder:text-[#9CA3AF]"
            />
          </div>

          {/* Section: Message body (with tabs) */}
          <div className="space-y-3 flex-1 flex flex-col min-h-0">
            {/* Typography Label */}
            <div className="flex items-center justify-between border-b border-[#E5E7EB] shrink-0">
              <div className="flex gap-1 -mb-px">
                {(["message", "preview"] as const).map(tab => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setActiveTab(tab)}
                    className={`px-3.5 py-2 text-[13px] font-medium border-b-2 transition-colors capitalize ${
                      activeTab === tab
                        ? "border-[#111827] text-[#111827]"
                        : "border-transparent text-[#6B7280] hover:text-[#374151]"
                    }`}
                  >
                    {tab === "message" ? "Message" : "Preview"}
                  </button>
                ))}
              </div>
            </div>

            {/* Tabs Content */}
            <div className="flex-1 min-h-0">
              {activeTab === "message" ? (
                /* MESSAGE TAB */
                <div className="space-y-4">
                  {/* Editor Box */}
                  <div className="border border-[#E5E7EB] rounded-[8px] overflow-hidden flex flex-col transition-all">
                    {/* Toolbar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#F3F4F6] bg-[#FAFAFA]">
                      <div className="flex items-center gap-0.5">
                        <ToolbarBtn title="Bold" onClick={() => onWrapSelection("*", "*")}><Bold size={13} /></ToolbarBtn>
                        <ToolbarBtn title="Italic" onClick={() => onWrapSelection("_", "_")}><Italic size={13} /></ToolbarBtn>
                        <ToolbarBtn title="Strikethrough" onClick={() => onWrapSelection("~", "~")}><Strikethrough size={13} /></ToolbarBtn>
                        <div className="w-px h-4 bg-[#E5E7EB] mx-1.5" />
                        <ToolbarBtn title="Bullet list" onClick={() => {
                          const ta = textareaRef.current; if (!ta) return
                          const start = ta.selectionStart
                          const insert = "\n• "
                          const next = ta.value.substring(0, start) + insert + ta.value.substring(start)
                          onContentChange(next)
                          setTimeout(() => { ta.focus(); ta.setSelectionRange(start + insert.length, start + insert.length) }, 0)
                        }}><List size={13} /></ToolbarBtn>
                        <ToolbarBtn title="Numbered list" onClick={() => {
                          const ta = textareaRef.current; if (!ta) return
                          const start = ta.selectionStart
                          const insert = "\n1. "
                          const next = ta.value.substring(0, start) + insert + ta.value.substring(start)
                          onContentChange(next)
                          setTimeout(() => { ta.focus(); ta.setSelectionRange(start + insert.length, start + insert.length) }, 0)
                        }}><ListOrdered size={13} /></ToolbarBtn>
                      </div>

                      {/* Variables list */}
                      <div className="flex flex-wrap gap-1 items-center">
                        <span className="text-[11px] font-semibold text-[#6B7280] mr-1">Insert:</span>
                        {variables.map(({ label, tag }) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => onInsertVariable(tag)}
                            className="inline-flex items-center gap-1 h-6 px-2 rounded-[4px] border border-[#E5E7EB] bg-white text-[11px] font-medium text-[#374151] hover:bg-[#F9FAFB] hover:border-[#D1D5DB] transition-all"
                          >
                            <span className="text-[#9CA3AF] font-mono text-[9px]">{"{}"}</span>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Textarea */}
                    <div className="relative bg-white">
                      <textarea
                        id="template-message"
                        ref={textareaRef}
                        value={messageContent}
                        onChange={e => onContentChange(e.target.value)}
                        placeholder="Enter template message..."
                        className="w-full h-[220px] px-4 py-3 text-[14px] text-[#111827] leading-[1.7] bg-white outline-none resize-none placeholder:text-[#9CA3AF] font-sans"
                      />
                      <span className="absolute bottom-2.5 right-3 text-[10px] text-[#9CA3AF] tabular-nums font-mono pointer-events-none bg-white/80 px-1 rounded">
                        {messageContent.length} characters
                      </span>
                    </div>
                  </div>

                  {/* Variables Detected */}
                  {usedVariables.length > 0 && (
                    <div className="p-3.5 bg-[#FAFAFA] border border-[#E5E7EB] rounded-[6px] animate-fade-in">
                      <p className="text-[10px] font-bold text-[#6B7280] uppercase tracking-wider mb-2">
                        Variables detected
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {usedVariables.map(tag => {
                          const found = MOCK_LEAD[tag]
                          return (
                            <div key={tag} className="flex items-center gap-1 text-[11.5px]">
                              <code className="bg-white border border-[#E5E7EB] text-[#374151] px-1.5 py-0.5 rounded font-mono text-[10.5px]">{`{{${tag}}}`}</code>
                              <span className="text-[#9CA3AF]">&rarr;</span>
                              <span className={`font-semibold ${found ? "text-emerald-700" : "text-amber-600"}`}>
                                {found || "not mapped"}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* PREVIEW TAB */
                <div className="space-y-4">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-[#9CA3AF] font-bold uppercase tracking-wider">Preview Mode</span>
                    <span className="text-[#E5E7EB]">&middot;</span>
                    <span className="text-[11px] text-[#6B7280] font-medium">Replaced with mock lead data</span>
                  </div>

                  {!messageContent.trim() ? (
                    <div className="flex flex-col items-center justify-center py-16 text-center gap-3 bg-[#FAFAFA] border border-dashed border-[#E5E7EB] rounded-lg">
                      <span className="text-[28px]">✏️</span>
                      <p className="text-[13px] font-semibold text-[#6B7280]">No content to preview</p>
                      <p className="text-[12px] text-[#9CA3AF]">Go to the Message tab and write some text.</p>
                    </div>
                  ) : (
                    <div className="bg-white border border-[#E5E7EB] rounded-[8px] shadow-sm overflow-hidden">
                      <div className="px-5 py-5 min-h-[180px]">
                        <WhatsAppPreview text={hydratedPreview} />
                      </div>

                      {mediaUrl && (
                        <div className="px-5 pb-5">
                          <div className="flex items-center gap-2.5 bg-[#F9FAFB] border border-[#E5E7EB] rounded-[6px] px-3.5 py-2.5">
                            {mediaType === "document"
                              ? <FileIcon size={14} className="text-red-400 shrink-0" />
                              : mediaType === "video"
                              ? <Video size={14} className="text-blue-400 shrink-0" />
                              : <ImageIcon size={14} className="text-emerald-500 shrink-0" />}
                            <span className="text-[12px] text-[#374151] truncate font-medium flex-1">{mediaUrl.split("/").pop() || "Attached Media"}</span>
                            <span className="text-[10px] text-[#9CA3AF] font-semibold uppercase">{mediaType}</span>
                          </div>
                        </div>
                      )}

                      <div className="border-t border-[#F3F4F6] px-5 py-3 bg-[#FAFAFA]">
                        <p className="text-[11px] text-[#9CA3AF] leading-relaxed">
                          This simulator shows a close representation of the message structure. Personalization variables will resolve dynamically for each recipient.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Section: Attachment */}
          <div className="space-y-2 pt-2 border-t border-[#F3F4F6]">
            <div className="flex items-center gap-2">
              <Paperclip size={13} className="text-[#6B7280]" />
              <h4 className="text-[12px] font-semibold text-[#4B5563] tracking-wide uppercase">
                Attachment <span className="text-[#9CA3AF] font-normal lowercase">— optional</span>
              </h4>
            </div>
            <MediaAttachment
              mediaUrl={mediaUrl}
              mediaType={mediaType}
              onUrlChange={(url, type) => { onMediaUrlChange(url); onMediaTypeChange(type) }}
              onTypeChange={onMediaTypeChange}
              onClear={() => { onMediaUrlChange(""); onMediaTypeChange("image") }}
            />
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-6 py-4 border-t border-[#E5E7EB] flex items-center justify-between shrink-0 bg-white z-10">
          <div>
            {editingId && (
              <button
                type="button"
                onClick={onDelete}
                disabled={actionLoading === "delete"}
                className="flex items-center gap-1.5 text-[12.5px] font-medium text-[#9CA3AF] hover:text-red-500 transition-colors"
              >
                {actionLoading === "delete"
                  ? <Loader2 size={12} className="animate-spin" />
                  : <Trash2 size={12} />}
                {confirmDeleteId === editingId ? "Confirm delete?" : "Delete template"}
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 text-[13px] font-medium text-[#6B7280] hover:text-[#374151] rounded-[6px] border border-[#E5E7EB] hover:bg-[#F9FAFB] transition-colors"
            >
              Cancel
            </button>
            <Button
              onClick={onSave}
              className="h-9 px-5 text-[13px] font-semibold bg-[#E04B2A] hover:bg-[#c93c1a] text-white"
              disabled={actionLoading === "save" || !templateName.trim() || !messageContent.trim()}
            >
              {actionLoading === "save"
                ? <Loader2 size={13} className="animate-spin mr-1.5" />
                : <Save size={13} className="mr-1.5" />}
              Save template
            </Button>
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}

// ─── Toolbar button helper ────────────────────────────────────────────────────

function ToolbarBtn({ onClick, title, children }: { onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className="h-7 w-7 rounded-[4px] flex items-center justify-center text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#374151] transition-colors"
    >
      {children}
    </button>
  )
}

// ─── Templates Page ───────────────────────────────────────────────────────────

export default function TemplatesPage() {
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState("")

  // Drawer states
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [templateName, setTemplateName] = useState("")
  const [messageContent, setMessageContent] = useState("")
  const [mediaUrl, setMediaUrl] = useState("")
  const [mediaType, setMediaType] = useState("image")
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // ─── Data ──────────────────────────────────────────────────────────────────

  const fetchData = useCallback(async () => {
    try {
      const res = await getTemplates().catch(() => [])
      setTemplates(Array.isArray(res) ? res : (res as any).data || [])
    } catch (err) {
      console.error("Failed to fetch templates:", err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchData() }, [fetchData])

  // ─── Handlers ──────────────────────────────────────────────────────────────

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (confirmDeleteId !== id) { setConfirmDeleteId(id); return }
    setActionLoading(id)
    setConfirmDeleteId(null)
    try {
      await deleteTemplate(id)
      await fetchData()
    } catch (err) {
      console.error("Failed to delete", err)
    } finally {
      setActionLoading(null)
    }
  }

  const openCreate = () => {
    setConfirmDeleteId(null)
    setEditingId(null)
    setTemplateName("")
    setMessageContent("")
    setMediaUrl("")
    setMediaType("image")
    setDrawerOpen(true)
    setTimeout(() => textareaRef.current?.focus(), 150)
  }

  const openEdit = (t: Template) => {
    setConfirmDeleteId(null)
    const { text, mediaUrl: parsedUrl, mediaType: parsedType } = parseTemplateContent(t.content)
    setEditingId(t.id)
    setTemplateName(t.name)
    setMessageContent(text)
    setMediaUrl(parsedUrl || "")
    setMediaType(parsedType || "image")
    setDrawerOpen(true)
    setTimeout(() => textareaRef.current?.focus(), 150)
  }

  const handleSave = async () => {
    if (!templateName.trim() || !messageContent.trim()) return
    setActionLoading("save")
    try {
      const serialized = serializeTemplateContent(messageContent, mediaUrl, mediaType)
      if (editingId) {
        await updateTemplate(editingId, { name: templateName, content: serialized })
      } else {
        await createTemplate({ name: templateName, content: serialized })
      }
      setDrawerOpen(false)
      await fetchData()
    } catch (err) {
      console.error("Failed to save template", err)
    } finally {
      setActionLoading(null)
    }
  }

  const handleDeleteFromDrawer = async () => {
    if (!editingId) return
    if (confirmDeleteId !== editingId) { setConfirmDeleteId(editingId); return }
    setActionLoading("delete")
    setConfirmDeleteId(null)
    try {
      await deleteTemplate(editingId)
      setDrawerOpen(false)
      setEditingId(null)
      await fetchData()
    } catch (err) {
      console.error("Failed to delete template from drawer", err)
    } finally {
      setActionLoading(null)
    }
  }

  const insertVariable = (tag: string) => {
    const ta = textareaRef.current
    if (!ta) return
    const start = ta.selectionStart
    const end = ta.selectionEnd
    const placeholder = `{{${tag}}}`
    const next = ta.value.substring(0, start) + placeholder + ta.value.substring(end)
    setMessageContent(next)
    setTimeout(() => {
      ta.focus()
      const pos = start + placeholder.length
      ta.setSelectionRange(pos, pos)
    }, 0)
  }

  const wrapSelection = (before: string, after: string) => {
    const ta = textareaRef.current
    if (!ta) return
    const start = ta.selectionStart
    const end = ta.selectionEnd
    const selected = ta.value.substring(start, end)
    const wrapped = selected ? `${before}${selected}${after}` : `${before}text${after}`
    const next = ta.value.substring(0, start) + wrapped + ta.value.substring(end)
    setMessageContent(next)
    setTimeout(() => {
      ta.focus()
      ta.setSelectionRange(start + before.length, start + before.length + (selected || "text").length)
    }, 0)
  }

  // ─── Derived values ─────────────────────────────────────────────────────────

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    } catch { return dateStr }
  }

  const filteredTemplates = useMemo(() =>
    templates.filter(t => t.name.toLowerCase().includes(searchQuery.toLowerCase())),
    [templates, searchQuery]
  )

  const parsedTemplates = useMemo(() =>
    filteredTemplates.map(t => {
      const { text, mediaUrl: itemUrl } = parseTemplateContent(t.content)
      return { ...t, parsedText: text, parsedMediaUrl: itemUrl }
    }),
    [filteredTemplates]
  )

  // ─── Skeleton ───────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <div className="page-content-padded space-y-6">
        <div className="flex items-center justify-between">
          <div className="h-7 w-36 bg-[#F3F4F6] rounded-[6px] animate-pulse" />
          <div className="h-9 w-32 bg-[#F3F4F6] rounded-[6px] animate-pulse" />
        </div>
        <div className="h-8 w-52 bg-[#F3F4F6] rounded-[6px] animate-pulse" />
        <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden">
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="flex gap-6 px-4 py-3 border-b border-[#F3F4F6]">
              <div className="h-3 w-48 bg-[#F3F4F6] rounded animate-pulse" />
              <div className="h-3 w-20 bg-[#F3F4F6] rounded animate-pulse" />
              <div className="h-3 w-24 bg-[#F3F4F6] rounded animate-pulse" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="page-content-padded mx-auto space-y-6 animate-fade-in">

      {/* ── Page Header ── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[20px] font-bold text-[var(--foreground)]">Templates</h1>
          <p className="text-[12.5px] text-[#6B7280] mt-0.5">
            Reusable WhatsApp messages for your outreach sequences
          </p>
        </div>
        <Button onClick={openCreate} className="h-9 text-[13px]" id="templates-new-btn">
          <Plus size={14} className="mr-1.5" />
          New template
        </Button>
      </div>

      {/* ── Toolbar ── */}
      <div className="flex items-center gap-3">
        <span className="text-[13px] font-medium text-[#6B7280]">
          {filteredTemplates.length} template{filteredTemplates.length !== 1 ? "s" : ""}
        </span>
        <div className="relative">
          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#9CA3AF]" />
          <Input
            id="templates-search"
            placeholder="Search templates"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="pl-8 h-8 text-[12.5px] w-52 border-[#E5E7EB]"
            aria-label="Search templates"
          />
        </div>
      </div>

      {/* ── List ── */}
      {filteredTemplates.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 gap-5">
          <svg width="80" height="66" viewBox="0 0 80 66" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <rect x="4" y="16" width="72" height="46" rx="4" fill="#EFF6FF" stroke="#BFDBFE" strokeWidth="2"/>
            <path d="M4 20L40 44L76 20" stroke="#BFDBFE" strokeWidth="2" strokeLinejoin="round"/>
            <path d="M4 62L32 40" stroke="#BFDBFE" strokeWidth="1.5"/>
            <path d="M76 62L48 40" stroke="#BFDBFE" strokeWidth="1.5"/>
            <rect x="28" y="4" width="24" height="18" rx="3" fill="#DBEAFE" stroke="#93C5FD" strokeWidth="1.5"/>
            <path d="M33 13h14M33 9h10" stroke="#60A5FA" strokeWidth="1.5" strokeLinecap="round"/>
          </svg>
          <div className="text-center space-y-1.5">
            <h2 className="text-[15px] font-semibold text-[var(--foreground)]">
              {searchQuery ? "No templates match your search" : "No templates yet"}
            </h2>
            <p className="text-[12.5px] text-[#6B7280] max-w-xs leading-relaxed">
              {searchQuery
                ? "Try a different search term."
                : "Create your first message template to reuse across sequences."}
            </p>
          </div>
          {!searchQuery && (
            <Button onClick={openCreate} className="h-9 text-[13px]" id="templates-empty-create">
              <Plus size={13} className="mr-1.5" />
              Create template
            </Button>
          )}
        </div>
      ) : (
        <div className="border border-[#E5E7EB] rounded-[6px] overflow-hidden bg-white">
          <Table>
            <TableHeader>
              <TableRow className="bg-[#FAFAFA] border-b border-[#E5E7EB] hover:bg-[#FAFAFA]">
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5 pl-4">
                  <span className="inline-flex items-center gap-1">Template name <ArrowUpDown size={10} className="opacity-50" /></span>
                </TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">Type</TableHead>
                <TableHead className="text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF] py-2.5">Last updated</TableHead>
                <TableHead className="w-24 pr-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-[#9CA3AF]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {parsedTemplates.map(t => {
                const hasVars  = /\{\{(\w+)\}\}/.test(t.parsedText)
                const hasMedia = !!t.parsedMediaUrl
                const isConfirmingDelete = confirmDeleteId === t.id
                return (
                  <TableRow
                    key={t.id}
                    onClick={() => openEdit(t)}
                    className="group/row border-b border-[#F3F4F6] cursor-pointer hover:bg-[#FAFAFA] transition-colors"
                  >
                    <TableCell className="py-3 pl-4">
                      <p className="text-[13px] font-semibold text-[var(--foreground)] truncate max-w-[280px]">{t.name}</p>
                      <p className="text-[11px] text-[#9CA3AF] mt-0.5 truncate max-w-[280px]">
                        {t.parsedText.substring(0, 60).trim()}{t.parsedText.length > 60 ? "…" : ""}
                      </p>
                    </TableCell>
                    <TableCell className="py-3"><TypeBadge hasVars={hasVars} hasMedia={hasMedia} /></TableCell>
                    <TableCell className="py-3">
                      <span className="text-[12.5px] text-[#6B7280]">{formatDate(t.updatedAt || t.createdAt)}</span>
                    </TableCell>
                    <TableCell className="py-3 pr-4">
                      <div className="flex items-center justify-end gap-1" onClick={e => e.stopPropagation()}>
                        <Button
                          variant="ghost" size="icon"
                          className="opacity-0 group-hover/row:opacity-100 transition-opacity h-7 w-7 text-[#9CA3AF] hover:text-[var(--foreground)] hover:bg-[#F3F4F6]"
                          onClick={() => openEdit(t)} aria-label="Edit"
                        >
                          <Edit2 size={13} />
                        </Button>
                        {isConfirmingDelete ? (
                          <button
                            className="text-[11px] font-medium text-red-500 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50 transition-colors whitespace-nowrap"
                            onClick={e => handleDelete(t.id, e)}
                            disabled={actionLoading === t.id}
                          >
                            {actionLoading === t.id ? <Loader2 size={12} className="animate-spin" /> : "Confirm?"}
                          </button>
                        ) : (
                          <Button
                            variant="ghost" size="icon"
                            className="opacity-0 group-hover/row:opacity-100 transition-opacity h-7 w-7 text-[#9CA3AF] hover:text-red-500 hover:bg-red-50"
                            onClick={e => handleDelete(t.id, e)}
                            disabled={actionLoading === t.id}
                            aria-label="Delete"
                          >
                            <Trash2 size={13} />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
          {filteredTemplates.length > 0 && (
            <p className="text-[11.5px] text-[#9CA3AF] px-4 py-2.5 border-t border-[#F3F4F6]">
              Showing {filteredTemplates.length} of {templates.length} templates
            </p>
          )}
        </div>
      )}

      {/* ── Slide-over Drawer ── */}
      <TemplateDrawer
        open={drawerOpen}
        editingId={editingId}
        templateName={templateName}
        messageContent={messageContent}
        mediaUrl={mediaUrl}
        mediaType={mediaType}
        actionLoading={actionLoading}
        confirmDeleteId={confirmDeleteId}
        onClose={() => setDrawerOpen(false)}
        onNameChange={setTemplateName}
        onContentChange={setMessageContent}
        onMediaUrlChange={setMediaUrl}
        onMediaTypeChange={setMediaType}
        onSave={handleSave}
        onDelete={handleDeleteFromDrawer}
        onInsertVariable={insertVariable}
        onWrapSelection={wrapSelection}
        textareaRef={textareaRef as React.RefObject<HTMLTextAreaElement>}
      />

    </div>
  )
}
