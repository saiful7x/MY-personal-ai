import { useEffect, useRef, useState } from 'react';
import { Download, Loader2, Mic, Play, Pause, Square, Trash2, Wand2 } from 'lucide-react';

interface VoiceRecorderBarProps {
  disabled?: boolean;
  isVip?: boolean;
  onTranscriptReady: (text: string) => void;
  onError: (msg: string) => void;
}

function formatSeconds(totalSec: number): string {
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VoiceRecorderBar({
  disabled = false,
  isVip = false,
  onTranscriptReady,
  onError,
}: VoiceRecorderBarProps) {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [playing, setPlaying] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const stopTracks = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (analyserRafRef.current) {
      window.cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setAudioLevel(0);
  };

  useEffect(() => {
    return () => {
      stopTracks();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  const transcribeBlob = async (blob: Blob) => {
    setTranscribing(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          const idx = result.indexOf(',');
          resolve(idx >= 0 ? result.slice(idx + 1) : result);
        };
        reader.onerror = () => reject(new Error('Failed reading audio recording.'));
        reader.readAsDataURL(blob);
      });

      const resp = await fetch('/api/ai/transcribe', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: blob.type || 'audio/webm',
        }),
      });

      const data = (await resp.json()) as { transcript?: string; error?: string };
      if (!resp.ok) {
        onError(data.error || 'Voice transcription failed.');
        return;
      }
      if (data.transcript) {
        onTranscriptReady(data.transcript);
      } else {
        onError('Could not detect speech in the recording. Please speak clearly and try again.');
      }
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to transcribe voice.');
    } finally {
      setTranscribing(false);
    }
  };

  const handleStartRecording = async () => {
    if (disabled || recording || transcribing) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      onError('Microphone access is not supported in this browser.');
      return;
    }

    try {
      if (audioUrl) {
        URL.revokeObjectURL(audioUrl);
        setAudioUrl(null);
        setAudioBlob(null);
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const mimeCandidate = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : 'audio/mp4';

      const recorder = new MediaRecorder(stream, { mimeType: mimeCandidate });
      chunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        stopTracks();
        setRecording(false);
        if (blob.size > 200) {
          const url = URL.createObjectURL(blob);
          setAudioBlob(blob);
          setAudioUrl(url);
          transcribeBlob(blob);
        }
      };

      // Live audio level meter
      try {
        const ctx = new AudioContext();
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        src.connect(analyser);
        const freqData = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(freqData);
          const avg = freqData.reduce((a, b) => a + b, 0) / freqData.length;
          setAudioLevel(Math.min(100, Math.round((avg / 128) * 100)));
          analyserRafRef.current = window.requestAnimationFrame(tick);
        };
        tick();
      } catch {
        // level meter optional
      }

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setElapsedSec(0);
      setRecording(true);

      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    } catch {
      stopTracks();
      onError('Microphone permission denied. Please allow microphone access to record voice.');
    }
  };

  const handleStopAndTranscribe = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const handleTogglePlay = () => {
    if (!audioElRef.current) return;
    if (playing) {
      audioElRef.current.pause();
      setPlaying(false);
    } else {
      audioElRef.current.play().catch(() => {});
      setPlaying(true);
    }
  };

  const handleClearAudio = () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
    }
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    setAudioUrl(null);
    setAudioBlob(null);
    setPlaying(false);
    setElapsedSec(0);
  };

  const handleDownloadClip = () => {
    if (!audioUrl) return;
    const a = document.createElement('a');
    a.href = audioUrl;
    a.download = `saiful69x-voice-${Date.now()}.webm`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {!recording ? (
        <button
          type="button"
          onClick={handleStartRecording}
          disabled={disabled || transcribing}
          title="Record voice & convert speech to text"
          className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 ${
            isVip
              ? 'bg-amber-500/12 border-amber-500/40 text-amber-200 hover:bg-amber-500/20'
              : 'bg-[#0B0F17] border-slate-700 text-slate-200 hover:border-emerald-500/60 hover:text-emerald-300'
          }`}
        >
          {transcribing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Transcribing...
            </>
          ) : (
            <>
              <Mic className="w-3.5 h-3.5" />
              Voice Input
            </>
          )}
        </button>
      ) : (
        <div className="inline-flex items-center gap-2.5 h-9 px-3 rounded-lg border border-rose-500/50 bg-rose-950/40 text-xs">
          <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
          <span className="font-mono text-rose-200 tabular-nums">
            {formatSeconds(elapsedSec)}
          </span>
          <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-rose-400 transition-all duration-75"
              style={{ width: `${Math.max(10, audioLevel)}%` }}
            />
          </div>
          <button
            type="button"
            onClick={handleStopAndTranscribe}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold whitespace-nowrap cursor-pointer"
          >
            <Square className="w-3 h-3 fill-current" />
            Stop & Text
          </button>
        </div>
      )}

      {audioUrl && audioBlob && !recording && (
        <div className="inline-flex items-center gap-1.5 h-9 px-2.5 rounded-lg border border-slate-800 bg-[#0B0F17] text-xs text-slate-300">
          <audio
            ref={audioElRef}
            src={audioUrl}
            onEnded={() => setPlaying(false)}
            className="hidden"
          />
          <button
            type="button"
            onClick={handleTogglePlay}
            aria-label={playing ? 'Pause voice recording' : 'Play voice recording'}
            className="p-1 rounded hover:bg-slate-800 text-emerald-300 cursor-pointer"
          >
            {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>
          <span className="font-mono text-[11px] text-slate-400 tabular-nums">
            {formatSeconds(elapsedSec)}
          </span>
          <button
            type="button"
            onClick={() => transcribeBlob(audioBlob)}
            disabled={transcribing}
            title="Re-transcribe voice clip"
            className="p-1 rounded hover:bg-slate-800 text-sky-300 cursor-pointer disabled:opacity-50"
          >
            <Wand2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleDownloadClip}
            title="Download voice clip"
            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleClearAudio}
            title="Remove recording"
            className="p-1 rounded hover:bg-slate-800 text-slate-500 hover:text-rose-400 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
