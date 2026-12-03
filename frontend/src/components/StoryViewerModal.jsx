import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  formatStoryAgo,
  formatStoryRemaining,
  getGradientById,
} from "../utils/storyStorage";

const DEFAULT_STORY_DURATION_MS = 5000;
const MAX_MUSIC_DURATION_SEC = 35;

const StoryViewerModal = ({
  storyGroups,
  initialGroupIndex,
  currentUser,
  onClose,
  onStoryViewed,
  onDeleteStory,
  onAddAnotherStory,
}) => {
  const [groupIndex, setGroupIndex] = useState(initialGroupIndex ?? 0);
  const [storyIndex, setStoryIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);

  const audioRef = useRef(null);

  const activeGroup = storyGroups[groupIndex];
  const activeStory = activeGroup?.stories?.[storyIndex];

  const hasMusic = Boolean(activeStory?.audio);
  const slideDurationMs = hasMusic
    ? Math.min(MAX_MUSIC_DURATION_SEC, Math.max(5, Number(activeStory.audio_duration) || MAX_MUSIC_DURATION_SEC)) *
      1000
    : DEFAULT_STORY_DURATION_MS;

  useEffect(() => {
    setGroupIndex(initialGroupIndex ?? 0);
    setStoryIndex(0);
    setProgress(0);
  }, [initialGroupIndex]);

  // Mark active story as viewed when shown
  useEffect(() => {
    if (activeStory?.id) {
      onStoryViewed(activeStory.id);
    }
  }, [activeStory?.id]);

  // Sync background music playback with active slide
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl) return;

    if (!activeStory?.audio) {
      audioEl.pause();
      audioEl.removeAttribute("src");
      return;
    }

    const startOffset = Number(activeStory.audio_start) || 0;
    audioEl.muted = muted;

    const startPlayback = () => {
      try {
        audioEl.currentTime = startOffset;
      } catch {
        // Ignore seek before metadata ready
      }
      if (!paused) {
        audioEl.play().catch(() => {
          // Autoplay with audio blocked by browser -> fall back to muted until user unmutes
          audioEl.muted = true;
          setMuted(true);
          audioEl.play().catch(() => {});
        });
      }
    };

    if (audioEl.readyState >= 1) {
      startPlayback();
    } else {
      audioEl.addEventListener("loadedmetadata", startPlayback, { once: true });
    }

    return () => {
      audioEl.pause();
    };
  }, [activeStory?.id, activeStory?.audio]);

  // Pause / resume audio with slide hold
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl || !activeStory?.audio) return;
    audioEl.muted = muted;
    if (paused) {
      audioEl.pause();
    } else {
      audioEl.play().catch(() => {});
    }
  }, [paused, muted, activeStory?.audio]);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
  };

  const handleClose = () => {
    stopAudio();
    onClose();
  };

  const goNext = () => {
    if (!activeGroup) {
      handleClose();
      return;
    }
    if (storyIndex < activeGroup.stories.length - 1) {
      setStoryIndex((i) => i + 1);
      setProgress(0);
    } else if (groupIndex < storyGroups.length - 1) {
      setGroupIndex((g) => g + 1);
      setStoryIndex(0);
      setProgress(0);
    } else {
      handleClose();
    }
  };

  const goPrev = () => {
    if (storyIndex > 0) {
      setStoryIndex((i) => i - 1);
      setProgress(0);
    } else if (groupIndex > 0) {
      const prevGroup = storyGroups[groupIndex - 1];
      setGroupIndex((g) => g - 1);
      setStoryIndex(Math.max(0, (prevGroup?.stories?.length || 1) - 1));
      setProgress(0);
    } else {
      setProgress(0);
    }
  };

  // Auto-advance timer matching either 5s or the story's music clip duration (<= 35s)
  useEffect(() => {
    if (!activeStory || paused) return;
    const tickMs = 50;
    const step = (tickMs / slideDurationMs) * 100;

    const timer = setInterval(() => {
      setProgress((prev) => (prev + step >= 100 ? 100 : prev + step));
    }, tickMs);

    return () => clearInterval(timer);
  }, [activeStory?.id, paused, slideDurationMs]);

  useEffect(() => {
    if (progress >= 100) {
      goNext();
    }
  }, [progress]);

  // Keyboard navigation
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") handleClose();
      if (e.key === "ArrowRight") goNext();
      if (e.key === "ArrowLeft") goPrev();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  if (!activeGroup || !activeStory) return null;

  const isOwnGroup =
    activeGroup.is_own ||
    (currentUser &&
      (activeGroup.user_id === currentUser.id || activeGroup.username === currentUser.username));
  const gradient = getGradientById(activeStory.gradient_id);

  const handleDeleteCurrent = async () => {
    stopAudio();
    const remainingInGroup = activeGroup.stories.length - 1;
    await onDeleteStory(activeStory.id);
    if (remainingInGroup <= 0) {
      onClose();
    } else if (storyIndex >= remainingInGroup) {
      setStoryIndex(remainingInGroup - 1);
      setProgress(0);
    } else {
      setProgress(0);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 backdrop-blur-md p-2 sm:p-4"
      onClick={handleClose}
    >
      {/* Hidden audio element for image story music */}
      <audio ref={audioRef} src={activeStory.audio || undefined} preload="auto" />

      {/* Left Arrow */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          goPrev();
        }}
        className="hidden sm:flex items-center justify-center w-10 h-10 rounded-full bg-slate-900/80 border border-slate-700 text-white hover:bg-slate-800 mr-4 transition"
        title="Previous story"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M15 19l-7-7 7-7" />
        </svg>
      </button>

      {/* Story Frame */}
      <div
        className="relative w-full max-w-sm h-[82vh] max-h-[680px] bg-slate-950 border border-slate-800 rounded-3xl overflow-hidden shadow-2xl flex flex-col select-none"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={() => setPaused(true)}
        onMouseUp={() => setPaused(false)}
        onMouseLeave={() => setPaused(false)}
        onTouchStart={() => setPaused(true)}
        onTouchEnd={() => setPaused(false)}
      >
        {/* Top Progress Bars + Author Header */}
        <div className="absolute top-0 inset-x-0 z-20 bg-gradient-to-b from-black/80 via-black/40 to-transparent pt-3 px-3 pb-6">
          {/* Progress segments */}
          <div className="flex space-x-1 mb-3">
            {activeGroup.stories.map((st, idx) => (
              <div key={st.id} className="flex-1 h-1 bg-white/25 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-400 transition-all duration-75"
                  style={{
                    width:
                      idx < storyIndex
                        ? "100%"
                        : idx === storyIndex
                        ? `${progress}%`
                        : "0%",
                  }}
                />
              </div>
            ))}
          </div>

          {/* Author bar */}
          <div className="flex items-center justify-between">
            <Link
              to={`/profile/${activeGroup.username}`}
              onClick={handleClose}
              className="flex items-center space-x-2.5 min-w-0"
            >
              <img
                src={activeGroup.avatar || "/media/blank-profile-picture.png"}
                alt={activeGroup.username}
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = "/media/blank-profile-picture.png";
                }}
                className="w-9 h-9 rounded-full object-cover border border-white/30 flex-shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-bold text-white truncate">
                  {isOwnGroup ? "Your Story" : `@${activeGroup.username}`}
                </p>
                <p className="text-[10px] text-gray-300">
                  {formatStoryAgo(activeStory.created_at)} · {formatStoryRemaining(activeStory.expires_at)}
                </p>
              </div>
            </Link>

            <div className="flex items-center space-x-1.5">
              {hasMusic && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMuted((m) => !m);
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  className="p-1.5 text-teal-300 hover:text-white rounded-lg bg-black/40 hover:bg-black/60 transition"
                  title={muted ? "Unmute music" : "Mute music"}
                >
                  {muted ? (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" />
                    </svg>
                  ) : (
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z" />
                    </svg>
                  )}
                </button>
              )}

              {isOwnGroup && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      handleClose();
                      onAddAnotherStory();
                    }}
                    className="text-[11px] font-semibold bg-teal-500/20 hover:bg-teal-500/30 text-teal-300 px-2.5 py-1 rounded-lg border border-teal-500/30 transition"
                    title="Add another story"
                  >
                    + Add
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteCurrent}
                    className="p-1.5 text-gray-300 hover:text-red-400 rounded-lg hover:bg-black/40 transition"
                    title="Delete story"
                  >
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                    </svg>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={handleClose}
                className="p-1.5 text-gray-200 hover:text-white rounded-lg hover:bg-black/40 transition"
                title="Close"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          {/* Music badge */}
          {hasMusic && (
            <div className="mt-2 inline-flex items-center space-x-1.5 bg-black/55 backdrop-blur-sm border border-white/10 px-2.5 py-1 rounded-full max-w-full">
              <span className="text-teal-400 text-xs animate-pulse">🎵</span>
              <span className="text-[11px] text-white font-medium truncate">
                {activeStory.audio_name || "Background Song"}
              </span>
              <span className="text-[10px] text-teal-300 flex-shrink-0">
                {Math.round(Number(activeStory.audio_duration) || 35)}s
              </span>
            </div>
          )}
        </div>

        {/* Story Content */}
        {activeStory.image ? (
          <div className="relative flex-1 bg-black flex items-center justify-center overflow-hidden">
            <img
              src={activeStory.image}
              alt="Story"
              className="w-full h-full object-contain"
            />
            {activeStory.text && (
              <div className="absolute bottom-11 inset-x-4 z-20 bg-black/70 backdrop-blur-sm text-white text-sm px-4 py-2.5 rounded-2xl text-center border border-white/10">
                {activeStory.text}
              </div>
            )}
          </div>
        ) : (
          <div
            className={`flex-1 bg-gradient-to-br ${gradient.classes} flex items-center justify-center p-8 text-center`}
          >
            <p className="text-white font-bold text-xl leading-relaxed break-words">
              {activeStory.text}
            </p>
          </div>
        )}

        {/* Views counter for author */}
        {isOwnGroup && typeof activeStory.viewers_count === "number" && (
          <div className="absolute bottom-2.5 left-4 z-20 flex items-center space-x-1.5 bg-black/55 backdrop-blur-sm px-2.5 py-1 rounded-full text-[11px] text-gray-200 border border-white/10">
            <svg className="w-3.5 h-3.5 text-teal-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
            </svg>
            <span>
              {activeStory.viewers_count} view{activeStory.viewers_count !== 1 ? "s" : ""}
            </span>
          </div>
        )}

        {/* Left / Right Tap Zones for easy navigation */}
        <button
          type="button"
          onClick={goPrev}
          aria-label="Previous"
          className="absolute left-0 top-24 bottom-16 w-1/3 z-10 cursor-pointer focus:outline-none"
        />
        <button
          type="button"
          onClick={goNext}
          aria-label="Next"
          className="absolute right-0 top-24 bottom-16 w-1/3 z-10 cursor-pointer focus:outline-none"
        />
      </div>

      {/* Right Arrow */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          goNext();
        }}
        className="hidden sm:flex items-center justify-center w-10 h-10 rounded-full bg-slate-900/80 border border-slate-700 text-white hover:bg-slate-800 ml-4 transition"
        title="Next story"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 5l7 7-7 7" />
        </svg>
      </button>
    </div>
  );
};

export default StoryViewerModal;
