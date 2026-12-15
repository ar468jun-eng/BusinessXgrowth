import { useEffect } from 'react';

export const CANONICAL_ORIGIN = 'https://business-wages.ai.studio';
export const CONSENT_STORAGE_KEY = 'bw_analytics_consent';

export type AnalyticsConsentState = 'granted' | 'denied' | 'unset';

declare global {
  interface Window {
    __bwEnableAnalytics?: () => void;
  }
}

export function getAnalyticsConsent(): AnalyticsConsentState {
  try {
    const saved = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (saved === 'granted' || saved === 'denied') {
      return saved;
    }
    return 'unset';
  } catch {
    return 'unset';
  }
}

export function setAnalyticsConsent(state: 'granted' | 'denied'): void {
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, state);
  } catch {
    // Ignore storage quota / privacy mode restrictions
  }
  if (state === 'granted' && typeof window !== 'undefined' && typeof window.__bwEnableAnalytics === 'function') {
    window.__bwEnableAnalytics();
  }
}

export interface PageSeoConfig {
  title: string;
  description: string;
  canonicalPath?: string;
  keywords?: string[];
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
}

function upsertMetaTag(attrName: 'name' | 'property', attrValue: string, content: string): void {
  let tag = document.querySelector(`meta[${attrName}="${attrValue}"]`) as HTMLMetaElement | null;
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attrName, attrValue);
    document.head.appendChild(tag);
  }
  tag.setAttribute('content', content);
}

export function usePageSeo({ title, description, canonicalPath = '/', keywords, jsonLd }: PageSeoConfig): void {
  useEffect(() => {
    const normalizedPath = canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`;
    const canonicalUrl = normalizedPath === '/' ? `${CANONICAL_ORIGIN}/` : `${CANONICAL_ORIGIN}/#${normalizedPath}`;

    document.title = title;
    upsertMetaTag('name', 'description', description);
    upsertMetaTag('property', 'og:title', title);
    upsertMetaTag('property', 'og:description', description);
    upsertMetaTag('property', 'og:url', canonicalUrl);
    upsertMetaTag('name', 'twitter:title', title);
    upsertMetaTag('name', 'twitter:description', description);

    if (keywords && keywords.length > 0) {
      upsertMetaTag('name', 'keywords', keywords.join(', '));
    }

    let canonicalLink = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalLink);
    }
    canonicalLink.setAttribute('href', canonicalUrl);

    const scriptId = 'bw-route-jsonld';
    const existingScript = document.getElementById(scriptId);
    if (jsonLd) {
      const payload = Array.isArray(jsonLd)
        ? { '@context': 'https://schema.org', '@graph': jsonLd }
        : { '@context': 'https://schema.org', ...jsonLd };
      const scriptEl = existingScript || document.createElement('script');
      scriptEl.id = scriptId;
      scriptEl.setAttribute('type', 'application/ld+json');
      scriptEl.textContent = JSON.stringify(payload);
      if (!existingScript) {
        document.head.appendChild(scriptEl);
      }
    } else if (existingScript) {
      existingScript.remove();
    }
  }, [title, description, canonicalPath, keywords?.join('|'), jsonLd ? JSON.stringify(jsonLd) : '']);
}
