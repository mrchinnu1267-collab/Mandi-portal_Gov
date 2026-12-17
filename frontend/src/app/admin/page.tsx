"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileUp,
  History,
  Plus,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { EmptyState, ErrorBanner, LoadingCard } from "@/components/StatusStates";
import { formatNumber } from "@/i18n/translations";
import { apiFetch, ApiError, getApiBase, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type {
  AnomalyAlertItem,
  DistrictItem,
  OverviewResponse,
  ReportItem,
  StateItem,
} from "@/types/api";

interface ImportBatchItem {
  id: string;
  source_name: string;
  file_name: string;
  file_type: string;
  file_size_bytes: number;
  status: string;
  total_rows: number;
  valid_rows: number;
  inserted_rows: number;
  updated_rows: number;
  duplicate_rows: number;
  rejected_rows: number;
  flagged_rows: number;
  summary: { top_errors?: Array<[string, number]>; csv_files_processed?: string[] };
  created_at: string | null;
}

interface RawImportRecordItem {
  id: number;
  row_number: number;
  validation_status: string;
  validation_errors: string[];
  raw_payload: Record<string, unknown>;
}

interface AdminUserItem {
  id: string;
  email: string;
  full_name: string;
  role: string;
  is_active: boolean;
  created_at: string | null;
}

interface AuditActionItem {
  id: number;
  actor_name: string;
  actor_email: string;
  action_type: string;
  entity_type: string;
  summary: string;
  created_at: string | null;
}

interface AdminDashboardResponse extends OverviewResponse {
  admin_scope: { state_id: number | null; district_id: number | null; mandi_id: number | null };
  admin_role: string;
  is_national_scope: boolean;
  can_trigger_national_sync: boolean;
  can_generate_reports: boolean;
  data_quality: {
    total_records: number;
    missing_coordinates_mandis: number;
    flagged_or_pending: number;
  };
}

const ADMIN_ROLES = new Set([
  "mandi_officer",
  "district_officer",
  "state_admin",
  "central_admin",
  "super_admin",
]);

export default function AdminPortalPage() {
  const { user, loading: authLoading, language, t } = useAuth();
  const [tab, setTab] = useState<
    "overview" | "imports" | "anomalies" | "reports" | "mandis" | "users" | "audit"
  >("overview");

  const [dashboard, setDashboard] = useState<AdminDashboardResponse | null>(null);
  const [imports, setImports] = useState<ImportBatchItem[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<string | null>(null);
  const [batchRecordStatus, setBatchRecordStatus] = useState<string>("rejected");
  const [batchRecords, setBatchRecords] = useState<RawImportRecordItem[]>([]);
  const [anomalies, setAnomalies] = useState<AnomalyAlertItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [states, setStates] = useState<StateItem[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);
  const [usersList, setUsersList] = useState<AdminUserItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditActionItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Dataset upload form
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [sourceName, setSourceName] = useState("Andhra Pradesh Government Mandi Dataset");
  const [columnMappingJson, setColumnMappingJson] = useState("");

  // Report form
  const [reportType, setReportType] = useState("daily_mandi_price");
  const [reportFormat, setReportFormat] = useState<"csv" | "xlsx" | "pdf">("csv");
  const [reportStateId, setReportStateId] = useState("");

  // New mandi form
  const [mandiName, setMandiName] = useState("");
  const [mandiStateId, setMandiStateId] = useState("");
  const [mandiDistrictId, setMandiDistrictId] = useState("");

  const isAdmin = Boolean(user && ADMIN_ROLES.has(user.role));

  const loadAdmin = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [dash, anom, sRes] = await Promise.all([
        apiFetch<AdminDashboardResponse>("/api/v1/admin/dashboard"),
        apiFetch<{ items: AnomalyAlertItem[] }>("/api/v1/analytics/anomalies?limit=50"),
        apiFetch<{ items: StateItem[] }>("/api/v1/locations/states"),
      ]);
      setDashboard(dash);
      setAnomalies(anom.items);
      setStates(sRes.items);
      if (dash.can_generate_reports) {
        const rep = await apiFetch<{ items: ReportItem[] }>("/api/v1/admin/reports?limit=25");
        setReports(rep.items);
      }
      if (dash.can_trigger_national_sync) {
        const [impRes, usrRes, audRes] = await Promise.all([
          apiFetch<{ items: ImportBatchItem[] }>("/api/v1/admin/imports?limit=20"),
          apiFetch<{ items: AdminUserItem[] }>("/api/v1/admin/users?limit=50"),
          apiFetch<{ items: AuditActionItem[] }>("/api/v1/admin/audit-actions?limit=40"),
        ]);
        setImports(impRes.items);
        setUsersList(usrRes.items);
        setAuditLogs(audRes.items);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    } finally {
      setLoading(false);
    }
  }, [isAdmin, t]);

  useEffect(() => {
    if (!authLoading) loadAdmin();
  }, [authLoading, loadAdmin]);

  useEffect(() => {
    if (!mandiStateId) {
      setDistricts([]);
      return;
    }
    apiFetch<{ items: DistrictItem[] }>(`/api/v1/locations/districts?state_id=${mandiStateId}`)
      .then((res) => setDistricts(res.items))
      .catch(() => setDistricts([]));
  }, [mandiStateId]);

  const loadBatchRecords = async (batchId: string, status: string) => {
    setSelectedBatchId(batchId);
    setBatchRecordStatus(status);
    try {
      const res = await apiFetch<{ items: RawImportRecordItem[] }>(
        `/api/v1/admin/imports/${batchId}/records?status=${status}&limit=50`
      );
      setBatchRecords(res.items);
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not load batch records.");
    }
  };

  const handleDatasetUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      setError("Please select a .csv or .zip file to upload.");
      return;
    }
    setBusy(true);
    setError(null);
    setActionMsg(null);
    try {
      const token = getStoredToken();
      const form = new FormData();
      form.append("file", uploadFile);
      form.append("source_name", sourceName);
      if (columnMappingJson.trim()) {
        form.append("column_mapping_json", columnMappingJson.trim());
      }
      const res = await fetch(`${getApiBase()}/api/v1/admin/imports/upload`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: form,
      });
      const body = await res.json();
      if (!res.ok) {
        throw new ApiError(res.status, body?.detail || "Upload failed.");
      }
      setActionMsg(
        `Dataset "${body.file_name}" imported (${body.status}): ${body.inserted_rows} inserted, ${body.updated_rows} updated, ${body.duplicate_rows} duplicates, ${body.rejected_rows} rejected, ${body.flagged_rows} flagged.`
      );
      setUploadFile(null);
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Dataset upload failed.");
    } finally {
      setBusy(false);
    }
  };

  const runAnomalyScreening = async () => {
    setBusy(true);
    setActionMsg(null);
    try {
      const res = await apiFetch<{ signals_stored_or_refreshed: number }>(
        "/api/v1/analytics/anomalies/run",
        { method: "POST" }
      );
      setActionMsg(`Anomaly screening completed: ${res.signals_stored_or_refreshed} signals refreshed.`);
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Screening failed.");
    } finally {
      setBusy(false);
    }
  };

  const reviewAnomaly = async (id: number, status: "reviewed" | "dismissed") => {
    try {
      await apiFetch(`/api/v1/analytics/anomalies/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, note: `Marked ${status} from admin dashboard.` }),
      });
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not update anomaly.");
    }
  };

  const generateReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setActionMsg(null);
    try {
      const res = await apiFetch<ReportItem>("/api/v1/admin/reports", {
        method: "POST",
        body: JSON.stringify({
          report_type: reportType,
          format: reportFormat,
          state_id: reportStateId ? Number(reportStateId) : null,
        }),
      });
      setActionMsg(`Report "${res.title}" generated (${res.row_count} rows).`);
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Report generation failed.");
    } finally {
      setBusy(false);
    }
  };

  const downloadReport = async (report: ReportItem) => {
    const token = getStoredToken();
    const url = `${getApiBase()}${report.download_url}`;
    const res = await fetch(url, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      setError("Failed to download report file.");
      return;
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objectUrl;
    a.download = `${report.report_type}.${report.format}`;
    a.click();
    URL.revokeObjectURL(objectUrl);
  };

  const createMandi = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setActionMsg(null);
    try {
      await apiFetch("/api/v1/admin/mandis", {
        method: "POST",
        body: JSON.stringify({
          name: mandiName,
          state_id: Number(mandiStateId),
          district_id: Number(mandiDistrictId),
          is_active: true,
        }),
      });
      setMandiName("");
      setActionMsg("Mandi created and logged in administrative audit trail.");
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not create mandi.");
    } finally {
      setBusy(false);
    }
  };

  const toggleUserActive = async (u: AdminUserItem) => {
    try {
      await apiFetch(`/api/v1/admin/users/${u.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_active: !u.is_active }),
      });
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not update user.");
    }
  };

  if (authLoading) return <LoadingCard />;

  if (!user || !isAdmin) {
    return (
      <div className="max-w-lg mx-auto bg-white border border-[#DCE5DC] rounded-2xl p-8 text-center space-y-4">
        <ShieldCheck className="w-10 h-10 text-[#168447] mx-auto" />
        <h1 className="text-xl font-bold text-[#202820]">{t("navAdmin")}</h1>
        <p className="text-sm text-[#5A665A]">
          Access is restricted to authorized Mandi Officers, District Officers, State Administrators, and Central Administrators.
        </p>
        <Link
          href="/login"
          className="inline-block px-5 py-2.5 rounded-xl bg-[#168447] text-white text-sm font-medium"
        >
          {t("navLogin")} with Admin Account
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#202820] flex items-center gap-2">
            <ShieldCheck className="w-6 h-6 text-[#168447]" />
            <span>MandiMitra {t("navAdmin")}</span>
          </h1>
          <p className="text-sm text-[#5A665A]">
            Role: <strong className="text-[#105C35]">{user.role}</strong> • Scope:{" "}
            {dashboard?.is_national_scope ? "National (All India)" : "Jurisdiction Scoped"}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "overview", label: "Overview" },
            ...(dashboard?.can_trigger_national_sync
              ? [{ id: "imports", label: `Dataset Imports (${imports.length})` }]
              : []),
            { id: "anomalies", label: `Anomalies (${anomalies.length})` },
            { id: "reports", label: "Reports" },
            { id: "mandis", label: "Mandis" },
            ...(dashboard?.can_trigger_national_sync
              ? [
                  { id: "users", label: "Users" },
                  { id: "audit", label: "Audit Logs" },
                ]
              : []),
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                tab === item.id
                  ? "bg-[#168447] text-white"
                  : "bg-white border border-[#DCE5DC] text-[#202820] hover:bg-[#EAF6EE]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadAdmin} />}
      {actionMsg && (
        <div className="bg-[#EAF6EE] border border-[#CBE4D3] text-[#105C35] rounded-xl px-4 py-2.5 text-sm">
          {actionMsg}
        </div>
      )}

      {loading && <LoadingCard />}

      {!loading && dashboard && tab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-4">
              <div className="text-xs text-[#5A665A]">States / UTs</div>
              <div className="text-2xl font-bold text-[#105C35] mt-1">
                {formatNumber(dashboard.counts.states_and_uts_represented, language)}
              </div>
            </div>
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-4">
              <div className="text-xs text-[#5A665A]">Reporting Mandis</div>
              <div className="text-2xl font-bold text-[#105C35] mt-1">
                {formatNumber(dashboard.counts.mandis_reporting, language)}
              </div>
              <div className="text-[11px] text-[#5A665A]">
                Coverage: {dashboard.counts.reporting_coverage_pct}%
              </div>
            </div>
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-4">
              <div className="text-xs text-[#5A665A]">Commodities</div>
              <div className="text-2xl font-bold text-[#105C35] mt-1">
                {formatNumber(dashboard.counts.commodities_reporting, language)}
              </div>
            </div>
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-4">
              <div className="text-xs text-[#5A665A]">Daily Records (Latest)</div>
              <div className="text-2xl font-bold text-[#105C35] mt-1">
                {formatNumber(dashboard.counts.daily_price_records, language)}
              </div>
              <div className="text-[11px] text-[#5A665A]">
                As of {dashboard.reporting_period.latest_market_date || "—"}
              </div>
            </div>
          </div>

          {dashboard.state_statistics.length > 0 && (
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-5 space-y-3">
              <h2 className="font-bold text-[#202820] flex items-center gap-2">
                <BarChart3 className="w-5 h-5 text-[#168447]" />
                <span>Top States by Reporting Mandis</span>
              </h2>
              <div className="w-full h-[280px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={dashboard.state_statistics.slice(0, 12)}
                    margin={{ top: 10, right: 20, left: 0, bottom: 30 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#DCE5DC" />
                    <XAxis dataKey="state_name" tick={{ fontSize: 11 }} angle={-25} textAnchor="end" />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="reporting_mandis" name="Reporting Mandis" fill="#168447" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}

      {!loading && tab === "imports" && (
        <div className="space-y-6">
          <form
            onSubmit={handleDatasetUpload}
            className="bg-white border border-[#DCE5DC] rounded-xl p-5 space-y-4"
          >
            <h2 className="font-bold text-[#202820] flex items-center gap-2">
              <FileUp className="w-5 h-5 text-[#168447]" />
              <span>Controlled Dataset Upload (CSV / ZIP)</span>
            </h2>
            <p className="text-xs text-[#5A665A]">
              Upload manually downloaded government mandi CSV or ZIP files (max 15 MB). No external API calls are made.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#5A665A] mb-1">
                  Dataset File (.csv or .zip)
                </label>
                <input
                  type="file"
                  accept=".csv,.zip"
                  onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                  className="w-full text-sm border border-[#DCE5DC] rounded-lg p-2 bg-[#F7F9F7]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#5A665A] mb-1">
                  Source Name
                </label>
                <input
                  type="text"
                  required
                  value={sourceName}
                  onChange={(e) => setSourceName(e.target.value)}
                  className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A665A] mb-1">
                Optional Column Mapping JSON (if dataset uses custom headers)
              </label>
              <input
                type="text"
                value={columnMappingJson}
                onChange={(e) => setColumnMappingJson(e.target.value)}
                placeholder='e.g. {"market":"APMC_Name","modal_price":"Modal_Rs"}'
                className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={busy || !uploadFile}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#168447] hover:bg-[#105C35] disabled:opacity-50 text-white text-sm font-medium"
            >
              <FileUp className="w-4 h-4" />
              <span>{busy ? "Validating & Importing..." : "Upload & Validate Dataset"}</span>
            </button>
          </form>

          {/* Import History */}
          <div className="bg-white border border-[#DCE5DC] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE5DC] font-bold text-[#202820]">
              Import History &amp; Validation Reports
            </div>
            {imports.length === 0 ? (
              <div className="p-6">
                <EmptyState title="No CSV/ZIP imports uploaded yet" />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-[#F7F9F7] text-[#5A665A] text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3">File / Source</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Inserted</th>
                      <th className="px-4 py-3 text-right">Duplicates</th>
                      <th className="px-4 py-3 text-right">Rejected</th>
                      <th className="px-4 py-3 text-right">Flagged</th>
                      <th className="px-4 py-3 text-right">Inspect</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F4F0]">
                    {imports.map((b) => (
                      <tr key={b.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium">{b.file_name}</div>
                          <div className="text-xs text-[#5A665A]">{b.source_name}</div>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium">{b.status}</td>
                        <td className="px-4 py-3 text-right">{b.total_rows}</td>
                        <td className="px-4 py-3 text-right text-[#105C35] font-semibold">
                          {b.inserted_rows}
                        </td>
                        <td className="px-4 py-3 text-right">{b.duplicate_rows}</td>
                        <td className="px-4 py-3 text-right text-red-700">{b.rejected_rows}</td>
                        <td className="px-4 py-3 text-right text-amber-700">{b.flagged_rows}</td>
                        <td className="px-4 py-3 text-right space-x-1">
                          <button
                            type="button"
                            onClick={() => loadBatchRecords(b.id, "rejected")}
                            className="text-xs text-[#168447] hover:underline"
                          >
                            Rejected
                          </button>
                          <button
                            type="button"
                            onClick={() => loadBatchRecords(b.id, "duplicate")}
                            className="text-xs text-[#5A665A] hover:underline"
                          >
                            Dupes
                          </button>
                          <button
                            type="button"
                            onClick={() => loadBatchRecords(b.id, "flagged")}
                            className="text-xs text-amber-700 hover:underline"
                          >
                            Flagged
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {selectedBatchId && (
            <div className="bg-white border border-[#DCE5DC] rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-sm text-[#202820]">
                  Batch Records ({batchRecordStatus}) — {batchRecords.length} shown
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedBatchId(null)}
                  className="text-xs text-[#5A665A] hover:underline"
                >
                  Close
                </button>
              </div>
              {batchRecords.length === 0 ? (
                <p className="text-xs text-[#5A665A]">No {batchRecordStatus} records in this batch.</p>
              ) : (
                <div className="space-y-2 max-h-80 overflow-y-auto">
                  {batchRecords.map((r) => (
                    <div key={r.id} className="p-3 rounded-lg bg-[#F7F9F7] border border-[#DCE5DC] text-xs">
                      <div className="font-semibold">
                        Row #{r.row_number} — {r.validation_errors.join("; ") || r.validation_status}
                      </div>
                      <div className="text-[11px] font-mono text-[#5A665A] mt-1 break-all">
                        {JSON.stringify(r.raw_payload)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {!loading && tab === "anomalies" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[#5A665A]">
              Statistical signals for administrative review only — never automatically classified as fraud.
            </p>
            {dashboard?.can_trigger_national_sync && (
              <button
                type="button"
                disabled={busy}
                onClick={runAnomalyScreening}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#168447] text-white text-xs font-medium"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Run Screening</span>
              </button>
            )}
          </div>
          {anomalies.length === 0 ? (
            <EmptyState title="No anomaly signals found" />
          ) : (
            <div className="space-y-3">
              {anomalies.map((a) => (
                <div
                  key={a.id}
                  className="bg-white border border-[#DCE5DC] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase ${
                          a.severity === "high"
                            ? "bg-red-100 text-red-800"
                            : a.severity === "medium"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {a.severity}
                      </span>
                      <span className="text-xs font-medium text-[#105C35]">{a.status}</span>
                      <span className="text-xs text-[#5A665A]">{a.market_date}</span>
                    </div>
                    <div className="font-semibold text-sm text-[#202820]">{a.title}</div>
                    <p className="text-xs text-[#5A665A]">{a.explanation}</p>
                  </div>
                  {a.status === "open" && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => reviewAnomaly(a.id, "reviewed")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EAF6EE] text-[#105C35] text-xs font-medium"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Review
                      </button>
                      <button
                        type="button"
                        onClick={() => reviewAnomaly(a.id, "dismissed")}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DCE5DC] text-[#5A665A] text-xs font-medium"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {!loading && tab === "reports" && (
        <div className="space-y-5">
          {!dashboard?.can_generate_reports ? (
            <EmptyState title="Report generation requires State, Central, or Super Admin role" />
          ) : (
            <>
              <form
                onSubmit={generateReport}
                className="bg-white border border-[#DCE5DC] rounded-xl p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
              >
                <div>
                  <label className="block text-xs font-medium text-[#5A665A] mb-1">
                    Report Type
                  </label>
                  <select
                    value={reportType}
                    onChange={(e) => setReportType(e.target.value)}
                    className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
                  >
                    <option value="daily_mandi_price">Daily Mandi Price Report</option>
                    <option value="weekly_market">Weekly Market Report</option>
                    <option value="monthly_agricultural_market">Monthly Market Report</option>
                    <option value="state_price_comparison">State-wise Price Comparison</option>
                    <option value="commodity_price">Commodity-wise Price Report</option>
                    <option value="mandi_reporting_performance">Mandi Reporting Performance</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5A665A] mb-1">Format</label>
                  <select
                    value={reportFormat}
                    onChange={(e) => setReportFormat(e.target.value as "csv" | "xlsx" | "pdf")}
                    className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
                  >
                    <option value="csv">CSV</option>
                    <option value="xlsx">Excel (XLSX)</option>
                    <option value="pdf">PDF</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5A665A] mb-1">
                    State (Optional)
                  </label>
                  <select
                    value={reportStateId}
                    onChange={(e) => setReportStateId(e.target.value)}
                    className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
                  >
                    <option value="">All States</option>
                    {states.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#168447] hover:bg-[#105C35] text-white text-sm font-medium"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Generate Report</span>
                </button>
              </form>

              {reports.length === 0 ? (
                <EmptyState title="No reports generated yet" />
              ) : (
                <div className="bg-white border border-[#DCE5DC] rounded-xl overflow-hidden">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-[#F7F9F7] text-[#5A665A] text-xs uppercase">
                      <tr>
                        <th className="px-4 py-3">Title</th>
                        <th className="px-4 py-3">Format</th>
                        <th className="px-4 py-3 text-right">Rows</th>
                        <th className="px-4 py-3">Created</th>
                        <th className="px-4 py-3 text-right">Download</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0F4F0]">
                      {reports.map((r) => (
                        <tr key={r.id}>
                          <td className="px-4 py-3 font-medium">{r.title}</td>
                          <td className="px-4 py-3 uppercase text-xs">{r.format}</td>
                          <td className="px-4 py-3 text-right">{r.row_count}</td>
                          <td className="px-4 py-3 text-xs text-[#5A665A]">
                            {r.created_at ? new Date(r.created_at).toLocaleString("en-IN") : "—"}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => downloadReport(r)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#EAF6EE] text-[#105C35] text-xs font-medium"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Download
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {!loading && tab === "mandis" && (
        <form
          onSubmit={createMandi}
          className="bg-white border border-[#DCE5DC] rounded-xl p-6 max-w-xl space-y-4"
        >
          <h2 className="font-bold text-lg text-[#202820]">Register New Mandi</h2>
          <div>
            <label className="block text-xs font-medium text-[#5A665A] mb-1">Mandi Name</label>
            <input
              type="text"
              required
              minLength={2}
              value={mandiName}
              onChange={(e) => setMandiName(e.target.value)}
              className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm"
              placeholder="e.g. Guntur Chilli Yard"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#5A665A] mb-1">State</label>
              <select
                required
                value={mandiStateId}
                onChange={(e) => {
                  setMandiStateId(e.target.value);
                  setMandiDistrictId("");
                }}
                className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white"
              >
                <option value="">Select State</option>
                {states.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5A665A] mb-1">District</label>
              <select
                required
                disabled={!mandiStateId}
                value={mandiDistrictId}
                onChange={(e) => setMandiDistrictId(e.target.value)}
                className="w-full rounded-lg border border-[#DCE5DC] px-3 py-2 text-sm bg-white disabled:bg-[#F7F9F7]"
              >
                <option value="">Select District</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#168447] hover:bg-[#105C35] text-white text-sm font-medium"
          >
            <Plus className="w-4 h-4" />
            <span>Add Mandi</span>
          </button>
        </form>
      )}

      {!loading && tab === "users" && (
        <div className="bg-white border border-[#DCE5DC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5DC] flex items-center gap-2 font-bold text-[#202820]">
            <Users className="w-5 h-5 text-[#168447]" />
            <span>User Management ({usersList.length})</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-[#F7F9F7] text-[#5A665A] text-xs uppercase">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F4F0]">
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium">{u.full_name}</td>
                    <td className="px-4 py-3 text-xs text-[#5A665A]">{u.email}</td>
                    <td className="px-4 py-3 text-xs">{u.role}</td>
                    <td className="px-4 py-3 text-xs">
                      <span
                        className={`px-2 py-0.5 rounded-full ${
                          u.is_active ? "bg-[#EAF6EE] text-[#105C35]" : "bg-red-100 text-red-800"
                        }`}
                      >
                        {u.is_active ? "Active" : "Disabled"}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleUserActive(u)}
                        className="text-xs text-[#168447] hover:underline"
                      >
                        {u.is_active ? "Disable" : "Enable"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {!loading && tab === "audit" && (
        <div className="bg-white border border-[#DCE5DC] rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DCE5DC] flex items-center gap-2 font-bold text-[#202820]">
            <History className="w-5 h-5 text-[#168447]" />
            <span>Administrative Audit Logs</span>
          </div>
          <div className="divide-y divide-[#F0F4F0]">
            {auditLogs.map((log) => (
              <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-semibold text-[#202820]">{log.summary}</div>
                  <div className="text-[#5A665A]">
                    {log.actor_name} ({log.actor_email}) • {log.action_type}
                  </div>
                </div>
                <div className="text-[#5A665A]">
                  {log.created_at ? new Date(log.created_at).toLocaleString("en-IN") : "—"}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
