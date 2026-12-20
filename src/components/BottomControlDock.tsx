import React, { useRef, useState } from 'react';
import {
  Camera,
  Download,
  EyeOff,
  ImagePlus,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  ALBUM_TYPES,
  AlbumConfig,
  AlbumTypeId,
  AnimationMode,
  AspectRatioMode,
  COLLAGE_STYLES,
  CORNER_FINISHES,
  COVER_THEMES,
  FOIL_FINISHES,
  PromoOverlayConfig,
  StudioThemeId,
} from '../types';

type DrawerTab = 'kustomisasi' | 'studio' | 'ekspor';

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
  // Side inspector drawer starts CLOSED so the 3D album viewport is completely unobstructed
  const [drawerTab, setDrawerTab] = useState<DrawerTab | null>(null);
  const innerPhotosInputRef = useRef<HTMLInputElement | null>(null);

  const albumSpec = ALBUM_TYPES[albumConfig.albumType];
  const isMagnetic = albumConfig.albumType === 'magnetic-30x30';
  const maxUploads = 50;

  const toggleDrawer = (tab: DrawerTab) => {
    setDrawerTab((prev) => (prev === tab ? null : tab));
  };

  const formatManualPageBadge = () => {
    if (manualPageProgress >= albumSpec.maxPageProgress - 0.12) return 'Tutup';
    if (manualPageProgress > albumSpec.leafCount + 0.05) {
      return `${Math.round((manualPageProgress - albumSpec.leafCount) * 100)}%`;
    }
    if (isMagnetic) {
      const turned = Math.min(albumSpec.leafCount, Math.floor(manualPageProgress + 0.35));
      if (turned <= 0) return 'Hal 1/50';
      if (turned >= albumSpec.leafCount) return 'Hal 50/50';
      return `${turned * 2}–${turned * 2 + 1}/50`;
    }
    return `${Math.min(10, Math.floor(manualPageProgress + 0.15) + 1)}/10`;
  };

  const handleUploadInnerPhotos = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []).slice(0, maxUploads);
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

  // Full Cinema Mode: hide everything except a tiny discreet corner restore button
  if (collapsed) {
    return (
      <button
        type="button"
        onClick={onToggleCollapse}
        className="fixed right-3 bottom-3 z-30 flex items-center gap-1.5 rounded-lg border border-white/14 bg-[#141210]/90 px-3 py-1.5 text-xs font-medium text-[#E5DDD0] shadow-lg transition-colors hover:border-[#E5C158]/50 hover:text-[#F7F2E8]"
      >
        <SlidersHorizontal className="h-3.5 w-3.5 text-[#E5C158]" />
        <span>Kontrol (H)</span>
      </button>
    );
  }

  return (
    <>
      {/* RIGHT-SIDE COMPACT INSPECTOR DRAWER (opens only on demand, never blocks center album) */}
      {drawerTab && (
        <aside
          aria-label="Panel pengaturan album"
          className="fixed top-16 right-3 bottom-16 z-30 flex w-[min(320px,92vw)] flex-col overflow-hidden rounded-xl border border-white/12 bg-[#141210]/96 shadow-[0_24px_60px_rgba(0,0,0,0.75)]"
        >
          {/* Drawer Header */}
          <div className="flex items-center justify-between gap-2 border-b border-white/8 px-3 py-2.5">
            <div className="flex items-center gap-1 rounded-lg bg-[#0B0A09] p-0.5">
              {(
                [
                  { id: 'kustomisasi', label: 'Kustom', icon: SlidersHorizontal },
                  { id: 'studio', label: 'Studio', icon: Sun },
                  { id: 'ekspor', label: 'Ekspor', icon: Video },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = drawerTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setDrawerTab(tab.id)}
                    className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#26221C] text-[#F7F2E8]'
                        : 'text-[#9F9689] hover:text-[#EAE3D7]'
                    }`}
                  >
                    <Icon className={`h-3 w-3 ${active ? 'text-[#E5C158]' : ''}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setDrawerTab(null)}
              title="Tutup panel"
              aria-label="Tutup panel"
              className="rounded-md p-1 text-[#9F9689] transition-colors hover:bg-white/8 hover:text-[#F5F1EA]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Drawer Body */}
          <div className="flex-1 overflow-y-auto px-3.5 py-3">
            {drawerTab === 'kustomisasi' && (
              <div className="flex flex-col gap-3.5">
                {/* Model & Ukuran */}
                <div>
                  <span className="mb-1.5 block text-[11px] text-[#A89F92]">
                    Model &amp; Ukuran Album
                  </span>
                  <div className="grid grid-cols-2 gap-1 rounded-lg bg-[#0B0A09] p-1">
                    {(['magnetic-30x30', 'flush-mount'] as AlbumTypeId[]).map((tId) => {
                      const active = albumConfig.albumType === tId;
                      return (
                        <button
                          key={tId}
                          type="button"
                          onClick={() => onChangeAlbumConfig({ albumType: tId })}
                          className={`rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-[#26221C] text-[#E5C158]'
                              : 'text-[#9F9689] hover:text-[#F5F1EA]'
                          }`}
                        >
                          {tId === 'magnetic-30x30' ? 'Magnetic 30×30' : 'Lay-Flat 34×25'}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1 text-[10px] text-[#8E8578]">{albumSpec.sizeLabel}</p>
                </div>

                {/* Couple Name & Subtitle */}
                <div className="grid grid-cols-1 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] text-[#A89F92]">
                      Nama Pasangan (Emboss Foil)
                    </label>
                    <input
                      type="text"
                      value={albumConfig.coupleNames}
                      maxLength={36}
                      onChange={(e) => onChangeAlbumConfig({ coupleNames: e.target.value })}
                      placeholder="Pratamavisual Photography"
                      className="w-full rounded-lg border border-white/12 bg-[#0B0A09] px-2.5 py-1.5 text-xs text-[#F5F1EA] placeholder:text-[#6E675D] focus:border-[#E5C158] focus:outline-none"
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
                      className="w-full rounded-lg border border-white/12 bg-[#0B0A09] px-2.5 py-1.5 text-xs text-[#F5F1EA] placeholder:text-[#6E675D] focus:border-[#E5C158] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Cover Leather Color */}
                <div>
                  <span className="mb-1.5 block text-[11px] text-[#A89F92]">
                    Warna Kulit Cover
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {COVER_THEMES.map((theme) => {
                      const selected = albumConfig.coverThemeId === theme.id;
                      return (
                        <button
                          key={theme.id}
                          type="button"
                          onClick={() => onChangeAlbumConfig({ coverThemeId: theme.id })}
                          className={`flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] transition-colors ${
                            selected
                              ? 'border-[#E5C158] bg-[#26221C] text-[#F5F1EA]'
                              : 'border-white/10 bg-[#0B0A09] text-[#A89F92] hover:text-[#F5F1EA]'
                          }`}
                        >
                          <span
                            className="h-2.5 w-2.5 rounded-full border border-white/20"
                            style={{ backgroundColor: theme.swatchHex }}
                          />
                          <span>{theme.label.replace('Kulit ', '')}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Foil & Corner */}
                <div className="grid grid-cols-1 gap-2.5">
                  <div>
                    <span className="mb-1 block text-[11px] text-[#A89F92]">Foil Emboss</span>
                    <div className="flex flex-wrap gap-1.5">
                      {FOIL_FINISHES.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => onChangeAlbumConfig({ foilFinish: f.id })}
                          className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition-colors ${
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
                    <div className="flex flex-wrap gap-1.5">
                      {CORNER_FINISHES.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onChangeAlbumConfig({ cornerFinish: c.id })}
                          className={`flex items-center gap-1.5 rounded border px-2 py-1 text-[11px] transition-colors ${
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

                {/* Collage Style & Shuffle Controls (12 Creative Templates for Both Models) */}
                <div className="border-t border-white/8 pt-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="text-[11px] text-[#A89F92]">Gaya Kolase (12 Tata Letak)</span>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeAlbumConfig({ collageSeed: albumConfig.collageSeed + 1 })
                      }
                      title="Acak variasi tata letak kolase"
                      className="flex items-center gap-1 rounded border border-[#E5C158]/35 bg-[#231F18] px-2 py-0.5 text-[10px] font-medium text-[#E5C158] transition-colors hover:bg-[#2E271C]"
                    >
                      <Shuffle className="h-2.5 w-2.5" />
                      <span>Acak</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {COLLAGE_STYLES.map((cs) => (
                      <button
                        key={cs.id}
                        type="button"
                        onClick={() => onChangeAlbumConfig({ collageStyle: cs.id })}
                        className={`rounded border px-2 py-1 text-[11px] transition-colors ${
                          albumConfig.collageStyle === cs.id
                            ? 'border-[#E5C158] bg-[#26221C] text-[#F5F1EA]'
                            : 'border-white/10 bg-[#0B0A09] text-[#A89F92] hover:text-[#F5F1EA]'
                        }`}
                      >
                        {cs.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Inner Page Custom Photo Upload */}
                <div className="border-t border-white/8 pt-3">
                  <span className="block text-[11px] text-[#A89F92]">
                    {isMagnetic
                      ? 'Kolase 5 Foto 4R (50 Halaman)'
                      : 'Kolase Foto Lay-Flat (10 Sheet / 20 Hal)'}
                  </span>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#7F776B]">
                    {albumConfig.customInnerPhotos.length > 0
                      ? isMagnetic
                        ? `${albumConfig.customInnerPhotos.length} foto terpasang di 50 halaman (12 variasi kolase 5×4R).`
                        : `${albumConfig.customInnerPhotos.length} foto terpasang di 10 sheet (12 variasi kolase editorial).`
                      : isMagnetic
                        ? '50 halaman magnetic (12 variasi 5×4R) bawaan. Unggah hingga 50 foto klien.'
                        : '10 sheet (20 halaman) editorial bawaan. Unggah hingga 50 foto klien.'}
                  </p>
                  <div className="mt-2 flex items-center gap-2">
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
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-[#1E1B17] px-2.5 py-2 text-xs font-medium text-[#F5F1EA] transition-colors hover:border-[#E5C158]/60"
                    >
                      <ImagePlus className="h-3.5 w-3.5 text-[#E5C158]" />
                      <span>Unggah Foto Klien</span>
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

            {drawerTab === 'studio' && (
              <div className="flex flex-col gap-3.5">
                {/* Aspect Ratio & Speed */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <span className="mb-1 block text-[11px] text-[#A89F92]">Rasio Layar</span>
                    <div className="flex items-center gap-1 rounded-lg bg-[#0B0A09] p-1">
                      {(['free', '9:16', '16:9'] as AspectRatioMode[]).map((ar) => (
                        <button
                          key={ar}
                          type="button"
                          onClick={() => onChangeAspectRatio(ar)}
                          className={`flex-1 rounded px-1.5 py-1 font-mono text-[10px] font-medium transition-colors ${
                            aspectRatio === ar
                              ? 'bg-[#D4AF37] text-[#0B0A09]'
                              : 'text-[#A89F92] hover:text-[#F5F1EA]'
                          }`}
                        >
                          {ar === 'free' ? 'Penuh' : ar}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <span className="mb-1 block text-[11px] text-[#A89F92]">Kecepatan</span>
                    <div className="flex items-center gap-1 rounded-lg bg-[#0B0A09] p-1">
                      {[0.7, 1, 1.4].map((spd) => (
                        <button
                          key={spd}
                          type="button"
                          onClick={() => onChangeSpeed(spd)}
                          className={`flex-1 rounded px-1.5 py-1 font-mono text-[10px] transition-colors tabular-nums ${
                            playbackSpeed === spd
                              ? 'bg-[#26221C] text-[#F5F1EA]'
                              : 'text-[#8C8377] hover:text-[#E5DDD0]'
                          }`}
                        >
                          {spd}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Studio Tabletop & Lighting Theme */}
                <div>
                  <span className="mb-1.5 block text-[11px] text-[#A89F92]">
                    Meja &amp; Pencahayaan Studio
                  </span>
                  <div className="grid grid-cols-1 gap-1.5">
                    {(
                      [
                        {
                          id: 'warm-wood',
                          label: 'Meja Kayu Oak',
                          desc: 'Sinar jendela & bayangan daun alami',
                        },
                        {
                          id: 'artisan-mat',
                          label: 'Matras Hijau Studio',
                          desc: 'Grid presisi & sinar matahari lembut',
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

                {/* Promotional Text Overlay */}
                <div className="border-t border-white/8 pt-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] text-[#A89F92]">Teks Promosi Overlay</span>
                    <button
                      type="button"
                      onClick={() => onChangePromoOverlay({ enabled: !promoOverlay.enabled })}
                      className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition-colors ${
                        promoOverlay.enabled
                          ? 'bg-[#D4AF37] text-[#0B0A09]'
                          : 'border border-white/12 bg-[#0B0A09] text-[#A89F92]'
                      }`}
                    >
                      {promoOverlay.enabled ? 'Aktif' : 'Nonaktif'}
                    </button>
                  </div>
                  <div className="flex flex-col gap-2">
                    <input
                      type="text"
                      value={promoOverlay.brandName}
                      onChange={(e) => onChangePromoOverlay({ brandName: e.target.value })}
                      placeholder="Judul / Nama Studio"
                      className="w-full rounded-lg border border-white/12 bg-[#0B0A09] px-2.5 py-1.5 text-xs text-[#F5F1EA] focus:border-[#E5C158] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={promoOverlay.tagline}
                      onChange={(e) => onChangePromoOverlay({ tagline: e.target.value })}
                      placeholder="Tagline Produk"
                      className="w-full rounded-lg border border-white/12 bg-[#0B0A09] px-2.5 py-1.5 text-xs text-[#F5F1EA] focus:border-[#E5C158] focus:outline-none"
                    />
                    <input
                      type="text"
                      value={promoOverlay.ctaText}
                      onChange={(e) => onChangePromoOverlay({ ctaText: e.target.value })}
                      placeholder="CTA / Info Kontak"
                      className="w-full rounded-lg border border-white/12 bg-[#0B0A09] px-2.5 py-1.5 text-xs text-[#F5F1EA] focus:border-[#E5C158] focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            )}

            {drawerTab === 'ekspor' && (
              <div className="flex flex-col gap-2.5">
                {!isRecording ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onStartRecording('9:16')}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#D4AF37] px-3.5 py-2 text-xs font-semibold text-[#0B0A09] transition-colors hover:bg-[#E5C158]"
                    >
                      <Video className="h-3.5 w-3.5" />
                      <span>Rekam 3D 9:16 (Reels / TikTok)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartRecording('16:9')}
                      className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#E5C158]/40 bg-[#231F18] px-3.5 py-2 text-xs font-medium text-[#F5F1EA] transition-colors hover:bg-[#2E281E]"
                    >
                      <Video className="h-3.5 w-3.5 text-[#E5C158]" />
                      <span>Rekam 3D 16:9 (YouTube)</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={onStopRecording}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500"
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
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-3.5 py-2 text-xs font-medium text-emerald-200 transition-colors hover:bg-emerald-900/60"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh Rekaman {recordedAspect} (.webm)</span>
                  </a>
                )}

                <div className="my-1 border-t border-white/8" />

                <button
                  type="button"
                  onClick={onDownloadSnapshot}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-[#1B1815] px-3 py-2 text-xs font-medium text-[#E5DDD0] transition-colors hover:border-white/25"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>Simpan Screenshot (.png)</span>
                </button>
                <button
                  type="button"
                  onClick={onSendSnapshotToAi}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#E5C158]/40 bg-[#1F1B14] px-3 py-2 text-xs font-medium text-[#E5C158] transition-colors hover:bg-[#2B2418]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>Animasikan di Video AI</span>
                </button>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* ULTRA-SLIM SINGLE-ROW BOTTOM FLOATING BAR (44px tall — never covers the 3D album!) */}
      <div className="fixed bottom-3 left-1/2 z-30 flex max-w-[96vw] -translate-x-1/2 items-center gap-2 rounded-xl border border-white/12 bg-[#141210]/94 px-2.5 py-1.5 shadow-[0_14px_38px_rgba(0,0,0,0.68)]">
        {/* Play / Pause */}
        <button
          type="button"
          onClick={onTogglePlay}
          title={isPlaying ? 'Jeda (Spasi)' : 'Putar (Spasi)'}
          aria-label={isPlaying ? 'Jeda animasi' : 'Putar animasi'}
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#D4AF37] text-[#0B0A09] transition-colors hover:bg-[#E5C158]"
        >
          {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>

        {/* Compact Mode Switcher */}
        <div className="flex items-center gap-0.5 rounded-lg bg-[#0B0A09] p-0.5">
          {(
            [
              { id: 'cinematic', label: 'Sinematik' },
              { id: 'orbit', label: 'Orbit' },
              { id: 'open', label: 'Buka & Balik' },
              { id: 'foil-macro', label: 'Foil' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChangeAnimationMode(m.id)}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                animationMode === m.id
                  ? 'bg-[#26221C] text-[#E5C158]'
                  : 'text-[#9F9689] hover:text-[#F5F1EA]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Inline Compact Scrubber OR Manual Cover/Page Sliders */}
        {animationMode === 'open' ? (
          <div className="flex items-center gap-2.5 border-l border-white/10 pl-2.5">
            <label className="flex items-center gap-1.5 text-[11px] text-[#BFB6A8]">
              <span className="hidden sm:inline">Sampul</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={manualCoverOpen}
                onChange={(e) => onChangeManualCoverOpen(parseFloat(e.target.value))}
                className="studio-slider w-16 md:w-20"
              />
            </label>
            <label className="flex items-center gap-1.5 text-[11px] text-[#BFB6A8]">
              <span className="hidden sm:inline">Hal</span>
              <input
                type="range"
                min={0}
                max={albumSpec.maxPageProgress}
                step={0.05}
                value={Math.min(manualPageProgress, albumSpec.maxPageProgress)}
                onChange={(e) => onChangeManualPageProgress(parseFloat(e.target.value))}
                className="studio-slider w-24 md:w-32"
              />
              <span className="min-w-[54px] text-right font-mono text-[10px] text-[#E5C158] tabular-nums">
                {formatManualPageBadge()}
              </span>
            </label>
          </div>
        ) : (
          <div className="hidden items-center gap-2 border-l border-white/10 pl-2.5 sm:flex">
            <input
              type="range"
              min={0}
              max={0.999}
              step={0.002}
              value={timelineProgress}
              aria-label="Timeline animasi"
              onChange={(e) => onSeekTimeline(parseFloat(e.target.value))}
              className="studio-slider w-24 md:w-32"
            />
            <span className="hidden max-w-[165px] truncate text-[11px] text-[#9F9689] xl:inline">
              {phaseLabel}
            </span>
          </div>
        )}

        {/* Right Compact Screenshot + Inspector Toggles + Reset + Hide */}
        <div className="flex items-center gap-1 border-l border-white/10 pl-2">
          <button
            type="button"
            onClick={onDownloadSnapshot}
            title="Ambil Screenshot Album (.png)"
            aria-label="Ambil Screenshot Album"
            className="flex items-center gap-1 rounded-md border border-[#E5C158]/35 bg-[#231F18] px-2 py-1 text-[11px] font-medium text-[#E5C158] transition-colors hover:bg-[#2F281D] whitespace-nowrap"
          >
            <Camera className="h-3 w-3" />
            <span className="hidden sm:inline">Screenshot</span>
          </button>

          <button
            type="button"
            onClick={() => toggleDrawer('kustomisasi')}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              drawerTab === 'kustomisasi'
                ? 'bg-[#26221C] text-[#E5C158]'
                : 'text-[#C7BEB1] hover:bg-white/6 hover:text-[#F5F1EA]'
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            <span className="hidden md:inline">Kustom</span>
          </button>

          <button
            type="button"
            onClick={() => toggleDrawer('studio')}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              drawerTab === 'studio'
                ? 'bg-[#26221C] text-[#E5C158]'
                : 'text-[#C7BEB1] hover:bg-white/6 hover:text-[#F5F1EA]'
            }`}
          >
            <Sun className="h-3 w-3" />
            <span className="hidden md:inline">Studio</span>
          </button>

          <button
            type="button"
            onClick={() => toggleDrawer('ekspor')}
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              drawerTab === 'ekspor'
                ? 'bg-[#26221C] text-[#E5C158]'
                : 'text-[#C7BEB1] hover:bg-white/6 hover:text-[#F5F1EA]'
            }`}
          >
            <Video className="h-3 w-3" />
            <span className="hidden md:inline">Ekspor</span>
          </button>

          <button
            type="button"
            onClick={onResetCamera}
            title="Atur ulang sudut kamera"
            aria-label="Atur ulang sudut kamera"
            className="rounded-md p-1.5 text-[#A89F92] transition-colors hover:bg-white/6 hover:text-[#F5F1EA]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setDrawerTab(null);
              onToggleCollapse();
            }}
            title="Sembunyikan kontrol (H)"
            aria-label="Sembunyikan kontrol"
            className="rounded-md p-1.5 text-[#A89F92] transition-colors hover:bg-white/6 hover:text-[#F5F1EA]"
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </>
  );
};
