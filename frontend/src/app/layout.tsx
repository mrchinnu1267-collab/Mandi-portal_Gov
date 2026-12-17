import type { Metadata, Viewport } from "next";
import "@/styles/globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "Bharat Mandi Connect | Agricultural Market Price Intelligence",
  description:
    "Check daily reported Indian mandi prices, compare nearby APMCs, track historical price trends, and estimate net selling proceeds.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#168447",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
