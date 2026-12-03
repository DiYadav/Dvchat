import { useEffect, useRef, useState } from "react";
import api from "../api/axios";
import CreateStoryModal from "./CreateStoryModal";
import StoryViewerModal from "./StoryViewerModal";

const StoriesBar = ({ currentUser, refreshTrigger = 0 }) => {
  const [storyGroups, setStoryGroups] = useState([]);
  const [followingCount, setFollowingCount] = useState(0);
  const [loadingStories, setLoadingStories] = useState(true);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [viewerGroupIndex, setViewerGroupIndex] = useState(null);

  const scrollContainerRef = useRef(null);

  const fetchStories = async () => {
    try {
      const res = await api.get("/accounts/stories/");
      if (Array.isArray(res.data?.data)) {
        setStoryGroups(res.data.data);
      }
      if (typeof res.data?.following_count === "number") {
        setFollowingCount(res.data.following_count);
      }
    } catch (err) {
      console.error("Failed to fetch stories:", err);
    } finally {
      setLoadingStories(false);
    }
  };

  useEffect(() => {
    fetchStories();
  }, [currentUser?.id, refreshTrigger]);

  // Periodically re-sync so stories past 24h expire cleanly
  useEffect(() => {
    const timer = setInterval(fetchStories, 60000);
    return () => clearInterval(timer);
  }, []);

  const ownGroupIndex = storyGroups.findIndex((g) => g.is_own);
  const ownGroup = ownGroupIndex !== -1 ? storyGroups[ownGroupIndex] : null;
  const followedGroups = storyGroups.filter((g) => !g.is_own);

  const handleStoryCreated = () => {
    fetchStories();
  };

  const handleStoryViewed = async (storyId) => {
    // Optimistically mark viewed in state
    setStoryGroups((prev) =>
      prev.map((group) => ({
        ...group,
        stories: group.stories.map((st) =>
          st.id === storyId ? { ...st, is_viewed: true } : st
        ),
      }))
    );
    try {
      await api.post(`/accounts/stories/${storyId}/view/`);
    } catch (err) {
      console.error("Failed to mark story viewed:", err);
    }
  };

  const handleDeleteStory = async (storyId) => {
    try {
      await api.delete(`/accounts/stories/${storyId}/`);
      setStoryGroups((prev) =>
        prev
          .map((group) => ({
            ...group,
            stories: group.stories.filter((st) => st.id !== storyId),
          }))
          .filter((group) => group.stories.length > 0)
      );
    } catch (err) {
      console.error("Failed to delete story:", err);
    }
  };

  const scrollStories = (direction) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * 240, behavior: "smooth" });
  };

  const hasMyActiveStory = Boolean(ownGroup && ownGroup.stories.length > 0);
  const hasUnseenMyStory = hasMyActiveStory && ownGroup.stories.some((s) => !s.is_viewed);

  return (
    <>
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center space-x-2">
            <h2 className="text-xs font-bold text-white uppercase tracking-wider">
              Stories
            </h2>
            <span className="text-[10px] text-teal-400/90 bg-teal-500/10 border border-teal-500/20 px-2 py-0.5 rounded-full">
              24h
            </span>
          </div>
          <div className="flex items-center space-x-1">
            <button
              type="button"
              onClick={() => scrollStories(-1)}
              className="p-1 text-gray-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
              title="Scroll left"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" />
              </svg>
            </button>
            <button
              type="button"
              onClick={() => scrollStories(1)}
              className="p-1 text-gray-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
              title="Scroll right"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5l7 7-7 7" />
              </svg>
            </button>
          </div>
        </div>

        {/* Horizontal Scrollable Story Strip */}
        <div
          ref={scrollContainerRef}
          className="flex items-start space-x-4 overflow-x-auto pb-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
        >
          {/* Tile 1: Your Story / Create Story */}
          <div className="flex flex-col items-center space-y-1.5 flex-shrink-0 w-16">
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  if (hasMyActiveStory) {
                    setViewerGroupIndex(ownGroupIndex);
                  } else {
                    setIsCreateOpen(true);
                  }
                }}
                className={`p-[2.5px] rounded-full transition transform hover:scale-105 focus:outline-none ${
                  hasMyActiveStory
                    ? hasUnseenMyStory
                      ? "bg-gradient-to-tr from-teal-400 via-emerald-400 to-cyan-400"
                      : "bg-slate-600"
                    : "border-2 border-dashed border-slate-700 hover:border-teal-400"
                }`}
                title={hasMyActiveStory ? "View your story" : "Create a story"}
              >
                <div className="p-0.5 bg-slate-900 rounded-full">
                  <img
                    src={currentUser?.profileimg || "/media/blank-profile-picture.png"}
                    alt="Your story"
                    onError={(e) => {
                      e.target.onerror = null;
                      e.target.src = "/media/blank-profile-picture.png";
                    }}
                    className="w-[52px] h-[52px] rounded-full object-cover"
                  />
                </div>
              </button>

              {/* '+' Badge to always allow adding a new story */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsCreateOpen(true);
                }}
                className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-400 hover:to-emerald-500 text-slate-950 border-2 border-slate-900 flex items-center justify-center shadow transition"
                title="Add story"
              >
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M12 4v16m8-8H4" />
                </svg>
              </button>
            </div>
            <span className="text-[11px] font-medium text-gray-300 truncate w-full text-center">
              {hasMyActiveStory ? "Your Story" : "Add Story"}
            </span>
          </div>

          {/* Followed Users' Active Stories */}
          {loadingStories ? (
            <div className="flex items-center px-3 py-2 text-xs text-gray-500 self-center">
              Loading stories...
            </div>
          ) : followedGroups.length === 0 ? (
            <div className="flex items-center px-3 py-2 text-xs text-gray-500 self-center">
              {followingCount === 0
                ? "Follow friends to see their 24h stories here."
                : "No active stories from friends you follow right now."}
            </div>
          ) : (
            followedGroups.map((group) => {
              const groupIdxInAll = storyGroups.findIndex(
                (g) => g.user_id === group.user_id
              );
              const hasUnseen = group.stories.some((s) => !s.is_viewed);

              return (
                <button
                  key={group.user_id}
                  type="button"
                  onClick={() => setViewerGroupIndex(groupIdxInAll)}
                  className="flex flex-col items-center space-y-1.5 flex-shrink-0 w-16 group focus:outline-none"
                  title={`View @${group.username}'s story`}
                >
                  <div
                    className={`p-[2.5px] rounded-full transition transform group-hover:scale-105 ${
                      hasUnseen
                        ? "bg-gradient-to-tr from-teal-400 via-emerald-400 to-cyan-400"
                        : "bg-slate-700"
                    }`}
                  >
                    <div className="p-0.5 bg-slate-900 rounded-full">
                      <img
                        src={group.avatar || "/media/blank-profile-picture.png"}
                        alt={group.username}
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src = "/media/blank-profile-picture.png";
                        }}
                        className="w-[52px] h-[52px] rounded-full object-cover"
                      />
                    </div>
                  </div>
                  <span className="text-[11px] text-gray-300 group-hover:text-teal-400 truncate w-full text-center transition">
                    @{group.username}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Create Story Modal */}
      <CreateStoryModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onStoryCreated={handleStoryCreated}
        currentUser={currentUser}
      />

      {/* Story Viewer Modal */}
      {viewerGroupIndex !== null && (
        <StoryViewerModal
          storyGroups={storyGroups}
          initialGroupIndex={viewerGroupIndex}
          currentUser={currentUser}
          onClose={() => setViewerGroupIndex(null)}
          onStoryViewed={handleStoryViewed}
          onDeleteStory={handleDeleteStory}
          onAddAnotherStory={() => setIsCreateOpen(true)}
        />
      )}
    </>
  );
};

export default StoriesBar;
