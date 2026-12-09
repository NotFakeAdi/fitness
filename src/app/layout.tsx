import type { Metadata, Viewport } from "next";
import { Manrope } from "next/font/google";
import "./globals.css";
import { AppShell } from "@/components/shell/app-shell";

const manrope = Manrope({ variable: "--font-manrope", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Dusk", template: "%s · Dusk" },
  description: "Personal training, food and progress log.",
  applicationName: "Dusk",
  appleWebApp: { capable: true, title: "Dusk", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#21152B",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${manrope.variable} h-full antialiased`}>
      <body className="min-h-full app-backdrop">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
