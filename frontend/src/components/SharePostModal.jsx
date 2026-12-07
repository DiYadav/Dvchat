import { useState, useEffect } from "react";
import api from "../api/axios";

/**
 * SharePostModal
 * Props:
 *   post       — the post object { id, caption, image, author }
 *   onClose    — callback to close the modal
 */
const SharePostModal = ({ post, onClose }) => {
  const [friends, setFriends] = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(true);
  const [selected, setSelected] = useState(new Set());
  const [note, setNote] = useState("");
  const [sharing, setSharing] = useState(false);
  const [done, setDone] = useState(false);
  const [sentTo, setSentTo] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");

  // Load the user's following list (people they can share with)
  useEffect(() => {
    const fetchFriends = async () => {
      try {
        setLoadingFriends(true);
        const res = await api.get("/accounts/following/");
        if (res.data?.data) {
          setFriends(res.data.data);
        }
      } catch (err) {
        console.error("Failed to load friends:", err);
      } finally {
        setLoadingFriends(false);
      }
    };
    fetchFriends();
  }, []);

  const toggleSelect = (userId) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(userId) ? next.delete(userId) : next.add(userId);
      return next;
    });
  };

  const handleShare = async () => {
    if (selected.size === 0 || sharing) return;
    try {
      setSharing(true);
      const res = await api.post(`/accounts/posts/${post.id}/share/`, {
        user_ids: Array.from(selected),
        note: note.trim(),
      });
      setSentTo(res.data?.sent_to || []);
      setDone(true);
    } catch (err) {
      console.error("Share failed:", err);
    } finally {
      setSharing(false);
    }
  };

  const filteredFriends = friends.filter((u) =>
    u.username.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <svg className="w-5 h-5 text-teal-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
                d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
            </svg>
            <h3 className="font-bold text-white text-base">Share Post</h3>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition">✕</button>
        </div>

        {done ? (
          /* ── Success state ── */
          <div className="p-8 text-center space-y-4">
            <div className="w-14 h-14 mx-auto bg-teal-500/10 rounded-full flex items-center justify-center">
              <svg className="w-7 h-7 text-teal-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-white font-semibold text-sm">
              Post shared with {sentTo.length} friend{sentTo.length !== 1 ? "s" : ""}!
            </p>
            <p className="text-xs text-gray-400">
              {sentTo.map((u) => `@${u}`).join(", ")}
            </p>
            <button
              onClick={onClose}
              className="mt-2 bg-teal-500 hover:bg-teal-600 text-slate-950 font-bold px-6 py-2 rounded-xl text-sm transition"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            {/* Post preview */}
            <div className="px-5 py-3 border-b border-slate-800/60 flex items-center space-x-3 bg-slate-950/40">
              {post.image ? (
                <img
                  src={post.image}
                  alt="post"
                  onError={(e) => { e.target.onerror = null; e.target.style.display = "none"; }}
                  className="w-12 h-12 rounded-xl object-cover border border-slate-700 flex-shrink-0"
                />
              ) : post.video ? (
                <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center flex-shrink-0 text-teal-400">
                  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
                      d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                </div>
              ) : (
                <div className="w-12 h-12 rounded-xl bg-slate-800 flex items-center justify-center flex-shrink-0">
                  <svg className="w-5 h-5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2"
                      d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs text-teal-400 font-semibold">@{post.author}</p>
                <p className="text-xs text-gray-300 truncate">{post.caption || "No caption"}</p>
              </div>
            </div>

            {/* Search friends */}
            <div className="px-5 pt-4">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search friends..."
                className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-teal-500 transition"
              />
            </div>

            {/* Friends list */}
            <div className="max-h-52 overflow-y-auto divide-y divide-slate-800/40 mt-3 px-2">
              {loadingFriends ? (
                <div className="flex justify-center py-8">
                  <div className="w-6 h-6 border-4 border-teal-500 border-t-transparent rounded-full animate-spin"></div>
                </div>
              ) : filteredFriends.length === 0 ? (
                <p className="text-center text-xs text-gray-500 py-8">
                  {friends.length === 0
                    ? "Follow someone to share posts with them."
                    : "No friends match your search."}
                </p>
              ) : (
                filteredFriends.map((user) => {
                  const isSelected = selected.has(user.id);
                  return (
                    <button
                      key={user.id}
                      onClick={() => toggleSelect(user.id)}
                      className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-xl transition ${
                        isSelected ? "bg-teal-500/10" : "hover:bg-slate-800/60"
                      }`}
                    >
                      <img
                        src={user.profileimg || "/media/blank-profile-picture.png"}
                        alt={user.username}
                        onError={(e) => { e.target.onerror = null; e.target.src = "/media/blank-profile-picture.png"; }}
                        className="w-9 h-9 rounded-full object-cover border border-slate-700 flex-shrink-0"
                      />
                      <div className="flex-1 text-left min-w-0">
                        <p className={`text-sm font-semibold truncate ${isSelected ? "text-teal-400" : "text-white"}`}>
                          @{user.username}
                        </p>
                        {user.bio && <p className="text-[11px] text-gray-500 truncate">{user.bio}</p>}
                      </div>
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
                        isSelected ? "bg-teal-500 border-teal-500" : "border-slate-600"
                      }`}>
                        {isSelected && (
                          <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" />
                          </svg>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Note input + Send button */}
            <div className="px-5 py-4 border-t border-slate-800 space-y-3 mt-1">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add a message (optional)..."
                maxLength={120}
                className="w-full bg-slate-950 border border-slate-700 text-white rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-teal-500 transition"
              />
              <div className="flex items-center justify-between">
                <span className="text-xs text-gray-500">
                  {selected.size > 0
                    ? `${selected.size} friend${selected.size !== 1 ? "s" : ""} selected`
                    : "Select friends above"}
                </span>
                <button
                  onClick={handleShare}
                  disabled={selected.size === 0 || sharing}
                  className="flex items-center space-x-2 bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold px-5 py-2 rounded-xl text-sm transition shadow-md"
                >
                  {sharing ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                      <span>Sending...</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                      </svg>
                      <span>Send</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default SharePostModal;
