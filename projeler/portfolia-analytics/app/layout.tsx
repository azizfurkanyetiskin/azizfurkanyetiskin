import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Portfolia | Portföy Takibi ve Analiz",
  description: "Varlık takibi, güncel kripto fiyatları, risk analizleri ve portföy içgörüleri tek panelde.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
