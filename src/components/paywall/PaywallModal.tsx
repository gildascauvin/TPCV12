"use client";

import { Skel } from "@/components/ui/Skeleton";
import { isNativeApp } from "@/lib/nativeGoogleAuth";
import NativeCheckout from "@/components/paywall/NativeCheckout";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { loadStripe } from "@stripe/stripe-js";
import { Elements, PaymentElement, PaymentRequestButtonElement, useStripe, useElements } from "@stripe/react-stripe-js";
import type { PaymentRequest } from "@stripe/stripe-js";
import posthog from "@/lib/ph";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { useExitAnimation } from "@/hooks/useExitAnimation";
import { DARK_CARD_BG, CLR, FS, FW, LS, RADIUS, alpha, FONT } from "@/lib/theme";
import { PAYWALL_AVATARS } from "@/components/paywall/paywallAvatars";

let _stripePromise: ReturnType<typeof loadStripe> | null = null;
export function getStripePromise() {
  if (!_stripePromise) _stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!);
  return _stripePromise;
}

import { EXIT_PROMO, exitOfferAccepted, exitPrice, euros } from "@/lib/exitOffer";

export type Billing = "monthly" | "annual";

interface PaywallModalProps {
  mode: "athlete" | "coach";
  allowDismiss?: boolean;
  onClose?: () => void;
  onSuccess: () => void;
  initialBilling?: "monthly" | "annual";
  /** Titre affiché sous l'eyebrow, au-dessus des cartes de prix. Défaut générique si absent. */
  headline?: string;
  /** Tag l'event trial_started pour l'A/B test onboarding court — absent hors onboarding (gating in-app). */
  abVariant?: string;
}

export const PRICING = {
  athlete: { monthly: 9,  annual: 78,  annualMonthly: 6.50 },
  coach:   { monthly: 39, annual: 348, annualMonthly: 29.00 },
};

/* CTA final (soumission Stripe) — essai 14 jours de retour (2026-09-13, voir CLAUDE.md), CB
   requise mais 0€ dû aujourd'hui (`trial_period_days` côté /api/stripe/subscribe). Reste le seul
   écran qui déclenche un vrai paiement (Stripe crée l'abonnement en statut "trialing"),
   contrairement à l'écran priming qui ne fait qu'avancer vers celui-ci (voir PricingPriming.tsx /
   Actions "Continuer →"). */
export const PAYWALL_CTA_LABEL: Record<"athlete" | "coach", string> = {
  // 2026-10-30 : « Débloquer Elite — 14 jours offerts » remplacé (Gildas). Bouton du priming (web) et achat natif.
  athlete: "Commencer mon essai gratuit",
  coach: "Commencer mon essai gratuit",
};
/* Bouton du formulaire de carte (web, 2026-10-30) : un autre verbe que le priming, qui ne fait qu'ouvrir ce formulaire. */
export const PAYWALL_SUBMIT_LABEL = "Activer mon essai gratuit";

// Doit rester en phase avec TRIAL_DAYS dans /api/stripe/subscribe/route.ts et PricingPriming.tsx.
const TRIAL_DAYS = 14;

/* Preuve sociale — partagée entre l'onboarding (paywall_form) et le paywall in-app
   (usePaywall/PrimingJourneyModal), pour rester "exactement les mêmes écrans". */
export { PAYWALL_AVATARS };

export const PAYWALL_TESTIMONIALS = {
  athlete: {
    quote: "ThePerfClub a totalement changé la façon dont je structure mes entraînements. Je suis passé de « plus c'est mieux » à une vraie autorégulation. Mes résultats ont suivi.",
    name: "Franck G.",
    role: "Sportif · Membre ThePerfClub",
    photo: "https://www.theperfclub.com/wp-content/uploads/2021/03/Antoine-serpe-handball-powerlifting-1536x978.png",
  },
  coach: {
    quote: "Je pensais que ThePerfClub était encore un outil pour créer des séances. Cela va bien plus loin : gestion du volume, de la fatigue, autorégulation. Un véritable tableau de bord.",
    name: "Killian Anno",
    role: "Préparateur physique · Rugby Club d'Arcachon",
    photo: "https://www.theperfclub.com/wp-content/uploads/2021/10/rugby-1024x820.png",
  },
};

/* Exporté pour réutilisation par les 2 écrans plein-page de l'onboarding (paywall_priming/
   paywall_form dans OnboardingFlow.tsx) — même logique Stripe, pas de duplication. */
export function CheckoutForm({
  mode, billing, footerPortalNode, onSuccess, abVariant, ctaLabel, showBillingLegal = true, promo,
}: {
  mode: "athlete" | "coach";
  billing: Billing;
  footerPortalNode: HTMLDivElement | null;
  onSuccess: () => void;
  abVariant?: string;
  /** Libellé du CTA — défaut role-aware ("Débloquer mon programme"/"Débloquer mon espace coach") si absent. */
  ctaLabel?: string;
  /** Désactivé sur l'onboarding (2026-07-30) : le reçu "Dû aujourd'hui / Renouvellement..." rendu juste au-dessus
      (OnboardingFlow.tsx) dit déjà tout ça, plus précisément — répéter la phrase ici ferait doublon. */
  showBillingLegal?: boolean;
  /** Code promo de l'offre de sortie (mensuel ou annuel, voir src/lib/exitOffer.ts). */
  promo?: string;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paymentRequest, setPaymentRequest] = useState<PaymentRequest | null>(null);
  const [elementReady, setElementReady] = useState(false);
  // Garde anti double envoi (31/10) : `disabled` ne s'applique qu'au rendu suivant.
  const submittingRef = useRef(false);

  const p = PRICING[mode];

  useEffect(() => {
    if (!stripe) return;
    /* Rien n'est dû aujourd'hui (31/10) : la feuille Apple Pay / Google Pay affichait « 78,00 € » au
       moment de payer. Total à 0 €, le prix après l'essai dans le libellé. */
    const after = promo
      ? (billing === "annual" ? `${euros(exitPrice(mode, billing).now)} la 1re année` : `${euros(exitPrice(mode, billing).now)}/mois`)
      : (billing === "annual" ? `${euros(p.annual)}/an` : `${euros(p.monthly)}/mois`);
    const pr = stripe.paymentRequest({
      country: "FR",
      currency: "eur",
      total: { label: `ThePerfClub · ${TRIAL_DAYS} jours offerts, puis ${after}`, amount: 0 },
      requestPayerName: false,
      requestPayerEmail: false,
    });
    pr.canMakePayment().then(result => { if (result) setPaymentRequest(pr); });
    pr.on("paymentmethod", async (ev) => {
      if (submittingRef.current) { ev.complete("fail"); return; }
      submittingRef.current = true;
      setLoading(true);
      setError(null);
      const res = await fetch("/api/stripe/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentMethodId: ev.paymentMethod.id, plan: mode, billing, promo }),
      });
      if (!res.ok) {
        ev.complete("fail");
        const body = await res.json().catch(() => null);
        setError(body?.error ?? "Le paiement n'a pas pu aboutir. Réessaie.");
        setLoading(false);
        submittingRef.current = false;
      } else {
        ev.complete("success");
        posthog.capture("trial_started", { plan: mode, billing, method: "wallet", ...(promo ? { promo } : {}), ...(abVariant ? { ab_variant: abVariant } : {}) });
        onSuccess();
      }
    });
  }, [stripe, billing]); // eslint-disable-line react-hooks/exhaustive-deps

  const priceStr = promo ? (billing === "annual" ? `${euros(exitPrice(mode, billing).now)} la 1re année, puis ${euros(p.annual)}/an` : `${euros(exitPrice(mode, billing).now)}/mois pendant 12 mois, puis ${euros(p.monthly)}/mois`) : billing === "annual" ? `${euros(p.annualMonthly)}/mois (${euros(p.annual)}/an)` : `${euros(p.monthly)}/mois`;
  const effectiveCtaLabel = ctaLabel ?? PAYWALL_SUBMIT_LABEL;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || !elementReady || submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true);
    setError(null);

    try {
      const { error: confirmError, setupIntent } = await stripe.confirmSetup({
        elements,
        redirect: "if_required",
      });

      if (confirmError) {
        setError(confirmError.message ?? "Ta carte n'a pas pu être enregistrée. Vérifie-la et réessaie.");
        setLoading(false);
        submittingRef.current = false;
        return;
      }

      const res = await fetch("/api/stripe/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setupIntentId: setupIntent?.id, plan: mode, billing, promo }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error ?? "Le paiement n'a pas pu aboutir. Réessaie.");
        setLoading(false);
        submittingRef.current = false;
        return;
      }

      posthog.capture("trial_started", { plan: mode, billing, ...(promo ? { promo } : {}), ...(abVariant ? { ab_variant: abVariant } : {}) });
      onSuccess();
    } catch {
      setError("Le formulaire de paiement n'est pas encore prêt. Réessaie dans un instant.");
      setLoading(false);
      submittingRef.current = false;
    }
  }

  return (
    <>
      <form id="checkout-form" onSubmit={handleSubmit}>
        {paymentRequest && (
          <>
            <PaymentRequestButtonElement
              options={{
                paymentRequest,
                style: { paymentRequestButton: { type: "default", theme: "dark", height: "48px" } },
              }}
            />
            <div style={{ display: "flex", alignItems: "center", gap: 10, margin: "14px 0" }}>
              <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,.12)" }} />
              <span style={{ fontSize: FS.xs, color: "rgba(255,255,255,.5)", fontWeight: FW.semibold }}>ou payer par carte</span>
              <div style={{ flex: 1, height: 1, background: "rgba(255,255,255,.12)" }} />
            </div>
          </>
        )}
        <PaymentElement
          options={{ layout: "tabs", wallets: { applePay: "never", googlePay: "never" } }}
          onReady={() => setElementReady(true)}
        />

        {error && (
          <div style={{ color: "#ff8a8a", fontSize: FS.sm, marginTop: 10, padding: "8px 12px", background: alpha(CLR.alert, 0.14), borderRadius: RADIUS.control }}>
            {error}
          </div>
        )}
      </form>

      {footerPortalNode && createPortal(
        <div style={{ padding: "20px 28px 20px", background: alpha(CLR.night, 0.85), borderTop: "1px solid rgba(255,255,255,.08)" }}>
          {showBillingLegal && (
            /* Sur une seule ligne (2026-09-16, retour explicite de Gildas — "les écrans sont trop
               chargés") : la mention "sauf annulation en 1 clic..." est retirée d'ici — déjà dite
               par PRICING_PRIMING_GUARANTEE_CAPTION sur l'écran précédent (priming), pas la peine
               de la répéter une 2e fois juste avant de payer. */
            <div style={{ fontSize: FS.xs, color: "rgba(255,255,255,.55)", textAlign: "center", margin: "0 0 10px", lineHeight: 1.5 }}>
              0 € dû aujourd&apos;hui, {TRIAL_DAYS} jours offerts. Puis {priceStr}
            </div>
          )}

          <button
            type="submit"
            form="checkout-form"
            disabled={!stripe || !elementReady || loading}
            style={{
              width: "100%", height: 50, borderRadius: RADIUS.block, border: "none",
              background: loading ? CLR.graphite : CLR.accent,
              color: "#fff", fontSize: FS.md, fontWeight: FW.black, cursor: loading ? "default" : "pointer",
              letterSpacing: LS.snug,
            }}
          >
            {loading ? "Traitement..." : effectiveCtaLabel}
          </button>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 10, marginBottom: showBillingLegal ? 4 : 0 }}>
            <svg width="12" height="14" viewBox="0 0 12 14" fill="none">
              <rect x="1" y="5" width="10" height="8" rx="2" stroke="rgba(255,255,255,.5)" strokeWidth="1.2" />
              <path d="M4 5V3.5a2 2 0 114 0V5" stroke="rgba(255,255,255,.5)" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
            <span style={{ fontSize: FS.xs, color: "rgba(255,255,255,.5)" }}>Paiement sécurisé{!showBillingLegal && " · Résiliable à tout moment"}</span>
          </div>
        </div>,
        footerPortalNode
      )}
    </>
  );
}

export default function PaywallModal({ mode, allowDismiss = true, onClose, onSuccess, initialBilling, headline, abVariant }: PaywallModalProps) {
  const { isMd, w } = useBreakpoint();
  const { close, exitClass } = useExitAnimation(onClose);
  const [clientSecret, setClientSecret] = useState<string | null>(null);
  const [loadingIntent, setLoadingIntent] = useState(true);
  const [setupError, setSetupError] = useState<"auth" | "other" | null>(null);
  const [footerPortalNode, setFooterPortalNode] = useState<HTMLDivElement | null>(null);

  /* Plus de setter (2026-09-16) — le bloc "Facturé annuellement/Modifier" qui l'utilisait a été
     retiré (voir plus bas) : le choix mensuel/annuel se fait sur l'écran priming, avant celui-ci,
     et ne change plus une fois ici. */
  // App iOS : achat Apple (NativeCheckout), jamais de Stripe ni de setup-intent.
  const native = isNativeApp();
  // Offre de sortie acceptée (web) : formule choisie sur l'offre (mensuel ou annuel), code promo envoyé à /api/stripe/subscribe.
  const [promo] = useState<string | undefined>(() => !native && exitOfferAccepted() ? EXIT_PROMO : undefined);
  const [billing] = useState<Billing>(initialBilling ?? "annual");

  useEffect(() => {
    posthog.capture("paywall_form_viewed", { plan: mode, ...(abVariant ? { ab_variant: abVariant } : {}) });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* Échec du chargement (31/10) : message en français et bouton « Réessayer » (avant : « Erreur: Unauthorized »
     et un bouton grisé pour toujours). Session expirée : renvoi vers la connexion. */
  function loadIntent() {
    setLoadingIntent(true); setSetupError(null);
    fetch("/api/stripe/setup-intent", { method: "POST" })
      .then(async r => ({ status: r.status, json: await r.json().catch(() => null) }))
      .then(({ status, json }) => {
        if (!json?.clientSecret) { setSetupError(status === 401 ? "auth" : "other"); setLoadingIntent(false); return; }
        setClientSecret(json.clientSecret);
        setLoadingIntent(false);
      })
      .catch(() => { setSetupError("other"); setLoadingIntent(false); });
  }
  useEffect(() => {
    if (native) { setLoadingIntent(false); return; }
    loadIntent();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /* Réassurance condensée en une ligne (2026-09-16, 2e itération — retour explicite de Gildas :
     "renforcer le testimonial" plutôt que la faire concurrencer par 3 blocs de réassurance) — sous
     le titre du form, sur desktop ET mobile (avant, seulement 3 lignes séparées, mobile only). */
  const testimonial = PAYWALL_TESTIMONIALS[mode];
  const p = PRICING[mode];
  // App iOS (refus App Store 3.1.2(c), 2026-10-09) : montant facturé seul, et le 0€ de l'essai pas plus en vue que lui.
  const due = promo ? (billing === "annual" ? `${euros(exitPrice(mode, billing).now)} (1re année)` : `${euros(exitPrice(mode, billing).now)}/mois`) : billing === "annual"
    ? native ? `${euros(p.annual)}/an` : `${euros(p.annualMonthly)}/mois (${euros(p.annual)}/an)`
    : `${euros(p.monthly)}/mois`;
  const endDate = (() => { const d = new Date(); d.setDate(d.getDate() + TRIAL_DAYS); return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" }); })();

  /* Même cadre que le priming (2026-10-07) : modale centrée sur desktop (récap + témoignage à
     gauche, formulaire à droite), plein écran sur mobile. Le footer Stripe (CheckoutForm, portail)
     reste un flex item non scrollable sous le formulaire. */
  const columns = isMd && w >= 860;
  const mono = FONT.mono;

  const recap = (
    <div style={{ background: "rgba(255,255,255,.055)", border: "1px solid rgba(255,255,255,.10)", borderRadius: RADIUS.block, padding: "4px 16px" }}>
      {[
        { l: "Aujourd'hui", v: "0€", big: !native },
        { l: `Le ${endDate}`, v: due },
        ...(promo ? [{ l: `Code ${promo}`, v: billing === "annual" ? "-30 % la 1re année" : "-30 % pendant 12 mois" }] : []),
        { l: "Annulation", v: "1 clic" },
      ].map((r, i) => (
        <div key={r.l} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "11px 0", borderTop: i ? "1px solid rgba(255,255,255,.07)" : "none", fontSize: FS.md, color: "rgba(255,255,255,.85)" }}>
          <span>{r.l}</span>
          <span style={{ fontFamily: mono, fontWeight: FW.bold, fontSize: r.big ? FS.xl : FS.md, color: r.big ? CLR.successLight : "#fff", whiteSpace: "nowrap" }}>{r.v}</span>
        </div>
      ))}
    </div>
  );
  const proof = (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ background: "rgba(255,255,255,.055)", border: "1px solid rgba(255,255,255,.10)", borderRadius: RADIUS.block, padding: "14px 16px" }}>
        <div style={{ fontSize: FS.base, color: "rgba(255,255,255,.9)", lineHeight: 1.6, fontStyle: "italic", marginBottom: 10 }}>&ldquo;{testimonial.quote}&rdquo;</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 28, height: 28, borderRadius: "50%", overflow: "hidden", flexShrink: 0 }}>
            <img src={testimonial.photo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
          </div>
          <div>
            <div style={{ fontFamily: mono, fontSize: FS.sm, fontWeight: FW.bold, color: "#fff" }}>{testimonial.name}</div>
            <div style={{ fontSize: FS.xs, color: "rgba(255,255,255,.5)" }}>{testimonial.role}</div>
          </div>
          <div style={{ marginLeft: "auto", display: "flex", gap: 2 }}>
            {[0, 1, 2, 3, 4].map(i => <span key={i} style={{ color: CLR.warn, fontSize: FS.sm }}>★</span>)}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ display: "flex" }}>
          {PAYWALL_AVATARS.map((src, i) => (
            <div key={i} style={{ width: 28, height: 28, borderRadius: "50%", border: `2px solid ${CLR.night}`, marginLeft: i > 0 ? -9 : 0, overflow: "hidden", flexShrink: 0, position: "relative", zIndex: 5 - i }}>
              <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
            </div>
          ))}
        </div>
        <div>
          <div style={{ fontSize: FS.sm, fontWeight: FW.heavy, color: "#fff", lineHeight: 1.2 }}>+600 sportifs, coachs et clubs</div>
          <div style={{ fontSize: FS.xs, color: "rgba(255,255,255,.5)", marginTop: 1 }}>font confiance à ThePerfClub</div>
        </div>
      </div>
    </div>
  );
  const backBtn = allowDismiss && onClose && (
    <button onClick={close} style={{ background: "none", border: "none", color: "rgba(255,255,255,.6)", fontSize: FS.base, fontWeight: FW.bold, cursor: "pointer", padding: 0, alignSelf: "flex-start" }}>
      ← Retour aux offres
    </button>
  );
  const form = (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {!columns && backBtn}
      <span style={{ alignSelf: "flex-start", fontFamily: mono, fontSize: FS.xs, fontWeight: FW.bold, letterSpacing: LS.caps, textTransform: "uppercase", color: CLR.successLight, background: alpha(CLR.success, 0.20), padding: "5px 11px", borderRadius: RADIUS.pill }}>
        🔓 {TRIAL_DAYS} jours offerts
      </span>
      <div style={{ fontFamily: FONT.display, fontSize: isMd ? FS["5xl"] : FS["4xl"], fontWeight: FW.bold, letterSpacing: LS.tight, color: "#fff" }}>{headline || "Active Elite"}</div>
      <div style={{ fontSize: FS.md, color: "rgba(255,255,255,.6)", marginTop: -4, marginBottom: 6 }}>0 € aujourd&apos;hui · Annulation en 1 clic · Sans engagement</div>
      {loadingIntent && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10, padding: "12px 0" }}>
          <Skel dark h={46} r={12} /><div style={{ display: "flex", gap: 10 }}><Skel dark h={46} r={12} /><Skel dark h={46} r={12} /></div><Skel dark h={46} r={12} />
        </div>
      )}
      {setupError && (
        <div style={{ color: CLR.dangerPale, fontSize: FS.md, textAlign: "center", padding: "12px 0", lineHeight: 1.5 }}>
          {setupError === "auth" ? "Ta session a expiré. Reconnecte-toi pour continuer." : "Le formulaire de paiement ne s'est pas chargé."}
          <div style={{ marginTop: 10 }}>
            {setupError === "auth"
              ? <a href="/login" style={{ color: CLR.accentLight, fontWeight: FW.heavy, textDecoration: "none" }}>Me reconnecter</a>
              : <button type="button" onClick={loadIntent} style={{ background: "rgba(255,255,255,.08)", border: "1px solid rgba(255,255,255,.18)", color: "#fff", borderRadius: RADIUS.control, padding: "10px 18px", fontWeight: FW.heavy, fontSize: FS.md, cursor: "pointer" }}>Réessayer</button>}
          </div>
        </div>
      )}
      {native && (
        <NativeCheckout mode={mode} billing={billing} footerPortalNode={footerPortalNode} onSuccess={onSuccess} abVariant={abVariant} ctaLabel={PAYWALL_CTA_LABEL[mode]} />
      )}
      {!native && clientSecret && (
        <Elements
          stripe={getStripePromise()}
          options={{ clientSecret, locale: "fr", appearance: { theme: "night", variables: { colorPrimary: CLR.accent, colorBackground: CLR.ink, borderRadius: "12px" } } }}
        >
          <CheckoutForm mode={mode} billing={billing} footerPortalNode={footerPortalNode} onSuccess={onSuccess} abVariant={abVariant} showBillingLegal={false} promo={promo} />
        </Elements>
      )}
    </div>
  );
  // Échap ferme comme la croix (31/10).
  useEffect(() => {
    if (!allowDismiss || !onClose) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  const closeBtn = allowDismiss && onClose && (
    <button onClick={close} aria-label="Fermer" style={{ position: "absolute", top: 14, right: 14, width: 34, height: 34, borderRadius: "50%", background: "rgba(255,255,255,.08)", border: "1px solid rgba(255,255,255,.14)", cursor: "pointer", fontSize: FS["3xl"], color: "rgba(255,255,255,.75)", lineHeight: 1, display: "flex", alignItems: "center", justifyContent: "center", zIndex: 5 }}>×</button>
  );
  const footer = <div ref={setFooterPortalNode} style={{ flexShrink: 0 }} />;

  return (
    <div
      className={exitClass}
      style={{
        position: "fixed", inset: 0, zIndex: 2147483100,
        background: "rgba(0,0,0,.62)", backdropFilter: "blur(14px)", WebkitBackdropFilter: "blur(14px)",
        display: "flex", alignItems: "center", justifyContent: "center", padding: isMd ? 24 : 0,
      }}
      onClick={e => { if (isMd && allowDismiss && onClose && e.target === e.currentTarget) close(); }}
    >
      <div style={{
        position: "relative", color: "#fff", background: DARK_CARD_BG, overflow: "hidden",
        display: "flex", flexDirection: "column",
        ...(isMd
          ? { width: "min(980px, 100%)", maxHeight: "calc(100dvh - 48px)", border: "1px solid rgba(255,255,255,.16)", borderRadius: RADIUS.card, boxShadow: "0 40px 120px rgba(0,0,0,.55)", animation: "modalIn 0.2s cubic-bezier(0.2,0,0,1)" }
          : { width: "100%", height: "100dvh", animation: "modalIn 0.18s cubic-bezier(0.2,0,0,1)" }),
      }}>
        {closeBtn}
        {columns ? (
          <div style={{ display: "grid", gridTemplateColumns: ".9fr 1.1fr", flex: 1, minHeight: 0 }}>
            <div style={{ padding: "34px 30px", borderRight: "1px solid rgba(255,255,255,.10)", background: "rgba(0,0,0,.18)", display: "flex", flexDirection: "column", gap: 18, overflowY: "auto" }}>
              {backBtn}
              <div>
                <div style={{ fontFamily: mono, fontSize: FS.xs, fontWeight: FW.bold, letterSpacing: LS.caps, textTransform: "uppercase", color: CLR.accentLight, marginBottom: 10 }}>
                  Elite · {billing === "annual" ? "Annuel" : "Mensuel"}
                </div>
                <div style={{ fontFamily: FONT.display, fontSize: FS["5xl"], fontWeight: FW.bold, letterSpacing: LS.tight, lineHeight: 1.2 }}>
                  {mode === "coach" ? "Tes sportifs, une décision chaque jour." : "Chaque séance ajustée à ta forme."}
                </div>
              </div>
              {recap}
              {proof}
            </div>
            <div style={{ display: "flex", flexDirection: "column", minHeight: 0 }}>
              <div style={{ flex: 1, overflowY: "auto", padding: "34px 32px 20px" }}>{form}</div>
              {footer}
            </div>
          </div>
        ) : (
          <>
            <div style={{ flex: 1, overflowY: "auto", padding: isMd ? "34px 28px 20px" : "28px 16px 20px", display: "flex", flexDirection: "column", gap: 20 }}>
              {form}
              {recap}
              {proof}
            </div>
            {footer}
          </>
        )}
      </div>
    </div>
  );
}
