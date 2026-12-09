import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
  type DecryptedEnvResult,
  decryptEnvironmentBundle,
  encodeShareToken,
  type EncryptedEnvBundle,
  encryptEnvironmentsBundle,
  evaluatePassphraseStrength,
  generateTeamPassphrase,
  MIN_PASSPHRASE_LENGTH,
  parseEncryptedBundle,
} from '../utils/environmentCrypto';
import { isLikelySensitiveKey } from '../utils/environmentFormats';
import {
  downloadTextFile,
  fetchEncryptedShareFromServer,
  listEncryptedSharesOnServer,
  pickEnvironmentTextFile,
  publishEncryptedShareToServer,
  type RemoteShareSummary,
  revokeEncryptedShareOnServer,
} from '../utils/environmentShare';
import { copyToClipboard } from '../utils/clipboard';
import { getStoredServerConfig } from '../storage/snippetStorage';
import { importEnvironmentProfiles } from '../storage/environmentStorage';

interface EnvironmentTeamSharePanelProps {
  selectedEnv: AppEnvironment | null;
  environments: AppEnvironment[];
  initialSubTab?: 'send' | 'receive';
  prefillEncryptedInput?: string;
  onFeedback: (msg: { text: string; type: 'success' | 'error' }) => void;
  onEnvironmentsUpdated: (environments: AppEnvironment[], focusEnvId?: string) => void;
}

const TTL_OPTIONS: { label: string; ms: number | null }[] = [
  { label: '1 Hour', ms: 60 * 60 * 1000 },
  { label: '24 Hours', ms: 24 * 60 * 60 * 1000 },
  { label: '7 Days', ms: 7 * 24 * 60 * 60 * 1000 },
  { label: 'Never', ms: null },
];

export const EnvironmentTeamSharePanel: React.FC<EnvironmentTeamSharePanelProps> = ({
  selectedEnv,
  environments,
  initialSubTab = 'send',
  prefillEncryptedInput,
  onFeedback,
  onEnvironmentsUpdated,
}) => {
  const [subTab, setSubTab] = useState<'send' | 'receive'>(initialSubTab);

  // Send / Encrypt state
  const [selectedEnvIds, setSelectedEnvIds] = useState<string[]>(() =>
    selectedEnv ? [selectedEnv.id] : environments[0] ? [environments[0].id] : []
  );
  const [excludeSensitive, setExcludeSensitive] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [showPassphrase, setShowPassphrase] = useState(false);
  const [expiresInMs, setExpiresInMs] = useState<number | null>(24 * 60 * 60 * 1000);
  const [burnAfterRead, setBurnAfterRead] = useState(false);
  const [senderLabel, setSenderLabel] = useState('');
  const [shareNote, setShareNote] = useState('');
  const [isEncrypting, setIsEncrypting] = useState(false);
  const [encryptedBundle, setEncryptedBundle] = useState<EncryptedEnvBundle | null>(null);
  const [encryptedToken, setEncryptedToken] = useState('');

  // Server publish state
  const [serverUrl, setServerUrl] = useState('http://localhost:4141');
  const [serverToken, setServerToken] = useState('');
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishedShareUrl, setPublishedShareUrl] = useState<string | null>(null);
  const [publishedShareId, setPublishedShareId] = useState<string | null>(null);

  // Receive / Decrypt state
  const [receiveInput, setReceiveInput] = useState(prefillEncryptedInput || '');
  const [receivePassphrase, setReceivePassphrase] = useState('');
  const [showReceivePass, setShowReceivePass] = useState(false);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [decryptedResult, setDecryptedResult] = useState<DecryptedEnvResult | null>(null);
  const [importMode, setImportMode] = useState<'create' | 'merge-target'>('create');
  const [isImporting, setIsImporting] = useState(false);

  // Remote fetch state
  const [fetchUrl, setFetchUrl] = useState('http://localhost:4141');
  const [fetchShareId, setFetchShareId] = useState('');
  const [fetchAuthToken, setFetchAuthToken] = useState('');
  const [isFetchingRemote, setIsFetchingRemote] = useState(false);
  const [remoteSharesList, setRemoteSharesList] = useState<RemoteShareSummary[]>([]);

  useEffect(() => {
    getStoredServerConfig()
      .then((cfg) => {
        const base = `http://localhost:${cfg.port || 4141}`;
        setServerUrl(base);
        setFetchUrl(base);
        if (cfg.apiKey) {
          setServerToken(cfg.apiKey);
          setFetchAuthToken(cfg.apiKey);
        }
      })
      .catch(() => {});
  }, []);

  const effectiveSelectedEnvIds = useMemo(() => {
    const valid = selectedEnvIds.filter((id) => environments.some((e) => e.id === id));
    if (valid.length > 0) return valid;
    if (selectedEnv) return [selectedEnv.id];
    return environments[0] ? [environments[0].id] : [];
  }, [selectedEnvIds, environments, selectedEnv]);

  const strength = useMemo(() => evaluatePassphraseStrength(passphrase), [passphrase]);

  const parsedReceiveBundle = useMemo(() => {
    if (!receiveInput.trim()) return null;
    try {
      return parseEncryptedBundle(receiveInput);
    } catch {
      return null;
    }
  }, [receiveInput]);

  const toggleEnvSelection = (id: string) => {
    setSelectedEnvIds((prev) => {
      const base = prev.length > 0 ? prev : effectiveSelectedEnvIds;
      return base.includes(id) ? base.filter((item) => item !== id) : [...base, id];
    });
  };

  const handleGeneratePassphrase = () => {
    const generated = generateTeamPassphrase();
    setPassphrase(generated);
    setShowPassphrase(true);
    onFeedback({ text: 'Generated strong random team passphrase.', type: 'success' });
  };

  const handleEncryptBundle = async () => {
    const chosenEnvs = environments.filter((e) => effectiveSelectedEnvIds.includes(e.id));
    if (chosenEnvs.length === 0) {
      onFeedback({ text: 'Select at least one environment to share.', type: 'error' });
      return;
    }
    if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
      onFeedback({
        text: `Team passphrase must be at least ${MIN_PASSPHRASE_LENGTH} characters.`,
        type: 'error',
      });
      return;
    }

    setIsEncrypting(true);
    setPublishedShareUrl(null);
    setPublishedShareId(null);

    try {
      const selectedKeysByEnvId: Record<string, string[]> = {};
      if (excludeSensitive) {
        for (const env of chosenEnvs) {
          selectedKeysByEnvId[env.id] = Object.keys(env.variables).filter(
            (k) => !isLikelySensitiveKey(k)
          );
        }
      }

      const bundle = await encryptEnvironmentsBundle(chosenEnvs, passphrase, {
        senderLabel: senderLabel.trim() || undefined,
        note: shareNote.trim() || undefined,
        expiresInMs,
        burnAfterRead,
        selectedKeysByEnvId: excludeSensitive ? selectedKeysByEnvId : undefined,
      });

      const token = encodeShareToken(bundle);
      setEncryptedBundle(bundle);
      setEncryptedToken(token);
      onFeedback({
        text: `Encrypted ${bundle.envCount} environment(s) (${bundle.varCount} vars) with AES-256-GCM.`,
        type: 'success',
      });
    } catch (err: any) {
      onFeedback({ text: err?.message || 'Encryption failed.', type: 'error' });
    } finally {
      setIsEncrypting(false);
    }
  };

  const handleDownloadEncryptedFile = () => {
    if (!encryptedBundle) return;
    try {
      downloadTextFile(
        JSON.stringify(encryptedBundle, null, 2),
        `team-share-${encryptedBundle.id.slice(0, 8)}.dvshare.json`,
        'application/json;charset=utf-8'
      );
      onFeedback({ text: 'Downloaded encrypted .dvshare.json bundle!', type: 'success' });
    } catch (err: any) {
      onFeedback({ text: err?.message || 'File download unavailable', type: 'error' });
    }
  };

  const handlePublishToServer = async () => {
    if (!encryptedBundle) return;
    setIsPublishing(true);
    try {
      const res = await publishEncryptedShareToServer(serverUrl, encryptedBundle, {
        token: serverToken,
      });
      if (!res.success) {
        onFeedback({ text: res.error || 'Failed to publish encrypted share.', type: 'error' });
      } else {
        setPublishedShareUrl(res.shareUrl || null);
        setPublishedShareId(res.id || encryptedBundle.id);
        onFeedback({
          text: 'Published zero-knowledge encrypted bundle to DevVault API server!',
          type: 'success',
        });
      }
    } finally {
      setIsPublishing(false);
    }
  };

  const handleRevokePublished = async () => {
    if (!publishedShareId) return;
    const res = await revokeEncryptedShareOnServer(serverUrl, publishedShareId, {
      token: serverToken,
    });
    if (res.success) {
      setPublishedShareUrl(null);
      setPublishedShareId(null);
      onFeedback({ text: 'Revoked encrypted share from server.', type: 'success' });
    } else {
      onFeedback({ text: res.error || 'Failed to revoke share.', type: 'error' });
    }
  };

  const handleLoadEncryptedFile = async () => {
    try {
      const picked = await pickEnvironmentTextFile('.dvshare,.json,.txt');
      if (!picked) return;
      setReceiveInput(picked.content);
      setDecryptedResult(null);
      onFeedback({ text: `Loaded "${picked.filename}"`, type: 'success' });
    } catch (err: any) {
      onFeedback({ text: err?.message || 'Unable to load file', type: 'error' });
    }
  };

  const handleBrowseServerShares = async () => {
    setIsFetchingRemote(true);
    try {
      const res = await listEncryptedSharesOnServer(fetchUrl, { token: fetchAuthToken });
      if (!res.success) {
        onFeedback({ text: res.error || 'Unable to list server shares.', type: 'error' });
      } else {
        setRemoteSharesList(res.shares);
        if (res.shares.length === 0) {
          onFeedback({ text: 'No active encrypted shares found on server.', type: 'success' });
        }
      }
    } finally {
      setIsFetchingRemote(false);
    }
  };

  const handleFetchFromServer = async (overrideShareId?: string) => {
    setIsFetchingRemote(true);
    try {
      const res = await fetchEncryptedShareFromServer(fetchUrl, {
        shareId: overrideShareId || fetchShareId,
        token: fetchAuthToken,
      });
      if (!res.success || !res.bundle) {
        onFeedback({ text: res.error || 'Failed to fetch encrypted bundle.', type: 'error' });
      } else {
        setReceiveInput(JSON.stringify(res.bundle, null, 2));
        setDecryptedResult(null);
        setRemoteSharesList((prev) =>
          res.bundle?.burnAfterRead
            ? prev.filter((s) => s.id !== res.bundle?.id)
            : prev
        );
        onFeedback({
          text: res.bundle.burnAfterRead
            ? 'Fetched one-time bundle (burned on server). Enter passphrase to decrypt.'
            : 'Fetched encrypted bundle! Enter passphrase to decrypt.',
          type: 'success',
        });
      }
    } finally {
      setIsFetchingRemote(false);
    }
  };

  const handleDecrypt = async () => {
    if (!receiveInput.trim()) {
      onFeedback({ text: 'Paste a share token/JSON or fetch from server first.', type: 'error' });
      return;
    }
    setIsDecrypting(true);
    try {
      const res = await decryptEnvironmentBundle(receiveInput, receivePassphrase);
      setDecryptedResult(res);
      if (!res.success) {
        onFeedback({ text: res.error || 'Decryption failed.', type: 'error' });
      } else {
        onFeedback({
          text: `Decrypted ${res.environments.length} environment(s) successfully!`,
          type: 'success',
        });
        if (res.environments.length > 1) {
          setImportMode('create');
        }
      }
    } finally {
      setIsDecrypting(false);
    }
  };

  const handleImportDecrypted = async () => {
    if (!decryptedResult?.success || decryptedResult.environments.length === 0) return;
    setIsImporting(true);
    try {
      const useMerge =
        importMode === 'merge-target' &&
        decryptedResult.environments.length === 1 &&
        Boolean(selectedEnv?.id);

      const saved = await importEnvironmentProfiles(decryptedResult.environments, {
        mode: useMerge ? 'merge-target' : 'create',
        targetEnvId: useMerge ? selectedEnv?.id : undefined,
      });

      onEnvironmentsUpdated(saved.environments, saved.importedIds[0]);
      onFeedback({
        text: useMerge
          ? `Merged ${saved.addedVarCount} decrypted variable(s) into "${selectedEnv?.name}"!`
          : `Imported ${saved.importedIds.length} decrypted environment(s)!`,
        type: 'success',
      });
    } catch (err: any) {
      onFeedback({ text: err?.message || 'Failed to save decrypted environments.', type: 'error' });
    } finally {
      setIsImporting(false);
    }
  };

  const strengthColor =
    strength.score >= 4
      ? colors.accentGreen
      : strength.score === 3
        ? colors.primary
        : strength.score === 2
          ? colors.accentYellow
          : colors.danger;

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {/* Sub-navigation */}
      <View style={styles.subTabRow}>
        <TouchableOpacity
          style={[styles.subTab, subTab === 'send' && styles.subTabActive]}
          onPress={() => setSubTab('send')}
        >
          <Ionicons
            name="lock-closed-outline"
            size={14}
            color={subTab === 'send' ? colors.primary : colors.textSecondary}
          />
          <Text style={[styles.subTabText, subTab === 'send' && styles.subTabTextActive]}>
            Send / Encrypt Share
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.subTab, subTab === 'receive' && styles.subTabActive]}
          onPress={() => setSubTab('receive')}
        >
          <Ionicons
            name="lock-open-outline"
            size={14}
            color={subTab === 'receive' ? colors.accentGreen : colors.textSecondary}
          />
          <Text
            style={[
              styles.subTabText,
              subTab === 'receive' && { color: colors.accentGreen, fontWeight: '700' },
            ]}
          >
            Receive / Decrypt Share
          </Text>
        </TouchableOpacity>
      </View>

      {/* Security Banner */}
      <View style={styles.securityBanner}>
        <Ionicons name="shield-checkmark" size={16} color={colors.accentGreen} />
        <Text style={styles.securityBannerText}>
          End-to-End Encrypted with <Text style={styles.bold}>AES-256-GCM</Text> +{' '}
          <Text style={styles.bold}>PBKDF2-SHA256 (310k)</Text>. Passphrases never leave your device.
        </Text>
      </View>

      {subTab === 'send' ? (
        <>
          {/* 1. Environments to include */}
          <View style={styles.card}>
            <Text style={styles.cardHeading}>1. SELECT ENVIRONMENT(S) TO SHARE</Text>
            <View style={styles.envCheckGrid}>
              {environments.map((env) => {
                const checked = effectiveSelectedEnvIds.includes(env.id);
                const varCount = Object.keys(env.variables).length;
                return (
                  <TouchableOpacity
                    key={env.id}
                    style={[styles.envCheckChip, checked && styles.envCheckChipActive]}
                    onPress={() => toggleEnvSelection(env.id)}
                  >
                    <Ionicons
                      name={checked ? 'checkbox' : 'square-outline'}
                      size={15}
                      color={checked ? colors.primary : colors.textMuted}
                    />
                    <View style={[styles.dot, { backgroundColor: env.color }]} />
                    <Text style={styles.envCheckName}>{env.name}</Text>
                    <Text style={styles.envCheckCount}>({varCount})</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchTitle}>Exclude Likely Sensitive Keys</Text>
                <Text style={styles.switchSub}>
                  Skips keys matching SECRET, PASSWORD, TOKEN, API_KEY, etc.
                </Text>
              </View>
              <Switch
                value={excludeSensitive}
                onValueChange={setExcludeSensitive}
                trackColor={{ false: colors.border, true: colors.accentYellow }}
                thumbColor={colors.textInverse}
              />
            </View>
          </View>

          {/* 2. Team Passphrase & Security Policy */}
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>2. TEAM PASSPHRASE & EXPIRY POLICY</Text>
              <View style={[styles.strengthPill, { borderColor: strengthColor }]}>
                <Text style={[styles.strengthText, { color: strengthColor }]}>
                  {strength.label}
                </Text>
              </View>
            </View>

            <View style={styles.passRow}>
              <TextInput
                style={styles.passInput}
                value={passphrase}
                onChangeText={setPassphrase}
                secureTextEntry={!showPassphrase}
                placeholder="Enter shared team passphrase (min 6 chars)..."
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => setShowPassphrase((v) => !v)}
              >
                <Ionicons
                  name={showPassphrase ? 'eye-off-outline' : 'eye-outline'}
                  size={16}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.genBtn}
                onPress={handleGeneratePassphrase}
              >
                <Ionicons name="key-outline" size={14} color={colors.primary} />
                <Text style={styles.genBtnText}>Generate</Text>
              </TouchableOpacity>
              {passphrase.length > 0 && (
                <TouchableOpacity
                  style={styles.iconBtn}
                  onPress={async () => {
                    if (await copyToClipboard(passphrase)) {
                      onFeedback({
                        text: 'Copied passphrase! Send it via a separate channel from the bundle.',
                        type: 'success',
                      });
                    }
                  }}
                >
                  <Ionicons name="copy-outline" size={15} color={colors.accentGreen} />
                </TouchableOpacity>
              )}
            </View>

            <Text style={styles.subLabel}>EXPIRATION (TTL)</Text>
            <View style={styles.pillRow}>
              {TTL_OPTIONS.map((opt) => (
                <TouchableOpacity
                  key={opt.label}
                  style={[styles.pill, expiresInMs === opt.ms && styles.pillActive]}
                  onPress={() => setExpiresInMs(opt.ms)}
                >
                  <Text style={[styles.pillText, expiresInMs === opt.ms && styles.pillTextActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.switchTitle}>Burn After Read (1-Time Server Download)</Text>
                <Text style={styles.switchSub}>
                  Automatically deletes the bundle from the API server after the first teammate fetches it.
                </Text>
              </View>
              <Switch
                value={burnAfterRead}
                onValueChange={setBurnAfterRead}
                trackColor={{ false: colors.border, true: colors.accentPurple }}
                thumbColor={colors.textInverse}
              />
            </View>

            <View style={styles.metaInputsRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.subLabel}>SENDER LABEL (OPTIONAL)</Text>
                <TextInput
                  style={styles.textInput}
                  value={senderLabel}
                  onChangeText={setSenderLabel}
                  placeholder="e.g. Platform Team"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.subLabel}>ENCRYPTED NOTE (OPTIONAL)</Text>
                <TextInput
                  style={styles.textInput}
                  value={shareNote}
                  onChangeText={setShareNote}
                  placeholder="e.g. Updated staging DB host"
                  placeholderTextColor={colors.textMuted}
                />
              </View>
            </View>

            <TouchableOpacity
              style={[styles.encryptBtn, isEncrypting && styles.btnDisabled]}
              disabled={isEncrypting}
              onPress={handleEncryptBundle}
            >
              {isEncrypting ? (
                <ActivityIndicator size="small" color={colors.textInverse} />
              ) : (
                <Ionicons name="lock-closed" size={16} color={colors.textInverse} />
              )}
              <Text style={styles.encryptBtnText}>
                {isEncrypting ? 'Deriving Key & Encrypting...' : 'Encrypt Team Share Bundle'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* 3. Encrypted Output & Distribution */}
          {encryptedBundle && (
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardHeading}>3. SHARE ENCRYPTED BUNDLE</Text>
                <View style={styles.fpBadge}>
                  <Ionicons name="finger-print" size={12} color={colors.accentCyan} />
                  <Text style={styles.fpText}>FP: {encryptedBundle.fingerprint}</Text>
                </View>
              </View>

              <Text style={styles.helperNote}>
                Share the encrypted token/file below in Slack, email, or your DevVault server, and send the passphrase separately.
              </Text>

              <TextInput
                style={styles.tokenPreview}
                multiline
                editable={false}
                value={encryptedToken}
              />

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={async () => {
                    if (await copyToClipboard(encryptedToken)) {
                      onFeedback({ text: 'Copied encrypted share token!', type: 'success' });
                    }
                  }}
                >
                  <Ionicons name="copy-outline" size={15} color={colors.textInverse} />
                  <Text style={styles.primaryBtnText}>Copy Share Token</Text>
                </TouchableOpacity>

                {Platform.OS === 'web' && (
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={handleDownloadEncryptedFile}
                  >
                    <Ionicons name="download-outline" size={15} color={colors.accentGreen} />
                    <Text style={[styles.secondaryBtnText, { color: colors.accentGreen }]}>
                      Download .dvshare.json
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Zero-Knowledge API Server Relay */}
              <View style={styles.serverRelayBox}>
                <Text style={styles.subLabel}>PUBLISH TO TEAM DEVVAULT API SERVER (ZERO-KNOWLEDGE)</Text>
                <View style={styles.metaInputsRow}>
                  <TextInput
                    style={[styles.textInput, { flex: 2 }]}
                    value={serverUrl}
                    onChangeText={setServerUrl}
                    placeholder="http://localhost:4141"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                  />
                  <TextInput
                    style={[styles.textInput, { flex: 1 }]}
                    value={serverToken}
                    onChangeText={setServerToken}
                    placeholder="Bearer token (optional)"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="none"
                  />
                </View>

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.publishBtn, isPublishing && styles.btnDisabled]}
                    disabled={isPublishing}
                    onPress={handlePublishToServer}
                  >
                    <Ionicons name="cloud-upload-outline" size={15} color={colors.textInverse} />
                    <Text style={styles.publishBtnText}>
                      {isPublishing ? 'Publishing...' : 'Publish to API Server'}
                    </Text>
                  </TouchableOpacity>

                  {publishedShareId && (
                    <TouchableOpacity style={styles.revokeBtn} onPress={handleRevokePublished}>
                      <Ionicons name="trash-outline" size={14} color={colors.danger} />
                      <Text style={styles.revokeBtnText}>Revoke Share</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {publishedShareUrl && (
                  <View style={styles.publishedLinkBox}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.publishedLabel}>
                        LIVE SHARE LINK (ID: {publishedShareId})
                      </Text>
                      <Text style={styles.publishedUrl} selectable>
                        {publishedShareUrl}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.iconBtn}
                      onPress={async () => {
                        if (await copyToClipboard(publishedShareUrl)) {
                          onFeedback({ text: 'Copied share URL!', type: 'success' });
                        }
                      }}
                    >
                      <Ionicons name="copy-outline" size={15} color={colors.accentGreen} />
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            </View>
          )}
        </>
      ) : (
        <>
          {/* RECEIVE / DECRYPT */}
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardHeading}>1. LOAD ENCRYPTED TEAM SHARE</Text>
              {Platform.OS === 'web' && (
                <TouchableOpacity style={styles.genBtn} onPress={handleLoadEncryptedFile}>
                  <Ionicons name="folder-open-outline" size={14} color={colors.primary} />
                  <Text style={styles.genBtnText}>Load .dvshare File</Text>
                </TouchableOpacity>
              )}
            </View>

            {/* Fetch from Peer Server */}
            <View style={styles.serverRelayBox}>
              <Text style={styles.subLabel}>FETCH FROM PEER DEVVAULT API SERVER</Text>
              <View style={styles.metaInputsRow}>
                <TextInput
                  style={[styles.textInput, { flex: 2 }]}
                  value={fetchUrl}
                  onChangeText={setFetchUrl}
                  placeholder="http://peer:4141 or full /api/environments/share/<id> URL"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                />
                <TextInput
                  style={[styles.textInput, { flex: 1 }]}
                  value={fetchShareId}
                  onChangeText={setFetchShareId}
                  placeholder="Share ID (optional)"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                />
              </View>
              <View style={styles.metaInputsRow}>
                <TextInput
                  style={[styles.textInput, { flex: 1 }]}
                  value={fetchAuthToken}
                  onChangeText={setFetchAuthToken}
                  placeholder="Bearer token (if server requires auth)"
                  placeholderTextColor={colors.textMuted}
                  autoCapitalize="none"
                />
                <TouchableOpacity
                  style={styles.genBtn}
                  onPress={() => handleFetchFromServer()}
                  disabled={isFetchingRemote}
                >
                  <Ionicons name="cloud-download-outline" size={14} color={colors.primary} />
                  <Text style={styles.genBtnText}>Fetch Share</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.genBtn}
                  onPress={handleBrowseServerShares}
                  disabled={isFetchingRemote}
                >
                  <Ionicons name="list-outline" size={14} color={colors.accentCyan} />
                  <Text style={[styles.genBtnText, { color: colors.accentCyan }]}>List Active</Text>
                </TouchableOpacity>
              </View>

              {remoteSharesList.length > 0 && (
                <View style={styles.remoteList}>
                  {remoteSharesList.map((s) => (
                    <TouchableOpacity
                      key={s.id}
                      style={styles.remoteShareRow}
                      onPress={() => {
                        setFetchShareId(s.id);
                        handleFetchFromServer(s.id);
                      }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={styles.remoteShareTitle}>
                          {s.senderLabel ? `${s.senderLabel} • ` : ''}
                          {s.envCount} env(s), {s.varCount} vars
                        </Text>
                        <Text style={styles.remoteShareMeta}>
                          ID: {s.id.slice(0, 12)}... • FP: {s.fingerprint}
                          {s.burnAfterRead ? ' • 🔥 1-Time' : ''}
                        </Text>
                      </View>
                      <Text style={styles.genBtnText}>Load</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
            </View>

            <Text style={styles.subLabel}>OR PASTE SHARE TOKEN (`dvshare:v1:...`) / JSON BUNDLE</Text>
            <TextInput
              style={styles.tokenPreview}
              multiline
              value={receiveInput}
              onChangeText={(txt) => {
                setReceiveInput(txt);
                setDecryptedResult(null);
              }}
              placeholder="Paste dvshare:v1:... token or .dvshare.json content..."
              placeholderTextColor={colors.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
            />

            {parsedReceiveBundle && (
              <View style={styles.bundleMetaCard}>
                <Text style={styles.bundleMetaTitle}>
                  Encrypted Bundle Verified • {parsedReceiveBundle.envCount} env(s) •{' '}
                  {parsedReceiveBundle.varCount} var(s)
                </Text>
                <Text style={styles.bundleMetaSub}>
                  Fingerprint: {parsedReceiveBundle.fingerprint} • Created:{' '}
                  {new Date(parsedReceiveBundle.createdAt).toLocaleString()}
                  {parsedReceiveBundle.expiresAt
                    ? ` • Expires: ${new Date(parsedReceiveBundle.expiresAt).toLocaleString()}`
                    : ' • No expiry'}
                </Text>
              </View>
            )}
          </View>

          {/* 2. Decrypt */}
          <View style={styles.card}>
            <Text style={styles.cardHeading}>2. ENTER TEAM PASSPHRASE TO DECRYPT</Text>
            <View style={styles.passRow}>
              <TextInput
                style={styles.passInput}
                value={receivePassphrase}
                onChangeText={setReceivePassphrase}
                secureTextEntry={!showReceivePass}
                placeholder="Enter team passphrase..."
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                style={styles.iconBtn}
                onPress={() => setShowReceivePass((v) => !v)}
              >
                <Ionicons
                  name={showReceivePass ? 'eye-off-outline' : 'eye-outline'}
                  size={16}
                  color={colors.textSecondary}
                />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={[
                styles.encryptBtn,
                { backgroundColor: colors.accentGreen },
                isDecrypting && styles.btnDisabled,
              ]}
              disabled={isDecrypting}
              onPress={handleDecrypt}
            >
              {isDecrypting ? (
                <ActivityIndicator size="small" color={colors.textInverse} />
              ) : (
                <Ionicons name="lock-open" size={16} color={colors.textInverse} />
              )}
              <Text style={styles.encryptBtnText}>
                {isDecrypting ? 'Decrypting...' : 'Decrypt & Preview Variables'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* 3. Decrypted Preview & Import */}
          {decryptedResult?.success && (
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardHeading}>3. DECRYPTED ENVIRONMENTS</Text>
                {decryptedResult.senderLabel && (
                  <Text style={styles.fpText}>From: {decryptedResult.senderLabel}</Text>
                )}
              </View>

              {decryptedResult.note && (
                <View style={styles.noteBox}>
                  <Ionicons name="chatbubble-ellipses-outline" size={13} color={colors.primary} />
                  <Text style={styles.noteText}>{decryptedResult.note}</Text>
                </View>
              )}

              {decryptedResult.environments.map((env, idx) => (
                <View key={idx} style={styles.decryptedEnvCard}>
                  <View style={styles.decryptedEnvHeader}>
                    <View style={[styles.dot, { backgroundColor: env.color }]} />
                    <Text style={styles.decryptedEnvTitle}>{env.name}</Text>
                    <Text style={styles.envCheckCount}>
                      {Object.keys(env.variables).length} vars
                    </Text>
                  </View>
                  {Object.entries(env.variables).map(([k, v]) => (
                    <View key={k} style={styles.decryptedVarRow}>
                      <Text style={styles.decryptedVarKey}>{k}</Text>
                      <Text style={styles.decryptedVarVal} numberOfLines={1}>
                        {v}
                      </Text>
                    </View>
                  ))}
                </View>
              ))}

              <View style={styles.pillRow}>
                <TouchableOpacity
                  style={[styles.pill, importMode === 'create' && styles.pillActive]}
                  onPress={() => setImportMode('create')}
                >
                  <Text style={[styles.pillText, importMode === 'create' && styles.pillTextActive]}>
                    Create New Environment(s)
                  </Text>
                </TouchableOpacity>
                {decryptedResult.environments.length === 1 && selectedEnv && (
                  <TouchableOpacity
                    style={[styles.pill, importMode === 'merge-target' && styles.pillActive]}
                    onPress={() => setImportMode('merge-target')}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        importMode === 'merge-target' && styles.pillTextActive,
                      ]}
                    >
                      {`Merge into "${selectedEnv.name}"`}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              <TouchableOpacity
                style={[styles.encryptBtn, isImporting && styles.btnDisabled]}
                disabled={isImporting}
                onPress={handleImportDecrypted}
              >
                <Ionicons name="checkmark-circle-outline" size={16} color={colors.textInverse} />
                <Text style={styles.encryptBtnText}>
                  {isImporting ? 'Saving...' : 'Import Decrypted Environment(s)'}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: 16, gap: 12 },
  subTabRow: {
    flexDirection: 'row',
    gap: 8,
  },
  subTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  subTabActive: {
    borderColor: colors.primary,
    backgroundColor: 'rgba(88, 166, 255, 0.12)',
  },
  subTabText: {
    fontSize: 12,
    fontFamily: 'monospace',
    color: colors.textSecondary,
    fontWeight: '600',
  },
  subTabTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  securityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(63, 185, 80, 0.09)',
    borderWidth: 1,
    borderColor: 'rgba(63, 185, 80, 0.25)',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  securityBannerText: {
    flex: 1,
    fontSize: 11,
    color: colors.textSecondary,
    lineHeight: 16,
  },
  bold: { fontWeight: '700', color: colors.textPrimary },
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
  envCheckGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  envCheckChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  envCheckChipActive: {
    borderColor: colors.primary,
    backgroundColor: 'rgba(88, 166, 255, 0.12)',
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  envCheckName: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  envCheckCount: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: colors.textMuted,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingTop: 4,
  },
  switchTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  switchSub: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 1,
  },
  strengthPill: {
    borderWidth: 1,
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  strengthText: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
  },
  passRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  passInput: {
    flex: 1,
    backgroundColor: colors.codeBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: colors.textPrimary,
    fontFamily: 'monospace',
    fontSize: 12,
  },
  iconBtn: {
    padding: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.borderLight,
    backgroundColor: colors.surface,
  },
  genBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(88, 166, 255, 0.35)',
    backgroundColor: 'rgba(88, 166, 255, 0.1)',
  },
  genBtnText: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.primary,
  },
  pillRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pillActive: {
    borderColor: colors.primary,
    backgroundColor: 'rgba(88, 166, 255, 0.14)',
  },
  pillText: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: colors.textSecondary,
  },
  pillTextActive: {
    color: colors.primary,
    fontWeight: '700',
  },
  metaInputsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'center',
  },
  textInput: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    color: colors.textPrimary,
    fontFamily: 'monospace',
    fontSize: 12,
    marginTop: 4,
    minWidth: 140,
  },
  encryptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginTop: 4,
  },
  encryptBtnText: {
    fontSize: 13,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.textInverse,
  },
  btnDisabled: { opacity: 0.45 },
  fpBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(86, 212, 221, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(86, 212, 221, 0.35)',
    borderRadius: 5,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  fpText: {
    fontSize: 11,
    fontFamily: 'monospace',
    fontWeight: '700',
    color: colors.accentCyan,
  },
  helperNote: {
    fontSize: 11,
    color: colors.textSecondary,
    lineHeight: 16,
  },
  tokenPreview: {
    backgroundColor: colors.codeBg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 10,
    minHeight: 84,
    maxHeight: 140,
    color: colors.codeText,
    fontFamily: 'monospace',
    fontSize: 11,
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
  serverRelayBox: {
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: colors.borderLight,
    gap: 8,
  },
  publishBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.accentPurple,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 6,
  },
  publishBtnText: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.textInverse,
  },
  revokeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(248, 81, 73, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(248, 81, 73, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
  },
  revokeBtnText: {
    fontSize: 12,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.danger,
  },
  publishedLinkBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(63, 185, 80, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(63, 185, 80, 0.3)',
    borderRadius: 6,
    padding: 10,
  },
  publishedLabel: {
    fontSize: 10,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.accentGreen,
  },
  publishedUrl: {
    fontSize: 11,
    fontFamily: 'monospace',
    color: colors.textPrimary,
    marginTop: 2,
  },
  remoteList: {
    gap: 6,
    marginTop: 4,
  },
  remoteShareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  remoteShareTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  remoteShareMeta: {
    fontSize: 10,
    fontFamily: 'monospace',
    color: colors.textMuted,
    marginTop: 2,
  },
  bundleMetaCard: {
    backgroundColor: 'rgba(88, 166, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(88, 166, 255, 0.3)',
    borderRadius: 6,
    padding: 9,
  },
  bundleMetaTitle: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.primary,
  },
  bundleMetaSub: {
    fontSize: 10,
    fontFamily: 'monospace',
    color: colors.textSecondary,
    marginTop: 2,
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(88, 166, 255, 0.08)',
    borderRadius: 6,
    padding: 8,
  },
  noteText: {
    fontSize: 12,
    color: colors.textPrimary,
    flex: 1,
  },
  decryptedEnvCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: 8,
    padding: 10,
    gap: 6,
  },
  decryptedEnvHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderLight,
  },
  decryptedEnvTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    flex: 1,
  },
  decryptedVarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  decryptedVarKey: {
    flex: 2,
    fontSize: 11,
    fontWeight: '700',
    fontFamily: 'monospace',
    color: colors.accentYellow,
  },
  decryptedVarVal: {
    flex: 3,
    fontSize: 11,
    fontFamily: 'monospace',
    color: colors.textPrimary,
  },
});
