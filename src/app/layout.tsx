import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Dusk", template: "%s · Dusk" },
  description: "Personal training, food and progress log.",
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
