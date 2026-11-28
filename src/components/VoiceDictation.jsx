"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Pause, Play, Check, X, RotateCcw } from "lucide-react";
import { apiFetch } from "@/lib/client";
import { Button, useToast } from "./ui";
import LoadingSpinner from "./LoadingSpinner";
export default function VoiceDictation({ onClose, onInsert }) {
  const [state, setState] = useState("requesting"),
    [transcript, setTranscript] = useState(""),
    [seconds, setSeconds] = useState(0);
  const toast = useToast();
  const recorder = useRef(null),
    stream = useRef(null),
    context = useRef(null),
    frame = useRef(null),
    bars = useRef([]),
    chunks = useRef([]),
    generation = useRef(0),
    abort = useRef(null),
    activeMs = useRef(0),
    lastTick = useRef(0),
    timer = useRef(null),
    stateRef = useRef(state);
  stateRef.current = state;
  function clean() {
    cancelAnimationFrame(frame.current);
    clearInterval(timer.current);
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    context.current?.close().catch(() => {});
    context.current = null;
    bars.current.forEach((bar) => {
      if (bar) bar.style.transform = "scaleY(.08)";
    });
  }
  function finish() {
    if (recorder.current && recorder.current.state !== "inactive") {
      setState("processing");
      recorder.current.stop();
    }
  }
  async function start() {
    const serial = ++generation.current;
    abort.current?.abort();
    setState("requesting");
    setTranscript("");
    setSeconds(0);
    activeMs.current = 0;
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (serial !== generation.current) {
        media.getTracks().forEach((track) => track.stop());
        return;
      }
      stream.current = media;
      const mime = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ].find((type) => MediaRecorder.isTypeSupported(type));
      const recording = new MediaRecorder(
        media,
        mime ? { mimeType: mime } : undefined,
      );
      recorder.current = recording;
      chunks.current = [];
      let size = 0;
      recording.ondataavailable = (event) => {
        if (serial !== generation.current) return;
        if (event.data.size) {
          chunks.current.push(event.data);
          size += event.data.size;
          if (size > 5 * 1024 * 1024) finish();
        }
      };
      recording.onerror = () => {
        if (serial !== generation.current) return;
        clean();
        setState("error");
        toast.error(
          "The recording stopped. Check your microphone and try again.",
        );
      };
      recording.onstop = async () => {
        if (serial !== generation.current) return;
        clean();
        recorder.current = null;
        const audio = new Blob(chunks.current, { type: recording.mimeType });
        chunks.current = [];
        if (!audio.size) {
          setState("error");
          toast.info("No audio was recorded. Please try again.");
          return;
        }
        setState("processing");
        const controller = new AbortController();
        abort.current = controller;
        try {
          const body = new FormData();
          body.set("audio", audio, "recording");
          const result = await apiFetch("/api/assistant/transcribe", {
            method: "POST",
            body,
            signal: controller.signal,
          });
          if (serial !== generation.current) return;
          setTranscript(result.transcript);
          setState("review");
          if (!result.transcript)
            toast.info("No clear speech was detected. You can record again.");
        } catch (error) {
          if (serial === generation.current) {
            setState("error");
            toast.error(error.message);
          }
        }
      };
      recording.start(1000);
      setState("recording");
      lastTick.current = performance.now();
      timer.current = setInterval(() => {
        const now = performance.now();
        if (recording.state === "recording")
          activeMs.current += now - lastTick.current;
        lastTick.current = now;
        setSeconds(Math.floor(activeMs.current / 1000));
        if (activeMs.current >= 120000) finish();
      }, 250);
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (Audio) {
        const audio = new Audio();
        context.current = audio;
        const analyser = audio.createAnalyser();
        analyser.fftSize = 1024;
        audio.createMediaStreamSource(media).connect(analyser);
        await audio.resume();
        const data = new Uint8Array(analyser.frequencyBinCount);
        let last = 0;
        const draw = (time) => {
          if (serial !== generation.current) return;
          frame.current = requestAnimationFrame(draw);
          if (time - last < 42) return;
          last = time;
          analyser.getByteTimeDomainData(data);
          bars.current.forEach((bar, index) => {
            if (!bar) return;
            const start = Math.floor((index * data.length) / 9),
              end = Math.floor(((index + 1) * data.length) / 9);
            let energy = 0;
            for (let i = start; i < end; i++)
              energy += ((data[i] - 128) / 128) ** 2;
            const volume = Math.sqrt(energy / (end - start));
            const envelope = 0.3 + 0.7 * Math.sin((Math.PI * index) / 8);
            bar.style.transform = `scaleY(${recording.state === "recording" ? Math.min(1.2, Math.max(0.08, (0.12 + volume * 18) * envelope)) : 0.08})`;
          });
        };
        frame.current = requestAnimationFrame(draw);
      }
    } catch (error) {
      if (serial !== generation.current) return;
      clean();
      if (recorder.current && recorder.current.state !== "inactive") {
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      recorder.current = null;
      setState("error");
      toast.error(
        error.name === "NotAllowedError"
          ? "Allow microphone access in your browser’s site settings to record."
          : error.name === "NotFoundError"
            ? "Connect a microphone, then try recording again."
            : "The microphone could not start. Please try again.",
      );
    }
  }
  useEffect(() => {
    start();
    return () => {
      generation.current++;
      abort.current?.abort();
      if (recorder.current) {
        recorder.current.onstop = null;
        if (recorder.current.state !== "inactive") recorder.current.stop();
      }
      clean();
    };
  }, []);
  const paused = state === "paused",
    recording = state === "recording" || paused,
    processing = state === "processing" || state === "requesting";
  const pause = () => {
    try {
      if (paused) recorder.current.resume();
      else recorder.current.pause();
      stream.current?.getAudioTracks().forEach((track) => {
        track.enabled = paused;
      });
      setState(paused ? "recording" : "paused");
    } catch {
      toast.error("Recording could not be paused. Finish it or try again.");
    }
  };
  return (
    <section
      className={`voice-dictation voice-${state}`}
      aria-label="Voice recording"
    >
      <div className="voice-dictation-heading">
        <span className="voice-microphone-ring">
          <Mic size={18} />
        </span>
        <div>
          <strong>
            {state === "requesting"
              ? "Connecting microphone…"
              : state === "recording"
                ? "Listening to you"
                : paused
                  ? "Recording paused"
                  : state === "processing"
                    ? "Preparing your transcript…"
                    : state === "review"
                      ? "Your words, ready to review"
                      : "Ready for another try"}
          </strong>
          <small>
            {recording
              ? "Speak naturally. Your message is never sent automatically."
              : state === "review"
                ? "Review your transcript before adding it to your message."
                : "Audio is used for transcription and is not stored."}
          </small>
        </div>
        <button
          className="icon-button"
          type="button"
          aria-label="Discard voice recording"
          onClick={onClose}
        >
          <X size={15} />
        </button>
      </div>
      {(recording || processing) && (
        <div className="voice-recording-meter">
          {processing ? (
            <LoadingSpinner size={18} />
          ) : (
            <>
              <span
                className={`voice-recording-dot ${paused ? "paused" : ""}`}
              />
              <div className="voice-waveform" aria-hidden="true">
                {Array.from({ length: 9 }, (_, index) => (
                  <span
                    key={index}
                    ref={(element) => {
                      bars.current[index] = element;
                    }}
                  />
                ))}
              </div>
            </>
          )}
          <span className="voice-recording-time">
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}
          </span>
          <span>
            {paused
              ? "Paused"
              : state === "recording"
                ? "Recording"
                : "Transcribing"}
          </span>
        </div>
      )}
      {state === "review" && (
        <label className="voice-transcript">
          <span className="sr-only">Review voice transcript</span>
          <textarea
            rows={4}
            maxLength={4000}
            value={transcript}
            onChange={(event) => setTranscript(event.target.value)}
            placeholder="No speech detected. Record again or type your message."
          />
        </label>
      )}
      <div className="voice-dictation-actions">
        <button type="button" onClick={onClose}>
          Discard
        </button>
        <div>
          {recording ? (
            <>
              <Button variant="secondary" type="button" onClick={pause}>
                {paused ? <Play size={13} /> : <Pause size={13} />}{" "}
                {paused ? "Resume" : "Pause"}
              </Button>
              <Button type="button" onClick={finish}>
                <Check size={14} />
                Done
              </Button>
            </>
          ) : !processing ? (
            <>
              <Button type="button" variant="secondary" onClick={start}>
                <RotateCcw size={13} />
                Record again
              </Button>
              {state === "review" && (
                <Button
                  type="button"
                  disabled={!transcript.trim()}
                  onClick={() => {
                    if (onInsert(transcript.trim()) !== false) onClose();
                  }}
                >
                  Insert text
                </Button>
              )}
            </>
          ) : (
            <span className="text-xs text-muted">
              {state === "requesting"
                ? "Waiting for microphone access"
                : "You can discard at any time"}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
