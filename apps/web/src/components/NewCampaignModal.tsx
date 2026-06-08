"use client"

import { useState, useRef, useEffect } from "react"
import { useRouter } from "next/navigation"
import { createCampaign } from "@/lib/api"
import { Loader2 } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  FormField,
} from "@/components/ui/Dialog"
import { Button } from "@/components/ui/Button"
import { Input } from "@/components/ui/Input"

export function NewCampaignModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const router = useRouter()
  const [name, setName] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const firstInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (isOpen) {
      setName("")
      setError("")
      setTimeout(() => firstInputRef.current?.focus(), 50)
    }
  }, [isOpen])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      firstInputRef.current?.focus()
      return
    }
    setSubmitting(true)
    setError("")
    try {
      const res = await createCampaign({
        name,
        messageTemplate: "Hey {{business_name}},\n\n",
        dailyLimit: 30,
        minDelay: 45,
        maxDelay: 180,
      })
      onClose()
      router.push(`/campaigns/${res.data.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create sequence")
      firstInputRef.current?.focus()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose} size="sm">
      <DialogContent onClose={onClose}>
        <DialogHeader>
          <DialogTitle>New Sequence</DialogTitle>
          <DialogDescription>
            Create a new WhatsApp outreach sequence.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} id="new-campaign-form" className="px-6 pb-0 space-y-5">
          {error && (
            <div
              className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-[13px] text-red-600"
              aria-live="polite"
              role="alert"
            >
              {error}
            </div>
          )}

          <FormField label="Sequence Name" required>
            <Input
              id="new-campaign-name"
              name="campaign-name"
              ref={firstInputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoComplete="off"
              placeholder="e.g. Summer Outreach 2025"
            />
          </FormField>
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="new-campaign-form"
            disabled={submitting || !name.trim()}
          >
            {submitting ? (
              <><Loader2 size={14} className="mr-1.5 animate-spin" aria-hidden="true" />Creating…</>
            ) : (
              "Create Sequence"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
