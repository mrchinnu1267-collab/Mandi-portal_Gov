"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, X } from "lucide-react";

export interface SearchableOption {
  value: string;
  label: string;
  sublabel?: string;
}

interface SearchableSelectProps {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  allLabel?: string;
  disabled?: boolean;
  allowAll?: boolean;
}

export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = "Select...",
  searchPlaceholder = "Type to search...",
  allLabel = "All",
  disabled = false,
  allowAll = true,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 20);
    } else {
      setQuery("");
    }
  }, [open]);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 120);
    return options
      .filter(
        (o) =>
          o.label.toLowerCase().includes(q) ||
          (o.sublabel && o.sublabel.toLowerCase().includes(q))
      )
      .slice(0, 120);
  }, [options, query]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-2 rounded-lg border border-[#DCE5DC] bg-white px-3 py-2 text-sm text-left hover:border-[#168447] disabled:bg-[#F7F9F7] disabled:opacity-60"
      >
        <span className="truncate text-[#202820]">
          {selectedOption ? selectedOption.label : allowAll ? allLabel : placeholder}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {value && allowAll && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.stopPropagation();
                  onChange("");
                }
              }}
              className="p-0.5 rounded hover:bg-[#EAF6EE] text-[#5A665A]"
              aria-label="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown className="w-4 h-4 text-[#5A665A]" />
        </div>
      </button>

      {open && !disabled && (
        <div className="absolute z-40 mt-1 w-full min-w-[220px] rounded-xl border border-[#DCE5DC] bg-white shadow-lg overflow-hidden">
          <div className="p-2 border-b border-[#F0F4F0] flex items-center gap-2 bg-[#F7F9F7]">
            <Search className="w-4 h-4 text-[#5A665A] shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full bg-transparent text-sm focus:outline-none text-[#202820]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="text-[#5A665A] hover:text-[#202820]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <div className="max-h-60 overflow-y-auto divide-y divide-[#F7F9F7]">
            {allowAll && (
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                }}
                className={`w-full text-left px-3 py-2 text-sm hover:bg-[#EAF6EE] ${
                  value === "" ? "bg-[#EAF6EE] font-semibold text-[#105C35]" : "text-[#202820]"
                }`}
              >
                {allLabel}
              </button>
            )}
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-xs text-center text-[#5A665A]">No matches found</div>
            ) : (
              filtered.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 text-sm hover:bg-[#EAF6EE] ${
                    value === opt.value
                      ? "bg-[#EAF6EE] font-semibold text-[#105C35]"
                      : "text-[#202820]"
                  }`}
                >
                  <div className="truncate">{opt.label}</div>
                  {opt.sublabel && (
                    <div className="text-[11px] text-[#5A665A] truncate">{opt.sublabel}</div>
                  )}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
