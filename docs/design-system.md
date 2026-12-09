# Design system ThePerfClub

Source unique : `src/lib/theme.ts`. Composant : `src/components/ui/Button.tsx`.
Règles d'usage pour le code : skill `.claude/skills/design-system/SKILL.md`.

## 1. Inventaire avant/après (08/12/2026)

| | Avant | Après |
|---|---|---|
| Couleurs hex en dur (hors blanc/noir) | ~2 350, **357 valeurs distinctes** | 341 restantes, toutes hors système (voir §3) |
| Couleurs passées par un token | 4 | **2 262** (`CLR.*` / `alpha()`) |
| Tailles de texte distinctes | **51** (dont 12 demi-pixels) | **19** (`FS.*`), 1 738 usages |
| Graisses distinctes | 9 (300 → 1000) | **5** (`FW.*`), 1 098 usages |
| Arrondis distincts | ~17 | **5** (`RADIUS.*`) + cercles/modales > 24 px laissés |
| Interlettrages distincts | ~35 | **6** (`LS.*`) |
| Sur-titres mono en capitales | 203 variantes à la main | `TYPE.eyebrow` / `TYPE.eyebrowSm` (137) |
| Bouton principal | 99 copies du dégradé, 3 hauteurs × N paddings | `buttonStyle()` / `<Button>` (66) |
| Tokens Tailwind / CSS | périmés (`#f1f1f1`, `#1f2428`, `#e44700`) | branchés sur `theme.ts` |

Avant : 4 456 `style={{}}` pour 274 `className`. Le style inline reste la convention (Tailwind n'est pas utilisé dans les composants), mais il ne contient plus de valeurs brutes.

### Quasi-doublons fusionnés (exemples)
Rattachement par distance perceptuelle OKLab (seuil 0,035, ~imperceptible côte à côte), avec un garde-fou de saturation pour ne jamais coller une teinte pâle sur un gris.

| Token | Valeurs absorbées (occurrences) |
|---|---|
| `ink #171b1f` | #1f2428 (ancien token `text`), #18181b, #1a1f24, #14181b, #161616, #1c1c1c, #171717, #111… (27 valeurs) |
| `accentStrong #f04a08` | #e8470c, #e8460a, #e8571a, #ff3d00 |
| `accentLight #ff8a55` | #ff8a5c (20), #f6803f, #ef8544, #ff8a4c… |
| `muted #8a8f94` | #7b7f82 (ancien token), #9a9ea1, #9a9ea3 |
| `text2 #62686e` | #6b7177, #666, #5b6168, #5f656b, #555, #555b60… |
| `surfaceAlt #f7f6f4` | #f7f8f9 (33), #f5f5f5, #faf9f7, #f4f3f1, #fafafa… |
| `danger #c81e1e` | #b42318, #dc2626, #b91c1c |
| `success #2f9e44` | #23a35a, #1f9d55, #16a34a |

Table complète : `node scripts/design-tokens/codemod.mjs --stats=…` ou `palette.mjs`.

## 2. Tokens

### Couleurs `CLR` (+ `alpha(CLR.x, .2)` pour l'opacité)
- **Neutres** : `page` #f1f0ee · `surfaceAlt` #f7f6f4 · `line` #e8e4df · `lineStrong` #d9d6d1 · `faint` #c7ccd1 · `subtle` #a9aeb3 · `muted` #8a8f94 · `text2` #62686e · `graphite` #3a3f44 · `slate` #2c3236 · `ink` #171b1f · `night` #070a0d
- **Marque** : `accent` #d44000 · `accentStrong` #f04a08 · `accentBright` #ff6a2b (sur sombre) · `accentLight` #ff8a55 (texte sur sombre) · `accentPale` #ffb08a · `accentTint` #fff3ee · `accentDeep` #a83300
- **Statuts** (toujours doublés d'un mot/icône) : `success` / `successDeep` / `successLight` / `successPale` / `successTint`, idem `warn*`, `danger*`, `info*`, plus `violet`, `violetLight`
- **`alert` #d10000** : rouge de sévérité « alerte ». Il sert d'identifiant dans `decisionCard.ts`, `metricCards.ts` et `fatigueSignature.ts` (`color === CLR.alert`). Ne jamais le fusionner avec `danger`.
- Blanc/noir purs (`#fff`, `rgba(255,255,255,x)`, `rgba(0,0,0,x)`) restent écrits tels quels.

### Texte `FS` (px)
`3xs` 9 · `2xs` 10 · `xs` 11 · `sm` 12 · `base` 13 · `md` 14 · `lg` 15 · `xl` 16 · `2xl` 18 · `3xl` 20 · `4xl` 22 · `5xl` 26 · `6xl` 30 · `7xl` 34 · `d1` 40 · `d2` 48 · `d3` 56 · `d4` 64 · `d5` 80
Arrondi appliqué : demi-pixels vers le haut (12,5 → 13), 17 → 18, 19 → 20, 24 → 26, 32 → 34, 36 → 34.

### Graisses `FW`
`regular` 400 · `semibold` 600 (absorbe 500/650) · `bold` 700 · `heavy` 800 · `black` 900 (absorbe 950/1000).
La police mono (IBM Plex Mono) n'est chargée qu'en 500-700 : au-delà, le rendu reste à 700.

### Interlettrage `LS`
`tighter` -0.03em · `tight` -0.02em · `snug` -0.01em · `wide` 0.04em · `caps` 0.08em · `capsWide` 0.12em

### Arrondis `RADIUS` (échelle du 02/10/2026, enfin appliquée)
`chip` 8 · `control` 12 · `block` 16 · `card` 24 · `pill` 999. Cercles : `"50%"`.
Conversion **toujours vers le haut** (2 → 8, 10 → 12, 14 → 16, 18-22 → 24), pour qu'un cercle reste un cercle. Valeurs > 24 (modales à 28-30, ronds) laissées telles quelles.

### Autres
- `FONT.mono`, `FONT.display`
- `TYPE.eyebrow` (mono 11 / 700 / 0.12em / capitales), `TYPE.eyebrowSm` (10 / 0.08em)
- `GRAD.cta` (dégradé du bouton principal)
- `SHADOW.card` / `cta` / `ctaSm` / `modal`
- `DARK_CARD_BG` (fond sombre « glow cyan », existant)

## 3. Ce qui reste hors tokens (volontairement)
- **Palettes de données** : `ringColors.ts` (palette « Braise » de l'anneau), `physioColors.ts`, zones cardio, signatures de fatigue, couleurs des bilans (#a0ebcd, #8fe0b0, #3f7f9a…). Elles encodent une échelle, pas l'identité visuelle.
- **Logos tiers** : Google, WhatsApp, Android.
- **Dégradés sombres d'alerte** (AlertBox) et quelques teintes uniques à un seul écran : 198 valeurs distinctes, presque toutes à 1 ou 2 occurrences.
- **Espacements** : déjà sur une grille de 2 px à ~95 % (8, 10, 6, 12, 14, 4…). Les passer en tokens rendrait le style inline illisible ; l'échelle 2/4/6/8/10/12/14/16/20/24/28/32 reste la référence.
- Les ~1 800 `rgba(255,255,255,x)` / `rgba(0,0,0,x)` : voiles neutres.

## 4. Composants
- `Button` / `buttonStyle(variant, size, { full, disabled })` : variantes `primary` (dégradé CTA), `secondary` (blanc bordé), `dark`, `ghost` ; tailles `sm` 36 / `md` 46 / `lg` 52 (hauteur minimale, le libellé peut passer sur 2 lignes).
  63 boutons principaux convertis automatiquement. À convertir à la main au fil des chantiers : les 4 boutons en pilule (PhaseLine, ProgressionView, ExitFeedback, UnsavedBanner) et les boutons au fond conditionnel (`disabled ? CLR.line : GRAD.cta`).
- Pas de `Card` ni de `Badge` : les motifs relevés sont trop dispersés pour un composant fidèle. À extraire quand un chantier retouche plusieurs cartes à la fois.

## 5. Outils (`scripts/design-tokens/`)
- `palette.mjs` : palette, rattachements forcés, exclusions, distance OKLab.
- `codemod.mjs` : convertit couleurs, tailles, graisses, interlettrages, arrondis, polices, dégradé, ombres CTA et sur-titres. Dry-run par défaut, `--apply` pour écrire. **Relançable** : relancé sur du code neuf, il ne convertit que les nouvelles valeurs en dur.
- `adopt-buttons.mjs` : bascule les boutons principaux simples sur `buttonStyle()`.
- `sync-css.mjs` : régénère les variables `--c-*` de `globals.css` depuis la palette.
- Sauvegarde d'avant la conversion : `~/Desktop/theperfclub-backups/avant-tokens-2026-12-08/`.

## 6. Pièges rencontrés
- Couleurs servant d'identifiant (`color === "#d10000"`, clés `"#dc2626": {…}` dans AlertBox) : une fusion change la logique. `alert` est resté distinct et les clés d'AlertBox sont devenues `[CLR.danger]`, etc.
- Paramètres par défaut typés littéralement (`color = "#d44000"`) : les tokens sont exposés en `string` / `number` (et pas `as const`) pour ne pas figer les types.
- `fontSize` dans le style d'un `<text>` SVG est en unités du viewBox : laissé tel quel.
