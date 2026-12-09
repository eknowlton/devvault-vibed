import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { type AppEnvironment } from '../types/environment';
import { copyToClipboard } from '../utils/clipboard';
import { formatVariables, parseEnvironmentContent } from '../utils/environmentFormats';
import { EnvironmentPortabilityPanel } from './EnvironmentPortabilityPanel';
import { EnvironmentTeamSharePanel } from './EnvironmentTeamSharePanel';

interface EnvironmentModalProps {
  visible: boolean;
  environments: AppEnvironment[];
  activeEnvironmentId: string;
  onClose: () => void;
  onSelectActive: (id: string) => Promise<void>;
  onSaveEnvironment: (env: AppEnvironment) => Promise<void>;
  onDeleteEnvironment: (id: string) => Promise<void>;
  onResetDefaults: () => Promise<void>;
  onEnvironmentsUpdated?: (environments: AppEnvironment[], activeId?: string) => void;
}

const COLOR_PALETTE = [
  '#3fb950', // Emerald Green
  '#58a6ff', // Azure Blue
  '#d29922', // Amber / Gold
  '#f85149', // Coral Red
  '#bc8cff', // Purple
  '#39c5bb', // Cyan / Teal
  '#f0883e', // Orange
  '#e3b341', // Star Yellow
];

interface VariableEntry {
  key: string;
  value: string;
}

export const EnvironmentModal: React.FC<EnvironmentModalProps> = ({
  visible,
  environments,
  activeEnvironmentId,
  onClose,
  onSelectActive,
  onSaveEnvironment,
  onDeleteEnvironment,
  onResetDefaults,
  onEnvironmentsUpdated,
}) => {
  const [selectedEnvId, setSelectedEnvId] = useState<string>(activeEnvironmentId);
  const [activeTab, setActiveTab] = useState<'variables' | 'convert' | 'import' | 'share'>('variables');
  const [shareSubTab, setShareSubTab] = useState<'send' | 'receive'>('send');
  const [prefillEncryptedInput, setPrefillEncryptedInput] = useState<string>('');
  const [name, setName] = useState('');
  const [color, setColor] = useState('#3fb950');
  const [description, setDescription] = useState('');
  const [variableEntries, setVariableEntries] = useState<VariableEntry[]>([]);
  const [importText, setImportText] = useState('');
  const [showImportBox, setShowImportBox] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const showFeedback = (msg: { text: string; type: 'success' | 'error' }) => {
    setFeedbackMsg(msg);
    setTimeout(() => {
      setFeedbackMsg((curr) => (curr?.text === msg.text ? null : curr));
    }, 4000);
  };

  // Sync state when visible or active env changes
  useEffect(() => {
    if (visible) {
      const targetId = environments.some((e) => e.id === selectedEnvId)
        ? selectedEnvId
        : activeEnvironmentId || environments[0]?.id || '';
      setSelectedEnvId(targetId);
      loadEnvToForm(targetId);
      setShowImportBox(false);
      setFeedbackMsg(null);
    }
  }, [visible, activeEnvironmentId, environments]);

  const loadEnvToForm = (id: string) => {
    const target = environments.find((e) => e.id === id);
    if (target) {
      setName(target.name);
      setColor(target.color || '#3fb950');
      setDescription(target.description || '');
      const entries: VariableEntry[] = Object.entries(target.variables).map(([k, v]) => ({
        key: k,
        value: v,
      }));
      setVariableEntries(entries);
    }
  };

  const handleSelectEnvironmentTab = (id: string) => {
    setSelectedEnvId(id);
    loadEnvToForm(id);
    setShowImportBox(false);
    setFeedbackMsg(null);
  };

  const handleAddVariable = () => {
    setVariableEntries((prev) => [...prev, { key: '', value: '' }]);
  };

  const handleUpdateVariableKey = (index: number, newKey: string) => {
    setVariableEntries((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], key: newKey.toUpperCase().replace(/[^A-Z0-9_-]/g, '_') };
      return copy;
    });
  };

  const handleUpdateVariableValue = (index: number, newValue: string) => {
    setVariableEntries((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], value: newValue };
      return copy;
    });
  };

  const handleRemoveVariable = (index: number) => {
    setVariableEntries((prev) => prev.filter((_, i) => i !== index));
  };

  const handleCreateNewEnvironment = () => {
    const newId = `env-${Date.now()}`;
    const newEnv: AppEnvironment = {
      id: newId,
      name: 'Custom Environment',
      color: '#58a6ff',
      description: 'Custom environment parameters',
      variables: {
        PORT: '8080',
        HOST: 'localhost',
      },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    onSaveEnvironment(newEnv).then(() => {
      setSelectedEnvId(newId);
      setName(newEnv.name);
      setColor(newEnv.color);
      setDescription(newEnv.description || '');
      setVariableEntries([
        { key: 'PORT', value: '8080' },
        { key: 'HOST', value: 'localhost' },
      ]);
      setFeedbackMsg({ text: 'Created new environment', type: 'success' });
    });
  };

  const handleDuplicate = () => {
    const target = environments.find((e) => e.id === selectedEnvId);
    if (!target) return;

    const newId = `env-${Date.now()}`;
    const duplicateEnv: AppEnvironment = {
      id: newId,
      name: `${target.name} (Copy)`,
      color: target.color,
      description: target.description,
      variables: { ...target.variables },
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    onSaveEnvironment(duplicateEnv).then(() => {
      setSelectedEnvId(newId);
      loadEnvToForm(newId);
      setFeedbackMsg({ text: `Duplicated ${target.name}`, type: 'success' });
    });
  };

  const handleDelete = () => {
    if (environments.length <= 1) {
      Alert.alert('Cannot Delete', 'At least one environment must remain.');
      return;
    }
    const currentName = name;
    onDeleteEnvironment(selectedEnvId).then(() => {
      setFeedbackMsg({ text: `Deleted "${currentName}"`, type: 'success' });
    });
  };

  const handleSaveCurrent = async () => {
    if (!name.trim()) {
      setFeedbackMsg({ text: 'Environment name cannot be empty', type: 'error' });
      return;
    }

    const varsObj: Record<string, string> = {};
    for (const entry of variableEntries) {
      const trimmedKey = entry.key.trim();
      if (trimmedKey) {
        varsObj[trimmedKey] = entry.value;
      }
    }

    const updated: AppEnvironment = {
      id: selectedEnvId,
      name: name.trim(),
      color,
      description: description.trim(),
      variables: varsObj,
      createdAt: environments.find((e) => e.id === selectedEnvId)?.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    await onSaveEnvironment(updated);
    setFeedbackMsg({ text: `Saved "${updated.name}" successfully!`, type: 'success' });
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  const handleExportEnv = async () => {
    const varsObj: Record<string, string> = {};
    for (const entry of variableEntries) {
      const key = entry.key.trim();
      if (key) varsObj[key] = entry.value;
    }
    const envContent = formatVariables(varsObj, 'dotenv', { name });
    const success = await copyToClipboard(envContent);
    if (success) {
      showFeedback({
        text: `Exported ${Object.keys(varsObj).length} variables as .env to clipboard!`,
        type: 'success',
      });
    }
  };

  const handleApplyImport = () => {
    if (!importText.trim()) return;

    const parsed = parseEnvironmentContent(importText, 'auto');
    if (!parsed.success) {
      setFeedbackMsg({
        text: parsed.error || 'No valid variables found in pasted content.',
        type: 'error',
      });
      return;
    }

    const importedVars = parsed.variables;
    const count = Object.keys(importedVars).length;

    // Merge into entries
    const existingMap = new Map(variableEntries.map((e) => [e.key, e.value]));
    for (const [k, v] of Object.entries(importedVars)) {
      existingMap.set(k, v);
    }

    const mergedEntries: VariableEntry[] = Array.from(existingMap.entries()).map(
      ([k, v]) => ({ key: k, value: v })
    );
    setVariableEntries(mergedEntries);
    setShowImportBox(false);
    setImportText('');
    showFeedback({
      text: `Parsed ${count} variable(s) (${parsed.detectedFormat})! Click Save Environment to apply.`,
      type: 'success',
    });
  };

  const handlePortabilityUpdated = (updatedEnvs: AppEnvironment[], focusEnvId?: string) => {
    if (focusEnvId) {
      setSelectedEnvId(focusEnvId);
    }
    if (onEnvironmentsUpdated) {
      onEnvironmentsUpdated(updatedEnvs);
    }
  };

  const selectedEnv = environments.find((e) => e.id === selectedEnvId);
  const isSelectedActive = selectedEnvId === activeEnvironmentId;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.modalContainer}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <View style={[styles.headerIconBadge, { backgroundColor: 'rgba(88, 166, 255, 0.12)' }]}>
                <Ionicons name="earth" size={20} color={colors.primary} />
              </View>
              <View>
                <Text style={styles.title}>App Environments & Template Variables</Text>
                <Text style={styles.subtitle}>
                  Configure environment-specific variables (ports, hostnames, namespaces) for snippet recipes
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Workspace Mode Tabs */}
          <View style={styles.modeTabBar}>
            {[
              { id: 'variables' as const, label: 'Variables', icon: 'layers-outline' },
              { id: 'convert' as const, label: 'Convert & Export', icon: 'swap-horizontal-outline' },
              { id: 'import' as const, label: 'Import File / Text', icon: 'download-outline' },
              { id: 'share' as const, label: 'Team Share (E2EE)', icon: 'shield-checkmark-outline' },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  style={[styles.modeTabBtn, isActive && styles.modeTabBtnActive]}
                  onPress={() => setActiveTab(tab.id)}
                >
                  <Ionicons
                    name={tab.icon as any}
                    size={14}
                    color={
                      isActive
                        ? tab.id === 'share'
                          ? colors.accentGreen
                          : colors.primary
                        : colors.textMuted
                    }
                  />
                  <Text
                    style={[
                      styles.modeTabText,
                      isActive && {
                        color: tab.id === 'share' ? colors.accentGreen : colors.primary,
                        fontWeight: '700',
                      },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Feedback banner */}
          {feedbackMsg && (
            <View
              style={[
                styles.feedbackBanner,
                feedbackMsg.type === 'success'
                  ? styles.feedbackSuccess
                  : styles.feedbackError,
              ]}
            >
              <Ionicons
                name={
                  feedbackMsg.type === 'success'
                    ? 'checkmark-circle'
                    : 'alert-circle'
                }
                size={16}
                color={
                  feedbackMsg.type === 'success'
                    ? colors.accentGreen
                    : colors.danger
                }
              />
              <Text
                style={[
                  styles.feedbackText,
                  feedbackMsg.type === 'success'
                    ? { color: colors.accentGreen }
                    : { color: colors.danger },
                ]}
              >
                {feedbackMsg.text}
              </Text>
            </View>
          )}

          {/* Two-Pane Body */}
          <View style={styles.body}>
            {/* Left Column: Environment List */}
            <View style={styles.leftPane}>
              <View style={styles.leftPaneHeader}>
                <Text style={styles.paneLabel}>ENVIRONMENTS</Text>
                <TouchableOpacity
                  style={styles.addEnvBtn}
                  onPress={handleCreateNewEnvironment}
                >
                  <Ionicons name="add" size={14} color={colors.primary} />
                  <Text style={styles.addEnvBtnText}>New</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.envListScroll}>
                {environments.map((env) => {
                  const isSelected = env.id === selectedEnvId;
                  const isActive = env.id === activeEnvironmentId;
                  const varCount = Object.keys(env.variables).length;

                  return (
                    <TouchableOpacity
                      key={env.id}
                      style={[
                        styles.envItem,
                        isSelected && styles.envItemActive,
                      ]}
                      onPress={() => handleSelectEnvironmentTab(env.id)}
                      activeOpacity={0.7}
                    >
                      <View style={[styles.envDot, { backgroundColor: env.color }]} />
                      <View style={styles.envItemInfo}>
                        <View style={styles.envItemTopRow}>
                          <Text
                            style={[
                              styles.envItemName,
                              isSelected && { color: colors.textPrimary, fontWeight: '700' },
                            ]}
                            numberOfLines={1}
                          >
                            {env.name}
                          </Text>
                          {isActive && (
                            <View
                              style={[
                                styles.activeBadge,
                                { backgroundColor: `${env.color}22`, borderColor: env.color },
                              ]}
                            >
                              <Text style={[styles.activeBadgeText, { color: env.color }]}>
                                ACTIVE
                              </Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.envItemMeta}>
                          {varCount} variable{varCount === 1 ? '' : 's'}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <View style={styles.leftPaneFooter}>
                <TouchableOpacity
                  style={styles.resetBtn}
                  onPress={onResetDefaults}
                >
                  <Ionicons name="refresh-outline" size={13} color={colors.textMuted} />
                  <Text style={styles.resetBtnText}>Reset Defaults</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Right Column: Active Tab Content */}
            {activeTab === 'convert' ? (
              <View style={styles.rightPane}>
                <EnvironmentPortabilityPanel
                  mode="convert"
                  selectedEnv={selectedEnv || null}
                  environments={environments}
                  onFeedback={showFeedback}
                  onEnvironmentsUpdated={handlePortabilityUpdated}
                />
              </View>
            ) : activeTab === 'import' ? (
              <View style={styles.rightPane}>
                <EnvironmentPortabilityPanel
                  mode="import"
                  selectedEnv={selectedEnv || null}
                  environments={environments}
                  onFeedback={showFeedback}
                  onEnvironmentsUpdated={handlePortabilityUpdated}
                  onSwitchToEncryptedDecrypt={(raw) => {
                    setPrefillEncryptedInput(raw);
                    setShareSubTab('receive');
                    setActiveTab('share');
                  }}
                />
              </View>
            ) : activeTab === 'share' ? (
              <View style={styles.rightPane}>
                <EnvironmentTeamSharePanel
                  key={`${shareSubTab}-${prefillEncryptedInput.length}`}
                  selectedEnv={selectedEnv || null}
                  environments={environments}
                  initialSubTab={shareSubTab}
                  prefillEncryptedInput={prefillEncryptedInput}
                  onFeedback={showFeedback}
                  onEnvironmentsUpdated={handlePortabilityUpdated}
                />
              </View>
            ) : (
            <ScrollView style={styles.rightPane} contentContainerStyle={styles.rightPaneContent}>
              {/* Form Controls */}
              <View style={styles.formRow}>
                <View style={styles.formColLarge}>
                  <Text style={styles.inputLabel}>ENVIRONMENT NAME</Text>
                  <TextInput
                    style={styles.textInput}
                    value={name}
                    onChangeText={setName}
                    placeholder="e.g. Staging, Cloud EKS, Local"
                    placeholderTextColor={colors.textMuted}
                  />
                </View>

                <View style={styles.formColSmall}>
                  <Text style={styles.inputLabel}>ACCENT COLOR</Text>
                  <View style={styles.colorPaletteRow}>
                    {COLOR_PALETTE.map((c) => (
                      <TouchableOpacity
                        key={c}
                        style={[
                          styles.colorSwatch,
                          { backgroundColor: c },
                          color === c && styles.colorSwatchActive,
                        ]}
                        onPress={() => setColor(c)}
                      />
                    ))}
                  </View>
                </View>
              </View>

              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>DESCRIPTION / PURPOSE</Text>
                <TextInput
                  style={styles.textInput}
                  value={description}
                  onChangeText={setDescription}
                  placeholder="e.g. Pre-production testing environment with QA namespace"
                  placeholderTextColor={colors.textMuted}
                />
              </View>

              {/* Set Active / Status Bar */}
              <View style={styles.activeStatusBar}>
                <View style={styles.activeStatusInfo}>
                  <Ionicons
                    name={isSelectedActive ? 'checkmark-circle' : 'radio-button-off'}
                    size={18}
                    color={isSelectedActive ? color : colors.textMuted}
                  />
                  <Text style={styles.activeStatusText}>
                    {isSelectedActive
                      ? 'This is the active app-wide environment'
                      : 'Not currently active'}
                  </Text>
                </View>

                {!isSelectedActive && (
                  <TouchableOpacity
                    style={[styles.setActiveBtn, { borderColor: color }]}
                    onPress={() => onSelectActive(selectedEnvId)}
                  >
                    <Ionicons name="radio-button-on" size={14} color={color} />
                    <Text style={[styles.setActiveBtnText, { color }]}>
                      Set as Active
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Variables Section */}
              <View style={styles.variablesSection}>
                <View style={styles.varsHeaderRow}>
                  <View>
                    <Text style={styles.sectionTitle}>TEMPLATE PARAMETER VARIABLES</Text>
                    <Text style={styles.sectionSubtitle}>
                      Automatically populates matching {'{{KEY}}'} placeholders in recipes and commands
                    </Text>
                  </View>

                  <View style={styles.varsHeaderActions}>
                    <TouchableOpacity
                      style={styles.utilityBtn}
                      onPress={() => setShowImportBox(!showImportBox)}
                    >
                      <Ionicons name="download-outline" size={14} color={colors.primary} />
                      <Text style={styles.utilityBtnText}>Import .env</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.utilityBtn}
                      onPress={handleExportEnv}
                    >
                      <Ionicons name="copy-outline" size={14} color={colors.accentGreen} />
                      <Text style={[styles.utilityBtnText, { color: colors.accentGreen }]}>
                        Export .env
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.addVarBtn}
                      onPress={handleAddVariable}
                    >
                      <Ionicons name="add" size={16} color={colors.textInverse} />
                      <Text style={styles.addVarBtnText}>Add Variable</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Import Box */}
                {showImportBox && (
                  <View style={styles.importBox}>
                    <Text style={styles.importBoxTitle}>
                      Paste .env formatted lines or JSON object:
                    </Text>
                    <TextInput
                      style={styles.importTextArea}
                      multiline
                      numberOfLines={4}
                      value={importText}
                      onChangeText={setImportText}
                      placeholder={`PORT=8080\nHOST=staging.internal\nNAMESPACE=staging`}
                      placeholderTextColor={colors.textMuted}
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                    <View style={styles.importBoxActions}>
                      <TouchableOpacity
                        style={styles.importCancelBtn}
                        onPress={() => setShowImportBox(false)}
                      >
                        <Text style={styles.importCancelText}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.importApplyBtn}
                        onPress={handleApplyImport}
                      >
                        <Ionicons name="checkmark" size={14} color={colors.textInverse} />
                        <Text style={styles.importApplyText}>Parse & Merge</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                {/* Table Header */}
                <View style={styles.tableHeader}>
                  <Text style={[styles.thText, { flex: 2 }]}>VARIABLE KEY</Text>
                  <Text style={[styles.thText, { flex: 3 }]}>VALUE</Text>
                  <View style={{ width: 40 }} />
                </View>

                {/* Table Rows */}
                {variableEntries.length === 0 ? (
                  <View style={styles.emptyVars}>
                    <Text style={styles.emptyVarsText}>
                      No variables defined for this environment. Click "Add Variable" or "Import .env" to start.
                    </Text>
                  </View>
                ) : (
                  variableEntries.map((entry, idx) => (
                    <View key={idx} style={styles.tableRow}>
                      <View style={{ flex: 2, marginRight: 8 }}>
                        <TextInput
                          style={styles.keyInput}
                          value={entry.key}
                          onChangeText={(txt) => handleUpdateVariableKey(idx, txt)}
                          placeholder="e.g. PORT"
                          placeholderTextColor={colors.textMuted}
                          autoCapitalize="characters"
                          autoCorrect={false}
                        />
                      </View>
                      <View style={{ flex: 3, marginRight: 8 }}>
                        <TextInput
                          style={styles.valInput}
                          value={entry.value}
                          onChangeText={(txt) => handleUpdateVariableValue(idx, txt)}
                          placeholder="Value"
                          placeholderTextColor={colors.textMuted}
                          autoCapitalize="none"
                          autoCorrect={false}
                        />
                      </View>
                      <TouchableOpacity
                        style={styles.removeRowBtn}
                        onPress={() => handleRemoveVariable(idx)}
                      >
                        <Ionicons name="trash-outline" size={16} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </View>

              {/* Action Buttons */}
              <View style={styles.rightPaneBottomActions}>
                <View style={styles.mgmtRow}>
                  <TouchableOpacity
                    style={styles.dupBtn}
                    onPress={handleDuplicate}
                  >
                    <Ionicons name="copy-outline" size={14} color={colors.textSecondary} />
                    <Text style={styles.dupBtnText}>Duplicate</Text>
                  </TouchableOpacity>

                  {environments.length > 1 && (
                    <TouchableOpacity
                      style={styles.deleteEnvBtn}
                      onPress={handleDelete}
                    >
                      <Ionicons name="trash-outline" size={14} color={colors.danger} />
                      <Text style={styles.deleteEnvBtnText}>Delete</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={handleSaveCurrent}
                  activeOpacity={0.8}
                >
                  <Ionicons name="save-outline" size={16} color={colors.textInverse} />
                  <Text style={styles.saveBtnText}>Save Environment</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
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
    maxWidth: 860,
    height: '85%',
    maxHeight: 700,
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
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'monospace',
  },
  subtitle: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  closeBtn: {
    padding: 4,
  },
  modeTabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: 'rgba(255, 255, 255, 0.015)',
    paddingHorizontal: 12,
    gap: 4,
  },
  modeTabBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  modeTabBtnActive: {
    borderBottomColor: colors.primary,
    backgroundColor: 'rgba(88, 166, 255, 0.07)',
  },
  modeTabText: {
    fontSize: 12,
    fontFamily: 'monospace',
    color: colors.textMuted,
    fontWeight: '600',
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  feedbackSuccess: {
    backgroundColor: 'rgba(63, 185, 80, 0.12)',
    borderBottomColor: 'rgba(63, 185, 80, 0.3)',
  },
  feedbackError: {
    backgroundColor: 'rgba(248, 81, 73, 0.12)',
    borderBottomColor: 'rgba(248, 81, 73, 0.3)',
  },
  feedbackText: {
    fontSize: 12,
    fontWeight: '600',
    fontFamily: 'monospace',
  },
  body: {
    flex: 1,
    flexDirection: 'row',
  },
  leftPane: {
    width: 240,
    borderRightWidth: 1,
    borderRightColor: colors.border,
    backgroundColor: 'rgba(0, 0, 0, 0.15)',
    display: 'flex',
    flexDirection: 'column',
  },
  leftPaneHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  paneLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    fontFamily: 'monospace',
    letterSpacing: 0.8,
  },
  addEnvBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: 'rgba(88, 166, 255, 0.1)',
  },
  addEnvBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.primary,
    fontFamily: 'monospace',
  },
  envListScroll: {
    flex: 1,
    padding: 8,
  },
  envItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 8,
    marginBottom: 4,
  },
  envItemActive: {
    backgroundColor: 'rgba(88, 166, 255, 0.14)',
  },
  envDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  envItemInfo: {
    flex: 1,
  },
  envItemTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  envItemName: {
    fontSize: 13,
    color: colors.textSecondary,
    flex: 1,
  },
  activeBadge: {
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    marginLeft: 6,
  },
  activeBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  envItemMeta: {
    fontSize: 11,
    color: colors.textMuted,
    fontFamily: 'monospace',
    marginTop: 2,
  },
  leftPaneFooter: {
    padding: 8,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  resetBtnText: {
    fontSize: 11,
    color: colors.textMuted,
    fontFamily: 'monospace',
  },
  rightPane: {
    flex: 1,
  },
  rightPaneContent: {
    padding: 18,
  },
  formRow: {
    flexDirection: 'row',
    gap: 14,
    marginBottom: 12,
  },
  formColLarge: {
    flex: 1,
  },
  formColSmall: {
    width: 200,
  },
  formGroup: {
    marginBottom: 14,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textMuted,
    fontFamily: 'monospace',
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  textInput: {
    backgroundColor: colors.background,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: colors.textPrimary,
  },
  colorPaletteRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    height: 38,
  },
  colorSwatch: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorSwatchActive: {
    borderColor: '#ffffff',
    transform: [{ scale: 1.15 }],
  },
  activeStatusBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.borderLight,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 18,
  },
  activeStatusInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  activeStatusText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontFamily: 'monospace',
  },
  setActiveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
  },
  setActiveBtnText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  variablesSection: {
    marginBottom: 20,
  },
  varsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
    flexWrap: 'wrap',
    gap: 8,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textPrimary,
    fontFamily: 'monospace',
    letterSpacing: 0.5,
  },
  sectionSubtitle: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  varsHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  utilityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  utilityBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.primary,
    fontFamily: 'monospace',
  },
  addVarBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    backgroundColor: colors.primary,
  },
  addVarBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textInverse,
    fontFamily: 'monospace',
  },
  importBox: {
    backgroundColor: colors.codeBg,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    marginBottom: 12,
  },
  importBoxTitle: {
    fontSize: 11,
    color: colors.textSecondary,
    fontFamily: 'monospace',
    marginBottom: 6,
  },
  importTextArea: {
    backgroundColor: colors.background,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: 8,
    color: colors.textPrimary,
    fontFamily: 'monospace',
    fontSize: 12,
    minHeight: 80,
  },
  importBoxActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 8,
  },
  importCancelBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  importCancelText: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  importApplyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.accentGreen,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 6,
  },
  importApplyText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textInverse,
    fontFamily: 'monospace',
  },
  tableHeader: {
    flexDirection: 'row',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
    marginBottom: 6,
  },
  thText: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    fontFamily: 'monospace',
    letterSpacing: 0.5,
  },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  keyInput: {
    backgroundColor: colors.codeBg,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    color: colors.accentYellow,
    fontFamily: 'monospace',
    fontWeight: '600',
  },
  valInput: {
    backgroundColor: colors.codeBg,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    color: colors.textPrimary,
    fontFamily: 'monospace',
  },
  removeRowBtn: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyVars: {
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  emptyVarsText: {
    fontSize: 12,
    color: colors.textMuted,
    textAlign: 'center',
  },
  rightPaneBottomActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  mgmtRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dupBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  dupBtnText: {
    fontSize: 12,
    color: colors.textSecondary,
    fontFamily: 'monospace',
  },
  deleteEnvBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: 'rgba(248, 81, 73, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(248, 81, 73, 0.25)',
  },
  deleteEnvBtnText: {
    fontSize: 12,
    color: colors.danger,
    fontFamily: 'monospace',
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 6,
  },
  saveBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textInverse,
    fontFamily: 'monospace',
  },
});
