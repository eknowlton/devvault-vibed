/**
 * Google Analytics 4 (GA4) Measurement ID for the DevVault landing site (dv.01a.in).
 */
export const GA_MEASUREMENT_ID = "G-WN3HQ9N7DV";

export type AnalyticsEventParamValue = string | number | boolean | undefined;

export type AnalyticsEventParams = Record<string, AnalyticsEventParamValue>;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

/**
 * Safely sends a Google Analytics 4 event via `gtag('event', ...)`.
 * Initializes a `window.gtag` queue shim backed by `window.dataLayer` if called
 * before `gtag.js` finishes loading.
 */
export function sendGaEvent(
  eventName: string,
  params?: AnalyticsEventParams
): void {
  if (typeof window === "undefined") {
    return;
  }
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    window.gtag = function () {
      // eslint-disable-next-line prefer-rest-params
      window.dataLayer!.push(arguments);
    };
  }
  window.gtag("event", eventName, params);
}

export interface DownloadClickParams {
  platform: "windows" | "linux" | "macos";
  assetName: string;
  location: "hero" | "downloads_card";
  releaseTag: string;
}

/**
 * Records a release installer or archive download click.
 */
export function trackDownloadClick({
  platform,
  assetName,
  location,
  releaseTag,
}: DownloadClickParams): void {
  sendGaEvent("download_click", {
    platform,
    asset_name: assetName,
    cta_location: location,
    release_tag: releaseTag,
  });
}

export interface CtaClickParams {
  ctaName: string;
  location: "header" | "hero" | "downloads" | "faq" | "footer" | "feedback_modal";
  destination: string;
}

/**
 * Records navigation or external CTA clicks across the landing page.
 */
export function trackCtaClick({
  ctaName,
  location,
  destination,
}: CtaClickParams): void {
  sendGaEvent("cta_click", {
    cta_name: ctaName,
    cta_location: location,
    destination,
  });
}

/**
 * Records copy-to-clipboard actions on terminal/code/API snippets.
 */
export function trackCodeCopy(snippetId: string): void {
  sendGaEvent("code_copy", {
    snippet_id: snippetId,
  });
}

/**
 * Records interactive playground tab switches.
 */
export function trackPlaygroundTab(tabName: "emulator" | "template" | "api"): void {
  sendGaEvent("playground_tab_switch", {
    tab_name: tabName,
  });
}

/**
 * Records active environment preview switcher clicks.
 */
export function trackEnvironmentSwitch(envName: "dev" | "staging" | "prod"): void {
  sendGaEvent("environment_switch", {
    environment: envName,
  });
}
