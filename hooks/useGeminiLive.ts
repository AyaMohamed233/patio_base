import { useState, useRef, useEffect, useCallback } from 'react';
import { ConnectionState } from '../types';
import { createPcmBlob, decodeAudioData, base64ToUint8Array } from '../services/audioUtils';

interface ServerLiveMessage {
  type: 'ready' | 'audio' | 'interrupted' | 'error';
  data?: string;
  message?: string;
}

export const useGeminiLive = () => {
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.DISCONNECTED);
  const [error, setError] = useState<string | null>(null);

  // Audio Contexts and Nodes
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputContextRef = useRef<AudioContext | null>(null);
  const outputContextRef = useRef<AudioContext | null>(null);
  const inputSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const outputNodeRef = useRef<GainNode | null>(null);
  const outputAnalyserRef = useRef<AnalyserNode | null>(null);

  // Connection Refs
  const wsRef = useRef<WebSocket | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isDisconnectingRef = useRef<boolean>(false);

  const disconnect = useCallback(() => {
    if (isDisconnectingRef.current) return;
    isDisconnectingRef.current = true;

    try {
      // Close WebSocket connection
      if (wsRef.current) {
        const ws = wsRef.current;
        wsRef.current = null;
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close();
        }
      }

      // Stop audio input pipeline
      if (processorRef.current) {
        processorRef.current.onaudioprocess = null;
        try {
          processorRef.current.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        processorRef.current = null;
      }

      if (inputSourceRef.current) {
        try {
          inputSourceRef.current.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        inputSourceRef.current = null;
      }

      if (mediaStreamRef.current) {
        mediaStreamRef.current.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
      }

      // Stop all scheduled audio sources
      sourcesRef.current.forEach((source) => {
        try {
          source.stop();
        } catch {
          // Ignore already-stopped sources
        }
      });
      sourcesRef.current.clear();
      nextStartTimeRef.current = 0;

      // Close Audio Contexts
      if (inputContextRef.current) {
        void inputContextRef.current.close();
        inputContextRef.current = null;
      }
      if (outputContextRef.current) {
        void outputContextRef.current.close();
        outputContextRef.current = null;
      }
      outputNodeRef.current = null;
      outputAnalyserRef.current = null;

      setConnectionState(ConnectionState.DISCONNECTED);
    } finally {
      isDisconnectingRef.current = false;
    }
  }, []);

  useEffect(() => {
    return () => {
      disconnect();
    };
  }, [disconnect]);

  const connect = useCallback(async () => {
    setConnectionState(ConnectionState.CONNECTING);
    setError(null);

    try {
      // 1. Setup Audio Input
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      inputContextRef.current = new AudioCtx({ sampleRate: 16000 });
      if (inputContextRef.current.state === 'suspended') {
        await inputContextRef.current.resume();
      }
      inputSourceRef.current = inputContextRef.current.createMediaStreamSource(stream);
      processorRef.current = inputContextRef.current.createScriptProcessor(4096, 1, 1);

      // 2. Setup Audio Output
      outputContextRef.current = new AudioCtx({ sampleRate: 24000 });
      if (outputContextRef.current.state === 'suspended') {
        await outputContextRef.current.resume();
      }
      outputNodeRef.current = outputContextRef.current.createGain();
      outputAnalyserRef.current = outputContextRef.current.createAnalyser();
      outputAnalyserRef.current.fftSize = 256;
      outputNodeRef.current.connect(outputAnalyserRef.current);
      outputAnalyserRef.current.connect(outputContextRef.current.destination);

      // 3. Connect to server-side Gemini Live WebSocket proxy
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/api/live`);
      wsRef.current = ws;

      ws.onmessage = async (event: MessageEvent) => {
        if (typeof event.data !== 'string') return;

        let message: ServerLiveMessage;
        try {
          message = JSON.parse(event.data) as ServerLiveMessage;
        } catch {
          return;
        }

        if (message.type === 'ready') {
          setConnectionState(ConnectionState.CONNECTED);

          // Connect input pipeline once server Live session is ready
          if (inputSourceRef.current && processorRef.current && inputContextRef.current) {
            inputSourceRef.current.connect(processorRef.current);
            processorRef.current.connect(inputContextRef.current.destination);

            processorRef.current.onaudioprocess = (e) => {
              const activeWs = wsRef.current;
              if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return;

              const inputData = e.inputBuffer.getChannelData(0);
              const pcmBlob = createPcmBlob(inputData);
              activeWs.send(
                JSON.stringify({
                  type: 'audio',
                  data: pcmBlob.data,
                })
              );
            };
          }
          return;
        }

        if (message.type === 'audio' && message.data && outputContextRef.current && outputNodeRef.current) {
          nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outputContextRef.current.currentTime);

          const audioBytes = base64ToUint8Array(message.data);
          const audioBuffer = await decodeAudioData(audioBytes, outputContextRef.current, 24000);

          if (!outputContextRef.current || !outputNodeRef.current) return;

          const source = outputContextRef.current.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(outputNodeRef.current);

          source.addEventListener('ended', () => {
            sourcesRef.current.delete(source);
          });

          source.start(nextStartTimeRef.current);
          nextStartTimeRef.current += audioBuffer.duration;
          sourcesRef.current.add(source);
          return;
        }

        if (message.type === 'interrupted') {
          sourcesRef.current.forEach((source) => {
            try {
              source.stop();
            } catch {
              // Ignore already-stopped sources
            }
          });
          sourcesRef.current.clear();
          nextStartTimeRef.current = 0;
          return;
        }

        if (message.type === 'error') {
          setError(message.message || 'Connection error.');
          disconnect();
        }
      };

      ws.onerror = () => {
        if (!isDisconnectingRef.current) {
          setError('Connection error.');
          disconnect();
        }
      };

      ws.onclose = () => {
        if (!isDisconnectingRef.current) {
          disconnect();
        }
      };
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to connect to microphone or API.';
      console.error('Connection failed:', err);
      setError(message);
      setConnectionState(ConnectionState.ERROR);
      disconnect();
    }
  }, [disconnect]);

  return {
    connect,
    disconnect,
    connectionState,
    error,
    analyser: outputAnalyserRef.current,
  };
};