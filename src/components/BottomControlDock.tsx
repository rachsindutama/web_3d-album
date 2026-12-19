import React, { useRef, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Download,
  Film,
  ImagePlus,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Sun,
  SlidersHorizontal,
  Trash2,
  Video,
} from 'lucide-react';
import {
  AlbumConfig,
  AnimationMode,
  AspectRatioMode,
  CORNER_FINISHES,
  COVER_THEMES,
  FOIL_FINISHES,
  PromoOverlayConfig,
  StudioThemeId,
} from '../types';

type DockTab = 'animasi' | 'kustomisasi' | 'studio' | 'ekspor';

interface BottomControlDockProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  animationMode: AnimationMode;
  onChangeAnimationMode: (mode: AnimationMode) => void;
  timelineProgress: number;
  phaseLabel: string;
  onSeekTimeline: (val: number) => void;
  playbackSpeed: number;
  onChangeSpeed: (speed: number) => void;
  manualCoverOpen: number;
  onChangeManualCoverOpen: (v: number) => void;
  manualPageProgress: number;
  onChangeManualPageProgress: (v: number) => void;
  aspectRatio: AspectRatioMode;
  onChangeAspectRatio: (ar: AspectRatioMode) => void;
  albumConfig: AlbumConfig;
  onChangeAlbumConfig: (patch: Partial<AlbumConfig>) => void;
  studioTheme: StudioThemeId;
  onChangeStudioTheme: (theme: StudioThemeId) => void;
  promoOverlay: PromoOverlayConfig;
  onChangePromoOverlay: (patch: Partial<PromoOverlayConfig>) => void;
  onResetCamera: () => void;
  isRecording: boolean;
  recordingSeconds: number;
  recordedVideoUrl: string | null;
  recordedAspect: '16:9' | '9:16';
  onStartRecording: (aspect: '16:9' | '9:16') => void;
  onStopRecording: () => void;
  onDownloadSnapshot: () => void;
  onSendSnapshotToAi: () => void;
}

export const BottomControlDock: React.FC<BottomControlDockProps> = ({
  collapsed,
  onToggleCollapse,
  isPlaying,
  onTogglePlay,
  animationMode,
  onChangeAnimationMode,
  timelineProgress,
  phaseLabel,
  onSeekTimeline,
  playbackSpeed,
  onChangeSpeed,
  manualCoverOpen,
  onChangeManualCoverOpen,
  manualPageProgress,
  onChangeManualPageProgress,
  aspectRatio,
  onChangeAspectRatio,
  albumConfig,
  onChangeAlbumConfig,
  studioTheme,
  onChangeStudioTheme,
  promoOverlay,
  onChangePromoOverlay,
  onResetCamera,
  isRecording,
  recordingSeconds,
  recordedVideoUrl,
  recordedAspect,
  onStartRecording,
  onStopRecording,
  onDownloadSnapshot,
  onSendSnapshotToAi,
}) => {
  const [activeTab, setActiveTab] = useState<DockTab>('animasi');
  const innerPhotosInputRef = useRef<HTMLInputElement | null>(null);

  const handleUploadInnerPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, 20);
    if (files.length === 0) return;

    Promise.all(
      files.map(
        (file) =>
          new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ''));
            reader.readAsDataURL(file);
          })
      )
    ).then((urls) => {
      const valid = urls.filter(Boolean);
      if (valid.length > 0) {
        onChangeAlbumConfig({ customInnerPhotos: valid });
      }
    });
    e.target.value = '';
  };

  return (
    <div
      className={`fixed bottom-4 left-1/2 z-30 w-[min(920px,94vw)] -translate-x-1/2 transition-transform duration-300 ease-out ${
        collapsed ? 'translate-y-[calc(100%-34px)]' : 'translate-y-0'
      }`}
    >
      {/* Top Collapse / Cinema Mode Handle */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
          className="flex items-center gap-2 rounded-t-lg border border-b-0 border-white/12 bg-[#141210]/95 px-4 py-1.5 text-xs font-medium text-[#D6CEC2] transition-colors hover:text-[#F5F1EA] focus-visible:outline-2 focus-visible:outline-[#E5C158] whitespace-nowrap shrink-0"
        >
          {collapsed ? (
            <>
              <ChevronUp className="h-3.5 w-3.5 text-[#E5C158]" />
              <span>Tampilkan Kontrol (H)</span>
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5 text-[#E5C158]" />
              <span>Mode Cinema · Sembunyikan Kontrol (H)</span>
            </>
          )}
        </button>
      </div>

      {/* Main Solid Dark Obsidian Dock Surface (No backdrop-filter over WebGL) */}
      <div className="rounded-xl border border-white/12 bg-[#141210]/96 px-4 py-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.75)]">
        {/* Dock Tab Header Row */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 pb-2.5">
          <div className="flex items-center gap-1 rounded-lg bg-[#0B0A09] p-1">
            {(
              [
                { id: 'animasi', label: 'Animasi 3D', icon: Film },
                { id: 'kustomisasi', label: 'Kustom Album', icon: SlidersHorizontal },
                { id: 'studio', label: 'Studio & Teks', icon: Sun },
                { id: 'ekspor', label: 'Rekam & Ekspor', icon: Video },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#26221C] text-[#F7F2E8]'
                      : 'text-[#9F9689] hover:text-[#EAE3D7]'
                  }`}
                >
                  <Icon className={`h-3.5 w-3.5 ${active ? 'text-[#E5C158]' : ''}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Right Quick Aspect Ratio Switcher + Clean Phase Metadata */}
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-[#9F9689] md:inline truncate max-w-[220px]">
              {phaseLabel}
            </span>
            <div className="flex items-center gap-1 rounded-lg bg-[#0B0A09] p-1">
              {(['free', '9:16', '16:9'] as AspectRatioMode[]).map((ar) => {
                const active = aspectRatio === ar;
                return (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => onChangeAspectRatio(ar)}
                    className={`rounded px-2.5 py-1 font-mono text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                      active
                        ? 'bg-[#D4AF37] text-[#0B0A09]'
                        : 'text-[#A89F92] hover:text-[#F5F1EA]'
                    }`}
                  >
                    {ar === 'free' ? 'Penuh' : ar}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* TAB 1: ANIMASI 3D */}
        {activeTab === 'animasi' && (
          <div className="mt-3 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              {/* Play/Pause + Mode Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onTogglePlay}
                  className="flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#0B0A09] transition-colors hover:bg-[#E5C158] whitespace-nowrap shrink-0"
                >
                  {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                  <span>{isPlaying ? 'Jeda' : 'Putar'}</span>
                </button>

                <div className="flex items-center gap-1 rounded-lg bg-[#0B0A09] p-1">
                  {(
                    [
                      { id: 'cinematic', label: 'Sinematik Penuh' },
                      { id: 'orbit', label: 'Orbit 360°' },
                      { id: 'open', label: 'Buka & Balik' },
                      { id: 'foil-macro', label: 'Detail Foil' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeAnimationMode(m.id)}
                      className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                        animationMode === m.id
                          ? 'bg-[#26221C] text-[#E5C158]'
                          : 'text-[#9F9689] hover:text-[#F5F1EA]'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Speed & Camera Reset */}
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg bg-[#0B0A09] p-1">
                  {[0.7, 1, 1.4].map((spd) => (
                    <button
                      key={spd}
                      type="button"
                      onClick={() => onChangeSpeed(spd)}
                      className={`rounded px-2 py-1 font-mono text-[11px] transition-colors tabular-nums ${
                        playbackSpeed === spd
                          ? 'bg-[#26221C] text-[#F5F1EA]'
                          : 'text-[#8C8377] hover:text-[#E5DDD0]'
                      }`}
                    >
                      {spd}x
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={onResetCamera}
                  title="Atur ulang sudut kamera"
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#1B1815] px-2.5 py-1.5 text-xs text-[#D6CEC2] transition-colors hover:border-[#E5C158]/40 hover:text-[#F5F1EA] whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Interactive Timeline Scrubber OR Manual Cover/Page Sliders */}
            {animationMode === 'open' ? (
              <div className="grid grid-cols-1 gap-4 pt-1 sm:grid-cols-2">
                <label className="flex items-center gap-3 text-xs text-[#C7BEB1]">
                  <span className="w-24 shrink-0">Buka Sampul</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={manualCoverOpen}
                    onChange={(e) => onChangeManualCoverOpen(parseFloat(e.target.value))}
                    className="studio-slider flex-1"
                  />
                  <span className="w-10 text-right font-mono text-[11px] text-[#E5C158] tabular-nums">
                    {Math.round(manualCoverOpen * 100)}%
                  </span>
                </label>
                <label className="flex items-center gap-3 text-xs text-[#C7BEB1]">
                  <span className="w-24 shrink-0">Balik &amp; Tutup</span>
                  <input
                    type="range"
                    min={0}
                    max={10}
                    step={0.02}
                    value={manualPageProgress}
                    onChange={(e) => onChangeManualPageProgress(parseFloat(e.target.value))}
                    className="studio-slider flex-1"
                  />
                  <span className="w-16 text-right font-mono text-[11px] text-[#E5C158] tabular-nums">
                    {manualPageProgress >= 9.85
                      ? 'Tutup'
                      : manualPageProgress > 9.05
                        ? `${Math.round((manualPageProgress - 9) * 100)}%`
                        : `${Math.min(10, Math.floor(manualPageProgress + 0.15) + 1)}/10`}
                  </span>
                </label>
              </div>
            ) : (
              <div className="flex items-center gap-3 pt-1">
                <span className="font-mono text-[11px] text-[#9F9689] tabular-nums">
                  {Math.round(timelineProgress * 100)}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={0.999}
                  step={0.002}
                  value={timelineProgress}
                  aria-label="Timeline animasi promosi"
                  onChange={(e) => onSeekTimeline(parseFloat(e.target.value))}
                  className="studio-slider flex-1"
                />
                <span className="text-[11px] text-[#9F9689] whitespace-nowrap">
                  Geser untuk pratinjau
                </span>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: KUSTOMISASI ALBUM */}
        {activeTab === 'kustomisasi' && (
          <div className="mt-3 grid grid-cols-1 gap-3.5 md:grid-cols-12">
            {/* Couple Name & Optional Subtitle */}
            <div className="flex flex-col gap-2 md:col-span-4">
              <div className="grid grid-cols-1 gap-2">
                <div>
                  <label className="mb-1 block text-[11px] text-[#A89F92]">
                    Nama Pasangan (Emboss Foil)
                  </label>
                  <input
                    type="text"
                    value={albumConfig.coupleNames}
                    maxLength={28}
                    onChange={(e) => onChangeAlbumConfig({ coupleNames: e.target.value })}
                    placeholder="Dewi & Angga"
                    className="w-full rounded-lg border border-white/12 bg-[#0B0A09] px-3 py-1.5 text-xs text-[#F5F1EA] placeholder:text-[#6E675D] focus:border-[#E5C158] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] text-[#A89F92]">
                    Tanggal / Subjudul Opsional
                  </label>
                  <input
                    type="text"
                    value={albumConfig.coverSubtitle}
                    maxLength={32}
                    onChange={(e) => onChangeAlbumConfig({ coverSubtitle: e.target.value })}
                    placeholder="Contoh: 22 Juli 2026"
                    className="w-full rounded-lg border border-white/12 bg-[#0B0A09] px-3 py-1.5 text-xs text-[#F5F1EA] placeholder:text-[#6E675D] focus:border-[#E5C158] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Cover Leather Color & Foil / Corner Swatches */}
            <div className="flex flex-col justify-between gap-2.5 md:col-span-5">
              <div>
                <span className="mb-1.5 block text-[11px] text-[#A89F92]">
                  Warna Kulit Cover
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {COVER_THEMES.map((theme) => {
                    const selected = albumConfig.coverThemeId === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => onChangeAlbumConfig({ coverThemeId: theme.id })}
                        title={theme.label}
                        className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors whitespace-nowrap shrink-0 ${
                          selected
                            ? 'border-[#E5C158] bg-[#26221C] text-[#F5F1EA]'
                            : 'border-white/10 bg-[#0B0A09] text-[#A89F92] hover:text-[#F5F1EA]'
                        }`}
                      >
                        <span
                          className="h-3 w-3 rounded-full border border-white/20"
                          style={{ backgroundColor: theme.swatchHex }}
                        />
                        <span>{theme.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4">
                <div>
                  <span className="mb-1 block text-[11px] text-[#A89F92]">Foil Emboss</span>
                  <div className="flex items-center gap-1.5">
                    {FOIL_FINISHES.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => onChangeAlbumConfig({ foilFinish: f.id })}
                        className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition-colors whitespace-nowrap ${
                          albumConfig.foilFinish === f.id
                            ? 'border-[#E5C158] bg-[#26221C] text-[#F5F1EA]'
                            : 'border-white/10 bg-[#0B0A09] text-[#A89F92]'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: f.swatchHex }}
                        />
                        <span>{f.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="mb-1 block text-[11px] text-[#A89F92]">Pelindung Sudut</span>
                  <div className="flex items-center gap-1.5">
                    {CORNER_FINISHES.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onChangeAlbumConfig({ cornerFinish: c.id })}
                        className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition-colors whitespace-nowrap ${
                          albumConfig.cornerFinish === c.id
                            ? 'border-[#E5C158] bg-[#26221C] text-[#F5F1EA]'
                            : 'border-white/10 bg-[#0B0A09] text-[#A89F92]'
                        }`}
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: c.swatchHex }}
                        />
                        <span>{c.label.split(' ')[1] || c.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Inner Page Custom Photo Upload */}
            <div className="flex flex-col justify-between gap-2 border-t border-white/8 pt-2.5 md:col-span-3 md:border-t-0 md:border-l md:pt-0 md:pl-3.5">
              <div>
                <span className="block text-[11px] text-[#A89F92]">Foto Halaman Dalam (10 Sheet / 20 Hal)</span>
                <p className="mt-1 text-[11px] leading-relaxed text-[#7F776B]">
                  {albumConfig.customInnerPhotos.length > 0
                    ? `${albumConfig.customInnerPhotos.length} foto terpasang pada 10 sheet (20 halaman).`
                    : 'Menggunakan 10 sheet (20 halaman) editorial bawaan. Unggah hingga 20 foto klien.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={innerPhotosInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={handleUploadInnerPhotos}
                />
                <button
                  type="button"
                  onClick={() => innerPhotosInputRef.current?.click()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-[#1E1B17] px-2.5 py-2 text-xs font-medium text-[#F5F1EA] transition-colors hover:border-[#E5C158]/60 whitespace-nowrap"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[#E5C158]" />
                  <span>Unggah Foto</span>
                </button>
                {albumConfig.customInnerPhotos.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onChangeAlbumConfig({ customInnerPhotos: [] })}
                    title="Kembalikan halaman editorial bawaan"
                    className="rounded-lg border border-white/12 bg-[#1B1815] p-2 text-[#B8AEA0] hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: STUDIO & TEKS PROMOSI */}
        {activeTab === 'studio' && (
          <div className="mt-3 grid grid-cols-1 gap-3.5 md:grid-cols-12">
            {/* Lighting / Studio Backdrop */}
            <div className="md:col-span-4">
              <span className="mb-1.5 block text-[11px] text-[#A89F92]">
                Suasana Pencahayaan Studio
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    {
                      id: 'warm-wood',
                      label: 'Meja Kayu Oak',
                      desc: 'Sinar jendela & bayangan daun',
                    },
                    {
                      id: 'artisan-mat',
                      label: 'Matras Hijau Studio',
                      desc: 'Grid presisi & sinar alami',
                    },
                    {
                      id: 'ivory-gallery',
                      label: 'Batu Travertine',
                      desc: 'Minimalis terang sinar pagi',
                    },
                    {
                      id: 'dark-gold',
                      label: 'Meja Walnut Gelap',
                      desc: 'Kayu gelap & sorotan hangat',
                    },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onChangeStudioTheme(s.id)}
                    className={`flex flex-col items-start rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                      studioTheme === s.id
                        ? 'border-[#E5C158] bg-[#26221C] text-[#F5F1EA]'
                        : 'border-white/10 bg-[#0B0A09] text-[#A89F92] hover:text-[#F5F1EA]'
                    }`}
                  >
                    <span className="text-[11px] font-medium leading-tight">{s.label}</span>
                    <span className="mt-0.5 text-[10px] leading-tight text-[#8E8578]">
                      {s.desc}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Promotional Text Overlay Controls */}
            <div className="md:col-span-8 md:border-l md:border-white/8 md:pl-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] text-[#A89F92]">
                  Teks Promosi Overlay (Tampil di Pratinjau & Rekaman 3D)
                </span>
                <button
                  type="button"
                  onClick={() => onChangePromoOverlay({ enabled: !promoOverlay.enabled })}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    promoOverlay.enabled
                      ? 'bg-[#D4AF37] text-[#0B0A09]'
                      : 'border border-white/12 bg-[#0B0A09] text-[#A89F92]'
                  }`}
                >
                  {promoOverlay.enabled ? 'Overlay Aktif' : 'Overlay Nonaktif'}
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[10px] text-[#8E8578]">Judul / Nama Studio</label>
                  <input
                    type="text"
                    value={promoOverlay.brandName}
                    onChange={(e) => onChangePromoOverlay({ brandName: e.target.value })}
                    className="w-full rounded-lg border border-white/12 bg-[#0B0A09] px-2.5 py-1.5 text-xs text-[#F5F1EA] focus:border-[#E5C158] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-[#8E8578]">Tagline Produk</label>
                  <input
                    type="text"
                    value={promoOverlay.tagline}
                    onChange={(e) => onChangePromoOverlay({ tagline: e.target.value })}
                    className="w-full rounded-lg border border-white/12 bg-[#0B0A09] px-2.5 py-1.5 text-xs text-[#F5F1EA] focus:border-[#E5C158] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[10px] text-[#8E8578]">CTA / Info Kontak</label>
                  <input
                    type="text"
                    value={promoOverlay.ctaText}
                    onChange={(e) => onChangePromoOverlay({ ctaText: e.target.value })}
                    className="w-full rounded-lg border border-white/12 bg-[#0B0A09] px-2.5 py-1.5 text-xs text-[#F5F1EA] focus:border-[#E5C158] focus:outline-none"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: REKAM & EKSPOR 3D */}
        {activeTab === 'ekspor' && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {!isRecording ? (
                <>
                  <button
                    type="button"
                    onClick={() => onStartRecording('9:16')}
                    className="flex items-center gap-2 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#0B0A09] transition-colors hover:bg-[#E5C158] whitespace-nowrap shrink-0"
                  >
                    <Video className="h-3.5 w-3.5" />
                    <span>Rekam 3D 9:16 (Reels)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStartRecording('16:9')}
                    className="flex items-center gap-2 rounded-lg border border-[#E5C158]/40 bg-[#231F18] px-3.5 py-2 text-xs font-medium text-[#F5F1EA] transition-colors hover:bg-[#2E281E] whitespace-nowrap shrink-0"
                  >
                    <Video className="h-3.5 w-3.5 text-[#E5C158]" />
                    <span>Rekam 3D 16:9 (YouTube)</span>
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={onStopRecording}
                  className="flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 whitespace-nowrap shrink-0"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  <span className="font-mono tabular-nums">
                    Hentikan Rekaman ({recordingSeconds}d)
                  </span>
                </button>
              )}

              {recordedVideoUrl && !isRecording && (
                <a
                  href={recordedVideoUrl}
                  download={`lumiere-album-3d-${recordedAspect.replace(':', 'x')}.webm`}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-3.5 py-2 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-900/60 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Unduh Rekaman {recordedAspect} (.webm)</span>
                </a>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDownloadSnapshot}
                className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#1B1815] px-3 py-2 text-xs font-medium text-[#E5DDD0] transition-colors hover:border-white/25 whitespace-nowrap shrink-0"
              >
                <Camera className="h-3.5 w-3.5" />
                <span>Simpan Foto 3D</span>
              </button>
              <button
                type="button"
                onClick={onSendSnapshotToAi}
                className="flex items-center gap-1.5 rounded-lg border border-[#E5C158]/40 bg-[#1F1B14] px-3 py-2 text-xs font-medium text-[#E5C158] transition-colors hover:bg-[#2B2418] whitespace-nowrap shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Animasikan di Video AI</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
