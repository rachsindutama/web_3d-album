import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Square, Video } from 'lucide-react';
import { AspectSafeFrame } from './components/AspectSafeFrame';
import { BottomControlDock } from './components/BottomControlDock';
import { VideoAiWorkspace } from './components/VideoAiWorkspace';
import { AlbumStage, AlbumStageHandle } from './three/AlbumStage';
import {
  AlbumConfig,
  AnimationMode,
  AspectRatioMode,
  DEFAULT_ALBUM_CONFIG,
  DEFAULT_PROMO_OVERLAY,
  PromoOverlayConfig,
  StudioThemeId,
  WorkspaceTab,
} from './types';

export default function App() {
  const stageRef = useRef<AlbumStageHandle | null>(null);

  const [activeWorkspace, setActiveWorkspace] = useState<WorkspaceTab>('studio-3d');
  const [albumConfig, setAlbumConfig] = useState<AlbumConfig>(DEFAULT_ALBUM_CONFIG);
  const [studioTheme, setStudioTheme] = useState<StudioThemeId>('warm-wood');
  const [animationMode, setAnimationMode] = useState<AnimationMode>('cinematic');
  const [aspectRatio, setAspectRatio] = useState<AspectRatioMode>('free');
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [timelineProgress, setTimelineProgress] = useState<number>(0);
  const [phaseLabel, setPhaseLabel] = useState<string>('Album Magnetic 30×30 · Tekstur Kulit');

  // Manual controls for 'open' inspection mode
  const [manualCoverOpen, setManualCoverOpen] = useState<number>(1);
  const [manualPageProgress, setManualPageProgress] = useState<number>(0);

  // Promotional overlay & HUD state
  const [promoOverlay, setPromoOverlay] = useState<PromoOverlayConfig>(DEFAULT_PROMO_OVERLAY);
  const [hudCollapsed, setHudCollapsed] = useState<boolean>(false);

  // 3D WebM Recording state
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [recordedVideoUrl, setRecordedVideoUrl] = useState<string | null>(null);
  const [recordedAspect, setRecordedAspect] = useState<'16:9' | '9:16'>('9:16');

  // Captured snapshot transferred to Video AI workspace
  const [capturedSnapshotUrl, setCapturedSnapshotUrl] = useState<string | null>(null);
  const [toastText, setToastText] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastText(msg);
  }, []);

  useEffect(() => {
    if (!toastText) return;
    const t = window.setTimeout(() => setToastText(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastText]);

  // Clean up recorded blob URL on unmount/replace
  useEffect(() => {
    return () => {
      if (recordedVideoUrl && recordedVideoUrl.startsWith('blob:')) {
        URL.revokeObjectURL(recordedVideoUrl);
      }
    };
  }, [recordedVideoUrl]);

  // Recording elapsed seconds ticker
  useEffect(() => {
    if (!isRecording) {
      setRecordingSeconds(0);
      return;
    }
    const id = window.setInterval(() => {
      setRecordingSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  // Keyboard shortcuts: 'H' toggles Cinema Mode, 'Space' toggles Play/Pause
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeWorkspace !== 'studio-3d') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        setHudCollapsed((prev) => !prev);
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeWorkspace]);

  const handleTimelineTick = useCallback((progress: number, label: string) => {
    setTimelineProgress(progress);
    setPhaseLabel(label);
  }, []);

  const handleUserOrbitStart = useCallback(() => {
    setIsPlaying(false);
  }, []);

  const handleChangeAnimationMode = useCallback((mode: AnimationMode) => {
    setAnimationMode(mode);
    if (mode === 'open') {
      setManualCoverOpen(1);
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
    }
  }, []);

  const handleSeekTimeline = useCallback((val: number) => {
    setTimelineProgress(val);
    stageRef.current?.seekTimeline(val);
  }, []);

  const handleResetCamera = useCallback(() => {
    stageRef.current?.resetCamera();
    setAnimationMode('cinematic');
    setIsPlaying(true);
  }, []);

  const handleStartRecording = useCallback(
    (targetAspect: '16:9' | '9:16') => {
      setAspectRatio(targetAspect);
      setRecordedAspect(targetAspect);
      setIsPlaying(true);
      const started = stageRef.current?.startRecording(targetAspect);
      if (started) {
        setIsRecording(true);
        showToast(`Merekam animasi 3D (${targetAspect})...`);
      } else {
        showToast('Peramban tidak mendukung perekaman video langsung.');
      }
    },
    [showToast]
  );

  const handleStopRecording = useCallback(() => {
    stageRef.current?.stopRecording();
    setIsRecording(false);
  }, []);

  const handleRecordingFinished = useCallback(
    (blobUrl: string, finishedAspect: '16:9' | '9:16') => {
      setRecordedVideoUrl((prev) => {
        if (prev && prev.startsWith('blob:')) URL.revokeObjectURL(prev);
        return blobUrl;
      });
      setRecordedAspect(finishedAspect);
      setIsRecording(false);
      showToast(`Rekaman 3D ${finishedAspect} siap diunduh di tab Rekam & Ekspor.`);
    },
    [showToast]
  );

  const handleDownloadSnapshot = useCallback(() => {
    const snap = stageRef.current?.captureSnapshot(aspectRatio);
    if (!snap) return;
    const link = document.createElement('a');
    link.href = snap;
    link.download = `album-3d-${albumConfig.coupleNames.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'screenshot'}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Screenshot album berhasil disimpan (.png).');
  }, [aspectRatio, albumConfig.coupleNames, showToast]);

  const handleSendSnapshotToAi = useCallback(() => {
    const targetSnapAspect = aspectRatio === '9:16' ? '9:16' : '16:9';
    const snap = stageRef.current?.captureSnapshot(targetSnapAspect);
    if (snap) {
      setCapturedSnapshotUrl(snap);
      setActiveWorkspace('video-ai');
      showToast('Bingkai 3D dikirim ke studio Video AI.');
    }
  }, [aspectRatio, showToast]);

  const handleTopPrimaryAction = () => {
    if (activeWorkspace === 'studio-3d') {
      if (isRecording) {
        handleStopRecording();
      } else {
        const recRatio = aspectRatio === '16:9' ? '16:9' : '9:16';
        handleStartRecording(recRatio);
      }
    } else {
      setActiveWorkspace('studio-3d');
    }
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0B0A09] text-[#F5F1EA]">
      {/* Top Bar — Strict 3-Zone Contract, Single-Line Controls, No Backdrop Blur over WebGL */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between gap-8 border-b border-white/8 bg-[#0E0D0B]/95 px-6">
        {/* Zone 1: Single Wordmark */}
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            setActiveWorkspace('studio-3d');
          }}
          className="font-serif text-xl font-medium tracking-wide text-[#F7F2E8] whitespace-nowrap shrink-0"
        >
          Lumière Atelier
        </a>

        {/* Zone 2: Clean Single-Line Navigation Links */}
        <nav aria-label="Navigasi ruang kerja" className="flex items-center gap-7 text-sm">
          <button
            type="button"
            onClick={() => setActiveWorkspace('studio-3d')}
            className={`relative py-4 font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeWorkspace === 'studio-3d'
                ? 'text-[#F7F2E8]'
                : 'text-[#9F9689] hover:text-[#EAE3D7]'
            }`}
          >
            Studio 3D
            {activeWorkspace === 'studio-3d' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#E5C158]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveWorkspace('video-ai')}
            className={`relative py-4 font-medium transition-colors whitespace-nowrap shrink-0 ${
              activeWorkspace === 'video-ai'
                ? 'text-[#F7F2E8]'
                : 'text-[#9F9689] hover:text-[#EAE3D7]'
            }`}
          >
            Video AI
            {activeWorkspace === 'video-ai' && (
              <span className="absolute inset-x-0 bottom-0 h-0.5 bg-[#E5C158]" />
            )}
          </button>
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={handleTopPrimaryAction}
            className={`flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              isRecording && activeWorkspace === 'studio-3d'
                ? 'bg-red-600 text-white hover:bg-red-500'
                : 'bg-[#D4AF37] text-[#0B0A09] hover:bg-[#E5C158]'
            }`}
          >
            {activeWorkspace === 'studio-3d' ? (
              isRecording ? (
                <>
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span className="font-mono tabular-nums">Stop ({recordingSeconds}d)</span>
                </>
              ) : (
                <>
                  <Video className="h-3.5 w-3.5" />
                  <span>Rekam 3D</span>
                </>
              )
            ) : (
              <span>Buka Studio 3D</span>
            )}
          </button>
        </div>
      </header>

      {/* Main Viewport: Persistent 3D Studio Stage (kept mounted for instant snapshots & smooth switching) */}
      <main
        className={`relative h-full w-full pt-14 ${
          activeWorkspace === 'studio-3d' ? 'block' : 'pointer-events-none invisible absolute inset-0'
        }`}
      >
        <AlbumStage
          ref={stageRef}
          albumConfig={albumConfig}
          studioTheme={studioTheme}
          animationMode={animationMode}
          aspectRatio={aspectRatio}
          isPlaying={isPlaying && activeWorkspace === 'studio-3d'}
          playbackSpeed={playbackSpeed}
          manualCoverOpen={manualCoverOpen}
          manualPageProgress={manualPageProgress}
          promoOverlay={promoOverlay}
          onTimelineTick={handleTimelineTick}
          onUserOrbitStart={handleUserOrbitStart}
          onRecordingFinished={handleRecordingFinished}
        />

        {/* Promotional Aspect Ratio Safe Frame & Typography Overlay */}
        <AspectSafeFrame
          aspectRatio={aspectRatio}
          promoOverlay={promoOverlay}
          hudCollapsed={hudCollapsed}
        />

        {/* Collapsible Unified Bottom Control Dock */}
        <BottomControlDock
          collapsed={hudCollapsed}
          onToggleCollapse={() => setHudCollapsed((c) => !c)}
          isPlaying={isPlaying}
          onTogglePlay={() => setIsPlaying((p) => !p)}
          animationMode={animationMode}
          onChangeAnimationMode={handleChangeAnimationMode}
          timelineProgress={timelineProgress}
          phaseLabel={phaseLabel}
          onSeekTimeline={handleSeekTimeline}
          playbackSpeed={playbackSpeed}
          onChangeSpeed={setPlaybackSpeed}
          manualCoverOpen={manualCoverOpen}
          onChangeManualCoverOpen={setManualCoverOpen}
          manualPageProgress={manualPageProgress}
          onChangeManualPageProgress={setManualPageProgress}
          aspectRatio={aspectRatio}
          onChangeAspectRatio={setAspectRatio}
          albumConfig={albumConfig}
          onChangeAlbumConfig={(patch) => {
            if (patch.albumType && patch.albumType !== albumConfig.albumType) {
              setManualPageProgress(0);
              showToast(
                patch.albumType === 'magnetic-30x30'
                  ? 'Beralih ke Album Magnetic 30×30 (50 Halaman · 5 Foto 4R/hal).'
                  : 'Beralih ke Album Lay-Flat 34×25 (10 Sheet / 20 Halaman).'
              );
            }
            setAlbumConfig((prev) => ({ ...prev, ...patch }));
          }}
          studioTheme={studioTheme}
          onChangeStudioTheme={setStudioTheme}
          promoOverlay={promoOverlay}
          onChangePromoOverlay={(patch) =>
            setPromoOverlay((prev) => ({ ...prev, ...patch }))
          }
          onResetCamera={handleResetCamera}
          isRecording={isRecording}
          recordingSeconds={recordingSeconds}
          recordedVideoUrl={recordedVideoUrl}
          recordedAspect={recordedAspect}
          onStartRecording={handleStartRecording}
          onStopRecording={handleStopRecording}
          onDownloadSnapshot={handleDownloadSnapshot}
          onSendSnapshotToAi={handleSendSnapshotToAi}
        />
      </main>

      {/* Secondary Workspace: Image-to-Video AI Promotional Studio */}
      {activeWorkspace === 'video-ai' && (
        <div className="relative z-20 h-full w-full">
          <VideoAiWorkspace
            capturedSnapshotUrl={capturedSnapshotUrl}
            onCaptureFrom3D={() => {
              const targetSnapAspect = aspectRatio === '9:16' ? '9:16' : '16:9';
              const snap = stageRef.current?.captureSnapshot(targetSnapAspect);
              if (snap) {
                setCapturedSnapshotUrl(snap);
                showToast('Bingkai terbaru dari Studio 3D berhasil diambil.');
              }
            }}
            defaultAspectRatio={aspectRatio === '16:9' ? '16:9' : '9:16'}
          />
        </div>
      )}

      {/* Subtle Non-Intrusive Toast Notification */}
      {toastText && (
        <div
          role="status"
          className="fixed top-18 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-[#E5C158]/35 bg-[#161411] px-4 py-2 text-xs font-medium text-[#F5F1EA] shadow-xl"
        >
          {toastText}
        </div>
      )}
    </div>
  );
}
