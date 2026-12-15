import { supabase, isSupabaseConfigured } from './supabaseClient';
import { AppVersionInfo, CURRENT_VERSION, compareVersions } from './updateService';

export interface ReleaseInfo {
  id: string | number;
  latest_version: string;
  build_number: string;
  release_id: string;
  release_date: string;
  mandatory: boolean;
  minimum_supported_version: string;
  apk_name: string | null;
  apk_size: number | string | null;
  download_url: string | null;
  release_notes: string | null;
  announcement: string | null;
  edition: string;
  is_active: boolean;
  created_at: string;
}

export interface GitHubRelease {
  tagName: string;
  publishedAt: string;
  body: string;
  apkName: string | null;
  apkSize: number | null;
  downloadUrl: string | null;
  htmlUrl: string;
  hasApkAsset: boolean;
}

export type PlatformType = 'android_browser' | 'capacitor_android' | 'ios_browser' | 'desktop_browser';

export function detectPlatform(): PlatformType {
  if (typeof window === 'undefined') return 'desktop_browser';
  const ua = navigator.userAgent || '';
  const isCapacitor = !!(window as any).Capacitor?.isNativePlatform?.() || !!(window as any).Capacitor?.isNative;
  const isAndroid = /android/i.test(ua);
  const isIOS = /iphone|ipad|ipod/i.test(ua);

  if (isCapacitor) return 'capacitor_android';
  if (isAndroid) return 'android_browser';
  if (isIOS) return 'ios_browser';
  return 'desktop_browser';
}

export class ReleaseService {
  private static cachedRelease: ReleaseInfo | null = null;
  private static gitHubReleaseCache: GitHubRelease | null = null;

  /**
   * Fetches the latest release directly from GitHub Releases API:
   * https://api.github.com/repos/ar468jun-eng/business-wages/releases/latest
   */
  public static async getGitHubLatestRelease(forceRefresh = false): Promise<GitHubRelease | null> {
    if (this.gitHubReleaseCache && !forceRefresh) {
      return this.gitHubReleaseCache;
    }

    try {
      const response = await fetch('https://api.github.com/repos/ar468jun-eng/business-wages/releases/latest', {
        headers: {
          'Accept': 'application/vnd.github.v3+json'
        }
      });

      if (!response.ok) {
        console.warn(`[ReleaseService] GitHub Releases API returned status ${response.status}`);
        return null;
      }

      const data = await response.json();
      const assets = Array.isArray(data.assets) ? data.assets : [];

      // Find first .apk asset or application/vnd.android.package-archive
      const apkAsset = assets.find((asset: any) => {
        const name = (asset.name || '').toLowerCase();
        const contentType = asset.content_type || '';
        return name.endsWith('.apk') || contentType === 'application/vnd.android.package-archive';
      });

      const release: GitHubRelease = {
        tagName: data.tag_name || 'v1.0.0',
        publishedAt: data.published_at ? new Date(data.published_at).toLocaleDateString() : CURRENT_VERSION.releaseDate,
        body: data.body || 'New update released on GitHub.',
        apkName: apkAsset ? apkAsset.name : null,
        apkSize: apkAsset ? apkAsset.size : null,
        downloadUrl: apkAsset ? apkAsset.browser_download_url : null,
        htmlUrl: data.html_url || 'https://github.com/ar468jun-eng/business-wages/releases/latest',
        hasApkAsset: !!apkAsset && !!apkAsset.browser_download_url
      };

      this.gitHubReleaseCache = release;
      return release;
    } catch (err) {
      console.warn('[ReleaseService] Failed to fetch GitHub release:', err);
      return null;
    }
  }

  /**
   * Safe helper to get the local fallback ReleaseInfo matching CURRENT_VERSION.
   */
  public static getFallbackRelease(): ReleaseInfo {
    return {
      id: 'local-fallback',
      latest_version: CURRENT_VERSION.versionName,
      build_number: CURRENT_VERSION.buildNumber,
      release_id: CURRENT_VERSION.releaseId,
      release_date: CURRENT_VERSION.releaseDate,
      mandatory: false,
      minimum_supported_version: CURRENT_VERSION.versionName,
      apk_name: null,
      apk_size: null,
      download_url: null,
      release_notes: 'Running the locally installed build.',
      announcement: null,
      edition: CURRENT_VERSION.edition,
      is_active: true,
      created_at: new Date().toISOString()
    };
  }

  /**
   * Fetches the currently active release from the Supabase 'app_updates' table.
   * Filters by is_active = true, orders by created_at desc, and limits to 1.
   * If offline, unconfigured, or error occurs, handles gracefully by falling back to local metadata.
   */
  public static async getCurrentRelease(): Promise<ReleaseInfo> {
    if (!isSupabaseConfigured || !supabase) {
      return this.cachedRelease || this.getFallbackRelease();
    }

    try {
      const { data, error } = await supabase
        .from('app_updates')
        .select('*')
        .eq('is_active', true)
        .order('created_at', { ascending: false })
        .limit(1);

      if (error) {
        console.error('[ReleaseService] Supabase query error:', error);
        return this.cachedRelease || this.getFallbackRelease();
      }

      if (data && data.length > 0) {
        const dbRelease = data[0];
        const release: ReleaseInfo = {
          id: dbRelease.id,
          latest_version: dbRelease.latest_version || dbRelease.latestVersion || CURRENT_VERSION.versionName,
          build_number: dbRelease.build_number || dbRelease.buildNumber || CURRENT_VERSION.buildNumber,
          release_id: dbRelease.release_id || dbRelease.releaseId || CURRENT_VERSION.releaseId,
          release_date: dbRelease.release_date || dbRelease.releaseDate || CURRENT_VERSION.releaseDate,
          mandatory: dbRelease.mandatory !== undefined ? dbRelease.mandatory : false,
          minimum_supported_version: dbRelease.minimum_supported_version || dbRelease.minSupportedVersion || CURRENT_VERSION.versionName,
          apk_name: dbRelease.apk_name || dbRelease.apkName || null,
          apk_size: dbRelease.apk_size || dbRelease.apkSize || null,
          download_url: dbRelease.download_url || dbRelease.downloadUrl || null,
          release_notes: dbRelease.release_notes || dbRelease.releaseNotes || null,
          announcement: dbRelease.announcement || null,
          edition: dbRelease.edition || CURRENT_VERSION.edition,
          is_active: dbRelease.is_active !== undefined ? dbRelease.is_active : true,
          created_at: dbRelease.created_at || new Date().toISOString()
        };
        this.cachedRelease = release;
        return release;
      }
    } catch (err) {
      console.error('[ReleaseService] Fetch failed:', err);
    }

    return this.cachedRelease || this.getFallbackRelease();
  }

  /**
   * Returns the centrally configured installed AppVersionInfo metadata.
   */
  public static getInstalledVersion(): AppVersionInfo {
    return CURRENT_VERSION;
  }

  /**
   * Compares the installed version against the latest version.
   * Returns true if there is a newer release.
   */
  public static isUpdateAvailable(release: ReleaseInfo): boolean {
    return compareVersions(release.latest_version, CURRENT_VERSION.versionName) > 0;
  }

  /**
   * Determines if a mandatory update is required.
   * Returns true if the latest release is marked mandatory and is newer,
   * OR if the currently installed version is less than the minimum supported version.
   */
  public static isMandatoryUpdate(release: ReleaseInfo): boolean {
    const updateAvailable = this.isUpdateAvailable(release);
    const belowMinimum = compareVersions(CURRENT_VERSION.versionName, release.minimum_supported_version) < 0;
    return updateAvailable && (release.mandatory || belowMinimum);
  }
}
