import type { Metadata, Viewport } from "next";
import { Noto_Sans_Bengali } from "next/font/google";
import { CONFIG } from "@/lib/config";
import "./globals.css";

const bangla = Noto_Sans_Bengali({
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-bangla",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(CONFIG.siteUrl),
  title: {
    default: "Ramadan Calendar — বাংলাদেশের ৬৪ জেলার সেহরি ও ইফতারের সময়",
    template: "%s | Ramadan Calendar",
  },
  description:
    "বাংলাদেশের সব ৬৪ জেলার সেহরি ও ইফতারের সময়, লাইভ কাউন্টডাউন, ইফতার ঢেউয়ের ম্যাপ, ৩০ দিনের সূচি আর শেয়ার কার্ড।",
  keywords: ["রমজান", "সেহরি", "ইফতার", "Ramadan Calendar", "Sehri", "Iftar", "Bangladesh"],
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png?v=2", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/icon-192.png?v=2", sizes: "192x192" }],
  },
  openGraph: {
    title: "Ramadan Calendar — সেহরি ও ইফতারের সময়",
    description: "বাংলাদেশের ৬৪ জেলার সেহরি-ইফতারের সময় ও লাইভ কাউন্টডাউন।",
    type: "website",
    locale: "bn_BD",
  },
  twitter: { card: "summary" },
};

export const viewport: Viewport = {
  themeColor: "#0b2931",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="bn" className={bangla.variable}>
      <body>{children}</body>
    </html>
  );
}
