import Link from "next/link";
import { sprache } from "@/server/sprache";
import s from "./admin.module.css";

/** Reiter der Verwaltung: Übersicht und Einstellungen, auf beiden Seiten gleich */
export function Reiter({ aktiv }: { aktiv: "uebersicht" | "einstellungen" }) {
  const { t } = sprache();
  const r = t.admin.reiter;
  return (
    <nav className={s.reiter} aria-label={r.beschriftung}>
      <Link href="/admin" aria-current={aktiv === "uebersicht" ? "page" : undefined}>
        {r.uebersicht}
      </Link>
      <Link href="/admin/einstellungen" aria-current={aktiv === "einstellungen" ? "page" : undefined}>
        {r.einstellungen}
      </Link>
    </nav>
  );
}
