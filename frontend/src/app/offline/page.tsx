"use client";

import React from "react";
import Link from "next/link";
import { WifiOff } from "lucide-react";

export default function OfflinePage() {
  return (
    <div className="max-w-md mx-auto py-12 text-center bg-white border border-[#DCE5DC] rounded-2xl p-8 space-y-4">
      <WifiOff className="w-10 h-10 text-[#E9A23B] mx-auto" />
      <h1 className="text-xl font-bold text-[#202820]">You are currently offline</h1>
      <p className="text-sm text-[#5A665A]">
        Cached mandi prices and recently viewed commodities remain available on the Dashboard and Mandi Prices pages.
      </p>
      <Link
        href="/"
        className="inline-block px-5 py-2.5 rounded-xl bg-[#168447] text-white text-sm font-medium"
      >
        Return to Dashboard
      </Link>
    </div>
  );
}
