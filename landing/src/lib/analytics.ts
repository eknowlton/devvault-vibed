/**
 * Google Tag Manager (GTM) container ID for the DevVault landing site (dv.01a.in).
 */
export const GTM_ID = "GTM-KH28H7KD";

export type DataLayerValue = string | number | boolean | undefined;

export interface DataLayerEvent {
  event: string;
  [key: string]: DataLayerValue;
}

declare global {
  interface Window {
    dataLayer?: DataLayerEvent[];
  }
}

/**
 * Safely pushes an analytics event onto `window.dataLayer`.
 * Initializes `window.dataLayer` if GTM has not yet loaded or is blocked.
 */
export function pushDataLayerEvent(payload: DataLayerEvent): void {
  if (typeof window === "undefined") {
    return;
  }
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push(payload);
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
  pushDataLayerEvent({
    event: "download_click",
    platform,
    asset_name: assetName,
    cta_location: location,
    release_tag: releaseTag,
  });
}

export interface CtaClickParams {
  ctaName: string;
  location: "header" | "hero" | "downloads" | "faq" | "footer";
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
  pushDataLayerEvent({
    event: "cta_click",
    cta_name: ctaName,
    cta_location: location,
    destination,
  });
}

/**
 * Records copy-to-clipboard actions on terminal/code/API snippets.
 */
export function trackCodeCopy(snippetId: string): void {
  pushDataLayerEvent({
    event: "code_copy",
    snippet_id: snippetId,
  });
}

/**
 * Records interactive playground tab switches.
 */
export function trackPlaygroundTab(tabName: "emulator" | "template" | "api"): void {
  pushDataLayerEvent({
    event: "playground_tab_switch",
    tab_name: tabName,
  });
}

/**
 * Records active environment preview switcher clicks.
 */
export function trackEnvironmentSwitch(envName: "dev" | "staging" | "prod"): void {
  pushDataLayerEvent({
    event: "environment_switch",
    environment: envName,
  });
}
