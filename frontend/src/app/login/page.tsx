"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { LogIn } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { ApiError } from "@/lib/api";

const loginSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

type LoginValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const { login, t } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginValues) => {
    setServerError(null);
    try {
      const user = await login(values.email, values.password);
      if (["mandi_officer", "district_officer", "state_admin", "central_admin", "super_admin"].includes(user.role)) {
        router.push("/admin");
      } else {
        router.push("/");
      }
    } catch (err) {
      setServerError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    }
  };

  return (
    <div className="max-w-md mx-auto py-8">
      <div className="bg-white border border-[#DCE5DC] rounded-2xl p-6 sm:p-8 shadow-xs">
        <div className="flex items-center gap-2.5 mb-2">
          <div className="w-9 h-9 rounded-lg bg-[#EAF6EE] text-[#168447] flex items-center justify-center">
            <LogIn className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-[#202820]">{t("navLogin")}</h1>
        </div>
        <p className="text-sm text-[#5A665A] mb-6">
          Sign in to manage favorite commodities, price alerts, and role-based dashboards.
        </p>

        {serverError && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-800 px-3.5 py-2.5 text-sm">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[#202820] mb-1">Email</label>
            <input
              type="email"
              autoComplete="email"
              {...register("email")}
              className="w-full rounded-lg border border-[#DCE5DC] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#168447]"
              placeholder="farmer@example.com"
            />
            {errors.email && <p className="text-xs text-red-600 mt-1">{errors.email.message}</p>}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-sm font-medium text-[#202820]">Password</label>
              <Link href="/forgot-password" className="text-xs text-[#168447] hover:underline">
                Forgot password?
              </Link>
            </div>
            <input
              type="password"
              autoComplete="current-password"
              {...register("password")}
              className="w-full rounded-lg border border-[#DCE5DC] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#168447]"
            />
            {errors.password && (
              <p className="text-xs text-red-600 mt-1">{errors.password.message}</p>
            )}
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 rounded-lg bg-[#168447] hover:bg-[#105C35] disabled:opacity-60 text-white font-medium text-sm transition-colors"
          >
            {isSubmitting ? "Signing in..." : t("navLogin")}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-[#5A665A]">
          New to {t("appName")}?{" "}
          <Link href="/register" className="text-[#168447] font-medium hover:underline">
            {t("navRegister")}
          </Link>
        </p>
      </div>
    </div>
  );
}
