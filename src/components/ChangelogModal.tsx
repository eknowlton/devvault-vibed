import React, { useMemo, useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import {
  type ChangelogReleaseSection,
  GITHUB_CHANGELOG_URL,
  GITHUB_RELEASES_URL,
  parseChangelogMarkdown,
  parseInlineMarkdown,
} from '../utils/changelogParser';

interface ChangelogModalProps {
  visible: boolean;
  currentVersion: string;
  onClose: () => void;
  onOpenUpdates?: () => void;
  isElectron?: boolean;
}

const SUBSECTION_STYLES: Record<string, { color: string; bg: string; border: string }> = {
  Added: {
    color: colors.accentGreen,
    bg: 'rgba(63, 185, 80, 0.12)',
    border: 'rgba(63, 185, 80, 0.35)',
  },
  Fixed: {
    color: colors.primary,
    bg: 'rgba(88, 166, 255, 0.12)',
    border: 'rgba(88, 166, 255, 0.35)',
  },
  Changed: {
    color: colors.accentOrange,
    bg: 'rgba(240, 136, 62, 0.12)',
    border: 'rgba(240, 136, 62, 0.35)',
  },
  Security: {
    color: colors.accentPurple,
    bg: 'rgba(210, 168, 255, 0.12)',
    border: 'rgba(210, 168, 255, 0.35)',
  },
  Deprecated: {
    color: colors.accentYellow,
    bg: 'rgba(210, 153, 34, 0.12)',
    border: 'rgba(210, 153, 34, 0.35)',
  },
  Removed: {
    color: colors.danger,
    bg: 'rgba(248, 81, 73, 0.12)',
    border: 'rgba(248, 81, 73, 0.35)',
  },
};

const DEFAULT_SUBSECTION_STYLE = {
  color: colors.textSecondary,
  bg: 'rgba(139, 148, 158, 0.12)',
  border: 'rgba(139, 148, 158, 0.3)',
};

async function openExternalLink(url: string) {
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.electronAPI?.openExternal) {
      await window.electronAPI.openExternal(url);
      return;
    }
    await Linking.openURL(url);
  } catch (err) {
    console.error('[ChangelogModal] Failed to open external URL:', err);
  }
}

const InlineFormattedText: React.FC<{ text: string }> = ({ text }) => {
  const tokens = useMemo(() => parseInlineMarkdown(text), [text]);

  return (
    <Text style={styles.bulletText}>
      {tokens.map((token, idx) => {
        if (token.type === 'code') {
          return (
            <Text key={idx} style={styles.inlineCode}>
              {token.content}
            </Text>
          );
        }
        if (token.type === 'bold') {
          return (
            <Text key={idx} style={styles.inlineBold}>
              {token.content}
            </Text>
          );
        }
        if (token.type === 'link' && token.url) {
          return (
            <Text
              key={idx}
              style={styles.inlineLink}
              onPress={() => void openExternalLink(token.url!)}
            >
              {token.content}
            </Text>
          );
        }
        return <Text key={idx}>{token.content}</Text>;
      })}
    </Text>
  );
};

const SectionBody: React.FC<{ section: ChangelogReleaseSection }> = ({ section }) => {
  if (section.subsections.length === 0) {
    return (
      <Text style={styles.emptySectionText}>
        No notable changes recorded for this entry.
      </Text>
    );
  }

  return (
    <View style={styles.subsectionsContainer}>
      {section.subsections.map((sub) => {
        const badgeStyle = SUBSECTION_STYLES[sub.title] || DEFAULT_SUBSECTION_STYLE;
        return (
          <View key={sub.title} style={styles.subsectionBlock}>
            <View
              style={[
                styles.subsectionPill,
                { backgroundColor: badgeStyle.bg, borderColor: badgeStyle.border },
              ]}
            >
              <Text style={[styles.subsectionPillText, { color: badgeStyle.color }]}>
                {sub.title.toUpperCase()}
              </Text>
            </View>

            <View style={styles.bulletList}>
              {sub.items.map((item, itemIdx) => (
                <View key={`${sub.title}-${itemIdx}`} style={styles.bulletRow}>
                  <Text style={[styles.bulletDot, { color: badgeStyle.color }]}>•</Text>
                  <View style={styles.bulletContent}>
                    <InlineFormattedText text={item} />
                  </View>
                </View>
              ))}
            </View>
          </View>
        );
      })}

      {section.compareUrl && (
        <TouchableOpacity
          style={styles.compareLinkBtn}
          onPress={() => void openExternalLink(section.compareUrl!)}
          activeOpacity={0.7}
        >
          <Ionicons name="git-compare-outline" size={13} color={colors.primary} />
          <Text style={styles.compareLinkText}>
            {section.isUnreleased ? 'View unreleased diff on GitHub' : 'View release diff on GitHub'}
          </Text>
          <Ionicons name="open-outline" size={12} color={colors.primary} />
        </TouchableOpacity>
      )}
    </View>
  );
};

export const ChangelogModal: React.FC<ChangelogModalProps> = ({
  visible,
  currentVersion,
  onClose,
  onOpenUpdates,
  isElectron = false,
}) => {
  const parsed = useMemo(
    () => parseChangelogMarkdown(undefined, currentVersion),
    [currentVersion]
  );

  // Previous / non-focused versions are collapsed by default
  const [expandedVersions, setExpandedVersions] = useState<Record<string, boolean>>({});

  const handleClose = () => {
    setExpandedVersions({});
    onClose();
  };

  const collapsibleSections = useMemo(
    () => [...parsed.newerOrUnreleasedSections, ...parsed.previousSections],
    [parsed.newerOrUnreleasedSections, parsed.previousSections]
  );

  const allExpanded =
    collapsibleSections.length > 0 &&
    collapsibleSections.every((sec) => Boolean(expandedVersions[sec.version]));

  const toggleVersion = (version: string) => {
    setExpandedVersions((prev) => ({
      ...prev,
      [version]: !prev[version],
    }));
  };

  const handleToggleAll = () => {
    if (allExpanded) {
      setExpandedVersions({});
      return;
    }
    const next: Record<string, boolean> = {};
    collapsibleSections.forEach((sec) => {
      next[sec.version] = true;
    });
    setExpandedVersions(next);
  };

  const renderCollapsibleCard = (section: ChangelogReleaseSection, badgeLabel?: string) => {
    const isExpanded = Boolean(expandedVersions[section.version]);
    const label = section.isUnreleased ? 'Unreleased' : `v${section.version}`;

    return (
      <View
        key={section.version}
        style={[styles.historyCard, isExpanded && styles.historyCardExpanded]}
      >
        <TouchableOpacity
          style={styles.historyHeader}
          onPress={() => toggleVersion(section.version)}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityState={{ expanded: isExpanded }}
          accessibilityLabel={`Toggle changelog for ${label}`}
        >
          <View style={styles.historyHeaderLeft}>
            <Ionicons
              name={isExpanded ? 'chevron-down' : 'chevron-forward'}
              size={16}
              color={isExpanded ? colors.primary : colors.textSecondary}
            />
            <Text style={styles.historyVersionText}>{label}</Text>
            {section.date && <Text style={styles.historyDateText}>{section.date}</Text>}
            {badgeLabel && (
              <View style={styles.upcomingPill}>
                <Text style={styles.upcomingPillText}>{badgeLabel}</Text>
              </View>
            )}
          </View>

          <View style={styles.historyHeaderRight}>
            <View style={styles.countPill}>
              <Text style={styles.countPillText}>
                {section.totalItems} {section.totalItems === 1 ? 'change' : 'changes'}
              </Text>
            </View>
          </View>
        </TouchableOpacity>

        {isExpanded && (
          <View style={styles.historyBody}>
            <SectionBody section={section} />
          </View>
        )}
      </View>
    );
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <View style={styles.overlay}>
        <View style={styles.modal}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View style={styles.headerIconBadge}>
                <Ionicons name="newspaper-outline" size={18} color={colors.primary} />
              </View>
              <View>
                <Text style={styles.title}>Changelog &amp; Release Notes</Text>
                <Text style={styles.subtitle}>
                  Installed version: v{parsed.currentVersion}
                </Text>
              </View>
            </View>

            <TouchableOpacity
              onPress={handleClose}
              style={styles.closeBtn}
              accessibilityLabel="Close changelog"
            >
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Version & External Links Bar */}
          <View style={styles.topBanner}>
            <View style={styles.versionBadgeRow}>
              <View style={styles.activeVersionPill}>
                <Ionicons name="checkmark-circle" size={13} color={colors.accentGreen} />
                <Text style={styles.activeVersionText}>
                  Using DevVault v{parsed.currentVersion}
                </Text>
              </View>
            </View>

            <View style={styles.externalLinksRow}>
              {isElectron && onOpenUpdates && (
                <TouchableOpacity
                  style={styles.topLinkBtn}
                  onPress={() => {
                    handleClose();
                    onOpenUpdates();
                  }}
                >
                  <Ionicons name="cloud-download-outline" size={13} color={colors.accentGreen} />
                  <Text style={[styles.topLinkText, { color: colors.accentGreen }]}>
                    Check Updates
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.topLinkBtn}
                onPress={() => void openExternalLink(GITHUB_CHANGELOG_URL)}
              >
                <Ionicons name="document-text-outline" size={13} color={colors.primary} />
                <Text style={styles.topLinkText}>CHANGELOG.md</Text>
                <Ionicons name="open-outline" size={11} color={colors.primary} />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.topLinkBtn}
                onPress={() => void openExternalLink(GITHUB_RELEASES_URL)}
              >
                <Ionicons name="logo-github" size={13} color={colors.textSecondary} />
                <Text style={[styles.topLinkText, { color: colors.textSecondary }]}>
                  Releases
                </Text>
                <Ionicons name="open-outline" size={11} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Scrollable Body */}
          <ScrollView
            style={styles.scrollArea}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={true}
          >
            {/* Focused Current Version Section */}
            {parsed.focusedSection && (
              <View style={styles.focusedCard}>
                <View style={styles.focusedHeader}>
                  <View style={styles.focusedTitleGroup}>
                    <View style={styles.currentBadge}>
                      <Text style={styles.currentBadgeText}>
                        {parsed.exactVersionMatch ? 'CURRENT VERSION' : 'LATEST DOCUMENTED'}
                      </Text>
                    </View>
                    <Text style={styles.focusedVersionTitle}>
                      {parsed.focusedSection.isUnreleased
                        ? 'Unreleased'
                        : `v${parsed.focusedSection.version}`}
                    </Text>
                    {parsed.focusedSection.date && (
                      <Text style={styles.focusedDateText}>
                        Released {parsed.focusedSection.date}
                      </Text>
                    )}
                  </View>

                  <View style={styles.focusedCountPill}>
                    <Text style={styles.focusedCountText}>
                      {parsed.focusedSection.totalItems}{' '}
                      {parsed.focusedSection.totalItems === 1 ? 'change' : 'changes'}
                    </Text>
                  </View>
                </View>

                {!parsed.exactVersionMatch && (
                  <Text style={styles.fallbackNotice}>
                    You are running v{parsed.currentVersion}. Showing the latest recorded
                    changelog entry below.
                  </Text>
                )}

                <SectionBody section={parsed.focusedSection} />
              </View>
            )}

            {/* Newer / Unreleased (if running an older version) - Collapsed by default */}
            {parsed.newerOrUnreleasedSections.length > 0 && (
              <View style={styles.historySection}>
                <View style={styles.historySectionHeader}>
                  <Text style={styles.historySectionTitle}>
                    NEWER &amp; UPCOMING ({parsed.newerOrUnreleasedSections.length})
                  </Text>
                  {parsed.previousSections.length === 0 && (
                    <TouchableOpacity onPress={handleToggleAll} style={styles.toggleAllBtn}>
                      <Text style={styles.toggleAllText}>
                        {allExpanded ? 'Collapse All' : 'Expand All'}
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>
                {parsed.newerOrUnreleasedSections.map((sec) =>
                  renderCollapsibleCard(
                    sec,
                    sec.isUnreleased ? 'UPCOMING' : 'NEWER'
                  )
                )}
              </View>
            )}

            {/* Previous Versions - Collapsed by default */}
            {parsed.previousSections.length > 0 && (
              <View style={styles.historySection}>
                <View style={styles.historySectionHeader}>
                  <Text style={styles.historySectionTitle}>
                    PREVIOUS VERSIONS ({parsed.previousSections.length})
                  </Text>
                  <TouchableOpacity onPress={handleToggleAll} style={styles.toggleAllBtn}>
                    <Text style={styles.toggleAllText}>
                      {allExpanded ? 'Collapse All' : 'Expand All'}
                    </Text>
                  </TouchableOpacity>
                </View>
                {parsed.previousSections.map((sec) => renderCollapsibleCard(sec))}
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.76)',
  },
  modal: {
    width: '100%',
    maxWidth: 740,
    maxHeight: '88%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    overflow: 'hidden',
  },
  header: {
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: '#12171e',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    flex: 1,
  },
  headerIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(88, 166, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  subtitle: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'monospace',
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
  },
  topBanner: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
    backgroundColor: colors.background,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  versionBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  activeVersionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.accentGreenGlow,
    borderWidth: 1,
    borderColor: 'rgba(63, 185, 80, 0.35)',
  },
  activeVersionText: {
    color: colors.accentGreen,
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  externalLinksRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  topLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  topLinkText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '600',
    fontFamily: 'monospace',
  },
  scrollArea: {
    flexShrink: 1,
  },
  scrollContent: {
    padding: 18,
    gap: 18,
  },
  focusedCard: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 10,
    padding: 16,
  },
  focusedHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  focusedTitleGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  currentBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
    backgroundColor: colors.primaryGlow,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  currentBadgeText: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
    letterSpacing: 0.6,
  },
  focusedVersionTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  focusedDateText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'monospace',
  },
  focusedCountPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  focusedCountText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'monospace',
  },
  fallbackNotice: {
    color: colors.textSecondary,
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 6,
    backgroundColor: 'rgba(88, 166, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(88, 166, 255, 0.25)',
  },
  subsectionsContainer: {
    gap: 14,
  },
  subsectionBlock: {
    gap: 8,
  },
  subsectionPill: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
    borderWidth: 1,
  },
  subsectionPillText: {
    fontSize: 10,
    fontWeight: '800',
    fontFamily: 'monospace',
    letterSpacing: 0.7,
  },
  bulletList: {
    gap: 7,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  bulletDot: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
  },
  bulletContent: {
    flex: 1,
  },
  bulletText: {
    color: colors.textPrimary,
    fontSize: 13,
    lineHeight: 20,
  },
  inlineCode: {
    fontFamily: 'monospace',
    fontSize: 12,
    color: colors.accentCyan,
    backgroundColor: colors.codeBg,
  },
  inlineBold: {
    fontWeight: '700',
    color: '#ffffff',
  },
  inlineLink: {
    color: colors.primary,
    textDecorationLine: 'underline',
  },
  compareLinkBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
    paddingVertical: 4,
  },
  compareLinkText: {
    color: colors.primary,
    fontSize: 12,
    fontFamily: 'monospace',
    fontWeight: '600',
  },
  emptySectionText: {
    color: colors.textMuted,
    fontSize: 12,
    fontStyle: 'italic',
  },
  historySection: {
    gap: 8,
  },
  historySectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  historySectionTitle: {
    color: colors.textMuted,
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
    letterSpacing: 0.8,
  },
  toggleAllBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
    backgroundColor: 'rgba(88, 166, 255, 0.1)',
  },
  toggleAllText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  historyCard: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    overflow: 'hidden',
  },
  historyCardExpanded: {
    borderColor: colors.cardBorderHover,
  },
  historyHeader: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  historyHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    flex: 1,
  },
  historyVersionText: {
    color: colors.textPrimary,
    fontSize: 14,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  historyDateText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontFamily: 'monospace',
  },
  upcomingPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: 'rgba(188, 140, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(188, 140, 255, 0.35)',
  },
  upcomingPillText: {
    color: colors.secondary,
    fontSize: 9,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  historyHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  countPillText: {
    color: colors.textSecondary,
    fontSize: 11,
    fontFamily: 'monospace',
  },
  historyBody: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
});
