export type Option = { value: string; label: string };

export type ChoiceFilter = {
  kind: "choice";
  key: string;
  label: string;
  options?: Option[];
  format?: (value: string) => string;
  array?: boolean;
  numeric?: boolean;
};
export type RangeFilter = {
  kind: "range";
  key: string;
  label: string;
  unit: string;
  bounds: [number, number];
};
export type BooleanFilter = { kind: "boolean"; key: string; label: string };
export type FilterDefinition = ChoiceFilter | RangeFilter | BooleanFilter;

export type CategoryDefinition = { group: string; filters: FilterDefinition[] };

export const GROUPS = [
  { slug: "composants", name: "Composants principaux" },
  { slug: "stockage", name: "Stockage" },
  { slug: "alimentation-boitier", name: "Alimentation et boîtier" },
  { slug: "refroidissement", name: "Refroidissement" },
  { slug: "ecrans", name: "Écrans" },
] as const;

const ramType: ChoiceFilter = {
  kind: "choice",
  key: "ramType",
  label: "Type de mémoire",
  options: [
    { value: "ddr3", label: "DDR3" },
    { value: "ddr4", label: "DDR4" },
    { value: "ddr5", label: "DDR5" },
  ],
};

const capacity = (bounds: [number, number] = [16, 65_536]): RangeFilter => ({
  kind: "range",
  key: "capacityGb",
  label: "Capacité",
  unit: "Go",
  bounds,
});

const withUnit = (unit: string) => (value: string) => `${value} ${unit}`;

export const PRICE_BOUNDS_EUR: [number, number] = [0, 100_000];

export const CATEGORY_DEFINITIONS: Record<string, CategoryDefinition> = {
  gpu: {
    group: "composants",
    filters: [
      {
        kind: "choice",
        key: "chipVendor",
        label: "Marque du GPU",
        options: [
          { value: "nvidia", label: "NVIDIA" },
          { value: "amd", label: "AMD" },
          { value: "intel", label: "Intel" },
        ],
      },
      { kind: "choice", key: "chipModel", label: "Puce graphique" },
      { kind: "range", key: "memoryGb", label: "Mémoire vidéo", unit: "Go", bounds: [1, 256] },
    ],
  },
  cpu: {
    group: "composants",
    filters: [
      {
        kind: "choice",
        key: "brand",
        label: "Marque",
        options: [
          { value: "intel", label: "Intel" },
          { value: "amd", label: "AMD" },
        ],
      },
      { kind: "choice", key: "socket", label: "Socket" },
      { kind: "range", key: "cores", label: "Cœurs", unit: "cœurs", bounds: [1, 256] },
      { kind: "boolean", key: "igp", label: "Graphique intégré" },
    ],
  },
  motherboard: {
    group: "composants",
    filters: [
      { kind: "choice", key: "socket", label: "Socket" },
      { kind: "choice", key: "chipset", label: "Chipset" },
      {
        kind: "choice",
        key: "formFactor",
        label: "Format",
        options: [
          { value: "mini-itx", label: "Mini-ITX" },
          { value: "micro-atx", label: "Micro-ATX" },
          { value: "atx", label: "ATX" },
          { value: "e-atx", label: "E-ATX" },
        ],
      },
      ramType,
      { kind: "boolean", key: "wifi", label: "Wi-Fi intégré" },
    ],
  },
  ram: {
    group: "composants",
    filters: [
      ramType,
      capacity([1, 4096]),
      { kind: "range", key: "speedMhz", label: "Fréquence", unit: "MHz", bounds: [100, 20_000] },
      {
        kind: "choice",
        key: "formFactor",
        label: "Format",
        options: [
          { value: "dimm", label: "DIMM" },
          { value: "so-dimm", label: "SO-DIMM (portable)" },
        ],
      },
      { kind: "range", key: "cas", label: "Latence CAS", unit: "CL", bounds: [1, 100] },
    ],
  },
  "ssd-nvme": {
    group: "stockage",
    filters: [
      capacity(),
      {
        kind: "choice",
        key: "pcieGen",
        label: "Génération PCIe",
        numeric: true,
        format: (value) => `PCIe ${value}.0`,
      },
      { kind: "choice", key: "m2Size", label: "Taille M.2" },
    ],
  },
  "ssd-sata": {
    group: "stockage",
    filters: [
      capacity(),
      {
        kind: "choice",
        key: "formFactor",
        label: "Format",
        options: [
          { value: "2.5", label: "2,5 pouces" },
          { value: "m2", label: "M.2" },
        ],
      },
    ],
  },
  hdd: {
    group: "stockage",
    filters: [
      capacity(),
      {
        kind: "choice",
        key: "rpm",
        label: "Vitesse de rotation",
        numeric: true,
        format: withUnit("tr/min"),
      },
      {
        kind: "choice",
        key: "formFactor",
        label: "Format",
        options: [
          { value: "3.5", label: "3,5 pouces" },
          { value: "2.5", label: "2,5 pouces" },
        ],
      },
    ],
  },
  psu: {
    group: "alimentation-boitier",
    filters: [
      { kind: "range", key: "watts", label: "Puissance", unit: "W", bounds: [50, 3000] },
      {
        kind: "choice",
        key: "certification",
        label: "Certification",
        options: [
          { value: "white", label: "80+ White" },
          { value: "bronze", label: "80+ Bronze" },
          { value: "silver", label: "80+ Silver" },
          { value: "gold", label: "80+ Gold" },
          { value: "platinum", label: "80+ Platinum" },
          { value: "titanium", label: "80+ Titanium" },
        ],
      },
      {
        kind: "choice",
        key: "modular",
        label: "Modularité",
        options: [
          { value: "none", label: "Non modulaire" },
          { value: "semi", label: "Semi-modulaire" },
          { value: "full", label: "Full modulaire" },
        ],
      },
      {
        kind: "choice",
        key: "atxVersion",
        label: "Norme ATX",
        options: [
          { value: "3.0", label: "ATX 3.0" },
          { value: "3.1", label: "ATX 3.1" },
        ],
      },
    ],
  },
  case: {
    group: "alimentation-boitier",
    filters: [
      {
        kind: "choice",
        key: "motherboardFormats",
        label: "Cartes mères compatibles",
        array: true,
        options: [
          { value: "mini-itx", label: "Mini-ITX" },
          { value: "micro-atx", label: "Micro-ATX" },
          { value: "atx", label: "ATX" },
          { value: "e-atx", label: "E-ATX" },
        ],
      },
      {
        kind: "choice",
        key: "caseType",
        label: "Type de boîtier",
        options: [
          { value: "mini-itx", label: "Mini-ITX" },
          { value: "mini-tower", label: "Mini tour" },
          { value: "mid-tower", label: "Moyen tour" },
          { value: "full-tower", label: "Grand tour" },
        ],
      },
    ],
  },
  "cpu-air-cooler": {
    group: "refroidissement",
    filters: [
      { kind: "choice", key: "sockets", label: "Sockets compatibles", array: true },
      { kind: "range", key: "heightMm", label: "Hauteur", unit: "mm", bounds: [10, 300] },
    ],
  },
  "aio-cooler": {
    group: "refroidissement",
    filters: [
      {
        kind: "choice",
        key: "radiatorMm",
        label: "Taille du radiateur",
        numeric: true,
        format: withUnit("mm"),
      },
    ],
  },
  "case-fan": {
    group: "refroidissement",
    filters: [
      {
        kind: "choice",
        key: "sizeMm",
        label: "Diamètre",
        numeric: true,
        format: withUnit("mm"),
      },
      { kind: "range", key: "quantity", label: "Quantité", unit: "ventilateurs", bounds: [1, 20] },
    ],
  },
  "thermal-paste": { group: "refroidissement", filters: [] },
  monitor: {
    group: "ecrans",
    filters: [
      { kind: "range", key: "sizeInches", label: "Diagonale", unit: "pouces", bounds: [5, 100] },
      {
        kind: "choice",
        key: "resolution",
        label: "Résolution",
        format: (value) => value.replace("x", " × "),
      },
      { kind: "range", key: "refreshHz", label: "Fréquence", unit: "Hz", bounds: [24, 1000] },
      {
        kind: "choice",
        key: "panel",
        label: "Dalle",
        options: [
          { value: "ips", label: "IPS" },
          { value: "va", label: "VA" },
          { value: "tn", label: "TN" },
          { value: "oled", label: "OLED" },
          { value: "qd-oled", label: "QD-OLED" },
        ],
      },
    ],
  },
};

export const SSD_ALIAS = "ssd";
export const SSD_CATEGORIES = ["ssd-nvme", "ssd-sata"];

export const ALIAS_DEFINITIONS: Record<string, FilterDefinition[]> = {
  [SSD_ALIAS]: [
    capacity(),
    {
      kind: "choice",
      key: "interface",
      label: "Interface",
      options: [
        { value: "nvme", label: "NVMe" },
        { value: "sata", label: "SATA" },
      ],
    },
  ],
};

export function filtersFor(category: string | undefined): FilterDefinition[] | undefined {
  if (!category) return undefined;
  return CATEGORY_DEFINITIONS[category]?.filters ?? ALIAS_DEFINITIONS[category];
}

export function categorySlugsFor(category: string): string[] {
  return category === SSD_ALIAS ? SSD_CATEGORIES : [category];
}

export const OPEN_VALUE = /^[A-Za-z0-9][A-Za-z0-9 .+\-/×]{0,39}$/;
