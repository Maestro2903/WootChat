"use client"

import { useEffect, useState } from "react"
import { getTemplates, createTemplate, updateTemplate, deleteTemplate, type Template } from "@/lib/api"
import { Trash2, Edit2, Loader2, Plus, Search, FileText } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table"

export default function TemplatesPage() {
  const [templates, setTemplates] = useState<Template[]>([])
  const [loading, setLoading] = useState(true)
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  
  const [searchQuery, setSearchQuery] = useState("")
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState("")
  const [editContent, setEditContent] = useState("")
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  // New template state
  const [isCreating, setIsCreating] = useState(false)
  const [newName, setNewName] = useState("")
  const [newContent, setNewContent] = useState("")
  const [creatingLoading, setCreatingLoading] = useState(false)

  const fetchData = async () => {
    try {
      const res = await getTemplates().catch(() => [])
      // If it's wrapped in {success, data}, we need to handle that, but api.ts says fetchAPI<Template[]>
      setTemplates(Array.isArray(res) ? res : (res as any).data || [])
    } catch (err) {
      console.error("Failed to fetch templates:", err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [])

  const handleDelete = async (id: string) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id)
      return
    }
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

  const handleSaveEdit = async (id: string) => {
    if (!editName.trim() || !editContent.trim()) {
      setEditingId(null)
      return
    }
    setActionLoading(`edit-${id}`)
    try {
      await updateTemplate(id, { name: editName, content: editContent })
      await fetchData()
    } catch (err) {
      console.error("Failed to update", err)
    } finally {
      setEditingId(null)
      setActionLoading(null)
    }
  }

  const handleCreate = async () => {
    if (!newName.trim() || !newContent.trim()) return
    setCreatingLoading(true)
    try {
      await createTemplate({ name: newName, content: newContent })
      setNewName("")
      setNewContent("")
      setIsCreating(false)
      await fetchData()
    } catch (err) {
      console.error("Failed to create", err)
    } finally {
      setCreatingLoading(false)
    }
  }

  const filteredTemplates = templates.filter((t) =>
    t.name.toLowerCase().includes(searchQuery.toLowerCase())
  )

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
    <div className="space-y-6 animate-fade-in w-full">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)]">Message Templates</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">
            {templates.length} {templates.length === 1 ? "template" : "templates"} · Reusable messaging snippets
          </p>
        </div>
        <Button onClick={() => setIsCreating(true)}>
          <Plus size={16} className="mr-1.5" aria-hidden="true" />
          New Template
        </Button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
        <div className="relative w-full sm:w-72">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <Input
            placeholder="Search templates..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>
      </div>

      {isCreating && (
        <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-6 shadow-sm animate-fade-in">
          <h2 className="text-lg font-semibold mb-4">Create New Template</h2>
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-1.5 block">Template Name</label>
              <Input value={newName} onChange={e => setNewName(e.target.value)} placeholder="e.g. Initial Outreach v1" />
            </div>
            <div>
              <label className="text-sm font-medium mb-1.5 block">Message Content</label>
              <textarea 
                className="w-full h-32 p-3 text-sm font-mono bg-[var(--background)] border border-[var(--border)] rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] resize-y"
                value={newContent}
                onChange={e => setNewContent(e.target.value)}
                placeholder="Hi {{business_name}}..."
              />
            </div>
            <div className="flex gap-2 justify-end pt-2">
              <Button variant="outline" onClick={() => setIsCreating(false)}>Cancel</Button>
              <Button onClick={handleCreate} disabled={creatingLoading || !newName.trim() || !newContent.trim()}>
                {creatingLoading && <Loader2 size={14} className="mr-1.5 animate-spin" />}
                Save Template
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-[var(--card)] rounded-[20px] overflow-hidden shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-1/3">Template Name</TableHead>
              <TableHead className="w-1/2">Content Preview</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredTemplates.length === 0 ? (
              <TableRow>
                <TableCell colSpan={3} className="text-center py-16">
                  <div className="flex flex-col items-center gap-3">
                    <FileText size={36} className="text-[var(--border)]" />
                    <div>
                      <p className="text-sm font-medium text-[var(--foreground)]">No templates found</p>
                      <p className="text-xs text-[var(--muted-foreground)] mt-1">Create your first template to reuse messages across campaigns.</p>
                    </div>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              filteredTemplates.map((template) => {
                const isRenaming = editingId === template.id
                const isConfirmingDelete = confirmDeleteId === template.id

                return (
                  <TableRow key={template.id}>
                    <TableCell className="align-top pt-4">
                      {isRenaming ? (
                        <div className="space-y-3">
                          <Input
                            className="h-8 text-sm font-medium w-full max-w-[200px]"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                          />
                        </div>
                      ) : (
                        <span className="font-medium text-[var(--foreground)]">{template.name}</span>
                      )}
                    </TableCell>
                    <TableCell className="align-top pt-4">
                      {isRenaming ? (
                        <textarea 
                          className="w-full h-32 p-2 text-sm font-mono bg-[var(--background)] border border-[var(--border)] rounded-md outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] resize-y"
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                        />
                      ) : (
                        <div className="font-mono text-xs text-[var(--muted-foreground)] whitespace-pre-wrap line-clamp-3">
                          {template.content}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right align-top pt-4">
                      {isRenaming ? (
                        <div className="flex items-center justify-end gap-2">
                          <Button size="sm" variant="outline" onClick={() => setEditingId(null)}>Cancel</Button>
                          <Button size="sm" onClick={() => handleSaveEdit(template.id)} disabled={actionLoading === `edit-${template.id}`}>
                            {actionLoading === `edit-${template.id}` ? <Loader2 size={14} className="animate-spin" /> : "Save"}
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="text-[var(--muted-foreground)] hover:text-[var(--foreground)]"
                            onClick={() => {
                              setEditingId(template.id)
                              setEditName(template.name)
                              setEditContent(template.content)
                            }}
                          >
                            <Edit2 size={14} />
                          </Button>
                          {isConfirmingDelete ? (
                            <button
                              className="text-xs font-medium text-red-500 hover:text-[#b91c1c] px-2 py-1 rounded hover:bg-red-500/10 transition-colors whitespace-nowrap"
                              onClick={() => handleDelete(template.id)}
                              disabled={actionLoading === template.id}
                            >
                              {actionLoading === template.id ? <Loader2 size={12} className="animate-spin" /> : "Confirm?"}
                            </button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="text-[var(--muted-foreground)] hover:text-red-500 hover:bg-red-500/10"
                              disabled={actionLoading === template.id}
                              onClick={() => handleDelete(template.id)}
                            >
                              <Trash2 size={14} />
                            </Button>
                          )}
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  )
}
