import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import { ThemeProvider } from "@/components/shell/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { ConfirmHost } from "@/components/confirm-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ServiceWorkerRegister } from "@/components/shell/sw-register";
import "./globals.css";

const ui = Inter({ variable: "--font-ui", subsets: ["latin"] });
const code = JetBrains_Mono({ variable: "--font-code", subsets: ["latin"] });
const reading = Source_Serif_4({ variable: "--font-reading", subsets: ["latin"], style: ["normal", "italic"] });

// Every screen is per-user (session cookies), so render on demand.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Paperyth", template: "%s · Paperyth" },
  description: "Turn a research idea into a long, cited review of real papers, from any field.",
  applicationName: "Paperyth",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Paperyth", statusBarStyle: "default" },
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf7f0" },
    { media: "(prefers-color-scheme: dark)", color: "#14161c" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${ui.variable} ${code.variable} ${reading.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">
        <a href="#main" className="sr-only z-50 rounded-md bg-background px-3 py-2 font-mono text-xs focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:ring-2 focus:ring-ring">
          Skip to content
        </a>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster position="bottom-right" />
          <ConfirmHost />
        </ThemeProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
