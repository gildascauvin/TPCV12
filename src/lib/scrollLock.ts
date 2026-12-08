/* Verrou du défilement de la page derrière une feuille (08/12/2026, Gildas : « quand je scroll dans les feuilles,
   l'écran derrière scroll aussi »). `overflow: hidden` sur body ne suffit pas sur iOS Safari : on fige le body
   en position fixe à sa position courante, puis on la rend à la fermeture. Compteur : feuilles imbriquées. */
let count = 0;
let saved: { y: number; prev: Record<string, string> } | null = null;
const KEYS = ["position", "top", "left", "right", "width"] as const;

export function lockBodyScroll(): () => void {
  if (typeof document === "undefined") return () => {};
  if (count++ === 0) {
    const b = document.body;
    saved = { y: window.scrollY, prev: Object.fromEntries(KEYS.map(k => [k, b.style[k]])) };
    Object.assign(b.style, { position: "fixed", top: `-${saved.y}px`, left: "0", right: "0", width: "100%" });
  }
  let done = false;
  return () => {
    if (done) return; done = true;
    if (--count > 0 || !saved) return;
    const { y, prev } = saved; saved = null;
    KEYS.forEach(k => { document.body.style[k] = prev[k] ?? ""; });
    window.scrollTo(0, y);
  };
}
