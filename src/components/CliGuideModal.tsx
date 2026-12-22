import React, { useState } from 'react';
import {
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
import { copyToClipboard } from '../utils/clipboard';

type ShellOption = 'bash' | 'zsh' | 'fish' | 'pwsh';

interface CliGuideModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenServer?: () => void;
  serverActive?: boolean;
}

const SHELL_TABS: { id: ShellOption; label: string; rcFile: string; initCmd: string; reloadCmd: string }[] = [
  {
    id: 'bash',
    label: 'Bash',
    rcFile: '~/.bashrc',
    initCmd: 'eval "$(devvault init bash)"',
    reloadCmd: 'source ~/.bashrc',
  },
  {
    id: 'zsh',
    label: 'Zsh',
    rcFile: '~/.zshrc',
    initCmd: 'eval "$(devvault init zsh)"',
    reloadCmd: 'source ~/.zshrc',
  },
  {
    id: 'fish',
    label: 'Fish',
    rcFile: '~/.config/fish/config.fish',
    initCmd: 'devvault init fish | source',
    reloadCmd: 'source ~/.config/fish/config.fish',
  },
  {
    id: 'pwsh',
    label: 'PowerShell',
    rcFile: '$PROFILE',
    initCmd: 'Invoke-Expression (& devvault init pwsh | Out-String)',
    reloadCmd: '. $PROFILE',
  },
];

interface CommandBlockProps {
  id: string;
  label?: string;
  command: string;
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
}

const CommandBlock: React.FC<CommandBlockProps> = ({
  id,
  label,
  command,
  copiedId,
  onCopy,
}) => {
  const isCopied = copiedId === id;
  return (
    <View style={styles.cmdBlockWrap}>
      {label ? <Text style={styles.cmdLabel}>{label}</Text> : null}
      <View style={styles.cmdBox}>
        <Text style={styles.cmdText} selectable>
          {command}
        </Text>
        <TouchableOpacity
          style={[styles.copyBtn, isCopied && styles.copyBtnActive]}
          onPress={() => onCopy(id, command)}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel={`Copy ${label || command}`}
        >
          <Ionicons
            name={isCopied ? 'checkmark' : 'copy-outline'}
            size={14}
            color={isCopied ? colors.accentGreen : colors.textSecondary}
          />
          <Text style={[styles.copyBtnText, isCopied && { color: colors.accentGreen }]}>
            {isCopied ? 'Copied' : 'Copy'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

export const CliGuideModal: React.FC<CliGuideModalProps> = ({
  visible,
  onClose,
  onOpenServer,
  serverActive = false,
}) => {
  const [selectedShell, setSelectedShell] = useState<ShellOption>(
    Platform.OS === 'windows' ? 'pwsh' : 'bash'
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeShell = SHELL_TABS.find((t) => t.id === selectedShell) || SHELL_TABS[0];

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    }
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.dialog}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <View style={styles.headerIcon}>
                <Ionicons name="terminal-outline" size={20} color={colors.accentGreen} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>DevVault CLI Tools & Setup</Text>
                <Text style={styles.subtitle}>
                  Capture terminal commands, stdout/stderr, timing, and import from peer vaults
                </Text>
              </View>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close CLI guide"
            >
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent}>
            {/* Section 1: Quick Auto-Setup */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="flash-outline" size={17} color={colors.accentGreen} />
                <Text style={styles.sectionTitle}>1. One-Command Shell Integration</Text>
              </View>
              <Text style={styles.sectionDesc}>
                Automatically adds <Text style={styles.inlineCode}>devvault</Text>,{' '}
                <Text style={styles.inlineCode}>dv</Text>,{' '}
                <Text style={styles.inlineCode}>dvr</Text>,{' '}
                <Text style={styles.inlineCode}>dv-capture</Text>, and command-tracking hooks to your shell profile ({activeShell.rcFile}).
              </Text>

              {/* Shell Selector Tabs */}
              <View style={styles.shellTabRow}>
                {SHELL_TABS.map((tab) => {
                  const isActive = tab.id === selectedShell;
                  return (
                    <TouchableOpacity
                      key={tab.id}
                      style={[styles.shellTab, isActive && styles.shellTabActive]}
                      onPress={() => setSelectedShell(tab.id)}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.shellTabText, isActive && styles.shellTabTextActive]}>
                        {tab.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <CommandBlock
                id="setup-repo"
                label="Run from the DevVault repo directory:"
                command={`npm run cli:setup -- --shell ${activeShell.id}`}
                copiedId={copiedId}
                onCopy={handleCopy}
              />

              <CommandBlock
                id="setup-reload"
                label={`Reload your shell (${activeShell.rcFile}):`}
                command={activeShell.reloadCmd}
                copiedId={copiedId}
                onCopy={handleCopy}
              />

              <CommandBlock
                id="setup-link"
                label="Optional: Expose `devvault` and `dv` globally via npm link:"
                command="npm link"
                copiedId={copiedId}
                onCopy={handleCopy}
              />

              <CommandBlock
                id="setup-manual"
                label={`Or add manually to ${activeShell.rcFile}:`}
                command={activeShell.initCmd}
                copiedId={copiedId}
                onCopy={handleCopy}
              />
            </View>

            {/* Section 2: Capturing Commands & Output */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="code-slash-outline" size={17} color={colors.primary} />
                <Text style={styles.sectionTitle}>2. Capturing Commands & Output</Text>
              </View>
              <Text style={styles.sectionDesc}>
                Save commands directly into your vault with auto-detected category, tags, prompt context, and captured output.
              </Text>

              <CommandBlock
                id="cap-last"
                label="Capture the previous command (reads shell hook, tmux, or history):"
                command="devvault capture"
                copiedId={copiedId}
                onCopy={handleCopy}
              />

              <CommandBlock
                id="cap-run"
                label="Run & record exact stdout/stderr, exit code, and duration:"
                command="devvault run -- docker ps -a"
                copiedId={copiedId}
                onCopy={handleCopy}
              />

              <CommandBlock
                id="cap-dvr"
                label="Shorthand using the shell integration helper:"
                command="dvr git log --oneline -5 && dv"
                copiedId={copiedId}
                onCopy={handleCopy}
              />

              <CommandBlock
                id="cap-pipe"
                label="Pipe output directly with non-interactive defaults (-y):"
                command='git status -sb | devvault capture -t "Git short status" --category Git -y'
                copiedId={copiedId}
                onCopy={handleCopy}
              />
            </View>

            {/* Section 3: API Server & Remote Import */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="server-outline" size={17} color={colors.accentPurple} />
                <Text style={styles.sectionTitle}>3. API Server & Remote Vault Import</Text>
              </View>
              <Text style={styles.sectionDesc}>
                When the embedded API Server is running (default port 4141),{' '}
                <Text style={styles.inlineCode}>devvault capture</Text> pushes new entries straight to your live vault. Otherwise it writes to{' '}
                <Text style={styles.inlineCode}>devvault-data.json</Text>.
              </Text>

              <View style={styles.statusBanner}>
                <View
                  style={[
                    styles.statusDot,
                    { backgroundColor: serverActive ? colors.accentGreen : colors.textMuted },
                  ]}
                />
                <Text style={styles.statusBannerText}>
                  Embedded API Server: {serverActive ? 'Running (auto-detected by CLI)' : 'Stopped'}
                </Text>
                {onOpenServer && (
                  <TouchableOpacity
                    style={styles.statusActionBtn}
                    onPress={() => {
                      onClose();
                      onOpenServer();
                    }}
                  >
                    <Text style={styles.statusActionText}>Open Server Settings</Text>
                  </TouchableOpacity>
                )}
              </View>

              <CommandBlock
                id="import-remote"
                label="Import entries from a peer DevVault API server:"
                command="node scripts/importFromVault.mjs http://localhost:4141 --type all"
                copiedId={copiedId}
                onCopy={handleCopy}
              />
            </View>

            {/* Section 4: Diagnostics & Uninstall */}
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <Ionicons name="construct-outline" size={17} color={colors.accentOrange} />
                <Text style={styles.sectionTitle}>4. Status & Maintenance</Text>
              </View>

              <CommandBlock
                id="cli-status"
                label="Check PATH, shell hook, and recorded state files:"
                command="devvault status"
                copiedId={copiedId}
                onCopy={handleCopy}
              />

              <CommandBlock
                id="cli-uninstall"
                label="Remove shell integration block from your rc file:"
                command={`devvault setup --uninstall --shell ${activeShell.id}`}
                copiedId={copiedId}
                onCopy={handleCopy}
              />
            </View>
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <Text style={styles.footerHint}>
              Tip: Run <Text style={styles.inlineCode}>devvault --help</Text> for all capture flags.
            </Text>
            <TouchableOpacity style={styles.doneBtn} onPress={onClose} activeOpacity={0.8}>
              <Text style={styles.doneBtnText}>Done</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  dialog: {
    width: '100%',
    maxWidth: 740,
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.card,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    paddingRight: 12,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: 'rgba(63, 185, 80, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(63, 185, 80, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: 6,
    borderRadius: 6,
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 16,
    gap: 14,
  },
  sectionCard: {
    backgroundColor: colors.card,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 10,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  sectionDesc: {
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  inlineCode: {
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontSize: 12,
    color: colors.primary,
    backgroundColor: 'rgba(88, 166, 255, 0.12)',
  },
  shellTabRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  shellTab: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  shellTabActive: {
    borderColor: colors.accentGreen,
    backgroundColor: 'rgba(63, 185, 80, 0.14)',
  },
  shellTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  shellTabTextActive: {
    color: colors.accentGreen,
  },
  cmdBlockWrap: {
    gap: 4,
  },
  cmdLabel: {
    fontSize: 11.5,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  cmdBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: colors.background,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  cmdText: {
    flex: 1,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
    fontSize: 12,
    color: colors.textPrimary,
  },
  copyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  copyBtnActive: {
    borderColor: colors.accentGreen,
    backgroundColor: 'rgba(63, 185, 80, 0.12)',
  },
  copyBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 7,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusBannerText: {
    flex: 1,
    fontSize: 12,
    color: colors.textPrimary,
    fontWeight: '600',
  },
  statusActionBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: 'rgba(88, 166, 255, 0.12)',
  },
  statusActionText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: colors.primary,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.card,
    gap: 12,
  },
  footerHint: {
    flex: 1,
    fontSize: 12,
    color: colors.textSecondary,
  },
  doneBtn: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 7,
    backgroundColor: colors.primary,
  },
  doneBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textInverse,
  },
});
