import { useRef } from "react";
import { Link } from "react-router-dom";

/**
 * Horizontal scrollable People-to-Follow strip inserted between feed posts.
 * Cards use a square aspect ratio with curved corners (rounded-2xl).
 */
const InFeedSuggestionsStrip = ({
  suggestions,
  onFollowUser,
  onRefresh,
  refreshing,
}) => {
  const scrollRef = useRef(null);

  if (!suggestions || suggestions.length === 0) return null;

  const scrollByAmount = (dir) => {
    scrollRef.current?.scrollBy({ left: dir * 280, behavior: "smooth" });
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg">
      {/* Header */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center space-x-2">
          <h3 className="text-xs font-bold text-white uppercase tracking-wider">
            Suggested for You
          </h3>
          <span className="text-[10px] text-teal-400 bg-teal-500/10 border border-teal-500/20 px-2 py-0.5 rounded-full">
            People to Follow
          </span>
        </div>
        <div className="flex items-center space-x-1.5">
          {onRefresh && (
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              className="text-[11px] text-teal-400 hover:text-teal-300 px-2 py-1 rounded-lg hover:bg-slate-800 transition disabled:opacity-50"
            >
              {refreshing ? "..." : "Refresh"}
            </button>
          )}
          <button
            type="button"
            onClick={() => scrollByAmount(-1)}
            className="p-1 text-gray-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
            title="Scroll left"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => scrollByAmount(1)}
            className="p-1 text-gray-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
            title="Scroll right"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </div>
      </div>

      {/* Horizontal Scrollable Strip (Square Cards with Curved Corners) */}
      <div
        ref={scrollRef}
        className="flex items-stretch space-x-3.5 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
      >
        {suggestions.map((user) => (
          <div
            key={user.id}
            className="flex-shrink-0 w-40 aspect-square bg-slate-950 border border-slate-800 hover:border-teal-500/40 rounded-2xl p-3 flex flex-col items-center justify-between text-center transition shadow"
          >
            <Link
              to={`/profile/${user.username}`}
              className="flex flex-col items-center space-y-1.5 w-full group min-w-0"
            >
              <img
                src={user.profileimg || "/media/blank-profile-picture.png"}
                alt={user.username}
                onError={(e) => {
                  e.target.onerror = null;
                  e.target.src = "/media/blank-profile-picture.png";
                }}
                className="w-14 h-14 rounded-xl object-cover border border-slate-700 group-hover:border-teal-400 transition"
              />
              <p className="text-xs font-bold text-white group-hover:text-teal-400 truncate w-full transition">
                @{user.username}
              </p>
              <p className="text-[10px] text-gray-400 truncate w-full">
                {user.mutual_count > 0
                  ? `${user.mutual_count} mutual friend${user.mutual_count !== 1 ? "s" : ""}`
                  : user.bio || "New on DVChat"}
              </p>
            </Link>

            <button
              type="button"
              onClick={() => onFollowUser(user.id, user.username)}
              disabled={user.is_requested}
              className={`w-full py-1.5 rounded-xl text-[11px] font-semibold transition border ${
                user.is_requested
                  ? "bg-slate-800 text-teal-400 border-teal-500/40"
                  : "bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white border-transparent shadow-sm"
              }`}
            >
              {user.is_requested ? "Requested" : "Follow"}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default InFeedSuggestionsStrip;
