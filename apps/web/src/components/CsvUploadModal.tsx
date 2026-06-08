"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { getClerkSupabaseClient } from "@/utils/supabase/browser-singleton";
import { getClerkUserId } from "@/utils/clerk/token";
import {
  X,
  ChevronLeft,
  UploadCloud,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Trash2,
  Loader2,
  Check,
  Search,
  Sparkles
} from "lucide-react";
import { Button } from "@/components/ui/Button";

interface CsvUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  campaignId: string;
  onSuccess: () => void;
}

const PHONE_REGEX = /^\+[1-9]\d{6,14}$/;

function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/[\s\-\(\)]/g, "");
  if (!cleaned) return "";
  return cleaned.startsWith("+") ? cleaned : "+" + cleaned;
}

export function CsvUploadModal({
  isOpen,
  onClose,
  campaignId,
  onSuccess
}: CsvUploadModalProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [file, setFile] = useState<File | null>(null);
  
  // Parsed CSV content states
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRows, setCsvRows] = useState<string[][]>([]);
  const [mappings, setMappings] = useState<Record<number, string>>({}); // Col Index -> Attribute Name ("phone_number" | "business_name")
  
  // UX states
  const [dragOver, setDragOver] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [headersInFirstRow, setHeadersInFirstRow] = useState(true);
  const [uploadResult, setUploadResult] = useState<{
    inserted: number;
    skipped: number;
    total: number;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reset modal state on open/close changes
  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setFile(null);
      setCsvHeaders([]);
      setCsvRows([]);
      setMappings({});
      setError("");
      setUploadResult(null);
      setHeadersInFirstRow(true);
    }
  }, [isOpen]);

  const handleClose = () => {
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) processFile(selectedFile);
  };

  const processFile = async (selectedFile: File) => {
    if (!selectedFile.name.endsWith(".csv") && !selectedFile.name.endsWith(".txt")) {
      setError("Upload a CSV or TXT file.");
      return;
    }
    setError("");
    setFile(selectedFile);

    try {
      const text = await selectedFile.text();
      // Lightweight CSV parser supporting double quotes and comma/semicolon delimiters
      const delimiter = text.includes(";") ? ";" : ",";
      const rawLines = text.split(/\r?\n/).filter(line => line.trim());
      
      if (rawLines.length === 0) {
        throw new Error("This file is empty.");
      }

      const parsedLines = rawLines.map(line => splitCsvLine(line, delimiter));
      
      const headers = parsedLines[0].map(h => h.trim());
      const rows = parsedLines.slice(1);

      setCsvHeaders(headers);
      setCsvRows(rows);

      // Smart Mapping Inference
      const inferredMappings: Record<number, string> = {};
      headers.forEach((header, index) => {
        const lowerHeader = header.toLowerCase();
        if (lowerHeader.includes("phone") || lowerHeader.includes("mobile") || lowerHeader.includes("number") || lowerHeader === "tel") {
          inferredMappings[index] = "phone_number";
        } else if (lowerHeader.includes("business") || lowerHeader.includes("company") || lowerHeader.includes("name") || lowerHeader === "firm") {
          inferredMappings[index] = "business_name";
        }
      });
      setMappings(inferredMappings);
    } catch (err: any) {
      console.error(err);
      setError(err?.message || "Failed to parse the file.");
      setFile(null);
    }
  };

  const splitCsvLine = (line: string, delimiter: string): string[] => {
    const result: string[] = [];
    let current = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === delimiter && !inQuotes) {
        result.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
    result.push(current);
    return result;
  };

  const handleDeleteFile = () => {
    setFile(null);
    setCsvHeaders([]);
    setCsvRows([]);
    setMappings({});
  };

  // Get mapped column names
  const getMappedColumnFor = (attr: "phone_number" | "business_name") => {
    const key = Object.keys(mappings).find(k => mappings[Number(k)] === attr);
    return key !== undefined ? Number(key) : -1;
  };

  const isPhoneMapped = getMappedColumnFor("phone_number") !== -1;

  const handleNextStep = () => {
    if (step === 1 && file) {
      setStep(2);
    } else if (step === 2 && isPhoneMapped) {
      setStep(3);
    }
  };

  const handlePrevStep = () => {
    if (step === 2) setStep(1);
    if (step === 3) setStep(2);
  };

  const handleStartImport = async () => {
    setLoading(true);
    setError("");
    try {
      const userId = await getClerkUserId();
      if (!userId) return;

      const supabase = await getClerkSupabaseClient();
      const phoneColIdx = getMappedColumnFor("phone_number");
      const nameColIdx = getMappedColumnFor("business_name");

      if (phoneColIdx === -1) {
        throw new Error("Phone Number mapping is required.");
      }

      const validLeads: { phone: string; name: string | null }[] = [];
      let skippedCount = 0;
      const seenPhones = new Set<string>();

      csvRows.forEach(row => {
        const rawPhone = row[phoneColIdx] || "";
        const rawName = nameColIdx !== -1 ? row[nameColIdx] || "" : "";
        const normalized = normalizePhone(rawPhone.trim());

        if (PHONE_REGEX.test(normalized)) {
          if (!seenPhones.has(normalized)) {
            seenPhones.add(normalized);
            validLeads.push({ phone: normalized, name: rawName.trim() || null });
          } else {
            skippedCount++; // skip intra-file duplicates
          }
        } else {
          skippedCount++; // invalid phone format
        }
      });

      if (validLeads.length === 0) {
        throw new Error("No valid phone numbers found in this file.");
      }

      // Fetch existing phone numbers in this campaign to filter duplicates
      const { data: existingLeads, error: leadsErr } = await supabase
        .from("leads")
        .select("phone_number")
        .eq("campaign_id", campaignId);

      if (leadsErr) throw leadsErr;
      const existingSet = new Set((existingLeads || []).map((l: any) => l.phone_number));

      // Filter out duplicate numbers
      const finalLeadsToInsert = validLeads.filter(l => {
        if (existingSet.has(l.phone)) {
          skippedCount++;
          return false;
        }
        return true;
      });

      if (finalLeadsToInsert.length > 0) {
        const { error: insertErr } = await supabase
          .from("leads")
          .insert(
            finalLeadsToInsert.map(l => ({
              campaign_id: campaignId,
              owner_id: userId,
              business_name: l.name,
              phone_number: l.phone,
              status: "pending"
            }))
          );

        if (insertErr) throw insertErr;
      }

      setUploadResult({
        inserted: finalLeadsToInsert.length,
        skipped: skippedCount,
        total: csvRows.length
      });
      setStep(4);
      onSuccess();
    } catch (err: any) {
      console.error(err);
      setError(err?.message || "Import failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleMappingChange = (colIndex: number, value: string) => {
    setMappings(prev => {
      const next = { ...prev };
      if (!value) {
        delete next[colIndex];
      } else {
        // Clear previous mappings of this attribute to ensure uniqueness
        Object.keys(next).forEach(k => {
          if (next[Number(k)] === value) {
            delete next[Number(k)];
          }
        });
        next[colIndex] = value;
      }
      return next;
    });
  };

  // Generate previews of a column
  const getColPreview = (colIndex: number) => {
    return csvRows
      .slice(0, 3)
      .map(row => row[colIndex] || "N/A")
      .join(" • ");
  };

  const mappedCount = Object.keys(mappings).length;

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px] animate-fade-in">
      <div className="absolute inset-0" onClick={handleClose} />

      <div className="relative bg-white border border-gray-200 rounded-[8px] shadow-2xl w-full max-w-3xl overflow-hidden z-10 flex flex-col max-h-[85vh] animate-slide-in">
        {/* Header Steps Row */}
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4 shrink-0 bg-white">
          {/* Left Area (Back button) */}
          <div className="flex-1 flex items-center justify-start">
            {step > 1 && step < 4 && (
              <button
                onClick={handlePrevStep}
                className="text-gray-400 hover:text-gray-700 rounded-full p-1 hover:bg-gray-50 transition-colors flex items-center justify-center"
                title="Go back"
              >
                <ChevronLeft size={18} />
              </button>
            )}
          </div>

          {/* Centered Steps Area */}
          <div className="flex-initial flex items-center justify-center">
            {step < 4 ? (
              <div className="flex items-center gap-6">
                {[
                  { step: 1, label: "Upload file" },
                  { step: 2, label: "Map columns" },
                  { step: 3, label: "Configure" }
                ].map(s => {
                  const isActive = step === s.step;
                  const isDone = step > s.step;
                  return (
                    <div key={s.step} className="flex items-center gap-2 text-xs font-semibold select-none">
                      {isDone ? (
                        <span className="w-5 h-5 rounded-full bg-blue-50 border border-blue-200 text-blue-600 flex items-center justify-center font-bold text-[10px]">
                          ✓
                        </span>
                      ) : (
                        <span
                          className={`w-5 h-5 rounded-full flex items-center justify-center font-bold text-[10px] ${
                            isActive ? "bg-[var(--primary)] text-white" : "bg-gray-100 text-gray-500"
                          }`}
                        >
                          {s.step}
                        </span>
                      )}
                      <span className={isActive ? "text-gray-900 font-bold" : "text-gray-400 font-medium"}>
                        {s.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <span className="text-[14px] font-bold text-gray-900">Import Recipients</span>
            )}
          </div>

          {/* Right Area (Next / Start Import & Close buttons) */}
          <div className="flex-1 flex items-center justify-end gap-3">
            {step < 3 && step < 4 && (
              <Button
                onClick={handleNextStep}
                disabled={(step === 1 && !file) || (step === 2 && !isPhoneMapped)}
                className={`h-7 px-4 text-xs font-semibold text-white bg-[#E04B2A] hover:bg-[#c93c1a] disabled:opacity-50 disabled:bg-gray-200 disabled:text-gray-400`}
              >
                Next
              </Button>
            )}
            {step === 3 && (
              <Button
                onClick={handleStartImport}
                disabled={loading}
                className="h-7 px-4 text-xs font-semibold text-white bg-[#E04B2A] hover:bg-[#c93c1a]"
              >
                {loading ? <Loader2 size={12} className="animate-spin" /> : "Start import"}
              </Button>
            )}
            <button
              onClick={handleClose}
              className="text-gray-400 hover:text-gray-600 rounded-full transition-colors ml-1 p-1 hover:bg-gray-50 flex items-center justify-center"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 min-h-0 bg-white">
          {error && (
            <div className="mb-4 flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 animate-fade-in">
              <AlertTriangle size={15} className="shrink-0 mt-0.5" />
              <p className="leading-normal">{error}</p>
            </div>
          )}

          {/* ── STEP 1: UPLOAD FILE ── */}
          {step === 1 && (
            <div className="space-y-6">
              {!file ? (
                /* Drag/Drop area */
                <button
                  type="button"
                  className={`w-full border border-dashed border-gray-300 rounded-[6px] p-12 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
                    dragOver ? "border-blue-500 bg-blue-50/10" : "bg-white hover:border-gray-400"
                  }`}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={e => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={e => {
                    e.preventDefault();
                    setDragOver(false);
                    const droppedFile = e.dataTransfer.files[0];
                    if (droppedFile) processFile(droppedFile);
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".csv,.txt"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                  <div className="w-12 h-12 rounded-full bg-blue-50 flex items-center justify-center mb-4">
                    <UploadCloud size={20} className="text-blue-500" />
                  </div>
                  <p className="text-sm font-semibold text-gray-900">Drag your lead file here</p>
                  <p className="text-xs text-gray-400 mt-1">Supported formats: CSV or TXT</p>
                  <Button variant="outline" className="h-8 text-xs font-semibold px-4 mt-4 pointer-events-none">
                    Choose a file
                  </Button>
                </button>
              ) : (
                /* File Selected Card */
                <div className="border border-gray-200 rounded-lg p-6 bg-white max-w-md mx-auto animate-fade-in">
                  <div className="flex items-center justify-between pb-4 border-b border-gray-100">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-500">
                        <Check className="h-4 w-4" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-gray-900 truncate max-w-[200px]">{file.name}</p>
                        <p className="text-[10px] text-gray-400 font-mono mt-0.5">
                          {new Intl.NumberFormat().format(Math.round(file.size / 1024))} KB
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={handleDeleteFile}
                      className="text-gray-400 hover:text-red-500 rounded p-1.5 transition-colors"
                      title="Remove file"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-4 pt-4 text-center">
                    <div>
                      <p className="text-2xl font-bold text-gray-900 font-mono">
                        {csvHeaders.length}
                      </p>
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mt-0.5">
                        Columns
                      </p>
                    </div>
                    <div className="border-l border-gray-100">
                      <p className="text-2xl font-bold text-gray-900 font-mono">
                        {csvRows.length}
                      </p>
                      <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider mt-0.5">
                        Rows
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Bottom informational banner */}
              <div className="flex items-start gap-3 p-4 bg-blue-50 border border-blue-100 rounded-lg">
                <FileText size={15} className="text-blue-500 shrink-0 mt-0.5" />
                <p className="text-[11.5px] text-blue-800 leading-relaxed font-medium">
                  Your file must use commas or semicolons as column delimiters, and rows must contain at least a phone number column.
                </p>
              </div>
            </div>
          )}

          {/* ── STEP 2: MAP COLUMNS ── */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Unmapped Warning Banner */}
              {!isPhoneMapped && (
                <div className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-100 rounded-lg animate-fade-in">
                  <AlertTriangle size={15} className="text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-[11.5px] font-bold text-amber-800">Some required attributes aren't mapped.</p>
                    <p className="text-[11px] text-amber-700 mt-0.5">Map the following attribute to one of your columns: Phone Number.</p>
                  </div>
                </div>
              )}

              {/* Headers Toggle */}
              <div className="flex justify-between items-center bg-gray-50/50 p-3.5 rounded-lg border border-gray-100 shrink-0">
                <span className="text-xs font-semibold text-gray-700">Headers in first row</span>
                <button
                  type="button"
                  onClick={() => setHeadersInFirstRow(!headersInFirstRow)}
                  className={`w-9 h-5 rounded-full transition-colors relative focus:outline-none ${
                    headersInFirstRow ? "bg-blue-600" : "bg-gray-200"
                  }`}
                >
                  <span
                    className={`w-3.5 h-3.5 rounded-full bg-white absolute top-0.5 transition-all shadow-sm ${
                      headersInFirstRow ? "right-1" : "left-1"
                    }`}
                  />
                </button>
              </div>

              {/* Columns Table */}
              <div className="border border-gray-200 rounded-lg overflow-hidden shrink-0 shadow-sm bg-white">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-gray-50/75 border-b border-gray-200 text-[10.5px] font-bold uppercase tracking-wider text-gray-400">
                    <tr>
                      <th className="py-3 px-4">Columns in your file</th>
                      <th className="py-3 px-3 w-60">Attributes</th>
                      <th className="py-3 px-3">Data preview</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 bg-white">
                    {csvHeaders.map((header, index) => {
                      const activeMapping = mappings[index] || "";
                      return (
                        <tr key={index} className="hover:bg-gray-50/10 transition-colors">
                          <td className="py-3.5 px-4 font-bold text-gray-900">{header}</td>
                          <td className="py-3.5 px-3">
                            <div className="relative">
                              {activeMapping && (
                                <Check size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-blue-600 pointer-events-none" />
                              )}
                              <select
                                value={activeMapping}
                                onChange={e => handleMappingChange(index, e.target.value)}
                                className={`w-full h-8 border rounded-md text-[11.5px] outline-none focus:ring-1 focus:ring-blue-500 transition-all cursor-pointer ${
                                  activeMapping
                                    ? "border-blue-300 bg-blue-50/20 text-blue-700 font-semibold pl-8 pr-2"
                                    : "border-gray-200 bg-white text-gray-500 pl-3 pr-2"
                                }`}
                              >
                                <option value="">Choose field</option>
                                <option value="phone_number">Phone Number</option>
                                <option value="business_name">Business / Contact Name</option>
                              </select>
                            </div>
                          </td>
                          <td className="py-3.5 px-3 text-[11px] text-gray-500 font-medium truncate max-w-[250px]" title={getColPreview(index)}>
                            {getColPreview(index)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Toolbar Footer Mapped Count */}
              <p className="text-[11.5px] font-semibold text-gray-500 text-right">
                {mappedCount} of {csvHeaders.length} columns mapped
              </p>
            </div>
          )}

          {/* ── STEP 3: CONFIGURE ── */}
          {step === 3 && (
            <div className="space-y-6 max-w-md mx-auto">
              {/* Options & Enrichment */}
              <div className="space-y-4">
                <div className="text-xs font-bold text-gray-500 uppercase tracking-wider">Enrichment</div>
                
                {/* Free auto-enrichment card */}
                <div className="border border-gray-200 rounded-lg p-4 bg-white flex items-start gap-4">
                  <div className="w-8 h-8 rounded-full bg-blue-50 flex items-center justify-center text-blue-500 shrink-0">
                    <Sparkles size={15} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-xs font-bold text-gray-900">Business details are added automatically</p>
                      <span className="text-[9px] font-bold uppercase tracking-wider text-blue-600 bg-blue-50 border border-blue-100 rounded px-1.5 py-0.2">Free</span>
                    </div>
                    <p className="text-[10.5px] text-gray-400 mt-1 leading-normal">
                      Every valid contact is automatically matched with available database variables like company name.
                    </p>
                  </div>
                </div>

                <div className="text-xs font-bold text-gray-500 uppercase tracking-wider pt-2">Options</div>
                {/* Specific list add */}
                <div className="border border-gray-200 rounded-lg p-4 bg-white flex items-start gap-3">
                  <input type="checkbox" defaultChecked className="rounded border-gray-300 accent-black mt-0.5 cursor-pointer h-3.5 w-3.5" />
                  <div>
                      <p className="text-xs font-semibold text-gray-900">Add leads directly to this sequence</p>
                      <p className="text-[10.5px] text-gray-400 mt-0.5">Leads are enrolled as pending and ready for outreach.</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── STEP 4: SUCCESS / RESULT STATE ── */}
          {step === 4 && uploadResult && (
            <div className="space-y-6 py-6 text-center max-w-sm mx-auto">
              <div className="flex flex-col items-center">
                <div className="w-12 h-12 rounded-full bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-500 mb-3">
                  <CheckCircle2 size={24} />
                </div>
                <p className="text-base font-bold text-gray-900">Import Complete</p>
              </div>

              <div className="grid grid-cols-3 gap-3 bg-gray-50 p-4 rounded-xl border border-gray-100">
                <div className="text-center">
                  <p className="text-2xl font-bold text-emerald-600 font-mono">
                    {new Intl.NumberFormat().format(uploadResult.inserted)}
                  </p>
                  <p className="text-[10px] font-semibold text-emerald-600 uppercase tracking-wider mt-0.5">
                    Added
                  </p>
                </div>
                <div className="text-center border-l border-gray-200">
                  <p className="text-2xl font-bold text-amber-500 font-mono">
                    {new Intl.NumberFormat().format(uploadResult.skipped)}
                  </p>
                  <p className="text-[10px] font-semibold text-amber-500 uppercase tracking-wider mt-0.5">
                    Skipped
                  </p>
                </div>
                <div className="text-center border-l border-gray-200">
                  <p className="text-2xl font-bold text-gray-500 font-mono">
                    {new Intl.NumberFormat().format(uploadResult.total)}
                  </p>
                  <p className="text-[10px] font-semibold text-gray-500 uppercase tracking-wider mt-0.5">
                    Total Rows
                  </p>
                </div>
              </div>

              <p className="text-xs text-gray-500 leading-relaxed font-medium">
                Successfully processed and imported the CSV document. Duplicate numbers and empty rows were filtered out automatically.
              </p>

              <Button onClick={handleClose} className="w-full h-10 bg-[#E04B2A] hover:bg-[#c93c1a] text-white font-semibold">
                Close
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
