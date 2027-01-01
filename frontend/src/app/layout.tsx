import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  title: "RepoMap — Architectural Dependency & Blast-Radius Explorer",
  description:
    "Map any public GitHub codebase, inspect dependency hotspots, and preview multi-hop blast radii before editing.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body
        className={`${inter.variable} ${jetbrainsMono.variable} min-h-screen w-full overflow-x-hidden bg-[#09090B] font-sans text-[#F3F3EF] antialiased selection:bg-[#2563EB]/30 selection:text-[#F3F3EF]`}
      >
        {children}
      </body>
    </html>
  );
}
