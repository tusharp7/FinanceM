import { useEffect, useState, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  ArrowDownUp,
  LayoutDashboard,
  Menu,
  Settings,
  Store,
  Upload,
  X,
} from "lucide-react";

import { formatNumber } from "../format";
import { useMeta } from "../lib/meta-context";
import styles from "./AppShell.module.css";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/import", label: "Import", icon: Upload, end: false },
  { to: "/transactions", label: "Transactions", icon: ArrowDownUp, end: false },
  { to: "/merchants", label: "Merchants", icon: Store, end: false },
  { to: "/settings", label: "Settings", icon: Settings, end: false },
];

export function AppShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();
  const { meta } = useMeta();

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  const current =
    NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    ) ?? NAV_ITEMS[0];

  return (
    <div className={styles.shell}>
      {menuOpen ? (
        <button
          type="button"
          className={styles.scrim}
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        />
      ) : null}

      <aside
        className={`${styles.sidebar}${menuOpen ? ` ${styles.sidebarOpen}` : ""}`}
        aria-label="Primary navigation"
      >
        <div className={styles.brand}>
          <span className={styles.mark} aria-hidden="true">
            ₹
          </span>
          <span className={styles.brandText}>
            <span className={styles.name}>Artha</span>
            <span className={styles.tagline}>Local ledger</span>
          </span>
          <button
            type="button"
            className={styles.closeButton}
            onClick={() => setMenuOpen(false)}
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>

        <nav className={styles.nav}>
          <span className={styles.navLabel}>Workspace</span>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `${styles.link}${isActive ? ` ${styles.linkActive}` : ""}`
                }
                onClick={() => setMenuOpen(false)}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className={styles.footer}>
          <div className={styles.footerStats}>
            <span>
              <strong>{meta ? formatNumber(meta.stats.transactions) : "—"}</strong>{" "}
              transactions
            </span>
            <span>
              <strong>{meta ? formatNumber(meta.stats.imports) : "—"}</strong> imports
            </span>
          </div>
          <div className={styles.localRow}>
            <span className={styles.dot} aria-hidden="true" />
            {meta ? `${meta.app.name} v${meta.app.version}` : "Connecting…"} · local only
          </div>
        </div>
      </aside>

      <div className={styles.content}>
        <header className={styles.mobileBar}>
          <button
            type="button"
            className={styles.menuButton}
            onClick={() => setMenuOpen(true)}
            aria-label="Open navigation"
          >
            <Menu size={20} />
          </button>
          <span className={styles.mobileTitle}>{current.label}</span>
          <span className={styles.mobileMark} aria-hidden="true">
            ₹
          </span>
        </header>
        <main className={styles.main}>
          <div className={styles.pageWrap}>{children}</div>
        </main>
      </div>
    </div>
  );
}
