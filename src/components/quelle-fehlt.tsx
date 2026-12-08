import { CloudOff } from "lucide-react";
import { sprache } from "@/server/sprache";

/** Hinweis, wenn eine Quelle nicht antwortet: nie stumm leer (docs/architecture.md). `was`: ein Text aus `quelle.was` im Wörterbuch. */
export function QuelleFehlt({ was }: { was: string }) {
  return (
    <div className="card fehlt">
      <CloudOff aria-hidden />
      <p>{sprache().t.quelle.fehlt(was)}</p>
    </div>
  );
}

