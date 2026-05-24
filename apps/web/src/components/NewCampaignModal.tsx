"use client"

import { useState, useRef, useEffect } from "react"
import { useRouter } from "next/navigation"
import { createCampaign } from "@/lib/api"
import { Loader2, Megaphone, Shield } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/Dialog"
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
        maxDelay: 180 
      })
      onClose()
      router.push(`/campaigns/${res.data.id}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create campaign")
      firstInputRef.current?.focus()
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent onClose={onClose}>
        <DialogHeader>
          <DialogTitle>New Campaign</DialogTitle>
          <DialogDescription>
            Give your new outreach campaign a name. You can configure the message and safety settings on the next screen.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5" id="new-campaign-form">
          {error && (
            <div
              className="flex items-center gap-2 p-3 bg-red-500/10 border border-red-500/20 rounded-lg text-sm text-red-500"
              aria-live="polite"
              role="alert"
            >
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="new-campaign-name" className="text-sm font-medium text-[var(--foreground)]">
              Campaign Name <span className="text-red-500" aria-hidden="true">*</span>
            </label>
            <Input
              id="new-campaign-name"
              name="campaign-name"
              ref={firstInputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoComplete="off"
              placeholder="e.g., Q3 Dental Outreach"
            />
          </div>
        </form>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" form="new-campaign-form" disabled={submitting || !name.trim()}>
            {submitting ? <Loader2 size={14} className="mr-1.5 animate-spin" aria-hidden="true" /> : null}
            {submitting ? "Creating…" : "Create Campaign"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
