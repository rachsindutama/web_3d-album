import * as THREE from 'three';
import {
  AlbumConfig,
  CORNER_FINISHES,
  COVER_THEMES,
  FOIL_FINISHES,
} from '../types';
import {
  CoverTextureSet,
  LeatherPlainTextureSet,
  createFlushMountEdgeTexture,
  createFrontCoverTextures,
  createPanoramicSpreadTextures,
  createPlainLeatherTextures,
} from './albumTextures';

export const TOTAL_SHEETS = 10; // 10 sheets = 20 pages (halaman)
export const MAX_PAGE_PROGRESS = TOTAL_SHEETS; // 0..9 flips all 10 spreads (20 pages); 9..10 closes the Back Cover completely

export interface AlbumRig {
  root: THREE.Group;
  /**
   * Smoothly sets the physical pose of the 10-sheet (20-page) true lay-flat flush-mount album.
   * @param coverOpen 0 (closed front) to 1 (180-degree dead-flat flush-mount lay-flat spread)
   * @param pageProgress 0 to 10 (0..9 turns all 9 rigid leaves across 10 spreads / 20 pages; 9..10 closes Back Cover)
   */
  setPose: (coverOpen: number, pageProgress: number) => void;
  updateConfig: (config: AlbumConfig, loadedImages: HTMLImageElement[]) => void;
  dispose: () => void;
}

// Physical dimensions matching the exact proportion of the reference flush-mount album (~1.36 : 1, thickness ~1:20)
const ALBUM_W = 3.4;
const ALBUM_D = 2.5;
const BOARD_T = 0.036; // 3.6mm leather-wrapped hardcover board
const LEAF_COUNT = TOTAL_SHEETS - 1; // 9 rigid flush-mount turning leaves
const BOARD_COUNT = LEAF_COUNT + 2; // 11 rigid PVC-core boards: 1 front sheet + 9 leaves + 1 back sheet = 10 spreads (20 pages)
const SHEET_T = 0.009; // 0.9mm authentic black-PVC-core flush-mount board
const BLOCK_T = BOARD_COUNT * SHEET_T; // 0.099 (~10mm sleek 10-sheet block)
const SPINE_W = BLOCK_T + BOARD_T; // 0.135 exact constant Hinge-A to Hinge-B spine board width
const SPINE_OVERHANG = 0.05;
const PAGE_W = ALBUM_W - SPINE_OVERHANG; // 3.35
const PAGE_D = ALBUM_D - SPINE_OVERHANG * 2; // 2.40

// Uniform subdivision for crisp rigid boards with ultra-subtle inertial micro-flex only mid-turn
const SHEET_SEG_X = 16;

interface RigidFlushSheet {
  mesh: THREE.Mesh;
  geo: THREE.BoxGeometry;
  restX: Float32Array;
  restY: Float32Array;
  restZ: Float32Array;
  vertCount: number;
}

/**
 * Builds a precision flush-fitting stamped metallic corner protector
 * matching the sleek silver corner caps on the reference album photo.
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

/**
 * Creates a rigid flush-mount PVC-core board anchored at x = 0 extending to x = +PAGE_W.
 */
function createRigidFlushSheet(
  materials: THREE.Material[],
  thickness: number
): RigidFlushSheet {
  const geo = new THREE.BoxGeometry(PAGE_W, thickness, PAGE_D, SHEET_SEG_X, 1, 1);
  geo.translate(PAGE_W * 0.5, 0, 0);

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const vertCount = posAttr.count;
  const restX = new Float32Array(vertCount);
  const restY = new Float32Array(vertCount);
  const restZ = new Float32Array(vertCount);

  for (let v = 0; v < vertCount; v++) {
    restX[v] = posAttr.getX(v);
    restY[v] = posAttr.getY(v);
    restZ[v] = posAttr.getZ(v);
  }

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
  };
}

/**
 * Positions a dead-flat rigid flush-mount PVC board from anchor (ax, ay) at world angle `angle`.
 * When `midTurnFlex` is 0 (all resting spreads), the board is 100.000% mathematically flat —
 * ZERO paperback gutter curve, ZERO lipatan, ZERO distortion!
 */
function positionRigidFlushSheet(
  sheet: RigidFlushSheet,
  ax: number,
  ay: number,
  angle: number,
  midTurnFlex = 0
) {
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const nx = -sinA;
  const ny = cosA;

  const pos = sheet.geo.attributes.position as THREE.BufferAttribute;
  const rX = sheet.restX;
  const rY = sheet.restY;
  const rZ = sheet.restZ;

  if (Math.abs(midTurnFlex) < 1e-5) {
    for (let v = 0; v < sheet.vertCount; v++) {
      const d = rX[v];
      const ry = rY[v];
      pos.setXYZ(
        v,
        ax + cosA * d + nx * ry,
        ay + sinA * d + ny * ry,
        rZ[v]
      );
    }
  } else {
    // Ultra-subtle inertial micro-bow only while a heavy rigid PVC board sweeps through mid-air
    for (let v = 0; v < sheet.vertCount; v++) {
      const d = rX[v];
      const s = d / PAGE_W;
      const bow = -midTurnFlex * s * s * PAGE_W;
      const localAngle = angle + midTurnFlex * s * 1.4;
      const lnx = -Math.sin(localAngle);
      const lny = Math.cos(localAngle);
      const ry = rY[v];
      pos.setXYZ(
        v,
        ax + cosA * d + nx * bow + lnx * ry,
        ay + sinA * d + ny * bow + lny * ry,
        rZ[v]
      );
    }
  }

  pos.needsUpdate = true;
  sheet.geo.computeVertexNormals();
}

export function createWeddingAlbumRig(
  initialConfig: AlbumConfig,
  maxAnisotropy: number
): AlbumRig {
  const root = new THREE.Group();
  root.name = 'WeddingAlbumRoot';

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
  const edgeTextures = createFlushMountEdgeTexture(maxAnisotropy);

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

  const endpaperMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(initialTheme.endpaperHex),
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.4,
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
      bumpScale: 0.008,
      roughness: 0.72,
      metalness: 0.04,
      envMapIntensity: 0.35,
    })
  );

  const innerSeamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd8d2c8,
      roughness: 0.72,
      metalness: 0.0,
    })
  );

  // 10 Seamless Panoramic "Album Sambung" Spread Materials (= 20 Halaman)
  const pageMats: THREE.MeshStandardMaterial[] = [];
  for (let s = 0; s < TOTAL_SHEETS; s++) {
    const pair = createPanoramicSpreadTextures(
      s,
      initialConfig.coupleNames,
      initialFoil.primaryHex,
      maxAnisotropy,
      []
    );
    pageTextures.push(pair.leftTex, pair.rightTex);
    pageMats.push(
      trackMat(
        new THREE.MeshStandardMaterial({
          map: pair.leftTex,
          roughness: 0.64,
          metalness: 0.0,
          envMapIntensity: 0.35,
        })
      ),
      trackMat(
        new THREE.MeshStandardMaterial({
          map: pair.rightTex,
          roughness: 0.64,
          metalness: 0.0,
          envMapIntensity: 0.35,
        })
      )
    );
  }

  // --- REAL 3-PIECE ARTICULATED HOLLOW-BACK FLUSH-MOUNT HARDCOVER CASE ---
  const bookBody = new THREE.Group();
  root.add(bookBody);

  const cornerArmLength = 0.21;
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

  // 1. BACK COVER BOARD (pivoted at Hinge A — outer-right edge ALWAYS rests on table y = 0!)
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

  // Smooth rounded leather hinge cylinders along Hinge A (0) and Hinge B (-SPINE_W)
  const hingeCylGeo = trackGeo(new THREE.CylinderGeometry(BOARD_T * 0.5, BOARD_T * 0.5, ALBUM_D, 16));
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

  // 3. FRONT COVER BOARD (child of spinePivot at Hinge B — outer-left edge ALWAYS rests on table y = 0!)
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

  // --- 10-SHEET (20-PAGE) TRUE LAY-FLAT RIGID PVC-CORE FLUSH-MOUNT PAGE BLOCK ---
  const pageBlockGroup = new THREE.Group();
  bookBody.add(pageBlockGroup);

  // Back Mounted Sheet (idx = 10 -> Sheet 10 Right = Halaman 20 -> pageMats[19])
  const backSheet = createRigidFlushSheet(
    [
      pageEdgeMat,
      innerSeamMat,
      pageMats[TOTAL_SHEETS * 2 - 1],
      endpaperMat,
      pageEdgeMat,
      pageEdgeMat,
    ],
    SHEET_T * 0.96
  );
  trackGeo(backSheet.geo);
  pageBlockGroup.add(backSheet.mesh);

  // 9 Rigid Flush-Mount Turning Leaves (idx = 1..9, separating Sheet 1 .. Sheet 10)
  const leaves: RigidFlushSheet[] = [];
  for (let i = 0; i < LEAF_COUNT; i++) {
    const topMat = pageMats[1 + i * 2];
    const bottomMat = pageMats[2 + i * 2];
    const leaf = createRigidFlushSheet(
      [
        pageEdgeMat,
        innerSeamMat,
        topMat,
        bottomMat,
        pageEdgeMat,
        pageEdgeMat,
      ],
      SHEET_T * 0.96
    );
    trackGeo(leaf.geo);
    pageBlockGroup.add(leaf.mesh);
    leaves.push(leaf);
  }

  // Front Mounted Sheet (idx = 0 -> Sheet 1 Left = Halaman 1 -> pageMats[0] on -Y)
  const frontSheet = createRigidFlushSheet(
    [
      pageEdgeMat,
      innerSeamMat,
      endpaperMat,
      pageMats[0],
      pageEdgeMat,
      pageEdgeMat,
    ],
    SHEET_T * 0.96
  );
  trackGeo(frontSheet.geo);
  pageBlockGroup.add(frontSheet.mesh);

  const tTurns = new Float32Array(LEAF_COUNT);
  let lastCoverKey = -1;
  let lastPageKey = -1;

  // --- TRUE LAY-FLAT FLUSH-MOUNT KINEMATICS (FRONT CLOSED -> 10 SHEETS / 20 PAGES -> BACK CLOSED) ---
  const setPose = (coverOpenRaw: number, pageProgressRaw: number) => {
    const coverOpen = THREE.MathUtils.clamp(coverOpenRaw, 0, 1);
    const pageProgress = THREE.MathUtils.clamp(pageProgressRaw, 0, MAX_PAGE_PROGRESS);

    const cKey = Math.round(coverOpen * 10000);
    const pKey = Math.round(pageProgress * 10000);
    if (cKey === lastCoverKey && pKey === lastPageKey) return;
    lastCoverKey = cKey;
    lastPageKey = pKey;

    // 1. Clean single easing: 50% coverOpen ≈ 90° open
    const frontOpen = easeInOutCubic(coverOpen);
    const spineOpen = easeInOutCubic(Math.max(0, (coverOpen - 0.14) / 0.86));
    const pageGate = THREE.MathUtils.smoothstep(coverOpen, 0.78, 0.98);

    // Back-cover closing phase (pageProgress 9 -> 10) mirrors opening the front cover
    const backClose = THREE.MathUtils.clamp(pageProgress - LEAF_COUNT, 0, 1) * pageGate;
    const backSwing = easeInOutCubic(backClose);
    const spineBackClose = easeInOutCubic(Math.min(1, backClose / 0.86));

    // 2. Count exact rigid boards on Left vs Right stacks (always sums to 11 boards = 10 spreads / 20 pages)
    let turnedCount = 0;
    for (let i = 0; i < LEAF_COUNT; i++) {
      const t = easeInOutCubic(THREE.MathUtils.clamp(Math.max(0, pageProgress - i) * pageGate, 0, 1));
      tTurns[i] = t;
      turnedCount += t;
    }

    const leftBoards = 1 + turnedCount; // 1..10
    const rightBoards = BOARD_COUNT - leftBoards; // 10..1

    const hLeft = BOARD_T + leftBoards * SHEET_T;
    const hRight = BOARD_T + rightBoards * SHEET_T;
    const ySeam = Math.max(hLeft, hRight); // Top coplanar panoramic spread elevation at x = seamX

    // Thicker side sits 100% flat on table (0°); thinner side rests its outer edge on table y = 0 (<= 1.3° gentle slope)
    const liftL = Math.max(0, ySeam - hLeft) * spineOpen;
    const liftR = Math.max(0, ySeam - hRight) * spineOpen;
    const dyEst = liftL - liftR;
    const dxEst = Math.sqrt(Math.max(0.0001, SPINE_W * SPINE_W - dyEst * dyEst));
    const biasMid = THREE.MathUtils.smoothstep(leftBoards, 4.5, 6.5);

    const aAlong = biasMid * dxEst;
    const bAlong = (1 - biasMid) * dxEst;

    const tiltL = Math.asin(THREE.MathUtils.clamp(liftL / (ALBUM_W + bAlong), 0, 0.25));
    const tiltR = Math.asin(THREE.MathUtils.clamp(liftR / (ALBUM_W + aAlong), 0, 0.25));
    const cosL = Math.cos(tiltL);
    const sinL = Math.sin(tiltL);
    const cosR = Math.cos(tiltR);
    const sinR = Math.sin(tiltR);

    // Active center crease glides cleanly from closed front (+0.022) -> open (0) -> closed back (-0.022)
    const closedEdgeX = BOARD_T * 0.5 + 0.004;
    const seamX = (1 - spineOpen) * closedEdgeX - spineBackClose * closedEdgeX;

    // 3. EXACT 3-PIECE HARDCOVER CASE LINKAGE (ZERO DISCONNECTION, CONSTANT SPINE_W!)
    const dBack = hRight - BOARD_T * 0.5;
    const xAOpen = (aAlong * cosR - dBack * sinR) * spineOpen;
    const yAOpen = ySeam - aAlong * sinR - dBack * cosR;

    const dFront = hLeft - BOARD_T * 0.5;
    const yBOpen = ySeam - bAlong * sinL - dFront * cosL;
    const dyOpen = THREE.MathUtils.clamp(yBOpen - yAOpen, -SPINE_W * 0.96, SPINE_W * 0.96);
    const dxOpen = Math.sqrt(Math.max(0.0001, SPINE_W * SPINE_W - dyOpen * dyOpen));
    const spineRzOpen = Math.atan2(-dyOpen, dxOpen);
    const spineRzMid = THREE.MathUtils.lerp(-Math.PI * 0.5, spineRzOpen, spineOpen);

    // When closing Back Cover (pageProgress 9..10), Hinge B stays grounded while Spine pivots cleanly up to +90°
    const xBBase = xAOpen - SPINE_W * Math.cos(spineRzMid);
    const yBBase = yAOpen - SPINE_W * Math.sin(spineRzMid);
    const spineRz = THREE.MathUtils.lerp(spineRzMid, Math.PI * 0.5, spineBackClose);

    const xA = xBBase + SPINE_W * Math.cos(spineRz);
    const yA = yBBase + SPINE_W * Math.sin(spineRz);

    // Position Back Cover at Hinge A (open -tiltR -> swings smoothly to 180° closed on top of stack!)
    const backDirAngle = THREE.MathUtils.lerp(-tiltR, Math.PI, backSwing);
    backCoverPivot.position.set(xA, yA, 0);
    backCoverPivot.rotation.z = backDirAngle;

    // Position Continuous Leather Spine Board from Hinge A to Hinge B
    spinePivot.position.set(xA, yA, 0);
    spinePivot.rotation.z = spineRz;

    // Position Front Cover at Hinge B (stays locked flat on table while Back Cover closes!)
    const frontDirAngle = frontOpen * (Math.PI + tiltL);
    const frontWorldRz = frontDirAngle - Math.PI;
    frontCoverPivot.rotation.z = frontWorldRz - spineRz;

    // Center the album horizontally whether closed front, open wide, or closed back!
    bookBody.position.x =
      THREE.MathUtils.lerp(-ALBUM_W * 0.5, 0, spineOpen) +
      THREE.MathUtils.lerp(0, ALBUM_W * 0.5, spineBackClose);

    // 4. BACK SHEET (idx = 10, Halaman 20): 100% rigid flat board glued flush to inside of Back Cover from open to closed!
    const coverInset = BOARD_T * 0.5 + 0.5 * SHEET_T;
    const bDirX = Math.cos(backDirAngle);
    const bDirY = Math.sin(backDirAngle);
    const bInX = -Math.sin(backDirAngle);
    const bInY = Math.cos(backDirAngle);
    const bBaseX = xA + bInX * coverInset;
    const bBaseY = yA + bInY * coverInset;
    const backDepth = (rightBoards - 0.5) * SHEET_T;
    const bTargetOpenX = seamX + sinR * backDepth;
    const bTargetOpenY = ySeam - cosR * backDepth;
    const bAlongOpen = (bTargetOpenX - bBaseX) * cosR + (bTargetOpenY - bBaseY) * -sinR;
    const bAlongOffset = THREE.MathUtils.lerp(
      closedEdgeX,
      bAlongOpen,
      Math.pow(1 - backSwing, 1.55)
    );
    positionRigidFlushSheet(
      backSheet,
      bBaseX + bDirX * bAlongOffset,
      bBaseY + bDirY * bAlongOffset,
      backDirAngle
    );

    // 5. FRONT SHEET (idx = 0, Halaman 1): 100% rigid flat board glued flush to inside of Front Cover from 0° to 180°!
    const xB = xA - SPINE_W * Math.cos(spineRz);
    const yB = yA - SPINE_W * Math.sin(spineRz);
    const dirX = Math.cos(frontDirAngle);
    const dirY = Math.sin(frontDirAngle);
    const inX = Math.sin(frontDirAngle);
    const inY = -Math.cos(frontDirAngle);

    const baseX = xB + inX * coverInset;
    const baseY = yB + inY * coverInset;
    const frontDepth = (leftBoards - 0.5) * SHEET_T;
    const targetOpenX = seamX - sinL * frontDepth;
    const targetOpenY = ySeam - cosL * frontDepth;
    const alongOpen = (targetOpenX - baseX) * -cosL + (targetOpenY - baseY) * -sinL;
    const alongOffset = THREE.MathUtils.lerp(closedEdgeX, alongOpen, Math.pow(frontOpen, 1.55));

    positionRigidFlushSheet(
      frontSheet,
      baseX + dirX * alongOffset,
      baseY + dirY * alongOffset,
      frontDirAngle
    );

    // 6. ALL 9 RIGID FLUSH-MOUNT TURNING LEAVES (idx = 1..9):
    //    100% dead-flat rigid PVC boards at rest — ZERO curved gutter lipatan, ZERO step, ZERO lifting!
    for (let i = 0; i < LEAF_COUNT; i++) {
      const tTurn = tTurns[i];
      const aboveR = Math.max(0, i - turnedCount);
      const aboveL = Math.max(0, turnedCount - (i + 1));
      const depthR = (aboveR + 0.5) * SHEET_T;
      const depthL = (aboveL + 0.5) * SHEET_T;

      const axR = seamX + sinR * depthR;
      const ayR = ySeam - cosR * depthR;
      const axL = seamX - sinL * depthL;
      const ayL = ySeam - cosL * depthL;

      const sinFlip = Math.sin(tTurn * Math.PI);
      const ax = THREE.MathUtils.lerp(axR, axL, tTurn);
      const ay = THREE.MathUtils.lerp(ayR, ayL, tTurn) + sinFlip * (0.5 * SHEET_T);
      const angle = THREE.MathUtils.lerp(-tiltR, Math.PI + tiltL, tTurn);

      positionRigidFlushSheet(leaves[i], ax, ay, angle, sinFlip * 0.025);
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

    const nextFront = createFrontCoverTextures(nextConfig, maxAnisotropy);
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

    endpaperMat.color.set(theme.endpaperHex);
    cornerMetalMat.color.set(corner.metalHex);
    cornerMetalMat.roughness = corner.roughness;

    // Regenerate all 10 seamless panoramic "Album Sambung" spreads (20 halaman)
    for (let s = 0; s < TOTAL_SHEETS; s++) {
      const pair = createPanoramicSpreadTextures(
        s,
        nextConfig.coupleNames,
        foil.primaryHex,
        maxAnisotropy,
        loadedImages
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
    setPose,
    updateConfig,
    dispose,
  };
}
