import { useEffect, useRef, useState } from "react";
import api from "../api/axios";
import { STORY_GRADIENTS } from "../utils/storyStorage";

const MAX_MUSIC_SECONDS = 35;

function formatSec(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem < 10 ? "0" : ""}${rem}`;
}

const CreateStoryModal = ({ isOpen, onClose, onStoryCreated, currentUser }) => {
  const [mode, setMode] = useState("photo"); // "photo" | "text"
  const [text, setText] = useState("");
  const [selectedGradient, setSelectedGradient] = useState(STORY_GRADIENTS[0]);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);

  // Local audio music state (up to 35s on image stories)
  const [audioFile, setAudioFile] = useState(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState(null);
  const [audioName, setAudioName] = useState("");
  const [songTotalDuration, setSongTotalDuration] = useState(0);
  const [audioStart, setAudioStart] = useState(0);
  const [audioDuration, setAudioDuration] = useState(MAX_MUSIC_SECONDS);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const fileInputRef = useRef(null);
  const audioInputRef = useRef(null);
  const previewAudioRef = useRef(null);

  // Stop preview automatically when reaching audioStart + audioDuration
  useEffect(() => {
    const audioEl = previewAudioRef.current;
    if (!audioEl || !isPreviewPlaying) return;

    const handleTimeUpdate = () => {
      if (audioEl.currentTime >= audioStart + audioDuration) {
        audioEl.pause();
        audioEl.currentTime = audioStart;
        setIsPreviewPlaying(false);
      }
    };
    const handleEnded = () => setIsPreviewPlaying(false);

    audioEl.addEventListener("timeupdate", handleTimeUpdate);
    audioEl.addEventListener("ended", handleEnded);
    return () => {
      audioEl.removeEventListener("timeupdate", handleTimeUpdate);
      audioEl.removeEventListener("ended", handleEnded);
    };
  }, [isPreviewPlaying, audioStart, audioDuration]);

  if (!isOpen) return null;

  const stopPreviewAudio = () => {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current.currentTime = 0;
    }
    setIsPreviewPlaying(false);
  };

  const handleRemoveAudio = () => {
    stopPreviewAudio();
    setAudioFile(null);
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
    setAudioPreviewUrl(null);
    setAudioName("");
    setSongTotalDuration(0);
    setAudioStart(0);
    setAudioDuration(MAX_MUSIC_SECONDS);
    if (audioInputRef.current) audioInputRef.current.value = "";
  };

  const handleRemoveImage = () => {
    setImageFile(null);
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const resetForm = () => {
    setText("");
    handleRemoveImage();
    handleRemoveAudio();
    setError("");
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select an image file.");
      return;
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setError("");
  };

  const handleAudioChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const lower = file.name.toLowerCase();
    const isAudio =
      file.type.startsWith("audio/") ||
      [".mp3", ".wav", ".m4a", ".aac", ".ogg", ".flac", ".webm", ".opus"].some((ext) =>
        lower.endsWith(ext)
      );
    if (!isAudio) {
      setError("Please choose a valid song/audio file (MP3, WAV, M4A, AAC, OGG, FLAC).");
      return;
    }

    stopPreviewAudio();
    if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);

    const url = URL.createObjectURL(file);
    const cleanName = file.name.replace(/\.[^/.]+$/, "");
    setAudioFile(file);
    setAudioPreviewUrl(url);
    setAudioName(cleanName.slice(0, 120));
    setAudioStart(0);
    setAudioDuration(MAX_MUSIC_SECONDS);
    setSongTotalDuration(0);
    setError("");
  };

  const handleAudioMetadata = () => {
    const el = previewAudioRef.current;
    if (!el || !isFinite(el.duration) || el.duration <= 0) return;
    const total = Math.floor(el.duration);
    setSongTotalDuration(total);
    setAudioStart(0);
    setAudioDuration(Math.max(1, Math.min(MAX_MUSIC_SECONDS, total)));
  };

  const togglePreviewPlay = () => {
    const el = previewAudioRef.current;
    if (!el) return;
    if (isPreviewPlaying) {
      el.pause();
      setIsPreviewPlaying(false);
    } else {
      el.currentTime = audioStart;
      el.play()
        .then(() => setIsPreviewPlaying(true))
        .catch((err) => console.error("Audio preview error:", err));
    }
  };

  const maxClipDuration =
    songTotalDuration > 0 ? Math.max(1, Math.min(MAX_MUSIC_SECONDS, songTotalDuration)) : MAX_MUSIC_SECONDS;
  const effectiveClipDuration = Math.min(audioDuration, maxClipDuration);
  const maxStartOffset =
    songTotalDuration > effectiveClipDuration ? Math.max(0, songTotalDuration - effectiveClipDuration) : 0;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!currentUser) {
      setError("User profile is still loading. Please try again.");
      return;
    }
    if (mode === "photo" && !imageFile) {
      setError("Please choose a photo for your photo story, or switch to Text Story.");
      return;
    }
    if (mode === "text" && !text.trim()) {
      setError("Please write something for your text story.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      stopPreviewAudio();

      const formData = new FormData();
      formData.append("text", text.trim());
      formData.append("gradient_id", selectedGradient.id);
      if (mode === "photo" && imageFile) {
        formData.append("image", imageFile);
        if (audioFile) {
          const clampedDuration = Math.max(1, Math.min(MAX_MUSIC_SECONDS, effectiveClipDuration));
          formData.append("audio", audioFile);
          formData.append("audio_name", audioName.trim() || "Story Song");
          formData.append("audio_start", String(audioStart));
          formData.append("audio_duration", String(clampedDuration));
        }
      }

      const res = await api.post("/accounts/stories/", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      if (res.data?.data) {
        onStoryCreated(res.data.data);
        resetForm();
        onClose();
      }
    } catch (err) {
      console.error("Failed to create story:", err);
      const errData = err.response?.data;
      setError(
        errData?.message ||
          errData?.errors?.audio?.[0] ||
          errData?.errors?.non_field_errors?.[0] ||
          "Failed to upload story. Please try again."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={handleClose}
    >
      <div
        className="bg-slate-900 border border-slate-800 w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h3 className="text-base font-bold text-white">Create Story</h3>
            <p className="text-[11px] text-teal-400">Visible to your followers for 24 hours</p>
          </div>
          <button
            onClick={handleClose}
            className="text-gray-400 hover:text-white p-1 rounded-full hover:bg-slate-800 transition"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-5 pt-4 flex space-x-2">
          <button
            type="button"
            onClick={() => {
              setMode("photo");
              setError("");
            }}
            className={`flex-1 py-2 rounded-xl text-xs font-semibold transition border ${
              mode === "photo"
                ? "bg-teal-500/15 text-teal-300 border-teal-500/40"
                : "bg-slate-950 text-gray-400 border-slate-800 hover:text-gray-200"
            }`}
          >
            Photo Story
          </button>
          <button
            type="button"
            onClick={() => {
              stopPreviewAudio();
              setMode("text");
              setError("");
            }}
            className={`flex-1 py-2 rounded-xl text-xs font-semibold transition border ${
              mode === "text"
                ? "bg-teal-500/15 text-teal-300 border-teal-500/40"
                : "bg-slate-950 text-gray-400 border-slate-800 hover:text-gray-200"
            }`}
          >
            Text Story
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="text-xs p-3 bg-red-500/10 border border-red-500/20 text-red-300 rounded-xl">
              {error}
            </div>
          )}

          {/* Story Preview Area */}
          {mode === "photo" ? (
            <div className="relative rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 h-60 flex items-center justify-center">
              {imagePreview ? (
                <>
                  <img
                    src={imagePreview}
                    alt="Story preview"
                    className="w-full h-full object-contain bg-black"
                  />
                  {audioFile && (
                    <div className="absolute top-2.5 left-2.5 bg-black/70 backdrop-blur-sm border border-white/15 px-2.5 py-1 rounded-full flex items-center space-x-1.5 max-w-[75%]">
                      <span className="text-teal-400 text-xs">🎵</span>
                      <span className="text-[11px] text-white font-medium truncate">
                        {audioName || audioFile.name}
                      </span>
                      <span className="text-[10px] text-teal-300 flex-shrink-0">
                        {effectiveClipDuration}s
                      </span>
                    </div>
                  )}
                  {text.trim() && (
                    <div className="absolute bottom-3 inset-x-3 bg-black/65 backdrop-blur-sm text-white text-xs px-3 py-2 rounded-xl text-center">
                      {text}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={handleRemoveImage}
                    className="absolute top-2.5 right-2.5 bg-black/75 hover:bg-black text-white p-1.5 rounded-full transition"
                    title="Remove photo"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </>
              ) : (
                <label
                  htmlFor="story-photo-input"
                  className="cursor-pointer flex flex-col items-center justify-center space-y-2 text-gray-400 hover:text-teal-400 transition p-6 text-center"
                >
                  <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center">
                    <svg className="w-6 h-6 text-teal-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <span className="text-sm font-medium text-white">Click to select a photo</span>
                  <span className="text-[11px] text-gray-500">Add optional music up to 35s · 24h story</span>
                </label>
              )}
              <input
                id="story-photo-input"
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          ) : (
            <div
              className={`rounded-2xl bg-gradient-to-br ${selectedGradient.classes} h-60 p-6 flex items-center justify-center text-center shadow-inner border border-white/10`}
            >
              <p className="text-white font-bold text-lg leading-snug break-words max-w-full">
                {text.trim() || "Your story text preview..."}
              </p>
            </div>
          )}

          {/* Local Music Attachment (Photo Story only, 35s max) */}
          {mode === "photo" && (
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <svg className="w-4 h-4 text-teal-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 19V6l12-3v13M9 19c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zm12-3c0 1.105-1.343 2-3 2s-3-.895-3-2 1.343-2 3-2 3 .895 3 2zM9 10l12-3" />
                  </svg>
                  <span className="text-xs font-semibold text-white">Add Music from Device</span>
                  <span className="text-[10px] text-teal-400 bg-teal-500/10 px-1.5 py-0.5 rounded-full">
                    Max 35s
                  </span>
                </div>

                {!audioFile ? (
                  <label
                    htmlFor="story-audio-input"
                    className="cursor-pointer text-[11px] font-semibold bg-slate-800 hover:bg-teal-500 hover:text-slate-950 text-teal-400 px-2.5 py-1 rounded-lg border border-teal-500/30 transition"
                  >
                    Choose Song
                  </label>
                ) : (
                  <button
                    type="button"
                    onClick={handleRemoveAudio}
                    className="text-[11px] text-red-400 hover:text-red-300 font-medium transition"
                  >
                    Remove
                  </button>
                )}

                <input
                  id="story-audio-input"
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
                  onChange={handleAudioChange}
                  className="hidden"
                />
              </div>

              {audioFile && (
                <div className="space-y-2.5 pt-1 border-t border-slate-800/80">
                  <audio
                    ref={previewAudioRef}
                    src={audioPreviewUrl || undefined}
                    onLoadedMetadata={handleAudioMetadata}
                    className="hidden"
                  />

                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={togglePreviewPlay}
                      className="w-8 h-8 rounded-full bg-teal-500 hover:bg-teal-400 text-slate-950 flex items-center justify-center flex-shrink-0 transition"
                      title={isPreviewPlaying ? "Pause preview" : "Preview clip"}
                    >
                      {isPreviewPlaying ? (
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
                      onChange={(e) => setAudioName(e.target.value)}
                      maxLength={120}
                      placeholder="Song name..."
                      className="flex-1 bg-slate-900 border border-slate-800 text-white rounded-lg px-2.5 py-1 text-xs focus:outline-none focus:border-teal-500"
                    />
                    {songTotalDuration > 0 && (
                      <span className="text-[10px] text-gray-400 flex-shrink-0">
                        {formatSec(songTotalDuration)}
                      </span>
                    )}
                  </div>

                  {/* Start offset selector */}
                  {maxStartOffset > 0 && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[11px] text-gray-400">
                        <span>Start from: <strong className="text-teal-300">{formatSec(audioStart)}</strong></span>
                        <span>Ends at: <strong className="text-gray-200">{formatSec(audioStart + effectiveClipDuration)}</strong></span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={maxStartOffset}
                        step={1}
                        value={Math.min(audioStart, maxStartOffset)}
                        onChange={(e) => {
                          const val = Number(e.target.value);
                          setAudioStart(val);
                          if (isPreviewPlaying && previewAudioRef.current) {
                            previewAudioRef.current.currentTime = val;
                          }
                        }}
                        className="w-full accent-teal-500 cursor-pointer"
                      />
                    </div>
                  )}

                  {/* Duration slider (strictly capped at 35s) */}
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
                        setAudioDuration(nextDur);
                        if (songTotalDuration > 0 && audioStart + nextDur > songTotalDuration) {
                          setAudioStart(Math.max(0, songTotalDuration - nextDur));
                        }
                      }}
                      className="w-full accent-teal-500 cursor-pointer"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Gradient Picker for Text Story */}
          {mode === "text" && (
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-400">Background</span>
              <div className="flex items-center space-x-2">
                {STORY_GRADIENTS.map((grad) => (
                  <button
                    key={grad.id}
                    type="button"
                    onClick={() => setSelectedGradient(grad)}
                    title={grad.label}
                    className={`w-6 h-6 rounded-full ${grad.swatch} transition transform ${
                      selectedGradient.id === grad.id
                        ? "ring-2 ring-white scale-110"
                        : "opacity-75 hover:opacity-100"
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Caption / Text Input */}
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={200}
            placeholder={mode === "photo" ? "Add a caption (optional)..." : "Type your story update..."}
            className="w-full bg-slate-950 border border-slate-800 text-white rounded-xl px-3.5 py-2.5 text-sm placeholder-gray-500 focus:outline-none focus:border-teal-500 transition"
          />

          {/* Footer Buttons */}
          <div className="flex items-center justify-end space-x-2 pt-1">
            <button
              type="button"
              onClick={handleClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-gray-400 hover:text-white transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl text-xs font-bold bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white transition shadow-md disabled:opacity-50"
            >
              {saving ? "Uploading..." : "Share to Story"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreateStoryModal;
