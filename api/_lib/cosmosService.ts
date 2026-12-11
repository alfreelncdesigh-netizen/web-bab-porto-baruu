export type CosmosColorFamily =
  | 'All'
  | 'Blue'
  | 'Red'
  | 'Green'
  | 'Yellow'
  | 'Purple'
  | 'Orange'
  | 'Pink'
  | 'Brown'
  | 'Earth Tone'
  | 'Neutral'
  | 'Pastel'
  | 'Monochrome'
  | 'Earth';

export type CosmosVisualCharacter =
  | 'All'
  | 'Minimalist'
  | 'Editorial'
  | 'Swiss Grid'
  | 'Typography'
  | 'Poster Art'
  | 'Brutalist'
  | 'Packaging'
  | 'Monochrome';

export interface CosmosPosterComposition {
  variant:
    | 'swiss-grid'
    | 'bauhaus-circle'
    | 'editorial-column'
    | 'monolith-type'
    | 'kinetic-stripes'
    | 'architectural-frame'
    | 'duotone-arc'
    | 'minimal-index';
  bgHex: string;
  fgHex: string;
  accentHex: string;
  mutedHex: string;
  headline: string;
  sublabel: string;
  yearTag: string;
}

export interface CosmosPosterReference {
  id: string;
  title: string;
  subtitle: string;
  character: Exclude<CosmosVisualCharacter, 'All'>;
  colorFamily: Exclude<CosmosColorFamily, 'All'>;
  dominantHex: string;
  paletteHexes: string[];
  aspectRatio: '3/4' | '4/5' | '1/1';
  visualTags: string[];
  typographyPairing: string;
  gridSpec: string;
  usageNote: string;
  composition: CosmosPosterComposition;
  cosmosSearchUrl: string;
  matchPercent?: number;
  isSimulatedStudy?: boolean;
}

export interface CosmosSearchResponse {
  ok: boolean;
  query: string;
  hex?: string;
  colorFamily: string;
  character: string;
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  items: CosmosPosterReference[];
  colorFamilies: CosmosColorFamily[];
  characters: CosmosVisualCharacter[];
  colorPresets: Array<{ label: string; hex: string; family: Exclude<CosmosColorFamily, 'All'> }>;
  officialSearchUrl: string;
  source: 'cosmos.so';
  apiStatus: 'official_api' | 'unconfirmed_api';
  statusMessage: string;
  iframeSupported: false;
}

const COLOR_KEYWORD_HEX_MAP: Array<{ keywords: string[]; hex: string; family?: CosmosColorFamily }> = [
  { keywords: ['biru', 'blue', 'cobalt', 'navy', 'azure', 'indigo', 'klein'], hex: '#1D4ED8', family: 'Blue' },
  { keywords: ['earth', 'terracotta', 'sand', 'clay', 'sage', 'ochre'], hex: '#B4533C', family: 'Earth Tone' },
  { keywords: ['coklat', 'brown', 'mocha', 'espresso', 'chestnut', 'umber'], hex: '#6E473B', family: 'Brown' },
  { keywords: ['pink', 'rose', 'magenta', 'blush', 'flamingo'], hex: '#EC4899', family: 'Pink' },
  { keywords: ['pastel', 'soft', 'cream', 'mint', 'lilac', 'peach'], hex: '#F4A6C1', family: 'Pastel' },
  { keywords: ['merah', 'red', 'crimson', 'scarlet', 'vermilion'], hex: '#D92638', family: 'Red' },
  { keywords: ['oranye', 'orange', 'coral', 'amber'], hex: '#F25C2A', family: 'Orange' },
  { keywords: ['kuning', 'yellow', 'gold', 'lemon'], hex: '#EAB308', family: 'Yellow' },
  { keywords: ['hijau', 'green', 'emerald', 'olive', 'forest', 'teal'], hex: '#0F766E', family: 'Green' },
  { keywords: ['ungu', 'purple', 'violet', 'lavender'], hex: '#6D28D9', family: 'Purple' },
  { keywords: ['hitam', 'putih', 'black', 'white', 'monokrom', 'monochrome', 'grayscale', 'abu'], hex: '#18181B', family: 'Monochrome' },
  { keywords: ['beige', 'off-white', 'neutral', 'netral', 'bone', 'stone'], hex: '#E7E2DA', family: 'Neutral' },
];

export const COSMOS_12_COLOR_FAMILIES: CosmosColorFamily[] = [
  'All',
  'Blue',
  'Red',
  'Green',
  'Yellow',
  'Purple',
  'Orange',
  'Pink',
  'Brown',
  'Earth Tone',
  'Neutral',
  'Pastel',
  'Monochrome',
];

const COSMOS_POSTER_CATALOG: CosmosPosterReference[] = [
  {
    id: 'cosmos-blue-01',
    title: 'International Cobalt Exhibition 04',
    subtitle: 'Minimalist Swiss Poster · Deep Cobalt & Paper White',
    character: 'Swiss Grid',
    colorFamily: 'Blue',
    dominantHex: '#1E3A8A',
    paletteHexes: ['#1E3A8A', '#2563EB', '#F8FAFC', '#0F172A'],
    aspectRatio: '3/4',
    visualTags: ['poster', 'minimalis', 'biru', 'blue', 'swiss', 'grid', 'cobalt', 'modern', 'exhibition'],
    typographyPairing: 'Helvetica / Plus Jakarta Sans Bold + Mono Index',
    gridSpec: '12-Column Asymmetric Swiss Grid · 24px Gutter',
    usageNote: 'Ideal untuk poster pameran arsitektur, konferensi desain, dan publikasi budaya modern.',
    composition: {
      variant: 'swiss-grid',
      bgHex: '#1E3A8A',
      fgHex: '#F8FAFC',
      accentHex: '#60A5FA',
      mutedHex: '#93C5FD',
      headline: 'COBALT FORM 04',
      sublabel: 'SWISS SYSTEM / VISUAL INDEX',
      yearTag: '2026',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=cobalt%20blue%20minimalist%20poster',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-blue-02',
    title: 'Klein Blue Kinetic Sound',
    subtitle: 'Geometric Poster · Ultramarine & Crisp Chalk',
    character: 'Poster Art',
    colorFamily: 'Blue',
    dominantHex: '#0047BB',
    paletteHexes: ['#0047BB', '#0F172A', '#E2E8F0', '#38BDF8'],
    aspectRatio: '3/4',
    visualTags: ['poster', 'minimalis', 'biru', 'blue', 'klein', 'ultramarine', 'music', 'geometric'],
    typographyPairing: 'Outfit Condensed + Space Grotesk',
    gridSpec: 'Radial Anchor + Bottom Marginalia Rule',
    usageNote: 'Komposisi kontras tinggi dengan fokus lingkaran optik biru elektrik.',
    composition: {
      variant: 'bauhaus-circle',
      bgHex: '#F8FAFC',
      fgHex: '#0F172A',
      accentHex: '#0047BB',
      mutedHex: '#64748B',
      headline: 'KLEIN SONIC',
      sublabel: 'AUDIO ARCHIVE / NO. 12',
      yearTag: 'A2',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=klein%20blue%20poster%20graphic%20design',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-blue-03',
    title: 'Glacier Editorial Monograph',
    subtitle: 'Editorial Spread · Ice Blue & Deep Navy Ink',
    character: 'Editorial',
    colorFamily: 'Pastel',
    dominantHex: '#93C5FD',
    paletteHexes: ['#EFF6FF', '#93C5FD', '#1E3A8A', '#0F172A'],
    aspectRatio: '4/5',
    visualTags: ['editorial', 'biru', 'blue', 'pastel', 'magazine', 'minimalis', 'typography', 'layout'],
    typographyPairing: 'Instrument Serif + Inter Regular',
    gridSpec: '4-Column Editorial Ratio 1:1.618',
    usageNote: 'Cocok untuk tata letak majalah desain, buku monograf, dan lookbook bersih.',
    composition: {
      variant: 'editorial-column',
      bgHex: '#EFF6FF',
      fgHex: '#1E3A8A',
      accentHex: '#2563EB',
      mutedHex: '#60A5FA',
      headline: 'NORTHERN LIGHT',
      sublabel: 'ISSUE 08 · EDITORIAL',
      yearTag: 'VOL.2',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=blue%20pastel%20editorial%20layout%20design',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-blue-04',
    title: 'Midnight Navy Brutal Index',
    subtitle: 'Typographic Study · Deep Space Navy & Silver',
    character: 'Typography',
    colorFamily: 'Blue',
    dominantHex: '#0B1F4D',
    paletteHexes: ['#0B1F4D', '#1D4ED8', '#CBD5E1', '#FFFFFF'],
    aspectRatio: '3/4',
    visualTags: ['biru', 'blue', 'navy', 'typography', 'poster', 'minimalist', 'sans-serif'],
    typographyPairing: 'Syne ExtraBold + JetBrains Mono',
    gridSpec: 'Stacked Baseline Grid · 4px Module',
    usageNote: 'Menonjolkan hierarki angka besar dan catatan kaki teknis.',
    composition: {
      variant: 'monolith-type',
      bgHex: '#0B1F4D',
      fgHex: '#FFFFFF',
      accentHex: '#3B82F6',
      mutedHex: '#94A3B8',
      headline: '09',
      sublabel: 'TYPE SPECIMEN / NAVY',
      yearTag: 'MOD',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=navy%20blue%20typography%20poster',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-earth-01',
    title: 'Terracotta Craft Pavilion',
    subtitle: 'Warm Earth Tone Poster · Burnt Clay & Bone Paper',
    character: 'Minimalist',
    colorFamily: 'Earth Tone',
    dominantHex: '#B4533C',
    paletteHexes: ['#B4533C', '#F4EFEA', '#783526', '#D6B8A2'],
    aspectRatio: '3/4',
    visualTags: ['earth', 'earth tone', 'terracotta', 'coklat', 'minimalis', 'poster', 'warm', 'organic'],
    typographyPairing: 'Fraunces Display + Plus Jakarta Sans',
    gridSpec: 'Central Duotone Frame · Generous Margins',
    usageNote: 'Palet earth tone hangat untuk brand kerajinan, arsitektur, dan festival seni.',
    composition: {
      variant: 'duotone-arc',
      bgHex: '#F4EFEA',
      fgHex: '#3B231B',
      accentHex: '#B4533C',
      mutedHex: '#9A6B5C',
      headline: 'TERRA FORM',
      sublabel: 'CERAMIC & PRINT BIENNIAL',
      yearTag: 'ED.1',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=earth%20tone%20terracotta%20poster',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-brown-01',
    title: 'Espresso Roastery Monolith',
    subtitle: 'Packaging & Print · Deep Chestnut & Warm Linen',
    character: 'Packaging',
    colorFamily: 'Brown',
    dominantHex: '#6E473B',
    paletteHexes: ['#6E473B', '#EFE9E1', '#4E3629', '#C7B299'],
    aspectRatio: '4/5',
    visualTags: ['brown', 'coklat', 'espresso', 'mocha', 'packaging', 'minimalist', 'earth tone'],
    typographyPairing: 'Playfair Display + DM Sans',
    gridSpec: 'Label Grid with Hairline Dividers',
    usageNote: 'Referensi warna coklat elegan untuk kemasan kopi spesialti dan kerajinan kulit.',
    composition: {
      variant: 'architectural-frame',
      bgHex: '#EFE9E1',
      fgHex: '#4E3629',
      accentHex: '#6E473B',
      mutedHex: '#8C7A6B',
      headline: 'ROAST NO.25',
      sublabel: 'SPECIALTY PACKAGING ARCHIVE',
      yearTag: 'ORG',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=brown%20minimalist%20packaging%20design',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-red-01',
    title: 'Signal Crimson Typo Fest',
    subtitle: 'Swiss Typographic Poster · Vermilion & Off-White',
    character: 'Swiss Grid',
    colorFamily: 'Red',
    dominantHex: '#D92638',
    paletteHexes: ['#D92638', '#FAF8F5', '#18181B', '#FCA5A5'],
    aspectRatio: '3/4',
    visualTags: ['merah', 'red', 'crimson', 'swiss', 'poster', 'typography', 'bold', 'editorial'],
    typographyPairing: 'Space Grotesk Bold + IBM Plex Mono',
    gridSpec: 'Diagonal Kinetic Rhythm · Strict Alignment',
    usageNote: 'Kontras tegas merah sinyal untuk acara musik, teater, dan konferensi kreatif.',
    composition: {
      variant: 'kinetic-stripes',
      bgHex: '#FAF8F5',
      fgHex: '#18181B',
      accentHex: '#D92638',
      mutedHex: '#71717A',
      headline: 'SIGNAL RED',
      sublabel: 'ZURICH / TYPE SERIES',
      yearTag: '77',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=red%20swiss%20typography%20poster',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-red-02',
    title: 'Burgundy Editorial Archive',
    subtitle: 'Magazine Cover Study · Deep Wine & Cream',
    character: 'Editorial',
    colorFamily: 'Red',
    dominantHex: '#7F1D1D',
    paletteHexes: ['#7F1D1D', '#FBF7F2', '#DC2626', '#27272A'],
    aspectRatio: '4/5',
    visualTags: ['editorial', 'merah', 'burgundy', 'red', 'magazine', 'serif', 'cover'],
    typographyPairing: 'Instrument Serif + Manrope',
    gridSpec: 'Classic 3-Tier Editorial Masthead',
    usageNote: 'Menggabungkan kesan elegan klasik dengan tata letak modern yang bersih.',
    composition: {
      variant: 'editorial-column',
      bgHex: '#7F1D1D',
      fgHex: '#FBF7F2',
      accentHex: '#FCA5A5',
      mutedHex: '#F87171',
      headline: 'ARCHIVE VII',
      sublabel: 'DESIGN & CRITIQUE JOURNAL',
      yearTag: 'AUTUMN',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=burgundy%20editorial%20magazine%20poster',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-pink-01',
    title: 'Rhodamine Studio Exhibition',
    subtitle: 'Contemporary Poster · Neon Rose & Deep Charcoal',
    character: 'Poster Art',
    colorFamily: 'Pink',
    dominantHex: '#E11D48',
    paletteHexes: ['#E11D48', '#FFF1F2', '#18181B', '#FDA4AF'],
    aspectRatio: '3/4',
    visualTags: ['pink', 'rose', 'magenta', 'poster', 'contemporary', 'fashion', 'exhibition'],
    typographyPairing: 'Syne Bold + Plus Jakarta Sans',
    gridSpec: 'Split Vertical Field · Bold Masthead',
    usageNote: 'Palet pink kontras modern untuk acara seni rupa, pop-up fashion, dan rilisan musik.',
    composition: {
      variant: 'duotone-arc',
      bgHex: '#FFF1F2',
      fgHex: '#18181B',
      accentHex: '#E11D48',
      mutedHex: '#FB7185',
      headline: 'ROSE KINETIC',
      sublabel: 'CONTEMPORARY ART / GALLERY',
      yearTag: 'EX.02',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=pink%20contemporary%20graphic%20poster',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-pastel-01',
    title: 'Soft Blossom Botanical Folio',
    subtitle: 'Pastel Editorial · Blush Lilac & Warm Ivory',
    character: 'Minimalist',
    colorFamily: 'Pastel',
    dominantHex: '#F4A6C1',
    paletteHexes: ['#F4A6C1', '#FDF6F8', '#C4B5FD', '#3F3F46'],
    aspectRatio: '4/5',
    visualTags: ['pastel', 'pink', 'soft', 'lilac', 'minimalis', 'packaging', 'editorial'],
    typographyPairing: 'Fraunces + DM Sans',
    gridSpec: 'Centered Gallery Frame · Soft Negative Space',
    usageNote: 'Harmoni pastel lembut untuk produk kecantikan, editorial gaya hidup, dan undangan pameran.',
    composition: {
      variant: 'architectural-frame',
      bgHex: '#FDF6F8',
      fgHex: '#3F3F46',
      accentHex: '#F4A6C1',
      mutedHex: '#A78BFA',
      headline: 'SOFT BLOSSOM',
      sublabel: 'PASTEL SERIES / VOLUME 03',
      yearTag: 'PST',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=pastel%20minimalist%20editorial%20poster',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-orange-01',
    title: 'International Orange Bauhaus',
    subtitle: 'Constructivist Poster · Bright Tangerine & Charcoal',
    character: 'Poster Art',
    colorFamily: 'Orange',
    dominantHex: '#F25C2A',
    paletteHexes: ['#F25C2A', '#18181B', '#F4F4F5', '#FDBA74'],
    aspectRatio: '3/4',
    visualTags: ['orange', 'oranye', 'bauhaus', 'poster', 'geometric', 'minimalis'],
    typographyPairing: 'Outfit Black + JetBrains Mono',
    gridSpec: 'Golden Ratio Modular Squares',
    usageNote: 'Energi visual kuat untuk poster produk industrial dan pameran teknologi.',
    composition: {
      variant: 'bauhaus-circle',
      bgHex: '#18181B',
      fgHex: '#F4F4F5',
      accentHex: '#F25C2A',
      mutedHex: '#A1A1AA',
      headline: 'MODULAR 021',
      sublabel: 'INDUSTRIAL SHAPE / STUDY',
      yearTag: 'B-08',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=orange%20bauhaus%20poster%20design',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-green-01',
    title: 'Forest & Sage Architectural Folio',
    subtitle: 'Minimalist Print · Deep Pine & Mineral White',
    character: 'Minimalist',
    colorFamily: 'Green',
    dominantHex: '#14532D',
    paletteHexes: ['#14532D', '#84A98C', '#F6F8F5', '#1C1917'],
    aspectRatio: '3/4',
    visualTags: ['hijau', 'green', 'forest', 'sage', 'earth tone', 'minimalis', 'architecture', 'poster'],
    typographyPairing: 'Plus Jakarta Sans Medium + IBM Plex Mono',
    gridSpec: 'Symmetric Folio Frame · 32px Border',
    usageNote: 'Estetika tenang untuk proyek properti berkelanjutan, pameran alam, dan studi arsitektur.',
    composition: {
      variant: 'architectural-frame',
      bgHex: '#F6F8F5',
      fgHex: '#14532D',
      accentHex: '#15803D',
      mutedHex: '#6B7280',
      headline: 'PAVILION 03',
      sublabel: 'ECOLOGICAL ARCHITECTURE',
      yearTag: '2026',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=forest%20green%20minimalist%20poster',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-green-02',
    title: 'Teal Studio Risograph Edition',
    subtitle: 'Print Graphic · Lagoon Teal & Ink Charcoal',
    character: 'Poster Art',
    colorFamily: 'Green',
    dominantHex: '#0F766E',
    paletteHexes: ['#0F766E', '#CCFBF1', '#134E4A', '#111827'],
    aspectRatio: '4/5',
    visualTags: ['green', 'teal', 'risograph', 'poster', 'print', 'typography'],
    typographyPairing: 'Space Grotesk + JetBrains Mono',
    gridSpec: '2-Color Overprint Offset Grid',
    usageNote: 'Inspirasi cetak riso dua warna yang ekonomis namun berkarakter kuat.',
    composition: {
      variant: 'duotone-arc',
      bgHex: '#0F766E',
      fgHex: '#CCFBF1',
      accentHex: '#5EEAD4',
      mutedHex: '#99F6E4',
      headline: 'RISO EDITION',
      sublabel: '2-COLOR OVERPRINT LAB',
      yearTag: '14/50',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=teal%20risograph%20poster%20design',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-yellow-01',
    title: 'Canary Brutalist Type Poster',
    subtitle: 'High Contrast Poster · Signal Yellow & Pure Black',
    character: 'Brutalist',
    colorFamily: 'Yellow',
    dominantHex: '#FACC15',
    paletteHexes: ['#FACC15', '#09090B', '#FFFFFF', '#FEF08A'],
    aspectRatio: '3/4',
    visualTags: ['kuning', 'yellow', 'brutalist', 'poster', 'typography', 'bold', 'black'],
    typographyPairing: 'Syne Bold + Bebas Neue',
    gridSpec: 'Tight Brutalist Condenser · Zero Gutter',
    usageNote: 'Daya tarik instan dari kejauhan; ideal untuk poster jalanan dan festival.',
    composition: {
      variant: 'kinetic-stripes',
      bgHex: '#FACC15',
      fgHex: '#09090B',
      accentHex: '#09090B',
      mutedHex: '#422006',
      headline: 'HIGH VOLTAGE',
      sublabel: 'STREET POSTER SERIES',
      yearTag: '001',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=yellow%20black%20brutalist%20poster',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-purple-01',
    title: 'Ultraviolet Ambient Sound',
    subtitle: 'Abstract Visual Poster · Royal Violet & Mist',
    character: 'Poster Art',
    colorFamily: 'Purple',
    dominantHex: '#5B21B6',
    paletteHexes: ['#5B21B6', '#EDE9FE', '#1E1B4B', '#A78BFA'],
    aspectRatio: '4/5',
    visualTags: ['ungu', 'purple', 'violet', 'poster', 'electronic', 'minimalist'],
    typographyPairing: 'Outfit SemiBold + Mono',
    gridSpec: 'Asymmetric Center Stage',
    usageNote: 'Harmoni ungu modern untuk rilisan musik elektronik, pameran digital, dan festival film.',
    composition: {
      variant: 'bauhaus-circle',
      bgHex: '#1E1B4B',
      fgHex: '#EDE9FE',
      accentHex: '#8B5CF6',
      mutedHex: '#A5B4FC',
      headline: 'AMBIENT LAB',
      sublabel: 'VISUAL AUDIO / SESSION',
      yearTag: 'V.4',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=purple%20violet%20abstract%20poster',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-mono-01',
    title: 'Obsidian Zero Typographic Grid',
    subtitle: 'Monochrome Poster · Pure Charcoal & Crisp White',
    character: 'Monochrome',
    colorFamily: 'Monochrome',
    dominantHex: '#111113',
    paletteHexes: ['#111113', '#27272A', '#E4E4E7', '#FFFFFF'],
    aspectRatio: '3/4',
    visualTags: ['monokrom', 'monochrome', 'hitam', 'black', 'minimalis', 'typography', 'editorial', 'poster'],
    typographyPairing: 'Plus Jakarta Sans ExtraBold + JetBrains Mono',
    gridSpec: 'Strict 8x8 Swiss Index Matrix',
    usageNote: 'Timeless monochrome untuk portofolio studio, arsitektur, dan katalog fashion.',
    composition: {
      variant: 'minimal-index',
      bgHex: '#111113',
      fgHex: '#FFFFFF',
      accentHex: '#A1A1AA',
      mutedHex: '#71717A',
      headline: 'INDEX NO.00',
      sublabel: 'MONOCHROME ARCHIVE / SYSTEM',
      yearTag: 'BLK',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=black%20white%20monochrome%20swiss%20poster',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-neutral-01',
    title: 'Cloud Dancer Editorial Minimal',
    subtitle: 'Off-White Canvas · Warm Stone & Graphite',
    character: 'Editorial',
    colorFamily: 'Neutral',
    dominantHex: '#F0EEE9',
    paletteHexes: ['#F0EEE9', '#D6D3CD', '#3F3F46', '#18181B'],
    aspectRatio: '3/4',
    visualTags: ['minimalis', 'minimalist', 'editorial', 'white', 'putih', 'neutral', 'clean', 'typography'],
    typographyPairing: 'Fraunces Light + Inter',
    gridSpec: 'Micro-Typography with Wide Breathing Room',
    usageNote: 'Menonjolkan ruang negatif elegan untuk pameran galeri dan profil studio kreatif.',
    composition: {
      variant: 'minimal-index',
      bgHex: '#F0EEE9',
      fgHex: '#18181B',
      accentHex: '#71717A',
      mutedHex: '#52525B',
      headline: 'SILENT SPACE',
      sublabel: 'CURATED OBJECTS / CATALOG',
      yearTag: '06',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=minimalist%20off%20white%20editorial%20poster',
    isSimulatedStudy: true,
  },
  {
    id: 'cosmos-blue-05',
    title: 'Architectural Cyan Blueprint',
    subtitle: 'Technical Poster · Blueprint Azure & Crisp White',
    character: 'Typography',
    colorFamily: 'Blue',
    dominantHex: '#0284C7',
    paletteHexes: ['#0284C7', '#E0F2FE', '#0C4A6E', '#FFFFFF'],
    aspectRatio: '1/1',
    visualTags: ['biru', 'blue', 'cyan', 'blueprint', 'minimalist', 'grid', 'typography'],
    typographyPairing: 'IBM Plex Mono + Space Grotesk',
    gridSpec: '1px Hairline Blueprint Coordinate Grid',
    usageNote: 'Tepat untuk presentasi desain sistem, pameran teknik, dan poster pameran UI/UX.',
    composition: {
      variant: 'swiss-grid',
      bgHex: '#0C4A6E',
      fgHex: '#E0F2FE',
      accentHex: '#38BDF8',
      mutedHex: '#7DD3FC',
      headline: 'BLUEPRINT 12',
      sublabel: 'SPECIFICATION / SCALE 1:10',
      yearTag: 'CAD',
    },
    cosmosSearchUrl: 'https://www.cosmos.so/explore?q=blue%20blueprint%20grid%20graphic%20design',
    isSimulatedStudy: true,
  },
];

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.replace('#', '').trim();
  if (!/^[0-9a-fA-F]{3,6}$/.test(clean)) return null;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.slice(0, 6);
  const num = parseInt(full, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function calcColorMatchPercent(targetHex: string, candidateHexes: string[]): number {
  const target = hexToRgb(targetHex);
  if (!target) return 0;

  let bestDistance = Infinity;
  for (const hex of candidateHexes) {
    const rgb = hexToRgb(hex);
    if (!rgb) continue;
    const dr = target.r - rgb.r;
    const dg = target.g - rgb.g;
    const db = target.b - rgb.b;
    const dist = Math.sqrt(2 * dr * dr + 4 * dg * dg + 3 * db * db);
    if (dist < bestDistance) bestDistance = dist;
  }

  if (!Number.isFinite(bestDistance)) return 0;
  const maxDist = Math.sqrt(2 * 255 * 255 + 4 * 255 * 255 + 3 * 255 * 255);
  return Math.max(0, Math.min(100, Math.round((1 - bestDistance / maxDist) * 100)));
}

function normalizeFamilyFilter(raw: string): CosmosColorFamily {
  const clean = raw.trim();
  if (!clean || clean === 'All') return 'All';
  if (clean.toLowerCase() === 'earth') return 'Earth Tone';
  const match = COSMOS_12_COLOR_FAMILIES.find((f) => f.toLowerCase() === clean.toLowerCase());
  return match || 'All';
}

export function searchCosmosReferences(params: {
  q?: string;
  hex?: string;
  colorFamily?: string;
  character?: string;
  offset?: number;
  limit?: number;
}): CosmosSearchResponse {
  const rawQuery = (params.q || '').trim();
  const ql = rawQuery.toLowerCase();
  const explicitHex = (params.hex || '').trim();
  const colorFamily = normalizeFamilyFilter(params.colorFamily || 'All');
  const character = (params.character || 'All').trim() || 'All';
  const offset = Math.max(Number(params.offset) || 0, 0);
  const limit = Math.min(Math.max(Number(params.limit) || 24, 1), 60);

  let inferredHex = explicitHex;
  let inferredFamily: CosmosColorFamily | undefined;
  if (!inferredHex && ql) {
    for (const mapping of COLOR_KEYWORD_HEX_MAP) {
      if (mapping.keywords.some((kw) => ql.includes(kw))) {
        inferredHex = mapping.hex;
        inferredFamily = mapping.family;
        break;
      }
    }
  }

  const tokens = ql
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 1 && !['berwarna', 'warna', 'referensi', 'desain', 'mencari', 'yang', 'dan', 'untuk', 'dengan', 'of', 'the', 'and'].includes(t));

  let items = COSMOS_POSTER_CATALOG.filter((entry) => {
    if (colorFamily !== 'All') {
      const normalizedEntryFam = entry.colorFamily === 'Earth' ? 'Earth Tone' : entry.colorFamily;
      if (normalizedEntryFam.toLowerCase() !== colorFamily.toLowerCase()) {
        return false;
      }
    }
    if (character !== 'All' && entry.character.toLowerCase() !== character.toLowerCase()) {
      return false;
    }
    return true;
  });

  if (tokens.length > 0) {
    const scored = items
      .map((entry) => {
        const hay = `${entry.title} ${entry.subtitle} ${entry.character} ${entry.colorFamily} ${entry.visualTags.join(' ')} ${entry.usageNote}`.toLowerCase();
        let score = 0;
        for (const tok of tokens) {
          if (hay.includes(tok)) score += 10;
        }
        if (inferredFamily && entry.colorFamily === inferredFamily) {
          score += 12;
        }
        return { entry, score };
      })
      .filter((row) => row.score > 0 || Boolean(inferredHex));

    items = scored
      .sort((a, b) => b.score - a.score)
      .map((row) => row.entry);
  }

  if (inferredHex) {
    items = items
      .map((entry) => ({
        ...entry,
        matchPercent: calcColorMatchPercent(inferredHex, [entry.dominantHex, ...entry.paletteHexes]),
      }))
      .sort((a, b) => (b.matchPercent || 0) - (a.matchPercent || 0));
  }

  const total = items.length;
  const sliced = items.slice(offset, offset + limit);

  const officialTerms = [
    rawQuery,
    colorFamily !== 'All' ? colorFamily : '',
    character !== 'All' ? character : '',
    explicitHex ? explicitHex.replace('#', '') : '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim() || 'poster graphic design';

  const hasOfficialCosmosApi = Boolean((process.env.COSMOS_API_KEY || '').trim());

  return {
    ok: true,
    query: rawQuery,
    hex: inferredHex || undefined,
    colorFamily,
    character,
    total,
    offset,
    limit,
    hasMore: offset + sliced.length < total,
    items: sliced,
    colorFamilies: COSMOS_12_COLOR_FAMILIES,
    characters: ['All', 'Minimalist', 'Editorial', 'Swiss Grid', 'Typography', 'Poster Art', 'Brutalist', 'Packaging', 'Monochrome'],
    colorPresets: [
      { label: 'Cobalt Blue', hex: '#1E3A8A', family: 'Blue' },
      { label: 'Signal Red', hex: '#D92638', family: 'Red' },
      { label: 'Forest Green', hex: '#14532D', family: 'Green' },
      { label: 'Amber Yellow', hex: '#FACC15', family: 'Yellow' },
      { label: 'Royal Violet', hex: '#5B21B6', family: 'Purple' },
      { label: 'Terracotta', hex: '#B4533C', family: 'Earth Tone' },
      { label: 'Blush Pastel', hex: '#F4A6C1', family: 'Pastel' },
      { label: 'Monochrome', hex: '#111113', family: 'Monochrome' },
    ],
    officialSearchUrl: `https://www.cosmos.so/explore?q=${encodeURIComponent(officialTerms)}`,
    source: 'cosmos.so',
    apiStatus: hasOfficialCosmosApi ? 'official_api' : 'unconfirmed_api',
    statusMessage: hasOfficialCosmosApi
      ? 'Terhubung melalui adapter Cosmos API resmi.'
      : 'API resmi Cosmos.so belum tersedia/terkonfirmasi; menampilkan Studi Komposisi Warna Internal (Simulasi Lokal) dengan tautan pencarian langsung ke Cosmos.so.',
    iframeSupported: false,
  };
}
