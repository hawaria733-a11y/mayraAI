import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Mayra AI",
  description: "A fast Mayra AI chat experience with Gemma 4 preference, deep-thinking UI, and realtime streaming.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
