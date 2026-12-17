export const BEHAVIOR_META: Record<string, { emoji: string; label: string; positive: boolean }> = {
  alcohol:       { emoji: "🍷", label: "Alcool",            positive: false },
  late_sleep:    { emoji: "🌙", label: "Coucher tardif",    positive: false },
  tobacco:       { emoji: "🚬", label: "Tabac",             positive: false },
  screen_late:   { emoji: "📱", label: "Écrans tard",       positive: false },
  heavy_meal:    { emoji: "🍔", label: "Repas lourd",       positive: false },
  caffeine_late: { emoji: "☕", label: "Caféine tard",      positive: false },
  social_out:    { emoji: "🎉", label: "Sortie sociale",    positive: false },
  travel:        { emoji: "✈️", label: "Voyage",            positive: false },
  stretching:    { emoji: "🧘", label: "Stretching",        positive: true  },
  cold_shower:   { emoji: "🧊", label: "Douche froide",     positive: true  },
  reading:       { emoji: "📖", label: "Lecture",           positive: true  },
  meditation:    { emoji: "🧘‍♂️", label: "Méditation",       positive: true  },
  hydration:     { emoji: "💧", label: "Bonne hydratation", positive: true  },
  walk:          { emoji: "🚶", label: "Marche détente",    positive: true  },
  /* Noté sur le moment seulement (16/12, POC récup × charge) : une séance non prévue compte dans le pronostic du soir. */
  extra_session: { emoji: "🏋️", label: "Séance non prévue", positive: false },
  nap:           { emoji: "💤", label: "Sieste",            positive: true  },
};
