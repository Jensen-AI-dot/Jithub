export type PlatformId = "android" | "ios" | "windows" | "macos" | "linux" | "web";

export interface Platform {
  id: PlatformId;
  label: string;
  /** GitHub topics used to discover apps for this platform */
  topics: string[];
  minStars: number;
  /** release-asset matcher */
  asset: RegExp;
}

export const PLATFORMS: Record<PlatformId, Platform> = {
  android: { id: "android", label: "Android", topics: ["android-app", "android"], minStars: 300, asset: /\.apk$/i },
  ios: { id: "ios", label: "iOS", topics: ["ios-app", "ios"], minStars: 300, asset: /\.ipa$/i },
  windows: { id: "windows", label: "Windows", topics: ["windows-app", "windows"], minStars: 500, asset: /(\.exe|\.msi|\.msix|win(dows)?[-_.]?.*\.zip)$/i },
  macos: { id: "macos", label: "macOS", topics: ["macos-app", "macos"], minStars: 500, asset: /(\.dmg|\.pkg|(mac|darwin|osx).*\.zip)$/i },
  linux: { id: "linux", label: "Linux", topics: ["linux-app", "linux"], minStars: 500, asset: /(\.appimage|\.deb|\.rpm|\.flatpak|\.snap|linux.*\.tar\.(gz|xz))$/i },
  web: { id: "web", label: "Web apps", topics: ["self-hosted"], minStars: 1500, asset: /^$/ },
};

export const PLATFORM_ORDER: PlatformId[] = ["android", "ios", "windows", "macos", "linux", "web"];

export function isPlatform(s: string): s is PlatformId {
  return s in PLATFORMS;
}

export function platformsFromAssets(names: string[]): PlatformId[] {
  return PLATFORM_ORDER.filter((id) => id !== "web" && names.some((n) => PLATFORMS[id].asset.test(n)));
}
