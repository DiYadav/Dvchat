import { useEffect, useRef, useState } from "react";

export const MAX_MUSIC_SECONDS = 35;

export function formatTimeSec(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? "0" : ""}${rem}`;
}

/**
 * Reusable local music selector & 35s max trimmer for image stories and image posts.
 */
const LocalMusicPicker = ({
  audioFile,
  audioName,
  audioStart,
  audioDuration,
  onChange,
  onError,
  inputId = "local-music-input",
}) => {
  const [previewUrl, setPreviewUrl] = useState(null);
  const [songTotalDuration, setSongTotalDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const fileInputRef = useRef(null);
  const previewAudioRef = useRef(null);

  // Build / clean up object URL when audioFile changes
  useEffect(() => {
    setIsPlaying(false);
    setSongTotalDuration(0);
    if (!audioFile) {
      setPreviewUrl(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }
    const url = URL.createObjectURL(audioFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [audioFile]);

  // Stop preview at audioStart + effectiveClipDuration
  const maxClipDuration =
    songTotalDuration > 0
      ? Math.max(1, Math.min(MAX_MUSIC_SECONDS, songTotalDuration))
      : MAX_MUSIC_SECONDS;
  const effectiveClipDuration = Math.min(audioDuration, maxClipDuration);
  const maxStartOffset =
    songTotalDuration > effectiveClipDuration
      ? Math.max(0, songTotalDuration - effectiveClipDuration)
      : 0;

  useEffect(() => {
    const el = previewAudioRef.current;
    if (!el || !isPlaying) return;

    const handleTimeUpdate = () => {
      if (el.currentTime >= audioStart + effectiveClipDuration) {
        el.pause();
        el.currentTime = audioStart;
        setIsPlaying(false);
      }
    };
    const handleEnded = () => setIsPlaying(false);

    el.addEventListener("timeupdate", handleTimeUpdate);
    el.addEventListener("ended", handleEnded);
    return () => {
      el.removeEventListener("timeupdate", handleTimeUpdate);
      el.removeEventListener("ended", handleEnded);
    };
  }, [isPlaying, audioStart, effectiveClipDuration]);

  const stopPreview = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    setIsPlaying(false);
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lower = file.name.toLowerCase();
    const isAudio =
      file.type.startsWith("audio/") ||
      [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac", ".webm", ".opus"].some((ext) =>
        lower.endsWith(ext)
      );
    if (!isAudio) {
      onError?.("Please choose a valid song/audio file (MP3, WAV, M4A, AAC, OGG, FLAC).");
      return;
    }

    stopPreview();
    const cleanName = file.name.replace(/\.[^/.]+$/, "").slice(0, 120);
    onError?.("");
    onChange({
      audioFile: file,
      audioName: cleanName,
      audioStart: 0,
      audioDuration: MAX_MUSIC_SECONDS,
    });
  };

  const handleMetadataLoaded = () => {
    const el = previewAudioRef.current;
    if (!el || !isFinite(el.duration) || el.duration <= 0) return;
    const total = Math.floor(el.duration);
    setSongTotalDuration(total);
    onChange({
      audioFile,
      audioName,
      audioStart: 0,
      audioDuration: Math.max(1, Math.min(MAX_MUSIC_SECONDS, total)),
    });
  };

  const handleRemove = () => {
    stopPreview();
    if (fileInputRef.current) fileInputRef.current.value = "";
    onChange({
      audioFile: null,
      audioName: "",
      audioStart: 0,
      audioDuration: MAX_MUSIC_SECONDS,
    });
  };

  const togglePlay = () => {
    const el = previewAudioRef.current;
    if (!el) return;
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      el.currentTime = audioStart;
      el.play()
        .then(() => setIsPlaying(true))
        .catch((err) => console.error("Audio preview error:", err));
    }
  };

  return (
    <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <svg className="w-4 h-4 text-teal-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3"
            />
          </svg>
          <span className="text-xs font-semibold text-white">Add Music from Device</span>
          <span className="text-[10px] text-teal-400 bg-teal-500/10 px-1.5 py-0.5 rounded-full">
            Max 35s
          </span>
        </div>

        {!audioFile ? (
          <label
            htmlFor={inputId}
            className="cursor-pointer text-[11px] font-semibold bg-slate-800 hover:bg-teal-500 hover:text-slate-950 text-teal-400 px-2.5 py-1 rounded-lg border border-teal-500/30 transition"
          >
            Choose Song
          </label>
        ) : (
          <button
            type="button"
            onClick={handleRemove}
            className="text-[11px] text-red-400 hover:text-red-300 font-medium transition"
          >
            Remove
          </button>
        )}

        <input
          id={inputId}
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
          onChange={handleFileChange}
          className="hidden"
        />
      </div>

      {audioFile && (
        <div className="space-y-2.5 pt-1 border-t border-slate-800/80">
          <audio
            ref={previewAudioRef}
            src={previewUrl || undefined}
            onLoadedMetadata={handleMetadataLoaded}
            className="hidden"
          />

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={togglePlay}
              className="w-8 h-8 rounded-full bg-teal-500 hover:bg-teal-400 text-slate-950 flex items-center justify-center flex-shrink-0 transition"
              title={isPlaying ? "Pause preview" : "Preview clip"}
            >
              {isPlaying ? (
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                </svg>
              ) : (
                <svg className="w-4 h-4 ml-0.5" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </button>
            <input
              type="text"
              value={audioName}
              onChange={(e) =>
                onChange({
                  audioFile,
                  audioName: e.target.value,
                  audioStart,
                  audioDuration: effectiveClipDuration,
                })
              }
              maxLength={120}
              placeholder="Song name..."
              className="flex-1 bg-slate-900 border border-slate-800 text-white rounded-lg px-2.5 py-1 text-xs focus:outline-none focus:border-teal-500"
            />
            {songTotalDuration > 0 && (
              <span className="text-[10px] text-gray-400 flex-shrink-0">
                {formatTimeSec(songTotalDuration)}
              </span>
            )}
          </div>

          {maxStartOffset > 0 && (
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-gray-400">
                <span>
                  Start from: <strong className="text-teal-300">{formatTimeSec(audioStart)}</strong>
                </span>
                <span>
                  Ends at:{" "}
                  <strong className="text-gray-200">
                    {formatTimeSec(audioStart + effectiveClipDuration)}
                  </strong>
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={maxStartOffset}
                step={1}
                value={Math.min(audioStart, maxStartOffset)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (isPlaying && previewAudioRef.current) {
                    previewAudioRef.current.currentTime = val;
                  }
                  onChange({
                    audioFile,
                    audioName,
                    audioStart: val,
                    audioDuration: effectiveClipDuration,
                  });
                }}
                className="w-full accent-teal-500 cursor-pointer"
              />
            </div>
          )}

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] text-gray-400">
              <span>Clip length (max 35s)</span>
              <strong className="text-teal-300">{effectiveClipDuration}s</strong>
            </div>
            <input
              type="range"
              min={1}
              max={maxClipDuration}
              step={1}
              value={effectiveClipDuration}
              onChange={(e) => {
                const nextDur = Math.min(MAX_MUSIC_SECONDS, Number(e.target.value));
                const nextStart =
                  songTotalDuration > 0 && audioStart + nextDur > songTotalDuration
                    ? Math.max(0, songTotalDuration - nextDur)
                    : audioStart;
                onChange({
                  audioFile,
                  audioName,
                  audioStart: nextStart,
                  audioDuration: nextDur,
                });
              }}
              className="w-full accent-teal-500 cursor-pointer"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default LocalMusicPicker;
