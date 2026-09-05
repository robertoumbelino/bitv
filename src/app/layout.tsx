import type { Metadata, Viewport } from "next";
import { LibraryProvider } from "@/components/library-context";
import "./globals.css";
export const metadata: Metadata = {
  title: "Bitv — Sua biblioteca. Do seu jeito.",
  description:
    "Seu espaço para filmes, séries e TV ao vivo. Conecte sua própria playlist e dê o play.",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = {
  themeColor: "#090b0d",
  width: "device-width",
  initialScale: 1,
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" data-scroll-behavior="smooth">
      <body>
        <LibraryProvider>{children}</LibraryProvider>
      </body>
    </html>
  );
}
