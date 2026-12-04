export const STORY_GRADIENTS = [
  {
    id: "teal-emerald",
    label: "DVChat Teal",
    classes: "from-teal-500 via-emerald-600 to-cyan-700",
    swatch: "bg-gradient-to-br from-teal-400 to-emerald-600",
  },
  {
    id: "indigo-purple",
    label: "Midnight",
    classes: "from-indigo-600 via-purple-700 to-slate-900",
    swatch: "bg-gradient-to-br from-indigo-500 to-purple-700",
  },
  {
    id: "rose-amber",
    label: "Sunset",
    classes: "from-rose-500 via-orange-500 to-amber-500",
    swatch: "bg-gradient-to-br from-rose-500 to-amber-500",
  },
  {
    id: "cyan-blue",
    label: "Ocean",
    classes: "from-cyan-500 via-blue-600 to-indigo-800",
    swatch: "bg-gradient-to-br from-cyan-400 to-blue-700",
  },
  {
    id: "slate-dark",
    label: "Minimal",
    classes: "from-slate-800 via-slate-900 to-black",
    swatch: "bg-gradient-to-br from-slate-700 to-slate-950",
  },
];

export function getGradientById(id) {
  return STORY_GRADIENTS.find((g) => g.id === id) || STORY_GRADIENTS[0];
}

export function formatStoryRemaining(expiresAt) {
  if (!expiresAt) return "24h";
  const expiresMs = typeof expiresAt === "number" ? expiresAt : new Date(expiresAt).getTime();
  const diffMs = Math.max(0, expiresMs - Date.now());
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  const mins = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
  if (hours >= 1) return `${hours}h left`;
  if (mins >= 1) return `${mins}m left`;
  return "Expiring soon";
}

export function formatStoryAgo(createdAt) {
  if (!createdAt) return "just now";
  const createdMs = typeof createdAt === "number" ? createdAt : new Date(createdAt).getTime();
  const secs = Math.max(0, Math.floor((Date.now() - createdMs) / 1000));
  if (secs < 60) return "just now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  return `${hrs}h ago`;
}
