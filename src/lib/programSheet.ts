/* Ouvrir les programmes (P4, 30/11/2026) : l'onglet Programmes n'existe plus, tout chemin qui menait à
   /programmes ou /coach/programmes ouvre la feuille du bandeau (ActivityPill → ProgramSheet), avec les mêmes
   paramètres que la page (programme ciblé, modèle, générateur prérempli, création).
   Bandeau présent sur la page : événement. Sinon (page sans bandeau, lien externe) : la demande est gardée en
   session et on va sur le Planning, où le bandeau l'ouvre au montage. */

export const OPEN_PROGRAM_SHEET = "tpc:open-program-sheet";
const KEY = "tpc_program_sheet";

export interface ProgramSheetRequest {
  focus?: string;          // programme à mettre en avant
  modifier?: boolean;      // ouvrir son éditeur
  modele?: string;         // fiche d'un modèle de la bibliothèque
  objectif?: string;       // générateur prérempli pour cet objectif (ex. "metric:backSquat")
  semaines?: number;
  step?: "new" | "import";
}

const pillMounted = () => typeof window !== "undefined" && !!(window as unknown as { __tpcActivityPill?: number }).__tpcActivityPill;

export function openProgramSheet(go: (href: string) => void, req: ProgramSheetRequest = {}, fallback = "/week") {
  if (pillMounted()) { window.dispatchEvent(new CustomEvent<ProgramSheetRequest>(OPEN_PROGRAM_SHEET, { detail: req })); return; }
  try { sessionStorage.setItem(KEY, JSON.stringify(req)); } catch { /* stockage indisponible : on ouvre au moins le Planning */ }
  go(fallback);
}

/** Lue une seule fois par le bandeau au montage. */
export function takeProgramSheetRequest(): ProgramSheetRequest | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (raw === null) return null;
    sessionStorage.removeItem(KEY);
    return JSON.parse(raw) as ProgramSheetRequest;
  } catch { return null; }
}

/** Paramètres d'URL de l'ancienne page /programmes → demande. */
export function requestFromParams(sp: { focus?: string; modifier?: string; modele?: string; objectif?: string; semaines?: string; step?: string } | undefined): ProgramSheetRequest {
  return {
    focus: sp?.focus, modifier: sp?.modifier === "1", modele: sp?.modele, objectif: sp?.objectif,
    semaines: sp?.semaines ? Number(sp.semaines) || undefined : undefined,
    step: sp?.step === "new" || sp?.step === "import" ? sp.step : undefined,
  };
}
