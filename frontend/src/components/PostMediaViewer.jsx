import { useEffect, useRef, useState } from "react";

const PLAY_EVENT = "dvchat-post-audio-play";

/**
 * Shared post media renderer used in Home feed and Profile posts list.
 * - Video posts (up to 35s) render with native video controls.
 * - Image posts with attached music auto-play when in view (default play mode)
 *   with a compact mute/unmute sound icon at the bottom-right corner.
 */
const PostMediaViewer = ({ post, maxHeightClass = "max-h-[500px]" }) => {
  const [muted, setMuted] = useState(false);
  const [inView, setInView] = useState(false);

  const containerRef = useRef(null);
  const audioRef = useRef(null);

  const clipStart = Number(post?.audio_start) || 0;
  const clipDuration = Math.min(35, Math.max(1, Number(post?.audio_duration) || 35));

  // Detect when this post is visible in the viewport so music plays automatically in view
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !post?.audio) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        setInView(Boolean(entry?.isIntersecting));
      },
      { threshold: 0.55 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [post?.audio]);

  // Pause other post audio clips when this post plays
  useEffect(() => {
    if (!post?.audio) return;
    const onOtherPlay = (e) => {
      if (e.detail !== post.id && audioRef.current) {
        audioRef.current.pause();
      }
    };
    window.addEventListener(PLAY_EVENT, onOtherPlay);
    return () => window.removeEventListener(PLAY_EVENT, onOtherPlay);
  }, [post?.id, post?.audio]);

  // Keep clip within [clipStart, clipStart + clipDuration] and loop while in view
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl || !post?.audio) return;

    const handleTimeUpdate = () => {
      if (audioEl.currentTime >= clipStart + clipDuration) {
        audioEl.currentTime = clipStart;
      }
    };

    const handleEnded = () => {
      audioEl.currentTime = clipStart;
      if (inView) {
        audioEl.play().catch(() => {});
      }
    };

    audioEl.addEventListener("timeupdate", handleTimeUpdate);
    audioEl.addEventListener("ended", handleEnded);
    return () => {
      audioEl.removeEventListener("timeupdate", handleTimeUpdate);
      audioEl.removeEventListener("ended", handleEnded);
    };
  }, [post?.audio, clipStart, clipDuration, inView]);

  // Auto-play when visible in viewport; pause when scrolled away or unmounted
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl || !post?.audio) return;

    audioEl.muted = muted;

    if (inView) {
      window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: post.id }));
      if (audioEl.currentTime < clipStart || audioEl.currentTime >= clipStart + clipDuration) {
        try {
          audioEl.currentTime = clipStart;
        } catch {
          // Ignore seek before metadata ready
        }
      }
      audioEl.play().catch(() => {
        // Browser blocked unmuted autoplay before interaction -> fall back to muted play
        audioEl.muted = true;
        setMuted(true);
        audioEl.play().catch(() => {});
      });
    } else {
      audioEl.pause();
    }

    return () => {
      audioEl.pause();
    };
  }, [inView, post?.id, post?.audio, clipStart, clipDuration]);

  // Sync mute state changes immediately
  useEffect(() => {
    const audioEl = audioRef.current;
    if (!audioEl || !post?.audio) return;
    audioEl.muted = muted;
    if (!muted && inView && audioEl.paused) {
      window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: post.id }));
      audioEl.play().catch(() => {});
    }
  }, [muted, inView, post?.id, post?.audio]);

  const toggleSilent = (e) => {
    e.stopPropagation();
    setMuted((prev) => !prev);
  };

  if (post?.video) {
    return (
      <div className={`relative bg-black ${maxHeightClass} overflow-hidden flex items-center justify-center`}>
        <video
          src={post.video}
          controls
          playsInline
          preload="metadata"
          className={`w-full object-contain ${maxHeightClass}`}
        />
        {post.video_duration > 0 && (
          <span className="absolute top-2.5 right-2.5 pointer-events-none bg-black/70 text-teal-300 text-[10px] font-semibold px-2 py-0.5 rounded-full border border-white/10">
            {Math.round(post.video_duration)}s
          </span>
        )}
      </div>
    );
  }

  if (!post?.image) return null;

  return (
    <div
      ref={containerRef}
      className={`relative bg-black ${maxHeightClass} overflow-hidden flex items-center justify-center`}
    >
      <img
        src={post.image}
        alt="Post content"
        onError={(e) => {
          e.target.onerror = null;
          e.target.style.display = "none";
        }}
        className={`w-full object-contain ${maxHeightClass}`}
        loading="lazy"
      />

      {post.audio && (
        <>
          <audio ref={audioRef} src={post.audio} preload="auto" />
          <button
            type="button"
            onClick={toggleSilent}
            className="absolute bottom-2.5 right-2.5 w-7 h-7 rounded-full bg-black/70 hover:bg-black/90 backdrop-blur-sm border border-white/15 text-white flex items-center justify-center transition shadow-md"
            title={
              muted
                ? `Unmute: ${post.audio_name || "Music"}`
                : `Silence: ${post.audio_name || "Music"}`
            }
            aria-label={muted ? "Unmute music" : "Silence music"}
          >
            {muted ? (
              <svg className="w-3.5 h-3.5 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                />
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"
                />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5 text-teal-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M15.536 8.464a5 5 0 010 7.072m2.828-9.9a9 9 0 010 12.728M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                />
              </svg>
            )}
          </button>
        </>
      )}
    </div>
  );
};

export default PostMediaViewer;
