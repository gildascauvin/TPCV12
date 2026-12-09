import type { Metadata, Viewport } from "next";
import { DM_Sans, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import NativeShell from "@/components/NativeShell";
import DemoSheetLauncher from "@/components/sessions/DemoSheetLauncher";
import { PHProvider } from "@/providers/PostHogProvider";
import { PostHogPageview } from "@/components/PostHogPageview";
import { CLR } from "@/lib/theme";

const dmSans = DM_Sans({
  subsets: ["latin"],
  style: ["normal", "italic"],
  display: "swap",
  variable: "--font-dm-sans",
});

/* Police mono additive (2026-09-25, glow-up typo — POC `theperfclub_poc_landing_main_sportif_v1.html`,
   `--fm`) : DM Sans reste la police par défaut du corps de l'app (globals.css) — celle-ci n'est
   utilisée QUE pour les badges/labels/chiffres "data" (ZoneBadge, eyebrows) là où le POC utilise
   `--fm`, jamais pour les titres (`--fd`, une police d'affichage distincte, hors scope de ce chantier
   — l'appliquer aux h1/h2/h3 diviserait la typo entre cette page et le reste de l'app). Poids max
   disponible 700 (pas 900) — les `fontWeight:900` déjà en place ailleurs dégradent proprement vers
   le poids le plus proche chargé. */
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  display: "swap",
  variable: "--font-mono",
});

export const metadata: Metadata = {
  /* Liens absolus des images d'aperçu (opengraph-image, 08/11/2026). */
  metadataBase: new URL("https://go.theperfclub.com"),
  title: "ThePerfClub",
  description: "Ton point forme en 10 secondes, ta séance ajustée à ta forme chaque jour.",
  openGraph: { siteName: "ThePerfClub", title: "ThePerfClub", description: "Ton point forme en 10 secondes, ta séance ajustée à ta forme chaque jour.", locale: "fr_FR", type: "website" },
  twitter: { card: "summary_large_image" },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "ThePerfClub",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
};

export const viewport: Viewport = {
  // Barre du navigateur / sous l'heure sur mobile : fond sombre de l'app (2026-10-02).
  themeColor: CLR.night,
};

const IOS_APP_COVER = `(function(){try{var u=navigator.userAgent;if(u.indexOf("TPCHeart")<0||!/iPhone|iPad|iPod/.test(u))return;document.documentElement.classList.add("native-cover");var c="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover";var m=document.querySelector('meta[name="viewport"]');if(m){m.setAttribute("content",c)}else{m=document.createElement("meta");m.name="viewport";m.content=c;document.head.appendChild(m)}}catch(e){}})();`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="fr" className={`${dmSans.variable} ${plexMono.variable}`}>
      <head>
        <link rel="icon" type="image/x-icon" href="/favicon.ico" />
        <link rel="icon" type="image/png" sizes="64x64" href="/favicon-64.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <link rel="preconnect" href="https://eu.i.posthog.com" />
        <link rel="preconnect" href="https://www.theperfclub.com" crossOrigin="anonymous" />
        <link rel="preconnect" href="https://js.stripe.com" />
        {/* App iOS (01/12/2026) : la page couvre la bande de l'heure dès le premier affichage. iOS ne relit pas
            toujours viewport-fit quand il change après le chargement (NativeShell le faisait trop tard sur un vrai
            iPhone). Reconnu au marqueur d'user agent des builds iOS (TPCHeart, capacitor.config.ts). */}
        <script dangerouslySetInnerHTML={{ __html: IOS_APP_COVER }} />
      </head>
      <body>
        <PHProvider>
          <PostHogPageview />
          {children}
        </PHProvider>
        <ServiceWorkerRegister />
        <NativeShell />
        <DemoSheetLauncher />
      </body>
    </html>
  );
}
