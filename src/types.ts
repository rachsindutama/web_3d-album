export type WorkspaceTab = 'studio-3d' | 'video-ai';

export type CoverThemeId =
  | 'ivory-linen'
  | 'champagne-silk'
  | 'charcoal-linen'
  | 'espresso-suede'
  | 'sage-linen';

export type AlbumTypeId = 'magnetic-30x30' | 'flush-mount';
export type FoilFinishId = 'gold' | 'rose-gold' | 'silver';
export type CornerFinishId = 'silver' | 'gold' | 'gunmetal';
export type StudioThemeId = 'warm-wood' | 'artisan-mat' | 'ivory-gallery' | 'dark-gold';
export type AspectRatioMode = 'free' | '9:16' | '16:9';
export type AnimationMode = 'cinematic' | 'orbit' | 'open' | 'foil-macro';
export type CollageStyleId = 'mixed' | 'editorial' | 'mosaic' | 'creative' | 'panoramic';

export interface CollageStyleSpec {
  id: CollageStyleId;
  label: string;
}

export const COLLAGE_STYLES: CollageStyleSpec[] = [
  { id: 'mixed', label: '12 Variasi' },
  { id: 'editorial', label: 'Majalah' },
  { id: 'mosaic', label: 'Mosaik' },
  { id: 'creative', label: 'Kreatif' },
  { id: 'panoramic', label: 'Panoramik' },
];

export interface AlbumTypeSpec {
  id: AlbumTypeId;
  label: string;
  sizeLabel: string;
  totalPages: number;
  leafCount: number;
  maxPageProgress: number; // includes +1 for closing Back Cover
  albumW: number;
  albumD: number;
}

export const ALBUM_TYPES: Record<AlbumTypeId, AlbumTypeSpec> = {
  'magnetic-30x30': {
    id: 'magnetic-30x30',
    label: 'Magnetic 30×30 (50 Hal)',
    sizeLabel: '30×30 cm (1:1) · 50 Halaman · 5 Foto 4R/Hal',
    totalPages: 50,
    leafCount: 25,
    maxPageProgress: 26, // 0..25 flips all 25 double-sided magnetic leaves (Hal 1..50); 25..26 closes Back Cover
    albumW: 3.0,
    albumD: 3.0,
  },
  'flush-mount': {
    id: 'flush-mount',
    label: 'Lay-Flat 34×25 (20 Hal)',
    sizeLabel: '34×25 cm · 10 Sheet (20 Halaman)',
    totalPages: 20,
    leafCount: 9,
    maxPageProgress: 10, // 0..9 flips 10 spreads (Hal 1..20); 9..10 closes Back Cover
    albumW: 3.4,
    albumD: 2.5,
  },
};

export interface CoverThemeSpec {
  id: CoverThemeId;
  label: string;
  baseHex: string;
  weaveLightHex: string;
  weaveDarkHex: string;
  swatchHex: string;
  endpaperHex: string;
}

export interface FoilSpec {
  id: FoilFinishId;
  label: string;
  primaryHex: string;
  highlightHex: string;
  shadowHex: string;
  swatchHex: string;
}

export interface CornerSpec {
  id: CornerFinishId;
  label: string;
  metalHex: string;
  roughness: number;
  swatchHex: string;
}

export interface AlbumConfig {
  albumType: AlbumTypeId;
  coupleNames: string;
  coverSubtitle: string;
  coverThemeId: CoverThemeId;
  foilFinish: FoilFinishId;
  cornerFinish: CornerFinishId;
  customInnerPhotos: string[];
  collageStyle: CollageStyleId;
  collageSeed: number;
}

export interface PromoOverlayConfig {
  enabled: boolean;
  brandName: string;
  tagline: string;
  ctaText: string;
}

export const REFERENCE_ALBUM_IMAGE = '/assets/aistudio/IMG_20260722_191541_fe91fc59.jpg';

export const COVER_THEMES: CoverThemeSpec[] = [
  {
    id: 'ivory-linen',
    label: 'Kulit Ivory',
    baseHex: '#DDD9D1',
    weaveLightHex: '#E8E4DC',
    weaveDarkHex: '#C5C0B6',
    swatchHex: '#E5E1D9',
    endpaperHex: '#D8D3CA',
  },
  {
    id: 'champagne-silk',
    label: 'Kulit Champagne',
    baseHex: '#CFC1AD',
    weaveLightHex: '#DDD0BD',
    weaveDarkHex: '#B3A28B',
    swatchHex: '#D4C5B0',
    endpaperHex: '#C6B7A2',
  },
  {
    id: 'charcoal-linen',
    label: 'Kulit Hitam',
    baseHex: '#232220',
    weaveLightHex: '#33312E',
    weaveDarkHex: '#151413',
    swatchHex: '#252422',
    endpaperHex: '#1B1A19',
  },
  {
    id: 'espresso-suede',
    label: 'Kulit Espresso',
    baseHex: '#3E3027',
    weaveLightHex: '#4E3D32',
    weaveDarkHex: '#2B201A',
    swatchHex: '#433329',
    endpaperHex: '#31251E',
  },
  {
    id: 'sage-linen',
    label: 'Kulit Sage',
    baseHex: '#8C9282',
    weaveLightHex: '#9EA494',
    weaveDarkHex: '#717767',
    swatchHex: '#919787',
    endpaperHex: '#C4C8BC',
  },
];

export const FOIL_FINISHES: FoilSpec[] = [
  {
    id: 'gold',
    label: 'Gold Foil',
    primaryHex: '#A7894A',
    highlightHex: '#D4BA7A',
    shadowHex: '#6E5625',
    swatchHex: '#B89852',
  },
  {
    id: 'rose-gold',
    label: 'Rose Gold',
    primaryHex: '#AE7A6B',
    highlightHex: '#D7A89A',
    shadowHex: '#6E4539',
    swatchHex: '#BC8676',
  },
  {
    id: 'silver',
    label: 'Platinum Silver',
    primaryHex: '#A8AEB6',
    highlightHex: '#DCE1E8',
    shadowHex: '#626870',
    swatchHex: '#B8BFC8',
  },
];

export const CORNER_FINISHES: CornerSpec[] = [
  {
    id: 'silver',
    label: 'Chrome Silver',
    metalHex: '#C8CDD4',
    roughness: 0.16,
    swatchHex: '#CFD4DC',
  },
  {
    id: 'gold',
    label: 'Brushed Gold',
    metalHex: '#C6A45B',
    roughness: 0.19,
    swatchHex: '#C6A45B',
  },
  {
    id: 'gunmetal',
    label: 'Dark Titanium',
    metalHex: '#42454A',
    roughness: 0.24,
    swatchHex: '#42454A',
  },
];

export const DEFAULT_ALBUM_CONFIG: AlbumConfig = {
  albumType: 'magnetic-30x30',
  coupleNames: 'Pratamavisual Photography',
  coverSubtitle: '',
  coverThemeId: 'ivory-linen',
  foilFinish: 'gold',
  cornerFinish: 'gold',
  customInnerPhotos: [],
  collageStyle: 'mixed',
  collageSeed: 0,
};

export const DEFAULT_PROMO_OVERLAY: PromoOverlayConfig = {
  enabled: false,
  brandName: 'Signature Magnetic Album 30×30',
  tagline: '50 Halaman · Kolase 5 Foto 4R per Halaman · Kulit Emboss Foil',
  ctaText: 'Custom Nama & Desain Eksklusif',
};
