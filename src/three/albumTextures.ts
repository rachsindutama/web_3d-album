import * as THREE from 'three';
import {
  AlbumConfig,
  CollageStyleId,
  COVER_THEMES,
  CoverThemeSpec,
  FOIL_FINISHES,
  FoilSpec,
  StudioThemeId,
} from '../types';

export interface CoverTextureSet {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface LeatherPlainTextureSet {
  albedoMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  dispose: () => void;
}

export interface PanoramicSpreadPair {
  leftTex: THREE.CanvasTexture;
  rightTex: THREE.CanvasTexture;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function getCoverTheme(id: AlbumConfig['coverThemeId']): CoverThemeSpec {
  return COVER_THEMES.find((t) => t.id === id) ?? COVER_THEMES[0];
}

function getFoilSpec(id: AlbumConfig['foilFinish']): FoilSpec {
  return FOIL_FINISHES.find((f) => f.id === id) ?? FOIL_FINISHES[0];
}

// Cached high-resolution deep-grain bookbinding leather heightfield (512x512 multi-octave Voronoi pebbles)
let cachedLeatherHeight: Float32Array | null = null;
const LEATHER_TILE = 512;

/**
 * Generates an authentic deep-grain natural pebbled bookbinding leather heightfield
 * with primary leather pebbles, secondary micro-grain, and organic hide creases.
 */
function getLeatherHeightTile(): Float32Array {
  if (cachedLeatherHeight) return cachedLeatherHeight;

  const size = LEATHER_TILE;
  const grid = 44; // Crisp realistic full-grain pebble density (~11.6px per pebble)
  const cellSize = size / grid;
  const rand = seededRand(91827);

  const ptsX = new Float32Array(grid * grid);
  const ptsY = new Float32Array(grid * grid);
  const ptsH = new Float32Array(grid * grid);
  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      const idx = gy * grid + gx;
      ptsX[idx] = (gx + 0.14 + rand() * 0.72) * cellSize;
      ptsY[idx] = (gy + 0.14 + rand() * 0.72) * cellSize;
      ptsH[idx] = 0.78 + rand() * 0.28;
    }
  }

  // Secondary subtle macro leather-hide undulation grid
  const macroGrid = 10;
  const macroCell = size / macroGrid;
  const macroVals = new Float32Array(macroGrid * macroGrid);
  for (let i = 0; i < macroVals.length; i++) {
    macroVals[i] = (rand() - 0.5) * 0.14;
  }

  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const gy = Math.floor(y / cellSize);
    const myf = y / macroCell;
    const my0 = Math.floor(myf) % macroGrid;
    const my1 = (my0 + 1) % macroGrid;
    const ty = myf - Math.floor(myf);
    const sty = ty * ty * (3 - 2 * ty);

    for (let x = 0; x < size; x++) {
      const gx = Math.floor(x / cellSize);
      const mxf = x / macroCell;
      const mx0 = Math.floor(mxf) % macroGrid;
      const mx1 = (mx0 + 1) % macroGrid;
      const tx = mxf - Math.floor(mxf);
      const stx = tx * tx * (3 - 2 * tx);

      let d1 = 1e9;
      let d2 = 1e9;
      let bestH = 1.0;

      for (let oy = -1; oy <= 1; oy++) {
        const ny = (gy + oy + grid) % grid;
        for (let ox = -1; ox <= 1; ox++) {
          const nx = (gx + ox + grid) % grid;
          const idx = ny * grid + nx;

          let dx = ptsX[idx] - x;
          let dy = ptsY[idx] - y;
          if (dx > size * 0.5) dx -= size;
          if (dx < -size * 0.5) dx += size;
          if (dy > size * 0.5) dy -= size;
          if (dy < -size * 0.5) dy += size;

          // Slightly anisotropic stretch like natural tanned cowhide leather
          const dist = Math.sqrt(dx * dx * 1.08 + dy * dy * 0.94);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
            bestH = ptsH[idx];
          } else if (dist < d2) {
            d2 = dist;
          }
        }
      }

      const edge = (d2 - d1) / cellSize;
      // Sharp crisp leather pore valleys + plump rounded pebble domes
      const valley = Math.min(1, edge * 5.2);
      const dome = Math.pow(valley, 0.38) * bestH;

      // Bilinear macro hide wave
      const m00 = macroVals[my0 * macroGrid + mx0];
      const m10 = macroVals[my0 * macroGrid + mx1];
      const m01 = macroVals[my1 * macroGrid + mx0];
      const m11 = macroVals[my1 * macroGrid + mx1];
      const macro =
        (m00 * (1 - stx) + m10 * stx) * (1 - sty) +
        (m01 * (1 - stx) + m11 * stx) * sty;

      // Fine leather skin micro-pores
      const micro =
        (Math.sin(x * 0.91 + y * 0.53) * Math.cos(y * 0.87 - x * 0.41) +
          Math.sin(x * 1.73 - y * 1.29) * 0.5) *
        0.028;

      height[y * size + x] = Math.max(0, Math.min(1, dome * 0.88 + macro + micro + 0.04));
    }
  }

  cachedLeatherHeight = height;
  return height;
}

/**
 * Renders photorealistic deep-grain bookbinding leather albedo, tangent-space normal, and roughness maps
 * with realistic cavity AO in leather pores and tactile specular catch on raised pebble crowns.
 */
function buildLeatherBaseCanvases(
  w: number,
  h: number,
  theme: CoverThemeSpec,
  tilesX: number,
  tilesY: number
): {
  albedoCanvas: HTMLCanvasElement;
  normalCanvas: HTMLCanvasElement;
  roughCanvas: HTMLCanvasElement;
} {
  const height = getLeatherHeightTile();
  const s = LEATHER_TILE;
  const [br, bg, bb] = hexToRgb(theme.baseHex);
  const [dr, dg, db] = hexToRgb(theme.weaveDarkHex);
  const [lr, lg, lb] = hexToRgb(theme.weaveLightHex);

  const aTile = document.createElement('canvas');
  aTile.width = s;
  aTile.height = s;
  const aCtx = aTile.getContext('2d')!;
  const aImg = aCtx.createImageData(s, s);

  const nTile = document.createElement('canvas');
  nTile.width = s;
  nTile.height = s;
  const nCtx = nTile.getContext('2d')!;
  const nImg = nCtx.createImageData(s, s);

  const rTile = document.createElement('canvas');
  rTile.width = s;
  rTile.height = s;
  const rCtx = rTile.getContext('2d')!;
  const rImg = rCtx.createImageData(s, s);

  // Rich tactile full-grain normal relief so grazing sunlight sculpts every leather pebble
  const normalStrength = 4.6;

  for (let y = 0; y < s; y++) {
    const ym = (y - 1 + s) % s;
    const yp = (y + 1) % s;
    for (let x = 0; x < s; x++) {
      const xm = (x - 1 + s) % s;
      const xp = (x + 1) % s;
      const idx = y * s + x;
      const hVal = height[idx];

      // Natural cavity AO darkening inside pebble creases + warm crown highlight
      let r: number, g: number, b: number;
      if (hVal < 0.52) {
        const t = Math.pow(hVal / 0.52, 0.85);
        r = dr * 0.88 + (br - dr * 0.88) * t;
        g = dg * 0.88 + (bg - dg * 0.88) * t;
        b = db * 0.88 + (bb - db * 0.88) * t;
      } else {
        const t = (hVal - 0.52) / 0.48;
        r = br + (lr - br) * t * 0.72;
        g = bg + (lg - bg) * t * 0.72;
        b = bb + (lb - bb) * t * 0.72;
      }

      const p = idx * 4;
      aImg.data[p] = Math.min(255, Math.max(0, Math.round(r)));
      aImg.data[p + 1] = Math.min(255, Math.max(0, Math.round(g)));
      aImg.data[p + 2] = Math.min(255, Math.max(0, Math.round(b)));
      aImg.data[p + 3] = 255;

      const tl = height[ym * s + xm];
      const tc = height[ym * s + x];
      const tr = height[ym * s + xp];
      const ml = height[y * s + xm];
      const mr = height[y * s + xp];
      const bl = height[yp * s + xm];
      const bc = height[yp * s + x];
      const brh = height[yp * s + xp];

      const dX = (tr + 2 * mr + brh - (tl + 2 * ml + bl)) * normalStrength;
      const dY = (bl + 2 * bc + brh - (tl + 2 * tc + tr)) * normalStrength;
      const invLen = 1 / Math.sqrt(dX * dX + dY * dY + 1);
      const nx = -dX * invLen;
      const ny = -dY * invLen;
      const nz = invLen;

      nImg.data[p] = Math.round((nx * 0.5 + 0.5) * 255);
      nImg.data[p + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      nImg.data[p + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      nImg.data[p + 3] = 255;

      // Realistic tanned leather roughness: satin crowns (0.54) catching sunlight + deep matte pores (0.93)
      const roughByte = Math.round((0.93 - Math.pow(hVal, 1.35) * 0.39) * 255);
      rImg.data[p] = roughByte;
      rImg.data[p + 1] = roughByte;
      rImg.data[p + 2] = roughByte;
      rImg.data[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  nCtx.putImageData(nImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const tileOnto = (tile: HTMLCanvasElement) => {
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d')!;
    const cellW = w / tilesX;
    const cellH = h / tilesY;
    for (let ty = 0; ty < tilesY; ty++) {
      for (let tx = 0; tx < tilesX; tx++) {
        ctx.drawImage(tile, tx * cellW, ty * cellH, cellW + 0.5, cellH + 0.5);
      }
    }
    return out;
  };

  const albedoCanvas = tileOnto(aTile);
  const normalCanvas = tileOnto(nTile);
  const roughCanvas = tileOnto(rTile);

  // Subtle hand-wrapped leather perimeter roll & natural edge bevel shading
  const actx = albedoCanvas.getContext('2d')!;
  const vig = actx.createRadialGradient(w * 0.52, h * 0.48, w * 0.16, w * 0.5, h * 0.5, w * 0.72);
  vig.addColorStop(0, 'rgba(255,255,255,0.025)');
  vig.addColorStop(1, 'rgba(0,0,0,0.11)');
  actx.fillStyle = vig;
  actx.fillRect(0, 0, w, h);

  // Crisp edge roll darkening along the 4 wrapped cover edges
  const edgeSize = Math.round(Math.min(w, h) * 0.028);
  const topEdge = actx.createLinearGradient(0, 0, 0, edgeSize);
  topEdge.addColorStop(0, 'rgba(0,0,0,0.18)');
  topEdge.addColorStop(0.45, 'rgba(255,255,255,0.04)');
  topEdge.addColorStop(1, 'rgba(0,0,0,0)');
  actx.fillStyle = topEdge;
  actx.fillRect(0, 0, w, edgeSize);

  const botEdge = actx.createLinearGradient(0, h, 0, h - edgeSize);
  botEdge.addColorStop(0, 'rgba(0,0,0,0.22)');
  botEdge.addColorStop(0.5, 'rgba(0,0,0,0.04)');
  botEdge.addColorStop(1, 'rgba(0,0,0,0)');
  actx.fillStyle = botEdge;
  actx.fillRect(0, h - edgeSize, w, edgeSize);

  const rightEdge = actx.createLinearGradient(w, 0, w - edgeSize, 0);
  rightEdge.addColorStop(0, 'rgba(0,0,0,0.20)');
  rightEdge.addColorStop(0.5, 'rgba(0,0,0,0.03)');
  rightEdge.addColorStop(1, 'rgba(0,0,0,0)');
  actx.fillStyle = rightEdge;
  actx.fillRect(w - edgeSize, 0, edgeSize, h);

  return { albedoCanvas, normalCanvas, roughCanvas };
}

/**
 * Stamps clean minimalist hot-foil typography on the leather front cover.
 */
function drawFoilMotif(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  config: AlbumConfig,
  foil: FoilSpec,
  pass: 'albedo' | 'metalness' | 'roughness' | 'normal-flatten'
) {
  const cx = w * 0.52;
  const cy = h * 0.5;
  const coupleText = config.coupleNames.trim() || 'Dewi & Angga';
  const subtitleText = config.coverSubtitle.trim();

  // Clean understated proportions with generous luxury whitespace
  const baseFontSize = coupleText.length > 18 ? 62 : coupleText.length > 13 ? 74 : 88;
  const scriptFont = `400 ${baseFontSize}px "Great Vibes", "Cormorant Garamond", Georgia, serif`;
  const subFont = `500 20px "Cormorant Garamond", Georgia, serif`;

  let fillStyle: string | CanvasGradient;
  if (pass === 'albedo') {
    const g = ctx.createLinearGradient(cx - 210, cy - 80, cx + 210, cy + 80);
    g.addColorStop(0, foil.shadowHex);
    g.addColorStop(0.32, foil.primaryHex);
    g.addColorStop(0.55, foil.highlightHex);
    g.addColorStop(0.78, foil.primaryHex);
    g.addColorStop(1, foil.shadowHex);
    fillStyle = g;
  } else if (pass === 'metalness') {
    fillStyle = '#F2F2F2';
  } else if (pass === 'roughness') {
    fillStyle = '#383838'; // Refined brushed metallic foil sheen
  } else {
    fillStyle = 'rgb(128,128,255)';
  }

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  if (pass === 'albedo') {
    ctx.shadowColor = 'rgba(24, 18, 8, 0.28)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetX = 1;
    ctx.shadowOffsetY = 1.5;
  }

  const nameY = subtitleText ? cy - 12 : cy;

  ctx.font = scriptFont;
  ctx.fillStyle = fillStyle;
  ctx.fillText(coupleText, cx, nameY);
  if (pass === 'albedo' || pass === 'metalness') {
    ctx.strokeStyle = fillStyle;
    ctx.lineWidth = 0.8;
    ctx.strokeText(coupleText, cx, nameY);
  }

  if (subtitleText) {
    ctx.font = subFont;
    ctx.fillStyle = fillStyle;
    ctx.fillText(subtitleText.toUpperCase(), cx, nameY + 62);
  }

  ctx.restore();
}

function paintLeatherHingeCrease(
  albedoCtx: CanvasRenderingContext2D,
  normalCtx: CanvasRenderingContext2D,
  w: number,
  h: number,
  hingeRatio = 0.068
) {
  const hingeX = w * hingeRatio;
  const grooveW = w * 0.017;

  const aGrad = albedoCtx.createLinearGradient(hingeX - grooveW, 0, hingeX + grooveW, 0);
  aGrad.addColorStop(0, 'rgba(0,0,0,0)');
  aGrad.addColorStop(0.32, 'rgba(0,0,0,0.12)');
  aGrad.addColorStop(0.5, 'rgba(0,0,0,0.19)');
  aGrad.addColorStop(0.72, 'rgba(255,255,255,0.10)');
  aGrad.addColorStop(1, 'rgba(0,0,0,0)');
  albedoCtx.fillStyle = aGrad;
  albedoCtx.fillRect(hingeX - grooveW, 0, grooveW * 2, h);

  const nGrad = normalCtx.createLinearGradient(hingeX - grooveW, 0, hingeX + grooveW, 0);
  nGrad.addColorStop(0, 'rgba(128,128,255,0)');
  nGrad.addColorStop(0.35, 'rgba(55,128,240,0.78)');
  nGrad.addColorStop(0.5, 'rgba(128,128,255,0.82)');
  nGrad.addColorStop(0.68, 'rgba(205,128,240,0.78)');
  nGrad.addColorStop(1, 'rgba(128,128,255,0)');
  normalCtx.fillStyle = nGrad;
  normalCtx.fillRect(hingeX - grooveW, 0, grooveW * 2, h);
}

export function createFrontCoverTextures(
  config: AlbumConfig,
  maxAnisotropy: number
): CoverTextureSet {
  const isSquare = config.albumType === 'magnetic-30x30';
  const w = isSquare ? 1280 : 1536;
  const h = isSquare ? 1280 : 1128;
  const tilesX = isSquare ? 6 : 7;
  const tilesY = isSquare ? 6 : 5.2;
  const theme = getCoverTheme(config.coverThemeId);
  const foil = getFoilSpec(config.foilFinish);

  const { albedoCanvas, normalCanvas, roughCanvas } = buildLeatherBaseCanvases(
    w,
    h,
    theme,
    tilesX,
    tilesY
  );

  const albedoCtx = albedoCanvas.getContext('2d')!;
  const normalCtx = normalCanvas.getContext('2d')!;
  const roughCtx = roughCanvas.getContext('2d')!;

  paintLeatherHingeCrease(albedoCtx, normalCtx, w, h, isSquare ? 0.08 : 0.068);

  drawFoilMotif(albedoCtx, w, h, config, foil, 'albedo');
  drawFoilMotif(roughCtx, w, h, config, foil, 'roughness');
  drawFoilMotif(normalCtx, w, h, config, foil, 'normal-flatten');

  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = w;
  metalCanvas.height = h;
  const metalCtx = metalCanvas.getContext('2d')!;
  metalCtx.fillStyle = '#000000';
  metalCtx.fillRect(0, 0, w, h);
  drawFoilMotif(metalCtx, w, h, config, foil, 'metalness');

  const configureTex = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.needsUpdate = true;
    return tex;
  };

  const albedoMap = configureTex(albedoCanvas, true);
  const normalMap = configureTex(normalCanvas, false);
  const roughnessMap = configureTex(roughCanvas, false);
  const metalnessMap = configureTex(metalCanvas, false);

  return {
    albedoMap,
    normalMap,
    roughnessMap,
    metalnessMap,
    dispose: () => {
      albedoMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
      metalnessMap.dispose();
    },
  };
}

export function createPlainLeatherTextures(
  coverThemeId: AlbumConfig['coverThemeId'],
  maxAnisotropy: number
): LeatherPlainTextureSet {
  const size = 768;
  const theme = getCoverTheme(coverThemeId);
  const { albedoCanvas, normalCanvas, roughCanvas } = buildLeatherBaseCanvases(size, size, theme, 3.5, 3.5);

  const setup = (c: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(c);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    return tex;
  };

  const albedoMap = setup(albedoCanvas, true);
  const normalMap = setup(normalCanvas, false);
  const roughnessMap = setup(roughCanvas, false);

  return {
    albedoMap,
    normalMap,
    roughnessMap,
    dispose: () => {
      albedoMap.dispose();
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}

export function createFlushMountEdgeTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
} {
  const w = 512;
  const h = 256;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d')!;

  // Single authentic flush-mount board cross-section: ivory photo paper top & bottom + matte black PVC core
  ctx.fillStyle = '#E2DDD4';
  ctx.fillRect(0, 0, w, h * 0.22);
  ctx.fillStyle = '#1B1A19';
  ctx.fillRect(0, h * 0.22, w, h * 0.56);
  ctx.fillStyle = '#D5CFC5';
  ctx.fillRect(0, h * 0.78, w, h * 0.22);

  bctx.fillStyle = '#B8B8B8';
  bctx.fillRect(0, 0, w, h * 0.22);
  bctx.fillStyle = '#484848';
  bctx.fillRect(0, h * 0.22, w, h * 0.56);
  bctx.fillStyle = '#A8A8A8';
  bctx.fillRect(0, h * 0.78, w, h * 0.22);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(8, maxAnisotropy);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = Math.min(8, maxAnisotropy);

  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Authentic magnetic album sheet edge cross-section: ivory/cream ribbed cardboard core
 * laminated between ultra-thin clear self-adhesive glossy polypropylene film layers.
 */
export function createMagneticEdgeTexture(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
} {
  const w = 512;
  const h = 256;

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d')!;

  // Elegant deep black laminated magnetic cardboard core with subtle clear PP film edge sheen
  ctx.fillStyle = '#2B2926';
  ctx.fillRect(0, 0, w, h * 0.14);
  ctx.fillStyle = '#151413';
  ctx.fillRect(0, h * 0.14, w, h * 0.72);
  ctx.fillStyle = '#252320';
  ctx.fillRect(0, h * 0.47, w, h * 0.06);
  ctx.fillStyle = '#262421';
  ctx.fillRect(0, h * 0.86, w, h * 0.14);

  bctx.fillStyle = '#B8B8B8';
  bctx.fillRect(0, 0, w, h * 0.14);
  bctx.fillStyle = '#585858';
  bctx.fillRect(0, h * 0.14, w, h * 0.72);
  bctx.fillStyle = '#B0B0B0';
  bctx.fillRect(0, h * 0.86, w, h * 0.14);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = Math.min(8, maxAnisotropy);

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = Math.min(8, maxAnisotropy);

  return {
    map,
    bumpMap,
    dispose: () => {
      map.dispose();
      bumpMap.dispose();
    },
  };
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const frameRatio = w / h;
  let sx = 0,
    sy = 0,
    sw = img.naturalWidth,
    sh = img.naturalHeight;
  if (imgRatio > frameRatio) {
    sw = sh * frameRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = sw / frameRatio;
    // Upper-third face-safe framing (0.22 instead of 0.50) so heads, eyes, and bridal crowns are never chopped off!
    sy = (img.naturalHeight - sh) * 0.22;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

/**
 * Matches uploaded portrait wedding photos to portrait slots and landscape photos to landscape slots
 * while cycling cleanly through all uploaded images without repeating photos on the same spread/page.
 */
function assignOrientationMatchedImages(
  customImages: HTMLImageElement[],
  slots: Array<{ w: number; h: number }>,
  baseOffset: number
): HTMLImageElement[] {
  const n = customImages.length;
  if (n === 0) return [];
  if (n === 1) return slots.map(() => customImages[0]);

  const portraitIndices: number[] = [];
  const landscapeIndices: number[] = [];
  for (let i = 0; i < n; i++) {
    const img = customImages[i];
    const r = img.naturalWidth / Math.max(1, img.naturalHeight);
    if (r < 0.96) {
      portraitIndices.push(i);
    } else {
      landscapeIndices.push(i);
    }
  }

  const usedOnSpread = new Set<number>();
  let pCursor = baseOffset;
  let lCursor = baseOffset;
  let anyCursor = baseOffset;

  const pickFromPool = (pool: number[], cursorStart: number): { idx: number; nextCursor: number } | null => {
    if (pool.length === 0) return null;
    for (let step = 0; step < pool.length; step++) {
      const candidate = pool[(cursorStart + step) % pool.length];
      if (!usedOnSpread.has(candidate)) {
        return { idx: candidate, nextCursor: cursorStart + step + 1 };
      }
    }
    return null;
  };

  return slots.map((slot) => {
    const slotRatio = slot.w / Math.max(1, slot.h);
    let chosenIdx: number | null = null;

    if (slotRatio < 0.92 && portraitIndices.length > 0) {
      const res = pickFromPool(portraitIndices, pCursor);
      if (res) {
        chosenIdx = res.idx;
        pCursor = res.nextCursor;
      }
    } else if (slotRatio > 1.12 && landscapeIndices.length > 0) {
      const res = pickFromPool(landscapeIndices, lCursor);
      if (res) {
        chosenIdx = res.idx;
        lCursor = res.nextCursor;
      }
    }

    if (chosenIdx === null) {
      for (let step = 0; step < n; step++) {
        const candidate = (anyCursor + step) % n;
        if (!usedOnSpread.has(candidate)) {
          chosenIdx = candidate;
          anyCursor = anyCursor + step + 1;
          break;
        }
      }
    }

    if (chosenIdx === null) {
      chosenIdx = anyCursor % n;
      anyCursor++;
    }

    usedOnSpread.add(chosenIdx);
    return customImages[chosenIdx];
  });
}

/**
 * Helper: renders an architectural/fine-art photographic tonal study block
 * (pure minimalist light, shadow, and soft film grain — ZERO cartoon clipart!).
 */
function paintEditorialPhotoPlate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  palette: 'monochrome' | 'warm-stone' | 'charcoal' | 'sepia-linen',
  rand: () => number
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  if (palette === 'monochrome') {
    grad.addColorStop(0, '#222120');
    grad.addColorStop(0.45, '#3E3C39');
    grad.addColorStop(1, '#1B1A19');
  } else if (palette === 'warm-stone') {
    grad.addColorStop(0, '#D4CBC0');
    grad.addColorStop(0.5, '#B7AA9A');
    grad.addColorStop(1, '#8F8171');
  } else if (palette === 'charcoal') {
    grad.addColorStop(0, '#191817');
    grad.addColorStop(0.55, '#2A2724');
    grad.addColorStop(1, '#121110');
  } else {
    grad.addColorStop(0, '#C7B8A5');
    grad.addColorStop(0.5, '#9F8E7B');
    grad.addColorStop(1, '#6C5E4F');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Soft natural architectural window light falloff (refined gallery chiaroscuro)
  const lightX = x + w * (0.28 + rand() * 0.44);
  const lightY = y + h * (0.22 + rand() * 0.32);
  const rad = Math.max(w, h) * 0.72;
  const glow = ctx.createRadialGradient(lightX, lightY, rad * 0.04, lightX, lightY, rad);
  glow.addColorStop(0, palette === 'charcoal' || palette === 'monochrome' ? 'rgba(255, 248, 236, 0.22)' : 'rgba(255, 252, 245, 0.34)');
  glow.addColorStop(0.55, 'rgba(255, 250, 240, 0.06)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0.26)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);

  // Diagonal architectural sunlight slat shadow (editorial studio photography aesthetic)
  ctx.fillStyle = palette === 'charcoal' || palette === 'monochrome' ? 'rgba(255,250,242,0.05)' : 'rgba(40,32,24,0.07)';
  for (let i = 0; i < 3; i++) {
    const sx = x + w * (0.14 + i * 0.28);
    ctx.beginPath();
    ctx.moveTo(sx, y);
    ctx.lineTo(sx + w * 0.14, y);
    ctx.lineTo(sx - w * 0.08, y + h);
    ctx.lineTo(sx - w * 0.22, y + h);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle fine 35mm film grain
  for (let i = 0; i < 900; i++) {
    const gx = x + rand() * w;
    const gy = y + rand() * h;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.032)';
    ctx.fillRect(gx, gy, 2, 2);
  }

  ctx.restore();
}

interface LayFlatSlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
  rotDeg?: number;
  frameBorder?: number;
}

interface LayFlatTemplateSpec {
  bg: string;
  isDark?: boolean;
  slots: LayFlatSlotRect[];
  caption?: string;
}

/**
 * 12 curated luxury wedding "Album Sambung" (Lay-Flat 34x25) collage templates on a 1536x576 spread canvas.
 * Every template is verified non-overlapping with balanced editorial rhythm and zero filters on photos.
 */
function getLayFlatCollageTemplate(templateId: number): LayFlatTemplateSpec {
  const id = ((templateId % 12) + 12) % 12;

  switch (id) {
    case 0:
      // 1. Asymmetric Editorial Hero Crossing Center + Right 3:2 DSLR Twin Stack (3 photos)
      return {
        bg: '#ECE8E1',
        caption: 'EDITORIAL ASYMMETRIC',
        slots: [
          { x: 36, y: 36, w: 1068, h: 504 },
          { x: 1124, y: 36, w: 376, h: 242 },
          { x: 1124, y: 298, w: 376, h: 242 },
        ],
      };
    case 1:
      // 2. Gallery Triptych + Dual Right 3:2 Accent (4 photos)
      return {
        bg: '#EAE6DF',
        caption: 'GALLERY QUARTET',
        slots: [
          { x: 36, y: 36, w: 368, h: 504 },
          { x: 424, y: 36, w: 688, h: 504 },
          { x: 1132, y: 36, w: 368, h: 242 },
          { x: 1132, y: 298, w: 368, h: 242 },
        ],
      };
    case 2:
      // 3. Magazine Split: Left 2x2 Mosaic + Right Full-Bleed Edge-to-Edge Hero (5 photos)
      return {
        bg: '#ECE8E1',
        caption: 'MAGAZINE MOSAIC',
        slots: [
          { x: 36, y: 36, w: 344, h: 242 },
          { x: 398, y: 36, w: 344, h: 242 },
          { x: 36, y: 298, w: 344, h: 242 },
          { x: 398, y: 298, w: 344, h: 242 },
          { x: 768, y: 0, w: 768, h: 576 },
        ],
      };
    case 3:
      // 4. Cinema Widescreen Top + 4 DSLR Filmstrip Story Frames Bottom (5 photos)
      return {
        bg: '#E8E3DB',
        caption: 'CINEMA STORYBOARD',
        slots: [
          { x: 36, y: 30, w: 1464, h: 292 },
          { x: 36, y: 340, w: 351, h: 204 },
          { x: 407, y: 340, w: 351, h: 204 },
          { x: 778, y: 340, w: 351, h: 204 },
          { x: 1149, y: 340, w: 351, h: 204 },
        ],
      };
    case 4:
      // 5. 6-Photo Balanced DSLR Story Grid (2 Tall 2:3 Portraits + Center 2x2 3:2 Quartet)
      return {
        bg: '#ECE8E1',
        caption: 'STORYTELLING GRID',
        slots: [
          { x: 36, y: 36, w: 348, h: 504 },
          { x: 404, y: 36, w: 354, h: 242 },
          { x: 778, y: 36, w: 354, h: 242 },
          { x: 404, y: 298, w: 354, h: 242 },
          { x: 778, y: 298, w: 354, h: 242 },
          { x: 1152, y: 36, w: 348, h: 504 },
        ],
      };
    case 5:
      // 6. Vogue Stepped Editorial Quartet (4 staggered vertical gallery frames)
      return {
        bg: '#EDEAE3',
        caption: 'STEPPED EDITORIAL',
        slots: [
          { x: 44, y: 34, w: 344, h: 452 },
          { x: 412, y: 90, w: 344, h: 452 },
          { x: 780, y: 34, w: 344, h: 452 },
          { x: 1148, y: 90, w: 344, h: 452 },
        ],
      };
    case 6:
      // 7. Full-Bleed Left Drama + Curated 3-Photo Right Portrait & 3:2 Stack (4 photos)
      return {
        bg: '#ECE8E1',
        caption: 'FULL-BLEED SPLIT',
        slots: [
          { x: 0, y: 0, w: 768, h: 576 },
          { x: 804, y: 36, w: 336, h: 504 },
          { x: 1160, y: 36, w: 340, h: 242 },
          { x: 1160, y: 298, w: 340, h: 242 },
        ],
      };
    case 7:
      // 8. Royal 5-Photo Symmetrical Centerpiece (crossing center seam!)
      return {
        bg: '#EAE6DF',
        caption: 'ROYAL CENTERPIECE',
        slots: [
          { x: 36, y: 36, w: 368, h: 242 },
          { x: 36, y: 298, w: 368, h: 242 },
          { x: 424, y: 36, w: 688, h: 504 },
          { x: 1132, y: 36, w: 368, h: 242 },
          { x: 1132, y: 298, w: 368, h: 242 },
        ],
      };
    case 8:
      // 9. Museum 3-Column Panoramic Triptych (3 tall editorial frames)
      return {
        bg: '#ECE8E1',
        caption: 'MUSEUM TRIPTYCH',
        slots: [
          { x: 36, y: 36, w: 474, h: 504 },
          { x: 531, y: 36, w: 474, h: 504 },
          { x: 1026, y: 36, w: 474, h: 504 },
        ],
      };
    case 9:
      // 10. 6-Photo Grand Showcase Mosaic (Crossing Hero + 5-Grid Right)
      return {
        bg: '#EAE6DF',
        caption: 'GRAND MOSAIC',
        slots: [
          { x: 36, y: 36, w: 780, h: 504 },
          { x: 836, y: 36, w: 322, h: 242 },
          { x: 1178, y: 36, w: 322, h: 242 },
          { x: 836, y: 298, w: 208, h: 242 },
          { x: 1064, y: 298, w: 208, h: 242 },
          { x: 1292, y: 298, w: 208, h: 242 },
        ],
      };
    case 10:
      // 11. Pure Edge-to-Edge Full-Bleed 2-Page Panoramik Hero (1 photo)
      return {
        bg: '#161514',
        isDark: true,
        caption: 'FULL-BLEED PANORAMIK',
        slots: [{ x: 0, y: 0, w: 1536, h: 576 }],
      };
    default:
      // 12. Dark-Matte Luxury Archival Card Cluster (5 framed & artfully angled photos on noir sheet!)
      return {
        bg: '#161514',
        isDark: true,
        caption: 'NOIR ARCHIVAL CLUSTER',
        slots: [
          { x: 52, y: 54, w: 372, h: 468, rotDeg: -1.6, frameBorder: 10 },
          { x: 454, y: 42, w: 318, h: 236, rotDeg: 1.4, frameBorder: 9 },
          { x: 454, y: 300, w: 318, h: 236, rotDeg: -1.2, frameBorder: 9 },
          { x: 802, y: 46, w: 364, h: 484, rotDeg: 1.1, frameBorder: 10 },
          { x: 1196, y: 66, w: 288, h: 444, rotDeg: -1.8, frameBorder: 10 },
        ],
      };
  }
}

function pickLayFlatTemplateId(
  spreadIndex: number,
  collageStyle: CollageStyleId,
  collageSeed: number
): number {
  const pools: Record<CollageStyleId, number[]> = {
    mixed: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 10],
    editorial: [0, 5, 6, 8, 1, 11, 3, 7, 2, 10],
    mosaic: [4, 9, 2, 7, 1, 3, 11, 4, 9, 7],
    creative: [11, 5, 2, 6, 3, 9, 7, 11, 4, 1],
    panoramic: [10, 3, 0, 6, 10, 8, 7, 10, 1, 10],
  };
  const pool = pools[collageStyle] ?? pools.mixed;
  return pool[(spreadIndex + collageSeed * 3) % pool.length];
}

function pickMagneticLayoutId(
  pageIndex: number,
  collageStyle: CollageStyleId,
  collageSeed: number
): number {
  const pools: Record<CollageStyleId, number[]> = {
    mixed: [0, 4, 6, 1, 7, 10, 2, 5, 9, 8, 3, 11],
    editorial: [4, 5, 7, 8, 0, 1, 2, 3, 6, 9],
    mosaic: [0, 1, 2, 3, 4, 5, 7, 8, 9, 6],
    creative: [10, 6, 9, 11, 4, 5, 7, 8, 10, 11],
    panoramic: [7, 8, 6, 0, 1, 4, 5, 2, 3, 7],
  };
  const pool = pools[collageStyle] ?? pools.mixed;
  return pool[(pageIndex + collageSeed * 5) % pool.length];
}

/**
 * Generates ultra-clean, professional commercial "Album Sambung" panoramic spreads (1920 x 720 for client photos)
 * with 12 distinct editorial wedding collage layouts — 100% original sRGB colors, zero filters!
 */
export function createPanoramicSpreadTextures(
  spreadIndex: number,
  coupleNames: string,
  _foilHex: string,
  maxAnisotropy: number,
  customImages: HTMLImageElement[],
  collageStyle: CollageStyleId = 'mixed',
  collageSeed = 0
): PanoramicSpreadPair {
  const baseW = 1536;
  const baseH = 576;
  const scale = customImages.length > 0 ? 1.25 : 1; // 1920x720 sharp resolution for uploaded wedding collages
  const fullW = Math.round(baseW * scale);
  const halfW = fullW / 2;
  const h = Math.round(baseH * scale);

  const spreadCanvas = document.createElement('canvas');
  spreadCanvas.width = fullW;
  spreadCanvas.height = h;
  const ctx = spreadCanvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(scale, scale);

  const rand = seededRand(5100 + spreadIndex * 271 + collageSeed * 53);
  const safeCouple = coupleNames.trim() || 'Pratamavisual Photography';
  const leftNum = String(spreadIndex * 2 + 1).padStart(2, '0');
  const rightNum = String(spreadIndex * 2 + 2).padStart(2, '0');
  const sheetNum = String(spreadIndex + 1).padStart(2, '0');
  const pageTag = `${leftNum} — ${rightNum}`;

  // Fine archival matte cotton paper base
  ctx.fillStyle = '#EAE6DF';
  ctx.fillRect(0, 0, baseW, baseH);

  if (customImages.length > 0) {
    const templateId =
      customImages.length === 1
        ? 10
        : pickLayFlatTemplateId(spreadIndex, collageStyle, collageSeed);
    const tpl = getLayFlatCollageTemplate(templateId);

    ctx.fillStyle = tpl.bg;
    ctx.fillRect(0, 0, baseW, baseH);

    // Distribute uploaded client photos with smart portrait/landscape matching across all 10 spreads
    const baseImgOffset = spreadIndex * 4 + collageSeed * 3;
    const assignedImages = assignOrientationMatchedImages(customImages, tpl.slots, baseImgOffset);
    tpl.slots.forEach((slot, slotIdx) => {
      const img = assignedImages[slotIdx];
      const border = slot.frameBorder ?? 0;

      ctx.save();
      if (slot.rotDeg) {
        const cx = slot.x + slot.w * 0.5;
        const cy = slot.y + slot.h * 0.5;
        ctx.translate(cx, cy);
        ctx.rotate((slot.rotDeg * Math.PI) / 180);
        ctx.translate(-cx, -cy);
      }

      if (border > 0) {
        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetX = 2;
        ctx.shadowOffsetY = 5;
        ctx.fillStyle = '#FAF8F4';
        ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
        ctx.restore();
        drawCoverImage(
          ctx,
          img,
          slot.x + border,
          slot.y + border,
          slot.w - border * 2,
          slot.h - border * 2
        );
      } else {
        drawCoverImage(ctx, img, slot.x, slot.y, slot.w, slot.h);
      }
      ctx.restore();
    });

    // Subtle folio tag ONLY in open margin when not full-bleed
    const isFullBleedBottom = tpl.slots.some((s) => s.y + s.h >= baseH - 12);
    if (!isFullBleedBottom) {
      ctx.fillStyle = tpl.isDark ? 'rgba(220, 200, 162, 0.5)' : 'rgba(115, 106, 94, 0.65)';
      ctx.font = '400 10px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(`${pageTag}  ·  SHEET ${sheetNum}`, 36, baseH - 17);
      ctx.textAlign = 'right';
      ctx.fillText(safeCouple.toUpperCase(), baseW - 36, baseH - 17);
    }
  } else {
    // --- 10 CURATED COMMERCIAL GALLERY PROOF SPREADS (20 HALAMAN, ZERO CARTOON CLIPART) ---
    const variant = (spreadIndex + collageSeed) % 6;

    if (spreadIndex === 0) {
      // SHEET 01 (HAL 01—02): Minimalist Swiss-Editorial Opening Spread with Panoramic Crossing Plate
      ctx.fillStyle = '#ECE8E1';
      ctx.fillRect(0, 0, fullW, h);

      paintEditorialPhotoPlate(ctx, 570, 48, 918, 480, 'warm-stone', rand);

      ctx.fillStyle = 'rgba(255, 252, 246, 0.72)';
      ctx.font = '400 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`SHEET ${sheetNum}  ·  SEAMLESS PANORAMIC`, 1460, 82);

      ctx.fillStyle = '#7A7368';
      ctx.textAlign = 'left';
      ctx.font = '500 10px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('FINE ART FLUSH-MOUNT · 20 PAGES', 66, 84);

      ctx.fillStyle = '#25221E';
      ctx.font = '400 42px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(safeCouple, 66, 282);

      ctx.fillStyle = '#7F776B';
      ctx.font = '400 12px "Plus Jakarta Sans", sans-serif';
      ctx.fillText('Lay-flat archival silk paper · 180° seamless binding', 66, 314);

      ctx.fillStyle = '#A89F92';
      ctx.font = '400 10px "JetBrains Mono", monospace';
      ctx.fillText(pageTag, 66, 524);
    } else if (spreadIndex === 9) {
      // SHEET 10 (HAL 19—20): Minimalist Warm-Linen Editorial Closing Spread
      ctx.fillStyle = '#ECE8E1';
      ctx.fillRect(0, 0, fullW, h);

      paintEditorialPhotoPlate(ctx, 104, 64, 1328, 390, 'warm-stone', rand);

      ctx.fillStyle = '#312C26';
      ctx.textAlign = 'center';
      ctx.font = 'italic 400 26px "Cormorant Garamond", Georgia, serif';
      ctx.fillText(safeCouple, fullW * 0.5, 502);

      ctx.fillStyle = '#8A8276';
      ctx.font = '400 10px "JetBrains Mono", monospace';
      ctx.fillText(`${pageTag}  ·  ARCHIVAL SILK PRINT · FINIS`, fullW * 0.5, 530);
    } else if (variant === 1) {
      // Full-Bleed Dark Monochrome Fine-Art Panoramic Spread (Edge-to-Edge Album Sambung)
      paintEditorialPhotoPlate(ctx, 0, 0, fullW, h, 'charcoal', rand);
      paintEditorialPhotoPlate(ctx, 82, 58, 1372, 460, 'monochrome', rand);

      ctx.strokeStyle = 'rgba(240, 234, 224, 0.2)';
      ctx.lineWidth = 1;
      ctx.strokeRect(82, 58, 1372, 460);

      ctx.fillStyle = 'rgba(242, 236, 226, 0.76)';
      ctx.font = '400 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(pageTag, 82, 546);
      ctx.textAlign = 'right';
      ctx.fillText(`SHEET ${sheetNum}  ·  FULL-BLEED LAY-FLAT`, 1454, 546);
    } else if (variant === 2) {
      // Asymmetric Editorial Triptych Crossing the Center Seam
      ctx.fillStyle = '#E8E3DB';
      ctx.fillRect(0, 0, fullW, h);

      paintEditorialPhotoPlate(ctx, 48, 52, 360, 472, 'monochrome', rand);
      paintEditorialPhotoPlate(ctx, 434, 52, 736, 472, 'sepia-linen', rand);
      paintEditorialPhotoPlate(ctx, 1196, 52, 292, 224, 'warm-stone', rand);
      paintEditorialPhotoPlate(ctx, 1196, 300, 292, 224, 'charcoal', rand);

      ctx.fillStyle = '#7F776B';
      ctx.font = '400 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(pageTag, 48, 550);
      ctx.textAlign = 'right';
      ctx.fillText(`SHEET ${sheetNum}  ·  PANORAMIC TRIPTYCH`, 1488, 550);
    } else if (variant === 3) {
      // Wide Full-Bleed Warm Architectural Panoramic Spread
      paintEditorialPhotoPlate(ctx, 0, 0, fullW, h, 'sepia-linen', rand);

      ctx.fillStyle = 'rgba(255, 250, 242, 0.72)';
      ctx.font = '400 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${pageTag}  ·  FULL-BLEED ALBUM SAMBUNG`, 52, 542);
      ctx.textAlign = 'right';
      ctx.fillText(safeCouple.toUpperCase(), 1484, 542);
    } else {
      // Clean Gallery Diptych with Wide Left Panoramic Crossing Over the Fold
      ctx.fillStyle = '#ECE8E1';
      ctx.fillRect(0, 0, fullW, h);

      paintEditorialPhotoPlate(ctx, 56, 54, 980, 468, 'warm-stone', rand);
      paintEditorialPhotoPlate(ctx, 1068, 54, 412, 468, 'monochrome', rand);

      ctx.fillStyle = '#7F776B';
      ctx.font = '400 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(pageTag, 56, 548);
      ctx.textAlign = 'right';
      ctx.fillText(`SHEET ${sheetNum}  ·  EDITORIAL PROOF`, 1480, 548);
    }
  }

  // Subtle matte paper fiber texture ONLY on placeholder proofs (never filter uploaded client photos!)
  if (customImages.length === 0) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.014)';
    for (let i = 0; i < 800; i++) {
      ctx.fillRect(rand() * baseW, rand() * baseH, 2, 2);
    }
  }

  // ZERO painted center line — Lay-Flat panoramic spreads remain 100% clean & unbroken across the center!

  const leftCanvas = document.createElement('canvas');
  leftCanvas.width = halfW;
  leftCanvas.height = h;
  const lctx = leftCanvas.getContext('2d')!;
  // Pre-orient pixels for BoxGeometry -Y face rotated +180deg around Z so ClampToEdgeWrapping works cleanly with zero edge wrap bleed
  lctx.translate(halfW, h);
  lctx.scale(-1, -1);
  lctx.drawImage(spreadCanvas, 0, 0, halfW, h, 0, 0, halfW, h);

  const rightCanvas = document.createElement('canvas');
  rightCanvas.width = halfW;
  rightCanvas.height = h;
  rightCanvas.getContext('2d')!.drawImage(spreadCanvas, halfW, 0, halfW, h, 0, 0, halfW, h);

  const leftTex = new THREE.CanvasTexture(leftCanvas);
  leftTex.colorSpace = THREE.SRGBColorSpace;
  leftTex.anisotropy = Math.min(8, maxAnisotropy);
  leftTex.wrapS = THREE.ClampToEdgeWrapping;
  leftTex.wrapT = THREE.ClampToEdgeWrapping;

  const rightTex = new THREE.CanvasTexture(rightCanvas);
  rightTex.colorSpace = THREE.SRGBColorSpace;
  rightTex.anisotropy = Math.min(8, maxAnisotropy);
  rightTex.wrapS = THREE.ClampToEdgeWrapping;
  rightTex.wrapT = THREE.ClampToEdgeWrapping;

  return { leftTex, rightTex };
}

// Pre-cached 128x128 35mm fine film grain & ribbed magnetic sheet pattern (renders 250 4R slots in <35ms)
let cachedFilmGrainCanvas: HTMLCanvasElement | null = null;
function getFilmGrainTile(): HTMLCanvasElement {
  if (cachedFilmGrainCanvas) return cachedFilmGrainCanvas;
  const s = 128;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const rand = seededRand(88421);
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.045)';
    ctx.fillRect(rand() * s, rand() * s, 1.5, 1.5);
  }
  cachedFilmGrainCanvas = c;
  return c;
}

interface MagneticSlotRect {
  x: number;
  y: number;
  w: number;
  h: number;
  rotDeg?: number;
}

/**
 * 12 verified non-overlapping 5x4R (exact 2:3 portrait / 3:2 landscape) collage layouts
 * proportioned for a 30x30 cm (1:1) magnetic photo sheet (usable area 446 x 476 px inside 512x512).
 */
function getFive4RCollageLayout(
  layoutVariant: number,
  ux: number,
  uy: number
): MagneticSlotRect[] {
  const v = ((layoutVariant % 12) + 12) % 12;

  switch (v) {
    case 0: {
      // Layout 1: Classic 3 Portrait 4R Top + 2 Landscape 4R Bottom
      const topY = uy + 46;
      const botY = topY + 210 + 16;
      return [
        { x: ux + 0, y: topY, w: 140, h: 210 },
        { x: ux + 153, y: topY, w: 140, h: 210 },
        { x: ux + 306, y: topY, w: 140, h: 210 },
        { x: ux + 0, y: botY, w: 216, h: 144 },
        { x: ux + 230, y: botY, w: 216, h: 144 },
      ];
    }
    case 1: {
      // Layout 2: Inverted 2 Landscape 4R Top + 3 Portrait 4R Bottom
      const topY = uy + 46;
      const botY = topY + 144 + 16;
      return [
        { x: ux + 0, y: topY, w: 216, h: 144 },
        { x: ux + 230, y: topY, w: 216, h: 144 },
        { x: ux + 0, y: botY, w: 140, h: 210 },
        { x: ux + 153, y: botY, w: 140, h: 210 },
        { x: ux + 306, y: botY, w: 140, h: 210 },
      ];
    }
    case 2: {
      // Layout 3: Left 2 Stacked Landscape + Right 1 Landscape Top & 2 Portrait Bottom
      const topY = uy + 72;
      return [
        { x: ux + 0, y: topY, w: 215, h: 143 },
        { x: ux + 0, y: topY + 158, w: 215, h: 143 },
        { x: ux + 231, y: topY, w: 215, h: 143 },
        { x: ux + 231, y: topY + 154, w: 102, h: 153 },
        { x: ux + 344, y: topY + 154, w: 102, h: 153 },
      ];
    }
    case 3: {
      // Layout 4: Left 2 Portrait Top & 1 Landscape Bottom + Right 2 Stacked Landscape
      const topY = uy + 72;
      return [
        { x: ux + 0, y: topY, w: 102, h: 153 },
        { x: ux + 113, y: topY, w: 102, h: 153 },
        { x: ux + 0, y: topY + 164, w: 215, h: 143 },
        { x: ux + 231, y: topY + 4, w: 215, h: 143 },
        { x: ux + 231, y: topY + 162, w: 215, h: 143 },
      ];
    }
    case 4: {
      // Layout 5: Grand Hero Portrait Left + 2x2 Quartet Right
      const topY = uy + 62;
      return [
        { x: ux + 0, y: topY, w: 216, h: 324 },
        { x: ux + 230, y: topY, w: 102, h: 153 },
        { x: ux + 344, y: topY, w: 102, h: 153 },
        { x: ux + 230, y: topY + 171, w: 102, h: 153 },
        { x: ux + 344, y: topY + 171, w: 102, h: 153 },
      ];
    }
    case 5: {
      // Layout 6: 2x2 Quartet Left + Grand Hero Portrait Right
      const topY = uy + 62;
      return [
        { x: ux + 0, y: topY, w: 102, h: 153 },
        { x: ux + 114, y: topY, w: 102, h: 153 },
        { x: ux + 0, y: topY + 171, w: 102, h: 153 },
        { x: ux + 114, y: topY + 171, w: 102, h: 153 },
        { x: ux + 230, y: topY, w: 216, h: 324 },
      ];
    }
    case 6: {
      // Layout 7: Gallery Center Spotlight Hero + 4 Symmetrical Corner 4R Prints
      return [
        { x: ux + 0, y: uy + 40, w: 165, h: 110 },
        { x: ux + 281, y: uy + 40, w: 165, h: 110 },
        { x: ux + 108, y: uy + 166, w: 230, h: 153 },
        { x: ux + 0, y: uy + 334, w: 165, h: 110 },
        { x: ux + 281, y: uy + 334, w: 165, h: 110 },
      ];
    }
    case 7: {
      // Layout 8: Wide Top Hero Landscape + 4 Portrait Filmstrip Below
      return [
        { x: ux + 68, y: uy + 42, w: 310, h: 207 },
        { x: ux + 0, y: uy + 265, w: 102, h: 153 },
        { x: ux + 115, y: uy + 265, w: 102, h: 153 },
        { x: ux + 229, y: uy + 265, w: 102, h: 153 },
        { x: ux + 344, y: uy + 265, w: 102, h: 153 },
      ];
    }
    case 8: {
      // Layout 9: 4 Portrait Filmstrip Top + Wide Bottom Hero Landscape
      return [
        { x: ux + 0, y: uy + 46, w: 102, h: 153 },
        { x: ux + 115, y: uy + 46, w: 102, h: 153 },
        { x: ux + 229, y: uy + 46, w: 102, h: 153 },
        { x: ux + 344, y: uy + 46, w: 102, h: 153 },
        { x: ux + 68, y: uy + 216, w: 310, h: 207 },
      ];
    }
    case 9: {
      // Layout 10: Diagonal Staggered Editorial Rhythm
      return [
        { x: ux + 0, y: uy + 44, w: 136, h: 204 },
        { x: ux + 152, y: uy + 62, w: 210, h: 140 },
        { x: ux + 152, y: uy + 220, w: 136, h: 204 },
        { x: ux + 306, y: uy + 220, w: 136, h: 204 },
        { x: ux + 0, y: uy + 268, w: 136, h: 91 },
      ];
    }
    case 10: {
      // Layout 11: Handcrafted Scrapbook Artistic Tilt A (subtle ±2.2° placement)
      const topY = uy + 52;
      const botY = topY + 206 + 16;
      return [
        { x: ux + 4, y: topY, w: 134, h: 201, rotDeg: -2.2 },
        { x: ux + 156, y: topY - 4, w: 134, h: 201, rotDeg: 1.7 },
        { x: ux + 308, y: topY + 2, w: 134, h: 201, rotDeg: -1.8 },
        { x: ux + 6, y: botY, w: 207, h: 138, rotDeg: 1.9 },
        { x: ux + 233, y: botY - 2, w: 207, h: 138, rotDeg: -2.3 },
      ];
    }
    default: {
      // Layout 12: Handcrafted Scrapbook Artistic Tilt B (inverted ±2.2° placement)
      const topY = uy + 52;
      const botY = topY + 142 + 16;
      return [
        { x: ux + 6, y: topY, w: 207, h: 138, rotDeg: 2.1 },
        { x: ux + 233, y: topY + 2, w: 207, h: 138, rotDeg: -1.8 },
        { x: ux + 4, y: botY, w: 134, h: 201, rotDeg: -1.9 },
        { x: ux + 156, y: botY + 4, w: 134, h: 201, rotDeg: 1.5 },
        { x: ux + 308, y: botY - 2, w: 134, h: 201, rotDeg: -2.1 },
      ];
    }
  }
}

const MAGNETIC_PHOTO_PALETTES: Array<{
  c0: string;
  c1: string;
  c2: string;
  accent: string;
  isDark: boolean;
}> = [
  { c0: '#D8CFC2', c1: '#B8AA96', c2: '#897B68', accent: 'rgba(255,250,240,0.34)', isDark: false },
  { c0: '#262422', c1: '#44403B', c2: '#1C1A18', accent: 'rgba(255,246,232,0.22)', isDark: true },
  { c0: '#CBBBA6', c1: '#A18E77', c2: '#6B5B4A', accent: 'rgba(255,248,236,0.3)', isDark: false },
  { c0: '#8F9588', c1: '#6D7366', c2: '#464B41', accent: 'rgba(244,248,238,0.25)', isDark: false },
  { c0: '#352A23', c1: '#59463A', c2: '#231B16', accent: 'rgba(255,236,204,0.26)', isDark: true },
  { c0: '#DCD6CE', c1: '#BEB6AA', c2: '#958C80', accent: 'rgba(255,253,248,0.36)', isDark: false },
];

/**
 * Renders a crisp, fast fine-art editorial 4R photographic print plate (zero cartoon clipart).
 */
function paintFastMagnetic4RPhoto(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  grainTile: HTMLCanvasElement
) {
  const rand = seededRand(seed);
  const pal = MAGNETIC_PHOTO_PALETTES[seed % MAGNETIC_PHOTO_PALETTES.length];

  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  // Base warm photographic tonal exposure gradient
  const grad = ctx.createLinearGradient(x, y, x + w * (0.7 + rand() * 0.4), y + h);
  grad.addColorStop(0, pal.c0);
  grad.addColorStop(0.52, pal.c1);
  grad.addColorStop(1, pal.c2);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);

  // Soft sunlit editorial bokeh / window light bloom
  const lx = x + w * (0.25 + rand() * 0.5);
  const ly = y + h * (0.2 + rand() * 0.35);
  const rad = Math.max(w, h) * 0.78;
  const glow = ctx.createRadialGradient(lx, ly, rad * 0.05, lx, ly, rad);
  glow.addColorStop(0, pal.accent);
  glow.addColorStop(0.6, 'rgba(255,250,242,0.04)');
  glow.addColorStop(1, 'rgba(0,0,0,0.24)');
  ctx.fillStyle = glow;
  ctx.fillRect(x, y, w, h);

  // Subtle architectural gallery composition lines (horizon / studio drape / sunlit slats)
  const style = seed % 3;
  if (style === 0) {
    // Diagonal window light beams
    ctx.fillStyle = pal.isDark ? 'rgba(255,248,236,0.06)' : 'rgba(38,30,22,0.07)';
    for (let i = 0; i < 3; i++) {
      const sx = x + w * (0.1 + i * 0.32);
      ctx.beginPath();
      ctx.moveTo(sx, y);
      ctx.lineTo(sx + w * 0.14, y);
      ctx.lineTo(sx - w * 0.1, y + h);
      ctx.lineTo(sx - w * 0.24, y + h);
      ctx.closePath();
      ctx.fill();
    }
  } else if (style === 1) {
    // Soft editorial portrait vignette & minimalist arch shadow
    ctx.fillStyle = pal.isDark ? 'rgba(255,246,232,0.07)' : 'rgba(42,34,26,0.08)';
    ctx.beginPath();
    ctx.ellipse(x + w * 0.5, y + h * 0.68, w * 0.34, h * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Horizon studio backdrop plane + soft warm floor reflection
    const hy = y + h * (0.58 + rand() * 0.14);
    ctx.fillStyle = pal.isDark ? 'rgba(0,0,0,0.22)' : 'rgba(56,46,36,0.12)';
    ctx.fillRect(x, hy, w, y + h - hy);
    ctx.fillStyle = 'rgba(255,250,240,0.12)';
    ctx.fillRect(x, hy - 1, w, 2);
  }

  // Fast pre-cached 35mm film grain overlay
  ctx.drawImage(grainTile, x, y, w, h);
  ctx.restore();
}

/**
 * Generates an authentic 30x30 cm (1:1) Luxury Black-Sheet Magnetic Photo Album page (pageNumber = 1..50)
 * featuring deep elegant black ribbed self-adhesive magnetic cardboard, clean seamless hinge margin
 * (zero circles/rivets), clear glossy cellophane sheen, and EXACTLY 5 non-overlapping 4R photo prints.
 */
export function createMagneticCollagePageTexture(
  pageNumber: number,
  isBackFace: boolean,
  coupleNames: string,
  maxAnisotropy: number,
  customImages: HTMLImageElement[],
  collageStyle: CollageStyleId = 'mixed',
  collageSeed = 0
): THREE.CanvasTexture {
  const baseSize = 512;
  const scale = customImages.length > 0 ? 1.5 : 1; // 768x768 crisp resolution for uploaded client photos
  const size = Math.round(baseSize * scale);
  const pageCanvas = document.createElement('canvas');
  pageCanvas.width = size;
  pageCanvas.height = size;
  const ctx = pageCanvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.scale(scale, scale);

  const grainTile = getFilmGrainTile();

  // 1. Deep true matte black magnetic album board (zero gray wash, zero fake filter)
  ctx.fillStyle = '#141312';
  ctx.fillRect(0, 0, baseSize, baseSize);

  // 2. Clean seamless dark spine margin strip (ZERO circles / ZERO rivets!)
  const spineW = 32;
  const spineOnRight = isBackFace;
  const spineX = spineOnRight ? baseSize - spineW : 0;

  ctx.fillStyle = '#100F0E';
  ctx.fillRect(spineX, 0, spineW, baseSize);

  // Delicate natural fold shadow along the spine crease
  const creaseX = spineOnRight ? spineX : spineW;
  const creaseGrad = ctx.createLinearGradient(creaseX - 3, 0, creaseX + 3, 0);
  creaseGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
  creaseGrad.addColorStop(0.5, 'rgba(0, 0, 0, 0.5)');
  creaseGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = creaseGrad;
  ctx.fillRect(creaseX - 3, 0, 6, baseSize);

  // 3. Render EXACTLY 5 non-overlapping 4R (2:3 / 3:2) photo prints — 100% pure original color, ZERO filter/overlay!
  const ux = spineOnRight ? 18 : spineW + 16; // usable width = 446px
  const uy = 16; // usable height = 476px
  const layoutId = pickMagneticLayoutId(pageNumber - 1, collageStyle, collageSeed);
  const slots = getFive4RCollageLayout(layoutId, ux, uy);
  const borderPx = 3.5;

  const assignedImages =
    customImages.length > 0
      ? assignOrientationMatchedImages(
          customImages,
          slots,
          (pageNumber - 1) * 5 + collageSeed * 7
        )
      : [];

  slots.forEach((slot, slotIdx) => {
    ctx.save();
    if (slot.rotDeg) {
      const cx = slot.x + slot.w * 0.5;
      const cy = slot.y + slot.h * 0.5;
      ctx.translate(cx, cy);
      ctx.rotate((slot.rotDeg * Math.PI) / 180);
      ctx.translate(-cx, -cy);
    }

    // Clean subtle drop shadow of each 4R print resting on the black board
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 7;
    ctx.shadowOffsetX = 0.8;
    ctx.shadowOffsetY = 2;
    ctx.fillStyle = '#FAF9F6';
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
    ctx.restore();

    const ix = slot.x + borderPx;
    const iy = slot.y + borderPx;
    const iw = slot.w - borderPx * 2;
    const ih = slot.h - borderPx * 2;

    if (assignedImages.length > 0) {
      drawCoverImage(ctx, assignedImages[slotIdx], ix, iy, iw, ih);
    } else {
      const photoSeed = pageNumber * 37 + slotIdx * 13 + 7 + collageSeed * 19;
      paintFastMagnetic4RPhoto(ctx, ix, iy, iw, ih, photoSeed, grainTile);
    }
    ctx.restore();
  });

  // 4. Understated champagne-gold folio typography on the black sheet margin
  const safeCouple = (coupleNames.trim() || 'Pratamavisual Photography').toUpperCase();
  const pageStr = String(pageNumber).padStart(2, '0');
  ctx.fillStyle = 'rgba(208, 188, 148, 0.52)';
  ctx.font = '500 9px "JetBrains Mono", monospace';
  ctx.textBaseline = 'middle';

  if (spineOnRight) {
    ctx.textAlign = 'left';
    ctx.fillText(`HAL ${pageStr} / 50  ·  KOLASE 5×4R`, ux + 2, baseSize - 22);
    ctx.textAlign = 'right';
    ctx.fillText(safeCouple, ux + 444, 30);
  } else {
    ctx.textAlign = 'left';
    ctx.fillText(safeCouple, ux + 2, 30);
    ctx.textAlign = 'right';
    ctx.fillText(`KOLASE 5×4R  ·  HAL ${pageStr} / 50`, ux + 444, baseSize - 22);
  }

  // For even/back-face pages (-Y of BoxGeometry rotated +180deg around Z when flipped left), pre-flip 180deg
  let outCanvas = pageCanvas;
  if (isBackFace) {
    const flipped = document.createElement('canvas');
    flipped.width = size;
    flipped.height = size;
    const fctx = flipped.getContext('2d')!;
    fctx.translate(size, size);
    fctx.scale(-1, -1);
    fctx.drawImage(pageCanvas, 0, 0);
    outCanvas = flipped;
  }

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

export function createTableTextures(
  studioTheme: StudioThemeId,
  maxAnisotropy: number
): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  dispose: () => void;
} {
  const size = 1536;
  const rand = seededRand(
    studioTheme === 'warm-wood'
      ? 771
      : studioTheme === 'artisan-mat'
        ? 409
        : studioTheme === 'dark-gold'
          ? 303
          : 515
  );

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const ctx = albedoCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bctx = bumpCanvas.getContext('2d')!;

  let repeatCount = 4.5;

  if (studioTheme === 'warm-wood') {
    // Photorealistic Natural Honey Oak Wood Planks (matching reference photo IMG_20260722_191541)
    ctx.fillStyle = '#B4885B';
    ctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#C4C4C4';
    rctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    const planks = 7;
    const plankH = size / planks;
    const plankTones = [
      { base: '#BA8F62', light: '#D4AC7E' },
      { base: '#AF8356', light: '#CAA173' },
      { base: '#BF9668', light: '#D9B487' },
      { base: '#B4885B', light: '#CEA678' },
      { base: '#A97D51', light: '#C49A6E' },
    ];

    for (let p = 0; p < planks; p++) {
      const py = p * plankH;
      const tone = plankTones[p % plankTones.length];
      const plankGrad = ctx.createLinearGradient(0, py, size, py + plankH);
      plankGrad.addColorStop(0, tone.base);
      plankGrad.addColorStop(0.5, tone.light);
      plankGrad.addColorStop(1, tone.base);
      ctx.fillStyle = plankGrad;
      ctx.fillRect(0, py, size, plankH);

      const knotX = rand() * size;
      const knotY = py + plankH * (0.25 + rand() * 0.5);
      for (let i = 0; i < 165; i++) {
        const y = py + rand() * plankH;
        const isDarkFiber = rand() > 0.34;
        ctx.strokeStyle = isDarkFiber
          ? `rgba(82, 50, 22, ${0.06 + rand() * 0.14})`
          : `rgba(232, 200, 158, ${0.04 + rand() * 0.08})`;
        ctx.lineWidth = 0.7 + rand() * 2.4;
        ctx.beginPath();
        ctx.moveTo(0, y);
        const wave1 = (rand() - 0.5) * 14;
        const wave2 = (rand() - 0.5) * 10;
        ctx.bezierCurveTo(
          size * 0.33,
          y + wave1,
          size * 0.66,
          y + wave2,
          size,
          y + (rand() - 0.5) * 4
        );
        ctx.stroke();

        rctx.strokeStyle = isDarkFiber ? 'rgba(230,230,230,0.16)' : 'rgba(155,155,155,0.14)';
        rctx.lineWidth = 1.1;
        rctx.beginPath();
        rctx.moveTo(0, y);
        rctx.lineTo(size, y + (rand() - 0.5) * 4);
        rctx.stroke();

        bctx.strokeStyle = isDarkFiber ? 'rgba(65,65,65,0.22)' : 'rgba(175,175,175,0.16)';
        bctx.lineWidth = 1.0;
        bctx.beginPath();
        bctx.moveTo(0, y);
        bctx.lineTo(size, y + (rand() - 0.5) * 4);
        bctx.stroke();
      }

      if (p % 2 === 1) {
        const knotGrad = ctx.createRadialGradient(knotX, knotY, 2, knotX, knotY, 26);
        knotGrad.addColorStop(0, 'rgba(68, 40, 18, 0.34)');
        knotGrad.addColorStop(0.55, 'rgba(92, 56, 26, 0.14)');
        knotGrad.addColorStop(1, 'rgba(92, 56, 26, 0)');
        ctx.fillStyle = knotGrad;
        ctx.beginPath();
        ctx.ellipse(knotX, knotY, 34, 12, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = 'rgba(56, 34, 16, 0.42)';
      ctx.fillRect(0, py, size, 2.5);
      ctx.fillStyle = 'rgba(236, 206, 166, 0.14)';
      ctx.fillRect(0, py + 2.5, size, 1.5);
      bctx.fillStyle = '#2A2A2A';
      bctx.fillRect(0, py, size, 3);
      rctx.fillStyle = '#F0F0F0';
      rctx.fillRect(0, py, size, 3);
    }
    repeatCount = 4.8;
  } else if (studioTheme === 'artisan-mat') {
    // Tactile Emerald-Sage Artisan Studio Cutting Mat with Precision Architectural Grid
    ctx.fillStyle = '#3B8459';
    ctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#D4D4D4';
    rctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 28000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const bright = rand() > 0.5;
      ctx.fillStyle = bright ? 'rgba(255,255,255,0.038)' : 'rgba(10,32,18,0.048)';
      ctx.fillRect(x, y, 2, 2);
      bctx.fillStyle = bright ? 'rgba(165,165,165,0.16)' : 'rgba(95,95,95,0.16)';
      bctx.fillRect(x, y, 2, 2);
    }

    const matGrad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      size * 0.08,
      size * 0.5,
      size * 0.5,
      size * 0.72
    );
    matGrad.addColorStop(0, 'rgba(116, 198, 146, 0.14)');
    matGrad.addColorStop(1, 'rgba(18, 52, 32, 0.22)');
    ctx.fillStyle = matGrad;
    ctx.fillRect(0, 0, size, size);

    // Crisp architectural cutting-mat grid, sub-ticks & crosshairs
    const cells = 12;
    const step = size / cells;
    ctx.strokeStyle = 'rgba(226, 245, 232, 0.24)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i <= cells; i++) {
      const pos = i * step;
      ctx.beginPath();
      ctx.moveTo(pos, 0);
      ctx.lineTo(pos, size);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, pos);
      ctx.lineTo(size, pos);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(226, 245, 232, 0.16)';
    ctx.lineWidth = 1;
    for (let y = 0; y < cells; y++) {
      for (let x = 0; x < cells; x++) {
        const cx = (x + 0.5) * step;
        const cy = (y + 0.5) * step;
        ctx.beginPath();
        ctx.moveTo(cx - 5, cy);
        ctx.lineTo(cx + 5, cy);
        ctx.moveTo(cx, cy - 5);
        ctx.lineTo(cx, cy + 5);
        ctx.stroke();
      }
    }

    ctx.strokeStyle = 'rgba(232, 248, 238, 0.34)';
    ctx.lineWidth = 1;
    const subTicks = cells * 10;
    const tickStep = size / subTicks;
    for (let t = 0; t <= subTicks; t++) {
      const p = t * tickStep;
      const len = t % 10 === 0 ? 14 : t % 5 === 0 ? 9 : 5;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, len);
      ctx.moveTo(0, p);
      ctx.lineTo(len, p);
      ctx.stroke();
    }
    repeatCount = 6.2;
  } else if (studioTheme === 'dark-gold') {
    // Rich Smoked Dark Walnut Wood Studio Table (photorealistic dark tone — ZERO empty flat black!)
    ctx.fillStyle = '#332821';
    ctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#B8B8B8';
    rctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    const planks = 6;
    const plankH = size / planks;
    for (let p = 0; p < planks; p++) {
      const py = p * plankH;
      ctx.fillStyle = p % 2 === 0 ? '#362B23' : '#2C221C';
      ctx.fillRect(0, py, size, plankH);

      for (let i = 0; i < 140; i++) {
        const y = py + rand() * plankH;
        const dark = rand() > 0.38;
        ctx.strokeStyle = dark
          ? `rgba(14, 10, 8, ${0.12 + rand() * 0.2})`
          : `rgba(128, 98, 72, ${0.07 + rand() * 0.11})`;
        ctx.lineWidth = 0.8 + rand() * 2.2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(
          size * 0.33,
          y + (rand() - 0.5) * 10,
          size * 0.66,
          y + (rand() - 0.5) * 10,
          size,
          y
        );
        ctx.stroke();

        bctx.strokeStyle = dark ? 'rgba(65,65,65,0.2)' : 'rgba(165,165,165,0.14)';
        bctx.lineWidth = 1;
        bctx.beginPath();
        bctx.moveTo(0, y);
        bctx.lineTo(size, y);
        bctx.stroke();
      }
      ctx.fillStyle = 'rgba(10, 7, 5, 0.5)';
      ctx.fillRect(0, py, size, 2.5);
    }
    repeatCount = 4.6;
  } else {
    // Sunlit Warm Limestone / Travertine Gallery Slab (natural mineral pores & veins)
    ctx.fillStyle = '#DBD4C8';
    ctx.fillRect(0, 0, size, size);
    rctx.fillStyle = '#D8D8D8';
    rctx.fillRect(0, 0, size, size);
    bctx.fillStyle = '#808080';
    bctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 90; i++) {
      const y = rand() * size;
      ctx.strokeStyle =
        rand() > 0.5 ? 'rgba(155, 144, 128, 0.12)' : 'rgba(248, 244, 236, 0.16)';
      ctx.lineWidth = 2 + rand() * 10;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        size * 0.3,
        y + (rand() - 0.5) * 40,
        size * 0.7,
        y + (rand() - 0.5) * 40,
        size,
        y + (rand() - 0.5) * 20
      );
      ctx.stroke();
    }
    for (let i = 0; i < 16000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const w = 1 + rand() * 5;
      const h = 1 + rand() * 2;
      ctx.fillStyle = rand() > 0.45 ? 'rgba(128, 118, 104, 0.08)' : 'rgba(255,252,246,0.09)';
      ctx.fillRect(x, y, w, h);
      bctx.fillStyle = rand() > 0.45 ? 'rgba(80,80,80,0.2)' : 'rgba(165,165,165,0.14)';
      bctx.fillRect(x, y, w, h);
    }
    repeatCount = 4.4;
  }

  const setup = (c: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(c);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatCount, repeatCount);
    tex.anisotropy = Math.min(8, maxAnisotropy);
    return tex;
  };

  const map = setup(albedoCanvas, true);
  const roughnessMap = setup(roughCanvas, false);
  const bumpMap = setup(bumpCanvas, false);

  return {
    map,
    roughnessMap,
    bumpMap,
    dispose: () => {
      map.dispose();
      roughnessMap.dispose();
      bumpMap.dispose();
    },
  };
}

/**
 * Generates an organic, soft-focused botanical foliage window-sunlight gobo map
 * for SpotLight projection — casting authentic dappled leaf sunlight across both
 * the leather album cover and the studio tabletop like real afternoon window light.
 */
export function createDappledFoliageGoboTexture(): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, size, size);

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = size;
  maskCanvas.height = size;
  const mctx = maskCanvas.getContext('2d')!;

  const drawLeafCluster = (
    cx: number,
    cy: number,
    angle: number,
    scale: number,
    leafCount: number,
    alpha: number
  ) => {
    mctx.save();
    mctx.translate(cx, cy);
    mctx.rotate(angle);
    mctx.fillStyle = `rgba(30, 36, 44, ${alpha})`;
    mctx.strokeStyle = `rgba(30, 36, 44, ${alpha * 0.9})`;
    mctx.lineWidth = 10 * scale;

    mctx.beginPath();
    mctx.moveTo(-145 * scale, 0);
    mctx.quadraticCurveTo(0, -18 * scale, 155 * scale, 12 * scale);
    mctx.stroke();

    for (let i = 0; i < leafCount; i++) {
      const t = (i / Math.max(1, leafCount - 1)) * 2 - 1;
      const lx = t * 130 * scale;
      const side = i % 2 === 0 ? 1 : -1;
      const ly = side * (36 + (i % 3) * 14) * scale;
      mctx.save();
      mctx.translate(lx, ly);
      mctx.rotate(side * (0.55 + (i % 3) * 0.18));
      mctx.beginPath();
      mctx.ellipse(0, 0, 60 * scale, 26 * scale, 0, 0, Math.PI * 2);
      mctx.fill();
      mctx.restore();
    }
    mctx.restore();
  };

  // Organic canopy framing + artistic diagonal dappled leaf shadow kissing across album edge
  drawLeafCluster(155, 165, 0.65, 1.5, 7, 0.74);
  drawLeafCluster(865, 155, -0.58, 1.52, 7, 0.76);
  drawLeafCluster(125, 745, -0.45, 1.55, 8, 0.74);
  drawLeafCluster(885, 785, 0.52, 1.62, 8, 0.78);
  drawLeafCluster(520, 95, 0.25, 1.18, 6, 0.58);
  drawLeafCluster(495, 930, -0.22, 1.24, 6, 0.64);
  drawLeafCluster(345, 385, 0.72, 0.98, 5, 0.46);
  drawLeafCluster(695, 625, 0.68, 1.08, 5, 0.5);

  ctx.save();
  ctx.filter = 'blur(26px)';
  ctx.drawImage(maskCanvas, 0, 0);
  ctx.filter = 'blur(12px)';
  ctx.globalAlpha = 0.58;
  ctx.drawImage(maskCanvas, 0, 0);
  ctx.restore();

  const rad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.5,
    size * 0.2,
    size * 0.5,
    size * 0.5,
    size * 0.52
  );
  rad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  rad.addColorStop(1, 'rgba(24, 28, 34, 0.36)');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Generates a crisp photographic rounded-rectangle contact ambient occlusion shadow
 * matching the exact landscape album footprint for realistic tabletop grounding.
 */
export function createAlbumContactShadowTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const drawRounded = (padX: number, padY: number, radius: number, blurPx: number, alpha: number) => {
    ctx.save();
    ctx.filter = `blur(${blurPx}px)`;
    ctx.fillStyle = `rgba(12, 10, 8, ${alpha})`;
    const x = padX;
    const y = padY;
    const rw = w - padX * 2;
    const rh = h - padY * 2;
    ctx.beginPath();
    ctx.roundRect(x, y, rw, rh, radius);
    ctx.fill();
    ctx.restore();
  };

  drawRounded(72, 60, 22, 34, 0.32);
  drawRounded(86, 72, 14, 14, 0.5);
  drawRounded(94, 80, 8, 5, 0.72);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createRadialSoftTexture(innerRgba: string, outerRgba: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerRgba);
  grad.addColorStop(0.55, innerRgba.replace(/[\d.]+\)$/, '0.32)'));
  grad.addColorStop(1, outerRgba);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
