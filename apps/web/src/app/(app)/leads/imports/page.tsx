"use client";

import { useEffect, useState, useCallback } from "react";
import * as XLSX from "xlsx";
import {
  Loader2, UploadCloud, FileSpreadsheet, CheckCircle, AlertTriangle,
  ArrowRight, Database, Tag, ListPlus, RefreshCw, ChevronRight,
  Sparkles, Calendar, X, Building2, FolderPlus, FolderOpen,
  Users, Zap, Eye, CheckCheck, ArrowLeft, Plus, Shield,
  Phone, Mail, Globe, Star, BarChart3, Info, Trash2
} from "lucide-react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/Table";
import { Button } from "@/components/ui/Button";
import {
  getImportHistory, getImportWizardMetadata, stageImport,
  getFolders, createFolder,
  enrichImport, validateImport,
  processPeopleImport, processCompaniesImport,
  deleteImportRecord, clearAllImportHistory,
  type ImportRecord,
} from "@/lib/api";

/* ─────────────────────────────────────────────────────────────────
   Types
   ───────────────────────────────────────────────────────────────── */
interface Campaign { id: string; name: string; }
interface CustomList { id: string; name: string; }
interface Folder { id: string; name: string; }

interface ValidationResult {
  total: number;
  valid: number;
  duplicates: number;
  missingPhone: number;
  invalidFormat: number;
}

interface EnrichmentCounts {
  city: number;
  industry: number;
  website: number;
  rating: number;
}

type Step = 1 | 2 | 3 | 4 | 5 | 6;

const STEPS = [
  { label: "Upload", icon: UploadCloud },
  { label: "Map", icon: Database },
  { label: "Configure", icon: Shield },
  { label: "Enrich", icon: Zap },
  { label: "Review", icon: Eye },
  { label: "Done", icon: CheckCheck },
];

const PEOPLE_MAPPABLE_FIELDS = [
  { value: "first_name", label: "First Name" },
  { value: "last_name", label: "Last Name" },
  { value: "email", label: "Email Address" },
  { value: "phone", label: "Phone Number" },
  { value: "company_name", label: "Company Name" },
  { value: "job_title", label: "Job Title" },
  { value: "website", label: "Website / Domain" },
  { value: "linkedin_url", label: "LinkedIn Profile URL" },
  { value: "city", label: "City" },
  { value: "state", label: "State / Region" },
  { value: "country", label: "Country" },
];

const COMPANY_MAPPABLE_FIELDS = [
  { value: "name", label: "Company Name" },
  { value: "website", label: "Website URL" },
  { value: "domain", label: "Domain Name" },
  { value: "industry", label: "Industry" },
  { value: "company_size", label: "Company Size (Employees)" },
  { value: "phone", label: "Phone Number" },
  { value: "linkedin_url", label: "LinkedIn URL" },
  { value: "city", label: "City" },
  { value: "state", label: "State / Region" },
  { value: "country", label: "Country" },
];

/* ─────────────────────────────────────────────────────────────────
   Step Indicator Component
   ───────────────────────────────────────────────────────────────── */
function StepIndicator({ step }: { step: Step }) {
  return (
    <div className="flex items-center justify-center gap-0 mb-8">
      {STEPS.map((s, idx) => {
        const num = (idx + 1) as Step;
        const isDone = step > num;
        const isCurrent = step === num;
        return (
          <div key={s.label} className="flex items-center">
            <div className="flex flex-col items-center gap-1">
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all duration-200 ${
                  isDone
                    ? "bg-emerald-500 text-white"
                    : isCurrent
                    ? "bg-[#f05a3b] text-white shadow-md"
                    : "bg-[#f0efec] text-[#9ca3af]"
                }`}
              >
                {isDone ? <CheckCircle size={14} /> : num}
              </div>
              <span
                className={`text-[10px] font-semibold whitespace-nowrap ${
                  isCurrent ? "text-[#f05a3b]" : isDone ? "text-emerald-600" : "text-[#9ca3af]"
                }`}
              >
                {s.label}
              </span>
            </div>
            {idx < STEPS.length - 1 && (
              <div
                className={`w-12 h-[2px] mt-[-10px] mx-1 transition-all duration-300 ${
                  step > num ? "bg-emerald-400" : "bg-[#e5e3df]"
                }`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────
   Main Page Component
   ───────────────────────────────────────────────────────────────── */
export default function ImportsCRMPage() {
  const [history, setHistory] = useState<ImportRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [showWizard, setShowWizard] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [clearingAll, setClearingAll] = useState(false);

  // Wizard step
  const [step, setStep] = useState<Step>(1);
  const [entityType, setEntityType] = useState<"people" | "company">("people");

  // Metadata
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [lists, setLists] = useState<CustomList[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);

  // File upload
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvPreviewRows, setCsvPreviewRows] = useState<string[][]>([]);
  const [rawCsvRows, setRawCsvRows] = useState<string[][]>([]);
  const [isDragging, setIsDragging] = useState(false);

  // Column mapping
  const [columnMappings, setColumnMappings] = useState<Record<number, string>>({});

  // Step 3: validation + folder/list config
  const [verifyPhone, setVerifyPhone] = useState(true);
  const [removeDupes, setRemoveDupes] = useState(true);
  const [skipMissingPhone, setSkipMissingPhone] = useState(true);
  const [storeEmail, setStoreEmail] = useState(false);
  const [deduplication] = useState("skip");
  const [selectedCampaignId, setSelectedCampaignId] = useState("");
  const [folderMode, setFolderMode] = useState<"existing" | "new">("existing");
  const [selectedFolderId, setSelectedFolderId] = useState("");
  const [newFolderName, setNewFolderName] = useState("");
  const [listMode, setListMode] = useState<"existing" | "new">("existing");
  const [selectedListId, setSelectedListId] = useState("");
  const [newListName, setNewListName] = useState("");
  const [globalTags, setGlobalTags] = useState("");
  const [creatingFolder, setCreatingFolder] = useState(false);

  // Step 4: enrichment
  const [autoCity, setAutoCity] = useState(true);
  const [autoIndustry, setAutoIndustry] = useState(true);
  const [autoWebsite, setAutoWebsite] = useState(true);
  const [autoRating, setAutoRating] = useState(true);
  const [enrichmentLoading, setEnrichmentLoading] = useState(false);
  const [enrichmentCounts, setEnrichmentCounts] = useState<EnrichmentCounts | null>(null);

  // Step 5: validation result
  const [validationLoading, setValidationLoading] = useState(false);
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);

  // Step 6: import progress + result
  const [activeImportId, setActiveImportId] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [importStatus, setImportStatus] = useState<"idle" | "inserting" | "processing" | "done" | "error">("idle");
  const [resultsSummary, setResultsSummary] = useState({ success: 0, failed: 0, total: 0 });

  /* ── Data Fetching ───────────────────────────────────────────── */
  const fetchHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await getImportHistory();
      setHistory(res.data || []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleDeleteImport = async (imp: ImportRecord) => {
    setDeletingId(imp.id);
    try {
      await deleteImportRecord(imp.id, (imp as any).type as "people" | "company");
      setHistory((prev) => prev.filter((h) => h.id !== imp.id));
    } catch (err) {
      console.error("Failed to delete import record:", err);
    } finally {
      setDeletingId(null);
    }
  };

  const handleClearAllHistory = async () => {
    if (!confirm("Clear all import logs? This cannot be undone.")) return;
    setClearingAll(true);
    try {
      await clearAllImportHistory();
      setHistory([]);
    } catch (err) {
      console.error("Failed to clear import history:", err);
    } finally {
      setClearingAll(false);
    }
  };

  const fetchWizardMeta = async () => {
    try {
      const [metaRes, folderRes] = await Promise.all([
        getImportWizardMetadata(entityType),
        getFolders(),
      ]);
      setCampaigns(metaRes.data?.campaigns || []);
      setLists(metaRes.data?.lists || []);
      setFolders(folderRes.data || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => { fetchHistory(); }, []);
  useEffect(() => { if (showWizard) fetchWizardMeta(); }, [showWizard, entityType]);

  /* ── File Parsing ─────────────────────────────────────────────── */
  const parseFile = useCallback((file: File) => {
    setSelectedFile(file);
    const reader = new FileReader();

    reader.onload = (event) => {
      const result = event.target?.result;
      if (!result) return;

      const ext = file.name.split(".").pop()?.toLowerCase();

      if (ext === "xlsx" || ext === "xls") {
        // Parse XLSX using SheetJS
        const data = new Uint8Array(result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: "array" });
        const sheet = workbook.Sheets[workbook.SheetNames[0]];
        const rows: string[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" }) as string[][];

        if (rows.length === 0) return;
        const headers = rows[0].map(String);
        const dataRows = rows.slice(1).map((r) => headers.map((_, i) => String(r[i] ?? "")));

        setCsvHeaders(headers);
        setRawCsvRows(dataRows);
        setCsvPreviewRows(dataRows.slice(0, 3));
        autoMapColumns(headers, entityType);
      } else {
        // Parse CSV
        const text = result as string;
        const parseCSVLine = (line: string) => {
          const result: string[] = [];
          let cur = "", inQ = false;
          for (const ch of line) {
            if (ch === '"') { inQ = !inQ; }
            else if (ch === "," && !inQ) { result.push(cur.trim().replace(/^"|"$/g, "")); cur = ""; }
            else { cur += ch; }
          }
          result.push(cur.trim().replace(/^"|"$/g, ""));
          return result;
        };

        const lines = text.split(/\r?\n/).filter((l) => l.trim());
        if (!lines.length) return;
        const headers = parseCSVLine(lines[0]);
        const dataRows = lines.slice(1).map(parseCSVLine);

        setCsvHeaders(headers);
        setRawCsvRows(dataRows);
        setCsvPreviewRows(dataRows.slice(0, 3));
        autoMapColumns(headers, entityType);
      }
    };

    const ext = file.name.split(".").pop()?.toLowerCase();
    if (ext === "xlsx" || ext === "xls") {
      reader.readAsArrayBuffer(file);
    } else {
      reader.readAsText(file);
    }
  }, [entityType]);

  const autoMapColumns = (headers: string[], type: "people" | "company") => {
    const fields = type === "people" ? PEOPLE_MAPPABLE_FIELDS : COMPANY_MAPPABLE_FIELDS;
    const mappings: Record<number, string> = {};
    headers.forEach((hdr, idx) => {
      const clean = hdr.toLowerCase().replace(/[\s_\-]/g, "");
      const match = fields.find((f) => {
        const fv = f.value.toLowerCase().replace(/[\s_\-]/g, "");
        const fl = f.label.toLowerCase().replace(/[\s_\-]/g, "");
        return clean === fv || clean === fl || clean.includes(fv);
      });
      if (match) mappings[idx] = match.value;
    });
    setColumnMappings(mappings);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) parseFile(file);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) parseFile(file);
  };

  /* ── Step transitions ─────────────────────────────────────────── */
  const goToEnrichment = async () => {
    setStep(4);
    setEnrichmentLoading(true);
    try {
      // Build mapped rows
      const mappedRows = rawCsvRows.map((row) => {
        const obj: Record<string, string> = {};
        row.forEach((val, idx) => {
          const field = columnMappings[idx];
          if (field) obj[field] = val;
        });
        return obj;
      });

      const res = await enrichImport(mappedRows, entityType, { autoCity, autoIndustry, autoWebsite, autoRating });
      if (res.success) setEnrichmentCounts(res.data.counts);
    } catch {
      // Non-blocking
    } finally {
      setEnrichmentLoading(false);
    }
  };

  const goToReview = async () => {
    setStep(5);
    setValidationLoading(true);
    try {
      const mappedRows = rawCsvRows.map((row) => {
        const obj: Record<string, string> = {};
        row.forEach((val, idx) => {
          const field = columnMappings[idx];
          if (field) obj[field] = val;
        });
        return obj;
      });

      const res = await validateImport(mappedRows, entityType, {
        verifyPhoneFormat: verifyPhone,
        removeDuplicates: removeDupes,
        skipMissingPhone,
        storeEmail,
      });
      if (res.success) setValidationResult(res.data);
    } catch {
      setValidationResult({ total: rawCsvRows.length, valid: rawCsvRows.length, duplicates: 0, missingPhone: 0, invalidFormat: 0 });
    } finally {
      setValidationLoading(false);
    }
  };

  const handleCreateFolderInline = async () => {
    if (!newFolderName.trim()) return;
    setCreatingFolder(true);
    try {
      const res = await createFolder(newFolderName.trim());
      if (res.data) {
        setFolders((prev) => [...prev, res.data!]);
        setSelectedFolderId(res.data.id);
        setFolderMode("existing");
        setNewFolderName("");
      }
    } catch (err) {
      console.error(err);
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleStartImport = async () => {
    setImportStatus("inserting");
    setStep(6);
    setProgress(15);

    try {
      const stageRes = await stageImport(
        entityType,
        selectedFile?.name || "import.xlsx",
        rawCsvRows,
        columnMappings
      );

      const importId = stageRes.importId;
      setActiveImportId(importId);
      setProgress(55);
      setImportStatus("processing");

      const listId = listMode === "existing" ? selectedListId : "";
      const processRes = entityType === "people"
        ? await processPeopleImport(importId, deduplication, selectedCampaignId, listId, globalTags)
        : await processCompaniesImport(importId, deduplication, listId, globalTags);

      if (!processRes.success) throw new Error("Failed processing rows");

      setProgress(100);
      setImportStatus("done");
      setResultsSummary({
        success: processRes.successCount || rawCsvRows.length,
        failed: processRes.failedCount || 0,
        total: rawCsvRows.length,
      });

      fetchHistory();
    } catch (err) {
      console.error(err);
      setImportStatus("error");
      setProgress(100);
    }
  };

  const handleCloseWizard = () => {
    setShowWizard(false);
    setStep(1);
    setSelectedFile(null);
    setCsvHeaders([]);
    setCsvPreviewRows([]);
    setRawCsvRows([]);
    setColumnMappings({});
    setSelectedCampaignId("");
    setSelectedListId("");
    setGlobalTags("");
    setImportStatus("idle");
    setProgress(0);
    setValidationResult(null);
    setEnrichmentCounts(null);
    setSelectedFolderId("");
    setNewFolderName("");
    setNewListName("");
  };

  const mappedRowsForDisplay = rawCsvRows.slice(0, 3).map((row) => {
    const obj: Record<string, string> = {};
    row.forEach((val, idx) => {
      const field = columnMappings[idx];
      if (field) obj[field] = val;
    });
    return obj;
  });

  /* ── Render ───────────────────────────────────────────────────── */
  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--foreground)]">CSV / XLSX Imports</h1>
          <p className="text-sm text-[var(--muted-foreground)] mt-0.5">
            Upload contacts and map columns via the 6-step import wizard
          </p>
        </div>
        {!showWizard && (
          <Button onClick={() => setShowWizard(true)} className="flex items-center gap-2">
            <UploadCloud size={16} />
            <span>New Import Wizard</span>
          </Button>
        )}
      </div>

      {!showWizard ? (
        /* IMPORT HISTORY TABLE */
        <div className="bg-[var(--card)] rounded-[8px] overflow-hidden shadow-[0_0_0_1px_rgba(0,0,0,0.04),0_2px_8px_rgba(0,0,0,0.02)] border border-transparent">
          {/* Table Toolbar */}
          {history.length > 0 && (
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E5E7EB] bg-[#FAFAFA]">
              <span className="text-xs text-[#6B7280]">
                {history.length} import {history.length === 1 ? "log" : "logs"}
              </span>
              <button
                onClick={handleClearAllHistory}
                disabled={clearingAll}
                className="flex items-center gap-1.5 text-xs font-medium text-red-500 hover:text-red-600 hover:bg-red-50 px-3 py-1.5 rounded-md transition-colors disabled:opacity-50"
              >
                {clearingAll ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Trash2 size={12} />
                )}
                Clear all logs
              </button>
            </div>
          )}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>File Name</TableHead>
                <TableHead>Import Type</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Metrics</TableHead>
                <TableHead>Date</TableHead>
                <TableHead className="w-12" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {loadingHistory ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-12">
                    <Loader2 size={24} className="animate-spin mx-auto text-[var(--muted-foreground)]" />
                  </TableCell>
                </TableRow>
              ) : history.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-16">
                    <div className="flex flex-col items-center gap-3">
                      <FileSpreadsheet size={36} className="text-[var(--border)]" />
                      <div>
                        <p className="text-sm font-medium text-[var(--foreground)]">No past imports recorded</p>
                        <p className="text-xs text-[var(--muted-foreground)] mt-1">Upload CSV or XLSX files via the import wizard</p>
                      </div>
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                history.map((imp) => (
                  <TableRow key={imp.id}>
                    <TableCell className="font-semibold text-[var(--foreground)]">{imp.fileName}</TableCell>
                    <TableCell className="capitalize text-sm text-[var(--muted-foreground)]">{(imp as any).type} import</TableCell>
                    <TableCell>
                      <Badge
                        variant={imp.status === "completed" ? "success" : imp.status === "failed" ? "destructive" : "warning"}
                        className="text-[10px] capitalize px-2 py-0.5"
                      >
                        {imp.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-emerald-600 font-bold">{imp.successfulRows} imported</span>
                        <span className="text-[var(--muted-foreground)]">/</span>
                        <span className="text-red-500 font-medium">{imp.failedRows} failed</span>
                      </div>
                      <div className="w-24 bg-gray-100 h-1 rounded-full overflow-hidden">
                        <div className="bg-emerald-500 h-full" style={{ width: `${(imp.processedRows / imp.totalRows) * 100 || 0}%` }} />
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-[var(--muted-foreground)] font-mono">
                      <div className="flex items-center gap-1">
                        <Calendar size={11} />
                        {new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(imp.createdAt))}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <button
                        onClick={() => handleDeleteImport(imp)}
                        disabled={deletingId === imp.id}
                        title="Delete log"
                        className="p-1.5 rounded-md text-[#9CA3AF] hover:text-red-500 hover:bg-red-50 transition-colors disabled:opacity-40"
                      >
                        {deletingId === imp.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Trash2 size={13} />
                        )}
                      </button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      ) : (
        /* 6-STEP WIZARD PANEL */
        <div className="bg-white rounded-[10px] border border-[#e5e3df] shadow-sm overflow-hidden animate-fade-in">
          {/* Wizard Header */}
          <div className="bg-[#faf9f7] px-6 py-4 border-b border-[#e5e3df] flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Sparkles size={18} className="text-[#f05a3b]" />
              <h2 className="font-bold text-sm text-[#191919]">
                Import Wizard — Step {step} of 6
              </h2>
            </div>
            <button
              onClick={handleCloseWizard}
              className="text-[#6b6b6b] hover:text-[#191919] p-1.5 hover:bg-[#e5e3df]/40 rounded-lg transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          <div className="p-6">
            <StepIndicator step={step} />

            {/* ── STEP 1: Upload File & Entity Type ────────────────── */}
            {step === 1 && (
              <div className="space-y-6 max-w-xl mx-auto py-2">
                <div className="space-y-2">
                  <label className="text-xs font-bold text-[#6b6b6b] uppercase">1. Choose Contact Type</label>
                  <div className="grid grid-cols-2 gap-4">
                    <button
                      onClick={() => setEntityType("people")}
                      className={`p-4 border rounded-[8px] flex flex-col items-center gap-2 transition-all ${
                        entityType === "people"
                          ? "border-[#f05a3b] bg-[#f05a3b]/5 text-[#191919] font-semibold"
                          : "border-[#e5e3df] text-[#6b6b6b] hover:bg-gray-50"
                      }`}
                    >
                      <Users size={24} />
                      <span className="text-sm">People Leads</span>
                    </button>
                    <button
                      onClick={() => setEntityType("company")}
                      className={`p-4 border rounded-[8px] flex flex-col items-center gap-2 transition-all ${
                        entityType === "company"
                          ? "border-[#f05a3b] bg-[#f05a3b]/5 text-[#191919] font-semibold"
                          : "border-[#e5e3df] text-[#6b6b6b] hover:bg-gray-50"
                      }`}
                    >
                      <Building2 size={24} />
                      <span className="text-sm">Company List</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-bold text-[#6b6b6b] uppercase">2. Upload CSV or XLSX File</label>
                  <div
                    onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
                    onDragLeave={() => setIsDragging(false)}
                    onDrop={handleDrop}
                    className={`border-2 border-dashed rounded-[8px] p-8 flex flex-col items-center justify-center gap-3 transition-colors cursor-pointer relative ${
                      isDragging ? "border-[#f05a3b] bg-[#f05a3b]/5" : "border-[#e5e3df] bg-gray-50/50 hover:bg-gray-50"
                    }`}
                  >
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      onChange={handleFileChange}
                      className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                    />
                    {selectedFile ? (
                      <div className="flex flex-col items-center gap-2">
                        <div className="w-10 h-10 rounded-full bg-emerald-100 flex items-center justify-center">
                          <CheckCircle size={20} className="text-emerald-600" />
                        </div>
                        <span className="text-sm font-semibold text-[#191919]">{selectedFile.name}</span>
                        <span className="text-xs text-[#6b6b6b]">{rawCsvRows.length} rows detected · Click to replace</span>
                      </div>
                    ) : (
                      <>
                        <UploadCloud size={32} className="text-[#6b6b6b]" />
                        <div className="text-center">
                          <span className="text-sm font-semibold text-[#191919]">Click or drag your file here</span>
                          <p className="text-xs text-[#6b6b6b] mt-1">Supports .CSV and .XLSX files up to 10MB</p>
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <Button disabled={!selectedFile} onClick={() => setStep(2)} className="flex items-center gap-2">
                    <span>Map Columns</span>
                    <ArrowRight size={14} />
                  </Button>
                </div>
              </div>
            )}

            {/* ── STEP 2: Map Columns ───────────────────────────────── */}
            {step === 2 && (
              <div className="space-y-5 py-2">
                <div className="space-y-1">
                  <h3 className="font-bold text-sm text-[#191919]">Map CSV Fields to CRM Columns</h3>
                  <p className="text-xs text-[#6b6b6b]">Fields auto-matched where possible. Review and adjust as needed.</p>
                </div>

                <div className="border border-[#e5e3df] rounded-[8px] overflow-hidden shadow-sm">
                  <Table>
                    <TableHeader className="bg-gray-50">
                      <TableRow>
                        <TableHead>CSV Column</TableHead>
                        <TableHead>Map to CRM Field</TableHead>
                        <TableHead>Sample Value</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {csvHeaders.map((hdr, idx) => (
                        <TableRow key={idx}>
                          <TableCell className="font-bold text-[#191919] text-sm">{hdr}</TableCell>
                          <TableCell>
                            <Select
                              value={columnMappings[idx] || ""}
                              onChange={(e) => setColumnMappings((prev) => ({ ...prev, [idx]: e.target.value }))}
                              className="w-52"
                            >
                              <option value="">— Ignore —</option>
                              {(entityType === "people" ? PEOPLE_MAPPABLE_FIELDS : COMPANY_MAPPABLE_FIELDS).map((f) => (
                                <option key={f.value} value={f.value}>{f.label}</option>
                              ))}
                            </Select>
                          </TableCell>
                          <TableCell className="text-xs text-[#6b6b6b] font-mono">
                            {csvPreviewRows[0]?.[idx] || "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>

                <div className="flex justify-between pt-3 border-t border-[#e5e3df]">
                  <Button variant="outline" onClick={() => setStep(1)} className="flex items-center gap-1.5">
                    <ArrowLeft size={14} /> Back
                  </Button>
                  <Button onClick={() => setStep(3)} className="flex items-center gap-2">
                    <span>Configure Settings</span>
                    <ArrowRight size={14} />
                  </Button>
                </div>
              </div>
            )}

            {/* ── STEP 3: Configure + Folder/List Assignment ─────────── */}
            {step === 3 && (
              <div className="space-y-6 max-w-2xl mx-auto py-2">
                {/* Section A: Validation Rules */}
                <div className="rounded-[8px] border border-[#e5e3df] p-4 space-y-3">
                  <div className="flex items-center gap-2 mb-1">
                    <Shield size={14} className="text-[#f05a3b]" />
                    <h3 className="font-bold text-sm text-[#191919]">Data Validation Rules</h3>
                  </div>

                  {[
                    { label: "Verify WhatsApp number format", sublabel: "Only import properly formatted E.164 numbers", value: verifyPhone, setter: setVerifyPhone, icon: <Phone size={13} /> },
                    { label: "Remove duplicate contacts", sublabel: "Skip contacts already in your CRM", value: removeDupes, setter: setRemoveDupes, icon: <RefreshCw size={13} /> },
                    { label: "Skip rows without phone numbers", sublabel: "Required for WhatsApp outreach", value: skipMissingPhone, setter: setSkipMissingPhone, icon: <AlertTriangle size={13} /> },
                    { label: "Store email if available", sublabel: "For future email automation use", value: storeEmail, setter: setStoreEmail, icon: <Mail size={13} /> },
                  ].map((rule) => (
                    <label key={rule.label} className="flex items-start gap-3 cursor-pointer group">
                      <input
                        type="checkbox"
                        checked={rule.value}
                        onChange={(e) => rule.setter(e.target.checked)}
                        className="mt-0.5 accent-[#f05a3b] w-4 h-4 flex-shrink-0"
                      />
                      <div className="flex items-start gap-2">
                        <span className="text-[#9ca3af] mt-0.5 flex-shrink-0">{rule.icon}</span>
                        <div>
                          <p className="text-sm font-semibold text-[#191919] group-hover:text-[#f05a3b] transition-colors">{rule.label}</p>
                          <p className="text-xs text-[#9ca3af]">{rule.sublabel}</p>
                        </div>
                      </div>
                    </label>
                  ))}
                </div>

                {/* Section B: Folder & List Assignment */}
                <div className="rounded-[8px] border border-[#e5e3df] p-4 space-y-4">
                  <div className="flex items-center gap-2 mb-1">
                    <FolderOpen size={14} className="text-[#f05a3b]" />
                    <h3 className="font-bold text-sm text-[#191919]">Folder & List Assignment</h3>
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-[#6b6b6b] uppercase">Folder</label>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setFolderMode("existing")}
                        className={`text-xs px-3 py-1.5 rounded-md border transition-all ${folderMode === "existing" ? "border-[#f05a3b] bg-[#f05a3b]/5 text-[#f05a3b] font-semibold" : "border-[#e5e3df] text-[#6b6b6b]"}`}
                      >
                        Existing Folder
                      </button>
                      <button
                        onClick={() => setFolderMode("new")}
                        className={`text-xs px-3 py-1.5 rounded-md border transition-all ${folderMode === "new" ? "border-[#f05a3b] bg-[#f05a3b]/5 text-[#f05a3b] font-semibold" : "border-[#e5e3df] text-[#6b6b6b]"}`}
                      >
                        <span className="flex items-center gap-1"><Plus size={11} /> Create New</span>
                      </button>
                    </div>

                    {folderMode === "existing" ? (
                      <Select value={selectedFolderId} onChange={(e) => setSelectedFolderId(e.target.value)}>
                        <option value="">— No folder —</option>
                        {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                      </Select>
                    ) : (
                      <div className="flex gap-2">
                        <Input
                          placeholder="Enter folder name"
                          value={newFolderName}
                          onChange={(e) => setNewFolderName(e.target.value)}
                          className="flex-1"
                        />
                        <Button onClick={handleCreateFolderInline} disabled={!newFolderName.trim() || creatingFolder} className="flex-shrink-0">
                          {creatingFolder ? <Loader2 size={14} className="animate-spin" /> : "Create"}
                        </Button>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2">
                    <label className="text-xs font-bold text-[#6b6b6b] uppercase">List</label>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setListMode("existing")}
                        className={`text-xs px-3 py-1.5 rounded-md border transition-all ${listMode === "existing" ? "border-[#f05a3b] bg-[#f05a3b]/5 text-[#f05a3b] font-semibold" : "border-[#e5e3df] text-[#6b6b6b]"}`}
                      >
                        Existing List
                      </button>
                      <button
                        onClick={() => setListMode("new")}
                        className={`text-xs px-3 py-1.5 rounded-md border transition-all ${listMode === "new" ? "border-[#f05a3b] bg-[#f05a3b]/5 text-[#f05a3b] font-semibold" : "border-[#e5e3df] text-[#6b6b6b]"}`}
                      >
                        <span className="flex items-center gap-1"><Plus size={11} /> Create New</span>
                      </button>
                    </div>

                    {listMode === "existing" ? (
                      <Select value={selectedListId} onChange={(e) => setSelectedListId(e.target.value)}>
                        <option value="">— No list —</option>
                        {lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                      </Select>
                    ) : (
                      <Input
                        placeholder="Enter list name"
                        value={newListName}
                        onChange={(e) => setNewListName(e.target.value)}
                      />
                    )}
                  </div>

                  {entityType === "people" && (
                    <div className="space-y-1.5 pt-2 border-t border-[#f0efec]">
                      <label className="text-xs font-bold text-[#6b6b6b] uppercase flex items-center gap-1.5">
                        <Database size={12} /> Sequence (optional)
                      </label>
                      <Select value={selectedCampaignId} onChange={(e) => setSelectedCampaignId(e.target.value)}>
                        <option value="">No sequence selected</option>
                        {campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </Select>
                    </div>
                  )}

                  <div className="space-y-1.5 pt-2 border-t border-[#f0efec]">
                    <label className="text-xs font-bold text-[#6b6b6b] uppercase flex items-center gap-1.5">
                      <Tag size={12} /> Global Tags (comma-separated)
                    </label>
                    <Input
                      placeholder="Enter tags (comma-separated)"
                      value={globalTags}
                      onChange={(e) => setGlobalTags(e.target.value)}
                    />
                  </div>
                </div>

                <div className="flex justify-between pt-2 border-t border-[#e5e3df]">
                  <Button variant="outline" onClick={() => setStep(2)} className="flex items-center gap-1.5">
                    <ArrowLeft size={14} /> Back
                  </Button>
                  <Button onClick={goToEnrichment} className="flex items-center gap-2">
                    <span>Enrich Leads</span>
                    <ArrowRight size={14} />
                  </Button>
                </div>
              </div>
            )}

            {/* ── STEP 4: Enrichment ───────────────────────────────── */}
            {step === 4 && (
              <div className="space-y-6 max-w-xl mx-auto py-2">
                <div className="space-y-1">
                  <h3 className="font-bold text-sm text-[#191919] flex items-center gap-2">
                    <Zap size={16} className="text-[#f05a3b]" /> Contact Enrichment
                  </h3>
                  <p className="text-xs text-[#6b6b6b]">Auto-detect missing fields using keyword matching. All features below are free.</p>
                </div>

                {enrichmentLoading ? (
                  <div className="flex flex-col items-center gap-3 py-8">
                    <Loader2 size={28} className="animate-spin text-[#f05a3b]" />
                    <p className="text-sm text-[#6b6b6b]">Analyzing your contacts…</p>
                  </div>
                ) : (
                  <>
                    <div className="rounded-[8px] border border-[#e5e3df] p-4 space-y-3">
                      <p className="text-xs font-bold text-[#6b6b6b] uppercase mb-2">Enhance Lead Data</p>
                      {[
                        { label: "Auto-detect city", sublabel: "Extract from address/location fields", value: autoCity, setter: setAutoCity, icon: <Globe size={13} />, count: enrichmentCounts?.city },
                        { label: "Auto-detect industry", sublabel: "Match company name keywords to industry", value: autoIndustry, setter: setAutoIndustry, icon: <BarChart3 size={13} />, count: enrichmentCounts?.industry },
                        { label: "Auto-detect website", sublabel: "Find URLs anywhere in the row", value: autoWebsite, setter: setAutoWebsite, icon: <Globe size={13} />, count: enrichmentCounts?.website },
                        { label: "Auto-detect Google rating", sublabel: "Extract numeric rating from rating columns", value: autoRating, setter: setAutoRating, icon: <Star size={13} />, count: enrichmentCounts?.rating },
                      ].map((item) => (
                        <label key={item.label} className="flex items-start gap-3 cursor-pointer group">
                          <input
                            type="checkbox"
                            checked={item.value}
                            onChange={(e) => item.setter(e.target.checked)}
                            className="mt-0.5 accent-[#f05a3b] w-4 h-4 flex-shrink-0"
                          />
                          <div className="flex items-start gap-2 flex-1">
                            <span className="text-[#9ca3af] mt-0.5 flex-shrink-0">{item.icon}</span>
                            <div className="flex-1">
                              <p className="text-sm font-semibold text-[#191919]">{item.label}</p>
                              <p className="text-xs text-[#9ca3af]">{item.sublabel}</p>
                            </div>
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              {item.count !== undefined && (
                                <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">
                                  {item.count} detected
                                </span>
                              )}
                              <span className="text-[10px] font-semibold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded">✓ Free</span>
                            </div>
                          </div>
                        </label>
                      ))}
                    </div>

                    <div className="rounded-[8px] border border-[#e5e3df] bg-gray-50 p-4 space-y-2 opacity-60">
                      <p className="text-xs font-bold text-[#6b6b6b] uppercase">Coming Soon (Paid Add-ons)</p>
                      {["Email enrichment", "LinkedIn enrichment", "Website enrichment"].map((item) => (
                        <label key={item} className="flex items-center gap-3 cursor-not-allowed">
                          <input type="checkbox" disabled className="w-4 h-4 opacity-40" />
                          <span className="text-sm text-[#6b6b6b]">{item}</span>
                          <span className="text-[10px] font-semibold text-[#9ca3af] bg-gray-100 px-1.5 py-0.5 rounded ml-auto">Soon</span>
                        </label>
                      ))}
                    </div>
                  </>
                )}

                <div className="flex justify-between pt-2 border-t border-[#e5e3df]">
                  <Button variant="outline" onClick={() => setStep(3)} className="flex items-center gap-1.5">
                    <ArrowLeft size={14} /> Back
                  </Button>
                  <Button onClick={goToReview} className="flex items-center gap-2">
                    <span>Review Import</span>
                    <ArrowRight size={14} />
                  </Button>
                </div>
              </div>
            )}

            {/* ── STEP 5: Review ───────────────────────────────────── */}
            {step === 5 && (
              <div className="space-y-6 max-w-xl mx-auto py-2">
                <div className="space-y-1">
                  <h3 className="font-bold text-sm text-[#191919] flex items-center gap-2">
                    <Eye size={16} className="text-[#f05a3b]" /> Import Summary
                  </h3>
                  <p className="text-xs text-[#6b6b6b]">Review before writing to the database. This is your last chance to cancel.</p>
                </div>

                {validationLoading ? (
                  <div className="flex flex-col items-center gap-3 py-8">
                    <Loader2 size={28} className="animate-spin text-[#f05a3b]" />
                    <p className="text-sm text-[#6b6b6b]">Running validation checks…</p>
                  </div>
                ) : validationResult ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      {[
                        { label: "Total Rows", value: validationResult.total, color: "text-[#191919]" },
                        { label: "Valid Leads", value: validationResult.valid, color: "text-emerald-600" },
                        { label: "Duplicates", value: validationResult.duplicates, color: "text-amber-600" },
                        { label: "Missing Phone", value: validationResult.missingPhone, color: "text-red-500" },
                      ].map((item) => (
                        <div key={item.label} className="rounded-[8px] border border-[#e5e3df] p-4 flex flex-col gap-1">
                          <span className="text-[10px] font-bold text-[#9ca3af] uppercase">{item.label}</span>
                          <span className={`text-2xl font-bold ${item.color}`}>{item.value}</span>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-[8px] border border-[#e5e3df] bg-[#faf9f7] p-4 space-y-2">
                      <p className="text-xs font-bold text-[#6b6b6b] uppercase">Assignment</p>
                      <div className="space-y-1 text-sm">
                        <div className="flex justify-between">
                          <span className="text-[#6b6b6b]">Folder:</span>
                          <span className="font-semibold text-[#191919]">
                            {folderMode === "new" ? newFolderName || "—" : folders.find((f) => f.id === selectedFolderId)?.name || "None"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#6b6b6b]">List:</span>
                          <span className="font-semibold text-[#191919]">
                            {listMode === "new" ? newListName || "—" : lists.find((l) => l.id === selectedListId)?.name || "None"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-[#6b6b6b]">Tags:</span>
                          <span className="font-semibold text-[#191919]">{globalTags || "—"}</span>
                        </div>
                      </div>
                    </div>

                    {validationResult.valid === 0 && (
                      <div className="flex items-start gap-2 rounded-[8px] bg-amber-50 border border-amber-200 p-3">
                        <AlertTriangle size={16} className="text-amber-600 flex-shrink-0 mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-amber-700">No valid leads to import</p>
                          <p className="text-xs text-amber-600 mt-0.5">All rows were filtered out by validation rules. Go back and adjust your settings.</p>
                        </div>
                      </div>
                    )}
                  </>
                ) : null}

                <div className="flex justify-between pt-2 border-t border-[#e5e3df]">
                  <Button variant="outline" onClick={() => setStep(4)} className="flex items-center gap-1.5">
                    <ArrowLeft size={14} /> Back
                  </Button>
                  <Button
                    onClick={handleStartImport}
                    disabled={!validationResult || validationResult.valid === 0}
                    className="flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700"
                  >
                    <CheckCircle size={14} />
                    <span>Import {validationResult?.valid ?? 0} Leads</span>
                  </Button>
                </div>
              </div>
            )}

            {/* ── STEP 6: Success / Progress ───────────────────────── */}
            {step === 6 && (
              <div className="space-y-6 max-w-xl mx-auto py-4 text-center">
                {importStatus !== "done" && importStatus !== "error" ? (
                  /* Progress View */
                  <>
                    <div className="space-y-3">
                      <div className="w-14 h-14 rounded-full bg-[#f05a3b]/10 flex items-center justify-center mx-auto">
                        <Loader2 size={28} className="animate-spin text-[#f05a3b]" />
                      </div>
                      <h3 className="font-bold text-base text-[#191919]">
                        {importStatus === "inserting" ? "Uploading staged rows…" : "Processing CRM records…"}
                      </h3>
                      <p className="text-xs text-[#6b6b6b]">
                        Analyzing columns, creating entities, checking duplicates
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <div className="w-full bg-gray-100 h-3 rounded-full overflow-hidden border border-[#e5e3df]">
                        <div
                          className="bg-[#f05a3b] h-full rounded-full transition-all duration-500"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-semibold text-[#6b6b6b]">
                        <span>Uploading data</span>
                        <span>{progress}% complete</span>
                      </div>
                    </div>
                  </>
                ) : importStatus === "error" ? (
                  /* Error */
                  <div className="space-y-4">
                    <div className="w-14 h-14 rounded-full bg-red-100 flex items-center justify-center mx-auto">
                      <AlertTriangle size={28} className="text-red-500" />
                    </div>
                    <h3 className="font-bold text-base text-[#191919]">Import Failed</h3>
                    <p className="text-xs text-[#6b6b6b]">An error occurred while processing your import. Please try again.</p>
                    <Button variant="outline" onClick={handleCloseWizard}>Return to Import Dashboard</Button>
                  </div>
                ) : (
                  /* Success */
                  <div className="space-y-6 animate-fade-in">
                    <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto">
                      <CheckCircle size={32} className="text-emerald-600" />
                    </div>

                    <div className="space-y-1">
                      <h3 className="font-bold text-xl text-[#191919]">
                        {resultsSummary.success} Leads Imported!
                      </h3>
                      <p className="text-sm text-[#6b6b6b]">
                        Import complete. Records are now in your CRM workspace.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-3 border border-[#e5e3df] p-4 rounded-[8px] bg-gray-50/50">
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold text-[#9ca3af] uppercase">Total Rows</span>
                        <span className="font-bold text-xl text-[#191919]">{resultsSummary.total}</span>
                      </div>
                      <div className="flex flex-col gap-1 border-x border-[#e5e3df]">
                        <span className="text-[10px] font-bold text-[#9ca3af] uppercase">Imported</span>
                        <span className="font-bold text-xl text-emerald-600">{resultsSummary.success}</span>
                      </div>
                      <div className="flex flex-col gap-1">
                        <span className="text-[10px] font-bold text-[#9ca3af] uppercase">Skipped</span>
                        <span className="font-bold text-xl text-red-500">{resultsSummary.failed}</span>
                      </div>
                    </div>

                    <div className="flex flex-col gap-3">
                      <Button
                        onClick={() => { window.location.href = "/leads/people"; }}
                        className="w-full flex items-center justify-center gap-2"
                      >
                        <Users size={16} />
                        View Leads
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => { window.location.href = "/campaigns/new"; }}
                        className="w-full flex items-center justify-center gap-2"
                      >
                        <Sparkles size={16} />
                        Create Sequence
                      </Button>
                      <button
                        onClick={handleCloseWizard}
                        className="text-xs text-[#9ca3af] hover:text-[#6b6b6b] transition-colors"
                      >
                        or return to Import Logs
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
