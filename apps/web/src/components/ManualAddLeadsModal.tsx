"use client";

import { useState, useEffect } from "react";
import { getClerkSupabaseClient } from "@/utils/supabase/browser-singleton";
import { getClerkUserId } from "@/utils/clerk/token";
import {
  X,
  Loader2,
  ChevronLeft,
  CheckCircle2,
  AlertCircle
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface ManualAddLeadsModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaignId: string;
  onBack?: () => void;
  onSuccess: () => void;
}

const PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/[\s\-\(\)]/g, "");
  if (!cleaned) return "";
  return cleaned.startsWith("+") ? cleaned : "+" + cleaned;
}

export function ManualAddLeadsModal({
  isOpen,
  onClose,
  campaignId,
  onBack,
  onSuccess
}: ManualAddLeadsModalProps) {
  const [bulkText, setBulkText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    inserted: number;
    skipped: number;
    total: number;
  } | null>(null);

  // Reset modal state on open/close
  useEffect(() => {
    if (isOpen) {
      setBulkText("");
      setError("");
      setResult(null);
      setSaving(false);
    }
  }, [isOpen]);

  const handleSubmit = async () => {
    if (!bulkText.trim()) {
      setError("Add at least one phone number.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const userId = await getClerkUserId();
      if (!userId) return;

      const supabase = await getClerkSupabaseClient();

      // Split lines/commas
      const entries = bulkText
        .split(/[\r\n,]+/)
        .map(e => e.trim())
        .filter(Boolean);

      const parsedLeads: { phone: string; name: string | null }[] = [];
      let skippedCount = 0;

      for (const entry of entries) {
        // Line can be just "+12345..." or support "Name: +12345..." etc.
        const normalized = normalizePhone(entry);
        if (PHONE_REGEX.test(normalized)) {
          parsedLeads.push({ phone: normalized, name: null });
        } else {
          skippedCount++; // Invalid number format
        }
      }

      if (parsedLeads.length === 0) {
        setError("No valid phone numbers found. Use country codes such as +919840112233.");
        setSaving(false);
        return;
      }

      // Fetch existing phone numbers in this campaign to filter duplicates
      const { data: existingLeads } = await supabase
        .from("leads")
        .select("phone_number")
        .eq("campaign_id", campaignId);

      const existingPhonesSet = new Set((existingLeads || []).map((l: any) => l.phone_number));

      // Filter out duplicates
      const uniqueLeadsToInsert = parsedLeads.filter(p => {
        if (existingPhonesSet.has(p.phone)) {
          skippedCount++;
          return false;
        }
        return true;
      });

      if (uniqueLeadsToInsert.length === 0) {
        setResult({ inserted: 0, skipped: skippedCount, total: entries.length });
        onSuccess();
        setSaving(false);
        return;
      }

      // Bulk insert
      const leadsToInsert = uniqueLeadsToInsert.map(p => ({
        campaign_id: campaignId,
        owner_id: userId,
        business_name: p.name || null,
        phone_number: p.phone,
        status: "pending"
      }));

      const { error: insertErr } = await supabase
        .from("leads")
        .insert(leadsToInsert);

      if (insertErr) throw insertErr;

      setResult({
        inserted: leadsToInsert.length,
        skipped: skippedCount,
        total: entries.length
      });
      onSuccess();
    } catch (err: any) {
      console.error("Error bulk adding leads:", err);
      setError(err?.message || "Failed to add leads.");
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px] animate-fade-in">
      <div className="absolute inset-0" onClick={onClose} />

      <div className="relative bg-white border border-gray-200 rounded-[8px] shadow-2xl w-full max-w-xl overflow-hidden z-10 flex flex-col max-h-[85vh] animate-slide-in">
        {/* Header */}
        <div className="flex items-center px-6 py-5 border-b border-gray-100 shrink-0 relative">
          {onBack && !result && (
            <button
              onClick={onBack}
              className="text-gray-400 hover:text-gray-600 rounded-full transition-colors flex items-center gap-1 absolute left-6"
              title="Go back"
            >
              <ChevronLeft size={16} />
            </button>
          )}
          
          <h2 className="text-[15px] font-bold text-gray-900 mx-auto text-center">
            {result ? "Leads Added" : "Add Leads Manually"}
          </h2>

          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 rounded-full transition-colors absolute right-6"
          >
            <X size={16} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 min-h-0">
          {result ? (
            /* ── Success/Result State ── */
            <div className="space-y-5 py-4 text-center">
              <div className="flex flex-col items-center">
                <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-500 mb-3">
                  <CheckCircle2 size={24} />
                </div>
                <p className="text-[15px] font-bold text-gray-900">Leads added</p>
              </div>

              <div className="grid grid-cols-2 gap-3 bg-gray-50 p-4 rounded-lg border border-gray-100 max-w-xs mx-auto">
                <div className="text-center">
                  <span className="text-xl font-bold text-emerald-600 font-mono">{result.inserted}</span>
                  <span className="block text-[10px] text-gray-500 font-semibold uppercase tracking-wider mt-0.5">Added</span>
                </div>
                <div className="text-center border-l border-gray-200">
                  <span className="text-xl font-bold text-gray-500 font-mono">{result.skipped}</span>
                  <span className="block text-[10px] text-gray-500 font-semibold uppercase tracking-wider mt-0.5">Skipped</span>
                </div>
              </div>

              <p className="text-[11.5px] text-gray-500 max-w-xs mx-auto leading-relaxed">
                {result.inserted > 0 
                  ? "Manual entries were added to this sequence." 
                  : "No new leads were added. Entries were duplicates or invalid."}
              </p>

              <Button onClick={onClose} className="w-full h-10 mt-2 bg-[#E04B2A] hover:bg-[#c93c1a] text-white font-semibold">
                Close
              </Button>
            </div>
          ) : (
            /* ── Active Textarea State ── */
            <div className="space-y-4">
              {error && (
                <div className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 animate-fade-in">
                  <AlertCircle size={14} className="shrink-0 mt-0.5" />
                  <p className="leading-normal">{error}</p>
                </div>
              )}

              <div className="space-y-2">
                <label className="text-xs font-semibold text-gray-800">
                  Phone Numbers <span className="text-gray-400 font-normal">(comma-separated or one per line)</span>
                </label>
                <textarea
                  value={bulkText}
                  onChange={e => { setBulkText(e.target.value); setError(""); }}
                  placeholder="Enter phone numbers (one per line)"
                  className="w-full h-44 p-3 text-xs font-mono bg-white border border-gray-300 rounded-md outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15 shadow-2xs resize-y"
                  autoFocus
                />
              </div>
            </div>
          )}
        </div>

        {/* Action Footer */}
        {!result && (
          <div className="flex justify-end px-6 py-4 bg-white border-t border-gray-100 shrink-0">
            <Button
              variant="default"
              className="h-9 px-6 text-xs font-semibold text-white bg-[#E04B2A] hover:bg-[#c93c1a]"
              onClick={handleSubmit}
              disabled={saving || !bulkText.trim()}
            >
              {saving ? (
                <>
                  <Loader2 size={13} className="animate-spin mr-1.5" />
                  Adding...
                </>
              ) : (
                "Add Leads"
              )}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
