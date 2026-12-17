"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { UserPlus } from "lucide-react";
import { LANGUAGES } from "@/i18n/translations";
import { useAuth } from "@/lib/auth-context";
import { ApiError } from "@/lib/api";
import type { LanguageCode } from "@/types/api";

const registerSchema = z.object({
  full_name: z.string().min(2, "Enter your full name").max(120),
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
  preferred_language: z.string().min(2),
});

type RegisterValues = z.infer<typeof registerSchema>;

export default function RegisterPage() {
  const router = useRouter();
  const { register: registerUser, language, t } = useAuth();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { preferred_language: language },
  });

  const onSubmit = async (values: RegisterValues) => {
    setServerError(null);
    try {
      await registerUser({
        full_name: values.full_name,
        email: values.email,
        password: values.password,
        preferred_language: values.preferred_language as LanguageCode,
      });
      router.push("/profile");
    } catch (err) {
      setServerError(err instanceof ApiError ? err.detail : t("errorGeneric"));
    }
  };

  return (
    <div className="max-w-md mx-auto py-8">
      <div className="bg-white border border-[#DCE5DC] rounded-2xl p-6 sm:p-8 shadow-xs">
        <div className="flex items-center gap-2.5 mb-2">
          <div className="w-9 h-9 rounded-lg bg-[#EAF6EE] text-[#168447] flex items-center justify-center">
            <UserPlus className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-bold text-[#202820]">{t("navRegister")}</h1>
        </div>
        <p className="text-sm text-[#5A665A] mb-6">
          Create a farmer account to save your location, favorite crops, and price alerts.
        </p>

        {serverError && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 text-red-800 px-3.5 py-2.5 text-sm">
            {serverError}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-[#202820] mb-1">Full Name</label>
            <input
              type="text"
              {...register("full_name")}
              className="w-full rounded-lg border border-[#DCE5DC] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#168447]"
              placeholder="Ramesh Kumar"
            />
            {errors.full_name && (
              <p className="text-xs text-red-600 mt-1">{errors.full_name.message}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-[#202820] mb-1">Email</label>
            <input
              type="email"
              {...register("email")}
              className="w-full rounded-lg border border-[#DCE5DC] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#168447]"
              placeholder="ramesh@example.com"
            />
            {errors.email && <p className="text-xs text-red-600 mt-1">{errors.email.message}</p>}
          </div>

          <div>
            <label className="block text-sm font-medium text-[#202820] mb-1">Password</label>
            <input
              type="password"
              {...register("password")}
              className="w-full rounded-lg border border-[#DCE5DC] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#168447]"
              placeholder="At least 8 characters"
            />
            {errors.password && (
              <p className="text-xs text-red-600 mt-1">{errors.password.message}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-[#202820] mb-1">
              Preferred Language
            </label>
            <select
              {...register("preferred_language")}
              className="w-full rounded-lg border border-[#DCE5DC] px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-[#168447]"
            >
              {LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.nativeLabel} ({lang.label})
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 rounded-lg bg-[#168447] hover:bg-[#105C35] disabled:opacity-60 text-white font-medium text-sm transition-colors"
          >
            {isSubmitting ? "Creating account..." : t("navRegister")}
          </button>
        </form>

        <p className="mt-5 text-center text-sm text-[#5A665A]">
          Already registered?{" "}
          <Link href="/login" className="text-[#168447] font-medium hover:underline">
            {t("navLogin")}
          </Link>
        </p>
      </div>
    </div>
  );
}
