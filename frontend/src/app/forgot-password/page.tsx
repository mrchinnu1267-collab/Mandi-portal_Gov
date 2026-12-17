"use client";

import React, { useState } from "react";
import Link from "next/link";
import { KeyRound } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [token, setToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [step, setStep] = useState<"request" | "reset" | "done">("request");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string; reset_token?: string }>(
        "/api/v1/auth/forgot-password",
        {
          method: "POST",
          body: JSON.stringify({ email }),
        }
      );
      setMessage(res.message);
      if (res.reset_token) {
        setToken(res.reset_token);
      }
      setStep("reset");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not process request.");
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiFetch("/api/v1/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, new_password: newPassword }),
      });
      setStep("done");
    } catch (err) {
      setError(err instanceof ApiError ? err.detail : "Could not reset password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="max-w-md mx-auto py-8">
      <div className="bg-white border border-[#DCE5DC] rounded-2xl p-6 sm:p-8 shadow-xs">
        <div className="flex items-center gap-2.5 mb-2">
          <div className="w-9 h-9 rounded-lg bg-[#EAF6EE] text-[#168447] flex items-center justify-center">
            <KeyRound className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-[#202820]">Reset Password</h1>
        </div>

        {error && (
          <div className="my-3 rounded-lg bg-red-50 border border-red-200 text-red-800 px-3.5 py-2.5 text-sm">
            {error}
          </div>
        )}
        {message && (
          <div className="my-3 rounded-lg bg-[#EAF6EE] border border-[#CBE4D3] text-[#105C35] px-3.5 py-2.5 text-sm">
            {message}
          </div>
        )}

        {step === "request" && (
          <form onSubmit={handleRequest} className="space-y-4 mt-4">
            <div>
              <label className="block text-sm font-medium mb-1">Registered Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-[#DCE5DC] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#168447]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-lg bg-[#168447] hover:bg-[#105C35] text-white font-medium text-sm"
            >
              {busy ? "Sending..." : "Request Reset"}
            </button>
          </form>
        )}

        {step === "reset" && (
          <form onSubmit={handleReset} className="space-y-4 mt-4">
            <div>
              <label className="block text-sm font-medium mb-1">Reset Token</label>
              <input
                type="text"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
                className="w-full rounded-lg border border-[#DCE5DC] px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-[#168447]"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">New Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-lg border border-[#DCE5DC] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#168447]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-lg bg-[#168447] hover:bg-[#105C35] text-white font-medium text-sm"
            >
              {busy ? "Updating..." : "Update Password"}
            </button>
          </form>
        )}

        {step === "done" && (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-[#202820]">
              Your password has been updated. You can now sign in with your new password.
            </p>
            <Link
              href="/login"
              className="block text-center w-full py-2.5 rounded-lg bg-[#168447] hover:bg-[#105C35] text-white font-medium text-sm"
            >
              Go to Sign In
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
