import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  ALBUM_TYPES,
  AlbumConfig,
  AlbumTypeId,
  AnimationMode,
  AspectRatioMode,
  PromoOverlayConfig,
  StudioThemeId,
} from '../types';
import {
  AlbumRig,
  createWeddingAlbumRig,
} from './albumModel';
import {
  createAlbumContactShadowTexture,
  createDappledFoliageGoboTexture,
  createTableTextures,
} from './albumTextures';

export interface AlbumStageHandle {
  captureSnapshot: (aspect: '16:9' | '9:16' | 'free') => string | null;
  startRecording: (aspect: '16:9' | '9:16') => boolean;
  stopRecording: () => void;
  resetCamera: () => void;
  seekTimeline: (progress: number) => void;
}

interface AlbumStageProps {
  albumConfig: AlbumConfig;
  studioTheme: StudioThemeId;
  animationMode: AnimationMode;
  aspectRatio: AspectRatioMode;
  isPlaying: boolean;
  playbackSpeed: number;
  manualCoverOpen: number;
  manualPageProgress: number;
  promoOverlay: PromoOverlayConfig;
  onTimelineTick: (progress: number, phaseLabel: string) => void;
  onUserOrbitStart: () => void;
  onRecordingFinished: (blobUrl: string, aspect: '16:9' | '9:16') => void;
}

const CINEMATIC_CYCLE_SECONDS = 24;

// Reusable scratch vectors outside animation loop (zero GC churn)
const _targetCamPos = new THREE.Vector3();
const _targetLookAt = new THREE.Vector3();

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function formatAlbumSpreadLabel(
  albumType: AlbumTypeId,
  coverOpen: number,
  pageProgress: number
): string {
  const spec = ALBUM_TYPES[albumType];
  if (coverOpen <= 0.5) return 'Sampul Depan Tertutup';
  if (pageProgress >= spec.maxPageProgress - 0.12) return 'Sampul Belakang Tertutup';
  if (pageProgress > spec.leafCount + 0.05) return 'Menutup Sampul Belakang';

  if (albumType === 'magnetic-30x30') {
    const turned = Math.min(spec.leafCount, Math.floor(pageProgress + 0.35));
    if (turned <= 0) return 'Hal 1 / 50 · Kolase 5 Foto 4R';
    if (turned >= spec.leafCount) return 'Hal 50 / 50 · Kolase 5 Foto 4R';
    return `Hal ${turned * 2}–${turned * 2 + 1} / 50 · 5 Foto 4R`;
  }

  const sheetNum = Math.min(10, Math.floor(pageProgress + 0.15) + 1);
  return `Sheet ${sheetNum}/10 · Hal ${sheetNum * 2 - 1}–${sheetNum * 2}`;
}

/**
 * Computes scripted camera position, lookAt target, album cover open amount,
 * page turning progress, and phase label for either Magnetic 30x30 (50 pages) or Flush-Mount (20 pages).
 */
function evaluateChoreography(
  albumType: AlbumTypeId,
  mode: AnimationMode,
  t: number,
  isPortraitFrame: boolean,
  manualCoverOpen: number,
  manualPageProgress: number,
  outCamPos: THREE.Vector3,
  outLookAt: THREE.Vector3
): { coverOpen: number; pageProgress: number; phaseLabel: string } {
  const spec = ALBUM_TYPES[albumType];
  const isMagnetic = albumType === 'magnetic-30x30';
  const distScale = (isPortraitFrame ? 1.48 : 1.0) * (isMagnetic ? 1.05 : 1.0);

  if (mode === 'orbit') {
    const angle = t * Math.PI * 2 - Math.PI * 0.12;
    const radius = 4.4 * distScale;
    outCamPos.set(
      Math.sin(angle) * radius,
      3.9 + Math.sin(t * Math.PI * 2) * 0.45,
      Math.cos(angle) * radius
    );
    outLookAt.set(0, 0.16, 0);
    return {
      coverOpen: 0,
      pageProgress: 0,
      phaseLabel: 'Orbit 360° Kilau Foil',
    };
  }

  if (mode === 'foil-macro') {
    const sweep = Math.sin(t * Math.PI * 2);
    const radius = 2.9 * (isPortraitFrame ? 1.32 : 1.0);
    outCamPos.set(
      0.35 + sweep * 1.45,
      2.35 + Math.cos(t * Math.PI * 2) * 0.25,
      radius * 0.78
    );
    outLookAt.set(0.12, 0.2, 0.04);
    return {
      coverOpen: 0,
      pageProgress: 0,
      phaseLabel: 'Detail Emboss Foil & Kulit',
    };
  }

  if (mode === 'open') {
    const openSpreadScale = (isPortraitFrame ? 1.62 : 1.12) * (isMagnetic ? 1.06 : 1.0);
    outCamPos.set(
      0.1,
      5.5 * openSpreadScale,
      3.25 * openSpreadScale
    );
    outLookAt.set(0, 0.12, 0.04);
    const clampedPage = THREE.MathUtils.clamp(manualPageProgress, 0, spec.maxPageProgress);
    return {
      coverOpen: manualCoverOpen,
      pageProgress: clampedPage,
      phaseLabel: formatAlbumSpreadLabel(albumType, manualCoverOpen, clampedPage),
    };
  }

  // Full Cinematic Promotional Reel (mode === 'cinematic')
  // Phase 1 (0.00 - 0.18): Starts straight-on editorial flat-lay overhead (matching hero showcase) then sweeps gently to 3/4
  if (t < 0.18) {
    const u = smoothstep(0.0, 0.18, t);
    outCamPos.set(
      THREE.MathUtils.lerp(0, 1.35 * distScale, u),
      THREE.MathUtils.lerp(6.15 * distScale, 3.85, u),
      THREE.MathUtils.lerp(0.68 * distScale, 3.6 * distScale, u)
    );
    outLookAt.set(0, 0.16, 0);
    return {
      coverOpen: 0,
      pageProgress: 0,
      phaseLabel: isMagnetic
        ? 'Album Magnetic 30×30 · Tekstur Kulit'
        : 'Sorotan Sinar & Tekstur Kulit',
    };
  }

  // Phase 2 (0.18 - 0.29): Editorial close-up past gold foil, pebble leather & chrome silver corner
  if (t < 0.29) {
    const u = smoothstep(0.18, 0.29, t);
    const s = isPortraitFrame ? 1.38 : 1.0;
    outCamPos.set(
      THREE.MathUtils.lerp(1.4, 1.15, u) * s,
      THREE.MathUtils.lerp(3.85, 2.35, u),
      THREE.MathUtils.lerp(3.6, 2.45, u) * s
    );
    outLookAt.set(
      THREE.MathUtils.lerp(0.02, 0.42, u),
      THREE.MathUtils.lerp(0.16, 0.2, u),
      THREE.MathUtils.lerp(0.02, 0.2, u)
    );
    return { coverOpen: 0, pageProgress: 0, phaseLabel: 'Close-Up Foil & Sudut Logam' };
  }

  // Phase 3 (0.29 - 0.42): Pull back smoothly as 3-piece hardcover opens flat
  if (t < 0.42) {
    const u = smoothstep(0.29, 0.42, t);
    const openScale = (isPortraitFrame ? 1.58 : 1.08) * (isMagnetic ? 1.06 : 1.0);
    outCamPos.set(
      THREE.MathUtils.lerp(1.35 * (isPortraitFrame ? 1.38 : 1), -0.25, u),
      THREE.MathUtils.lerp(1.52, 5.45 * openScale, u),
      THREE.MathUtils.lerp(2.95 * (isPortraitFrame ? 1.38 : 1), 3.65 * openScale, u)
    );
    outLookAt.set(
      THREE.MathUtils.lerp(0.55, 0, u),
      THREE.MathUtils.lerp(0.24, 0.15, u),
      THREE.MathUtils.lerp(0.32, 0.05, u)
    );
    const coverOpen = smoothstep(0.31, 0.41, t);
    return { coverOpen, pageProgress: 0, phaseLabel: 'Membuka Sampul Hardcover' };
  }

  // Phase 4 (0.42 - 0.88): Sequential turning across ALL pages (50 Hal Magnetic OR 20 Hal Flush-Mount)
  if (t < 0.88) {
    const u = (t - 0.42) / 0.46;
    const openScale = (isPortraitFrame ? 1.58 : 1.08) * (isMagnetic ? 1.06 : 1.0);
    outCamPos.set(
      Math.sin(u * Math.PI * 1.4 - 0.35) * 1.15,
      (5.45 - Math.sin(u * Math.PI) * 0.45) * openScale,
      (3.65 - Math.sin(u * Math.PI) * 0.3) * openScale
    );
    outLookAt.set(0, 0.15, 0.04);

    const maxLeafTurn = spec.leafCount;
    let pageProgress: number;
    if (isMagnetic) {
      // Smooth continuous flip rhythm across all 25 magnetic double-sided leaves (50 halaman)
      const rawStep = u * (maxLeafTurn + 0.5);
      const leafIdx = Math.floor(rawStep);
      const frac = rawStep - leafIdx;
      const easedFrac = smoothstep(0.12, 0.9, frac);
      pageProgress = Math.min(maxLeafTurn, leafIdx + easedFrac);
    } else {
      const rawStep = u * (maxLeafTurn + 0.6);
      const leafIdx = Math.floor(rawStep);
      const frac = rawStep - leafIdx;
      const easedFrac = smoothstep(0.22, 0.88, frac);
      pageProgress = Math.min(maxLeafTurn, leafIdx + easedFrac);
    }

    return {
      coverOpen: 1,
      pageProgress,
      phaseLabel: formatAlbumSpreadLabel(albumType, 1, pageProgress),
    };
  }

  // Phase 5 (0.88 - 1.00): Close the Back Cover completely over the full page block
  const u = smoothstep(0.88, 1.0, t);
  const openScale = (isPortraitFrame ? 1.58 : 1.08) * (isMagnetic ? 1.06 : 1.0);
  const endAngle = -0.35;
  const endRadius = 4.2 * distScale;

  outCamPos.set(
    THREE.MathUtils.lerp(0.85, Math.sin(endAngle) * endRadius, u),
    THREE.MathUtils.lerp(5.3 * openScale, 4.5, u),
    THREE.MathUtils.lerp(3.55 * openScale, Math.cos(endAngle) * endRadius, u)
  );
  outLookAt.set(0.02 * u, 0.16, 0.02 * u);

  const closeBackU = smoothstep(0.88, 0.96, t);
  const pageProgress = spec.leafCount + closeBackU;

  return {
    coverOpen: 1,
    pageProgress,
    phaseLabel: closeBackU > 0.9 ? 'Sampul Belakang Tertutup' : 'Menutup Sampul Belakang',
  };
}

/**
 * Draws the center-cropped WebGL canvas plus optional promotional typography overlay
 * onto an offscreen export canvas (for 9:16 or 16:9 snapshot / WebM video recording).
 */
function compositePromoFrame(
  sourceCanvas: HTMLCanvasElement,
  targetCanvas: HTMLCanvasElement,
  promo: PromoOverlayConfig,
  aspect: '16:9' | '9:16'
) {
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;

  const tw = targetCanvas.width;
  const th = targetCanvas.height;
  const sw = sourceCanvas.width;
  const sh = sourceCanvas.height;

  const targetRatio = tw / th;
  const sourceRatio = sw / sh;

  let sx = 0,
    sy = 0,
    cropW = sw,
    cropH = sh;
  if (sourceRatio > targetRatio) {
    cropW = sh * targetRatio;
    sx = (sw - cropW) * 0.5;
  } else {
    cropH = sw / targetRatio;
    sy = (sh - cropH) * 0.5;
  }

  ctx.fillStyle = '#0B0A09';
  ctx.fillRect(0, 0, tw, th);
  ctx.drawImage(sourceCanvas, sx, sy, cropW, cropH, 0, 0, tw, th);

  if (!promo.enabled) return;

  // Measured editorial scrim at bottom for guaranteed legibility
  const scrimH = aspect === '9:16' ? th * 0.26 : th * 0.28;
  const scrim = ctx.createLinearGradient(0, th - scrimH, 0, th);
  scrim.addColorStop(0, 'rgba(11, 10, 9, 0)');
  scrim.addColorStop(0.55, 'rgba(11, 10, 9, 0.56)');
  scrim.addColorStop(1, 'rgba(11, 10, 9, 0.88)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, th - scrimH, tw, scrimH);

  ctx.save();
  ctx.textAlign = 'center';

  const padBottom = aspect === '9:16' ? 92 : 44;
  const titleSize = aspect === '9:16' ? 46 : 40;
  const tagSize = aspect === '9:16' ? 19 : 17;
  const ctaSize = aspect === '9:16' ? 16 : 15;

  if (promo.brandName.trim()) {
    ctx.fillStyle = '#F7F2E8';
    ctx.font = `500 ${titleSize}px "Cormorant Garamond", Georgia, serif`;
    ctx.fillText(promo.brandName.trim(), tw / 2, th - padBottom - 54);
  }

  if (promo.tagline.trim()) {
    ctx.fillStyle = 'rgba(235, 226, 210, 0.78)';
    ctx.font = `400 ${tagSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(promo.tagline.trim(), tw / 2, th - padBottom - 22);
  }

  if (promo.ctaText.trim()) {
    ctx.fillStyle = '#E5C158';
    ctx.font = `500 ${ctaSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.fillText(promo.ctaText.trim(), tw / 2, th - padBottom + 14);
  }

  ctx.restore();
}

export const AlbumStage = forwardRef<AlbumStageHandle, AlbumStageProps>(
  function AlbumStage(props, ref) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const [webglLost, setWebglLost] = useState(false);

    // Keep latest props accessible inside animation loop without re-mounting WebGL
    const propsRef = useRef(props);
    propsRef.current = props;

    // Scene internals kept in refs for imperative control & dynamic updates
    const rigRef = useRef<AlbumRig | null>(null);
    const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
    const sceneRef = useRef<THREE.Scene | null>(null);
    const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
    const controlsRef = useRef<OrbitControls | null>(null);
    const tableMeshRef = useRef<THREE.Mesh | null>(null);
    const tableTexDisposeRef = useRef<(() => void) | null>(null);
    const lightsRef = useRef<{
      sunGoboLight: THREE.SpotLight;
      rimLight: THREE.DirectionalLight;
      hemiLight: THREE.HemisphereLight;
      shimmerLight: THREE.PointLight;
      softbox: THREE.RectAreaLight | null;
      contactShadowMat: THREE.MeshBasicMaterial;
    } | null>(null);

    const timelineRef = useRef(0);
    const userControllingRef = useRef(false);
    const lastUiTickRef = useRef(0);
    const loadedCustomImagesRef = useRef<HTMLImageElement[]>([]);
    const poseRef = useRef({ coverOpen: 0, pageProg: 0 });

    // Recording refs
    const recorderRef = useRef<MediaRecorder | null>(null);
    const recordCanvasRef = useRef<HTMLCanvasElement | null>(null);
    const recordAspectRef = useRef<'16:9' | '9:16'>('9:16');
    const recordChunksRef = useRef<Blob[]>([]);

    // Rebuild 3D album rig cleanly when switching between Magnetic 30x30 (50 hal) and Lay-Flat 34x25 (20 hal)
    useEffect(() => {
      const scene = sceneRef.current;
      const renderer = rendererRef.current;
      const existing = rigRef.current;
      if (!scene || !renderer || !existing) return;
      if (existing.albumType === props.albumConfig.albumType) return;

      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      scene.remove(existing.root);
      existing.dispose();

      const nextRig = createWeddingAlbumRig(
        propsRef.current.albumConfig,
        maxAniso,
        loadedCustomImagesRef.current
      );
      const clampedPage = Math.min(poseRef.current.pageProg, nextRig.maxPageProgress);
      poseRef.current.pageProg = clampedPage;
      nextRig.setPose(poseRef.current.coverOpen, clampedPage);
      scene.add(nextRig.root);
      rigRef.current = nextRig;
    }, [props.albumConfig.albumType]);

    // Load user custom inner photos whenever URLs change
    useEffect(() => {
      let cancelled = false;
      const urls = props.albumConfig.customInnerPhotos;
      if (urls.length === 0) {
        loadedCustomImagesRef.current = [];
        rigRef.current?.updateConfig(props.albumConfig, []);
        return;
      }

      Promise.all(
        urls.map(
          (src) =>
            new Promise<HTMLImageElement | null>((resolve) => {
              const img = new Image();
              img.crossOrigin = 'anonymous';
              img.onload = () => resolve(img);
              img.onerror = () => resolve(null);
              img.src = src;
            })
        )
      ).then((imgs) => {
        if (cancelled) return;
        const valid = imgs.filter((i): i is HTMLImageElement => Boolean(i));
        loadedCustomImagesRef.current = valid;
        rigRef.current?.updateConfig(propsRef.current.albumConfig, valid);
      });

      return () => {
        cancelled = true;
      };
    }, [props.albumConfig.customInnerPhotos]);

    // Update 3D album cover & page textures when config changes
    useEffect(() => {
      rigRef.current?.updateConfig(props.albumConfig, loadedCustomImagesRef.current);
    }, [
      props.albumConfig.coupleNames,
      props.albumConfig.coverSubtitle,
      props.albumConfig.coverThemeId,
      props.albumConfig.foilFinish,
      props.albumConfig.cornerFinish,
      props.albumConfig.collageStyle,
      props.albumConfig.collageSeed,
    ]);

    // Update studio environment theme (Sunlit Oak Wood, Artisan Green Mat, Travertine Stone, Smoked Walnut)
    useEffect(() => {
      const scene = sceneRef.current;
      const renderer = rendererRef.current;
      const tableMesh = tableMeshRef.current;
      const lights = lightsRef.current;
      if (!scene || !renderer || !tableMesh || !lights) return;

      const theme = props.studioTheme;
      const maxAniso = renderer.capabilities.getMaxAnisotropy();

      tableTexDisposeRef.current?.();
      const nextTable = createTableTextures(theme, maxAniso);
      tableTexDisposeRef.current = nextTable.dispose;

      const tMat = tableMesh.material as THREE.MeshStandardMaterial;
      tMat.map = nextTable.map;
      tMat.roughnessMap = nextTable.roughnessMap;
      tMat.bumpMap = nextTable.bumpMap;

      if (theme === 'warm-wood') {
        // Sunlit Natural Honey Oak Tabletop + Dappled Afternoon Window Foliage
        scene.background = new THREE.Color(0x8c6948);
        scene.fog = new THREE.FogExp2(0x8c6948, 0.022);
        scene.environmentIntensity = 0.58;
        tMat.roughness = 0.86;
        tMat.metalness = 0.02;
        tMat.bumpScale = 0.015;

        lights.sunGoboLight.color.set(0xfff4e0);
        lights.sunGoboLight.intensity = 2.45;
        lights.sunGoboLight.position.set(4.2, 9.6, 3.0);

        lights.rimLight.color.set(0xffe6bf);
        lights.rimLight.intensity = 0.45;
        lights.rimLight.position.set(-4.6, 4.2, -4.0);

        lights.hemiLight.color.set(0xdbe7f5);
        lights.hemiLight.groundColor.set(0x7c5838);
        lights.hemiLight.intensity = 0.62;

        lights.shimmerLight.color.set(0xfff0d4);
        lights.shimmerLight.intensity = 0.55;
        if (lights.softbox) {
          lights.softbox.color.set(0xfff8ec);
          lights.softbox.intensity = 0.72;
        }
        lights.contactShadowMat.opacity = 0.76;
        renderer.toneMappingExposure = 0.96;
      } else if (theme === 'artisan-mat') {
        // Emerald-Sage Artisan Cutting Mat + Dappled Window Foliage Sunlight
        scene.background = new THREE.Color(0x2d6444);
        scene.fog = new THREE.FogExp2(0x2d6444, 0.022);
        scene.environmentIntensity = 0.54;
        tMat.roughness = 0.9;
        tMat.metalness = 0.0;
        tMat.bumpScale = 0.008;

        lights.sunGoboLight.color.set(0xfff8ea);
        lights.sunGoboLight.intensity = 2.65;
        lights.sunGoboLight.position.set(3.8, 9.8, 2.8);

        lights.rimLight.color.set(0xdff2e6);
        lights.rimLight.intensity = 0.42;
        lights.rimLight.position.set(-4.5, 4.0, -3.8);

        lights.hemiLight.color.set(0xd8e8f5);
        lights.hemiLight.groundColor.set(0x234c34);
        lights.hemiLight.intensity = 0.6;

        lights.shimmerLight.color.set(0xfff3d8);
        lights.shimmerLight.intensity = 0.55;
        if (lights.softbox) {
          lights.softbox.color.set(0xffffff);
          lights.softbox.intensity = 0.68;
        }
        lights.contactShadowMat.opacity = 0.82;
        renderer.toneMappingExposure = 0.95;
      } else if (theme === 'ivory-gallery') {
        // Sunlit Travertine Limestone Gallery Slab + Dappled Morning Light
        scene.background = new THREE.Color(0xc8c0b4);
        scene.fog = new THREE.FogExp2(0xc8c0b4, 0.022);
        scene.environmentIntensity = 0.52;
        tMat.roughness = 0.9;
        tMat.metalness = 0.0;
        tMat.bumpScale = 0.01;

        lights.sunGoboLight.color.set(0xfff6e8);
        lights.sunGoboLight.intensity = 2.25;
        lights.sunGoboLight.position.set(4.5, 9.5, 3.2);

        lights.rimLight.color.set(0xf5e8d4);
        lights.rimLight.intensity = 0.38;
        lights.rimLight.position.set(-4.4, 4.2, -3.8);

        lights.hemiLight.color.set(0xf0f4fa);
        lights.hemiLight.groundColor.set(0x9e9588);
        lights.hemiLight.intensity = 0.58;

        lights.shimmerLight.color.set(0xffe8c2);
        lights.shimmerLight.intensity = 0.45;
        if (lights.softbox) {
          lights.softbox.color.set(0xffffff);
          lights.softbox.intensity = 0.6;
        }
        lights.contactShadowMat.opacity = 0.68;
        renderer.toneMappingExposure = 0.92;
      } else {
        // Rich Smoked Walnut Editorial Tabletop + Warm Golden Window Shadow
        scene.background = new THREE.Color(0x261e18);
        scene.fog = new THREE.FogExp2(0x261e18, 0.028);
        scene.environmentIntensity = 0.48;
        tMat.roughness = 0.82;
        tMat.metalness = 0.03;
        tMat.bumpScale = 0.012;

        lights.sunGoboLight.color.set(0xffebd0);
        lights.sunGoboLight.intensity = 2.4;
        lights.sunGoboLight.position.set(4.6, 9.2, 3.4);

        lights.rimLight.color.set(0xe4b870);
        lights.rimLight.intensity = 0.72;
        lights.rimLight.position.set(-4.6, 3.4, -4.4);

        lights.hemiLight.color.set(0x9cb0c8);
        lights.hemiLight.groundColor.set(0x2c2017);
        lights.hemiLight.intensity = 0.44;

        lights.shimmerLight.color.set(0xffe1a6);
        lights.shimmerLight.intensity = 0.7;
        if (lights.softbox) {
          lights.softbox.color.set(0xfff4e2);
          lights.softbox.intensity = 0.8;
        }
        lights.contactShadowMat.opacity = 0.86;
        renderer.toneMappingExposure = 0.92;
      }

      tMat.needsUpdate = true;
    }, [props.studioTheme]);

    // Resume scripted choreography when user switches animation mode or hits play
    useEffect(() => {
      if (props.isPlaying) {
        userControllingRef.current = false;
      }
    }, [props.isPlaying, props.animationMode]);

    // Expose imperative capture, recording, and seek controls to parent
    useImperativeHandle(ref, () => ({
      captureSnapshot: (aspect) => {
        const renderer = rendererRef.current;
        const scene = sceneRef.current;
        const camera = cameraRef.current;
        if (!renderer || !scene || !camera) return null;

        // Render immediately before reading canvas buffer
        renderer.render(scene, camera);

        if (aspect === 'free') {
          return renderer.domElement.toDataURL('image/png');
        }

        const outCanvas = document.createElement('canvas');
        outCanvas.width = aspect === '9:16' ? 1080 : 1920;
        outCanvas.height = aspect === '9:16' ? 1920 : 1080;
        compositePromoFrame(
          renderer.domElement,
          outCanvas,
          propsRef.current.promoOverlay,
          aspect
        );
        return outCanvas.toDataURL('image/png');
      },

      startRecording: (aspect) => {
        const renderer = rendererRef.current;
        if (!renderer || typeof MediaRecorder === 'undefined') return false;

        try {
          const outCanvas = document.createElement('canvas');
          outCanvas.width = aspect === '9:16' ? 720 : 1280;
          outCanvas.height = aspect === '9:16' ? 1280 : 720;
          recordCanvasRef.current = outCanvas;
          recordAspectRef.current = aspect;
          recordChunksRef.current = [];

          const stream = outCanvas.captureStream(30);
          const mimeCandidates = [
            'video/webm;codecs=vp9',
            'video/webm;codecs=vp8',
            'video/webm',
          ];
          const chosenMime =
            mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

          const recorder = new MediaRecorder(
            stream,
            chosenMime
              ? { mimeType: chosenMime, videoBitsPerSecond: 6_000_000 }
              : { videoBitsPerSecond: 6_000_000 }
          );

          recorder.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) {
              recordChunksRef.current.push(ev.data);
            }
          };

          recorder.onstop = () => {
            const blob = new Blob(recordChunksRef.current, {
              type: chosenMime || 'video/webm',
            });
            const url = URL.createObjectURL(blob);
            recordCanvasRef.current = null;
            recorderRef.current = null;
            propsRef.current.onRecordingFinished(url, recordAspectRef.current);
          };

          recorder.start(200);
          recorderRef.current = recorder;
          return true;
        } catch (err) {
          console.error('[AlbumStage] Failed to start 3D recording:', err);
          return false;
        }
      },

      stopRecording: () => {
        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }
      },

      resetCamera: () => {
        userControllingRef.current = false;
        timelineRef.current = 0;
      },

      seekTimeline: (progress) => {
        timelineRef.current = THREE.MathUtils.clamp(progress, 0, 1);
      },
    }));

    // Main Three.js WebGL initialization (runs exactly once)
    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      // Software WebGL probe (per Three.js skill §2.1)
      const isSoftwareGl = (() => {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const width = container.clientWidth || window.innerWidth;
      const height = container.clientHeight || window.innerHeight;

      const renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: false,
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.86;
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height);
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      rendererRef.current = renderer;

      container.innerHTML = '';
      container.appendChild(renderer.domElement);

      const handleContextLost = (e: Event) => {
        e.preventDefault();
        setWebglLost(true);
      };
      const handleContextRestored = () => {
        setWebglLost(false);
      };
      renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

      // Scene & procedural studio IBL reflections (RoomEnvironment)
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x8c6948);
      scene.fog = new THREE.FogExp2(0x8c6948, 0.022);
      sceneRef.current = scene;

      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envRT = pmremGenerator.fromScene(roomEnv, 0.04);
      scene.environment = envRT.texture;
      scene.environmentIntensity = 0.58;
      roomEnv.dispose();
      pmremGenerator.dispose();

      // Perspective camera: crisp straight-on flat-lay overhead showcase matching default opening standard
      const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 100);
      camera.position.set(0, 6.15, 0.68);
      cameraRef.current = camera;

      // OrbitControls
      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = !isSoftwareGl;
      controls.dampingFactor = 0.06;
      controls.minDistance = 2.0;
      controls.maxDistance = 13.0;
      controls.maxPolarAngle = Math.PI * 0.485;
      controls.target.set(0, 0.16, 0);
      controls.update();
      controlsRef.current = controls;

      const onControlStart = () => {
        userControllingRef.current = true;
        propsRef.current.onUserOrbitStart();
      };
      controls.addEventListener('start', onControlStart);

      // --- FULL-BLEED PHOTOREALISTIC STUDIO TABLETOP & CRISP CONTACT AO SHADOW ---
      const maxAniso = renderer.capabilities.getMaxAnisotropy();
      const initialTableTex = createTableTextures(propsRef.current.studioTheme, maxAniso);
      tableTexDisposeRef.current = initialTableTex.dispose;

      const tableGeo = new THREE.PlaneGeometry(72, 72);
      tableGeo.rotateX(-Math.PI / 2);
      const tableMat = new THREE.MeshStandardMaterial({
        map: initialTableTex.map,
        roughnessMap: initialTableTex.roughnessMap,
        bumpMap: initialTableTex.bumpMap,
        bumpScale: 0.015,
        roughness: 0.86,
        metalness: 0.02,
      });
      const tableMesh = new THREE.Mesh(tableGeo, tableMat);
      tableMesh.position.y = 0;
      tableMesh.receiveShadow = true;
      scene.add(tableMesh);
      tableMeshRef.current = tableMesh;

      // Crisp rounded-rectangle contact ambient occlusion directly under the album footprint
      const shadowTex = createAlbumContactShadowTexture();
      const contactShadowGeo = new THREE.PlaneGeometry(4.65, 3.65);
      contactShadowGeo.rotateX(-Math.PI / 2);
      const contactShadowMat = new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.76,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      const contactShadowMesh = new THREE.Mesh(contactShadowGeo, contactShadowMat);
      contactShadowMesh.position.set(0.06, 0.002, 0.05);
      scene.add(contactShadowMesh);

      // --- PHOTOGRAPHIC WINDOW-SUNLIGHT GOBO & NATURAL STUDIO LIGHTING RIG ---
      const goboTex = createDappledFoliageGoboTexture();
      const sunGoboLight = new THREE.SpotLight(0xfff4e0, 2.45, 50, Math.PI * 0.36, 0.25, 0);
      sunGoboLight.position.set(4.2, 9.6, 3.0);
      sunGoboLight.target.position.set(0, 0, 0);
      sunGoboLight.map = goboTex;
      sunGoboLight.castShadow = !isSoftwareGl;
      sunGoboLight.shadow.mapSize.set(2048, 2048);
      sunGoboLight.shadow.camera.near = 2;
      sunGoboLight.shadow.camera.far = 26;
      sunGoboLight.shadow.focus = 0.72;
      sunGoboLight.shadow.bias = -0.0003;
      sunGoboLight.shadow.normalBias = 0.016;
      sunGoboLight.shadow.radius = 3.5;
      scene.add(sunGoboLight);
      scene.add(sunGoboLight.target);

      const rimLight = new THREE.DirectionalLight(0xffe6bf, 0.45);
      rimLight.position.set(-4.6, 4.2, -4.0);
      scene.add(rimLight);

      const hemiLight = new THREE.HemisphereLight(0xdbe7f5, 0x7c5838, 0.62);
      scene.add(hemiLight);

      // Subtle warm catchlight to reveal metallic foil bevels & leather pebble sheen
      const shimmerLight = new THREE.PointLight(0xfff0d4, 0.55, 14, 1.8);
      shimmerLight.position.set(1.8, 2.6, 1.8);
      scene.add(shimmerLight);

      let softbox: THREE.RectAreaLight | null = null;
      if (!isSoftwareGl) {
        RectAreaLightUniformsLib.init();
        softbox = new THREE.RectAreaLight(0xfff8ec, 0.72, 6.0, 3.8);
        softbox.position.set(1.4, 5.6, 2.2);
        softbox.lookAt(0, 0.15, 0);
        scene.add(softbox);
      }

      lightsRef.current = {
        sunGoboLight,
        rimLight,
        hemiLight,
        shimmerLight,
        softbox,
        contactShadowMat,
      };

      // --- COMPOSITE 3D WEDDING ALBUM MODEL ---
      const initialRig = createWeddingAlbumRig(
        propsRef.current.albumConfig,
        maxAniso,
        loadedCustomImagesRef.current
      );
      scene.add(initialRig.root);
      rigRef.current = initialRig;

      // Re-draw cover canvas once Google Fonts ("Great Vibes") finishes loading
      let mounted = true;
      document.fonts?.ready.then(() => {
        if (!mounted) return;
        rigRef.current?.updateConfig(propsRef.current.albumConfig, loadedCustomImagesRef.current);
      });

      // Pre-warm shaders on GPU devices
      if (!isSoftwareGl) {
        renderer.compile(scene, camera);
      }

      // --- RESIZE OBSERVER ---
      const handleResize = () => {
        if (!container) return;
        const w = container.clientWidth || window.innerWidth;
        const h = container.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      const resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(container);

      // --- RENDER LOOP (GPU rAF vs Software WebGL fence-synced pacing) ---
      let frameId = 0;
      let lastTime = performance.now();

      const afterDraw = (cb: () => void) => {
        const gl = renderer.getContext() as WebGL2RenderingContext;
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (!mounted) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      };

      const tick = () => {
        if (!mounted) return;
        const now = performance.now();
        const dt = Math.min(0.08, (now - lastTime) / 1000);
        lastTime = now;

        const p = propsRef.current;
        const activeType = p.albumConfig.albumType;
        const spec = ALBUM_TYPES[activeType];

        if (p.isPlaying && p.animationMode !== 'open') {
          const cycleSec =
            p.animationMode === 'cinematic'
              ? activeType === 'magnetic-30x30'
                ? 28
                : CINEMATIC_CYCLE_SECONDS
              : 14;
          timelineRef.current =
            (timelineRef.current + (dt * p.playbackSpeed) / cycleSec) % 1;
        }

        const isPortraitFrame = p.aspectRatio === '9:16';
        const choreo = evaluateChoreography(
          activeType,
          p.animationMode,
          timelineRef.current,
          isPortraitFrame,
          p.manualCoverOpen,
          p.manualPageProgress,
          _targetCamPos,
          _targetLookAt
        );

        // Smooth frame-rate independent damping for physical cover & page weight
        const dampLambda = isSoftwareGl ? 14 : 6.5;
        poseRef.current.coverOpen = THREE.MathUtils.damp(
          poseRef.current.coverOpen,
          choreo.coverOpen,
          dampLambda,
          dt
        );
        poseRef.current.pageProg = THREE.MathUtils.damp(
          poseRef.current.pageProg,
          choreo.pageProgress,
          dampLambda,
          dt
        );
        rigRef.current?.setPose(poseRef.current.coverOpen, poseRef.current.pageProg);

        // Expand crisp contact AO shadow footprint dynamically for 30x30 square OR 34x25 landscape!
        const backCloseFactor = THREE.MathUtils.clamp(
          poseRef.current.pageProg - spec.leafCount,
          0,
          1
        );
        const openFootprint = poseRef.current.coverOpen * (1 - backCloseFactor);
        const baseScaleX = spec.albumW / 3.4;
        const baseScaleZ = spec.albumD / 2.5;
        contactShadowMesh.scale.x = baseScaleX * (1 + openFootprint * 0.94);
        contactShadowMesh.scale.z = baseScaleZ;
        contactShadowMesh.position.x = THREE.MathUtils.lerp(0.06, 0.04, openFootprint);

        // Gentle organic window-breeze sway on dappled botanical sunlight gobo
        const breeze = now * 0.00035;
        sunGoboLight.target.position.set(
          Math.sin(breeze) * 0.18,
          0,
          Math.cos(breeze * 0.85) * 0.14
        );
        sunGoboLight.target.updateMatrixWorld();

        // Glide the warm specular catchlight gently so metallic foil reflects naturally
        const shimmerAngle = now * 0.00042;
        shimmerLight.position.set(
          Math.cos(shimmerAngle) * 3.1,
          2.65 + Math.sin(shimmerAngle * 1.2) * 0.28,
          Math.sin(shimmerAngle) * 2.2 + 0.8
        );

        // Smooth camera choreography unless user is actively orbiting
        if (!userControllingRef.current) {
          const camLambda = isSoftwareGl ? 12 : 4.2;
          camera.position.x = THREE.MathUtils.damp(camera.position.x, _targetCamPos.x, camLambda, dt);
          camera.position.y = THREE.MathUtils.damp(camera.position.y, _targetCamPos.y, camLambda, dt);
          camera.position.z = THREE.MathUtils.damp(camera.position.z, _targetCamPos.z, camLambda, dt);

          controls.target.x = THREE.MathUtils.damp(controls.target.x, _targetLookAt.x, camLambda, dt);
          controls.target.y = THREE.MathUtils.damp(controls.target.y, _targetLookAt.y, camLambda, dt);
          controls.target.z = THREE.MathUtils.damp(controls.target.z, _targetLookAt.z, camLambda, dt);
        }

        controls.update();
        renderer.render(scene, camera);

        // If actively recording 3D promotional video, composite current frame onto offscreen canvas
        if (recordCanvasRef.current && recorderRef.current?.state === 'recording') {
          compositePromoFrame(
            renderer.domElement,
            recordCanvasRef.current,
            p.promoOverlay,
            recordAspectRef.current
          );
        }

        // Throttle timeline UI callback (~12 Hz) to keep React silky smooth
        if (now - lastUiTickRef.current > 85) {
          lastUiTickRef.current = now;
          p.onTimelineTick(timelineRef.current, choreo.phaseLabel);
        }

        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      frameId = requestAnimationFrame(tick);

      return () => {
        mounted = false;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        resizeObserver.disconnect();
        controls.removeEventListener('start', onControlStart);
        controls.dispose();
        renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
        renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

        if (recorderRef.current && recorderRef.current.state !== 'inactive') {
          recorderRef.current.stop();
        }

        rigRef.current?.dispose();
        rigRef.current = null;
        tableTexDisposeRef.current?.();
        tableGeo.dispose();
        tableMat.dispose();
        contactShadowGeo.dispose();
        contactShadowMat.dispose();
        shadowTex.dispose();
        goboTex.dispose();
        envRT.dispose();
        renderer.dispose();
      };
    }, []);

    return (
      <div className="relative h-full w-full overflow-hidden bg-[#0B0A09]">
        {/* Isolated dedicated WebGL canvas container (zero sibling React DOM inside) */}
        <div ref={mountRef} className="h-full w-full cursor-grab active:cursor-grabbing" />

        {/* Graceful WebGL fallback if hardware context is lost */}
        {webglLost && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#0B0A09]/95 p-6 text-center">
            <p className="font-serif text-2xl text-[#F5F1EA]">Konteks 3D sedang dipulihkan</p>
            <p className="mt-2 max-w-md text-sm text-[#B8AEA0]">
              Peramban sementara menjeda akselerasi grafis WebGL. Muat ulang halaman jika tampilan tidak muncul kembali.
            </p>
          </div>
        )}
      </div>
    );
  }
);
