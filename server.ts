import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

function createMediaBetaClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY belum tersedia. Silakan atur kunci API berbayar di panel Settings > Secrets untuk menggunakan Generator Video AI.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      timeout: 300_000,
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });
}

function parseErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403')) {
    return {
      status: 403,
      message:
        'Akses API ditolak atau kunci API tidak valid. Pastikan kunci API berbayar yang aktif telah dipilih di panel Settings > Secrets.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      message:
        'Kuota API habis atau model gemini-omni-1.2-flash membutuhkan kunci API berbayar. Silakan pilih kunci API berbayar di panel Settings > Secrets.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      message:
        'Model gemini-omni-1.2-flash tidak ditemukan pada akun/kunci API saat ini. Pastikan kunci API mendukung Gemini Interactions API (v1beta).',
    };
  }
  if (lower.includes('gemini_api_key')) {
    return { status: 400, message: raw };
  }
  return {
    status: 500,
    message: raw || 'Terjadi kesalahan saat menghasilkan video promosi.',
  };
}

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      hasApiKey: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.post('/api/video/generate', async (req, res) => {
    try {
      const { imageBase64, mimeType, prompt, aspectRatio, duration } = req.body ?? {};

      if (typeof imageBase64 !== 'string' || imageBase64.trim().length < 32) {
        res.status(400).json({ error: 'Gambar sumber diperlukan untuk membuat video promosi.' });
        return;
      }

      const safeAspectRatio = aspectRatio === '9:16' ? '9:16' : '16:9';
      const allowedDurations = new Set(['5s', '6s', '8s', '10s']);
      const safeDuration =
        typeof duration === 'string' && allowedDurations.has(duration) ? duration : '8s';

      const allowedMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
      const safeMimeType =
        typeof mimeType === 'string' && allowedMimes.has(mimeType) ? mimeType : 'image/jpeg';

      const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');

      const safePrompt =
        typeof prompt === 'string' && prompt.trim().length > 0
          ? prompt.trim().slice(0, 1200)
          : 'Ultra-realistic luxury commercial product film of this hardcover wedding photo album resting in a dark obsidian studio bathed in warm golden rim lighting. Smooth slow cinematic camera orbit revealing woven linen cover texture, shimmering embossed gold foil lettering, metallic silver corner protectors, and gentle floating golden light bokeh. High-end commercial cinematography, shallow depth of field, 4K luxury look.';

      const mediaBetaAi = createMediaBetaClient();

      const interaction = await mediaBetaAi.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          input: [
            {
              type: 'image',
              mime_type: safeMimeType,
              data: cleanBase64,
            },
            {
              type: 'text',
              text: safePrompt,
            },
          ],
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: safeAspectRatio,
            duration: safeDuration,
            resolution: '720p',
          },
        },
        { timeout: 300_000 }
      );

      let videoData = interaction.output_video?.data;
      let videoMime = interaction.output_video?.mime_type || 'video/mp4';

      if (!videoData && Array.isArray(interaction.steps)) {
        for (const step of interaction.steps) {
          if (step.type === 'model_output' && Array.isArray(step.content)) {
            for (const block of step.content) {
              if (block.type === 'video' && 'data' in block && typeof block.data === 'string' && block.data) {
                videoData = block.data;
                if ('mime_type' in block && typeof block.mime_type === 'string' && block.mime_type) {
                  videoMime = block.mime_type;
                }
              }
            }
          }
        }
      }

      if (!videoData) {
        res.status(502).json({
          error: `Model tidak mengembalikan data video (status: ${interaction.status ?? 'unknown'}). Silakan coba ulangi dengan prompt yang lebih ringkas.`,
        });
        return;
      }

      const videoBuffer = Buffer.from(videoData, 'base64');
      res.setHeader('Content-Type', videoMime);
      res.setHeader('Content-Length', String(videoBuffer.length));
      res.setHeader('Cache-Control', 'no-store');
      res.send(videoBuffer);
    } catch (err) {
      const { status, message } = parseErrorMessage(err);
      console.error('[api/video/generate] Error:', err);
      res.status(status).json({ error: message });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Lumière Album 3D server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
