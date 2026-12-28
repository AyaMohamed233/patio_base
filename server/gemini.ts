import { GoogleGenAI, Modality } from '@google/genai';
import type { LiveServerMessage } from '@google/genai';
import { GEMINI_MODEL, SYSTEM_INSTRUCTION } from '../constants.ts';

let cachedLiveAi: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

export function getLiveAi(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  if (!cachedLiveAi || cachedApiKey !== apiKey) {
    cachedLiveAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedApiKey = apiKey;
  }

  return cachedLiveAi;
}

export interface LiveSessionCallbacks {
  onopen: () => void;
  onmessage: (message: LiveServerMessage) => void;
  onerror: (err: unknown) => void;
  onclose: (event: { code?: number; reason?: string }) => void;
}

export async function createLiveSession(callbacks: LiveSessionCallbacks) {
  const liveAi = getLiveAi();

  return liveAi.live.connect({
    model: GEMINI_MODEL,
    config: {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Puck' },
        },
      },
      systemInstruction: SYSTEM_INSTRUCTION,
    },
    callbacks: {
      onopen: callbacks.onopen,
      onmessage: callbacks.onmessage,
      onerror: (err) => callbacks.onerror(err),
      onclose: (event) =>
        callbacks.onclose({
          code: event?.code,
          reason: event?.reason,
        }),
    },
  });
}
