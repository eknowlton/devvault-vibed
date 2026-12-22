import React, { useEffect, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Platform,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from './src/theme/colors';
import { FilterState, Snippet } from './src/types/snippet';
import {
  addOrUpdateSnippet,
  getStoredSnippets,
  getStoredServerConfig,
  incrementSnippetCopyCount,
  removeSnippet,
  syncExternalSnippets,
  toggleSnippetStar,
  toggleSnippetVisibility,
} from './src/storage/snippetStorage';
import { filterAndSortSnippets } from './src/utils/searchEngine';
import { Header } from './src/components/Header';
import { Sidebar } from './src/components/Sidebar';
import { SnippetCard } from './src/components/SnippetCard';
import { SnippetEditorModal } from './src/components/SnippetEditorModal';
import { ParameterFillerModal } from './src/components/ParameterFillerModal';
import { BackupModal } from './src/components/BackupModal';
import { ServerModal } from './src/components/ServerModal';
import { TerminalEmulatorModal } from './src/components/TerminalEmulatorModal';
import { ExternalVaultImportModal } from './src/components/ExternalVaultImportModal';
import { CodeSnippetCardModal } from './src/components/CodeSnippetCardModal';
import { EnvironmentModal } from './src/components/EnvironmentModal';
import { WindowHeader } from './src/components/WindowHeader';
import { ResizeHandle } from './src/components/ResizeHandle';
import { UpdateModal } from './src/components/UpdateModal';
import { ChangelogModal } from './src/components/ChangelogModal';
import { FeedbackModal } from './src/components/FeedbackModal';
import { CliGuideModal } from './src/components/CliGuideModal';
import { resolveRunningVersion } from './src/utils/changelogParser';
import { type AppUpdateState } from './src/types/server';
import { type AppEnvironment } from './src/types/environment';
import {
  addOrUpdateEnvironment,
  deleteEnvironment,
  getActiveEnvironmentId,
  getStoredEnvironments,
  resetEnvironmentsToSeed,
  setActiveEnvironmentId,
} from './src/storage/environmentStorage';
import { injectGlobalWebStyles } from './src/theme/injectGlobalWebStyles';

// Initialize web darkmode scrollbar and focus styles
injectGlobalWebStyles();

export default function App() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 840;

  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [loading, setLoading] = useState(true);

  // Filter and Search State
  const [filters, setFilters] = useState<FilterState>({
    query: '',
    selectedCategory: null,
    selectedTag: null,
    typeFilter: 'all',
    platformFilter: 'all',
    starredOnly: false,
    visibilityFilter: 'all',
    sortBy: 'recentlyUpdated',
  });

  // Modals
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [snippetToEdit, setSnippetToEdit] = useState<Snippet | null>(null);

  const [isFillerOpen, setIsFillerOpen] = useState(false);
  const [fillerSnippet, setFillerSnippet] = useState<Snippet | null>(null);

  const [isEmulatorOpen, setIsEmulatorOpen] = useState(false);
  const [emulatorSnippet, setEmulatorSnippet] = useState<Snippet | null>(null);

  const [isCodeCardOpen, setIsCodeCardOpen] = useState(false);
  const [codeCardSnippet, setCodeCardSnippet] = useState<Snippet | null>(null);

  const [isBackupOpen, setIsBackupOpen] = useState(false);
  const [isServerOpen, setIsServerOpen] = useState(false);
  const [isImportRemoteOpen, setIsImportRemoteOpen] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isServerActive, setIsServerActive] = useState(false);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [isChangelogOpen, setIsChangelogOpen] = useState(false);
  const [isFeedbackOpen, setIsFeedbackOpen] = useState(false);
  const [isCliGuideOpen, setIsCliGuideOpen] = useState(false);
  const [updateState, setUpdateState] = useState<AppUpdateState>({
    status: 'idle',
    currentVersion: '',
    supported: false,
    availableVersion: null,
    progress: 0,
    message: null,
  });

  // App-Wide Environments State
  const [environments, setEnvironments] = useState<AppEnvironment[]>([]);
  const [activeEnvironmentId, setActiveEnvironmentIdState] = useState<string>('');
  const [isEnvironmentModalOpen, setIsEnvironmentModalOpen] = useState(false);

  // Electron Desktop Detection - robust multi-signal detection
  const [isElectron, setIsElectron] = useState(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
    return Boolean(
      window.electronAPI?.isElectron ||
      (typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().includes('electron')) ||
      (typeof document !== 'undefined' && document.documentElement.getAttribute('data-electron') === 'true')
    );
  });

  // Load initial data
  const loadData = async () => {
    setLoading(true);
    const data = await getStoredSnippets();
    setSnippets(data);

    const envs = await getStoredEnvironments();
    setEnvironments(envs);
    const activeId = await getActiveEnvironmentId();
    setActiveEnvironmentIdState(activeId);

    setLoading(false);
  };

  useEffect(() => {
    injectGlobalWebStyles();
    loadData();

    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const detected = Boolean(
        window.electronAPI?.isElectron ||
        (typeof navigator !== 'undefined' && navigator.userAgent.toLowerCase().includes('electron')) ||
        (typeof document !== 'undefined' && document.documentElement.getAttribute('data-electron') === 'true')
      );
      setIsElectron(detected);
    }
  }, []);

  useEffect(() => {
    if (!isElectron || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const electronAPI = window.electronAPI;
    if (!electronAPI) return;

    const unsubscribe = electronAPI.onUpdateStateChange(setUpdateState);
    electronAPI.getUpdateState().then(setUpdateState).catch((error) => {
      console.error('[App] Unable to read update status:', error);
    });
    const unsubscribeSnippets = electronAPI.onSnippetsChanged?.((updatedSnippets) => {
      if (Array.isArray(updatedSnippets)) {
        void syncExternalSnippets(updatedSnippets).then((synced) => {
          setSnippets(synced);
        });
      }
    });
    return () => {
      unsubscribe();
      unsubscribeSnippets?.();
    };
  }, [isElectron]);

  const handleCheckForUpdates = async () => {
    try {
      const state = await window.electronAPI?.checkForUpdates();
      if (state) setUpdateState(state);
    } catch (error) {
      console.error('[App] Unable to check for updates:', error);
      setUpdateState((current) => ({
        ...current,
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      }));
    }
  };

  const handleInstallUpdate = async () => {
    try {
      const result = await window.electronAPI?.installUpdate();
      if (result && !result.success) {
        setUpdateState((current) => ({
          ...current,
          status: 'error',
          message: result.error || 'The update could not be installed.',
        }));
      }
    } catch (error) {
      console.error('[App] Unable to install update:', error);
      setUpdateState((current) => ({
        ...current,
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      }));
    }
  };

  const handleOpenReleases = async () => {
    try {
      await window.electronAPI?.openReleases();
    } catch (error) {
      console.error('[App] Unable to open GitHub Releases:', error);
      setUpdateState((current) => ({
        ...current,
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      }));
    }
  };

  // Monitor server health & Electron state
  useEffect(() => {
    const checkServerHealth = async () => {
      try {
        if (Platform.OS === 'web' && typeof window !== 'undefined' && window.electronAPI?.getServerStatus) {
          const status = await window.electronAPI.getServerStatus();
          if (status && 'running' in status && typeof status.running === 'boolean') {
            setIsServerActive(status.running);
            return;
          }
        }
        const cfg = await getStoredServerConfig();
        const res = await fetch(`http://localhost:${cfg.port || 4141}/api/health`);
        setIsServerActive(res.ok);
      } catch {
        setIsServerActive(false);
      }
    };
    checkServerHealth();

    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.electronAPI?.onServerStateChange) {
      const unsub = window.electronAPI.onServerStateChange((data) => {
        setIsServerActive(Boolean(data.running));
      });
      return () => unsub();
    }
  }, [isServerOpen]);

  // Web keyboard shortcuts
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const handleKeyDown = (e: KeyboardEvent) => {
        // Cmd/Ctrl + N: New Snippet
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
          e.preventDefault();
          setSnippetToEdit(null);
          setIsEditorOpen(true);
        }
        // Esc: close drawer/modals
        if (e.key === 'Escape') {
          setIsMobileDrawerOpen(false);
          setIsEditorOpen(false);
          setIsFillerOpen(false);
          setIsBackupOpen(false);
          setIsChangelogOpen(false);
          setIsFeedbackOpen(false);
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }
  }, []);

  // Filter and sort items
  const filteredSnippets = useMemo(() => {
    return filterAndSortSnippets(snippets, filters);
  }, [snippets, filters]);

  // Unique categories list
  const categoriesList = useMemo(() => {
    const set = new Set<string>();
    snippets.forEach((s) => set.add(s.category));
    return Array.from(set);
  }, [snippets]);

  // Actions
  const handleToggleStar = async (id: string) => {
    const updated = await toggleSnippetStar(id);
    setSnippets(updated);
  };

  const handleToggleVisibility = async (id: string) => {
    const updated = await toggleSnippetVisibility(id);
    setSnippets(updated);
  };

  const handleCopyIncrement = async (id: string) => {
    const updated = await incrementSnippetCopyCount(id);
    setSnippets(updated);
  };

  const handleDelete = async (id: string) => {
    const updated = await removeSnippet(id);
    setSnippets(updated);
  };

  const handleSaveSnippet = async (snippet: Snippet) => {
    const updated = await addOrUpdateSnippet(snippet);
    setSnippets(updated);
  };

  const handleOpenEditor = (snippet?: Snippet) => {
    setSnippetToEdit(snippet || null);
    setIsEditorOpen(true);
  };

  const handleOpenFiller = (snippet: Snippet) => {
    setFillerSnippet(snippet);
    setIsFillerOpen(true);
  };

  const handleOpenEmulator = (snippet: Snippet) => {
    if (snippet.type !== 'command') {
      return;
    }
    setEmulatorSnippet(snippet);
    setIsEmulatorOpen(true);
  };

  const handleOpenCodeCard = (snippet: Snippet) => {
    if (snippet.type !== 'snippet') {
      return;
    }
    setCodeCardSnippet(snippet);
    setIsCodeCardOpen(true);
  };

  const handleSaveSnippetOutput = async (
    snippetId: string,
    expectedOutput: string,
    duration: string,
    prompt: string,
    simulatedUser?: string,
    simulatedHost?: string,
    simulatedCwd?: string,
    simulatedComment?: string
  ) => {
    const target = snippets.find((s) => s.id === snippetId);
    if (target) {
      const updated: Snippet = {
        ...target,
        expectedOutput,
        executionDuration: duration,
        simulatedPrompt: prompt,
        simulatedUser,
        simulatedHost,
        simulatedCwd,
        simulatedComment,
        updatedAt: Date.now(),
      };
      const updatedList = await addOrUpdateSnippet(updated);
      setSnippets(updatedList);
      setEmulatorSnippet(updated);
    }
  };

  const handleImportComplete = (updatedSnippets: Snippet[]) => {
    setSnippets(updatedSnippets);
  };

  const appVersion = useMemo(
    () => resolveRunningVersion(updateState.currentVersion),
    [updateState.currentVersion]
  );

  // Active environment memoization
  const activeEnvironment = useMemo(() => {
    return (
      environments.find((e) => e.id === activeEnvironmentId) ||
      environments[0] ||
      null
    );
  }, [environments, activeEnvironmentId]);

  const handleSelectActiveEnvironment = async (id: string) => {
    await setActiveEnvironmentId(id);
    setActiveEnvironmentIdState(id);
  };

  const handleSaveEnvironment = async (env: AppEnvironment) => {
    const updated = await addOrUpdateEnvironment(env);
    setEnvironments(updated);
  };

  const handleDeleteEnvironment = async (id: string) => {
    const result = await deleteEnvironment(id);
    setEnvironments(result.environments);
    setActiveEnvironmentIdState(result.activeId);
  };

  const handleResetEnvironments = async () => {
    const resetEnvs = await resetEnvironmentsToSeed();
    setEnvironments(resetEnvs);
    setActiveEnvironmentIdState(resetEnvs[0].id);
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor={colors.background} />

      {/* In-app Minimal Frameless Window Controls & Move Handle for Electron */}
      {isElectron && (
        <WindowHeader
          activeEnvironmentName={activeEnvironment?.name}
          activeEnvironmentColor={activeEnvironment?.color}
        />
      )}

      <View style={styles.container}>
        {/* Desktop Sidebar */}
        {isDesktop && (
          <Sidebar
            snippets={snippets}
            filters={filters}
            onUpdateFilters={setFilters}
            onOpenNewSnippet={() => handleOpenEditor()}
            onOpenBackup={() => setIsBackupOpen(true)}
            onOpenServer={() => setIsServerOpen(true)}
            onOpenImportRemote={() => setIsImportRemoteOpen(true)}
            serverActive={isServerActive}
            activeEnvironment={activeEnvironment}
            environments={environments}
            onOpenEnvironmentModal={() => setIsEnvironmentModalOpen(true)}
            onSelectEnvironment={handleSelectActiveEnvironment}
            isElectron={isElectron}
            updateReady={updateState.status === 'downloaded' || updateState.status === 'available'}
            onOpenUpdates={() => setIsUpdateModalOpen(true)}
            appVersion={appVersion}
            onOpenChangelog={() => setIsChangelogOpen(true)}
            onOpenFeedback={() => setIsFeedbackOpen(true)}
            onOpenCliGuide={() => setIsCliGuideOpen(true)}
          />
        )}

        {/* Main Content Area */}
        <View style={styles.mainContent}>
          <Header
            filters={filters}
            onUpdateFilters={setFilters}
            resultCount={filteredSnippets.length}
            onToggleMobileDrawer={() => setIsMobileDrawerOpen(true)}
            isMobileLayout={!isDesktop}
            onOpenNewSnippet={() => handleOpenEditor()}
            onOpenServer={() => setIsServerOpen(true)}
            onOpenImportRemote={() => setIsImportRemoteOpen(true)}
            serverActive={isServerActive}
            activeEnvironment={activeEnvironment}
            onOpenEnvironmentModal={() => setIsEnvironmentModalOpen(true)}
          />

          {/* Snippet List */}
          <FlatList
            data={filteredSnippets}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            showsVerticalScrollIndicator={true}
            renderItem={({ item }) => (
              <SnippetCard
                snippet={item}
                onSelectTag={(tag) =>
                  setFilters((prev) => ({
                    ...prev,
                    selectedTag: prev.selectedTag === tag ? null : tag,
                  }))
                }
                onSelectCategory={(cat) =>
                  setFilters((prev) => ({
                    ...prev,
                    selectedCategory: prev.selectedCategory === cat ? null : cat,
                  }))
                }
                onToggleStar={handleToggleStar}
                onToggleVisibility={handleToggleVisibility}
                onCopyIncrement={handleCopyIncrement}
                onEdit={handleOpenEditor}
                onDelete={handleDelete}
                onOpenFiller={handleOpenFiller}
                onOpenEmulator={handleOpenEmulator}
                onOpenCodeCard={handleOpenCodeCard}
                activeEnvironment={activeEnvironment}
              />
            )}
            ListEmptyComponent={
              !loading ? (
                <View style={styles.emptyContainer}>
                  <Ionicons
                    name={snippets.length === 0 ? 'folder-open-outline' : 'search-outline'}
                    size={48}
                    color={colors.textMuted}
                  />
                  <Text style={styles.emptyTitle}>
                    {snippets.length === 0 ? 'Your vault is empty' : 'No matching snippets found'}
                  </Text>
                  <Text style={styles.emptySubtitle}>
                    {snippets.length === 0
                      ? 'Create a new entry or restore curated recipes from Backup & Portability.'
                      : 'Try adjusting your search query, clearing filters, or create a new snippet.'}
                  </Text>
                  <TouchableOpacity
                    style={styles.emptyCreateBtn}
                    onPress={() => handleOpenEditor()}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="add" size={16} color={colors.textInverse} />
                    <Text style={styles.emptyCreateText}>Create New Snippet</Text>
                  </TouchableOpacity>
                </View>
              ) : null
            }
          />
        </View>
      </View>

      {/* Mobile Drawer Modal */}
      {!isDesktop && (
        <Modal
          visible={isMobileDrawerOpen}
          transparent
          animationType="slide"
          onRequestClose={() => setIsMobileDrawerOpen(false)}
        >
          <View style={styles.drawerOverlay}>
            <Sidebar
              snippets={snippets}
              filters={filters}
              onUpdateFilters={setFilters}
              onOpenNewSnippet={() => handleOpenEditor()}
              onOpenBackup={() => setIsBackupOpen(true)}
              onOpenServer={() => setIsServerOpen(true)}
              onOpenImportRemote={() => setIsImportRemoteOpen(true)}
              serverActive={isServerActive}
              activeEnvironment={activeEnvironment}
              environments={environments}
              onOpenEnvironmentModal={() => setIsEnvironmentModalOpen(true)}
              onSelectEnvironment={handleSelectActiveEnvironment}
              isMobileDrawer={true}
              onCloseDrawer={() => setIsMobileDrawerOpen(false)}
              isElectron={isElectron}
              updateReady={updateState.status === 'downloaded' || updateState.status === 'available'}
              onOpenUpdates={() => setIsUpdateModalOpen(true)}
              appVersion={appVersion}
              onOpenChangelog={() => setIsChangelogOpen(true)}
              onOpenFeedback={() => setIsFeedbackOpen(true)}
              onOpenCliGuide={() => setIsCliGuideOpen(true)}
            />
            <TouchableOpacity
              style={styles.drawerBackdrop}
              onPress={() => setIsMobileDrawerOpen(false)}
              activeOpacity={1}
            />
          </View>
        </Modal>
      )}

      {/* Editor Modal */}
      <SnippetEditorModal
        visible={isEditorOpen}
        snippetToEdit={snippetToEdit}
        categories={categoriesList}
        onClose={() => setIsEditorOpen(false)}
        onSave={handleSaveSnippet}
      />

      {/* Parameter Filler Modal */}
      <ParameterFillerModal
        visible={isFillerOpen}
        snippet={fillerSnippet}
        onClose={() => setIsFillerOpen(false)}
        onSuccessCopy={() => {
          if (fillerSnippet) {
            handleCopyIncrement(fillerSnippet.id);
          }
        }}
        activeEnvironment={activeEnvironment}
        environments={environments}
        onSelectEnvironment={handleSelectActiveEnvironment}
        onOpenEnvironmentModal={() => setIsEnvironmentModalOpen(true)}
      />

      {/* Backup & Portability Modal */}
      <BackupModal
        visible={isBackupOpen}
        onClose={() => setIsBackupOpen(false)}
        onDataChanged={loadData}
      />

      {/* API Server & Sharing Modal */}
      <ServerModal
        visible={isServerOpen}
        onClose={() => setIsServerOpen(false)}
      />

      {/* Terminal Emulation & Social Card Modal */}
      <TerminalEmulatorModal
        visible={isEmulatorOpen}
        snippet={emulatorSnippet}
        onClose={() => {
          setIsEmulatorOpen(false);
          setEmulatorSnippet(null);
        }}
        onSaveSnippetOutput={handleSaveSnippetOutput}
      />

      {/* Code Snippet Social Card Modal */}
      <CodeSnippetCardModal
        visible={isCodeCardOpen}
        snippet={codeCardSnippet}
        onClose={() => {
          setIsCodeCardOpen(false);
          setCodeCardSnippet(null);
        }}
      />

      {/* Remote DevVault Peer Importer Modal */}
      <ExternalVaultImportModal
        visible={isImportRemoteOpen}
        existingSnippets={snippets}
        onClose={() => setIsImportRemoteOpen(false)}
        onImportComplete={handleImportComplete}
      />

      {/* App Environment Manager Modal */}
      <EnvironmentModal
        visible={isEnvironmentModalOpen}
        environments={environments}
        activeEnvironmentId={activeEnvironmentId}
        onClose={() => setIsEnvironmentModalOpen(false)}
        onSelectActive={handleSelectActiveEnvironment}
        onSaveEnvironment={handleSaveEnvironment}
        onDeleteEnvironment={handleDeleteEnvironment}
        onResetDefaults={handleResetEnvironments}
        onEnvironmentsUpdated={(updatedEnvs, nextActiveId) => {
          setEnvironments(updatedEnvs);
          if (nextActiveId) {
            setActiveEnvironmentIdState(nextActiveId);
          }
        }}
      />

      {isElectron && (
        <UpdateModal
          visible={isUpdateModalOpen}
          state={{
            ...updateState,
            currentVersion: updateState.currentVersion || appVersion,
          }}
          onClose={() => setIsUpdateModalOpen(false)}
          onCheck={handleCheckForUpdates}
          onInstall={handleInstallUpdate}
          onOpenReleases={handleOpenReleases}
          onOpenChangelog={() => {
            setIsUpdateModalOpen(false);
            setIsChangelogOpen(true);
          }}
        />
      )}

      {/* Published In-App Changelog & Version Modal */}
      <ChangelogModal
        visible={isChangelogOpen}
        currentVersion={appVersion}
        onClose={() => setIsChangelogOpen(false)}
        isElectron={isElectron}
        onOpenUpdates={() => setIsUpdateModalOpen(true)}
      />

      {/* In-App Feedback Modal */}
      <FeedbackModal
        visible={isFeedbackOpen}
        appVersion={appVersion}
        onClose={() => setIsFeedbackOpen(false)}
      />

      {/* In-App CLI Tools & Setup Guide Modal */}
      <CliGuideModal
        visible={isCliGuideOpen}
        onClose={() => setIsCliGuideOpen(false)}
        serverActive={isServerActive}
        onOpenServer={() => setIsServerOpen(true)}
      />

      {/* In-app Corner Resize Handle for Electron */}
      {isElectron && <ResizeHandle />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.background,
  },
  mainContent: {
    flex: 1,
    backgroundColor: colors.background,
  },
  listContent: {
    padding: 20,
    maxWidth: 960,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 40,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: 14,
    marginBottom: 6,
    fontFamily: 'monospace',
  },
  emptySubtitle: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    maxWidth: 380,
    lineHeight: 18,
    marginBottom: 20,
  },
  emptyCreateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  emptyCreateText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textInverse,
    fontFamily: 'monospace',
  },
  drawerOverlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  drawerBackdrop: {
    flex: 1,
  },
});
