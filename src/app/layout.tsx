import type { Metadata, Viewport } from "next";
import { LibraryProvider } from "@/components/library-context";
import "./globals.css";
export const metadata: Metadata = {
  metadataBase: new URL("http://bitv.surge.sh"),
  title: "Bitv — Sua biblioteca. Do seu jeito.",
  description:
    "Seu espaço para filmes, séries e TV ao vivo. Conecte sua própria playlist e dê o play.",
  robots: { index: false, follow: false },
  openGraph: {
    type: "website",
    locale: "pt_BR",
    url: "http://bitv.surge.sh/",
    siteName: "Bitv",
    title: "Bitv — Sua biblioteca. Do seu jeito.",
    description:
      "Filmes, séries e TV ao vivo. Conecte sua playlist e dê o play.",
    images: [
      {
        url: "/share/bitv-v1.png",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "Bitv — Sua biblioteca. Do seu jeito. Filmes, séries e TV ao vivo.",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Bitv — Sua biblioteca. Do seu jeito.",
    description:
      "Filmes, séries e TV ao vivo. Conecte sua playlist e dê o play.",
    images: ["/share/bitv-v1.png"],
  },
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
