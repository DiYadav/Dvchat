import { useRef, useState } from "react";
import api from "../api/axios";
import { STORY_GRADIENTS } from "../utils/storyStorage";
import LocalMusicPicker, { MAX_MUSIC_SECONDS } from "./LocalMusicPicker";

const CreateStoryModal = ({ isOpen, onClose, onStoryCreated, currentUser }) => {
  const [mode, setMode] = useState("photo"); // "photo" | "text"
  const [text, setText] = useState("");
  const [selectedGradient, setSelectedGradient] = useState(STORY_GRADIENTS[0]);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);

  const [music, setMusic] = useState({
    audioFile: null,
    audioName: "",
    audioStart: 0,
    audioDuration: MAX_MUSIC_SECONDS,
  });

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const fileInputRef = useRef(null);

  if (!isOpen) return null;

  const handleRemoveImage = () => {
    setImageFile(null);
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const resetForm = () => {
    setText("");
    handleRemoveImage();
    setMusic({
      audioFile: null,
      audioName: "",
      audioStart: 0,
      audioDuration: MAX_MUSIC_SECONDS,
    });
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

      const formData = new FormData();
      formData.append("text", text.trim());
      formData.append("gradient_id", selectedGradient.id);
      if (mode === "photo" && imageFile) {
        formData.append("image", imageFile);
        if (music.audioFile) {
          const clampedDuration = Math.max(1, Math.min(MAX_MUSIC_SECONDS, music.audioDuration));
          formData.append("audio", music.audioFile);
          formData.append("audio_name", music.audioName.trim() || "Story Song");
          formData.append("audio_start", String(music.audioStart));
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
                  {music.audioFile && (
                    <div className="absolute top-2.5 left-2.5 bg-black/70 backdrop-blur-sm border border-white/15 px-2.5 py-1 rounded-full flex items-center space-x-1.5 max-w-[75%]">
                      <span className="text-teal-400 text-xs">🎵</span>
                      <span className="text-[11px] text-white font-medium truncate">
                        {music.audioName || music.audioFile.name}
                      </span>
                      <span className="text-[10px] text-teal-300 flex-shrink-0">
                        {music.audioDuration}s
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
            <LocalMusicPicker
              inputId="story-audio-input"
              audioFile={music.audioFile}
              audioName={music.audioName}
              audioStart={music.audioStart}
              audioDuration={music.audioDuration}
              onChange={setMusic}
              onError={setError}
            />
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
