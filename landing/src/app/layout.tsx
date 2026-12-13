import type { Metadata } from "next";
import Script from "next/script";
import { GA_MEASUREMENT_ID } from "@/lib/analytics";
import "./globals.css";

export const metadata: Metadata = {
  title: "DevVault — Developer CLI & Code Notebook with Embedded REST API",
  description:
    "The offline-first personal notebook, cheat sheet, and command vault for developers, sysadmins, and terminal hackers. Parameterized templates, app-wide environments, interactive terminal emulation, and embedded REST API server.",
  metadataBase: new URL("https://dv.01a.in"),
  icons: {
    icon: "/favicon.png",
    apple: "/icon.png",
  },
  openGraph: {
    title: "DevVault — The Command & Code Vault for Terminal Hackers",
    description:
      "Parameterized templates, app-wide environments, interactive terminal emulator, and an embedded zero-dependency REST API server. Linux, Windows, macOS, Mobile, and Web.",
    url: "https://dv.01a.in",
    siteName: "DevVault",
    images: [
      {
        url: "/icon.png",
        width: 512,
        height: 512,
        alt: "DevVault Logo",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "DevVault — Developer CLI & Code Notebook",
    description:
      "The offline-first personal notebook, cheat sheet, and command vault with embedded REST API server.",
    images: ["/icon.png"],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark scroll-smooth">
      <body className="min-h-screen bg-[#07090e] text-slate-100 antialiased selection:bg-emerald-500/30 selection:text-emerald-300">
        {children}
        <Script
          src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`}
          strategy="afterInteractive"
        />
        <Script id="google-analytics" strategy="afterInteractive">
          {`window.dataLayer = window.dataLayer || [];
function gtag(){window.dataLayer.push(arguments);}
window.gtag = window.gtag || gtag;
gtag('js', new Date());
gtag('config', '${GA_MEASUREMENT_ID}');`}
        </Script>
      </body>
    </html>
  );
}
