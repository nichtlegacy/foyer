"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CircleAlert, Clock, LoaderCircle, LogIn, UserX, type LucideIcon } from "lucide-react";
import { useInstanz } from "@/components/instanz-kontext";
import { useSprache } from "@/components/sprache-kontext";
import type { Texte } from "@/i18n";

/** Antwort von /api/auth/pruefen */
export type Status = "wartet" | "ok" | "kein-zugang" | "abgelaufen" | "nicht-erreichbar" | "zu-oft" | "fehler";
type PruefAntwort = { status: Status; ziel?: string; hier?: boolean } | { status: "bestaetigen"; name: string };
type Fehler = Exclude<Status, "wartet" | "ok">;
type Zustand = "bereit" | "startet" | "wartet" | "blockiert" | "weiter" | Fehler;

/** sessionStorage-Merker: die Anmeldung läuft in diesem Fenster (Handy, In-App-Browser, blockiertes Popup). /login/fertig leitet dann selbst weiter. */
export const HIER = "foyer-login-hier";
/** sessionStorage kann in strengen Privat-Modi werfen; dann fehlt nur der Merker, /login/fertig fragt dann nach */
export function merker(wert: "1" | null): void {
  try {
    if (wert) sessionStorage.setItem(HIER, wert);
    else sessionStorage.removeItem(HIER);
  } catch {}
}
export function merkerDa(): boolean {
  try {
    return sessionStorage.getItem(HIER) === "1";
  } catch {
    return false;
  }
}

/** Fragt einmal, ob die PIN bestätigt ist. Netzfehler gelten als „wartet“, damit ein kurzer Aussetzer nichts abbricht. */
export async function pruefen(next?: string, w?: string, formular?: URLSearchParams): Promise<PruefAntwort> {
  try {
    const q = new URLSearchParams();
    if (next) q.set("next", next);
    if (w) q.set("w", w);
    const res = await fetch(`/api/auth/pruefen${q.size ? `?${q}` : ""}`, { method: "POST", body: formular });
    return (await res.json()) as PruefAntwort;
  } catch {
    return { status: "wartet" };
  }
}

/** Symbol je Fehler; Titel, Text und Knopf stehen im Wörterbuch (login.meldung) */
const ICONS: Record<Fehler, LucideIcon> = { "kein-zugang": UserX, abgelaufen: Clock, "nicht-erreichbar": CircleAlert, "zu-oft": CircleAlert, fehler: CircleAlert };

/** Fehlerzustand mit Icon, Titel, einem Satz und Aktionen. Auch auf /login/fertig. */
export function Meldung({ fehler, children }: { fehler: Fehler; children: React.ReactNode }) {
  const { t } = useSprache();
  const m = t.login.meldung[fehler];
  const Icon = ICONS[fehler];
  const { name } = useInstanz();
  return (
    <div className="login-meldung" role="alert">
      <span className="login-ic">
        <Icon aria-hidden />
      </span>
      <div>
        <h2>{m.titel}</h2>
        <p>{m.text(name)}</p>
        <div className="login-acts">{children}</div>
      </div>
    </div>
  );
}

export const knopfText = (f: Fehler, t: Texte) => t.login.meldung[f].knopf;

/** Kennung, mit der der Browser die PIN bei plex.tv anlegt (Client-ID ist nicht geheim) */
export interface PlexKennung {
  clientId: string;
  produkt: string;
}

/**
 * Legt die PIN im Browser an, nicht auf dem Server: Plex zeigt auf der Anmeldeseite Adresse und Ort dessen, der die PIN
 * angelegt hat, und das soll die Person selbst sein (wie bei Seerr oder Tautulli). Den Token holt weiter nur der Server.
 */
async function pinAnlegen(plex: PlexKennung): Promise<{ id: number; code: string } | 429 | null> {
  try {
    const res = await fetch("https://plex.tv/api/v2/pins?strong=true", {
      method: "POST",
      headers: { Accept: "application/json", "X-Plex-Product": plex.produkt, "X-Plex-Client-Identifier": plex.clientId },
    });
    // plex.tv begrenzt PINs je Adresse (25 in 5 min)
    if (res.status === 429) return 429;
    const p = res.ok ? ((await res.json()) as { id?: unknown; code?: unknown }) : null;
    return typeof p?.id === "number" && typeof p.code === "string" ? { id: p.id, code: p.code } : null;
  } catch {
    return null;
  }
}

/** Wartezustand mit drehendem Icon (steht bei reduzierter Bewegung still) */
export function Warten({ titel, children }: { titel: string; children?: React.ReactNode }) {
  return (
    <div className="login-meldung" aria-live="polite">
      <span className="login-ic">
        <LoaderCircle className="login-dreht" aria-hidden />
      </span>
      <div>
        <h2>{titel}</h2>
        {children}
      </div>
    </div>
  );
}

/**
 * Ablauf (docs/security-design.md → Sign-in): PIN im Browser anlegen und dem Server melden, Plex-Anmeldung öffnen, im Hintergrund abfragen, danach weiterleiten.
 * - Maus und Tastatur: Popup. Es wird sofort beim Klick geöffnet (sonst blockt es der Browser) und danach auf Plex gesetzt.
 * - Touch (Handy, Tablet, In-App-Browser): im selben Fenster zu Plex; Plex schickt zurück auf /login/fertig, das die Anmeldung abschließt.
 * - Popup blockiert oder unsichtbar: „In diesem Fenster anmelden“ mit derselben PIN.
 */
export function LoginKnopf({ next, start = "bereit", plex }: { next?: string; start?: Zustand; plex: PlexKennung }) {
  const router = useRouter();
  const { t } = useSprache();
  const [zustand, setZustand] = useState<Zustand>(start);
  const authUrl = useRef<string | null>(null);
  const fenster = useRef<Window | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const lauf = useRef(0);

  useEffect(
    () => () => {
      lauf.current++;
      clearTimeout(timer.current);
    },
    [],
  );

  function stopp() {
    lauf.current++;
    clearTimeout(timer.current);
  }

  async function abfragen(id: number, bis: number) {
    if (lauf.current !== id) return;
    const r = await pruefen(next);
    if (lauf.current !== id) return;
    if (r.status === "ok") {
      stopp();
      router.replace(r.ziel ?? "/");
      router.refresh();
      return;
    }
    if (r.status !== "wartet") {
      stopp();
      fenster.current?.close();
      return setZustand(r.status === "bestaetigen" ? "fehler" : r.status);
    }
    if (Date.now() > bis) {
      stopp();
      return setZustand("abgelaufen");
    }
    timer.current = setTimeout(() => abfragen(id, bis), 2000);
  }

  function hier() {
    if (!authUrl.current) return;
    stopp();
    fenster.current?.close();
    merker("1");
    setZustand("weiter");
    window.location.assign(authUrl.current);
  }

  async function los() {
    stopp();
    const id = lauf.current;
    merker(null);
    authUrl.current = null;
    const touch = window.matchMedia("(pointer: coarse)").matches;
    fenster.current = touch ? null : window.open("", "plex-anmeldung", "popup,width=620,height=760");
    setZustand("startet");
    const pin = await pinAnlegen(plex);
    let res = new Response(null, { status: pin === 429 ? 429 : 502 });
    if (pin && pin !== 429) {
      try {
        res = await fetch(next ? `/api/auth/pin?next=${encodeURIComponent(next)}` : "/api/auth/pin", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(pin),
        });
      } catch {}
    }
    if (lauf.current !== id) return;
    if (!res.ok) {
      fenster.current?.close();
      return setZustand(res.status === 429 ? "zu-oft" : res.status === 502 ? "nicht-erreichbar" : "fehler");
    }
    authUrl.current = ((await res.json()) as { authUrl: string }).authUrl;
    if (touch) return hier();
    if (fenster.current && !fenster.current.closed) {
      fenster.current.location.href = authUrl.current;
      setZustand("wartet");
    } else {
      setZustand("blockiert");
    }
    // Die PIN gilt 10 Minuten; etwas früher aufhören, damit „abgelaufen“ nicht mit einer gültigen PIN kollidiert
    abfragen(id, Date.now() + 9 * 60_000);
  }

  function abbrechen() {
    stopp();
    fenster.current?.close();
    setZustand("bereit");
  }

  if (zustand === "bereit" || zustand === "startet" || zustand === "weiter")
    return (
      <div className="login-start">
        <button type="button" className="btn primary" onClick={los} disabled={zustand !== "bereit"}>
          {zustand === "bereit" ? <LogIn aria-hidden /> : <LoaderCircle className="login-dreht" aria-hidden />}
          {zustand === "weiter" ? t.login.weiterZuPlex : t.login.anmelden}
        </button>
      </div>
    );

  if (zustand === "wartet")
    return (
      <Warten titel={t.login.wartetAufPlex}>
        <p>{t.login.wartetText}</p>
        <div className="login-acts">
          <button type="button" className="btn soft" onClick={hier}>
            {t.login.indiesemFenster}
          </button>
          <button type="button" className="btn text" onClick={abbrechen}>
            {t.login.abbrechen}
          </button>
        </div>
      </Warten>
    );

  if (zustand === "blockiert")
    return (
      <div className="login-meldung" role="alert">
        <span className="login-ic">
          <CircleAlert aria-hidden />
        </span>
        <div>
          <h2>{t.login.blockiertTitel}</h2>
          <p>{t.login.blockiertText}</p>
          <div className="login-acts">
            <button type="button" className="btn primary" onClick={hier}>
              <LogIn aria-hidden />
              {t.login.indiesemFenster}
            </button>
            <button type="button" className="btn text" onClick={abbrechen}>
              {t.login.abbrechen}
            </button>
          </div>
        </div>
      </div>
    );

  return (
    <Meldung fehler={zustand}>
      <button type="button" className="btn primary" onClick={los}>
        <LogIn aria-hidden />
        {knopfText(zustand, t)}
      </button>
    </Meldung>
  );
}
