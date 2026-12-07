import { useRef, useState } from "react";
import api from "../api/axios";
import LocalMusicPicker, { MAX_MUSIC_SECONDS } from "./LocalMusicPicker";

const MAX_VIDEO_SECONDS = 35;

const CreatePostModal = ({ isOpen, onClose, onPostCreated, currentUser }) => {
  const [mediaMode, setMediaMode] = useState("photo"); // "photo" | "video"
  const [caption, setCaption] = useState("");

  // Image + optional 35s music state
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [music, setMusic] = useState({
    audioFile: null,
    audioName: "",
    audioStart: 0,
    audioDuration: MAX_MUSIC_SECONDS,
  });

  // Video (max 35s) state
  const [videoFile, setVideoFile] = useState(null);
  const [videoPreview, setVideoPreview] = useState(null);
  const [videoDuration, setVideoDuration] = useState(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);
  const videoInputRef = useRef(null);

  if (!isOpen) return null;

  const handleImageChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please select a valid image file.");
      return;
    }
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
    setError("");
  };

  const handleRemoveImage = () => {
    setImageFile(null);
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleRemoveVideo = () => {
    setVideoFile(null);
    if (videoPreview) URL.revokeObjectURL(videoPreview);
    setVideoPreview(null);
    setVideoDuration(0);
    if (videoInputRef.current) videoInputRef.current.value = "";
  };

  const handleVideoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isVideo =
      file.type.startsWith("video/") ||
      [".mp4", ".webm", ".mov", ".m4v", ".ogg"].some((ext) => lower.endsWith(ext));
    if (!isVideo) {
      setError("Please choose a valid video file (MP4, WebM, MOV, M4V).");
      return;
    }

    const tempUrl = URL.createObjectURL(file);
    const probe = document.createElement("video");
    probe.preload = "metadata";
    probe.onloadedmetadata = () => {
      const dur = Number(probe.duration) || 0;
      if (dur > MAX_VIDEO_SECONDS) {
        URL.revokeObjectURL(tempUrl);
        if (videoInputRef.current) videoInputRef.current.value = "";
        setError(
          `Video must be ${MAX_VIDEO_SECONDS} seconds or shorter (selected video is ${Math.ceil(dur)}s).`
        );
        return;
      }
      if (videoPreview) URL.revokeObjectURL(videoPreview);
      setVideoFile(file);
      setVideoPreview(tempUrl);
      setVideoDuration(Number(dur.toFixed(1)));
      setError("");
    };
    probe.onerror = () => {
      URL.revokeObjectURL(tempUrl);
      setError("Unable to read video metadata. Try MP4 or WebM.");
    };
    probe.src = tempUrl;
  };

  const resetAll = () => {
    setCaption("");
    handleRemoveImage();
    handleRemoveVideo();
    setMusic({
      audioFile: null,
      audioName: "",
      audioStart: 0,
      audioDuration: MAX_MUSIC_SECONDS,
    });
    setError("");
  };

  const handleClose = () => {
    resetAll();
    onClose();
  };

  const handleSwitchMode = (nextMode) => {
    setMediaMode(nextMode);
    setError("");
    if (nextMode === "video") {
      handleRemoveImage();
      setMusic({
        audioFile: null,
        audioName: "",
        audioStart: 0,
        audioDuration: MAX_MUSIC_SECONDS,
      });
    } else {
      handleRemoveVideo();
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!caption.trim() && !imageFile && !videoFile) {
      setError("Please add a caption, photo, or video (max 35s) for your post.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const formData = new FormData();
      formData.append("caption", caption.trim());

      if (mediaMode === "photo" && imageFile) {
        formData.append("image", imageFile);
        if (music.audioFile) {
          const clampedDur = Math.max(1, Math.min(MAX_MUSIC_SECONDS, music.audioDuration));
          formData.append("audio", music.audioFile);
          formData.append("audio_name", music.audioName.trim() || "Post Song");
          formData.append("audio_start", String(music.audioStart));
          formData.append("audio_duration", String(clampedDur));
        }
      } else if (mediaMode === "video" && videoFile) {
        formData.append("video", videoFile);
        formData.append("video_duration", String(Math.min(MAX_VIDEO_SECONDS, videoDuration || 0)));
      }

      const response = await api.post("/accounts/posts/", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      if (response.data.status === "success" || response.data.data) {
        const createdPost = response.data.data || response.data;
        onPostCreated(createdPost);
        resetAll();
        onClose();
      }
    } catch (err) {
      console.error("Failed to create post:", err);
      const errorsObj = err.response?.data?.errors;
      const firstErr = errorsObj ? Object.values(errorsObj).flat()[0] : null;
      setError(
        err.response?.data?.message ||
          firstErr ||
          "Failed to share post. Please try again."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={handleClose}
    >
      <div
        className="bg-slate-900 border border-slate-800 w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl shadow-2xl animate-fade-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800">
          <h3 className="text-lg font-bold text-white">Create New Post</h3>
          <button
            onClick={handleClose}
            className="text-gray-400 hover:text-white transition p-1 rounded-full hover:bg-slate-800"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="text-sm p-3 bg-red-500/10 border border-red-500/20 text-red-300 rounded-xl">
              {error}
            </div>
          )}

          {/* User Info */}
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <img
                src={currentUser?.profileimg || "/media/blank-profile-picture.png"}
                alt="avatar"
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = "/media/blank-profile-picture.png";
                }}
                className="w-10 h-10 rounded-full object-cover border border-slate-700"
              />
              <div>
                <p className="text-sm font-semibold text-white">@{currentUser?.username || "you"}</p>
                <p className="text-xs text-emerald-400">
                  {mediaMode === "photo" ? "Photo / Music Post" : "Video Post (Max 35s)"}
                </p>
              </div>
            </div>

            {/* Mode Toggle */}
            <div className="flex bg-slate-950 p-1 rounded-xl border border-slate-800 space-x-1">
              <button
                type="button"
                onClick={() => handleSwitchMode("photo")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  mediaMode === "photo"
                    ? "bg-teal-500/20 text-teal-300 border border-teal-500/30"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                Photo
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMode("video")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${
                  mediaMode === "video"
                    ? "bg-teal-500/20 text-teal-300 border border-teal-500/30"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                Video (35s)
              </button>
            </div>
          </div>

          {/* Caption Textarea */}
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="What's happening in your world?"
            rows="3"
            className="w-full bg-slate-950 border border-slate-800 text-white rounded-xl p-3 focus:outline-none focus:border-teal-500 text-sm placeholder-gray-500 resize-none"
          />

          {/* Photo Preview + Local Music Picker */}
          {mediaMode === "photo" && imagePreview && (
            <div className="relative rounded-xl overflow-hidden border border-slate-800 max-h-64 bg-black/60 flex items-center justify-center">
              <img src={imagePreview} alt="Preview" className="w-full max-h-64 object-contain" />
              {music.audioFile && (
                <div className="absolute top-2.5 left-2.5 bg-black/75 backdrop-blur-sm border border-white/15 px-2.5 py-1 rounded-full flex items-center space-x-1.5 max-w-[75%]">
                  <span className="text-teal-400 text-xs">🎵</span>
                  <span className="text-[11px] text-white font-medium truncate">
                    {music.audioName || music.audioFile.name}
                  </span>
                  <span className="text-[10px] text-teal-300 flex-shrink-0">
                    {music.audioDuration}s
                  </span>
                </div>
              )}
              <button
                type="button"
                onClick={handleRemoveImage}
                className="absolute top-2 right-2 bg-black/70 hover:bg-black text-white p-1.5 rounded-full transition"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}

          {mediaMode === "photo" && imageFile && (
            <LocalMusicPicker
              inputId="post-audio-input"
              audioFile={music.audioFile}
              audioName={music.audioName}
              audioStart={music.audioStart}
              audioDuration={music.audioDuration}
              onChange={setMusic}
              onError={setError}
            />
          )}

          {/* Video Preview */}
          {mediaMode === "video" && videoPreview && (
            <div className="relative rounded-xl overflow-hidden border border-slate-800 max-h-64 bg-black flex items-center justify-center">
              <video
                src={videoPreview}
                controls
                playsInline
                className="w-full max-h-64 object-contain"
              />
              {videoDuration > 0 && (
                <span className="absolute top-2 left-2 bg-black/75 text-teal-300 text-[11px] font-semibold px-2.5 py-0.5 rounded-full border border-white/10">
                  {Math.round(videoDuration)}s / 35s max
                </span>
              )}
              <button
                type="button"
                onClick={handleRemoveVideo}
                className="absolute top-2 right-2 bg-black/70 hover:bg-black text-white p-1.5 rounded-full transition"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center justify-between pt-2 border-t border-slate-800">
            <div>
              {mediaMode === "photo" ? (
                <>
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleImageChange}
                    accept="image/*"
                    className="hidden"
                    id="post-image-upload"
                  />
                  <label
                    htmlFor="post-image-upload"
                    className="cursor-pointer flex items-center space-x-2 text-sm text-teal-400 hover:text-teal-300 transition px-3 py-1.5 rounded-lg hover:bg-slate-800"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                    </svg>
                    <span>{imageFile ? "Change Photo" : "Add Photo"}</span>
                  </label>
                </>
              ) : (
                <>
                  <input
                    type="file"
                    ref={videoInputRef}
                    onChange={handleVideoChange}
                    accept="video/*,.mp4,.webm,.mov,.m4v"
                    className="hidden"
                    id="post-video-upload"
                  />
                  <label
                    htmlFor="post-video-upload"
                    className="cursor-pointer flex items-center space-x-2 text-sm text-teal-400 hover:text-teal-300 transition px-3 py-1.5 rounded-lg hover:bg-slate-800"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                    </svg>
                    <span>{videoFile ? "Change Video" : "Add Video (Max 35s)"}</span>
                  </label>
                </>
              )}
            </div>

            <div className="flex space-x-2">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 rounded-xl text-sm font-medium text-gray-400 hover:text-white transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="px-6 py-2 rounded-xl text-sm font-semibold bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white transition disabled:opacity-50 shadow-md flex items-center space-x-2"
              >
                {loading && (
                  <svg className="animate-spin h-4 w-4 text-white" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                )}
                <span>{loading ? "Sharing..." : "Post"}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CreatePostModal;
