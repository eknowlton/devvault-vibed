import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import {
  deleteAllSnippets,
  deletePreseededSnippets,
  exportSnippetsToJson,
  getStoredSnippets,
  importSnippetsFromJson,
  resetSnippetsToSeed,
} from '../storage/snippetStorage';
import { isPreseededSnippet } from '../data/seedSnippets';
import { copyToClipboard } from '../utils/clipboard';

interface BackupModalProps {
  visible: boolean;
  onClose: () => void;
  onDataChanged: () => void;
}

type PendingDataAction = 'preseeded' | 'all' | 'reset' | null;

export const BackupModal: React.FC<BackupModalProps> = ({
  visible,
  onClose,
  onDataChanged,
}) => {
  const [activeTab, setActiveTab] = useState<'export' | 'import' | 'reset'>('export');
  const [jsonText, setJsonText] = useState('');
  const [copied, setCopied] = useState(false);
  const [totalCount, setTotalCount] = useState(0);
  const [preseededCount, setPreseededCount] = useState(0);
  const [pendingAction, setPendingAction] = useState<PendingDataAction>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const refreshCounts = async () => {
    const current = await getStoredSnippets();
    setTotalCount(current.length);
    setPreseededCount(current.filter((item) => isPreseededSnippet(item)).length);
  };

  const handleOpenExport = async () => {
    setActiveTab('export');
    setStatusMessage(null);
    setPendingAction(null);
    const [exported] = await Promise.all([exportSnippetsToJson(), refreshCounts()]);
    setJsonText(exported);
  };

  const handleOpenResetTab = async () => {
    setActiveTab('reset');
    setStatusMessage(null);
    setPendingAction(null);
    await refreshCounts();
  };

  const handleCopyJson = async () => {
    const success = await copyToClipboard(jsonText);
    if (success) {
      setCopied(true);
      setStatusMessage({ type: 'success', text: 'JSON exported and copied to clipboard!' });
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleImport = async () => {
    if (!jsonText.trim()) {
      setStatusMessage({ type: 'error', text: 'Please paste JSON data first.' });
      return;
    }

    const result = await importSnippetsFromJson(jsonText);
    if (result.success) {
      await refreshCounts();
      setStatusMessage({
        type: 'success',
        text: `Successfully imported ${result.count || 0} snippet(s)!`,
      });
      onDataChanged();
      setTimeout(() => {
        onClose();
      }, 1000);
    } else {
      setStatusMessage({
        type: 'error',
        text: result.error || 'Failed to parse JSON snippet data',
      });
    }
  };

  const handleDeletePreseeded = async () => {
    const { removedCount } = await deletePreseededSnippets();
    setPendingAction(null);
    await refreshCounts();
    setStatusMessage({
      type: 'success',
      text:
        removedCount > 0
          ? `Deleted ${removedCount} preseeded starter item(s). Your custom entries were kept.`
          : 'No preseeded starter items were found.',
    });
    onDataChanged();
  };

  const handleDeleteAll = async () => {
    await deleteAllSnippets();
    setPendingAction(null);
    await refreshCounts();
    setStatusMessage({
      type: 'success',
      text: 'All snippets, commands, and recipes have been deleted.',
    });
    onDataChanged();
  };

  const handleReset = async () => {
    await resetSnippetsToSeed();
    setPendingAction(null);
    await refreshCounts();
    setStatusMessage({
      type: 'success',
      text: 'Database restored to default curated developer recipes!',
    });
    onDataChanged();
    setTimeout(() => {
      onClose();
    }, 1000);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onShow={handleOpenExport}
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.modalContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Ionicons name="cloud-outline" size={20} color={colors.primary} />
              <Text style={styles.headerTitle}>Backup & Portability</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Navigation Tabs */}
          <View style={styles.tabRow}>
            <TouchableOpacity
              style={[styles.tab, activeTab === 'export' && styles.tabActive]}
              onPress={handleOpenExport}
            >
              <Text
                style={[styles.tabText, activeTab === 'export' && styles.tabTextActive]}
              >
                Export JSON
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tab, activeTab === 'import' && styles.tabActive]}
              onPress={() => {
                setActiveTab('import');
                setJsonText('');
                setStatusMessage(null);
                setPendingAction(null);
              }}
            >
              <Text
                style={[styles.tabText, activeTab === 'import' && styles.tabTextActive]}
              >
                Import JSON
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.tab, activeTab === 'reset' && styles.tabActive]}
              onPress={handleOpenResetTab}
            >
              <Text
                style={[styles.tabText, activeTab === 'reset' && styles.tabTextActive]}
              >
                Data & Reset
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} contentContainerStyle={styles.scrollBody}>
            {statusMessage && (
              <View
                style={[
                  styles.statusBox,
                  statusMessage.type === 'success'
                    ? styles.statusSuccess
                    : styles.statusError,
                ]}
              >
                <Ionicons
                  name={
                    statusMessage.type === 'success'
                      ? 'checkmark-circle'
                      : 'alert-circle'
                  }
                  size={16}
                  color={
                    statusMessage.type === 'success'
                      ? colors.accentGreen
                      : colors.danger
                  }
                />
                <Text
                  style={[
                    styles.statusText,
                    statusMessage.type === 'success'
                      ? { color: colors.accentGreen }
                      : { color: colors.danger },
                  ]}
                >
                  {statusMessage.text}
                </Text>
              </View>
            )}

            {activeTab === 'export' && (
              <View>
                <Text style={styles.desc}>
                  Export your complete library of snippets, commands, and tags into standard JSON.
                </Text>
                <TextInput
                  style={[styles.input, styles.jsonTextArea]}
                  value={jsonText}
                  multiline
                  editable={false}
                  numberOfLines={10}
                />
                <TouchableOpacity
                  style={[styles.actionBtn, copied && styles.actionBtnActive]}
                  onPress={handleCopyJson}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={copied ? 'checkmark' : 'copy'}
                    size={16}
                    color={colors.textInverse}
                  />
                  <Text style={styles.actionBtnText}>
                    {copied ? 'Copied JSON to Clipboard!' : 'Copy Export JSON'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {activeTab === 'import' && (
              <View>
                <Text style={styles.desc}>
                  Paste snippet JSON data below to merge into your library.
                </Text>
                <TextInput
                  style={[styles.input, styles.jsonTextArea]}
                  placeholder='[ { "title": "...", "content": "..." } ]'
                  placeholderTextColor={colors.textMuted}
                  value={jsonText}
                  onChangeText={setJsonText}
                  multiline
                  numberOfLines={10}
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={handleImport}
                  activeOpacity={0.8}
                >
                  <Ionicons name="download-outline" size={16} color={colors.textInverse} />
                  <Text style={styles.actionBtnText}>Import Snippets</Text>
                </TouchableOpacity>
              </View>
            )}

            {activeTab === 'reset' && (
              <View style={styles.dataSectionList}>
                {[
                  {
                    key: 'preseeded' as const,
                    icon: 'sparkles-outline' as const,
                    accent: colors.accentYellow,
                    title: 'Delete Preseeded Data',
                    badge: `${preseededCount} starter`,
                    desc: 'Removes the built-in starter recipes the application came with while keeping every snippet you created or imported.',
                    disabled: preseededCount === 0,
                    buttonLabel:
                      preseededCount === 0
                        ? 'No Preseeded Data Remaining'
                        : 'Delete Preseeded Data',
                    confirmLabel: `Confirm Delete (${preseededCount})`,
                    confirmIcon: 'trash-outline' as const,
                    dangerCard: false,
                    onConfirm: handleDeletePreseeded,
                  },
                  {
                    key: 'all' as const,
                    icon: 'trash-bin-outline' as const,
                    accent: colors.danger,
                    title: 'Delete All Data',
                    badge: `${totalCount} total`,
                    desc: 'Permanently deletes all snippets, commands, and recipes from your library so you can start completely empty.',
                    disabled: totalCount === 0,
                    buttonLabel: totalCount === 0 ? 'Library Already Empty' : 'Delete All Data',
                    confirmLabel: `Confirm Delete All (${totalCount})`,
                    confirmIcon: 'warning-outline' as const,
                    dangerCard: true,
                    onConfirm: handleDeleteAll,
                  },
                  {
                    key: 'reset' as const,
                    icon: 'refresh-outline' as const,
                    accent: colors.primary,
                    title: 'Reset to Curated Recipes',
                    badge: null,
                    desc: 'Replaces your library with the initial developer recipe pack (Git, Docker, Kubernetes, Linux, FFmpeg, Curl, Database).',
                    disabled: false,
                    buttonLabel: 'Reset to Curated Recipes',
                    confirmLabel: 'Confirm Reset Database',
                    confirmIcon: 'refresh' as const,
                    dangerCard: false,
                    onConfirm: handleReset,
                  },
                ].map((item) => (
                  <View
                    key={item.key}
                    style={[styles.dataCard, item.dangerCard && styles.dangerDataCard]}
                  >
                    <View style={styles.dataCardHeader}>
                      <Ionicons name={item.icon} size={18} color={item.accent} />
                      <Text style={styles.dataCardTitle}>{item.title}</Text>
                      {item.badge ? (
                        <View style={styles.countPill}>
                          <Text style={styles.countPillText}>{item.badge}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={styles.dataCardDesc}>{item.desc}</Text>

                    {pendingAction === item.key ? (
                      <View style={styles.confirmRow}>
                        <TouchableOpacity
                          style={[styles.actionBtn, styles.dangerActionBtn, { flex: 1 }]}
                          onPress={item.onConfirm}
                          activeOpacity={0.8}
                        >
                          <Ionicons name={item.confirmIcon} size={15} color="#fff" />
                          <Text style={[styles.actionBtnText, { color: '#fff' }]}>
                            {item.confirmLabel}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.cancelConfirmBtn}
                          onPress={() => setPendingAction(null)}
                          activeOpacity={0.8}
                        >
                          <Text style={styles.cancelConfirmText}>Cancel</Text>
                        </TouchableOpacity>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={[
                          styles.secondaryDangerBtn,
                          item.dangerCard && styles.deleteAllOutlineBtn,
                          item.disabled && styles.disabledBtn,
                        ]}
                        onPress={() => {
                          setStatusMessage(null);
                          setPendingAction(item.key);
                        }}
                        disabled={item.disabled}
                        activeOpacity={0.8}
                      >
                        <Ionicons
                          name={item.key === 'reset' ? 'refresh' : 'trash-outline'}
                          size={15}
                          color={item.disabled ? colors.textMuted : item.accent}
                        />
                        <Text
                          style={[
                            styles.secondaryDangerBtnText,
                            { color: item.disabled ? colors.textMuted : item.accent },
                          ]}
                        >
                          {item.buttonLabel}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ))}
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
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContainer: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    width: '100%',
    maxWidth: 640,
    maxHeight: '90%',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'monospace',
  },
  closeBtn: {
    padding: 4,
  },
  tabRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: colors.primary,
    backgroundColor: 'rgba(88, 166, 255, 0.08)',
  },
  tabText: {
    fontSize: 12,
    fontFamily: 'monospace',
    color: colors.textMuted,
    fontWeight: '600',
  },
  tabTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  body: {
    flexGrow: 1,
    flexShrink: 1,
  },
  scrollBody: {
    padding: 18,
  },
  desc: {
    fontSize: 13,
    color: colors.textSecondary,
    marginBottom: 12,
    lineHeight: 18,
  },
  input: {
    backgroundColor: colors.codeBg,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    fontSize: 12,
    color: colors.textPrimary,
    fontFamily: 'monospace',
  },
  jsonTextArea: {
    minHeight: 180,
    marginBottom: 14,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 6,
  },
  actionBtnActive: {
    backgroundColor: colors.accentGreen,
  },
  actionBtnText: {
    fontSize: 13,
    color: colors.textInverse,
    fontFamily: 'monospace',
    fontWeight: '700',
  },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 6,
    marginBottom: 12,
    borderWidth: 1,
  },
  statusSuccess: {
    backgroundColor: 'rgba(63, 185, 80, 0.15)',
    borderColor: colors.accentGreen,
  },
  statusError: {
    backgroundColor: 'rgba(248, 81, 73, 0.15)',
    borderColor: colors.danger,
  },
  statusText: {
    fontSize: 12,
    fontFamily: 'monospace',
  },
  dataSectionList: {
    gap: 12,
  },
  dataCard: {
    backgroundColor: colors.codeBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 14,
    gap: 10,
  },
  dangerDataCard: {
    borderColor: 'rgba(248, 81, 73, 0.35)',
  },
  dataCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dataCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.textPrimary,
    flex: 1,
  },
  countPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countPillText: {
    fontSize: 10,
    fontFamily: 'monospace',
    color: colors.textSecondary,
    fontWeight: '600',
  },
  dataCardDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 17,
  },
  secondaryDangerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  deleteAllOutlineBtn: {
    borderColor: 'rgba(248, 81, 73, 0.45)',
    backgroundColor: 'rgba(248, 81, 73, 0.08)',
  },
  disabledBtn: {
    opacity: 0.5,
  },
  secondaryDangerBtnText: {
    fontSize: 12,
    fontFamily: 'monospace',
    fontWeight: '700',
  },
  confirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dangerActionBtn: {
    backgroundColor: colors.danger,
  },
  cancelConfirmBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
  },
  cancelConfirmText: {
    fontSize: 12,
    fontFamily: 'monospace',
    fontWeight: '600',
    color: colors.textSecondary,
  },
});
