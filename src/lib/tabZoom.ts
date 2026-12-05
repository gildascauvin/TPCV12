import { silence, type ViewTransitionLike } from "@/lib/morph";

/* Zoom entre les onglets sportif (05/12/2026, POC poc-transitions-onglets) : le jour (anneau d'Aujourd'hui) devient
   la barre du jour dans Programme, la semaine (les barres) devient le point AUJ. de la courbe d'Objectifs, et
   l'inverse. View Transition : le navigateur anime deux captures, aucun calcul pendant le mouvement.
   L'écran reste figé tant que l'onglet d'arrivée n'a pas affiché sa forme : 150 ms au plus (sinon bascule
   sans animation). En pratique, l'arrivée est le squelette (loading.tsx), qui dessine la forme au même endroit.
   Points d'accroche : data-zoom="ring" | "day" | "week" | "dot", et data-zoom-days sur la grille du squelette. */

export type ZoomTab = "today" | "week" | "obj";
type Kind = "ring" | "day" | "week" | "dot";

const NAME = "tpc-zoom";
const MAX_WAIT = 150;

export function zoomTabOf(href: string): ZoomTab | null {
  return href === "/today" ? "today" : href === "/week" ? "week" : href === "/conseils" ? "obj" : null;
}

function kindFor(tab: ZoomTab, other: ZoomTab): Kind {
  if (tab === "today") return "ring";
  if (tab === "week") return other === "today" ? "day" : "week";
  return "dot";
}

const sized = (el: Element) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
const onScreen = (el: Element) => { const r = el.getBoundingClientRect(); return sized(el) && r.bottom > 0 && r.top < window.innerHeight; };

/* Plusieurs candidats possibles (courbe en tête + bandeau replié, version mobile + desktop) : celui à l'écran. */
function pick(kind: Kind): HTMLElement | null {
  const best = (list: HTMLElement[]) => list.find(onScreen) ?? list.find(sized) ?? null;
  const found = best(Array.from(document.querySelectorAll<HTMLElement>(`[data-zoom="${kind}"]`)));
  if (found || kind !== "day") return found;
  const grid = best(Array.from(document.querySelectorAll<HTMLElement>("[data-zoom-days]")));
  const col = grid?.children[(new Date().getDay() + 6) % 7];
  return (col?.lastElementChild as HTMLElement | null) ?? null;
}

function waitFor(kind: Kind): Promise<HTMLElement | null> {
  return new Promise(resolve => {
    const now = pick(kind);
    if (now) { resolve(now); return; }
    const done = (el: HTMLElement | null) => { mo.disconnect(); window.clearTimeout(timer); resolve(el); };
    const mo = new MutationObserver(() => { const el = pick(kind); if (el) done(el); });
    const timer = window.setTimeout(() => done(null), MAX_WAIT);
    mo.observe(document.body, { childList: true, subtree: true });
  });
}

/** Lance la navigation dans un zoom. false : rien lancé (pas de support, mouvement réduit, pas de forme au départ),
 *  l'appelant navigue normalement. */
export function zoomTo(from: ZoomTab, to: ZoomTab, navigate: () => void): boolean {
  const doc = document as Document & { startViewTransition?: (cb: () => Promise<void>) => ViewTransitionLike & { skipTransition?: () => void } };
  if (!doc.startViewTransition || from === to) return false;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return false;
  const src = pick(kindFor(from, to));
  if (!src) return false;
  src.style.setProperty("view-transition-name", NAME);
  let target: HTMLElement | null = null;
  const vt = doc.startViewTransition(async () => {
    src.style.removeProperty("view-transition-name");
    navigate();
    target = await waitFor(kindFor(to, from));
    if (target) target.style.setProperty("view-transition-name", NAME);
    else vt.skipTransition?.();
  });
  silence(vt);
  vt.finished?.finally(() => target?.style.removeProperty("view-transition-name")).catch(() => {});
  return true;
}
