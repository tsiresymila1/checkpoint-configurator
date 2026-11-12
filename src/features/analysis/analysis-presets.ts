export type PresetLanguage = "fr" | "en";

export type Preset = {
  id: string;
  label: Record<PresetLanguage, string>;
  /** The request sent to the analysis, in the language the report should be written in. */
  prompt: Record<PresetLanguage, string>;
};

// Each preset asks for one expected output of a sizing study. The wording stays generic: the
// analysis finds out which tables hold orders, inventory or products in the client's files.
export const PRESETS: Preset[] = [
  {
    id: "baseline",
    label: { fr: "Profil de base", en: "Baseline" },
    prompt: {
      fr: "Établis le profil de base : nombre de SKU actifs, réception hebdomadaire, expédition hebdomadaire et inventaire moyen, en indiquant la période retenue.",
      en: "Give the baseline summary: active SKUs, weekly receiving, weekly shipping and average inventory, stating the period used.",
    },
  },
  {
    id: "orders",
    label: { fr: "Profil des commandes", en: "Order profile" },
    prompt: {
      fr: "Fais le profil des commandes : lignes, unités et palettes par commande, répartition par type de prélèvement (palette complète, caisse, unité) et distribution des commandes par taille (moins de 1 palette, 1 à 2, 2 à 5, 5 à 10, 10 à 20, 20 et plus).",
      en: "Profile the orders: lines, units and pallets per order, split by pick type (full pallet, case, each), and the distribution of orders by size (under 1 pallet, 1 to 2, 2 to 5, 5 to 10, 10 to 20, 20 and more).",
    },
  },
  {
    id: "abc",
    label: { fr: "Analyse ABC", en: "ABC analysis" },
    prompt: {
      fr: "Fais une analyse ABC des SKU selon le volume de prélèvements : combien de SKU en A, B et C, et la part du volume de chaque classe. Indique si la classe est basée sur les lignes ou sur les unités.",
      en: "Run an ABC analysis of the SKUs on pick volume: how many SKUs fall in A, B and C, and the share of volume of each class. Say whether the class is based on lines or units.",
    },
  },
  {
    id: "inventory",
    label: { fr: "Inventaire", en: "Inventory" },
    prompt: {
      fr: "Fais le profil de l'inventaire par catégorie : unités en stock, positions de palettes nécessaires (en précisant comment les unités par palette sont obtenues) et semaines d'inventaire.",
      en: "Profile the inventory by category: units on hand, pallet positions needed (saying how units per pallet were obtained) and weeks of inventory.",
    },
  },
  {
    id: "peaks",
    label: { fr: "Pointes et saisonnalité", en: "Peaks & seasonality" },
    prompt: {
      fr: "Analyse la saisonnalité : volumes par semaine et par mois, avec la moyenne à côté de la pointe, et le rapport entre les deux. Laisse de côté les périodes partielles.",
      en: "Analyze seasonality: volumes per week and per month, with the average next to the peak and the ratio between them. Leave out partial periods.",
    },
  },
  {
    id: "growth",
    label: { fr: "Projection de croissance", en: "Growth projection" },
    prompt: {
      fr: "Projette sur 5 ans les volumes hebdomadaires et les positions de palettes avec une croissance annuelle de 10 % (modifie ce taux au besoin).",
      en: "Project weekly volumes and pallet positions over 5 years with a 10% yearly growth (change the rate if needed).",
    },
  },
  {
    id: "quality",
    label: { fr: "Qualité des données", en: "Data quality" },
    prompt: {
      fr: "Vérifie la qualité des données : versions multiples d'un même fichier, doublons, valeurs manquantes, unités de mesure et périodes partielles. Dis ce qui peut être analysé et ce qui ne le peut pas.",
      en: "Check the data quality: several versions of one file, duplicates, missing values, units of measure and partial periods. Say what can be analyzed and what cannot.",
    },
  },
  {
    id: "sizing",
    label: { fr: "Rapport complet", en: "Full sizing" },
    prompt: {
      fr: "Prépare le rapport complet de dimensionnement : profil de base, profil des commandes, analyse ABC, profil de l'inventaire et pointes. Signale chaque hypothèse.",
      en: "Prepare the full sizing report: baseline, order profile, ABC analysis, inventory profile and peaks. Flag every assumption.",
    },
  },
];

export const presetOf = (prompt: string) =>
  PRESETS.find((p) => p.prompt.fr === prompt || p.prompt.en === prompt);

/** The tab name of a request: a ready-made one keeps its name, an own one its first words. */
export function tabLabel(prompt: string, language: PresetLanguage): string {
  const preset = presetOf(prompt);
  if (preset) return preset.label[language];
  const text = prompt.replace(/s+/g, " ").trim();
  return text.length > 28 ? `${text.slice(0, 27)}…` : text || "Analysis";
}

const KEY = "cpg-analysis-language";

export function initialLanguage(): PresetLanguage {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "fr" || saved === "en") return saved;
  } catch {
    // Storage can be blocked: the browser language decides.
  }
  return navigator.language?.toLowerCase().startsWith("fr") ? "fr" : "en";
}

export function rememberLanguage(language: PresetLanguage) {
  try {
    localStorage.setItem(KEY, language);
  } catch {
    // Not remembering the language is harmless.
  }
}
