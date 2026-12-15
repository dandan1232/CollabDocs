"use client";

import { Headphones, Mic, Square, Trash2 } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { recordVoice } from "@/lib/voice-recording";
import "./film-voice.css";

// Decode the clip once when playback starts. The preview clock keeps advancing
// while decoding, so read its latest offset right before starting the source.
export function useVoicePlayback(
  voice: Blob | undefined,
  playing: boolean,
  offset: number,
  onEnded?: () => void,
  limit = Infinity,
) {
  const [failed, setFailed] = useState<Blob>();
  const position = useEffectEvent(() => offset);
  const finish = useEffectEvent(() => onEnded?.());
  useEffect(() => {
    if (!playing || !voice) return;
    let closed = false;
    let context: AudioContext | undefined;
    async function play(clip: Blob) {
      try {
        context = new AudioContext();
        await context.resume();
        const decoded = await context.decodeAudioData(await clip.arrayBuffer());
        if (closed) return;
        setFailed(undefined);
        const start = Math.max(0, position());
        const length = Math.min(decoded.duration, limit) - start;
        if (length <= 0) return finish();
        const source = context.createBufferSource();
        source.buffer = decoded;
        source.connect(context.destination);
        source.onended = () => {
          if (!closed) finish();
        };
        source.start(0, start, length);
      } catch {
        if (!closed) {
          setFailed(clip);
          finish();
        }
      }
    }
    void play(voice);
    return () => {
      closed = true;
      void context?.close();
    };
  }, [voice, playing, limit]);
  return voice && voice === failed
    ? "配音播放失败，请检查声音权限或重新录制。"
    : null;
}

function Listen({ voice, duration }: { voice: Blob; duration: number }) {
  const [listening, setListening] = useState(false);
  const error = useVoicePlayback(
    voice,
    listening,
    0,
    () => setListening(false),
    duration,
  );
  return (
    <>
      <button type="button" onClick={() => setListening(!listening)}>
        {listening ? <Square size={14} /> : <Headphones size={15} />}
        {listening ? "停止试听" : "试听"}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export function FilmVoice({
  duration,
  voice,
  playing,
  onChange,
  onRecording,
}: {
  duration: number;
  voice?: Blob;
  playing?: boolean;
  onChange: (voice: Blob | undefined) => void;
  onRecording: (busy: boolean) => void;
}) {
  const [stage, setStage] = useState<
    "idle" | "waiting" | "recording" | "checking"
  >("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const stop = useRef<() => void>(null);
  const unlock = useEffectEvent(() => onRecording(false));
  useEffect(
    () => () => {
      if (pending.current) {
        pending.current.abort();
        unlock();
      }
    },
    [],
  );

  function cancel() {
    pending.current?.abort();
    pending.current = null;
    stop.current = null;
    setStage("idle");
    onRecording(false);
  }
  async function start() {
    if (pending.current) return;
    const task = new AbortController();
    pending.current = task;
    setError("");
    setStage("waiting");
    setSeconds(0);
    onRecording(true);
    let tick: number | undefined;
    try {
      const clip = await recordVoice(duration, task.signal, (finish) => {
        stop.current = finish;
        setStage("recording");
        const now = performance.now();
        tick = window.setInterval(
          () =>
            setSeconds(
              Math.min(duration, Math.floor((performance.now() - now) / 1000)),
            ),
          250,
        );
      });
      if (task.signal.aborted) return;
      setStage("checking");
      // A short recording can contain just a container header. Only overwrite
      // the previous take after checking it can be played and exported.
      const context = new OfflineAudioContext(1, 1, 48000);
      await context.decodeAudioData(await clip.arrayBuffer());
      if (!task.signal.aborted) onChange(clip);
    } catch (reason) {
      if (!task.signal.aborted)
        setError(
          reason instanceof Error && !(reason instanceof DOMException)
            ? reason.message
            : "录音不可用，请重新录制。",
        );
    } finally {
      window.clearInterval(tick);
      if (!task.signal.aborted) {
        pending.current = null;
        stop.current = null;
        setStage("idle");
        onRecording(false);
      }
    }
  }

  return (
    <div className="film-voice" role="group" aria-label="本幕配音">
      {stage === "idle" ? (
        <>
          <button
            type="button"
            className="voice-mic"
            disabled={playing}
            onClick={() => void start()}
          >
            <Mic size={15} />
            {voice ? "重录" : "录制配音"}
          </button>
          {voice ? (
            <>
              {!playing && <Listen voice={voice} duration={duration} />}
              <button
                type="button"
                aria-label="移除本幕配音"
                title="移除本幕配音"
                disabled={playing}
                onClick={() => {
                  setError("");
                  onChange(undefined);
                }}
              >
                <Trash2 size={15} />
              </button>
            </>
          ) : (
            <span>限 {duration} 秒</span>
          )}
        </>
      ) : (
        <>
          {stage === "recording" ? (
            <>
              <button
                type="button"
                className="voice-stop"
                onClick={() => stop.current?.()}
              >
                <Square fill="currentColor" size={12} />
                停止录音
              </button>
              <span>
                {seconds} / {duration} 秒
              </span>
            </>
          ) : (
            <span role="status">
              {stage === "waiting" ? "等待麦克风授权…" : "检查录音中…"}
            </span>
          )}
          <button type="button" aria-label="取消录音" onClick={cancel}>
            取消
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
