"use client";

import { tipGradient, zoneGaugeColor } from "@/lib/recupRing";
import { useState, useEffect, useRef, useLayoutEffect } from "react";
import PeriodPill from "@/components/calendar/PeriodPill";
import { createPortal } from "react-dom";
import {
  format, addDays, startOfWeek, subDays, addMonths, subMonths,
  startOfMonth,
} from "date-fns";
import { fr } from "date-fns/locale";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { wellnessColor } from "@/lib/wellness";
import { DARK_CARD_BG, CLR, FS, FW, RADIUS, alpha, FONT } from "@/lib/theme";
import ActivityPill from "@/components/layout/ActivityPill";
import { setDisplayedPeriod, refreshActivitySoon } from "@/lib/activityStatus";
import OnboardingChecklist from "@/components/onboarding/OnboardingChecklist";
import StreakPill from "@/components/streak/StreakPill";
import dynamic from "next/dynamic";
/* Mini-courbes du mois : chargées seulement quand le calendrier s'ouvre (01/12, poids de l'Accueil et de Coach Control). */
const PlanningCurve = dynamic(() => import("@/components/calendar/PlanningCurve"), { ssr: false, loading: () => <div style={{ height: 38 }} /> });
import { useSheetDismiss } from "@/hooks/useSheetDismiss";
import { SHEET_IN } from "@/components/ui/sheetFrame";
import type { CurveDay } from "@/lib/planningCurve";

export type HeaderMode = "day" | "period" | "title";

// Plus de vue Mois (toggle supprimé le 2026-09-26, code retiré le 2026-11-06) : le calendrier popup
// ci-dessous (anneaux + points de séance + titre semaine/programme) la remplace.

interface CalendarHeaderProps {
  mode?: HeaderMode;
  /* Titre statique, mode "title" uniquement (ex. "Performance"). */
  title?: string;
  selectedDate: string;
  onDateChange?: (date: string) => void;
  /* Slot alternatif dans le même emplacement (haut-droite) que le toggle Semaine/Mois — pour les
     pages qui veulent un contrôle différent à cet endroit sans activer le toggle de navigation
     lui-même (ex. RangeToggle.tsx : 7j/28j/90j des graphiques Charge/Récupération). */
  extraControls?: React.ReactNode;
  /* Contrôle au bord gauche du header, en miroir du bouton profil — ex. bascule Semaine/Colonne de /week. */
  leftControls?: React.ReactNode;
  onProfileClick?: () => void;
  /* Alignement — même largeur de colonne que le sélecteur de sportif (AthleteFilterBar) et le
     contenu de la page en dessous. Chaque page passe sa propre valeur (déjà calculée pour son
     contenu). Absent = pleine largeur. */
  contentMaxWidth?: number;
  /* Wellness rings + points de séance à l'intérieur du calendrier popup uniquement (2026-09-24,
     POC datepicker) — jamais sur le trigger collapsed. Réservé au contexte "un seul sportif"
     (sportif sur /today, ou coach filtré sur UN athlète précis) : Gildas — "quand on est un
     sportif ou filtré sur un, on peut voir les wellness ring autour des jours, avec les points
     des séances". dotMap/wellnessMap ne couvrent en pratique que la semaine déjà chargée par la
     page ; les jours hors de cette fenêtre affichent un jour nu (pas de donnée à afficher). */
  showRings?: boolean;
  wellnessMap?: Record<string, number | null>;
  dotMap?: Record<string, "done-light" | "done-med" | "done-high" | "planned">;
  /* Titre programme/label libre par semaine, affiché en bandeau au-dessus de chaque ligne de 7
     jours du calendrier popup — façon "vue mois" (ProgramBanner compact au-dessus de chaque
     semaine sur /week, /coach/planning). Reçoit le lundi (ISO) de la semaine de la grille popup en
     cours de rendu, retourne le texte à afficher ou `null` (rien affiché — semaine hors de tout
     programme connu de l'appelant, ex. mois pas encore chargé). CalendarHeader reste agnostique de
     la notion de "programme" : chaque page construit elle-même ce texte (nom+emoji+semaine, ou
     libellé libre) à partir de ses propres données déjà chargées. */
  weekTitleFor?: (mondayIso: string) => string | null;
  /* Sans fond propre (2026-09-25) — pour les pages qui portent DÉJÀ leur propre fond dark
     "DARK_CARD_BG" pleine page (/today, /conseils sportif) et veulent que le header s'y fonde,
     plutôt que 2 fonds dark distincts empilés (l'ancien header avait son propre dégradé, visible
     comme une bande séparée au-dessus du fond de page). Le fond de page continue alors SOUS le
     header (voir TodayClient.tsx/ConseilsClient.tsx, header déplacé à l'intérieur du wrapper dark).
     Défaut false = comportement inchangé partout ailleurs (le header garde son propre DARK_CARD_BG,
     îlot sombre sur une page par ailleurs claire — /week, /coach*). */
  seamless?: boolean;
  /* Thème des éléments qui supposent un fond DERRIÈRE eux (pour l'instant : seul le bouton profil,
     `theme="dark"` — icône/pill blanche translucide, illisible sur un fond clair) — pas le fond du
     header lui-même (`seamless`, indépendant). "light" (2026-09-25, CoachClient.tsx COACH_PAGE_BG) :
     icône/pill sombre translucide, pour un header `seamless` posé sur un fond clair. Défaut "dark" =
     comportement inchangé partout ailleurs (headers dark, `/today`/`/week`/`/coach*` avant ce prop). */
  theme?: "dark" | "light";
  /* Bilan (2026-10-23) : liens « Bilan › » sur chaque semaine passée, « Bilan du mois › » et
     « Depuis le début › » dans le calendrier popup (Accueil, Planning sportif et coach). Absent = aucun lien. */
  onOpenBilan?: (kind: "week" | "month" | "all", anchor: string) => void;
  /* Premier jour de données réelles du sportif : pas de lien vers une période d'avant. */
  bilanSince?: string;
  /* Programme du sportif (01/12/2026) : chaque semaine du calendrier porte la courbe de l'anneau à la place
     des 7 mini-anneaux (null = semaine pas encore chargée : chiffres seuls). La page charge le mois
     affiché via onCalendarMonth (premier et dernier jour de la grille). */
  weekCurveFor?: (mondayIso: string) => CurveDay[] | null;
  onCalendarMonth?: (first: string, last: string) => void;
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function weekRangeLabel(weekStart: Date): string {
  const weekEnd = addDays(weekStart, 6);
  if (format(weekStart, "MM") === format(weekEnd, "MM")) {
    return `${format(weekStart, "d")}–${format(weekEnd, "d MMM", { locale: fr })}`;
  }
  return `${format(weekStart, "d MMM", { locale: fr })} – ${format(weekEnd, "d MMM", { locale: fr })}`;
}

const WEEKDAY_LABELS = ["L", "M", "M", "J", "V", "S", "D"];

function monthGridDays(viewDate: Date): Date[] {
  const gridStart = startOfWeek(startOfMonth(viewDate), { weekStartsOn: 1 });
  return Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
}

const DOT_COLOR: Record<string, string> = {
  "done-light": "#4caf50",
  "done-med": CLR.warn,
  "done-high": CLR.accent,
  planned: "rgba(255,255,255,.45)",
};

// viewBox fixe + width/height 100% (2026-09-25, fix — "les wellness ring... sont moches et pas
// toujours droites/centrées") : un <svg width={px} height={px}> figé ne correspondait pas toujours
// à la taille réelle de la cellule (calculée en `1fr` par la grille CSS, jamais exactement égale au
// `cellSize` codé en dur) — la ring débordait ou restait décalée du centre selon l'arrondi. Un
// viewBox à coordonnées fixes, étiré à 100% du conteneur (toujours carré, voir le cell wrapper),
// reste toujours centré et proportionné quelle que soit la taille réelle rendue.
const RING_VB = 36;
function DayRing({ score }: { score: number }) {
  /* Datepicker (16/12, « récup × charge ») : la même jauge que l'anneau du jour, en miniature. Même échelle
     (0-100, comme l'anneau et le graphique Récupération depuis le 17/12), même couleur que l'anneau (celle du bout, en dégradé), bout arrondi sans pastille,
     petit repère de ta norme (50). */
  const r = RING_VB / 2 - 3, c = RING_VB / 2, sw = 2.8, n = 14;
  const v = Math.max(0, Math.min(100, score)) / 10, end = DR_A0 + (DR_A1 - DR_A0) * (v / 10);
  const seg = (i: number) => drArc(c, r, DR_A0 + ((end - DR_A0) * i) / n, DR_A0 + ((end - DR_A0) * (i + 1.04)) / n);
  const tip = zoneGaugeColor(v * 10, null, 50), gc = (i: number) => tipGradient(tip, (i + 0.5) / n, CLR.ink);
  const na = DR_A0 + (DR_A1 - DR_A0) * 0.5, [n1x, n1y] = drPolar(c, r + 2, na), [n2x, n2y] = drPolar(c, r + 4.5, na);
  return (
    <svg viewBox={`0 0 ${RING_VB} ${RING_VB}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", overflow: "visible" }} aria-hidden>
      <path d={drArc(c, r, DR_A0, DR_A1)} fill="none" stroke="rgba(255,255,255,.12)" strokeWidth={sw} strokeLinecap="round" />
      {/* Segments arrondis aux deux bouts dessinés en premier : les voisins recouvrent le chevauchement. */}
      {[0, n - 1].map(i => <path key={`c${i}`} d={seg(i)} fill="none" stroke={gc(i)} strokeWidth={sw} strokeLinecap="round" />)}
      {Array.from({ length: n }, (_, i) => <path key={i} d={seg(i)} fill="none" stroke={gc(i)} strokeWidth={sw} />)}
      <line x1={n1x} y1={n1y} x2={n2x} y2={n2y} stroke="rgba(255,255,255,.55)" strokeWidth={1.2} strokeLinecap="round" />
    </svg>
  );
}
const DR_A0 = -120, DR_A1 = 120;
function drPolar(c: number, r: number, deg: number): [number, number] { const a = ((deg - 90) * Math.PI) / 180; return [c + r * Math.cos(a), c + r * Math.sin(a)]; }
function drArc(c: number, r: number, from: number, to: number) {
  const [x1, y1] = drPolar(c, r, from), [x2, y2] = drPolar(c, r, to);
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

export default function CalendarHeader({
  mode = "period",
  title,
  selectedDate,
  onDateChange,
  extraControls,
  leftControls,
  onProfileClick,
  contentMaxWidth,
  showRings,
  wellnessMap,
  dotMap,
  weekTitleFor,
  seamless = false,
  theme = "dark",
  onOpenBilan,
  bilanSince,
  weekCurveFor,
  onCalendarMonth,
}: CalendarHeaderProps) {
  const { isMd } = useBreakpoint();
  const today = format(new Date(), "yyyy-MM-dd");
  const [currentDate, setCurrentDate] = useState(new Date(selectedDate + "T12:00:00"));
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarViewDate, setCalendarViewDate] = useState(currentDate);
  const [popupPos, setPopupPos] = useState<{ top: number; left: number } | null>(null);
  const [mounted, setMounted] = useState(false);
  const touchStartX = useRef(0);
  const triggerWrapRef = useRef<HTMLDivElement>(null);
  const triggerBtnRef = useRef<HTMLButtonElement>(null);
  const popupNodeRef = useRef<HTMLDivElement>(null);
  /* Mobile : calendrier en feuille plein écran, fermée en la glissant vers le bas (comme les autres feuilles). */
  const calDrag = useSheetDismiss(() => setCalendarOpen(false), calendarOpen && !isMd);
  const rowRef = useRef<HTMLDivElement>(null);
  // Largeur laissée de chaque côté de la date centrée : la pilule d'activité s'y adapte (texte
  // tronqué, puis badge seul) plutôt que de passer sous la date.
  const [sideRoom, setSideRoom] = useState<number | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => { setMounted(true); }, []);

  useLayoutEffect(() => {
    const row = rowRef.current, date = triggerWrapRef.current;
    if (!row || !date) return;
    const measure = () => {
      const cs = getComputedStyle(row);
      const inner = row.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      setSideRoom(Math.floor((inner - date.offsetWidth) / 2) - 10);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(row);
    ro.observe(date);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    setCurrentDate(new Date(selectedDate + "T12:00:00"));
  }, [selectedDate]);

  // Portalé dans document.body (2026-09-24, fix) — un simple z-index élevé sur un élément resté
  // dans l'arbre du header ne suffisait pas en pratique : un widget ailleurs sur la page (ring
  // wellness de Coach Control) se peignait par-dessus le popup malgré un z-index pourtant plus bas,
  // vraisemblablement une couche de composition GPU indépendante créée par un ancêtre transformé.
  // Le portail échappe à tout contexte d'empilement ambigu — position calculée depuis le rect réel
  // du trigger plutôt qu'un simple `position:absolute` relatif (le portail sort du flux du header).
  useLayoutEffect(() => {
    if (!calendarOpen || !triggerBtnRef.current) return;
    const r = triggerBtnRef.current.getBoundingClientRect();
    setPopupPos({ top: r.bottom + 10, left: r.left + r.width / 2 });
  }, [calendarOpen]);

  useEffect(() => {
    if (!calendarOpen) return;
    function onDocClick(e: MouseEvent) {
      const t = e.target as Node;
      if (triggerWrapRef.current?.contains(t)) return;
      if (popupNodeRef.current?.contains(t)) return;
      setCalendarOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setCalendarOpen(false);
    }
    /* Un défilement DANS le calendrier (mois plus haut que l'écran) ne le ferme pas (01/12, bug : le bas du
       mois était inatteignable) ; seul le défilement de la page le ferme, comme avant. */
    function onScroll(e: Event) { if (popupNodeRef.current?.contains(e.target as Node)) return; setCalendarOpen(false); }
    /* Mobile (14/12, bug : rien ne s'ouvrait si la page n'était pas tout en haut) : le plein écran verrouille la page
       (lockBodyScroll fige le body, window.scrollY passe à 0), ce qui émet un scroll qui refermait aussitôt le
       calendrier. Sur mobile la page derrière ne peut plus défiler : on ne ferme au défilement que sur desktop. */
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    if (isMd) window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [calendarOpen, isMd]);

  useEffect(() => () => { if (closeTimerRef.current) clearTimeout(closeTimerRef.current); }, []);

  // Popup calendrier — day mode et period+week uniquement (POC 2026-09-24). En period+month, une
  // grille mensuelle complète est déjà affichée sur la page elle-même : un 2e calendrier dans le
  // header serait redondant, le label reste un simple pas-à-pas comme avant.
  const hasPopup = mode !== "title" && !!onDateChange;

  function prevPeriod() {
    const newDate = mode === "day" ? subDays(currentDate, 1) : subDays(currentDate, 7);
    setCurrentDate(newDate);
    onDateChange?.(format(newDate, "yyyy-MM-dd"));
  }

  function nextPeriod() {
    const newDate = mode === "day" ? addDays(currentDate, 1) : addDays(currentDate, 7);
    setCurrentDate(newDate);
    onDateChange?.(format(newDate, "yyyy-MM-dd"));
  }

  function goToday() {
    const now = new Date();
    setCurrentDate(now);
    onDateChange?.(today);
    setCalendarOpen(false);
  }

  function toggleCalendar() {
    if (!hasPopup) return;
    // Bascule (2026-09-25, "quand je clique à nouveau dessus je veux que ça le referme") — avant,
    // un 2e clic sur le trigger rouvrait silencieusement le même popup déjà ouvert (no-op visuel).
    if (calendarOpen) { setCalendarOpen(false); return; }
    setCalendarViewDate(currentDate);
    setCalendarOpen(true);
  }

  function selectDay(date: Date) {
    const iso = format(date, "yyyy-MM-dd");
    setCurrentDate(date);
    onDateChange?.(iso);
    const delay = mode === "day" ? 120 : 220;
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => setCalendarOpen(false), delay);
  }

  const weekStart = startOfWeek(currentDate, { weekStartsOn: 1 });
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  // Période affichée, lue par le bandeau d'activité (2026-10-04) : le jour sur l'Accueil et Coach
  // Control, la semaine sur le Planning, aujourd'hui sur les pages à titre fixe.
  const periodFrom = mode === "period" ? format(weekStart, "yyyy-MM-dd") : mode === "day" ? format(currentDate, "yyyy-MM-dd") : today;
  const periodTo = mode === "period" ? format(addDays(weekStart, 6), "yyyy-MM-dd") : periodFrom;
  useEffect(() => { setDisplayedPeriod({ from: periodFrom, to: periodTo }); }, [periodFrom, periodTo]);
  // Une séance ajoutée, déplacée, faite ou supprimée change les points du calendrier : le bandeau
  // d'activité se relit alors aussitôt, sans rechargement (2026-10-04). Le premier rendu ne compte pas.
  const dotSig = dotMap ? Object.keys(dotMap).sort().map(k => `${k}:${dotMap[k]}`).join(",") : "";
  const lastDotSig = useRef<string | null>(null);
  useEffect(() => {
    if (lastDotSig.current !== null && lastDotSig.current !== dotSig) refreshActivitySoon();
    lastDotSig.current = dotSig;
  }, [dotSig]);

  const isOnCurrentPeriod = mode === "day"
    ? format(currentDate, "yyyy-MM-dd") === today
    : days.some(d => format(d, "yyyy-MM-dd") === today);

  // Masqué quand le calendrier popup existe pour ce mode — son propre bouton "Aujourd'hui" en
  // footer le remplace (POC 2026-09-24, "plus besoin du 'Aujourd'hui' dans le header si le
  // calendar view le contient").
  const showTodayBtn = mode !== "title" && !!onDateChange && !isOnCurrentPeriod && !hasPopup;

  const label = mode === "title"
    ? title ?? ""
    : mode === "day"
    // Sans le mois sur mobile (2026-10-03) : laisse la place à la pilule d'activité complète.
    ? cap(format(currentDate, isMd ? "EEE d MMM" : "EEE d", { locale: fr }))
    : weekRangeLabel(weekStart);

  function handleHeaderTouchStart(e: React.TouchEvent) {
    touchStartX.current = e.touches[0].clientX;
  }
  function handleHeaderTouchEnd(e: React.TouchEvent) {
    if (mode === "title" || calendarOpen) return;
    const dx = e.changedTouches[0].clientX - touchStartX.current;
    if (dx < -55) nextPeriod();
    else if (dx > 55) prevPeriod();
  }

  const gridDays = monthGridDays(calendarViewDate);
  const gridFirst = format(gridDays[0], "yyyy-MM-dd"), gridLast = format(gridDays[gridDays.length - 1], "yyyy-MM-dd");
  useEffect(() => {
    if (calendarOpen && onCalendarMonth) onCalendarMonth(gridFirst, gridLast);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calendarOpen, gridFirst, gridLast]);
  // Regroupé par semaine (6×7, au lieu d'une grille plate) pour porter un bandeau titre optionnel
  // (weekTitleFor) au-dessus de chaque ligne, façon "vue mois" (2026-09-26).
  const gridWeeks = Array.from({ length: 6 }, (_, i) => gridDays.slice(i * 7, i * 7 + 7));

  // Agrandi (2026-09-26, "tu peux agrandir ce datepicker") — cellule 30→38px, popup 300→340px.
  function renderDayCell(d: Date, curve = false) {
    const iso = format(d, "yyyy-MM-dd");
    const inMonth = format(d, "M") === format(calendarViewDate, "M");
    const isToday = iso === today;
    const isSelected = mode === "day"
      ? iso === format(currentDate, "yyyy-MM-dd")
      : days.some(wd => format(wd, "yyyy-MM-dd") === iso);
    const ring = !curve && showRings && wellnessMap?.[iso] != null ? wellnessMap[iso] : null;
    const dotKind = !curve && showRings ? dotMap?.[iso] : undefined;
    return (
      <button
        key={iso}
        onClick={() => selectDay(d)}
        style={{
          cursor: "pointer", borderRadius: RADIUS.control, background: "transparent",
          display: "flex", flexDirection: "column", alignItems: "center",
          padding: "3px 0 4px", gap: 3,
        }}
      >
        {/* Boîte ring carrée — le point de séance vit désormais SOUS elle, jamais en
           incrustation top-right (2026-09-25, "je veux que les petits points soient
           sous les ring"). Aujourd'hui = liseré orange sur la boîte plutôt qu'un 2e
           point, pour ne jamais concurrencer visuellement le point de séance. */}
        <div style={{
          position: "relative", width: curve ? 30 : 38, height: curve ? 30 : 38, borderRadius: "50%",
          background: isSelected ? CLR.accentStrong : "transparent",
          boxShadow: isToday && !isSelected ? `0 0 0 1.5px ${CLR.accentStrong}` : "none",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>
          {ring !== null && <DayRing score={ring} />}
          <span style={{
            position: "relative", zIndex: 1, fontSize: FS.md,
            fontWeight: isSelected ? FW.heavy : FW.semibold,
            color: isSelected ? "#fff" : inMonth ? CLR.surfaceAlt : "rgba(255,255,255,.28)",
          }}>
            {d.getDate()}
          </span>
        </div>
        <span style={{
          width: 6, height: 6, borderRadius: "50%",
          background: dotKind ? DOT_COLOR[dotKind] : "transparent",
        }} />
      </button>
    );
  }

  return (
    <header
      onTouchStart={handleHeaderTouchStart}
      onTouchEnd={handleHeaderTouchEnd}
      style={{
        background: seamless ? "transparent" : DARK_CARD_BG,
        boxShadow: seamless ? "none" : "0 16px 38px rgba(0,0,0,.18)",
        color: "#fff",
      }}>
      {/* Bandeau d'activité tout en haut (2026-10-04) : sportif seulement, côté coach il vit dans la
          barre des sportifs. Toujours monté pour le tiroir et la checklist. */}
      <ActivityPill contentMaxWidth={contentMaxWidth} />
      <div
        ref={rowRef}
        className="relative flex items-center px-4 pb-3 pt-[14px] gap-2"
        style={{ maxWidth: contentMaxWidth, margin: contentMaxWidth ? "0 auto" : undefined }}
      >
        {/* Centré indépendamment de la largeur du bloc de droite (POC 2026-09-24, "ce sélecteur
            doit être centré dans le header"). */}
        <div
          ref={triggerWrapRef}
          style={{
            position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)",
            display: "flex", alignItems: "center", gap: 8,
          }}
        >
          {/* Capsule compacte (2026-10-03, POC poc-element-activation-v5.html) : flèches et date dans
              une seule pilule, pour laisser la place au profil à gauche et à la pilule d'activité à
              droite sans décentrer la date. */}
          <PeriodPill bare={mode === "title"} onPrev={prevPeriod} onNext={nextPeriod}>
          <button
            ref={triggerBtnRef}
            onClick={toggleCalendar}
            disabled={!hasPopup}
            style={{
              fontFamily: FONT.mono, fontSize: mode === "title" ? FS.xl : FS.base, fontWeight: FW.heavy, color: "#fff",
              padding: "0 4px", height: "100%", background: "transparent", cursor: hasPopup ? "pointer" : "default", whiteSpace: "nowrap",
            }}
          >
            {label}
          </button>

          {mounted && calendarOpen && hasPopup && popupPos && createPortal(
            <div
              ref={el => { (popupNodeRef as React.MutableRefObject<HTMLDivElement | null>).current = el; (calDrag.contentRef as React.MutableRefObject<HTMLDivElement | null>).current = el; }}
              /* Mobile (01/12, Gildas : le bas du mois était hors d'atteinte) : plein écran qui défile ; desktop :
                 la fenêtre défile si elle dépasse la hauteur de l'écran. */
              style={isMd ? {
                position: "fixed", top: popupPos.top, left: popupPos.left, transform: "translateX(-50%)",
                zIndex: 2147483100, width: 340, background: CLR.ink, border: `1px solid ${CLR.graphite}`,
                borderRadius: RADIUS.block, padding: 18, boxShadow: "0 16px 48px rgba(0,0,0,.55)",
                maxHeight: `calc(100dvh - ${Math.round(popupPos.top)}px - 16px)`, overflowY: "auto", overscrollBehavior: "contain",
              } : {
                position: "fixed", inset: 0, zIndex: 2147483100, background: CLR.ink,
                padding: "calc(env(safe-area-inset-top, 0px) + 6px) 18px calc(env(safe-area-inset-bottom, 0px) + 24px)",
                overflowY: "auto", overscrollBehavior: "contain", animation: SHEET_IN, ...calDrag.style,
              }}
            >
              {!isMd && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", marginBottom: 4, position: "relative" }}>
                  <button type="button" aria-label="Fermer le calendrier" {...calDrag.handle}
                    style={{ position: "absolute", left: "50%", top: 0, transform: "translateX(-50%)", width: 120, height: 32, border: 0, background: "none", display: "grid", placeItems: "center", ...calDrag.handle.style }}>
                    <span aria-hidden style={{ display: "block", width: 42, height: 5, borderRadius: RADIUS.pill, background: "rgba(255,255,255,.25)" }} />
                  </button>
                  <button type="button" aria-label="Fermer le calendrier" onClick={() => setCalendarOpen(false)}
                    style={{ width: 44, height: 44, borderRadius: "50%", display: "grid", placeItems: "center", background: "rgba(255,255,255,.08)", color: "#fff", cursor: "pointer" }}>
                    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                  </button>
                </div>
              )}
              <div className="flex items-center justify-between mb-2">
                <button onClick={() => setCalendarViewDate(subMonths(calendarViewDate, 1))} className="w-[30px] h-[30px] flex items-center justify-center rounded-[8px] text-white" style={{ background: CLR.slate }}>‹</button>
                {/* color:"#fff" explicite (2026-09-26, fix contraste) — ce span est portalé dans
                   document.body, hors de l'ancêtre <header> qui pose color:#fff : sans lui il
                   retombait sur le noir par défaut du document, quasi invisible sur ce fond dark. */}
                <span style={{ fontFamily: FONT.mono, fontSize: FS.lg, fontWeight: FW.bold, color: "#fff" }}>{cap(format(calendarViewDate, "MMMM yyyy", { locale: fr }))}</span>
                <button onClick={() => setCalendarViewDate(addMonths(calendarViewDate, 1))} className="w-[30px] h-[30px] flex items-center justify-center rounded-[8px] text-white" style={{ background: CLR.slate }}>›</button>
              </div>
              {onOpenBilan && (() => {
                const monthStart = format(startOfMonth(calendarViewDate), "yyyy-MM-dd");
                const monthEnd = format(addDays(addMonths(startOfMonth(calendarViewDate), 1), -1), "yyyy-MM-dd");
                if (monthStart > today || (bilanSince && monthEnd < bilanSince)) return null;
                return (
                  <div style={{ display: "flex", justifyContent: "center", marginBottom: 6 }}>
                    <button onClick={() => { setCalendarOpen(false); onOpenBilan("month", monthStart); }} style={{ fontSize: FS.base, fontWeight: FW.heavy, color: CLR.infoLight, cursor: "pointer", background: "transparent" }}>Bilan du mois ›</button>
                  </div>
                );
              })()}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", marginBottom: 4 }}>
                {WEEKDAY_LABELS.map((d, i) => (
                  <div key={i} style={{ textAlign: "center", fontSize: FS.sm, fontWeight: FW.bold, color: "rgba(255,255,255,.4)", padding: "4px 0" }}>{d}</div>
                ))}
              </div>
              {/* Une ligne par semaine, façon "vue mois" (2026-09-26) — bandeau titre optionnel
                 (programme/label libre, fourni par la page via weekTitleFor) au-dessus de chaque
                 rangée de 7 jours, comme ProgramBanner compact au-dessus de chaque semaine sur
                 /week et /coach/planning. */}
              {gridWeeks.map((week, gi) => {
                const mondayIso = format(week[0], "yyyy-MM-dd");
                const weekLabel = weekTitleFor?.(mondayIso) ?? null;
                const sundayIso = format(week[6], "yyyy-MM-dd");
                const weekBilan = !!onOpenBilan && sundayIso < today && (!bilanSince || sundayIso >= bilanSince);
                return (
                  <div key={gi} style={{ marginBottom: gi < gridWeeks.length - 1 ? 6 : 0 }}>
                    {(weekLabel || weekBilan) && (
                      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "2px 4px 3px" }}>
                        <div style={{
                          flex: 1, minWidth: 0, fontSize: FS["2xs"], fontWeight: FW.heavy, fontFamily: FONT.mono,
                          color: "rgba(255,255,255,.55)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                        }}>
                          {weekLabel}
                        </div>
                        {weekBilan && (
                          <button onClick={() => { setCalendarOpen(false); onOpenBilan!("week", mondayIso); }} style={{ flexShrink: 0, fontSize: FS.xs, fontWeight: FW.heavy, color: CLR.infoLight, cursor: "pointer", background: "transparent" }}>Bilan ›</button>
                        )}
                      </div>
                    )}
                    {(() => {
                      const curve = weekCurveFor?.(mondayIso) ?? null;
                      return (
                        <>
                          {curve && <PlanningCurve days={curve} variant="mini" gap={4} />}
                          <div style={{ display: "grid", gridTemplateColumns: "repeat(7,1fr)", gap: 4, marginTop: curve ? -4 : 0 }}>
                            {week.map(d => renderDayCell(d, !!curve))}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                );
              })}
              <div style={{ display: "flex", justifyContent: onOpenBilan ? "space-between" : "center", marginTop: 10, paddingTop: 10, borderTop: "1px solid rgba(255,255,255,.08)" }}>
                <button onClick={goToday} style={{ fontSize: FS.md, fontWeight: FW.heavy, color: CLR.accentLight, cursor: "pointer" }}>Aujourd'hui</button>
                {onOpenBilan && (
                  <button onClick={() => { setCalendarOpen(false); onOpenBilan("all", today); }} style={{ fontSize: FS.md, fontWeight: FW.heavy, color: CLR.infoLight, cursor: "pointer", background: "transparent" }}>Depuis le début ›</button>
                )}
              </div>
            </div>,
            document.body
          )}
          </PeriodPill>
          {showTodayBtn && (
            <button
              onClick={goToday}
              style={{
                height: 32, paddingLeft: 12, paddingRight: 12, borderRadius: RADIUS.control,
                background: alpha(CLR.accent, 0.22), border: `1px solid ${alpha(CLR.accent, 0.4)}`,
                color: CLR.accentLight, fontSize: FS.xs, fontWeight: FW.heavy, cursor: "pointer", whiteSpace: "nowrap",
              }}
            >
              {isMd ? "Aujourd'hui" : "Auj."}
            </button>
          )}
        </div>

        {/* Checklist à gauche, date au centre, profil à droite (2026-10-04, le bandeau d'activité
            a pris la place de la pilule tout en haut). */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", minHeight: 40 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, maxWidth: sideRoom ?? undefined }}>
            {leftControls}
            <OnboardingChecklist />
            <StreakPill />
          </div>
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8, minWidth: 0, maxWidth: sideRoom ?? undefined }}>
            {extraControls}
          {onProfileClick && (
            <button
              onClick={onProfileClick}
              aria-label="Profil"
              style={{
                width: 40, height: 40, borderRadius: "50%", flexShrink: 0,
                display: "flex", alignItems: "center", justifyContent: "center",
                background: theme === "light" ? "rgba(0,0,0,.05)" : "rgba(255,255,255,.10)",
                border: theme === "light" ? "1px solid rgba(0,0,0,.08)" : "1px solid rgba(255,255,255,.12)",
                color: theme === "light" ? "rgba(0,0,0,.62)" : "rgba(255,255,255,.85)", cursor: "pointer",
              }}
            >
              <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"
                fill="none" stroke="currentColor" strokeWidth="2.15"
                strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 12.2a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6Zm-7.4 8.3a7.4 7.4 0 0 1 14.8 0"/>
              </svg>
            </button>
          )}
          </div>
        </div>
      </div>
    </header>
  );
}
