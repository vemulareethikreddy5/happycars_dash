import type { Metadata } from "next";
import { MobileLifecycle } from "../ui/InstallApp";
import "./globals.css";
export const metadata: Metadata = {
  title: "Happy Cars Hyderabad · Fleet desk",
  description: "Private self-drive fleet operations in Madhapur, Hyderabad.",
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.svg", apple: "/pwa/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Happy Cars", statusBarStyle: "default" },
};
export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#F8C907",
  viewportFit: "cover",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en-IN">
      <head><link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" /></head>
      <body><MobileLifecycle />{children}</body>
    </html>
  );
}
