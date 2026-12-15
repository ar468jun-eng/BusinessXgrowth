export interface AppVersionInfo {
  appName: string;
  versionName: string;
  buildNumber: string;
  releaseDate: string;
  edition: string;
  license: string;
  releaseId: string;
}

export interface RemoteVersionResponse {
  latestVersion: string;
  latestBuild: string;
  latestReleaseDate: string;
  minSupportedVersion: string;
  minimumSupportedVersion?: string; // Backwards compatibility alias
  isMandatory: boolean;
  mandatory?: boolean; // Backwards compatibility alias
  releaseNotes: string;
  apkDownloadUrl: string;
  downloadUrl?: string; // Backwards compatibility alias
  announcement?: {
    active: boolean;
    title: string;
    message: string;
  };
  maintenanceMode: {
    active: boolean;
    message?: string;
  };
  maintenance?: { // Backwards compatibility alias
    active: boolean;
    message?: string;
  };
  edition?: string;
  license?: string;
  premiumFeatureFlags: Record<string, boolean>;
  premiumFeatures?: Record<string, boolean>; // Backwards compatibility alias
}

export interface UpdateCheckResult {
  updateAvailable: boolean;
  isMandatory: boolean;
  latestVersion: string;
  latestBuild: string;
  latestReleaseDate: string;
  releaseNotes: string;
  apkDownloadUrl: string;
  maintenanceModeActive: boolean;
  maintenanceMessage?: string;
  announcementActive?: boolean;
  announcementTitle?: string;
  announcementMessage?: string;
  premiumFeatureFlags: Record<string, boolean>;
  edition?: string;
  license?: string;
}

// -------------------------------------------------------------
// Authoritative Centralized Configuration for Version Identity
// -------------------------------------------------------------
export const CURRENT_VERSION: AppVersionInfo = {
  appName: 'Business & Wages',
  versionName: '1.0.1',
  buildNumber: '101',
  releaseDate: '2026-07-31',
  edition: 'Free Edition',
  license: 'Free',
  releaseId: 'BW-20260731-101'
};

/**
 * Utility to parse and compare semantic version strings (e.g. "1.0.0-beta1" or "1.1.0")
 * Returns:
 *   1 if v1 > v2
 *  -1 if v1 < v2
 *   0 if v1 === v2
 */
export function compareVersions(v1: string, v2: string): number {
  const cleanV1 = v1.split('-')[0].replace(/[^0-9.]/g, '');
  const cleanV2 = v2.split('-')[0].replace(/[^0-9.]/g, '');

  const parts1 = cleanV1.split('.').map(Number);
  const parts2 = cleanV2.split('.').map(Number);

  const maxLength = Math.max(parts1.length, parts2.length);

  for (let i = 0; i < maxLength; i++) {
    const p1 = parts1[i] || 0;
    const p2 = parts2[i] || 0;
    if (p1 > p2) return 1;
    if (p1 < p2) return -1;
  }

  const hasSuffix1 = v1.includes('-');
  const hasSuffix2 = v2.includes('-');

  if (hasSuffix1 && !hasSuffix2) return -1;
  if (!hasSuffix1 && hasSuffix2) return 1;

  // If both have suffixes, a simple alphabetical check on suffix (e.g., beta1 < rc1)
  if (hasSuffix1 && hasSuffix2) {
    const suffix1 = v1.split('-')[1];
    const suffix2 = v2.split('-')[1];
    if (suffix1 < suffix2) return -1;
    if (suffix1 > suffix2) return 1;
  }

  return 0;
}

export class UpdateService {
  private static defaultEndpoint = '/api/version';

  /**
   * Checks for updates by querying the production release endpoint.
   */
  public static async checkForUpdates(): Promise<UpdateCheckResult> {
    // Primary check: GitHub Releases API
    try {
      const ghRes = await fetch('https://api.github.com/repos/ar468jun-eng/business-wages/releases/latest', {
        headers: {
          'Accept': 'application/vnd.github.v3+json'
        }
      });

      if (ghRes.ok) {
        const ghData = await ghRes.json();
        const rawTag = (ghData.tag_name || '1.0.0').replace(/^v/i, '');
        const assets = Array.isArray(ghData.assets) ? ghData.assets : [];
        const apkAsset = assets.find((asset: any) => {
          const name = (asset.name || '').toLowerCase();
          const contentType = asset.content_type || '';
          return name.endsWith('.apk') || contentType === 'application/vnd.android.package-archive';
        });

        const latestVersionName = rawTag;
        const updateAvailable = compareVersions(latestVersionName, CURRENT_VERSION.versionName) > 0;
        const releaseDateStr = ghData.published_at ? new Date(ghData.published_at).toLocaleDateString() : CURRENT_VERSION.releaseDate;

        return {
          updateAvailable,
          isMandatory: false,
          latestVersion: latestVersionName,
          latestBuild: 'GH-' + rawTag,
          latestReleaseDate: releaseDateStr,
          releaseNotes: ghData.body || 'New version available on GitHub.',
          apkDownloadUrl: apkAsset ? apkAsset.browser_download_url : 'https://github.com/ar468jun-eng/business-wages/releases/latest',
          maintenanceModeActive: false,
          maintenanceMessage: '',
          announcementActive: false,
          announcementTitle: '',
          announcementMessage: '',
          premiumFeatureFlags: {},
          edition: 'GitHub Release',
          license: 'Free'
        };
      }
    } catch (err) {
      console.warn('[UpdateService] GitHub Releases API failed, attempting fallback endpoint:', err);
    }

    // Fallback if GitHub API is unreachable
    try {
      const url = new URL(this.defaultEndpoint, window.location.origin);
      const response = await fetch(url.toString());
      if (response.ok) {
        const data: RemoteVersionResponse = await response.json();
        const latestVersionName = data.latestVersion;
        const updateAvailable = compareVersions(latestVersionName, CURRENT_VERSION.versionName) > 0;

        return {
          updateAvailable,
          isMandatory: data.isMandatory || false,
          latestVersion: latestVersionName,
          latestBuild: data.latestBuild || '001',
          latestReleaseDate: data.latestReleaseDate || CURRENT_VERSION.releaseDate,
          releaseNotes: data.releaseNotes || 'Running latest build.',
          apkDownloadUrl: data.apkDownloadUrl || 'https://github.com/ar468jun-eng/business-wages/releases/latest',
          maintenanceModeActive: false,
          premiumFeatureFlags: {},
          edition: CURRENT_VERSION.edition,
          license: CURRENT_VERSION.license
        };
      }
    } catch (e) {
      console.warn('[UpdateService] Local endpoint fallback failed:', e);
    }

    // Safe fallback when completely offline / unreachable
    return {
      updateAvailable: false,
      isMandatory: false,
      latestVersion: CURRENT_VERSION.versionName,
      latestBuild: CURRENT_VERSION.buildNumber,
      latestReleaseDate: CURRENT_VERSION.releaseDate,
      releaseNotes: 'You are using the latest installed version.',
      apkDownloadUrl: 'https://github.com/ar468jun-eng/business-wages/releases/latest',
      maintenanceModeActive: false,
      premiumFeatureFlags: {},
      edition: CURRENT_VERSION.edition,
      license: CURRENT_VERSION.license
    };
  }

  /**
   * Evaluates if the current version satisfies the minimum supported version.
   * Useful for introducing a blocking screen or mandatory update alerts on startup.
   */
  public static isSupported(minSupportedVersion: string): boolean {
    return compareVersions(CURRENT_VERSION.versionName, minSupportedVersion) >= 0;
  }

  /**
   * Helper to check premium tier capability enablement (architectural support).
   */
  public static isPremiumFeatureEnabled(
    featureKey: string,
    flags: Record<string, boolean>
  ): boolean {
    return !!flags[featureKey];
  }

  /**
   * Generates diagnostics metadata package for future support tickets/bug reports.
   * Reusable structure mapping the Release Identity automatically.
   */
  public static generateSupportDiagnostics(
    businessCode: string | null,
    databaseMode: 'Active (Local-First Cached)' | 'Offline Ready' | 'Connected',
    emailServiceStatus: 'Active (Queued Delivery)' | 'Operational' | 'Unavailable',
    lastSyncTime?: string
  ) {
    return {
      releaseId: CURRENT_VERSION.releaseId,
      version: CURRENT_VERSION.versionName,
      buildNumber: CURRENT_VERSION.buildNumber,
      releaseDate: CURRENT_VERSION.releaseDate,
      appName: CURRENT_VERSION.appName,
      edition: CURRENT_VERSION.edition,
      license: CURRENT_VERSION.license,
      businessCode: businessCode || 'N/A',
      platform: 'Web/Mobile Hybrid (APK Capable)',
      databaseMode,
      emailServiceStatus,
      lastSyncTime: lastSyncTime || new Date().toISOString()
    };
  }
}
