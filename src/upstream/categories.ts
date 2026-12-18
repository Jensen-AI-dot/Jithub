import type { App } from "./types";

export type CategoryId =
  | "ai" | "developer" | "media" | "productivity" | "privacy" | "system"
  | "servers" | "network" | "communication" | "graphics" | "reading" | "games" | "other";

export interface Category {
  id: CategoryId;
  label: string;
  blurb: string;
  /** glyph name for <Icon> */
  icon: string;
  /** tile background */
  bg: string;
  /** GitHub topics that put an app in this category (exact match) */
  topics: string[];
  /** words in the description that hint at this category (weaker than a topic) */
  words?: RegExp;
  /** GitHub topics searched live to find more apps for this category (the most specific ones) */
  discover?: string[];
}

/** Minimum stars for apps found live on GitHub for a category page. */
export const DISCOVER_MIN_STARS = 200;

export const CATEGORIES: Record<CategoryId, Category> = {
  ai: {
    id: "ai", label: "AI & assistants", icon: "sparkle", bg: "linear-gradient(145deg,#C58BFF,#6E3BD8)",
    discover: ["llm", "ai-agents", "mcp"],
    blurb: "Open-source AI apps: local LLMs, chat clients, coding agents and MCP tools.",
    topics: ["ai", "llm", "llms", "ai-agent", "ai-agents", "agent", "agents", "agentic-ai", "agentic-workflow", "multi-agent", "autonomous-agents", "agent-framework", "agent-orchestration", "mcp", "mcp-server", "model-context-protocol", "openai", "chatgpt", "claude", "claude-code", "anthropic", "codex", "gemini", "deepseek", "ollama", "local-llm", "local-ai", "rag", "ai-assistant", "ai-tools", "chatbot", "computer-use", "opencode", "openclaw", "whisper", "speech-to-text", "text-to-speech", "tts", "stable-diffusion", "gpt"],
    words: /\b(llms?|ai|gpt|chatgpt|agents?|machine learning|neural)\b/i,
  },
  developer: {
    id: "developer", label: "Developer tools", icon: "code", bg: "linear-gradient(145deg,#6FA8FF,#2953C9)",
    discover: ["developer-tools", "terminal", "git-client"],
    blurb: "Open-source developer tools: terminals, editors, Git clients, API and database tools.",
    topics: ["developer-tools", "devtools", "cli", "command-line", "terminal", "terminal-emulator", "shell", "tui", "git", "github", "git-client", "api", "api-client", "ide", "editor", "code-editor", "xcode", "android-studio", "devops", "database", "sql", "database-client", "reverse-engineering", "package-manager", "homebrew", "debugging", "adb", "regex", "json", "http-client"],
    words: /\b(developers?|terminal|git|ide|code editor|debugg\w*|api client|database client)\b/i,
  },
  media: {
    id: "media", label: "Music & video", icon: "play", bg: "linear-gradient(145deg,#FF7A8A,#D3264A)",
    discover: ["music-player", "video-player", "youtube-downloader"],
    blurb: "Open-source music players, video players, downloaders and streaming apps.",
    topics: ["music", "music-player", "audio", "audio-player", "player", "video", "video-player", "youtube", "youtube-dl", "yt-dlp", "downloader", "video-downloader", "streaming", "spotify", "ffmpeg", "exoplayer", "media3", "mpv", "iptv", "podcast", "podcasts", "jellyfin", "plex", "recording", "screen-recorder", "video-editor", "subtitles", "lyrics", "equalizer"],
    words: /\b(music|audio|video|player|youtube|stream\w*|podcasts?|media)\b/i,
  },
  productivity: {
    id: "productivity", label: "Productivity & notes", icon: "note", bg: "linear-gradient(145deg,#FFD05A,#E8930C)",
    discover: ["note-taking", "productivity", "markdown-editor"],
    blurb: "Open-source note-taking, to-do, calendar, PDF and office apps.",
    topics: ["productivity", "note-taking", "notes", "notes-app", "markdown", "markdown-editor", "wiki", "knowledge-base", "knowledge-management", "pkm", "pdf", "pdf-viewer", "office", "todo", "todo-app", "task-manager", "calendar", "ocr", "translation", "translator", "time-tracking", "pomodoro", "habit-tracker", "whiteboard", "mind-map", "spreadsheet", "finance", "budget"],
    words: /\b(notes?|to-?do|tasks?|calendar|pdf|productivity|markdown|knowledge|translat\w*|budget)\b/i,
  },
  privacy: {
    id: "privacy", label: "Privacy & security", icon: "lock", bg: "linear-gradient(145deg,#4FD1A5,#11845E)",
    discover: ["privacy", "vpn", "password-manager"],
    blurb: "Open-source VPNs, proxies, ad blockers, password managers and encryption tools.",
    topics: ["privacy", "security", "cybersecurity", "vpn", "wireguard", "openvpn", "proxy", "shadowsocks", "v2ray", "xray", "clash", "clash-meta", "mihomo", "sing-box", "trojan", "firewall", "encryption", "e2ee", "password-manager", "passwords", "2fa", "totp", "authenticator", "adblock", "ad-blocker", "dns", "tor", "anonymity", "pentesting", "antivirus"],
    words: /\b(privacy|private|secur\w*|vpn|proxy|encrypt\w*|passwords?|ad-?block\w*|firewall|tracking)\b/i,
  },
  system: {
    id: "system", label: "System utilities", icon: "wrench", bg: "linear-gradient(145deg,#9BA9BC,#4B576B)",
    discover: ["utility", "menubar-app", "system-monitor"],
    blurb: "Open-source system tools: cleaners, tweaks, menu-bar apps, launchers and file managers.",
    topics: ["utility", "utilities", "tools", "system", "system-monitor", "disk-cleaner", "cache-cleaner", "disk-space", "cleanup", "debloat", "tweaks", "optimization", "menu-bar", "menubar", "menubar-app", "menu-bar-app", "keyboard", "keyboard-shortcuts", "hotkeys", "wallpaper", "wallpaper-engine", "launcher", "file-manager", "file-explorer", "clipboard", "clipboard-manager", "window-manager", "screenshot", "backup", "shizuku", "root", "magisk", "battery", "uefi", "bootloader", "drivers", "installer", "launcher-app"],
    words: /\b(menu ?bar|clean\w*|tweak\w*|utilit\w*|launcher|file manager|clipboard|window manag\w*|screenshots?|wallpapers?|battery|system)\b/i,
  },
  servers: {
    id: "servers", label: "Servers & homelab", icon: "server", bg: "linear-gradient(145deg,#8E9BFF,#4048B8)",
    discover: ["homelab", "home-automation", "monitoring"],
    blurb: "Self-hosted servers and homelab tools: dashboards, monitoring, home automation and containers.",
    topics: ["homelab", "self-hosting", "home-assistant", "home-automation", "smart-home", "monitoring", "observability", "prometheus", "grafana", "dashboard", "homepage", "server", "docker-compose", "containers", "kubernetes", "virtualization", "qemu", "raspberry-pi", "nas", "analytics", "logging", "uptime", "status-page", "cms", "clickhouse", "postgresql"],
    words: /\b(self-?host\w*|homelab|server|dashboard|monitor\w*|home automation|container\w*|kubernetes|virtual machines?)\b/i,
  },
  network: {
    id: "network", label: "Remote & networking", icon: "wifi", bg: "linear-gradient(145deg,#5AD7F0,#1688B5)",
    discover: ["remote-desktop", "file-sharing", "download-manager"],
    blurb: "Open-source remote-desktop, screen-mirroring, file-sharing and network tools.",
    topics: ["rdp", "remote-desktop", "vnc", "ssh", "network", "networking", "network-monitoring", "mirroring", "screen-mirroring", "screen-sharing", "file-sharing", "file-transfer", "sync", "file-sync", "airdrop", "p2p", "torrent", "bittorrent", "download-manager", "wifi", "bluetooth", "kdeconnect", "remote-control"],
    words: /\b(remote|mirror\w*|ssh|rdp|vnc|network\w*|file (sharing|transfer)|share files|sync\w*|torrents?|p2p)\b/i,
  },
  communication: {
    id: "communication", label: "Chat & social", icon: "chat", bg: "linear-gradient(145deg,#7FE07A,#2E9E3A)",
    discover: ["messenger", "email-client", "matrix"],
    blurb: "Open-source messengers, email clients and social-network apps.",
    topics: ["chat", "messaging", "messenger", "matrix", "telegram", "discord", "email", "email-client", "mail", "mastodon", "fediverse", "activitypub", "social", "social-network", "xmpp", "signal", "whatsapp", "irc", "reddit", "twitter", "bluesky", "voip", "notifications"],
    words: /\b(chat|messag\w*|e-?mail|social|telegram|discord|mastodon|fediverse|reddit)\b/i,
  },
  graphics: {
    id: "graphics", label: "Photo & design", icon: "image", bg: "linear-gradient(145deg,#FFA36B,#E0581F)",
    discover: ["image-editor", "photo", "drawing"],
    blurb: "Open-source photo editors, galleries, drawing and design tools.",
    topics: ["image", "images", "image-editor", "image-processing", "photo", "photos", "photography", "gallery", "camera", "drawing", "paint", "design", "design-tools", "figma", "svg", "icons", "3d", "blender", "animation", "color-picker", "pixel-art", "diagram"],
    words: /\b(photos?|images?|gallery|camera|draw\w*|design|paint\w*|icons?|3d|diagrams?)\b/i,
  },
  reading: {
    id: "reading", label: "Books & reading", icon: "book", bg: "linear-gradient(145deg,#D9A877,#9A5F2B)",
    discover: ["manga-reader", "ebook-reader", "rss-reader"],
    blurb: "Open-source e-book readers, manga and comic apps, and RSS readers.",
    topics: ["manga", "manga-reader", "comics", "comic", "ebook", "ebooks", "ebook-reader", "epub", "reader", "books", "kindle", "rss", "rss-reader", "feed-reader", "news", "read-later", "anime"],
    words: /\b(manga|comics?|e-?books?|epub|readers?|rss|feeds?|news|anime)\b/i,
  },
  games: {
    id: "games", label: "Games & emulators", icon: "game", bg: "linear-gradient(145deg,#FF7BD5,#B42E8E)",
    discover: ["emulator", "game-launcher", "game"],
    blurb: "Open-source games, emulators, game launchers and gaming tools.",
    topics: ["game", "games", "gaming", "emulator", "emulation", "retro", "retroarch", "minecraft", "steam", "game-launcher", "godot", "nintendo", "switch", "playstation", "xbox", "controller", "chess"],
    words: /\b(games?|gaming|emulat\w*|steam|minecraft|consoles?)\b/i,
  },
  other: {
    id: "other", label: "Everything else", icon: "box", bg: "linear-gradient(145deg,#B9C2CE,#6B7787)",
    blurb: "Open-source apps that don't fit neatly anywhere else.",
    topics: [],
  },
};

export const CATEGORY_ORDER: CategoryId[] = ["ai", "developer", "productivity", "media", "privacy", "system", "servers", "network", "communication", "graphics", "reading", "games", "other"];

export const isCategory = (s: string): s is CategoryId => Object.prototype.hasOwnProperty.call(CATEGORIES, s);

/** How many categories an app can be listed under at most. */
export const MAX_CATEGORIES = 2;

const cache = new Map<string, CategoryId[]>();

/**
 * Best-guess categories from the app's GitHub topics (strong signal) and description (weak signal).
 * Always returns at least one category ("other" when nothing matches).
 */
export function autoCategories(app: Pick<App, "fullName" | "topics" | "description">): CategoryId[] {
  const key = `${app.fullName}\u0000${app.topics.join(",")}\u0000${app.description}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const topics = new Set(app.topics.map((t) => t.toLowerCase()));
  const desc = app.description ?? "";
  const scored: { id: CategoryId; s: number }[] = [];
  for (const id of CATEGORY_ORDER) {
    const c = CATEGORIES[id];
    let s = 0;
    for (const t of c.topics) if (topics.has(t)) s += 3;
    // description words count once each, and never outweigh a single matching topic
    if (c.words) s += Math.min(2, new Set((desc.match(new RegExp(c.words.source, "gi")) ?? []).map((w) => w.toLowerCase())).size);
    if (s > 0) scored.push({ id, s });
  }
  scored.sort((a, b) => b.s - a.s);
  // keep the runner-up only when it is nearly as strong as the winner
  const out = scored.filter((x, i) => i === 0 || x.s >= scored[0].s * 0.6).slice(0, MAX_CATEGORIES).map((x) => x.id);
  const res: CategoryId[] = out.length ? out : ["other"];
  if (cache.size > 5000) cache.clear();
  cache.set(key, res);
  return res;
}
