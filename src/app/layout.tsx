import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.UPLINK_BRIDGE_URL || "https://t1jnh88qpc81-d.space-z.ai",
  ),
  title: "Uplink - live Roblox executor bridge",
  description:
    "A real-time bridge between Roblox executors and the web. Connect an agent, watch it work your live session.",
  openGraph: {
    title: "Uplink",
    description: "A real-time bridge between Roblox executors and the web.",
    images: ["/og.png"],
  },
  twitter: {
    card: "summary",
    title: "Uplink",
    description: "A real-time bridge between Roblox executors and the web.",
    images: ["/og.png"],
  },
  icons: {
    icon: [
      { url: "/logo.svg", type: "image/svg+xml" },
      { url: "/icon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrains.variable}`}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
