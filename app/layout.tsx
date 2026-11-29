import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "Uplink",
  description: "Live Roblox sessions and agent connections.",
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
