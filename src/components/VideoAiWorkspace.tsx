import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { REFERENCE_ALBUM_IMAGE } from '../types';

interface VideoAiWorkspaceProps {
  capturedSnapshotUrl: string | null;
  onCaptureFrom3D: () => void;
  defaultAspectRatio: '9:16' | '16:9';
}

interface MotionPreset {
  id: string;
  label: string;
  prompt: string;
}

const MOTION_PRESETS: MotionPreset[] = [
  {
    id: 'golden-orbit',
    label: 'Orbit Emas Mewah',
    prompt:
      'Ultra-realistic luxury commercial product film of this hardcover wedding photo album in an elegant dark obsidian studio bathed in warm golden rim lighting. Smooth slow cinematic camera orbit revealing fine woven linen texture, gleaming embossed gold foil lettering, metallic corner protectors, and soft warm light bokeh. Shallow depth of field, high-end commercial cinematography.',
  },
  {
    id: 'foil-shimmer',
    label: 'Kilau Cahaya Menyapu Foil',
    prompt:
      'Photorealistic macro luxury commercial video of this wedding photo album. A warm golden beam of studio light glides smoothly across the woven linen cover, making the embossed gold foil branches and calligraphy shimmer realistically while the camera slowly pushes in with shallow depth of field.',
  },
  {
    id: 'gentle-open',
    label: 'Buka Sampul Sinematik',
    prompt:
      'Hyper-realistic luxury promotional product video of this hardcover wedding photo album resting in a refined dark studio with warm golden spotlighting. The camera gracefully glides upward as the thick hardcover gently lifts and opens to reveal premium lay-flat archival wedding pages inside.',
  },
  {
    id: 'wood-natural',
    label: 'Suasana Hangat Natural',
    prompt:
      'Realistic commercial showcase video preserving this wedding photo album on its warm natural wooden surface, illuminated by soft golden hour window light with gentle swaying leaf shadows. Smooth slow dolly-in camera motion highlighting the embossed gold foil cover and thick flush-mount pages.',
  },
];

async function urlToBase64(url: string): Promise<{ base64: string; mimeType: string }> {
  if (url.startsWith('data:')) {
    const match = url.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
    if (match) {
      return { mimeType: match[1], base64: match[2] };
    }
  }
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error('Gagal membaca file gambar sumber.');
  }
  const blob = await resp.blob();
  const mimeType = blob.type || 'image/jpeg';
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal mengonversi gambar ke base64.'));
    reader.readAsDataURL(blob);
  });
  const base64 = dataUrl.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  return { base64, mimeType };
}

export const VideoAiWorkspace: React.FC<VideoAiWorkspaceProps> = ({
  capturedSnapshotUrl,
  onCaptureFrom3D,
  defaultAspectRatio,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string>(
    capturedSnapshotUrl || REFERENCE_ALBUM_IMAGE
  );
  const [sourceLabel, setSourceLabel] = useState<string>(
    capturedSnapshotUrl ? 'Tangkapan Studio 3D' : 'Foto Referensi Album'
  );
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9'>(defaultAspectRatio);
  const [duration, setDuration] = useState<'5s' | '8s' | '10s'>('8s');
  const [selectedPresetId, setSelectedPresetId] = useState<string>(MOTION_PRESETS[0].id);
  const [prompt, setPrompt] = useState<string>(MOTION_PRESETS[0].prompt);

  const [isGenerating, setIsGenerating] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Sync when user sends a fresh 3D snapshot into Video AI
  useEffect(() => {
    if (capturedSnapshotUrl) {
      setSourcePreviewUrl(capturedSnapshotUrl);
      setSourceLabel('Tangkapan Studio 3D');
    }
  }, [capturedSnapshotUrl]);

  // Clean up object URLs on unmount/replacement
  useEffect(() => {
    return () => {
      if (generatedVideoUrl && generatedVideoUrl.startsWith('blob:')) {
        URL.revokeObjectURL(generatedVideoUrl);
      }
    };
  }, [generatedVideoUrl]);

  // Elapsed timer during video generation
  useEffect(() => {
    if (!isGenerating) {
      setElapsedSec(0);
      return;
    }
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isGenerating]);

  const handleFileSelect = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMessage('Mohon unggah file gambar berformat JPG, PNG, atau WebP.');
      return;
    }
    setErrorMessage(null);
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      if (result) {
        setSourcePreviewUrl(result);
        setSourceLabel(file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  const handlePresetClick = (preset: MotionPreset) => {
    setSelectedPresetId(preset.id);
    setPrompt(preset.prompt);
  };

  const handleGenerateVideo = async () => {
    setErrorMessage(null);
    setIsGenerating(true);

    try {
      const { base64, mimeType } = await urlToBase64(sourcePreviewUrl);

      const response = await fetch('/api/video/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          prompt,
          aspectRatio,
          duration,
        }),
      });

      if (!response.ok) {
        let serverErr = `Permintaan gagal (HTTP ${response.status})`;
        try {
          const payload = await response.json();
          if (payload?.error) serverErr = payload.error;
        } catch {
          // fallback to status message
        }
        throw new Error(serverErr);
      }

      const videoBlob = await response.blob();
      if (!videoBlob || videoBlob.size === 0) {
        throw new Error('Server mengembalikan file video kosong.');
      }

      if (generatedVideoUrl && generatedVideoUrl.startsWith('blob:')) {
        URL.revokeObjectURL(generatedVideoUrl);
      }
      const nextUrl = URL.createObjectURL(videoBlob);
      setGeneratedVideoUrl(nextUrl);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal membuat video promosi AI.'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="studio-scroll h-full w-full overflow-y-auto bg-[#0B0A09] px-6 pt-20 pb-10">
      <div className="mx-auto grid max-w-[1200px] grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
        {/* Left Column: Source Photo & Video Direction Controls */}
        <section className="flex flex-col gap-6 lg:col-span-5">
          <div>
            <h1 className="font-serif text-3xl font-medium tracking-tight text-[#F7F2E8] [text-wrap:balance]">
              Animasikan Foto Menjadi Video Promosi
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#A89F92]">
              Unggah foto produk album Anda atau gunakan foto referensi untuk menghasilkan video
              komersial fotorealistis dalam format 9:16 maupun 16:9.
            </p>
          </div>

          {/* Source Image Selector */}
          <div className="rounded-xl border border-white/10 bg-[#141210] p-4">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium text-[#E5DDD0]">Gambar Sumber</span>
              <span className="max-w-[180px] truncate text-xs text-[#9F9689]">{sourceLabel}</span>
            </div>

            <div className="flex items-center gap-4">
              <div className="h-24 w-28 shrink-0 overflow-hidden rounded-lg border border-white/10 bg-[#0B0A09]">
                <img
                  src={sourcePreviewUrl}
                  alt="Pratinjau gambar sumber video promosi"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>

              <div className="flex flex-1 flex-col gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    handleFileSelect(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center justify-center gap-2 rounded-lg border border-white/14 bg-[#1E1B17] px-3 py-2 text-xs font-medium text-[#F5F1EA] transition-colors hover:border-[#E5C158]/60 whitespace-nowrap"
                >
                  <Upload className="h-3.5 w-3.5 text-[#E5C158]" />
                  <span>Unggah Foto Baru</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSourcePreviewUrl(REFERENCE_ALBUM_IMAGE);
                      setSourceLabel('Foto Referensi Album');
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0A09] px-2.5 py-1.5 text-[11px] text-[#C7BEB1] transition-colors hover:border-white/25 hover:text-[#F5F1EA] whitespace-nowrap"
                  >
                    <ImageIcon className="h-3 w-3" />
                    <span>Foto Asli</span>
                  </button>
                  <button
                    type="button"
                    onClick={onCaptureFrom3D}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0A09] px-2.5 py-1.5 text-[11px] text-[#C7BEB1] transition-colors hover:border-[#E5C158]/50 hover:text-[#E5C158] whitespace-nowrap"
                  >
                    <Camera className="h-3 w-3" />
                    <span>Ambil dari 3D</span>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Format Ratio & Duration */}
          <div className="grid grid-cols-2 gap-4 rounded-xl border border-white/10 bg-[#141210] p-4">
            <div>
              <span className="mb-2 block text-xs font-medium text-[#E5DDD0]">Rasio Video</span>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-[#0B0A09] p-1">
                {(['9:16', '16:9'] as const).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setAspectRatio(ar)}
                    className={`rounded-md py-1.5 font-mono text-xs font-medium transition-colors tabular-nums ${
                      aspectRatio === ar
                        ? 'bg-[#D4AF37] text-[#0B0A09]'
                        : 'text-[#A89F92] hover:text-[#F5F1EA]'
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-[#8A8174]">
                {aspectRatio === '9:16' ? 'Vertikal · Reels / TikTok' : 'Lanskap · YouTube / Web'}
              </p>
            </div>

            <div>
              <span className="mb-2 block text-xs font-medium text-[#E5DDD0]">Durasi Klip</span>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0B0A09] p-1">
                {(['5s', '8s', '10s'] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDuration(d)}
                    className={`rounded-md py-1.5 font-mono text-xs font-medium transition-colors tabular-nums ${
                      duration === d
                        ? 'bg-[#26221C] text-[#E5C158]'
                        : 'text-[#A89F92] hover:text-[#F5F1EA]'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-[#8A8174]">Resolusi HD 720p</p>
            </div>
          </div>

          {/* Cinematic Motion Presets & Prompt */}
          <div className="rounded-xl border border-white/10 bg-[#141210] p-4">
            <span className="mb-2 block text-xs font-medium text-[#E5DDD0]">
              Gaya Gerakan Kamera Promosi
            </span>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {MOTION_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handlePresetClick(preset)}
                  className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors whitespace-nowrap ${
                    selectedPresetId === preset.id
                      ? 'border-[#E5C158] bg-[#26221C] text-[#F5F1EA]'
                      : 'border-white/10 bg-[#0B0A09] text-[#A89F92] hover:text-[#F5F1EA]'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <label className="mb-1 block text-[11px] text-[#9F9689]">
              Arahan Adegan & Pencahayaan
            </label>
            <textarea
              rows={4}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              className="w-full resize-none rounded-lg border border-white/12 bg-[#0B0A09] p-3 text-xs leading-relaxed text-[#F5F1EA] focus:border-[#E5C158] focus:outline-none"
            />
          </div>

          {/* Error Feedback */}
          {errorMessage && (
            <div className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-950/35 p-4 text-xs leading-relaxed text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <div className="flex-1">
                <p className="font-medium text-red-100">Pembuatan Video Belum Berhasil</p>
                <p className="mt-1 text-red-200/85">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* Primary Generate Button */}
          <button
            type="button"
            disabled={isGenerating}
            onClick={handleGenerateVideo}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4AF37] px-5 py-3 text-sm font-semibold text-[#0B0A09] transition-colors hover:bg-[#E5C158] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="font-mono tabular-nums">
                  Merender Video Promosi... ({elapsedSec}d)
                </span>
              </>
            ) : (
              <>
                <Film className="h-4 w-4" />
                <span>Buat Video Promosi AI ({aspectRatio})</span>
              </>
            )}
          </button>
        </section>

        {/* Right Column: Screening Monitor & Video Download */}
        <section className="lg:col-span-7">
          <div className="flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#141210]">
            <div className="flex items-center justify-between border-b border-white/8 px-5 py-3.5">
              <div className="flex items-center gap-2 text-xs text-[#C7BEB1]">
                <span className="font-medium text-[#F5F1EA]">Layar Pratinjau Video</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{aspectRatio}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{duration}</span>
              </div>

              {generatedVideoUrl && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleGenerateVideo}
                    disabled={isGenerating}
                    className="flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#1B1815] px-3 py-1.5 text-xs text-[#D6CEC2] transition-colors hover:text-[#F5F1EA] whitespace-nowrap"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Render Ulang</span>
                  </button>
                  <a
                    href={generatedVideoUrl}
                    download={`lumiere-promo-${aspectRatio.replace(':', 'x')}.mp4`}
                    className="flex items-center gap-1.5 rounded-lg bg-[#D4AF37] px-3.5 py-1.5 text-xs font-semibold text-[#0B0A09] transition-colors hover:bg-[#E5C158] whitespace-nowrap"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Unduh MP4</span>
                  </a>
                </div>
              )}
            </div>

            {/* Viewport Stage */}
            <div className="flex min-h-[480px] items-center justify-center bg-[#080706] p-6">
              {isGenerating ? (
                <div className="flex max-w-sm flex-col items-center text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#E5C158]/30 bg-[#1A1610]">
                    <Loader2 className="h-6 w-6 animate-spin text-[#E5C158]" />
                  </div>
                  <h2 className="mt-4 font-serif text-2xl text-[#F5F1EA]">
                    Menyusun Animasi Sinematik
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-[#9F9689]">
                    Model video sedang menganalisis tekstur linen, kilau foil emas, dan arah kamera.
                    Proses ini biasanya memakan waktu 30–90 detik.
                  </p>
                  <p className="mt-4 font-mono text-xs text-[#E5C158] tabular-nums">
                    Waktu berjalan: {elapsedSec} detik
                  </p>
                </div>
              ) : generatedVideoUrl ? (
                <video
                  key={generatedVideoUrl}
                  src={generatedVideoUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className={`rounded-lg border border-white/10 bg-black shadow-2xl ${
                    aspectRatio === '9:16'
                      ? 'max-h-[560px] aspect-[9/16]'
                      : 'w-full max-w-[680px] aspect-video'
                  }`}
                />
              ) : (
                <div className="flex flex-col items-center text-center">
                  <div
                    className={`relative overflow-hidden rounded-lg border border-white/12 bg-[#12100E] ${
                      aspectRatio === '9:16'
                        ? 'h-[420px] w-[236px]'
                        : 'aspect-video w-full max-w-[540px]'
                    }`}
                  >
                    <img
                      src={sourcePreviewUrl}
                      alt="Bingkai awal video promosi"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover opacity-80"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B0A09]/85 via-transparent to-transparent" />
                    <div className="absolute inset-x-4 bottom-4 text-center">
                      <p className="font-serif text-lg text-[#F5F1EA]">Bingkai Awal Siap</p>
                      <p className="mt-0.5 text-[11px] text-[#C7BEB1]">
                        Klik tombol Buat Video Promosi AI untuk mulai menganimasikan foto ini.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
