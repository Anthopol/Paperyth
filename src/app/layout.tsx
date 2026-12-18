import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Source_Serif_4 } from "next/font/google";
import { ThemeProvider } from "@/components/shell/theme-provider";
import { Toaster } from "@/components/ui/sonner";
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
  description: "Turn a research idea into a long, cited synthesis of real art research papers.",
  applicationName: "Paperyth",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Paperyth", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" },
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
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <TooltipProvider>{children}</TooltipProvider>
          <Toaster position="bottom-right" />
        </ThemeProvider>
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
