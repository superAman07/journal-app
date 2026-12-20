import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { MobileNav } from "@/components/layout/mobile-nav";
import { Providers } from "@/components/providers/providers";
import { CommandPalette } from "@/components/ui/command-palette";
import { TraderGuardrail } from "@/components/guardrail/trader-guardrail";
import { auth } from "@/lib/auth";
import {
  getFounderDeskPath,
  getUserEntitlements,
} from "@/lib/services/subscription-service";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Trading OS — Advanced Journal & Performance Engine",
  description:
    "Production-grade trading journal with performance analytics, trading DNA profiling, psychology tracker, AI coach, and rule enforcement for discretionary traders.",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"),
  icons: {
    icon: "/favicon.ico",
  },
  openGraph: {
    title: "Trading OS — Advanced Journal & Performance Engine",
    description: "Your personal trading journal, analytics engine, and AI performance coach.",
    type: "website",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const session = await auth();
  const entitlements = session?.user?.id
    ? await getUserEntitlements(session.user.id)
    : null;
  const isPro = entitlements?.isPro ?? false;
  const founderPath = getFounderDeskPath(session?.user?.email);

  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning data-scroll-behavior="smooth">
      <body className="min-h-screen flex overflow-x-hidden">
        <Providers>
          {/* Desktop Sidebar */}
          <Sidebar isPro={isPro} founderPath={founderPath} />

          {/* Main Content Area */}
          <div className="flex-1 flex flex-col min-w-0 max-w-full min-h-screen overflow-x-hidden">
            <Header isPro={isPro} founderPath={founderPath} />
            <main className="flex-1 px-2.5 py-2.5 sm:px-4 sm:py-5 md:px-6 md:py-6 lg:px-8 lg:py-8 overflow-y-auto overflow-x-hidden has-bottom-nav lg:pb-8">
              <div className="max-w-6xl mx-auto w-full min-w-0 page-enter">
                {children}
              </div>
            </main>
          </div>

          {/* Mobile Bottom Navigation */}
          <MobileNav isPro={isPro} founderPath={founderPath} />

          {/* Global Command Palette (Ctrl+K) */}
          <CommandPalette />

          {/* Floating Persistent Trader Guardrail */}
          <TraderGuardrail />
        </Providers>
      </body>
    </html>
  );
}
