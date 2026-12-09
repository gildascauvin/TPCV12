---
name: design-system
description: Tokens visuels de ThePerfClub (couleurs, tailles de texte, graisses, interlettrage, arrondis, ombres, sur-titres) et composant Button, à charger avant d'écrire ou de modifier tout style dans src/. Mots-clés : couleur, hex, fontSize, fontWeight, borderRadius, letterSpacing, token, theme.ts, CLR, FS, FW, RADIUS, bouton, CTA, eyebrow, design system.
---

# Design system

Tout vient de `src/lib/theme.ts`. Doc complète, inventaire et pièges : `docs/design-system.md`.

## Règle
Aucune valeur visuelle en dur dans un composant. On importe :
```ts
import { CLR, FS, FW, LS, RADIUS, SHADOW, GRAD, FONT, TYPE, alpha } from "@/lib/theme";
import Button, { buttonStyle } from "@/components/ui/Button";
```
- Couleur : `CLR.ink`, `CLR.muted`, `CLR.accent`… ; opacité : `alpha(CLR.accent, .12)`. Blanc et noir purs restent `"#fff"` et `rgba(255,255,255,x)`.
- Texte : `fontSize: FS.base` (13), `FS.md` (14)… ; `fontWeight: FW.bold` (700, défaut d'interface), `FW.heavy` (titres), `FW.black` (grands chiffres).
- Sur-titre en capitales : `style={{ ...TYPE.eyebrow, color: CLR.muted }}` (ou `eyebrowSm`).
- Arrondis : `RADIUS.chip` 8 / `control` 12 / `block` 16 / `card` 24 / `pill` 999 ; deux éléments posés l'un sur l'autre ou côte à côte prennent le même rayon.
- Bouton principal : `<Button size="lg" full>` ou, sur un `<a>`/`<Link>`, `style={{ ...buttonStyle("primary", "md"), marginTop: 12 }}`. Ne plus recopier `GRAD.cta` + ombre + padding.
- Espacements : grille de 2 px (4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32), en nombres.

## Ne pas faire
- Ne pas ajouter une couleur « presque pareille » : prendre le token le plus proche ; s'il manque un rôle, l'ajouter dans `CLR` ET dans `scripts/design-tokens/palette.mjs`, puis `node scripts/design-tokens/sync-css.mjs`.
- Ne jamais fusionner `CLR.alert` (#d10000) avec `CLR.danger` : c'est un identifiant de sévérité (`color === CLR.alert`).
- Ne pas comparer ou indexer par une couleur écrite en dur : utiliser `[CLR.x]` / `=== CLR.x`.
- Palettes de données (`ringColors.ts`, `physioColors.ts`, zones, bilans) : hors tokens, ne pas les « normaliser ».

## Contrôle
`node scripts/design-tokens/codemod.mjs` (dry-run) liste ce qui reste en dur dans le code neuf ; `--apply` le convertit. À lancer avant de livrer un chantier visuel.
