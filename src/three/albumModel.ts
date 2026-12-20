import * as THREE from 'three';
import {
  ALBUM_TYPES,
  AlbumConfig,
  AlbumTypeId,
  CORNER_FINISHES,
  COVER_THEMES,
  FOIL_FINISHES,
} from '../types';
import {
  CoverTextureSet,
  LeatherPlainTextureSet,
  createFlushMountEdgeTexture,
  createFrontCoverTextures,
  createMagneticCollagePageTexture,
  createMagneticEdgeTexture,
  createPanoramicSpreadTextures,
  createPlainLeatherTextures,
} from './albumTextures';

export const TOTAL_SHEETS = 10; // Flush-mount legacy constant (10 sheets = 20 pages)
export const MAX_PAGE_PROGRESS = TOTAL_SHEETS;

export interface AlbumRig {
  root: THREE.Group;
  albumType: AlbumTypeId;
  maxPageProgress: number;
  /**
   * Smoothly sets the physical pose of the hardcover album (either 30x30 50-page Magnetic or 34x25 20-page Flush-Mount).
   * @param coverOpen 0 (closed front) to 1 (180-degree open)
   * @param pageProgress 0..maxPageProgress (flips all leaves, and the final +1 closes the Back Cover 180°)
   */
  setPose: (coverOpen: number, pageProgress: number) => void;
  updateConfig: (config: AlbumConfig, loadedImages: HTMLImageElement[]) => void;
  dispose: () => void;
}

interface RigidAlbumSheet {
  mesh: THREE.Mesh;
  geo: THREE.BoxGeometry;
  restX: Float32Array;
  restY: Float32Array;
  restZ: Float32Array;
  vertCount: number;
  pageWidth: number;
}

/**
 * Builds a precision flush-fitting stamped metallic corner protector.
 */
function createCornerProtectorGeometry(
  armLength: number,
  boardThickness: number
): THREE.ExtrudeGeometry {
  const wrap = 0.0055;
  const bevel = 0.0022;
  const outerR = 0.01;
  const lip = 0.024;

  const shape = new THREE.Shape();
  shape.moveTo(-armLength, wrap);
  shape.lineTo(wrap - outerR, wrap);
  shape.quadraticCurveTo(wrap, wrap, wrap, wrap - outerR);
  shape.lineTo(wrap, -armLength);
  shape.lineTo(wrap - lip, -armLength);
  shape.quadraticCurveTo(
    -armLength * 0.14,
    -armLength * 0.14,
    -armLength,
    wrap - lip
  );
  shape.closePath();

  const extrudeDepth = boardThickness + 0.004;
  const extrudeSettings: THREE.ExtrudeGeometryOptions = {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 3,
    curveSegments: 20,
  };

  const geo = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, extrudeDepth * 0.5, 0);
  geo.computeVertexNormals();
  return geo;
}

function easeInOutCubic(x: number): number {
  const t = THREE.MathUtils.clamp(x, 0, 1);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const MAGNETIC_TAPER_LEN = 0.24; // Smooth spine-crease transition strictly inside the 2.4cm black binding margin (never bends photos!)
const LAYFLAT_TAPER_LEN = 0.72; // Wide, silky ~7° natural curve so all 10 thick rigid PVC boards keep full 1.27cm stack thickness without any V-trench or kink!

/**
 * Creates a rigid album sheet board anchored at x = 0 extending to x = +pageW,
 * with extra segments concentrated in the inner spine transition zone [0, taperZoneLen]
 * and proportionally remapped UVs so photos stay 100% undistorted.
 */
function createRigidAlbumSheet(
  materials: THREE.Material[],
  pageW: number,
  thickness: number,
  pageD: number,
  segX: number,
  taperZoneLen: number
): RigidAlbumSheet {
  const geo = new THREE.BoxGeometry(pageW, thickness, pageD, segX, 1, 1);
  geo.translate(pageW * 0.5, 0, 0);

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const normAttr = geo.attributes.normal as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const vertCount = posAttr.count;

  // Remap X coordinates so 65% of segments give a silky-smooth curve in [0, taperZoneLen]
  const hingeSegs = Math.max(6, Math.round(segX * 0.65));
  const flatSegs = Math.max(2, segX - hingeSegs);
  const remapX = (origX: number): number => {
    const t = THREE.MathUtils.clamp(origX / pageW, 0, 1);
    const idx = t * segX;
    if (idx <= hingeSegs) {
      return (idx / hingeSegs) * taperZoneLen;
    }
    return taperZoneLen + ((idx - hingeSegs) / flatSegs) * (pageW - taperZoneLen);
  };

  const restX = new Float32Array(vertCount);
  const restY = new Float32Array(vertCount);
  const restZ = new Float32Array(vertCount);

  for (let v = 0; v < vertCount; v++) {
    const newX = remapX(posAttr.getX(v));
    posAttr.setX(v, newX);
    restX[v] = newX;
    restY[v] = posAttr.getY(v);
    restZ[v] = posAttr.getZ(v);

    // Keep top (+Y) and bottom (-Y) page face UVs 100% linear with physical X
    if (Math.abs(normAttr.getY(v)) > 0.5) {
      uvAttr.setX(v, newX / pageW);
    }
  }
  posAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;

  const mesh = new THREE.Mesh(geo, materials);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  return {
    mesh,
    geo,
    restX,
    restY,
    restZ,
    vertCount,
    pageWidth: pageW,
  };
}

/**
 * Positions an album sheet with its binding edge (d = 0) permanently pinned at (ax, yAnchor).
 * Inside [0, taperLen], the sheet smoothly lifts by `liftDelta` using an ease-out quadratic curve
 * so every sheet preserves its full physical stack thickness across the open album while joining
 * cleanly at the center spine crease.
 */
function positionRigidAlbumSheet(
  sheet: RigidAlbumSheet,
  ax: number,
  yAnchor: number,
  angle: number,
  midTurnFlex = 0,
  liftDelta = 0,
  taperLen = MAGNETIC_TAPER_LEN
) {
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const nx = -sinA;
  const ny = cosA;

  const pos = sheet.geo.attributes.position as THREE.BufferAttribute;
  const rX = sheet.restX;
  const rY = sheet.restY;
  const rZ = sheet.restZ;
  const pageW = sheet.pageWidth;

  const hasLift = Math.abs(liftDelta) > 1e-4;
  const hasFlex = Math.abs(midTurnFlex) > 1e-5;

  if (!hasLift && !hasFlex) {
    for (let v = 0; v < sheet.vertCount; v++) {
      const d = rX[v];
      const ry = rY[v];
      pos.setXYZ(
        v,
        ax + cosA * d + nx * ry,
        yAnchor + sinA * d + ny * ry,
        rZ[v]
      );
    }
  } else {
    const effTaperLen = hasLift
      ? taperLen > MAGNETIC_TAPER_LEN + 0.05
        ? taperLen // Lay-Flat: shared wide 7.2cm curve across all sheets guarantees strictly monotonic parallel stacking (ZERO overlap, FULL 1.27cm thickness!)
        : Math.min(taperLen, Math.max(0.035, Math.abs(liftDelta) * 3.8))
      : taperLen;

    for (let v = 0; v < sheet.vertCount; v++) {
      const d = rX[v];
      const ry = rY[v];

      let liftY = 0;
      let dLiftDd = 0;
      if (hasLift) {
        if (d < effTaperLen) {
          const u = d / effTaperLen;
          liftY = liftDelta * u * (2 - u);
          dLiftDd = (liftDelta * 2 * (1 - u)) / effTaperLen;
        } else {
          liftY = liftDelta;
        }
      }

      let bow = 0;
      let dBowDd = 0;
      if (hasFlex) {
        const f = d / pageW;
        bow = -midTurnFlex * f * f * pageW;
        dBowDd = -2 * midTurnFlex * f;
      }

      const bx = ax + cosA * d + nx * bow;
      const by = yAnchor + sinA * d + ny * bow + liftY;

      const tx = cosA + nx * dBowDd;
      const ty = sinA + ny * dBowDd + dLiftDd;
      const invLen = 1 / Math.sqrt(tx * tx + ty * ty);
      let lnx = -ty * invLen;
      let lny = tx * invLen;

      // Keep the d = 0 binding edge strictly aligned with (nx, ny) so left & right lay-flat pages join flush with 0.000mm gap or overlap
      if (hasLift && d < 0.02) {
        const seamBlend = d / 0.02;
        lnx = nx + (lnx - nx) * seamBlend;
        lny = ny + (lny - ny) * seamBlend;
      }

      pos.setXYZ(v, bx + lnx * ry, by + lny * ry, rZ[v]);
    }
  }

  pos.needsUpdate = true;
  sheet.geo.computeVertexNormals();
}

/**
 * Positions cover-mounted Lay-Flat end sheets (frontSheet / backSheet) with their inner crease (d = 0)
 * locked to Leaf 0 / Leaf 8 while guaranteeing zero intersection with the cover board or spine board
 * at every opening angle from 0° to 180°.
 */
function positionCoverMountedSheet(
  sheet: RigidAlbumSheet,
  ax: number,
  yAnchor: number,
  angle: number,
  coverOriginX: number,
  coverOriginY: number,
  coverDirAngle: number,
  isFrontCover: boolean,
  spineOriginX: number,
  spineOriginY: number,
  spineRz: number,
  spineW: number,
  minClearance: number
) {
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const nx = -sinA;
  const ny = cosA;

  // Cover board tangent & visible-side normal (points toward the glued photo sheet at ALL angles 0°..180°)
  const cTx = Math.cos(coverDirAngle);
  const cTy = Math.sin(coverDirAngle);
  const cNx = isFrontCover ? Math.sin(coverDirAngle) : -Math.sin(coverDirAngle);
  const cNy = isFrontCover ? -Math.cos(coverDirAngle) : Math.cos(coverDirAngle);

  // Spine board tangent (Hinge A -> Hinge B runs from 0 to -spineW) & visible-side (+Y local) normal
  const sTx = Math.cos(spineRz);
  const sTy = Math.sin(spineRz);
  const sNx = -Math.sin(spineRz);
  const sNy = Math.cos(spineRz);

  const pos = sheet.geo.attributes.position as THREE.BufferAttribute;
  const rX = sheet.restX;
  const rY = sheet.restY;
  const rZ = sheet.restZ;

  for (let v = 0; v < sheet.vertCount; v++) {
    const d = rX[v];
    const ry = rY[v];

    let bx = ax + cosA * d;
    let by = yAnchor + sinA * d;

    if (d > 1e-4) {
      // Smoothly ramp clearance away from d = 0 so the crease stays 100% flush with Leaf 0 / Leaf 8
      const rootBlend = THREE.MathUtils.smoothstep(d, 0.0, 0.06);

      // 1. Guarantee clearance above spine board inside surface
      const dxS = bx - spineOriginX;
      const dyS = by - spineOriginY;
      const alongSpine = dxS * sTx + dyS * sTy;
      if (alongSpine >= -spineW - 0.03 && alongSpine <= 0.03) {
        const distSpine = dxS * sNx + dyS * sNy;
        if (distSpine < minClearance) {
          const push = (minClearance - distSpine) * rootBlend;
          bx += sNx * push;
          by += sNy * push;
        }
      }

      // 2. Guarantee clearance above cover board inside surface (prevents endpaperMat from ever slicing through photos!)
      const dxC = bx - coverOriginX;
      const dyC = by - coverOriginY;
      const alongCover = dxC * cTx + dyC * cTy;
      if (alongCover > -0.025) {
        const coverBlend = THREE.MathUtils.smoothstep(alongCover, -0.025, 0.035) * rootBlend;
        const distCover = dxC * cNx + dyC * cNy;
        if (distCover < minClearance) {
          const push = (minClearance - distCover) * coverBlend;
          bx += cNx * push;
          by += cNy * push;
        }
      }
    }

    pos.setXYZ(v, bx + nx * ry, by + ny * ry, rZ[v]);
  }

  pos.needsUpdate = true;
  sheet.geo.computeVertexNormals();
}

export function createWeddingAlbumRig(
  initialConfig: AlbumConfig,
  maxAnisotropy: number,
  initialImages: HTMLImageElement[] = []
): AlbumRig {
  const albumType = initialConfig.albumType;
  const spec = ALBUM_TYPES[albumType];
  const isMagnetic = albumType === 'magnetic-30x30';

  // Physical dimensions & realistic board stack geometry per album edition
  const ALBUM_W = spec.albumW; // 3.0 (30x30cm square) or 3.4 (34x25cm landscape)
  const ALBUM_D = spec.albumD; // 3.0 or 2.5
  const BOARD_T = 0.036; // 3.6mm leather-wrapped hardcover board
  const LEAF_COUNT = spec.leafCount; // 25 double-sided magnetic leaves (50 pages) OR 9 flush-mount leaves (20 pages)
  const MOUNTED_COVER_BOARDS = isMagnetic ? 0 : 2; // Flush-mount has frontSheet & backSheet; Magnetic has endpapers
  const BOARD_COUNT = LEAF_COUNT + MOUNTED_COVER_BOARDS; // 25 for magnetic, 11 for flush-mount
  const SHEET_T = isMagnetic ? 0.0056 : 0.0115; // 0.56mm magnetic sheet (1.4cm 50-hal block) OR 1.15mm rigid flush-mount PVC board (1.27cm 10-sheet block!)
  const BLOCK_T = BOARD_COUNT * SHEET_T; // 0.140 (50-page magnetic) OR 0.1265 (20-page flush-mount)
  const SPINE_W = BLOCK_T + BOARD_T; // 0.176 OR 0.1625 exact Hinge-A to Hinge-B width
  const SPINE_OVERHANG = isMagnetic ? 0.06 : 0.05;
  const PAGE_W = ALBUM_W - SPINE_OVERHANG; // 2.94 OR 3.35
  const PAGE_D = ALBUM_D - 0.1; // 2.90 OR 2.40
  const TAPER_ZONE_LEN = isMagnetic ? MAGNETIC_TAPER_LEN : LAYFLAT_TAPER_LEN;
  const SHEET_SEG_X = isMagnetic ? 16 : 20; // Silky-smooth spine transition segments + dead-flat photo area
  const MAX_PROG = spec.maxPageProgress; // 26 for magnetic, 10 for flush-mount

  const root = new THREE.Group();
  root.name = isMagnetic ? 'MagneticAlbum30x30Root' : 'WeddingAlbumRoot';

  const disposableGeometries: THREE.BufferGeometry[] = [];
  const disposableMaterials: THREE.Material[] = [];
  const pageTextures: THREE.CanvasTexture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposableGeometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };

  let frontTextures: CoverTextureSet = createFrontCoverTextures(initialConfig, maxAnisotropy);
  let plainLeather: LeatherPlainTextureSet = createPlainLeatherTextures(
    initialConfig.coverThemeId,
    maxAnisotropy
  );
  const edgeTextures = isMagnetic
    ? createMagneticEdgeTexture(maxAnisotropy)
    : createFlushMountEdgeTexture(maxAnisotropy);

  const initialTheme =
    COVER_THEMES.find((t) => t.id === initialConfig.coverThemeId) ?? COVER_THEMES[0];
  const initialCorner =
    CORNER_FINISHES.find((c) => c.id === initialConfig.cornerFinish) ?? CORNER_FINISHES[0];
  const initialFoil =
    FOIL_FINISHES.find((f) => f.id === initialConfig.foilFinish) ?? FOIL_FINISHES[0];

  // --- PBR MATERIALS (CALIBRATED STUDIO REALISM) ---
  const frontTopMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: frontTextures.albedoMap,
      normalMap: frontTextures.normalMap,
      normalScale: new THREE.Vector2(1.45, 1.45),
      roughnessMap: frontTextures.roughnessMap,
      metalnessMap: frontTextures.metalnessMap,
      roughness: 1.0,
      metalness: 1.0,
      clearcoat: 0.0,
      sheen: 0.24,
      sheenRoughness: 0.72,
      sheenColor: new THREE.Color(0xf4eee4),
      envMapIntensity: 0.92,
    })
  );

  const plainLeatherMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: plainLeather.albedoMap,
      normalMap: plainLeather.normalMap,
      normalScale: new THREE.Vector2(1.3, 1.3),
      roughnessMap: plainLeather.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      clearcoat: 0.0,
      sheen: 0.2,
      sheenRoughness: 0.76,
      sheenColor: new THREE.Color(0xefe9df),
      envMapIntensity: 0.65,
    })
  );

  const endpaperMat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial = trackMat(
    isMagnetic
      ? new THREE.MeshBasicMaterial({
          color: new THREE.Color('#131211'),
          toneMapped: false,
          fog: false,
        })
      : new THREE.MeshStandardMaterial({
          color: new THREE.Color(initialTheme.endpaperHex),
          roughness: 0.9,
          metalness: 0.0,
          envMapIntensity: 0.38,
        })
  );

  const cornerMetalMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(initialCorner.metalHex),
      metalness: 0.94,
      roughness: initialCorner.roughness,
      anisotropy: 0.65,
      clearcoat: 0.25,
      clearcoatRoughness: 0.22,
      envMapIntensity: 1.15,
    })
  );

  const pageEdgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: edgeTextures.map,
      bumpMap: edgeTextures.bumpMap,
      bumpScale: isMagnetic ? 0.005 : 0.008,
      roughness: isMagnetic ? 0.56 : 0.72,
      metalness: 0.04,
      envMapIntensity: 0.35,
    })
  );

  const innerSeamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: isMagnetic ? 0x131211 : 0xeae6df,
      roughness: 0.76,
      metalness: 0.0,
      visible: isMagnetic, // Hide vertical seam end-cap on Lay-Flat so zero dark seam pixels ever bleed through the panoramic center join
    })
  );

  // --- PAGE MATERIALS (100% PURE TRUE-COLOR sRGB, ZERO 3D LIGHT TINT / ZERO ACES OVEREXPOSURE FILTER!) ---
  const pageMats: THREE.MeshBasicMaterial[] = [];

  if (isMagnetic) {
    // 50 Individual Luxury Black Magnetic Collage Pages (Hal 1..50) — exact original photo color, zero filter!
    for (let p = 1; p <= spec.totalPages; p++) {
      const isBackFace = p % 2 === 0; // Even pages (2, 4, ..., 50) sit on -Y face and read upright when flipped left
      const tex = createMagneticCollagePageTexture(
        p,
        isBackFace,
        initialConfig.coupleNames,
        maxAnisotropy,
        initialImages,
        initialConfig.collageStyle,
        initialConfig.collageSeed
      );
      pageTextures.push(tex);
      pageMats.push(
        trackMat(
          new THREE.MeshBasicMaterial({
            map: tex,
            color: 0xffffff,
            toneMapped: false,
            fog: false,
          })
        )
      );
    }
  } else {
    // 10 Seamless Panoramic "Album Sambung" Spreads (= 20 Halaman) — exact original photo color, zero filter!
    for (let s = 0; s < TOTAL_SHEETS; s++) {
      const pair = createPanoramicSpreadTextures(
        s,
        initialConfig.coupleNames,
        initialFoil.primaryHex,
        maxAnisotropy,
        initialImages,
        initialConfig.collageStyle,
        initialConfig.collageSeed
      );
      pageTextures.push(pair.leftTex, pair.rightTex);
      pageMats.push(
        trackMat(
          new THREE.MeshBasicMaterial({
            map: pair.leftTex,
            color: 0xffffff,
            toneMapped: false,
            fog: false,
          })
        ),
        trackMat(
          new THREE.MeshBasicMaterial({
            map: pair.rightTex,
            color: 0xffffff,
            toneMapped: false,
            fog: false,
          })
        )
      );
    }
  }

  // --- REAL 3-PIECE ARTICULATED HOLLOW-BACK HARDCOVER CASE ---
  const bookBody = new THREE.Group();
  root.add(bookBody);

  const cornerArmLength = isMagnetic ? 0.22 : 0.21;
  const cornerGeo = trackGeo(createCornerProtectorGeometry(cornerArmLength, BOARD_T));

  const createCornerCap = (isBottomEdge: boolean, yCenter: number, xEdge: number) => {
    const cap = new THREE.Mesh(cornerGeo, cornerMetalMat);
    cap.castShadow = true;
    cap.receiveShadow = true;
    if (isBottomEdge) {
      cap.position.set(xEdge, yCenter, ALBUM_D * 0.5);
      cap.rotation.y = 0;
    } else {
      cap.position.set(xEdge, yCenter, -ALBUM_D * 0.5);
      cap.rotation.y = Math.PI / 2;
    }
    return cap;
  };

  // 1. BACK COVER BOARD (pivoted at Hinge A — outer-right edge rests on table y = 0)
  const backCoverPivot = new THREE.Group();
  bookBody.add(backCoverPivot);

  const backCoverGeo = trackGeo(new THREE.BoxGeometry(ALBUM_W, BOARD_T, ALBUM_D));
  const backCoverMesh = new THREE.Mesh(backCoverGeo, [
    plainLeatherMat,
    plainLeatherMat,
    endpaperMat,
    plainLeatherMat,
    plainLeatherMat,
    plainLeatherMat,
  ]);
  backCoverMesh.position.set(ALBUM_W * 0.5, 0, 0);
  backCoverMesh.castShadow = true;
  backCoverMesh.receiveShadow = true;
  backCoverPivot.add(backCoverMesh);

  backCoverPivot.add(createCornerCap(false, 0, ALBUM_W));
  backCoverPivot.add(createCornerCap(true, 0, ALBUM_W));

  // 2. CONTINUOUS LEATHER SPINE BOARD (Hinge A -> Hinge B, exact constant width SPINE_W!)
  const spinePivot = new THREE.Group();
  bookBody.add(spinePivot);

  const spineBoardGeo = trackGeo(new THREE.BoxGeometry(SPINE_W, BOARD_T, ALBUM_D));
  const spineBoardMesh = new THREE.Mesh(spineBoardGeo, [
    plainLeatherMat,
    plainLeatherMat,
    endpaperMat,
    plainLeatherMat,
    plainLeatherMat,
    plainLeatherMat,
  ]);
  spineBoardMesh.position.set(-SPINE_W * 0.5, 0, 0);
  spineBoardMesh.castShadow = true;
  spineBoardMesh.receiveShadow = true;
  spinePivot.add(spineBoardMesh);

  const hingeCylGeo = trackGeo(
    new THREE.CylinderGeometry(BOARD_T * 0.5, BOARD_T * 0.5, ALBUM_D, 16)
  );
  hingeCylGeo.rotateX(Math.PI / 2);
  const hingeAMesh = new THREE.Mesh(hingeCylGeo, plainLeatherMat);
  hingeAMesh.castShadow = true;
  hingeAMesh.receiveShadow = true;
  spinePivot.add(hingeAMesh);

  const hingeBMesh = new THREE.Mesh(hingeCylGeo, plainLeatherMat);
  hingeBMesh.position.set(-SPINE_W, 0, 0);
  hingeBMesh.castShadow = true;
  hingeBMesh.receiveShadow = true;
  spinePivot.add(hingeBMesh);

  // 3. FRONT COVER BOARD (child of spinePivot at Hinge B — outer-left edge rests on table y = 0)
  const frontCoverPivot = new THREE.Group();
  frontCoverPivot.position.set(-SPINE_W, 0, 0);
  spinePivot.add(frontCoverPivot);

  const frontCoverGeo = trackGeo(new THREE.BoxGeometry(ALBUM_W, BOARD_T, ALBUM_D));
  const frontCoverMesh = new THREE.Mesh(frontCoverGeo, [
    plainLeatherMat,
    plainLeatherMat,
    frontTopMat, // +Y pebble-grain leather + foil cover (faces UP when closed)
    endpaperMat, // -Y inside front cover liner (faces UP when open)
    plainLeatherMat,
    plainLeatherMat,
  ]);
  frontCoverMesh.position.set(-ALBUM_W * 0.5, 0, 0);
  frontCoverMesh.rotation.z = Math.PI;
  frontCoverMesh.castShadow = true;
  frontCoverMesh.receiveShadow = true;
  frontCoverPivot.add(frontCoverMesh);

  frontCoverMesh.add(createCornerCap(false, 0, ALBUM_W * 0.5));
  frontCoverMesh.add(createCornerCap(true, 0, ALBUM_W * 0.5));

  // --- PAGE BLOCK ---
  const pageBlockGroup = new THREE.Group();
  bookBody.add(pageBlockGroup);

  let backSheet: RigidAlbumSheet | null = null;
  let frontSheet: RigidAlbumSheet | null = null;
  const leaves: RigidAlbumSheet[] = [];

  if (isMagnetic) {
    // 25 Double-Sided Rigid Magnetic Leaves (Leaf i: +Y = Hal 2i+1, -Y = Hal 2i+2 -> 50 Pages total!)
    for (let i = 0; i < LEAF_COUNT; i++) {
      const topMat = pageMats[i * 2]; // Odd page (1, 3, ..., 49)
      const bottomMat = pageMats[i * 2 + 1]; // Even page (2, 4, ..., 50)
      const leaf = createRigidAlbumSheet(
        [pageEdgeMat, innerSeamMat, topMat, bottomMat, pageEdgeMat, pageEdgeMat],
        PAGE_W,
        SHEET_T * 0.94,
        PAGE_D,
        SHEET_SEG_X,
        TAPER_ZONE_LEN
      );
      trackGeo(leaf.geo);
      pageBlockGroup.add(leaf.mesh);
      leaves.push(leaf);
    }
  } else {
    // Flush-Mount: Back Mounted Sheet + 9 Rigid Turning Leaves + Front Mounted Sheet (= 10 Spreads / 20 Pages)
    backSheet = createRigidAlbumSheet(
      [
        pageEdgeMat,
        innerSeamMat,
        pageMats[TOTAL_SHEETS * 2 - 1],
        endpaperMat,
        pageEdgeMat,
        pageEdgeMat,
      ],
      PAGE_W,
      SHEET_T * 0.96,
      PAGE_D,
      SHEET_SEG_X,
      TAPER_ZONE_LEN
    );
    trackGeo(backSheet.geo);
    pageBlockGroup.add(backSheet.mesh);

    for (let i = 0; i < LEAF_COUNT; i++) {
      const topMat = pageMats[1 + i * 2];
      const bottomMat = pageMats[2 + i * 2];
      const leaf = createRigidAlbumSheet(
        [pageEdgeMat, innerSeamMat, topMat, bottomMat, pageEdgeMat, pageEdgeMat],
        PAGE_W,
        SHEET_T * 0.96,
        PAGE_D,
        SHEET_SEG_X,
        TAPER_ZONE_LEN
      );
      trackGeo(leaf.geo);
      pageBlockGroup.add(leaf.mesh);
      leaves.push(leaf);
    }

    frontSheet = createRigidAlbumSheet(
      [
        pageEdgeMat,
        innerSeamMat,
        endpaperMat,
        pageMats[0],
        pageEdgeMat,
        pageEdgeMat,
      ],
      PAGE_W,
      SHEET_T * 0.96,
      PAGE_D,
      SHEET_SEG_X,
      TAPER_ZONE_LEN
    );
    trackGeo(frontSheet.geo);
    pageBlockGroup.add(frontSheet.mesh);
  }

  const tTurns = new Float32Array(LEAF_COUNT);
  let lastCoverKey = -1;
  let lastPageKey = -1;

  // --- GROUNDED FLAT-HARDCOVER KINEMATICS (ZERO SPINE NOTCH, ZERO FLOATING COVER) ---
  const setPose = (coverOpenRaw: number, pageProgressRaw: number) => {
    const coverOpen = THREE.MathUtils.clamp(coverOpenRaw, 0, 1);
    const pageProgress = THREE.MathUtils.clamp(pageProgressRaw, 0, MAX_PROG);

    const cKey = Math.round(coverOpen * 10000);
    const pKey = Math.round(pageProgress * 10000);
    if (cKey === lastCoverKey && pKey === lastPageKey) return;
    lastCoverKey = cKey;
    lastPageKey = pKey;

    // 1. Natural opening & closing cadence: cover lifts first, spine lays flat cleanly before cover finishes flattening
    const coverEff = THREE.MathUtils.clamp(coverOpen / 0.98, 0, 1);
    const frontOpen = easeInOutCubic(coverEff);
    const spineOpen = easeInOutCubic(Math.max(0, (coverEff - 0.16) / 0.62));
    const pageGate = THREE.MathUtils.smoothstep(coverEff, 0.78, 0.98);

    // Dead-zone (0.05) keeps Spread 10/10 & Hal 50/50 100% flat before back cover begins closing,
    // and spineBackClose follows AFTER backSwing so the spine board NEVER pokes up through the center spread!
    const backClose =
      THREE.MathUtils.clamp((pageProgress - LEAF_COUNT - 0.05) / 0.95, 0, 1) * pageGate;
    const backSwing = easeInOutCubic(backClose);
    const spineBackClose = easeInOutCubic(Math.max(0, (backClose - 0.36) / 0.64));

    // 2. 3-PIECE HARDCOVER CASE LINKAGE:
    //    When open (spineOpen = 1, spineBackClose = 0), Back Cover + Spine + Front Cover ALL rest 100% flat on y = 0!
    //    Zero floating ramp, zero hollow triangle under cover, zero center "cuil" notch!
    const spineRzMid = THREE.MathUtils.lerp(-Math.PI * 0.5, 0, spineOpen);
    const xBBase = -SPINE_W * Math.cos(spineRzMid);
    const yBBase = BOARD_T * 0.5 - SPINE_W * Math.sin(spineRzMid);
    const spineRz = THREE.MathUtils.lerp(spineRzMid, Math.PI * 0.5, spineBackClose);

    const xA = xBBase + SPINE_W * Math.cos(spineRz);
    const yA = yBBase + SPINE_W * Math.sin(spineRz);

    const backDirAngle = backSwing * Math.PI;
    backCoverPivot.position.set(xA, yA, 0);
    backCoverPivot.rotation.z = backDirAngle;

    spinePivot.position.set(xA, yA, 0);
    spinePivot.rotation.z = spineRz;

    const frontDirAngle = frontOpen * Math.PI;
    const frontWorldRz = frontDirAngle - Math.PI;
    frontCoverPivot.rotation.z = frontWorldRz - spineRz;

    // Keep the album smoothly centered on screen across closed front, wide open, and closed back
    bookBody.position.x =
      THREE.MathUtils.lerp(-ALBUM_W * 0.5, SPINE_W * 0.5, spineOpen) +
      THREE.MathUtils.lerp(0, SPINE_W * 0.5 + ALBUM_W * 0.5, spineBackClose);

    // 3. Spine reference coordinates
    const closedEdgeX = BOARD_T * 0.5 + 0.004;
    const xMid = -SPINE_W * 0.5;

    // 4. ALL RIGID TURNING LEAVES (25 double-sided magnetic sheets OR 9 flush-mount leaves):
    //    - Magnetic 30x30: distributed in true bookbinding order across the black spine with pinned-root taper.
    //    - Lay-Flat 34x25: 100% coplanar flat panoramic spread at exact xMid & baseSpineRoot (0.000mm gap, 0.000mm step!).
    const openFlatFactor = spineOpen * (1 - spineBackClose);
    const bottomReserve = isMagnetic ? 0 : 1; // Flush-mount reserves 1 board thickness for frontSheet/backSheet
    const spineMargin = (SPINE_W - BLOCK_T) * 0.5;
    const baseSpineRoot = BOARD_T + 0.5 * SHEET_T;
    const clampedPageProg = Math.min(pageProgress, LEAF_COUNT) * pageGate;

    let leaf0Ax = xMid;
    let leaf0Y = baseSpineRoot;
    let leafLastAx = xMid;
    let leafLastY = baseSpineRoot;

    for (let i = 0; i < LEAF_COUNT; i++) {
      // Gentle resting dead-zone around integer spreads so Lay-Flat pages lock 100% flat without accidental hairline lift
      const rawTurn = isMagnetic
        ? Math.max(0, pageProgress - i) * pageGate
        : ((pageProgress - i) * pageGate - 0.03) / 0.94;
      const tTurn = easeInOutCubic(THREE.MathUtils.clamp(rawTurn, 0, 1));
      tTurns[i] = tTurn;

      const xOpen = isMagnetic
        ? -SPINE_W + spineMargin + (i + 0.5) * SHEET_T
        : xMid; // Exact zero-gap center seam for Flush-Mount Lay-Flat (Album Sambung)
      const axLeaf =
        THREE.MathUtils.lerp(closedEdgeX, xOpen, spineOpen) +
        THREE.MathUtils.lerp(0, -SPINE_W - closedEdgeX - xOpen, spineBackClose);

      const yR = BOARD_T + (bottomReserve + (LEAF_COUNT - 1 - i) + 0.5) * SHEET_T;
      const yL = BOARD_T + (bottomReserve + i + 0.5) * SHEET_T;

      const angle = tTurn * Math.PI;
      const cosA = Math.cos(angle);
      const sinFlip = Math.sin(angle);

      let yLeafRoot = baseSpineRoot;
      if (!isMagnetic) {
        // Active left & right pages meet at exact baseSpineRoot (0.000mm vertical step at xMid);
        // buried PVC sheets sit 0.0004 below per depth level at xMid and expand cleanly to FULL 1.15mm/sheet stack thickness!
        const depthRight = Math.max(0, i - clampedPageProg);
        const depthLeft = Math.max(0, clampedPageProg - 1 - i);
        const depthBelowTop = Math.max(depthRight, depthLeft);
        yLeafRoot = baseSpineRoot - depthBelowTop * 0.0004;
      }

      const dropR = yR - yLeafRoot;
      const dropL = yL - yLeafRoot;
      const wR = Math.max(0, cosA);
      const wL = Math.max(0, -cosA);
      const liftDelta = (dropR * wR + dropL * wL) * openFlatFactor;

      // Binding root (d = 0) stays 100% pinned to the spine whenever open; expands smoothly to full stacked height when cover closes.
      const yStackFlat = THREE.MathUtils.lerp(yR, yL, tTurn);
      const yAnchor = THREE.MathUtils.lerp(yStackFlat, yLeafRoot, openFlatFactor);
      const flexAmount = Math.pow(sinFlip, 1.5) * (isMagnetic ? 0.018 : 0.014);

      if (i === 0) {
        leaf0Ax = axLeaf;
        leaf0Y = yAnchor;
      }
      if (i === LEAF_COUNT - 1) {
        leafLastAx = axLeaf;
        leafLastY = yAnchor;
      }

      positionRigidAlbumSheet(
        leaves[i],
        axLeaf,
        yAnchor,
        angle,
        flexAmount,
        liftDelta,
        TAPER_ZONE_LEN
      );

      // Subtle physical shading ONLY while a leaf is standing upright mid-turn; 100% pure #FFFFFF when flat!
      const turnShade = 1.0 - sinFlip * 0.14;
      const topIdx = isMagnetic ? i * 2 : 1 + i * 2;
      const botIdx = isMagnetic ? i * 2 + 1 : 2 + i * 2;
      pageMats[topIdx]?.color.setScalar(turnShade);
      pageMats[botIdx]?.color.setScalar(turnShade);
    }

    // 5. Flush-mount cover-mounted sheets (Spread 1/10 frontSheet + Spread 10/10 backSheet):
    //    Inner crease (d = 0) stays 100% permanently pinned to Leaf 0 / Leaf 8 with 0.000mm gap across 0°..180°!
    if (backSheet && frontSheet) {
      const coverInset = BOARD_T * 0.5 + 0.5 * SHEET_T;
      const clampedProg = Math.min(pageProgress, LEAF_COUNT);
      const frontBuriedDrop =
        0.0004 * THREE.MathUtils.smoothstep(clampedProg, 0.7, 1.0) * openFlatFactor;
      const backBuriedDrop =
        0.0004 *
        (1 - THREE.MathUtils.smoothstep(clampedProg, LEAF_COUNT - 1.0, LEAF_COUNT - 0.7)) *
        openFlatFactor;

      // Back mounted sheet (right half of Spread 10/10): pinned at Leaf 8's exact crease -> aimed at Back Cover's outer tip
      const bStartX = leafLastAx;
      const bStartY = leafLastY + SHEET_T * backSwing - backBuriedDrop;
      const bTipAlong = PAGE_W + THREE.MathUtils.lerp(xMid, closedEdgeX, backSwing);
      const bEndX = xA - Math.sin(backDirAngle) * coverInset + Math.cos(backDirAngle) * bTipAlong;
      const bEndY = yA + Math.cos(backDirAngle) * coverInset + Math.sin(backDirAngle) * bTipAlong;
      const backSheetAngle =
        backSwing <= 1e-4
          ? 0
          : backSwing >= 1 - 1e-4
            ? Math.PI
            : Math.atan2(bEndY - bStartY, bEndX - bStartX);

      const backClearance = coverInset + 0.0012 * (1 - backSwing * 0.5);
      positionCoverMountedSheet(
        backSheet,
        bStartX,
        bStartY,
        backSheetAngle,
        xA,
        yA,
        backDirAngle,
        false,
        xA,
        yA,
        spineRz,
        SPINE_W,
        backClearance
      );

      // Front mounted sheet (left half of Spread 1/10): pinned at Leaf 0's exact crease -> aimed at Front Cover's outer tip
      const xB = xA - SPINE_W * Math.cos(spineRz);
      const yB = yA - SPINE_W * Math.sin(spineRz);
      const fStartX = leaf0Ax;
      const fStartY =
        leaf0Y + SHEET_T * (1 - frontOpen) - SHEET_T * spineBackClose - frontBuriedDrop;
      const fTipOffset = THREE.MathUtils.lerp(
        closedEdgeX,
        -SPINE_W * 0.5,
        frontOpen * (1 - spineBackClose)
      );
      const fTipAlong = PAGE_W + fTipOffset;
      const fEndX = xB + Math.sin(frontDirAngle) * coverInset + Math.cos(frontDirAngle) * fTipAlong;
      const fEndY = yB - Math.cos(frontDirAngle) * coverInset + Math.sin(frontDirAngle) * fTipAlong;
      const frontSheetAngle =
        frontOpen <= 1e-4
          ? 0
          : frontOpen >= 1 - 1e-4
            ? Math.PI
            : Math.atan2(fEndY - fStartY, fEndX - fStartX);

      const frontClearance = coverInset + 0.0012 * THREE.MathUtils.smoothstep(frontOpen, 0.15, 0.45);
      positionCoverMountedSheet(
        frontSheet,
        fStartX,
        fStartY,
        frontSheetAngle,
        xB,
        yB,
        frontDirAngle,
        true,
        xA,
        yA,
        spineRz,
        SPINE_W,
        frontClearance
      );
    }
  };

  // --- DYNAMIC CONFIG UPDATER ---
  const updateConfig = (nextConfig: AlbumConfig, loadedImages: HTMLImageElement[]) => {
    const theme =
      COVER_THEMES.find((t) => t.id === nextConfig.coverThemeId) ?? COVER_THEMES[0];
    const foil =
      FOIL_FINISHES.find((f) => f.id === nextConfig.foilFinish) ?? FOIL_FINISHES[0];
    const corner =
      CORNER_FINISHES.find((c) => c.id === nextConfig.cornerFinish) ?? CORNER_FINISHES[0];

    const nextFront = createFrontCoverTextures(
      { ...nextConfig, albumType },
      maxAnisotropy
    );
    frontTopMat.map = nextFront.albedoMap;
    frontTopMat.normalMap = nextFront.normalMap;
    frontTopMat.roughnessMap = nextFront.roughnessMap;
    frontTopMat.metalnessMap = nextFront.metalnessMap;
    frontTopMat.needsUpdate = true;
    frontTextures.dispose();
    frontTextures = nextFront;

    const nextPlain = createPlainLeatherTextures(nextConfig.coverThemeId, maxAnisotropy);
    plainLeatherMat.map = nextPlain.albedoMap;
    plainLeatherMat.normalMap = nextPlain.normalMap;
    plainLeatherMat.roughnessMap = nextPlain.roughnessMap;
    plainLeatherMat.needsUpdate = true;
    plainLeather.dispose();
    plainLeather = nextPlain;

    endpaperMat.color.set(isMagnetic ? '#131211' : theme.endpaperHex);
    cornerMetalMat.color.set(corner.metalHex);
    cornerMetalMat.roughness = corner.roughness;

    if (isMagnetic) {
      for (let p = 1; p <= spec.totalPages; p++) {
        const idx = p - 1;
        const nextTex = createMagneticCollagePageTexture(
          p,
          p % 2 === 0,
          nextConfig.coupleNames,
          maxAnisotropy,
          loadedImages,
          nextConfig.collageStyle,
          nextConfig.collageSeed
        );
        const oldTex = pageTextures[idx];
        pageTextures[idx] = nextTex;
        pageMats[idx].map = nextTex;
        pageMats[idx].needsUpdate = true;
        oldTex?.dispose();
      }
    } else {
      for (let s = 0; s < TOTAL_SHEETS; s++) {
        const pair = createPanoramicSpreadTextures(
          s,
          nextConfig.coupleNames,
          foil.primaryHex,
          maxAnisotropy,
          loadedImages,
          nextConfig.collageStyle,
          nextConfig.collageSeed
        );
        const oldLeft = pageTextures[s * 2];
        const oldRight = pageTextures[s * 2 + 1];
        pageTextures[s * 2] = pair.leftTex;
        pageTextures[s * 2 + 1] = pair.rightTex;

        pageMats[s * 2].map = pair.leftTex;
        pageMats[s * 2].needsUpdate = true;
        pageMats[s * 2 + 1].map = pair.rightTex;
        pageMats[s * 2 + 1].needsUpdate = true;

        oldLeft?.dispose();
        oldRight?.dispose();
      }
    }
  };

  const dispose = () => {
    frontTextures.dispose();
    plainLeather.dispose();
    edgeTextures.dispose();
    pageTextures.forEach((t) => t.dispose());
    disposableGeometries.forEach((g) => g.dispose());
    disposableMaterials.forEach((m) => m.dispose());
  };

  setPose(0, 0);

  return {
    root,
    albumType,
    maxPageProgress: MAX_PROG,
    setPose,
    updateConfig,
    dispose,
  };
}
