"use client";

import React from "react";
import { AlertCircle, Clock, Inbox, Loader2 } from "lucide-react";

export function LoadingCard({ label = "Loading market data..." }: { label?: string }) {
  return (
    <div className="bg-white border border-[#DCE5DC] rounded-xl p-8 flex flex-col items-center justify-center gap-3 text-sm text-[#5A665A]">
      <Loader2 className="w-6 h-6 text-[#168447] animate-spin" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="bg-red-50 border border-red-200 text-red-900 rounded-xl p-4 flex items-start justify-between gap-3 text-sm">
      <div className="flex items-start gap-2.5">
        <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="px-3 py-1 rounded-lg bg-white border border-red-200 text-red-800 text-xs font-medium hover:bg-red-100 shrink-0"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="bg-white border border-[#DCE5DC] rounded-xl p-8 text-center flex flex-col items-center gap-2">
      <Inbox className="w-8 h-8 text-[#5A665A]" />
      <p className="font-semibold text-[#202820]">{title}</p>
      {description && <p className="text-sm text-[#5A665A] max-w-md">{description}</p>}
    </div>
  );
}

export function DataFreshnessBadge({
  label,
  dateStr,
  cached = false,
}: {
  label?: string;
  dateStr?: string | null;
  cached?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${
        cached
          ? "bg-amber-100 text-amber-900 border border-amber-300"
          : "bg-[#EAF6EE] text-[#105C35] border border-[#CBE4D3]"
      }`}
    >
      <Clock className="w-3.5 h-3.5" />
      <span>
        {cached ? "Cached Offline" : label || "Daily Reported"}
        {dateStr ? ` • ${dateStr}` : ""}
      </span>
    </span>
  );
}
