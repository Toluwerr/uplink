import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Uplink — Your session, connected",
  description:
    "A focused workspace for your Roblox clients, tools, and AI agents.",
  icons: { icon: "/favicon.svg" },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
