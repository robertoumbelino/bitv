"use client";
import Link from "@/lib/navigation";
import { useHash, usePathname, useRouter } from "@/lib/navigation";
import { useEffect } from "react";
import dynamic from "next/dynamic";
import { LoadingSkeleton } from "./loading-skeleton";
import {
  Search,
  Settings,
  Check,
  X,
  Home as HomeIcon,
  Radio,
  Film,
  Tv,
  Bookmark,
} from "lucide-react";
import {
  useRemoteNavigation,
  useRemotePageFocus,
} from "./use-remote-navigation";
import { Brand } from "./brand";
import { sharePrefix } from "@/lib/share";
import { invitationFromRoute } from "@/lib/together-link";
import { LibraryProvider, useLibrary } from "./library-context";
import { Onboarding } from "@/features/onboarding";
import { Home } from "@/features/home";
import { Catalog } from "@/features/catalog";
import { Detail } from "@/features/detail";
const Watch = dynamic(
  () => import("@/features/watch").then((module) => module.Watch),
  { loading: () => <LoadingSkeleton /> },
);
const SharedWatch = dynamic(
  () => import("@/features/shared-watch").then((module) => module.SharedWatch),
  { loading: () => <div className="app-loading">Carregando transmissão…</div> },
);
const Live = dynamic(
  () => import("@/features/live").then((module) => module.Live),
  { loading: () => <LoadingSkeleton /> },
);
import { Settings as SettingsPage } from "@/features/settings";
const nav = [
  { href: "/", label: "Início", icon: HomeIcon },
  { href: "/live", label: "TV ao vivo", icon: Radio },
  { href: "/movies", label: "Filmes", icon: Film },
  { href: "/series", label: "Séries", icon: Tv },
  { href: "/favorites", label: "Minha lista", icon: Bookmark },
];
export function AppShell() {
  useRemoteNavigation();
  const hash = useHash();
  const path = usePathname();
  if (hash === null) return <div className="app-loading">Carregando Bitv…</div>;
  const invitation = invitationFromRoute(path, hash);
  if (hash.startsWith(sharePrefix) || invitation !== undefined)
    return (
      <SharedWatch
        key={invitation ?? hash}
        hash={hash}
        invitationCode={invitation}
      />
    );
  return (
    <LibraryProvider>
      <LibraryShell />
    </LibraryProvider>
  );
}
function LibraryShell() {
  const path = usePathname(),
    router = useRouter();
  const { ready, library, notice, clearNotice } = useLibrary();
  useRemotePageFocus(library?.sourceId);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(clearNotice, 5000);
    return () => clearTimeout(id);
  }, [notice, clearNotice]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        router.push("/search");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [router]);
  if (!ready)
    return (
      <div className="app-loading">
        <Brand />
        <div className="loading-bar" />
        <span>Preparando seu espaço…</span>
      </div>
    );
  if (!library) return <Onboarding />;
  const parts = path.split("/").filter(Boolean);
  const id = parts[1] ? decodeURIComponent(parts[1]) : "";
  let content;
  switch (parts[0]) {
    case undefined:
      content = <Home />;
      break;
    case "movies":
      content = <Catalog key="movies" kind="movie" />;
      break;
    case "series":
      content = <Catalog key="series" kind="series" />;
      break;
    case "search":
      content = <Catalog key="search" search />;
      break;
    case "favorites":
      content = <Catalog key="favorites" favoritesOnly />;
      break;
    case "title":
      content = <Detail key={id} id={id} />;
      break;
    case "watch":
      content = <Watch key={id} id={id} />;
      break;
    case "live":
      content = <Live />;
      break;
    case "settings":
      content = <SettingsPage />;
      break;
    default:
      content = (
        <div className="empty-state">
          <h1>Essa página saiu de cena.</h1>
          <Link className="button primary" href="/">
            Voltar ao início
          </Link>
        </div>
      );
  }
  return (
    <div className="app">
      <a className="skip-link" href="#main">
        Pular para o conteúdo
      </a>
      <header className="app-header">
        <Brand />
        <nav aria-label="Navegação principal">
          {nav.map((n) => (
            <Link
              href={n.href}
              key={n.href}
              className={path === n.href ? "active" : ""}
              aria-current={path === n.href ? "page" : undefined}
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="header-actions">
          <Link
            href="/search"
            className={`icon-button ${path === "/search" ? "active" : ""}`}
            aria-label="Buscar"
            title="Buscar (⌘K)"
          >
            <Search size={22} />
          </Link>
          <span className="header-divider" />
          <Link
            href="/settings"
            className={`icon-button ${path === "/settings" ? "active" : ""}`}
            aria-label="Configurações"
          >
            <Settings size={21} />
          </Link>
        </div>
      </header>
      <main id="main">{content}</main>
      <footer className="app-footer">
        <Brand />
        <span>Sua biblioteca. Do seu jeito.</span>
        <span className="local-label">
          <span /> Salva neste navegador
        </span>
      </footer>
      <nav className="mobile-nav" aria-label="Navegação móvel">
        {nav.map((n) => (
          <Link
            href={n.href}
            key={n.href}
            className={path === n.href ? "active" : ""}
          >
            <n.icon size={20} />
            <span>{n.label}</span>
          </Link>
        ))}
      </nav>
      {notice && (
        <div className="toast" role="status">
          <Check size={17} />
          {notice}
          <button aria-label="Fechar aviso" onClick={clearNotice}>
            <X size={16} />
          </button>
        </div>
      )}
    </div>
  );
}
