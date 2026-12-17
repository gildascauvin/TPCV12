import { CLR } from "@/lib/theme";
import { gaugeLock } from "@/lib/gaugeSound";
import { haptic } from "@/lib/native";
/* Jeton qui part d'un élément et vole jusqu'à un autre (2026-11-06, célébration de la décision) :
   l'écart part du curseur de l'anneau et se pose sur la ligne de la séance qu'il a changée. */
export function flyToken(from: Element, to: Element, text: string, color = CLR.accent, land: "right" | "center" = "right", blur = false) {
  if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const tok = document.createElement("span");
  tok.textContent = text;
  Object.assign(tok.style, {
    position: "fixed", left: "0", top: "0", zIndex: "2147483200", pointerEvents: "none", whiteSpace: "nowrap",
    font: "900 12px var(--font-sans, sans-serif)", color: "#fff", background: color, borderRadius: "999px", padding: "5px 10px",
    boxShadow: `0 6px 18px ${color}88`, transition: "transform .55s cubic-bezier(.5,0,.2,1), opacity .25s",
  } as Partial<CSSStyleDeclaration>);
  if (blur) tok.style.filter = "blur(2.5px)";
  document.body.appendChild(tok);
  const w = tok.offsetWidth, h = tok.offsetHeight;
  const x0 = a.left + a.width / 2 - w / 2, y0 = a.top + a.height / 2 - h / 2;
  const x1 = land === "center" ? b.left + b.width / 2 - w / 2 : b.right - w - 12, y1 = b.top + b.height / 2 - h / 2;
  tok.style.transition = "none";
  tok.style.transform = `translate(${x0}px, ${y0}px) scale(.6)`;
  void tok.offsetWidth;
  tok.style.transition = "transform .55s cubic-bezier(.5,0,.2,1), opacity .25s";
  tok.style.transform = `translate(${x0}px, ${y0 - 8}px) scale(1.1)`;
  window.setTimeout(() => { tok.style.transform = `translate(${x1}px, ${y1}px) scale(.9)`; }, 110);
  window.setTimeout(() => { tok.style.opacity = "0"; }, 700);
  window.setTimeout(() => tok.remove(), 1000);
}

/* Points qui volent d'un bouton jusqu'au bout de la jauge de l'anneau (16/12/2026, POC « récup × charge ») : un geste noté
   nourrit la récup. `done` part à l'arrivée (l'anneau glisse alors vers sa nouvelle valeur). */
export function flyDots(from: Element, to: Element | null, colors: string[], done?: () => void) {
  const reduce = typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  if (reduce || !to) { done?.(); return; }
  const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
  const x0 = a.left + a.width / 2, y0 = a.top + a.height / 2, x1 = b.left + b.width / 2, y1 = b.top + b.height / 2;
  const N = 12, D = 750;
  for (let i = 0; i < N; i++) {
    const d = document.createElement("span");
    Object.assign(d.style, { position: "fixed", left: "0", top: "0", width: "8px", height: "8px", margin: "-4px 0 0 -4px", borderRadius: "50%", pointerEvents: "none", zIndex: "2147483200", background: colors[i % colors.length], opacity: "0" } as Partial<CSSStyleDeclaration>);
    document.body.appendChild(d);
    const cxp = (x0 + x1) / 2 + (Math.random() - 0.5) * 140, cyp = Math.min(y0, y1) - 60 - Math.random() * 80, delay = i * 28, t0 = performance.now() + delay;
    const step = (now: number) => {
      const p = Math.max(0, Math.min(1, (now - t0) / D)), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      const x = (1 - e) * (1 - e) * x0 + 2 * (1 - e) * e * cxp + e * e * x1, y = (1 - e) * (1 - e) * y0 + 2 * (1 - e) * e * cyp + e * e * y1;
      d.style.transform = `translate(${x}px, ${y}px) scale(${1 - 0.4 * e})`;
      d.style.opacity = String(p <= 0 ? 0 : p > 0.9 ? (1 - p) * 10 : 1);
      if (p < 1) requestAnimationFrame(step); else d.remove();
    };
    requestAnimationFrame(step);
  }
  window.setTimeout(() => done?.(), D + N * 28);
}

/* Un geste noté qui change le pronostic (17/12, Gildas : « les mêmes animations que lors du point forme ») : le jeton de
   l'écart part du bouton et se pose au centre de l'anneau, comme une réponse du point forme, avec le même son. */
export function flyToRing(from: Element, delta: number, onLand?: () => void) {
  const to = document.querySelector("[data-ring-center]") ?? document.querySelector("[data-ring-knob]");
  gaugeLock(); haptic("light");
  const n = Math.round(delta), txt = n === 0 ? "=" : `${n > 0 ? "+" : "−"}${Math.abs(n)}`;
  if (to) flyToken(from, to, txt, delta >= 0 ? "#3f7f9a" : CLR.accent, "center");
  if (onLand) window.setTimeout(onLand, 660);
}
