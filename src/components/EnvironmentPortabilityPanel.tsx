import React, { useMemo, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { type AppEnvironment } from '../types/environment';
import {
  buildEnvironmentFilename,
  convertEnvironmentFormat,
  ENV_FORMAT_LIST,
  ENV_FORMAT_SPECS,
  type EnvFormatId,
  formatEnvironment,
  formatEnvironmentsBundleJson,
  isLikelySensitiveKey,
  parseEnvironmentContent,
  type RedactionMode,
} from '../utils/environmentFormats';
import { isEncryptedEnvInput } from '../utils/environmentCrypto';
import { downloadTextFile, pickEnvironmentTextFile } from '../utils/environmentShare';
import { copyToClipboard } from '../utils/clipboard';
import { importEnvironmentProfiles } from '../storage/environmentStorage';

interface EnvironmentPortabilityPanelProps {
  mode: 'convert' | 'import';
  selectedEnv: AppEnvironment | null;
  environments: AppEnvironment[];
  onFeedback: (msg: { text: string; type: 'success' | 'error' }) => void;
  onEnvironmentsUpdated: (environments: AppEnvironment[], focusEnvId?: string) => void;
  onSwitchToEncryptedDecrypt?: (prefillInput: string) => void;
}

const IMPORT_COLOR_PRESETS = ['#3fb950', '#58a6ff', '#d29922', '#f85149', '#bc8cff', '#39c5bb'];

export const EnvironmentPortabilityPanel: React.FC<EnvironmentPortabilityPanelProps> = ({
  mode,
  selectedEnv,
  environments,
  onFeedback,
  onEnvironmentsUpdated,
  onSwitchToEncryptedDecrypt,
}) => {
  // Convert & Export state
  const [exportSource, setExportSource] = useState<'selected' | 'all-bundle' | 'custom'>('selected');
  const [targetFormat, setTargetFormat] = useState<EnvFormatId>('dotenv');
  const [customSourceFormat, setCustomSourceFormat] = useState<EnvFormatId | 'auto'>('auto');
  const [customInputText, setCustomInputText] = useState('');
  const [customFilename, setCustomFilename] = useState<string | undefined>(undefined);
  const [redactionMode, setRedactionMode] = useState<RedactionMode>('none');
  const [includeHeader, setIncludeHeader] = useState(true);
  const [sortKeys, setSortKeys] = useState(false);
  const [excludedKeysByEnv, setExcludedKeysByEnv] = useState<Record<string, string[]>>({});
  const [copiedOutput, setCopiedOutput] = useState(false);

  // Import state
  const [importText, setImportText] = useState('');
  const [importFilename, setImportFilename] = useState<string | undefined>(undefined);
  const [importFormat, setImportFormat] = useState<EnvFormatId | 'auto'>('auto');
  const [importTargetMode, setImportTargetMode] = useState<'create' | 'merge-target'>('merge-target');
  const [newEnvNameOverride, setNewEnvNameOverride] = useState<string | null>(null);
  const [newEnvColor, setNewEnvColor] = useState('#58a6ff');
  const [isImporting, setIsImporting] = useState(false);

  const currentEnvId = selectedEnv?.id || '';
  const excludedKeys = useMemo(
    () => new Set(excludedKeysByEnv[currentEnvId] || []),
    [excludedKeysByEnv, currentEnvId]
  );

  const currentEnvKeys = useMemo(
    () => (selectedEnv ? Object.keys(selectedEnv.variables || {}) : []),
    [selectedEnv]
  );

  const selectedKeysList = useMemo(
    () => currentEnvKeys.filter((k) => !excludedKeys.has(k)),
    [currentEnvKeys, excludedKeys]
  );

  // Compute live converted/exported text
  const exportPreview = useMemo(() => {
    if (exportSource === 'all-bundle') {
      return {
        success: true,
        output: formatEnvironmentsBundleJson(environments),
        filename: 'devvault-environments.bundle.json',
        mimeType: 'application/json;charset=utf-8',
        varCount: environments.reduce((acc, e) => acc + Object.keys(e.variables).length, 0),
        detectedSource: 'devvault-json' as EnvFormatId,
        error: undefined as string | undefined,
      };
    }

    if (exportSource === 'custom') {
      if (!customInputText.trim()) {
        return {
          success: false,
          output: '',
          filename: buildEnvironmentFilename('converted', targetFormat, {
            redacted: redactionMode !== 'none',
          }),
          mimeType: ENV_FORMAT_SPECS[targetFormat].mimeType,
          varCount: 0,
          detectedSource: 'dotenv' as EnvFormatId,
          error: undefined as string | undefined,
        };
      }
      const res = convertEnvironmentFormat(customInputText, targetFormat, customSourceFormat, {
        filename: customFilename,
        includeHeader,
        redactionMode,
        sortKeys,
        name: 'Converted Environment',
      });
      return {
        success: res.success,
        output: res.output,
        filename: buildEnvironmentFilename('converted', targetFormat, {
          redacted: redactionMode !== 'none',
        }),
        mimeType: ENV_FORMAT_SPECS[targetFormat].mimeType,
        varCount: res.variableCount,
        detectedSource: res.sourceFormat,
        error: res.error,
      };
    }

    if (!selectedEnv) {
      return {
        success: false,
        output: '',
        filename: 'environment.env',
        mimeType: 'text/plain;charset=utf-8',
        varCount: 0,
        detectedSource: 'dotenv' as EnvFormatId,
        error: 'Select an environment from the left panel.',
      };
    }

    const formatted = formatEnvironment(selectedEnv, targetFormat, {
      includeHeader,
      redactionMode,
      sortKeys,
      selectedKeys: selectedKeysList,
    });
    return {
      success: true,
      output: formatted,
      filename: buildEnvironmentFilename(selectedEnv.name, targetFormat, {
        redacted: redactionMode !== 'none',
      }),
      mimeType: ENV_FORMAT_SPECS[targetFormat].mimeType,
      varCount: selectedKeysList.length,
      detectedSource: 'devvault-json' as EnvFormatId,
      error: undefined as string | undefined,
    };
  }, [
    exportSource,
    environments,
    customInputText,
    customSourceFormat,
    customFilename,
    targetFormat,
    includeHeader,
    redactionMode,
    sortKeys,
    selectedEnv,
    selectedKeysList,
  ]);

  // Live import parsing
  const importIsEncrypted = useMemo(() => isEncryptedEnvInput(importText), [importText]);

  const parsedImport = useMemo(() => {
    if (!importText.trim() || importIsEncrypted) return null;
    return parseEnvironmentContent(importText, importFormat, {
      filename: importFilename,
    });
  }, [importText, importFormat, importFilename, importIsEncrypted]);

  const defaultNewEnvName = useMemo(() => {
    if (parsedImport?.success) {
      const firstName = parsedImport.environments[0]?.name;
      if (firstName) return firstName;
      if (importFilename) {
        return importFilename
          .replace(/\.(devvault-env\.json|env|json|yaml|yml|toml|sh|ps1|txt)$/i, '')
          .replace(/[-_]+/g, ' ')
          .trim();
      }
    }
    return '';
  }, [parsedImport, importFilename]);

  const effectiveNewEnvName = newEnvNameOverride ?? defaultNewEnvName;
  const effectiveImportTargetMode =
    parsedImport && parsedImport.environments.length > 1 ? 'create' : importTargetMode;

  const handleLoadFileForConvert = async () => {
    try {
      const picked = await pickEnvironmentTextFile();
      if (!picked) return;
      setExportSource('custom');
      setCustomFilename(picked.filename);
      setCustomInputText(picked.content);
      setCustomSourceFormat('auto');
      onFeedback({ text: `Loaded "${picked.filename}" for conversion`, type: 'success' });
    } catch (err: any) {
      onFeedback({ text: err?.message || 'Unable to open file', type: 'error' });
    }
  };

  const handleCopyOutput = async () => {
    if (!exportPreview.output) return;
    const ok = await copyToClipboard(exportPreview.output);
    if (ok) {
      setCopiedOutput(true);
      onFeedback({ text: `Copied ${exportPreview.filename} to clipboard!`, type: 'success' });
      setTimeout(() => setCopiedOutput(false), 2000);
    }
  };

  const handleDownloadOutput = () => {
    if (!exportPreview.output) return;
    try {
      downloadTextFile(exportPreview.output, exportPreview.filename, exportPreview.mimeType);
      onFeedback({ text: `Downloaded ${exportPreview.filename}`, type: 'success' });
    } catch (err: any) {
      onFeedback({ text: err?.message || 'Download unavailable on this platform', type: 'error' });
    }
  };

  const handleToggleKey = (key: string) => {
    setExcludedKeysByEnv((prev) => {
      const next = new Set(prev[currentEnvId] || []);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return { ...prev, [currentEnvId]: Array.from(next) };
    });
  };

  const handleSelectNonSensitiveOnly = () => {
    const sensitive = currentEnvKeys.filter((k) => isLikelySensitiveKey(k));
    setExcludedKeysByEnv((prev) => ({ ...prev, [currentEnvId]: sensitive }));
  };

  const handleLoadImportFile = async () => {
    try {
      const picked = await pickEnvironmentTextFile();
      if (!picked) return;
      setImportFilename(picked.filename);
      setImportText(picked.content);
      setImportFormat('auto');
      setNewEnvNameOverride(null);
      onFeedback({ text: `Loaded "${picked.filename}"`, type: 'success' });
    } catch (err: any) {
      onFeedback({ text: err?.message || 'Unable to read file', type: 'error' });
    }
  };

  const handleConfirmImport = async () => {
    if (!parsedImport || !parsedImport.success) {
      onFeedback({
        text: parsedImport?.error || 'Paste or load a valid environment file first.',
        type: 'error',
      });
      return;
    }

    setIsImporting(true);
    try {
      const useMerge = effectiveImportTargetMode === 'merge-target' && Boolean(selectedEnv?.id);
      const res = await importEnvironmentProfiles(parsedImport.environments, {
        mode: useMerge ? 'merge-target' : 'create',
        targetEnvId: useMerge ? selectedEnv?.id : undefined,
        overrideName: !useMerge ? effectiveNewEnvName.trim() || undefined : undefined,
        overrideColor: !useMerge ? newEnvColor : undefined,
      });

      onEnvironmentsUpdated(res.environments, res.importedIds[0]);
      onFeedback({
        text: useMerge
          ? `Merged ${res.addedVarCount} variable(s) into "${selectedEnv?.name}"!`
          : `Imported ${res.importedIds.length} environment(s) (${res.addedVarCount} variables)!`,
        type: 'success',
      });
      setImportText('');
      setImportFilename(undefined);
      setNewEnvNameOverride(null);
    } catch (err: any) {
      onFeedback({ text: err?.message || 'Failed to import environment', type: 'error' });
    } finally {
      setIsImporting(false);
    }
  };

  if (mode === 'convert') {
    const sensitiveCount = currentEnvKeys.filter((k) => isLikelySensitiveKey(k)).length;

    return (
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        {/* Source Selector */}
        <View style={styles.card}>
          <Text style={styles.cardHeading}>1. SOURCE ENVIRONMENT</Text>
          <View style={styles.pillRow}>
            <TouchableOpacity
              style={[styles.pill, exportSource === 'selected' && styles.pillActive]}
              onPress={() => setExportSource('selected')}
            >
              <Ionicons
                name="layers-outline"
                size={13}
                color={exportSource === 'selected' ? colors.primary : colors.textSecondary}
              />
              <Text style={[styles.pillText, exportSource === 'selected' && styles.pillTextActive]}>
                {selectedEnv ? `Selected: ${selectedEnv.name}` : 'Selected Env'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.pill, exportSource === 'custom' && styles.pillActive]}
              onPress={() => setExportSource('custom')}
            >
              <Ionicons
                name="swap-horizontal-outline"
                size={13}
                color={exportSource === 'custom' ? colors.primary : colors.textSecondary}
              />
              <Text style={[styles.pillText, exportSource === 'custom' && styles.pillTextActive]}>
                Paste / File Converter
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.pill, exportSource === 'all-bundle' && styles.pillActive]}
              onPress={() => setExportSource('all-bundle')}
            >
              <Ionicons
                name="albums-outline"
                size={13}
                color={exportSource === 'all-bundle' ? colors.primary : colors.textSecondary}
              />
              <Text style={[styles.pillText, exportSource === 'all-bundle' && styles.pillTextActive]}>
                All Profiles Bundle ({environments.length})
              </Text>
            </TouchableOpacity>
          </View>

          {exportSource === 'custom' && (
            <View style={styles.customConverterBox}>
              <View style={styles.rowBetween}>
                <Text style={styles.subLabel}>
                  SOURCE INPUT {customFilename ? `(${customFilename})` : ''}
                </Text>
                {Platform.OS === 'web' && (
                  <TouchableOpacity style={styles.smallActionBtn} onPress={handleLoadFileForConvert}>
                    <Ionicons name="folder-open-outline" size={13} color={colors.primary} />
                    <Text style={styles.smallActionText}>Load File</Text>
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                <View style={styles.miniPillRow}>
                  {(['auto', ...ENV_FORMAT_LIST.map((f) => f.id)] as const).map((fmt) => (
                    <TouchableOpacity
                      key={fmt}
                      style={[styles.miniPill, customSourceFormat === fmt && styles.miniPillActive]}
                      onPress={() => setCustomSourceFormat(fmt)}
                    >
                      <Text
                        style={[
                          styles.miniPillText,
                          customSourceFormat === fmt && styles.miniPillTextActive,
                        ]}
                      >
                        {fmt === 'auto' ? 'Auto-Detect' : ENV_FORMAT_SPECS[fmt].shortLabel}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              <TextInput
                style={styles.textAreaSmall}
                multiline
                value={customInputText}
                onChangeText={setCustomInputText}
                placeholder={'Paste .env, JSON, YAML, TOML, Shell export, or PowerShell here to convert...'}
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {customInputText.trim().length > 0 && exportPreview.success && (
                <Text style={styles.detectedHint}>
                  Detected source: {ENV_FORMAT_SPECS[exportPreview.detectedSource].label} ({exportPreview.varCount} variables)
                </Text>
              )}
              {customInputText.trim().length > 0 && exportPreview.error && (
                <Text style={styles.errorHint}>{exportPreview.error}</Text>
              )}
            </View>
          )}
        </View>

        {/* Target Format & Options */}
        {exportSource !== 'all-bundle' && (
          <View style={styles.card}>
            <Text style={styles.cardHeading}>2. TARGET FORMAT & REDACTION</Text>
            <View style={styles.formatGrid}>
              {ENV_FORMAT_LIST.map((spec) => {
                const active = targetFormat === spec.id;
                return (
                  <TouchableOpacity
                    key={spec.id}
                    style={[styles.formatPill, active && styles.formatPillActive]}
                    onPress={() => setTargetFormat(spec.id)}
                  >
                    <Text style={[styles.formatPillTitle, active && styles.formatPillTitleActive]}>
                      {spec.shortLabel}
                    </Text>
                    <Text style={styles.formatPillExt}>.{spec.extension}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.formatDesc}>{ENV_FORMAT_SPECS[targetFormat].description}</Text>

            {/* Redaction Mode */}
            <Text style={[styles.subLabel, { marginTop: 10 }]}>VALUE MODE</Text>
            <View style={styles.pillRow}>
              {[
                { id: 'none' as const, label: 'Include Values' },
                { id: 'empty' as const, label: 'Example Template (Empty)' },
                { id: 'placeholder' as const, label: 'Placeholders ({{KEY}})' },
              ].map((opt) => (
                <TouchableOpacity
                  key={opt.id}
                  style={[styles.pill, redactionMode === opt.id && styles.pillActive]}
                  onPress={() => setRedactionMode(opt.id)}
                >
                  <Text style={[styles.pillText, redactionMode === opt.id && styles.pillTextActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Switches */}
            <View style={styles.switchesRow}>
              <View style={styles.switchItem}>
                <Text style={styles.switchLabel}>Header Comments</Text>
                <Switch
                  value={includeHeader}
                  onValueChange={setIncludeHeader}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={colors.textInverse}
                />
              </View>
              <View style={styles.switchItem}>
                <Text style={styles.switchLabel}>Sort A–Z</Text>
                <Switch
                  value={sortKeys}
                  onValueChange={setSortKeys}
                  trackColor={{ false: colors.border, true: colors.primary }}
                  thumbColor={colors.textInverse}
                />
              </View>
            </View>

            {/* Variable Selection Chips */}
            {exportSource === 'selected' && currentEnvKeys.length > 0 && (
              <View style={styles.varFilterBox}>
                <View style={styles.rowBetween}>
                  <Text style={styles.subLabel}>
                    VARIABLES ({selectedKeysList.length}/{currentEnvKeys.length} SELECTED)
                  </Text>
                  <View style={styles.miniActionRow}>
                    <TouchableOpacity
                      style={styles.linkBtn}
                      onPress={() =>
                        setExcludedKeysByEnv((prev) => ({ ...prev, [currentEnvId]: [] }))
                      }
                    >
                      <Text style={styles.linkBtnText}>All</Text>
                    </TouchableOpacity>
                    {sensitiveCount > 0 && (
                      <TouchableOpacity
                        style={styles.linkBtn}
                        onPress={handleSelectNonSensitiveOnly}
                      >
                        <Text style={[styles.linkBtnText, { color: colors.accentYellow }]}>
                          Exclude {sensitiveCount} Sensitive
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <View style={styles.keyChipsWrap}>
                  {currentEnvKeys.map((k) => {
                    const included = !excludedKeys.has(k);
                    const sensitive = isLikelySensitiveKey(k);
                    return (
                      <TouchableOpacity
                        key={k}
                        style={[
                          styles.keyChip,
                          included ? styles.keyChipActive : styles.keyChipInactive,
                          sensitive && included && styles.keyChipSensitive,
                        ]}
                        onPress={() => handleToggleKey(k)}
                      >
                        {sensitive && (
                          <Ionicons
                            name="key-outline"
                            size={11}
                            color={included ? colors.accentYellow : colors.textMuted}
                          />
                        )}
                        <Text
                          style={[
                            styles.keyChipText,
                            !included && { color: colors.textMuted, textDecorationLine: 'line-through' },
                          ]}
                        >
                          {k}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}
          </View>
        )}

        {/* Output Preview & Download */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardHeading}>3. EXPORT PREVIEW ({exportPreview.filename})</Text>
            <Text style={styles.varCountBadge}>{exportPreview.varCount} vars</Text>
          </View>
          <TextInput
            style={styles.outputPreview}
            multiline
            editable={false}
            value={exportPreview.output}
            placeholder="Formatted environment output will appear here..."
            placeholderTextColor={colors.textMuted}
          />
          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.primaryBtn, !exportPreview.output && styles.btnDisabled]}
              disabled={!exportPreview.output}
              onPress={handleCopyOutput}
            >
              <Ionicons
                name={copiedOutput ? 'checkmark' : 'copy-outline'}
                size={15}
                color={colors.textInverse}
              />
              <Text style={styles.primaryBtnText}>
                {copiedOutput ? 'Copied!' : 'Copy Output'}
              </Text>
            </TouchableOpacity>

            {Platform.OS === 'web' && (
              <TouchableOpacity
                style={[styles.secondaryBtn, !exportPreview.output && styles.btnDisabled]}
                disabled={!exportPreview.output}
                onPress={handleDownloadOutput}
              >
                <Ionicons name="download-outline" size={15} color={colors.accentGreen} />
                <Text style={[styles.secondaryBtnText, { color: colors.accentGreen }]}>
                  Download {exportPreview.filename}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </ScrollView>
    );
  }

  // IMPORT MODE
  const existingVars = selectedEnv?.variables || {};
  const parsedEntries = parsedImport?.success ? Object.entries(parsedImport.variables) : [];

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <View style={styles.rowBetween}>
          <Text style={styles.cardHeading}>1. LOAD ENVIRONMENT FILE OR PASTE CONTENT</Text>
          {Platform.OS === 'web' && (
            <TouchableOpacity style={styles.smallActionBtn} onPress={handleLoadImportFile}>
              <Ionicons name="folder-open-outline" size={14} color={colors.primary} />
              <Text style={styles.smallActionText}>Choose File</Text>
            </TouchableOpacity>
          )}
        </View>

        {importFilename && (
          <View style={styles.fileBadgeRow}>
            <Ionicons name="document-text-outline" size={13} color={colors.accentCyan} />
            <Text style={styles.fileBadgeText}>Loaded file: {importFilename}</Text>
            <TouchableOpacity
              onPress={() => {
                setImportFilename(undefined);
                setImportText('');
              }}
            >
              <Ionicons name="close-circle" size={14} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
          <View style={styles.miniPillRow}>
            {(['auto', ...ENV_FORMAT_LIST.map((f) => f.id)] as const).map((fmt) => (
              <TouchableOpacity
                key={fmt}
                style={[styles.miniPill, importFormat === fmt && styles.miniPillActive]}
                onPress={() => setImportFormat(fmt)}
              >
                <Text
                  style={[
                    styles.miniPillText,
                    importFormat === fmt && styles.miniPillTextActive,
                  ]}
                >
                  {fmt === 'auto' ? 'Auto-Detect' : ENV_FORMAT_SPECS[fmt].shortLabel}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>

        <TextInput
          style={styles.textAreaMedium}
          multiline
          value={importText}
          onChangeText={setImportText}
          placeholder={
            'Paste .env, Shell export, JSON, YAML, TOML, PowerShell, or DevVault profile...\nExample:\nPORT=8080\nHOST=staging.internal\nAPI_URL=https://staging-api.internal'
          }
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
        />

        {importIsEncrypted && (
          <View style={styles.encryptedNoticeBox}>
            <Ionicons name="lock-closed" size={16} color={colors.accentPurple} />
            <View style={{ flex: 1 }}>
              <Text style={styles.encryptedNoticeTitle}>Encrypted Team Share Detected</Text>
              <Text style={styles.encryptedNoticeDesc}>
                This looks like an AES-256-GCM encrypted DevVault share bundle. Open it in Team Share to decrypt with your team passphrase.
              </Text>
            </View>
            {onSwitchToEncryptedDecrypt && (
              <TouchableOpacity
                style={styles.encryptedSwitchBtn}
                onPress={() => onSwitchToEncryptedDecrypt(importText)}
              >
                <Text style={styles.encryptedSwitchBtnText}>Decrypt</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {parsedImport && !parsedImport.success && (
          <Text style={styles.errorHint}>{parsedImport.error}</Text>
        )}
      </View>

      {parsedImport?.success && (
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardHeading}>2. IMPORT PREVIEW & DESTINATION</Text>
            <View style={styles.detectedBadge}>
              <Text style={styles.detectedBadgeText}>
                {ENV_FORMAT_SPECS[parsedImport.detectedFormat].shortLabel} •{' '}
                {parsedImport.environments.length} env(s) • {parsedEntries.length} vars
              </Text>
            </View>
          </View>

          {parsedImport.warnings.length > 0 && (
            <View style={styles.warningBox}>
              <Ionicons name="warning-outline" size={14} color={colors.accentYellow} />
              <Text style={styles.warningText}>{parsedImport.warnings[0]}</Text>
            </View>
          )}

          {/* Destination Mode */}
          <View style={styles.pillRow}>
            {parsedImport.environments.length === 1 && selectedEnv && (
              <TouchableOpacity
                style={[styles.pill, effectiveImportTargetMode === 'merge-target' && styles.pillActive]}
                onPress={() => setImportTargetMode('merge-target')}
              >
                <Ionicons
                  name="git-merge-outline"
                  size={13}
                  color={effectiveImportTargetMode === 'merge-target' ? colors.primary : colors.textSecondary}
                />
                <Text
                  style={[
                    styles.pillText,
                    effectiveImportTargetMode === 'merge-target' && styles.pillTextActive,
                  ]}
                >
                  {`Merge into "${selectedEnv.name}"`}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.pill, effectiveImportTargetMode === 'create' && styles.pillActive]}
              onPress={() => setImportTargetMode('create')}
            >
              <Ionicons
                name="add-circle-outline"
                size={13}
                color={effectiveImportTargetMode === 'create' ? colors.primary : colors.textSecondary}
              />
              <Text style={[styles.pillText, effectiveImportTargetMode === 'create' && styles.pillTextActive]}>
                Create New Environment{parsedImport.environments.length > 1 ? 's' : ''}
              </Text>
            </TouchableOpacity>
          </View>

          {effectiveImportTargetMode === 'create' && parsedImport.environments.length === 1 && (
            <View style={styles.newEnvForm}>
              <View style={{ flex: 1 }}>
                <Text style={styles.subLabel}>NEW ENVIRONMENT NAME</Text>
                <TextInput
                  style={styles.singleInput}
                  value={effectiveNewEnvName}
                  onChangeText={setNewEnvNameOverride}
                  placeholder="e.g. QA Cluster, Production EU"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
              <View>
                <Text style={styles.subLabel}>COLOR</Text>
                <View style={styles.colorRow}>
                  {IMPORT_COLOR_PRESETS.map((c) => (
                    <TouchableOpacity
                      key={c}
                      style={[
                        styles.colorDot,
                        { backgroundColor: c },
                        newEnvColor === c && styles.colorDotActive,
                      ]}
                      onPress={() => setNewEnvColor(c)}
                    />
                  ))}
                </View>
              </View>
            </View>
          )}

          {/* Parsed Variables Table */}
          <View style={styles.previewTable}>
            {parsedEntries.slice(0, 50).map(([k, v]) => {
              const existsInTarget =
                effectiveImportTargetMode === 'merge-target' &&
                Object.prototype.hasOwnProperty.call(existingVars, k);
              const sensitive = isLikelySensitiveKey(k);
              return (
                <View key={k} style={styles.previewRow}>
                  <View style={styles.previewKeyWrap}>
                    {sensitive && (
                      <Ionicons name="key-outline" size={11} color={colors.accentYellow} />
                    )}
                    <Text style={styles.previewKey} numberOfLines={1}>
                      {k}
                    </Text>
                  </View>
                  <Text style={styles.previewVal} numberOfLines={1}>
                    {v === '' ? '<empty>' : v}
                  </Text>
                  {effectiveImportTargetMode === 'merge-target' && (
                    <View
                      style={[
                        styles.statusTag,
                        existsInTarget ? styles.statusTagUpdate : styles.statusTagNew,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusTagText,
                          existsInTarget
                            ? { color: colors.accentYellow }
                            : { color: colors.accentGreen },
                        ]}
                      >
                        {existsInTarget ? 'UPDATE' : 'NEW'}
                      </Text>
                    </View>
                  )}
                </View>
              );
            })}
            {parsedEntries.length > 50 && (
              <Text style={styles.moreVarsText}>
                ...and {parsedEntries.length - 50} more variable(s)
              </Text>
            )}
          </View>

          <TouchableOpacity
            style={[styles.confirmImportBtn, isImporting && styles.btnDisabled]}
            disabled={isImporting}
            onPress={handleConfirmImport}
          >
            <Ionicons name="checkmark-circle-outline" size={16} color={colors.textInverse} />
            <Text style={styles.confirmImportBtnText}>
              {isImporting
                ? 'Importing...'
                : effectiveImportTargetMode === 'merge-target'
                  ? `Merge ${parsedEntries.length} Variables into "${selectedEnv?.name}"`
                  : `Import as New Environment${parsedImport.environments.length > 1 ? 's' : ''}`}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 16, gap: 14 },
  card: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 14,
    gap: 10,
  },
  cardHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    fontFamily: 'monospace',
    letterSpacing: 0.6,
  },
  subLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    fontFamily: 'monospace',
    letterSpacing: 0.5,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  pillActive: {
    borderColor: colors.primary,
    backgroundColor: 'rgba(88, 166, 255, 0.14)',
  },
  pillText: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: colors.textSecondary,
    fontWeight: '600',
  },
  pillTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  miniPillRow: {
    flexDirection: 'row',
    gap: 6,
  },
  miniPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: colors.borderLight,
    backgroundColor: colors.surface,
  },
  miniPillActive: {
    borderColor: colors.primary,
    backgroundColor: 'rgba(88, 166, 255, 0.15)',
  },
  miniPillText: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: colors.textMuted,
  },
  miniPillTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  customConverterBox: {
    gap: 8,
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
  },
  smallActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(88, 166, 255, 0.35)',
    backgroundColor: 'rgba(88, 166, 255, 0.1)',
  },
  smallActionText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.primary,
  },
  formatGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  formatPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    minWidth: 84,
  },
  formatPillActive: {
    borderColor: colors.accentGreen,
    backgroundColor: 'rgba(63, 185, 80, 0.13)',
  },
  formatPillTitle: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.textPrimary,
  },
  formatPillTitleActive: {
    color: colors.accentGreen,
  },
  formatPillExt: {
    fontSize: 10,
    fontFamily: 'monospace',
    color: colors.textMuted,
  },
  formatDesc: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  switchesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 18,
    marginTop: 4,
  },
  switchItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  switchLabel: {
    fontSize: 12,
    fontFamily: 'monospace',
    color: colors.textSecondary,
  },
  varFilterBox: {
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: 8,
  },
  miniActionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  linkBtn: { paddingVertical: 2 },
  linkBtnText: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: colors.primary,
    fontWeight: '700',
  },
  keyChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  keyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 5,
    borderWidth: 1,
  },
  keyChipActive: {
    backgroundColor: 'rgba(88, 166, 255, 0.1)',
    borderColor: 'rgba(88, 166, 255, 0.35)',
  },
  keyChipSensitive: {
    backgroundColor: 'rgba(210, 153, 34, 0.1)',
    borderColor: 'rgba(210, 153, 34, 0.4)',
  },
  keyChipInactive: {
    backgroundColor: colors.surface,
    borderColor: colors.borderLight,
    opacity: 0.65,
  },
  keyChipText: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: colors.textPrimary,
  },
  textAreaSmall: {
    backgroundColor: colors.codeBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 10,
    minHeight: 90,
    maxHeight: 150,
    color: colors.textPrimary,
    fontFamily: 'monospace',
    fontSize: 12,
  },
  textAreaMedium: {
    backgroundColor: colors.codeBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 10,
    minHeight: 130,
    maxHeight: 200,
    color: colors.textPrimary,
    fontFamily: 'monospace',
    fontSize: 12,
  },
  outputPreview: {
    backgroundColor: colors.codeBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 10,
    minHeight: 140,
    maxHeight: 220,
    color: colors.codeText,
    fontFamily: 'monospace',
    fontSize: 12,
  },
  varCountBadge: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: colors.primary,
    fontWeight: '700',
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
  },
  primaryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.textInverse,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(63, 185, 80, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(63, 185, 80, 0.35)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
  },
  secondaryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  btnDisabled: { opacity: 0.45 },
  detectedHint: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: colors.accentGreen,
  },
  errorHint: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: colors.danger,
  },
  fileBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(86, 212, 221, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(86, 212, 221, 0.3)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    alignSelf: 'flex-start',
  },
  fileBadgeText: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: colors.accentCyan,
  },
  encryptedNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(210, 168, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(210, 168, 255, 0.35)',
    padding: 10,
    borderRadius: 8,
  },
  encryptedNoticeTitle: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.accentPurple,
  },
  encryptedNoticeDesc: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  encryptedSwitchBtn: {
    backgroundColor: colors.accentPurple,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  encryptedSwitchBtnText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.textInverse,
  },
  detectedBadge: {
    backgroundColor: 'rgba(63, 185, 80, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(63, 185, 80, 0.3)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  detectedBadgeText: {
    fontSize: 10,
    fontFamily: 'monospace',
    fontWeight: '700',
    color: colors.accentGreen,
  },
  warningBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(210, 153, 34, 0.12)',
    borderRadius: 6,
    padding: 8,
  },
  warningText: {
    fontSize: 11,
    color: colors.accentYellow,
    fontFamily: 'monospace',
  },
  newEnvForm: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-end',
    flexWrap: 'wrap',
  },
  singleInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    color: colors.textPrimary,
    fontSize: 13,
    marginTop: 4,
    minWidth: 200,
  },
  colorRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
    height: 32,
    alignItems: 'center',
  },
  colorDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  colorDotActive: {
    borderColor: '#ffffff',
    transform: [{ scale: 1.15 }],
  },
  previewTable: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 8,
    padding: 8,
    gap: 6,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  previewKeyWrap: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  previewKey: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.accentYellow,
  },
  previewVal: {
    flex: 3,
    fontSize: 12,
    fontFamily: 'monospace',
    color: colors.textPrimary,
  },
  statusTag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
  },
  statusTagNew: {
    borderColor: 'rgba(63, 185, 80, 0.35)',
    backgroundColor: 'rgba(63, 185, 80, 0.1)',
  },
  statusTagUpdate: {
    borderColor: 'rgba(210, 153, 34, 0.35)',
    backgroundColor: 'rgba(210, 153, 34, 0.1)',
  },
  statusTagText: {
    fontSize: 9,
    fontWeight: '800',
    fontFamily: 'monospace',
  },
  moreVarsText: {
    fontSize: 11,
    color: colors.textMuted,
    fontFamily: 'monospace',
    textAlign: 'center',
    paddingTop: 4,
  },
  confirmImportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.accentGreen,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
  },
  confirmImportBtnText: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.textInverse,
  },
});
