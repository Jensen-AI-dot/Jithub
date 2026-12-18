import type { CategoryId } from "./categories";
import type { PlatformId } from "./platforms";

export interface Download {
  url: string;
  name: string;
  size: number;
  /** false = opens a website/repo rather than a file */
  file: boolean;
}

export interface App {
  /** Set by the catalog when an active paid placement applies (shows the Sponsored label). */
  sponsored?: boolean;
  owner: string;
  name: string;
  fullName: string;
  description: string;
  stars: number;
  forks: number;
  license: string;
  topics: string[];
  avatar: string;
  language: string | null;
  homepage: string | null;
  url: string;
  pushedAt: string;
  /** Direct download for the platform this app was listed under */
  download?: Download;
  /** Every platform this app has a download for (set by the ingest job) */
  downloads?: Partial<Record<PlatformId, Download>>;
  version?: string;
  /** The app's own icon (found in its repo); absent = show a platform placeholder */
  icon?: string;
  /** Copyable install commands found in the README (set by the ingest job) */
  installs?: { manager: string; cmd: string }[];
  /** Screenshots found in the README (set by the ingest job) */
  screenshots?: string[];
  /** Category ids (set by the catalog: admin choice, else guessed from topics/description) */
  categories?: CategoryId[];
}
