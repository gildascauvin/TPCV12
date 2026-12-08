/* Ouvrir les programmes (P4, 30/11/2026) : l'onglet Programmes n'existe plus, tout chemin qui menait à
   /programmes ou /coach/programmes ouvre la feuille du bandeau (ActivityPill → ProgramSheet), avec les mêmes
   paramètres que la page (programme ciblé, modèle, générateur prérempli, création).
   Bandeau présent sur la page : événement. Sinon (page sans bandeau, lien externe) : la demande est gardée en
   session et on va sur le Planning, où le bandeau l'ouvre au montage. */

export const OPEN_PROGRAM_SHEET = "tpc:open-program-sheet";
export const CLOSE_PROGRAM_SHEET = "tpc:close-program-sheet";
const RETURN_KEY = "tpc_program_return";

/* Retour d'où on vient (08/12/2026, Gildas : « quand je fais retour, je suis censé arriver à la page depuis
   laquelle j'ai cliqué »). Fiche d'un modèle ouverte depuis ailleurs (Objectifs) : son retour ferme la feuille.
   Fiche d'un test ouverte depuis un programme : en la refermant, on rouvre ce programme. */
export function closeProgramSheet() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CLOSE_PROGRAM_SHEET));
}
export function rememberProgramReturn(templateId: string) {
  try { sessionStorage.setItem(RETURN_KEY, JSON.stringify({ id: templateId, at: Date.now() })); } catch { /* stockage indisponible */ }
}
/** Lu une fois à la fermeture de la fiche du test : rouvre le programme d'où on venait (30 min au plus). */
export function takeProgramReturn(): string | null {
  try {
    const raw = sessionStorage.getItem(RETURN_KEY); sessionStorage.removeItem(RETURN_KEY);
    const r = raw ? JSON.parse(raw) as { id: string; at: number } : null;
    return r && Date.now() - r.at < 30 * 60_000 ? r.id : null;
  } catch { return null; }
}
/** Ouvrir la fiche d'un test dans Objectifs : événement si on y est déjà, sinon la page avec ?open=. */
export const OPEN_OBJECTIVE = "tpc:open-objective";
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
