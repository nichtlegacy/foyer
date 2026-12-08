import { Markenzeichen } from "@/components/markenzeichen";
import { Wortmarke } from "@/components/wortmarke";
import { instanz } from "@/server/instanz";
import { sprache } from "@/server/sprache";

/**
 * Rahmen der Anmeldung (Startbild und /login/fertig): Zeichen, Name und ein Satz stehen fest, darunter wechselt der Zustand.
 * Die Seite füllt die Höhe selbst, ausgeloggt gibt es weder Kopf- noch Fußzeile.
 */
export function LoginRahmen({ children }: { children: React.ReactNode }) {
  const { name } = instanz();
  return (
    <div className="login">
      <header className="login-kopf">
        <span className="login-zeichen">
          <Markenzeichen />
        </span>
        <h1>
          <Wortmarke name={name} />
        </h1>
        <p>{sprache().t.login.untertitel}</p>
      </header>
      <div className="login-aktion">{children}</div>
    </div>
  );
}
