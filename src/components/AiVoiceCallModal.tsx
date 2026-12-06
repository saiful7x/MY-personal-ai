import { useEffect, useRef, useState } from 'react';
import {
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Radio,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import type { StudioGlobalConfig, StudioSessionState } from '../types/studio';
import { getLiveCallWsUrl } from '../utils/apiUrl';

interface AiVoiceCallModalProps {
  isOpen: boolean;
  config: StudioGlobalConfig;
  onSessionUpdated: (session: StudioSessionState) => void;
  onClose: () => void;
}

function formatCallTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function base64ToFloat32Pcm(base64: string): Float32Array {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(bytes.length / 2);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true) / 32768;
  }
  return samples;
}

function float32ToBase64Pcm16(input: Float32Array): string {
  const buf = new ArrayBuffer(input.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  let binary = '';
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function AiVoiceCallModal({
  isOpen,
  config,
  onSessionUpdated,
  onClose,
}: AiVoiceCallModalProps) {
  const [callMode, setCallMode] = useState<'turn' | 'live'>('turn');
  const [voiceName, setVoiceName] = useState('Zephyr');
  const [callActive, setCallActive] = useState(false);
  const [callSeconds, setCallSeconds] = useState(0);
  const [listening, setListening] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [statusText, setStatusText] = useState('Ready to call your personal AI');
  const [transcriptLog, setTranscriptLog] = useState<
    Array<{ role: 'user' | 'assistant'; content: string }>
  >([]);

  const timerRef = useRef<number | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const mutedRef = useRef(false);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const cleanupCallResources = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    recorderRef.current = null;

    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    if (outputCtxRef.current) {
      outputCtxRef.current.close().catch(() => {});
      outputCtxRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }
    setCallActive(false);
    setListening(false);
    setProcessing(false);
    setSpeaking(false);
  };

  useEffect(() => {
    if (!isOpen) cleanupCallResources();
    return () => cleanupCallResources();
  }, [isOpen]);

  if (!isOpen) return null;

  const startCallTimer = () => {
    setCallSeconds(0);
    if (timerRef.current) window.clearInterval(timerRef.current);
    timerRef.current = window.setInterval(() => {
      setCallSeconds((s) => s + 1);
    }, 1000);
  };

  const handleStartTurnCall = async () => {
    setCallActive(true);
    setStatusText(`Connected with ${config.aiName} — Tap Mic to speak`);
    startCallTimer();
  };

  const handleStartLiveWsCall = async () => {
    try {
      setStatusText('Connecting real-time live audio stream...');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const ws = new WebSocket(getLiveCallWsUrl());
      wsRef.current = ws;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      ws.onmessage = (ev) => {
        const msg = JSON.parse(ev.data) as {
          ready?: boolean;
          audio?: string;
          inputTranscript?: string;
          outputTranscript?: string;
          interrupted?: boolean;
          error?: string;
        };

        if (msg.error) {
          setStatusText(`Switched to Tap-to-Speak (${msg.error})`);
          cleanupCallResources();
          setCallMode('turn');
          handleStartTurnCall();
          return;
        }
        if (msg.ready) {
          setCallActive(true);
          setListening(true);
          setStatusText('Live Voice Call Connected — Speak naturally!');
          startCallTimer();
        }
        if (msg.inputTranscript) {
          setTranscriptLog((prev) => [...prev, { role: 'user', content: msg.inputTranscript! }]);
        }
        if (msg.outputTranscript) {
          setTranscriptLog((prev) => [...prev, { role: 'assistant', content: msg.outputTranscript! }]);
        }
        if (msg.interrupted && outputCtxRef.current) {
          nextStartTimeRef.current = outputCtxRef.current.currentTime;
          setSpeaking(false);
        }
        if (msg.audio && outputCtxRef.current) {
          setSpeaking(true);
          const pcm = base64ToFloat32Pcm(msg.audio);
          const audioBuf = outputCtxRef.current.createBuffer(1, pcm.length, 24000);
          audioBuf.copyToChannel(new Float32Array(pcm), 0);
          const src = outputCtxRef.current.createBufferSource();
          src.buffer = audioBuf;
          src.connect(outputCtxRef.current.destination);
          const startAt = Math.max(outputCtxRef.current.currentTime, nextStartTimeRef.current);
          src.start(startAt);
          nextStartTimeRef.current = startAt + audioBuf.duration;
          src.onended = () => {
            if (outputCtxRef.current && outputCtxRef.current.currentTime >= nextStartTimeRef.current - 0.05) {
              setSpeaking(false);
            }
          };
        }
      };

      ws.onerror = () => {
        setStatusText('Live WebSocket unavailable here — using Tap-to-Speak Call mode.');
        cleanupCallResources();
        setCallMode('turn');
        handleStartTurnCall();
      };

      const source = inputCtx.createMediaStreamSource(stream);
      const processor = inputCtx.createScriptProcessor(4096, 1, 1);
      source.connect(processor);
      processor.connect(inputCtx.destination);
      processor.onaudioprocess = (e) => {
        if (mutedRef.current || ws.readyState !== WebSocket.OPEN) return;
        const base64 = float32ToBase64Pcm16(e.inputBuffer.getChannelData(0));
        ws.send(JSON.stringify({ audio: base64 }));
      };
    } catch {
      setStatusText('Microphone permission required for AI Calling.');
    }
  };

  const handleToggleTalkTurn = async () => {
    if (listening && recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
      return;
    }

    if (processing) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      const rec = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setListening(false);
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        if (blob.size < 250) return;

        setProcessing(true);
        setStatusText(`${config.aiName} is listening & replying...`);
        try {
          const audioBase64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              const res = typeof reader.result === 'string' ? reader.result : '';
              const i = res.indexOf(',');
              resolve(i >= 0 ? res.slice(i + 1) : res);
            };
            reader.onerror = () => reject(new Error('Audio read error'));
            reader.readAsDataURL(blob);
          });

          const resp = await fetch('/api/ai/voice-call-turn', {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'XMLHttpRequest',
            },
            body: JSON.stringify({
              audioBase64,
              mimeType: blob.type || 'audio/webm',
              history: transcriptLog.slice(-10),
              voiceName,
            }),
          });

          const data = (await resp.json()) as {
            userTranscript?: string;
            replyText?: string;
            audioBase64?: string;
            session?: StudioSessionState;
            error?: string;
          };

          if (!resp.ok) {
            setStatusText(data.error || 'Voice call turn failed.');
            return;
          }

          if (data.session) onSessionUpdated(data.session);
          if (data.userTranscript && data.replyText) {
            setTranscriptLog((prev) => [
              ...prev,
              { role: 'user', content: data.userTranscript! },
              { role: 'assistant', content: data.replyText! },
            ]);
          }

          if (data.audioBase64) {
            if (audioElRef.current) audioElRef.current.pause();
            const audio = new Audio(`data:audio/wav;base64,${data.audioBase64}`);
            audioElRef.current = audio;
            setSpeaking(true);
            setStatusText(`${config.aiName} is speaking...`);
            audio.onended = () => {
              setSpeaking(false);
              setStatusText('Tap Mic to reply');
            };
            await audio.play();
          } else {
            setStatusText('Tap Mic to reply');
          }
        } catch {
          setStatusText('Network error during voice call.');
        } finally {
          setProcessing(false);
        }
      };

      recorderRef.current = rec;
      rec.start(200);
      setListening(true);
      setStatusText('Listening... Tap Stop when done speaking');
    } catch {
      setStatusText('Allow microphone permission to speak.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="max-w-md w-full rounded-3xl border border-amber-400/40 bg-gradient-to-b from-[#1A1612] via-[#10121B] to-[#080A10] p-6 space-y-5 shadow-[0_0_50px_rgba(245,158,11,0.16)]">
        {/* Header */}
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
            <Radio className="w-3.5 h-3.5" />
            VIP AI Voice Call
          </span>
          <button
            type="button"
            onClick={() => {
              cleanupCallResources();
              onClose();
            }}
            aria-label="Close voice call"
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Caller Identity Orb */}
        <div className="text-center space-y-2 py-2">
          <div
            className={`w-24 h-24 mx-auto rounded-full border-2 flex items-center justify-center transition-all ${
              speaking
                ? 'border-amber-300 bg-amber-500/20 shadow-[0_0_32px_rgba(251,191,36,0.45)] scale-105'
                : listening
                ? 'border-emerald-400 bg-emerald-500/20 shadow-[0_0_24px_rgba(16,185,129,0.35)]'
                : 'border-amber-500/40 bg-[#121521]'
            }`}
          >
            {speaking ? (
              <Volume2 className="w-9 h-9 text-amber-300" />
            ) : (
              <PhoneCall className="w-9 h-9 text-amber-300" />
            )}
          </div>
          <h2 className="text-lg font-bold text-amber-50">{config.aiName}</h2>
          <p className="font-mono text-xs text-amber-300 tabular-nums">
            {callActive ? formatCallTime(callSeconds) : 'VIP Direct Audio Line'}
          </p>
          <p className="text-xs text-slate-400">{statusText}</p>
        </div>

        {/* Mode & Voice Selectors */}
        {!callActive && (
          <div className="grid grid-cols-2 gap-2 text-xs">
            <select
              value={callMode}
              onChange={(e) => setCallMode(e.target.value as 'turn' | 'live')}
              className="bg-[#0B0D14] border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
            >
              <option value="turn">Tap-to-Speak Call (HD)</option>
              <option value="live">Real-Time Live Stream</option>
            </select>
            <select
              value={voiceName}
              onChange={(e) => setVoiceName(e.target.value)}
              className="bg-[#0B0D14] border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
            >
              <option value="Zephyr">Voice: Zephyr</option>
              <option value="Kore">Voice: Kore</option>
              <option value="Puck">Voice: Puck</option>
              <option value="Charon">Voice: Charon</option>
              <option value="Fenrir">Voice: Fenrir</option>
            </select>
          </div>
        )}

        {/* Live Call Transcript Log */}
        {transcriptLog.length > 0 && (
          <div className="max-h-36 overflow-y-auto term-scroll rounded-xl border border-slate-800 bg-[#090B11] p-3 space-y-2">
            {transcriptLog.slice(-6).map((item, idx) => (
              <p
                key={idx}
                className={`text-xs ${
                  item.role === 'user' ? 'text-emerald-300' : 'text-amber-100'
                }`}
              >
                <strong>{item.role === 'user' ? 'You: ' : `${config.aiName}: `}</strong>
                {item.content}
              </p>
            ))}
          </div>
        )}

        {/* Call Controls */}
        {!callActive ? (
          <button
            type="button"
            onClick={callMode === 'live' ? handleStartLiveWsCall : handleStartTurnCall}
            className="w-full py-3.5 px-5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-105 text-sm font-bold text-slate-950 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <PhoneCall className="w-4 h-4" />
            Start AI Voice Call
          </button>
        ) : (
          <div className="flex items-center justify-center gap-4 pt-1">
            {callMode === 'turn' ? (
              <button
                type="button"
                onClick={handleToggleTalkTurn}
                disabled={processing}
                className={`h-14 px-6 rounded-2xl font-bold text-xs inline-flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50 ${
                  listening
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-gradient-to-r from-amber-400 to-yellow-400 text-slate-950'
                }`}
              >
                {processing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Replying...
                  </>
                ) : listening ? (
                  <>
                    <Square className="w-4 h-4 fill-current" />
                    Stop & Send
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" />
                    Tap to Speak
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                className={`w-14 h-14 rounded-full border flex items-center justify-center cursor-pointer ${
                  muted
                    ? 'bg-rose-950/60 border-rose-500 text-rose-300'
                    : 'bg-slate-800 border-slate-700 text-slate-100'
                }`}
                title={muted ? 'Unmute Mic' : 'Mute Mic'}
              >
                {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>
            )}

            <button
              type="button"
              onClick={cleanupCallResources}
              className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center cursor-pointer"
              title="End Call"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
