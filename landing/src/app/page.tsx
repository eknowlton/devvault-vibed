"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import {
  trackCodeCopy,
  trackCtaClick,
  trackDownloadClick,
  trackEnvironmentSwitch,
  trackPlaygroundTab,
} from "@/lib/analytics";
import {
  Terminal,
  Zap,
  Globe,
  Server,
  Layers,
  Search,
  Shield,
  Download,
  Copy,
  Check,
  ChevronRight,
  Code2,
  Cpu,
  Monitor,
  Share2,
  ExternalLink,
  Sliders,
  Sparkles,
  Command,
  ArrowRight,
  RefreshCw,
  Eye,
  CheckCircle2,
  FileCode2,
  Lock,
  Mail,
  X,
} from "lucide-react";

const DEFAULT_VERSION = "1.2.10";
const REPO_RELEASES_BASE = "https://github.com/eknowlton/devvault-vibed/releases";
const FEEDBACK_RECIPIENTS = ["eknowlton@gmail.com", "ethan@01a.in"] as const;
const FEEDBACK_RECIPIENTS_DISPLAY = FEEDBACK_RECIPIENTS.join(", ");
const FEEDBACK_MAILTO_URL = `mailto:${FEEDBACK_RECIPIENTS.join(",")}?subject=${encodeURIComponent(
  "DevVault feedback"
)}&body=${encodeURIComponent("Hi Ethan,\n\nI have some feedback about DevVault:\n\n")}`;
const FEEDBACK_GMAIL_URL = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(
  FEEDBACK_RECIPIENTS.join(",")
)}&su=${encodeURIComponent("DevVault feedback")}&body=${encodeURIComponent(
  "Hi Ethan,\n\nI have some feedback about DevVault:\n\n"
)}`;

interface ReleaseAssetLink {
  name: string;
  url: string;
}

interface ReleaseDownloadsState {
  tag: string;
  winSetup: ReleaseAssetLink;
  winPortable: ReleaseAssetLink;
  winZip: ReleaseAssetLink;
  linuxAppImage: ReleaseAssetLink;
  linuxDeb: ReleaseAssetLink;
  linuxTarGz: ReleaseAssetLink;
}

function createDefaultReleaseState(version: string): ReleaseDownloadsState {
  const base = `${REPO_RELEASES_BASE}/latest/download`;
  return {
    tag: `v${version}`,
    winSetup: {
      name: `DevVault-Setup-${version}.exe`,
      url: `${base}/DevVault-Setup-${version}.exe`,
    },
    winPortable: {
      name: `DevVault-Portable-${version}.exe`,
      url: `${base}/DevVault-Portable-${version}.exe`,
    },
    winZip: {
      name: `DevVault-${version}-win-x64.zip`,
      url: `${base}/DevVault-${version}-win-x64.zip`,
    },
    linuxAppImage: {
      name: `DevVault-${version}-linux-x64.AppImage`,
      url: `${base}/DevVault-${version}-linux-x64.AppImage`,
    },
    linuxDeb: {
      name: `DevVault-${version}-linux-amd64.deb`,
      url: `${base}/DevVault-${version}-linux-amd64.deb`,
    },
    linuxTarGz: {
      name: `DevVault-${version}-linux-x64.tar.gz`,
      url: `${base}/DevVault-${version}-linux-x64.tar.gz`,
    },
  };
}

export default function LandingPage() {
  const [activeTab, setActiveTab] = useState<"emulator" | "template" | "api">(
    "emulator"
  );
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false);
  const [releaseDownloads, setReleaseDownloads] = useState<ReleaseDownloadsState>(() =>
    createDefaultReleaseState(DEFAULT_VERSION)
  );

  useEffect(() => {
    let cancelled = false;
    fetch("https://api.github.com/repos/eknowlton/devvault-vibed/releases/latest")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.assets)) return;
        const assets: Array<{ name?: string; browser_download_url?: string }> = data.assets;
        const pick = (predicate: (lowerName: string) => boolean): ReleaseAssetLink | null => {
          const found = assets.find(
            (a) => typeof a.name === "string" && typeof a.browser_download_url === "string" && predicate(a.name.toLowerCase())
          );
          return found?.name && found?.browser_download_url
            ? { name: found.name, url: found.browser_download_url }
            : null;
        };

        setReleaseDownloads((prev) => ({
          tag: typeof data.tag_name === "string" && data.tag_name ? data.tag_name : prev.tag,
          winSetup:
            pick((n) => n.endsWith(".exe") && n.includes("setup")) ||
            pick((n) => n.endsWith(".exe") && !n.includes("portable")) ||
            prev.winSetup,
          winPortable:
            pick((n) => n.endsWith(".exe") && n.includes("portable")) || prev.winPortable,
          winZip:
            pick((n) => n.endsWith(".zip") && n.includes("win")) || prev.winZip,
          linuxAppImage: pick((n) => n.endsWith(".appimage")) || prev.linuxAppImage,
          linuxDeb: pick((n) => n.endsWith(".deb")) || prev.linuxDeb,
          linuxTarGz: pick((n) => n.endsWith(".tar.gz")) || prev.linuxTarGz,
        }));
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  // Interactive template demo state
  const [templatePort, setTemplatePort] = useState("8080");
  const [templateHost, setTemplateHost] = useState("api.production.internal");
  const [templateWorkers, setTemplateWorkers] = useState("4");

  // Interactive environment demo state
  const [activeEnv, setActiveEnv] = useState<"dev" | "staging" | "prod">("prod");

  const envVariables = {
    dev: {
      CLUSTER: "k8s-dev-us-east",
      NAMESPACE: "dev-sandboxes",
      LOG_LEVEL: "debug",
      REPLICAS: "1",
    },
    staging: {
      CLUSTER: "k8s-stage-us-central",
      NAMESPACE: "qa-verification",
      LOG_LEVEL: "info",
      REPLICAS: "2",
    },
    prod: {
      CLUSTER: "k8s-prod-us-west",
      NAMESPACE: "production-core",
      LOG_LEVEL: "warn",
      REPLICAS: "8",
    },
  };

  const handleCopy = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(id);
    trackCodeCopy(id);
    setTimeout(() => setCopiedText(null), 2000);
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden bg-[#07090e] text-slate-100 bg-grid-pattern">
      {/* Top ambient glow */}
      <div className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-full max-w-7xl h-[600px] bg-glow-gradient" />

      {/* Navigation */}
      <header className="sticky top-0 z-50 backdrop-blur-md bg-[#07090e]/80 border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-mono font-bold text-lg shadow-[0_0_15px_rgba(16,185,129,0.2)]">
              DV
            </div>
            <div>
              <span className="font-mono font-bold text-lg tracking-tight text-white">
                Dev<span className="text-emerald-400">Vault</span>
              </span>
              <a
                href="https://github.com/eknowlton/devvault-vibed/releases"
                target="_blank"
                rel="noreferrer"
                onClick={() =>
                  trackCtaClick({
                    ctaName: "version_badge_releases",
                    location: "header",
                    destination: REPO_RELEASES_BASE,
                  })
                }
                className="ml-2 text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-500/20 transition inline-flex items-center space-x-1"
                title="View GitHub Releases"
              >
                <span>{releaseDownloads.tag}</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          </div>

          <nav className="hidden md:flex items-center space-x-8 text-sm font-medium text-slate-300">
            {[
              { href: "#features", label: "Features", ctaName: "nav_features" },
              { href: "#interactive", label: "Playground", ctaName: "nav_playground" },
              { href: "#environments", label: "Environments", ctaName: "nav_environments" },
              { href: "#api", label: "REST API", ctaName: "nav_rest_api" },
              { href: "#downloads", label: "Downloads", ctaName: "nav_downloads" },
              { href: "#faq", label: "FAQ", ctaName: "nav_faq" },
            ].map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() =>
                  trackCtaClick({
                    ctaName: item.ctaName,
                    location: "header",
                    destination: item.href,
                  })
                }
                className="hover:text-emerald-400 transition"
              >
                {item.label}
              </a>
            ))}
            <a
              href="https://github.com/eknowlton/devvault-vibed/releases"
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                trackCtaClick({
                  ctaName: "nav_releases",
                  location: "header",
                  destination: REPO_RELEASES_BASE,
                })
              }
              className="hover:text-emerald-400 transition flex items-center space-x-1"
            >
              <span>Releases</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </a>
          </nav>

          <div className="flex items-center space-x-3">
            <a
              href="https://github.com/eknowlton/devvault-vibed/releases"
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                trackCtaClick({
                  ctaName: "releases",
                  location: "header",
                  destination: REPO_RELEASES_BASE,
                })
              }
              className="hidden sm:inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-xs font-mono text-emerald-400 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Releases</span>
            </a>
            <a
              href="https://github.com/eknowlton/devvault-vibed"
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                trackCtaClick({
                  ctaName: "github",
                  location: "header",
                  destination: "https://github.com/eknowlton/devvault-vibed",
                })
              }
              className="hidden sm:inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900/60 hover:bg-slate-800 text-xs font-mono text-slate-300 hover:text-white transition"
            >
              <span>GitHub</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
            <a
              href="#downloads"
              onClick={() =>
                trackCtaClick({
                  ctaName: "get_devvault",
                  location: "header",
                  destination: "#downloads",
                })
              }
              className="inline-flex items-center space-x-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm transition shadow-[0_0_20px_rgba(16,185,129,0.3)] hover:shadow-[0_0_25px_rgba(16,185,129,0.5)]"
            >
              <Download className="w-4 h-4" />
              <span>Get DevVault</span>
            </a>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative pt-20 pb-16 md:pt-28 md:pb-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          {/* Badges row */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 mb-8">
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full border border-purple-500/30 bg-purple-500/10 text-purple-300 text-xs font-mono">
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              <span>Vibe Coded using Gemini Anti-Gravity</span>
            </div>
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-xs font-mono">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Offline-First CLI &amp; Code Vault</span>
            </div>
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 text-cyan-300 text-xs font-mono">
              <Server className="w-3.5 h-3.5 text-cyan-400" />
              <span>Embedded REST API Server</span>
            </div>
          </div>

          {/* Main Title */}
          <h1 className="text-4xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight text-white max-w-4xl mx-auto leading-[1.1]">
            The CLI &amp; Code Vault for{" "}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 via-cyan-400 to-indigo-400">
              Terminal Hackers
            </span>
          </h1>

          {/* Subtitle */}
          <p className="mt-6 text-lg sm:text-xl text-slate-400 max-w-3xl mx-auto leading-relaxed">
            Stop digging through terminal histories, abandoned gists, and Slack
            threads. DevVault unifies parameterized CLI snippets, app-wide
            environments, simulated terminal execution, and an embedded REST API
            into one lightning-fast, keyboard-driven dark workspace.
          </p>

          {/* Action buttons */}
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <a
              href={releaseDownloads.winSetup.url}
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                trackDownloadClick({
                  platform: "windows",
                  assetName: releaseDownloads.winSetup.name,
                  location: "hero",
                  releaseTag: releaseDownloads.tag,
                })
              }
              className="inline-flex items-center space-x-2.5 px-6 py-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-base transition shadow-[0_0_25px_rgba(16,185,129,0.35)] hover:shadow-[0_0_35px_rgba(16,185,129,0.5)]"
            >
              <Download className="w-5 h-5" />
              <span>Windows Installer (.exe)</span>
            </a>
            <a
              href="#downloads"
              onClick={() =>
                trackCtaClick({
                  ctaName: "all_os_downloads",
                  location: "hero",
                  destination: "#downloads",
                })
              }
              className="inline-flex items-center space-x-2 px-6 py-3.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 font-semibold text-base transition hover:border-cyan-400/70"
            >
              <span>All OS Downloads</span>
            </a>
            <a
              href="#interactive"
              onClick={() =>
                trackCtaClick({
                  ctaName: "interactive_demo",
                  location: "hero",
                  destination: "#interactive",
                })
              }
              className="inline-flex items-center space-x-2 px-6 py-3.5 rounded-xl border border-slate-700 bg-slate-900/80 hover:bg-slate-800 text-slate-200 font-semibold text-base transition hover:border-slate-600"
            >
              <Terminal className="w-5 h-5 text-emerald-400" />
              <span>Interactive Demo</span>
            </a>
            <a
              href={FEEDBACK_MAILTO_URL}
              onClick={() => {
                trackCtaClick({
                  ctaName: "send_feedback",
                  location: "hero",
                  destination: "mailto",
                });
                setFeedbackModalOpen(true);
              }}
              className="inline-flex items-center space-x-2 px-6 py-3.5 rounded-xl border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 font-semibold text-base transition hover:border-purple-400/70"
            >
              <Mail className="w-5 h-5 text-purple-300" />
              <span>Send Feedback</span>
            </a>
          </div>
        </div>

        {/* Hero Interactive Terminal Preview */}
        <div id="interactive" className="mt-16 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-slate-800 bg-[#0b0f19] shadow-2xl overflow-hidden glow-border">
            {/* Terminal Title Bar */}
            <div className="flex items-center justify-between px-4 py-3 bg-[#080b12] border-b border-slate-800/80">
              <div className="flex items-center space-x-2">
                <span className="w-3 h-3 rounded-full bg-rose-500/80 inline-block" />
                <span className="w-3 h-3 rounded-full bg-amber-500/80 inline-block" />
                <span className="w-3 h-3 rounded-full bg-emerald-500/80 inline-block" />
                <span className="ml-2 font-mono text-xs text-slate-400">
                  devvault-session — ethan@workstation:~
                </span>
              </div>

              {/* Playground Switcher Tabs */}
              <div className="flex items-center space-x-1 bg-slate-900/90 p-1 rounded-lg border border-slate-800 text-xs font-mono">
                <button
                  onClick={() => {
                    setActiveTab("emulator");
                    trackPlaygroundTab("emulator");
                  }}
                  className={`px-3 py-1 rounded-md transition ${
                    activeTab === "emulator"
                      ? "bg-emerald-500/20 text-emerald-400 font-semibold"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  ⚡ Emulation
                </button>
                <button
                  onClick={() => {
                    setActiveTab("template");
                    trackPlaygroundTab("template");
                  }}
                  className={`px-3 py-1 rounded-md transition ${
                    activeTab === "template"
                      ? "bg-emerald-500/20 text-emerald-400 font-semibold"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  🧩 Live Template
                </button>
                <button
                  onClick={() => {
                    setActiveTab("api");
                    trackPlaygroundTab("api");
                  }}
                  className={`px-3 py-1 rounded-md transition ${
                    activeTab === "api"
                      ? "bg-emerald-500/20 text-emerald-400 font-semibold"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  🚀 Embedded REST API
                </button>
              </div>
            </div>

            {/* Tab 1: Terminal Emulation Preview */}
            {activeTab === "emulator" && (
              <div className="p-6 font-mono text-sm sm:text-base leading-relaxed">
                <div className="text-slate-500 text-xs mb-3">
                  # Interactive CLI execution with custom user, exit code, and stdout simulation
                </div>
                <div className="flex items-center space-x-2 text-emerald-400">
                  <span className="text-cyan-400">ethan@macbook-pro</span>
                  <span className="text-slate-500">:</span>
                  <span className="text-indigo-400">~/production-k8s</span>
                  <span className="text-slate-300">$</span>
                  <span className="text-slate-100 font-semibold">
                    kubectl rollout restart deployment/api-server -n production
                  </span>
                </div>

                <div className="mt-4 p-4 rounded-xl bg-slate-950/70 border border-slate-900 text-xs sm:text-sm text-slate-300 space-y-2">
                  <div className="text-slate-400 flex items-center space-x-2">
                    <span className="text-emerald-400">✔</span>
                    <span>deployment.apps/api-server restarted</span>
                  </div>
                  <div className="text-slate-400">
                    Waiting for deployment rollout to finish: 1 of 4 updated replicas are available...
                  </div>
                  <div className="text-slate-400">
                    Waiting for deployment rollout to finish: 3 of 4 updated replicas are available...
                  </div>
                  <div className="text-emerald-400">
                    deployment &quot;api-server&quot; successfully rolled out!
                  </div>
                  <div className="pt-2 border-t border-slate-900 flex items-center justify-between text-xs text-slate-500">
                    <span className="inline-flex items-center space-x-1.5 text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>exit code 0</span>
                    </span>
                    <span>⚡ 142ms simulated latency</span>
                    <span className="text-slate-400">DevVault Emulation Engine</span>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
                  <div className="flex items-center space-x-2">
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      Exportable to SVG Social Cards
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      Unicode ASCII Box
                    </span>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      Markdown Codeblock
                    </span>
                  </div>
                  <button
                    onClick={() =>
                      handleCopy(
                        `╭──[ ethan@macbook-pro:~/production-k8s ]───────────────────────────╮\n│ $ kubectl rollout restart deployment/api-server -n production       │\n├───────────────────────────────────────────────────────────────────┤\n│ deployment.apps/api-server restarted                              │\n│ deployment "api-server" successfully rolled out!                  │\n│ [ ✔ exit 0  •  ⚡ 142ms  •  DevVault ]                            │\n╰───────────────────────────────────────────────────────────────────╯`,
                        "copy-box"
                      )
                    }
                    className="inline-flex items-center space-x-1.5 text-emerald-400 hover:text-emerald-300 transition"
                  >
                    {copiedText === "copy-box" ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied Card!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy ASCII Card</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Tab 2: Live Parameter Template Filler */}
            {activeTab === "template" && (
              <div className="p-6 font-mono text-sm leading-relaxed">
                <div className="text-slate-400 text-xs mb-4">
                  DevVault automatically extracts <code className="text-amber-300">{"{{PARAM}}"}</code> and <code className="text-amber-300">{"{{PARAM:default}}"}</code> variables. Try typing in the inputs below:
                </div>

                {/* Variable Input Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                  <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                    <label className="text-xs text-slate-400 block mb-1">
                      {"{{PORT}}"}
                    </label>
                    <input
                      type="text"
                      value={templatePort}
                      onChange={(e) => setTemplatePort(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-emerald-400 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                    <label className="text-xs text-slate-400 block mb-1">
                      {"{{HOST}}"}
                    </label>
                    <input
                      type="text"
                      value={templateHost}
                      onChange={(e) => setTemplateHost(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-emerald-400 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>

                  <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
                    <label className="text-xs text-slate-400 block mb-1">
                      {"{{WORKERS}}"}
                    </label>
                    <input
                      type="text"
                      value={templateWorkers}
                      onChange={(e) => setTemplateWorkers(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1 text-emerald-400 text-sm focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* Computed Output */}
                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 relative group">
                  <div className="text-xs text-slate-500 mb-1">Computed Command:</div>
                  <code className="text-emerald-400 text-sm sm:text-base break-all">
                    docker run -d --name api-gateway -p {templatePort}:80 -e HOST={templateHost} -e WORKERS={templateWorkers} nginx:alpine
                  </code>
                  <button
                    onClick={() =>
                      handleCopy(
                        `docker run -d --name api-gateway -p ${templatePort}:80 -e HOST=${templateHost} -e WORKERS=${templateWorkers} nginx:alpine`,
                        "computed-cmd"
                      )
                    }
                    className="mt-3 inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 text-xs transition"
                  >
                    {copiedText === "computed-cmd" ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Copied to Clipboard!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Filled Command</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Tab 3: Embedded REST API */}
            {activeTab === "api" && (
              <div className="p-6 font-mono text-sm leading-relaxed">
                <div className="text-slate-400 text-xs mb-3">
                  DevVault runs an embedded, zero-dependency Node.js HTTP server. Start it in 1-click inside the desktop app:
                </div>

                <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-3">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="text-cyan-400 font-bold">GET /api/commands</span>
                    <span className="text-emerald-400">200 OK • 12ms</span>
                  </div>
                  <pre className="text-xs text-slate-300 overflow-x-auto leading-5">
{`{
  "status": "healthy",
  "version": "1.0.0",
  "totalCommands": 48,
  "data": [
    {
      "id": "k8s-rollout",
      "title": "Kubernetes Deployment Zero-Downtime Rollout",
      "command": "kubectl rollout restart deployment/{{DEPLOYMENT:api}} -n {{NAMESPACE:prod}}",
      "category": "Kubernetes",
      "tags": ["k8s", "devops", "containers"]
    }
  ]
}`}
                  </pre>
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
                  <span className="text-slate-400">
                    Endpoints: <code className="text-emerald-400">/api/commands</code> • <code className="text-emerald-400">/api/recipes</code> • <code className="text-emerald-400">/api/snippets</code> • <code className="text-emerald-400">/api/raw/:id</code>
                  </span>
                  <button
                    onClick={() =>
                      handleCopy("curl http://localhost:4141/api/commands", "api-curl")
                    }
                    className="inline-flex items-center space-x-1.5 text-emerald-400 hover:text-emerald-300 transition"
                  >
                    {copiedText === "api-curl" ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>Copied Curl Command!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy curl query</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* App-Wide Environments Showcase */}
      <section id="environments" className="py-20 border-t border-slate-800/80 bg-[#090d16]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center">
            <div>
              <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-xs font-mono mb-4">
                <Globe className="w-3.5 h-3.5 text-emerald-400" />
                <span>App-Wide Environments</span>
              </div>
              <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight leading-snug">
                One Environment Toggle.{" "}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-cyan-400">
                  Universal Variable Propagation.
                </span>
              </h2>
              <p className="mt-4 text-slate-400 text-base leading-relaxed">
                Stop manually swapping hosts, ports, cluster names, and database endpoints between environments. In DevVault, define app-wide environments like <strong>Production</strong>, <strong>Staging</strong>, or <strong>Local Dev</strong>.
              </p>
              <p className="mt-2 text-slate-400 text-base leading-relaxed">
                When you activate an environment, every command card, template parameter, and terminal emulator instantly reflects that environment&apos;s active variables.
              </p>

              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl border border-slate-800 bg-slate-950/70">
                  <div className="font-semibold text-cyan-300 flex items-center space-x-1.5 mb-1">
                    <FileCode2 className="w-3.5 h-3.5" />
                    <span>Multi-Format Import &amp; Export</span>
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Auto-detect and convert across <code className="text-cyan-300">.env</code>, Shell <code className="text-cyan-300">.sh</code>, JSON, YAML, TOML, PowerShell <code className="text-cyan-300">.ps1</code>, and DevVault profiles with secret redaction.
                  </p>
                </div>
                <div className="p-3 rounded-xl border border-slate-800 bg-slate-950/70">
                  <div className="font-semibold text-emerald-300 flex items-center space-x-1.5 mb-1">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Encrypted Team Sharing</span>
                  </div>
                  <p className="text-slate-400 leading-relaxed">
                    Zero-knowledge <code className="text-emerald-300">AES-256-GCM</code> bundles via <code className="text-emerald-300">dvshare:v1:</code> tokens, <code className="text-emerald-300">.dvshare</code> files, or API relay with TTLs &amp; burn-after-read.
                  </p>
                </div>
              </div>

              {/* Environment Switcher */}
              <div className="mt-6 flex items-center space-x-3">
                <span className="text-xs font-mono text-slate-400 uppercase tracking-wider">
                  Select Active Environment:
                </span>
                <div className="flex rounded-lg bg-slate-900 border border-slate-800 p-1 font-mono text-xs">
                  {(["dev", "staging", "prod"] as const).map((env) => (
                    <button
                      key={env}
                      onClick={() => {
                        setActiveEnv(env);
                        trackEnvironmentSwitch(env);
                      }}
                      className={`px-3 py-1.5 rounded uppercase font-bold transition ${
                        activeEnv === env
                          ? "bg-emerald-500 text-slate-950 shadow-sm"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {env}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Visual preview of environment cascade */}
            <div className="p-6 rounded-2xl border border-slate-800 bg-[#070a11] glow-border font-mono">
              <div className="flex items-center justify-between pb-4 border-b border-slate-800 text-xs">
                <span className="text-slate-400 flex items-center space-x-2">
                  <Sliders className="w-4 h-4 text-emerald-400" />
                  <span>Active Environment Context</span>
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-bold uppercase">
                  ● {activeEnv} ACTIVE
                </span>
              </div>

              <div className="mt-4 space-y-2 text-xs">
                <div className="text-slate-500"># Active Environment Variables</div>
                <div className="grid grid-cols-2 gap-2 p-3 rounded-lg bg-slate-950 border border-slate-900">
                  <div>
                    <span className="text-slate-500 block">CLUSTER</span>
                    <span className="text-cyan-300 font-semibold">{envVariables[activeEnv].CLUSTER}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">NAMESPACE</span>
                    <span className="text-cyan-300 font-semibold">{envVariables[activeEnv].NAMESPACE}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">LOG_LEVEL</span>
                    <span className="text-amber-300 font-semibold">{envVariables[activeEnv].LOG_LEVEL}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">REPLICAS</span>
                    <span className="text-emerald-400 font-semibold">{envVariables[activeEnv].REPLICAS}</span>
                  </div>
                </div>

                <div className="pt-3 text-slate-500"># Command Preview with Environment Variables Auto-Substituted:</div>
                <div className="p-3 rounded-lg bg-slate-950 border border-emerald-500/30 text-emerald-400 text-xs break-all">
                  kubectl scale deployment/web-frontend --replicas={envVariables[activeEnv].REPLICAS} -n {envVariables[activeEnv].NAMESPACE} --context={envVariables[activeEnv].CLUSTER}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Features Grid */}
      <section id="features" className="py-24 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 text-cyan-300 text-xs font-mono mb-4">
            <Zap className="w-3.5 h-3.5 text-cyan-400" />
            <span>Built for Speed &amp; Developer Ergonomics</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
            Engineered for Modern CLI Workflows
          </h2>
          <p className="mt-4 text-slate-400 text-base sm:text-lg">
            Everything you need to capture, organize, test, and share critical command-line knowledge across your entire team.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {/* Card 1 */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0d16] hover:border-slate-700 transition flex flex-col justify-between group">
            <div>
              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-5 group-hover:scale-105 transition">
                <Search className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Multi-Token Fuzzy Search</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Instant token scoring across titles, commands, and #tags. Press <code className="text-emerald-400">/</code> anywhere to jump directly to search.
              </p>
            </div>
            <div className="mt-4 text-xs font-mono text-emerald-400 flex items-center space-x-1">
              <span>Instant Scoring</span>
              <ChevronRight className="w-3 h-3" />
            </div>
          </div>

          {/* Card 2 */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0d16] hover:border-slate-700 transition flex flex-col justify-between group">
            <div>
              <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 mb-5 group-hover:scale-105 transition">
                <Sliders className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Interactive Template Filler</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Detects <code className="text-amber-300">{"{{PARAM}}"}</code> and <code className="text-amber-300">{"{{PARAM:default}}"}</code> placeholders with live in-place inputs and 1-tap copy.
              </p>
            </div>
            <div className="mt-4 text-xs font-mono text-cyan-400 flex items-center space-x-1">
              <span>Live Interpolation</span>
              <ChevronRight className="w-3 h-3" />
            </div>
          </div>

          {/* Card 3 */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0d16] hover:border-slate-700 transition flex flex-col justify-between group">
            <div>
              <div className="w-12 h-12 rounded-xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400 mb-5 group-hover:scale-105 transition">
                <Server className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Embedded REST API Server</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Zero-dependency HTTP daemon. Query endpoints from scripts or pipe directly: <code className="text-indigo-300">curl .../raw/:id | bash</code>.
              </p>
            </div>
            <div className="mt-4 text-xs font-mono text-indigo-400 flex items-center space-x-1">
              <span>Port 4141 Default</span>
              <ChevronRight className="w-3 h-3" />
            </div>
          </div>

          {/* Card 4 */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0d16] hover:border-slate-700 transition flex flex-col justify-between group">
            <div>
              <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 mb-5 group-hover:scale-105 transition">
                <Terminal className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Terminal Emulation &amp; Cards</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Simulated typing animation, stdout/stderr presets, latency metrics, and export to SVG social cards or ASCII terminal boxes.
              </p>
            </div>
            <div className="mt-4 text-xs font-mono text-amber-400 flex items-center space-x-1">
              <span>Vector SVG &amp; ASCII</span>
              <ChevronRight className="w-3 h-3" />
            </div>
          </div>

          {/* Card 5 */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0d16] hover:border-slate-700 transition flex flex-col justify-between group">
            <div>
              <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 mb-5 group-hover:scale-105 transition">
                <Code2 className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Zero-Dependency Highlighting</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                High-speed tokenizer for Bash/Shell, TypeScript, JavaScript, Python, SQL, and Dockerfile with zero bundle bloat.
              </p>
            </div>
            <div className="mt-4 text-xs font-mono text-purple-400 flex items-center space-x-1">
              <span>5 Languages</span>
              <ChevronRight className="w-3 h-3" />
            </div>
          </div>

          {/* Card 6 */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0d16] hover:border-slate-700 transition flex flex-col justify-between group">
            <div>
              <div className="w-12 h-12 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400 mb-5 group-hover:scale-105 transition">
                <Globe className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Peer Vault Importer</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Connect to a colleague&apos;s DevVault server over HTTP. Inspect and selectively import snippets with automated deduplication.
              </p>
            </div>
            <div className="mt-4 text-xs font-mono text-rose-400 flex items-center space-x-1">
              <span>Peer Sync</span>
              <ChevronRight className="w-3 h-3" />
            </div>
          </div>

          {/* Card 7 */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0d16] hover:border-slate-700 transition flex flex-col justify-between group">
            <div>
              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-5 group-hover:scale-105 transition">
                <Shield className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Private vs. Public Visibility</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Tag commands as 🔒 Private to hide them from the unauthenticated API while keeping public cheat sheets queryable.
              </p>
            </div>
            <div className="mt-4 text-xs font-mono text-emerald-400 flex items-center space-x-1">
              <span>Role-Based Privacy</span>
              <ChevronRight className="w-3 h-3" />
            </div>
          </div>

          {/* Card 8 */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0d16] hover:border-slate-700 transition flex flex-col justify-between group">
            <div>
              <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center text-cyan-400 mb-5 group-hover:scale-105 transition">
                <Monitor className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Native Desktop Everywhere</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                First-class Electron builds for Linux (AppImage/deb), Windows (installer/portable), and macOS (dmg) with dark titlebars.
              </p>
            </div>
            <div className="mt-4 text-xs font-mono text-cyan-400 flex items-center space-x-1">
              <span>Linux • Windows • macOS</span>
              <ChevronRight className="w-3 h-3" />
            </div>
          </div>

          {/* Card 9 */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0d16] hover:border-slate-700 transition flex flex-col justify-between group">
            <div>
              <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 mb-5 group-hover:scale-105 transition">
                <FileCode2 className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Environment Import &amp; Export</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Auto-detect, convert, and download or copy environments across <code className="text-amber-300">.env</code>, Shell <code className="text-amber-300">.sh</code>, JSON, YAML, TOML, PowerShell <code className="text-amber-300">.ps1</code>, and DevVault profiles with secret redaction.
              </p>
            </div>
            <div className="mt-4 text-xs font-mono text-amber-400 flex items-center space-x-1">
              <span>7 Common File Types</span>
              <ChevronRight className="w-3 h-3" />
            </div>
          </div>

          {/* Card 10 */}
          <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0d16] hover:border-slate-700 transition flex flex-col justify-between group">
            <div>
              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 mb-5 group-hover:scale-105 transition">
                <Lock className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-bold text-white mb-2">Encrypted Team Env Sharing</h3>
              <p className="text-slate-400 text-sm leading-relaxed">
                Zero-knowledge <code className="text-emerald-300">AES-256-GCM</code> &amp; <code className="text-emerald-300">PBKDF2</code> bundles shared via <code className="text-emerald-300">dvshare:v1:</code> tokens, <code className="text-emerald-300">.dvshare</code> files, or API relay with TTLs &amp; burn-after-read.
              </p>
            </div>
            <div className="mt-4 text-xs font-mono text-emerald-400 flex items-center space-x-1">
              <span>Zero-Knowledge E2EE</span>
              <ChevronRight className="w-3 h-3" />
            </div>
          </div>
        </div>
      </section>

      {/* REST API Deep Dive Section */}
      <section id="api" className="py-20 bg-[#080b13] border-t border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl mb-12">
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full border border-indigo-500/30 bg-indigo-500/10 text-indigo-300 text-xs font-mono mb-4">
              <Server className="w-3.5 h-3.5 text-indigo-400" />
              <span>Programmatic Automation</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
              Embeddable REST API Server
            </h2>
            <p className="mt-4 text-slate-400 text-base leading-relaxed">
              DevVault isn&apos;t just a desktop GUI; it doubles as a local developer micro-service. Integrate your notebook into shell scripts, CI/CD pipelines, or Alfred/Raycast workflows.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 font-mono">
            {/* Endpoint 1 */}
            <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/80">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 font-bold">
                  GET
                </span>
                <span className="text-xs text-slate-500">/api/commands</span>
              </div>
              <p className="text-xs text-slate-400 font-sans mb-3">
                Returns all stored commands with metadata, parameters, tags, and category filters.
              </p>
              <div className="p-2.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-slate-300 overflow-x-auto">
                curl http://localhost:4141/api/commands?category=docker
              </div>
            </div>

            {/* Endpoint 2 */}
            <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/80">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-400 font-bold">
                  GET
                </span>
                <span className="text-xs text-slate-500">/api/raw/:id</span>
              </div>
              <p className="text-xs text-slate-400 font-sans mb-3">
                Outputs pure raw plaintext script ready to pipe straight into <code className="text-cyan-300">bash</code>.
              </p>
              <div className="p-2.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-slate-300 overflow-x-auto">
                curl -s http://localhost:4141/api/raw/101 | bash
              </div>
            </div>

            {/* Endpoint 3 */}
            <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/80">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs px-2 py-0.5 rounded bg-purple-500/10 text-purple-400 font-bold">
                  POST
                </span>
                <span className="text-xs text-slate-500">/api/commands</span>
              </div>
              <p className="text-xs text-slate-400 font-sans mb-3">
                Programmatically add new commands from CLI tools or terminal hooks with token authentication.
              </p>
              <div className="p-2.5 rounded bg-slate-900 border border-slate-800 text-[11px] text-slate-300 overflow-x-auto">
                curl -X POST -H &quot;x-api-key: dev&quot; http://localhost:4141/api/commands
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Downloads Section */}
      <section id="downloads" className="py-24 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-16">
          <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 text-emerald-300 text-xs font-mono mb-4">
            <Download className="w-3.5 h-3.5 text-emerald-400" />
            <span>Multi-Platform Releases</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-extrabold text-white tracking-tight">
            Download DevVault for Your OS
          </h2>
          <p className="mt-4 text-slate-400 text-base sm:text-lg">
            Standalone, fully offline native desktop applications with zero telemetries and automatic dark titlebar integration.
          </p>
          <div className="mt-6 flex justify-center">
            <a
              href="https://github.com/eknowlton/devvault-vibed/releases"
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                trackCtaClick({
                  ctaName: "view_all_releases",
                  location: "downloads",
                  destination: REPO_RELEASES_BASE,
                })
              }
              className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-slate-900/90 border border-emerald-500/40 hover:border-emerald-500/80 text-emerald-400 hover:text-emerald-300 font-mono text-xs sm:text-sm font-semibold transition shadow-[0_0_20px_rgba(16,185,129,0.15)] hover:shadow-[0_0_25px_rgba(16,185,129,0.3)]"
            >
              <Download className="w-4 h-4" />
              <span>View All Releases &amp; Assets on GitHub</span>
              <ExternalLink className="w-3.5 h-3.5 text-emerald-400/80" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {/* Linux Card */}
          <div className="p-7 rounded-2xl border border-slate-800 bg-[#0a0e18] flex flex-col justify-between glow-border">
            <div>
              <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-6 font-mono font-bold">
                🐧
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Linux</h3>
              <p className="text-sm text-slate-400 mb-6 leading-relaxed">
                Universal AppImage, Debian package (.deb), and standalone tarball. Verified on Ubuntu, Fedora, Debian, and Arch Linux.
              </p>
              <ul className="text-xs font-mono text-slate-300 space-y-2.5 mb-6">
                <li>
                  <a
                    href={releaseDownloads.linuxAppImage.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() =>
                      trackDownloadClick({
                        platform: "linux",
                        assetName: releaseDownloads.linuxAppImage.name,
                        location: "downloads_card",
                        releaseTag: releaseDownloads.tag,
                      })
                    }
                    className="flex items-center space-x-2 hover:text-emerald-400 transition"
                  >
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{releaseDownloads.linuxAppImage.name}</span>
                    <ExternalLink className="w-3 h-3 text-slate-500" />
                  </a>
                </li>
                <li>
                  <a
                    href={releaseDownloads.linuxDeb.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() =>
                      trackDownloadClick({
                        platform: "linux",
                        assetName: releaseDownloads.linuxDeb.name,
                        location: "downloads_card",
                        releaseTag: releaseDownloads.tag,
                      })
                    }
                    className="flex items-center space-x-2 hover:text-emerald-400 transition"
                  >
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{releaseDownloads.linuxDeb.name}</span>
                    <ExternalLink className="w-3 h-3 text-slate-500" />
                  </a>
                </li>
                <li>
                  <a
                    href={releaseDownloads.linuxTarGz.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() =>
                      trackDownloadClick({
                        platform: "linux",
                        assetName: releaseDownloads.linuxTarGz.name,
                        location: "downloads_card",
                        releaseTag: releaseDownloads.tag,
                      })
                    }
                    className="flex items-center space-x-2 hover:text-emerald-400 transition"
                  >
                    <Check className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{releaseDownloads.linuxTarGz.name}</span>
                    <ExternalLink className="w-3 h-3 text-slate-500" />
                  </a>
                </li>
              </ul>
            </div>
            <a
              href={releaseDownloads.linuxAppImage.url}
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                trackDownloadClick({
                  platform: "linux",
                  assetName: releaseDownloads.linuxAppImage.name,
                  location: "downloads_card",
                  releaseTag: releaseDownloads.tag,
                })
              }
              className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-center font-semibold text-sm text-slate-200 transition hover:border-emerald-500/50 flex items-center justify-center space-x-2"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>Download Linux AppImage</span>
            </a>
          </div>

          {/* Windows Card */}
          <div className="p-7 rounded-2xl border border-cyan-500/40 bg-[#0a0e18] flex flex-col justify-between glow-border shadow-[0_0_30px_rgba(34,211,238,0.08)]">
            <div>
              <div className="flex items-center justify-between mb-6">
                <div className="w-12 h-12 rounded-xl bg-cyan-500/10 border border-cyan-500/30 flex items-center justify-center text-cyan-400 font-mono font-bold">
                  🪟
                </div>
                <span className="text-[10px] font-mono uppercase px-2.5 py-1 rounded-full bg-cyan-500/10 text-cyan-300 border border-cyan-500/30">
                  Installer + Shortcuts
                </span>
              </div>
              <h3 className="text-xl font-bold text-white mb-2">Windows</h3>
              <p className="text-sm text-slate-400 mb-6 leading-relaxed">
                Full 64-bit Windows Setup Wizard creating Start Menu &amp; Desktop shortcuts with custom install directory, plus zero-install Portable.
              </p>
              <ul className="text-xs font-mono text-slate-300 space-y-2.5 mb-6">
                <li>
                  <a
                    href={releaseDownloads.winSetup.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() =>
                      trackDownloadClick({
                        platform: "windows",
                        assetName: releaseDownloads.winSetup.name,
                        location: "downloads_card",
                        releaseTag: releaseDownloads.tag,
                      })
                    }
                    className="flex items-center space-x-2 text-cyan-300 hover:text-cyan-200 transition font-semibold"
                  >
                    <Check className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>{releaseDownloads.winSetup.name} (Installer)</span>
                    <ExternalLink className="w-3 h-3 text-cyan-400/80" />
                  </a>
                </li>
                <li>
                  <a
                    href={releaseDownloads.winPortable.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() =>
                      trackDownloadClick({
                        platform: "windows",
                        assetName: releaseDownloads.winPortable.name,
                        location: "downloads_card",
                        releaseTag: releaseDownloads.tag,
                      })
                    }
                    className="flex items-center space-x-2 hover:text-cyan-300 transition"
                  >
                    <Check className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>{releaseDownloads.winPortable.name}</span>
                    <ExternalLink className="w-3 h-3 text-slate-500" />
                  </a>
                </li>
                <li>
                  <a
                    href={releaseDownloads.winZip.url}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() =>
                      trackDownloadClick({
                        platform: "windows",
                        assetName: releaseDownloads.winZip.name,
                        location: "downloads_card",
                        releaseTag: releaseDownloads.tag,
                      })
                    }
                    className="flex items-center space-x-2 hover:text-cyan-300 transition"
                  >
                    <Check className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>{releaseDownloads.winZip.name}</span>
                    <ExternalLink className="w-3 h-3 text-slate-500" />
                  </a>
                </li>
              </ul>
            </div>
            <a
              href={releaseDownloads.winSetup.url}
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                trackDownloadClick({
                  platform: "windows",
                  assetName: releaseDownloads.winSetup.name,
                  location: "downloads_card",
                  releaseTag: releaseDownloads.tag,
                })
              }
              className="w-full py-3 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-center font-bold text-sm text-slate-950 transition shadow-[0_0_20px_rgba(34,211,238,0.25)] flex items-center justify-center space-x-2"
            >
              <Download className="w-4 h-4" />
              <span>Download Windows Installer (.exe)</span>
            </a>
            <p className="mt-3 text-[11px] text-slate-500 text-center">
              Unsigned binary — if SmartScreen warns, see{" "}
              <a
                href="#faq"
                onClick={() =>
                  trackCtaClick({
                    ctaName: "smartscreen_faq",
                    location: "downloads",
                    destination: "#faq",
                  })
                }
                className="text-cyan-400 hover:underline"
              >
                FAQ
              </a>
              .
            </p>
          </div>

          {/* macOS Card */}
          <div className="p-7 rounded-2xl border border-slate-800 bg-[#0a0e18] flex flex-col justify-between glow-border">
            <div>
              <div className="w-12 h-12 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 mb-6 font-mono font-bold">
                🍎
              </div>
              <h3 className="text-xl font-bold text-white mb-2">macOS</h3>
              <p className="text-sm text-slate-400 mb-6 leading-relaxed">
                Build locally on Apple Silicon &amp; Intel Macs using <code className="text-purple-300 font-mono">npm run build:mac</code> with custom frameless controls.
              </p>
              <ul className="text-xs font-mono text-slate-300 space-y-2.5 mb-6">
                <li className="flex items-center space-x-2">
                  <Check className="w-4 h-4 text-purple-400 shrink-0" />
                  <span>DevVault.dmg (Source Build)</span>
                </li>
                <li className="flex items-center space-x-2">
                  <Check className="w-4 h-4 text-purple-400 shrink-0" />
                  <span>DevVault-mac.zip</span>
                </li>
                <li className="flex items-center space-x-2">
                  <Check className="w-4 h-4 text-purple-400 shrink-0" />
                  <span>Apple Silicon &amp; Intel Support</span>
                </li>
              </ul>
            </div>
            <a
              href="https://github.com/eknowlton/devvault-vibed/releases"
              target="_blank"
              rel="noreferrer"
              onClick={() =>
                trackCtaClick({
                  ctaName: "macos_releases",
                  location: "downloads",
                  destination: REPO_RELEASES_BASE,
                })
              }
              className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-center font-semibold text-sm text-slate-200 transition hover:border-purple-500/50 flex items-center justify-center space-x-2"
            >
              <span>View Releases &amp; Source</span>
              <ExternalLink className="w-4 h-4 text-slate-400" />
            </a>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="py-20 border-t border-slate-800/80 bg-[#080b12]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <div className="inline-flex items-center space-x-2 px-3 py-1 rounded-full border border-amber-500/30 bg-amber-500/10 text-amber-300 text-xs font-mono mb-4">
              <Shield className="w-3.5 h-3.5 text-amber-400" />
              <span>Frequently Asked Questions</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
              Installation &amp; Security FAQ
            </h2>
            <p className="mt-3 text-slate-400 text-sm sm:text-base">
              Quick answers on Windows SmartScreen warnings, shortcuts, and offline privacy.
            </p>
          </div>

          <div className="space-y-4">
            {/* SmartScreen Unsigned Binary FAQ */}
            <div className="p-6 rounded-2xl border border-amber-500/35 bg-[#0a0e18] glow-border">
              <div className="flex items-start space-x-3">
                <Shield className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-white">
                    Why does Windows warn me before running the installer or app?
                  </h3>
                  <p className="mt-2 text-sm text-slate-300 leading-relaxed">
                    DevVault desktop releases are currently <strong className="text-white">not code-signed</strong> with a commercial Windows Authenticode certificate. Because the executable is unsigned, Windows Defender SmartScreen may display a <span className="font-mono text-amber-300">&quot;Windows protected your PC&quot;</span> prompt.
                  </p>
                  <div className="mt-4 p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 text-xs sm:text-sm text-slate-300 font-mono space-y-1.5">
                    <div>
                      <span className="text-emerald-400 font-bold">1.</span> Click <span className="px-1.5 py-0.5 rounded bg-slate-800 text-white border border-slate-700">&quot;More info&quot;</span> in the Windows warning dialog.
                    </div>
                    <div>
                      <span className="text-emerald-400 font-bold">2.</span> Click <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">&quot;Run anyway&quot;</span> to launch the DevVault installer or portable app.
                    </div>
                  </div>
                  <p className="mt-3 text-xs text-slate-400">
                    All binaries are built transparently via GitHub Actions from public source code — you can inspect every release workflow in our{" "}
                    <a
                      href="https://github.com/eknowlton/devvault-vibed/blob/master/.github/workflows/release.yml"
                      target="_blank"
                      rel="noreferrer"
                      onClick={() =>
                        trackCtaClick({
                          ctaName: "release_workflow",
                          location: "faq",
                          destination:
                            "https://github.com/eknowlton/devvault-vibed/blob/master/.github/workflows/release.yml",
                        })
                      }
                      className="text-cyan-400 hover:underline"
                    >
                      GitHub repository
                    </a>
                    .
                  </p>
                </div>
              </div>
            </div>

            {/* Windows Installer Shortcuts FAQ */}
            <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0e18]">
              <h3 className="text-base sm:text-lg font-bold text-white">
                Does the Windows Installer create Start Menu and Desktop shortcuts?
              </h3>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">
                Yes. Running the NSIS installer (<code className="font-mono text-cyan-300">{releaseDownloads.winSetup.name}</code>) opens a setup wizard where you can choose per-user or all-users installation, pick a custom install folder, and automatically add shortcuts to your Desktop and Start Menu under <code className="font-mono text-slate-300">DevVault</code>.
              </p>
            </div>

            {/* Offline Privacy FAQ */}
            <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0e18]">
              <h3 className="text-base sm:text-lg font-bold text-white">
                Is DevVault completely offline? Does it send any telemetry?
              </h3>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">
                100% offline-first with zero telemetry or cloud accounts. Your commands, code snippets, and environment variables stay strictly on your local machine. The embedded REST API server stays off by default until you explicitly enable it inside the app.
              </p>
            </div>

            {/* Linux Installation FAQ */}
            <div className="p-6 rounded-2xl border border-slate-800 bg-[#0a0e18]">
              <h3 className="text-base sm:text-lg font-bold text-white">
                How do I install and launch DevVault on Linux?
              </h3>
              <p className="mt-2 text-sm text-slate-400 leading-relaxed">
                For Debian/Ubuntu, install the <code className="font-mono text-emerald-300">.deb</code> package via <code className="font-mono text-slate-300">sudo apt install ./{releaseDownloads.linuxDeb.name}</code>. For any distro, mark the AppImage executable (<code className="font-mono text-slate-300">chmod +x {releaseDownloads.linuxAppImage.name}</code>) and run it directly.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 bg-[#05070b] py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-mono font-bold text-base">
                DV
              </div>
              <span className="font-mono font-bold text-white">
                Dev<span className="text-emerald-400">Vault</span>
              </span>
              <span className="text-xs text-slate-500 font-mono">
                — Developer CLI &amp; Code Notebook
              </span>
            </div>

            {/* AntiGravity Badge */}
            <div className="flex items-center space-x-3">
              <a
                href="https://deepmind.google/technologies/gemini/"
                target="_blank"
                rel="noreferrer"
                onClick={() =>
                  trackCtaClick({
                    ctaName: "gemini_antigravity",
                    location: "footer",
                    destination: "https://deepmind.google/technologies/gemini/",
                  })
                }
                className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-full border border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20 text-xs font-mono text-purple-300 transition"
              >
                <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                <span>Vibe Coded using Gemini Anti-Gravity</span>
              </a>
            </div>

            <div className="text-xs text-slate-500 font-mono flex items-center space-x-4">
              <a
                href="https://github.com/eknowlton/devvault-vibed/releases"
                target="_blank"
                rel="noreferrer"
                onClick={() =>
                  trackCtaClick({
                    ctaName: "releases",
                    location: "footer",
                    destination: REPO_RELEASES_BASE,
                  })
                }
                className="hover:text-emerald-400 transition"
              >
                Releases
              </a>
              <span>•</span>
              <a
                href="https://github.com/eknowlton/devvault-vibed/blob/master/CHANGELOG.md"
                target="_blank"
                rel="noreferrer"
                onClick={() =>
                  trackCtaClick({
                    ctaName: "changelog",
                    location: "footer",
                    destination:
                      "https://github.com/eknowlton/devvault-vibed/blob/master/CHANGELOG.md",
                  })
                }
                className="hover:text-emerald-400 transition"
              >
                Changelog
              </a>
              <span>•</span>
              <a
                href="https://github.com/eknowlton/devvault-vibed/blob/master/LICENSE"
                target="_blank"
                rel="noreferrer"
                onClick={() =>
                  trackCtaClick({
                    ctaName: "license",
                    location: "footer",
                    destination:
                      "https://github.com/eknowlton/devvault-vibed/blob/master/LICENSE",
                  })
                }
                className="hover:text-slate-300 transition"
              >
                MIT License
              </a>
              <span>•</span>
              <a
                href="https://github.com/eknowlton/devvault-vibed"
                target="_blank"
                rel="noreferrer"
                onClick={() =>
                  trackCtaClick({
                    ctaName: "github",
                    location: "footer",
                    destination: "https://github.com/eknowlton/devvault-vibed",
                  })
                }
                className="hover:text-slate-300 transition"
              >
                GitHub Repository
              </a>
              <span>•</span>
              <span>dv.01a.in</span>
            </div>
          </div>
        </div>
      </footer>

      {feedbackModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="feedback-modal-title"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-[#0d1117] p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div className="flex items-center space-x-2.5">
                <Mail className="w-5 h-5 text-purple-400" />
                <h2 id="feedback-modal-title" className="text-lg font-bold text-white">
                  Send Feedback
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  trackCtaClick({
                    ctaName: "close_feedback_modal",
                    location: "feedback_modal",
                    destination: "close",
                  });
                  setFeedbackModalOpen(false);
                }}
                aria-label="Close feedback dialog"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="mt-4 text-sm text-slate-300 leading-relaxed">
              Your email client should open automatically. If nothing happened, compose in Gmail or copy the addresses below:
            </p>

            <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/70 p-3 font-mono text-xs text-slate-200 flex items-center justify-between gap-2">
              <span className="truncate">{FEEDBACK_RECIPIENTS_DISPLAY}</span>
              <button
                type="button"
                onClick={() => handleCopy(FEEDBACK_RECIPIENTS_DISPLAY, "feedback_emails")}
                className="shrink-0 inline-flex items-center space-x-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 transition"
              >
                {copiedText === "feedback_emails" ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
              <a
                href={FEEDBACK_MAILTO_URL}
                onClick={() =>
                  trackCtaClick({
                    ctaName: "feedback_modal_mailto",
                    location: "feedback_modal",
                    destination: "mailto",
                  })
                }
                className="flex-1 inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm transition"
              >
                <Mail className="w-4 h-4" />
                <span>Open Email App</span>
              </a>
              <a
                href={FEEDBACK_GMAIL_URL}
                target="_blank"
                rel="noreferrer"
                onClick={() =>
                  trackCtaClick({
                    ctaName: "feedback_modal_gmail",
                    location: "feedback_modal",
                    destination: "https://mail.google.com",
                  })
                }
                className="flex-1 inline-flex items-center justify-center space-x-2 px-4 py-2.5 rounded-xl border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-purple-200 font-semibold text-sm transition"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Open in Gmail</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
