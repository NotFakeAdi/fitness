import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

const SITE_URL = process.env.VERCEL_PROJECT_PRODUCTION_URL
  ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  : "http://localhost:3101";
const SHARE_TITLE = "Dusk: train, eat, progress";
const SHARE_DESCRIPTION =
  "Your workouts, food and body progress in one private app. Live workout logger with rest timers and a plate calculator, macros with barcode scanning, progress charts. Works offline.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: "Dusk", template: "%s · Dusk" },
  description: SHARE_DESCRIPTION,
  openGraph: { type: "website", siteName: "Dusk", title: SHARE_TITLE, description: SHARE_DESCRIPTION, url: "/" },
  twitter: { card: "summary_large_image", title: SHARE_TITLE, description: SHARE_DESCRIPTION },
  applicationName: "Dusk",
  appleWebApp: { capable: true, title: "Dusk", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#141716",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full app-backdrop">
        {children}
      </body>
    </html>
  );
}
