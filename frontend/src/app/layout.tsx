import type { Metadata, Viewport } from "next";
import "@/styles/globals.css";
import { AuthProvider } from "@/lib/auth-context";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "MandiMitra | Agricultural Market Price Intelligence",
  description:
    "Check reported mandi prices across Andhra Pradesh and India, compare markets, track historical trends, and estimate net selling realization.",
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
