"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  ShieldCheck,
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
import { formatINR, formatNumber } from "@/i18n/translations";
import { apiFetch, ApiError, getApiBase, getStoredToken } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import type {
  AnomalyAlertItem,
  DistrictItem,
  OverviewResponse,
  ReportItem,
  StateItem,
} from "@/types/api";

interface SyncRun {
  id: number;
  source_code: string | null;
  status: string;
  started_at: string | null;
  duration_seconds: number | null;
  records_fetched: number;
  inserted: number;
  updated: number;
  records_rejected: number;
  error_message: string | null;
}

interface AdminDashboardResponse extends OverviewResponse {
  admin_scope: { state_id: number | null; district_id: number | null; mandi_id: number | null };
  admin_role: string;
  is_national_scope: boolean;
  recent_sync_runs: SyncRun[];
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
  const [tab, setTab] = useState<"overview" | "anomalies" | "reports" | "mandis">("overview");

  const [dashboard, setDashboard] = useState<AdminDashboardResponse | null>(null);
  const [anomalies, setAnomalies] = useState<AnomalyAlertItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [states, setStates] = useState<StateItem[]>([]);
  const [districts, setDistricts] = useState<DistrictItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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

  const triggerSync = async () => {
    setBusy(true);
    setActionMsg(null);
    setError(null);
    try {
      const res = await apiFetch<{ status: string; inserted: number; records_fetched: number }>(
        "/api/v1/admin/sync/ogd",
        { method: "POST" }
      );
      setActionMsg(
        `Sync finished (${res.status}): fetched ${res.records_fetched}, inserted ${res.inserted} records.`
      );
      await loadAdmin();
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Sync failed.");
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

  if (authLoading) return <LoadingCard />;

  if (!user || !isAdmin) {
    return (
      <div className="max-w-lg mx-auto bg-white border border-[#DCE5DC] rounded-2xl p-8 text-center space-y-4">
        <ShieldCheck className="w-10 h-10 text-[#168447] mx-auto" />
        <h1 className="text-xl font-bold text-[#202820]">Government Administration Portal</h1>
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
            <span>Government Administration Portal</span>
          </h1>
          <p className="text-sm text-[#5A665A]">
            Role: <strong className="text-[#105C35]">{user.role}</strong> • Scope:{" "}
            {dashboard?.is_national_scope ? "National (All India)" : "Jurisdiction Scoped"}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "overview", label: "Overview & Sync" },
            { id: "anomalies", label: `Anomalies (${anomalies.length})` },
            { id: "reports", label: "Reports" },
            { id: "mandis", label: "Mandis" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id as typeof tab)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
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
          {/* KPIs */}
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

          {/* State Breakdown Chart */}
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
                    <XAxis
                      dataKey="state_name"
                      tick={{ fontSize: 11 }}
                      angle={-25}
                      textAnchor="end"
                    />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="reporting_mandis" name="Reporting Mandis" fill="#168447" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Sync Runs */}
          <div className="bg-white border border-[#DCE5DC] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#DCE5DC] flex items-center justify-between">
              <h2 className="font-bold text-[#202820]">Data Synchronization Status</h2>
              {dashboard.can_trigger_national_sync && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={triggerSync}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#168447] hover:bg-[#105C35] disabled:opacity-60 text-white text-xs font-medium"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${busy ? "animate-spin" : ""}`} />
                  <span>Sync data.gov.in Now</span>
                </button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#F7F9F7] text-[#5A665A] text-xs uppercase">
                  <tr>
                    <th className="px-4 py-3">Source</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Fetched</th>
                    <th className="px-4 py-3 text-right">Inserted</th>
                    <th className="px-4 py-3 text-right">Rejected</th>
                    <th className="px-4 py-3">Started</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F4F0]">
                  {dashboard.recent_sync_runs.map((run) => (
                    <tr key={run.id}>
                      <td className="px-4 py-3 font-medium">{run.source_code || "—"}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            run.status === "success"
                              ? "bg-[#EAF6EE] text-[#105C35]"
                              : run.status === "failed"
                              ? "bg-red-100 text-red-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {run.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">{run.records_fetched}</td>
                      <td className="px-4 py-3 text-right">{run.inserted}</td>
                      <td className="px-4 py-3 text-right">{run.records_rejected}</td>
                      <td className="px-4 py-3 text-xs text-[#5A665A]">
                        {run.started_at ? new Date(run.started_at).toLocaleString("en-IN") : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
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
            <EmptyState
              title="Report generation requires State, Central, or Super Admin role"
              description="Your current role can view dashboards and anomalies within your assigned scope."
            />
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
    </div>
  );
}
