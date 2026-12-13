import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { MotionConfig } from 'motion/react';
import { LandingPage } from './components/LandingPage.tsx';
import { LegalPage } from './components/LegalPages.tsx';
import { PoliciesView } from './components/PoliciesView.tsx';
import { ProductsView } from './components/ProductsView.tsx';
import { ProjectsView } from './components/ProjectsView.tsx';
import { TopBar, type ActiveTab } from './components/TopBar.tsx';
import { WorkbenchView } from './components/WorkbenchView.tsx';
import {
  clearAccessToken,
  connectGmail,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebase.ts';
import {
  emptyBusinessProfile,
  ensureUserWorkspace,
  markUserGmailConnected,
  saveUserProject,
} from './lib/firestoreStore.ts';
import { I18nProvider, tr, useI18n } from './lib/i18n.tsx';
import type {
  BusinessProfile,
  GoldenScenario,
  PmTask,
  PolicyDocument,
  ProductItem,
} from './shared/types.ts';

interface BootstrapPayload {
  goldenScenarios: GoldenScenario[];
}

function AppContent() {
  const { lang } = useI18n();

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [gmailAccessToken, setGmailAccessToken] = useState<string | null>(null);
  const [gmailLinked, setGmailLinked] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('email');
  const [workbenchMode, setWorkbenchMode] = useState<'email' | 'message'>('email');
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const loadedUidRef = useRef<string | null>(null);

  const [policies, setPolicies] = useState<PolicyDocument[]>([]);
  const [tasks, setTasks] = useState<PmTask[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [businessProfile, setBusinessProfile] = useState<BusinessProfile>(() =>
    emptyBusinessProfile()
  );
  const [scenarios, setScenarios] = useState<GoldenScenario[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(null);
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const unsubscribe = initAuth(({ user: nextUser, accessToken }) => {
      setUser(nextUser);
      setGmailAccessToken(accessToken);
      setAuthReady(true);
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (activeTab === 'email' || activeTab === 'message') {
      setWorkbenchMode(activeTab);
    }
  }, [activeTab]);

  useEffect(() => {
    if (!authReady || !user) {
      loadedUidRef.current = null;
      setPolicies([]);
      setTasks([]);
      setProducts([]);
      setBusinessProfile(emptyBusinessProfile());
      setGmailLinked(false);
      return;
    }

    if (loadedUidRef.current === user.uid) {
      return;
    }

    let active = true;
    setWorkspaceLoading(true);
    setWorkspaceError(null);

    async function loadWorkspace(signedInUser: User) {
      try {
        const workspace = await ensureUserWorkspace(signedInUser, lang);
        if (!active) return;

        loadedUidRef.current = signedInUser.uid;
        setPolicies(workspace.policies);
        setTasks(workspace.tasks);
        setProducts(workspace.products);
        setBusinessProfile(workspace.businessProfile);
        setGmailLinked(workspace.gmailLinked);
      } catch (err) {
        if (active) {
          setWorkspaceError(
            err instanceof Error
              ? err.message
              : tr(lang, {
                  en: 'Could not load your saved workspace.',
                  ru: 'Не удалось загрузить рабочее пространство.',
                  uz: 'Saqlangan ish maydonini yuklab bo‘lmadi.',
                })
          );
        }
      } finally {
        if (active) setWorkspaceLoading(false);
      }
    }

    void loadWorkspace(user);
    return () => {
      active = false;
    };
  }, [authReady, user?.uid]);

  useEffect(() => {
    if (!authReady || !user) {
      setScenarios([]);
      return;
    }

    let active = true;
    fetch(`/api/bootstrap?lang=${lang}`)
      .then((res) => (res.ok ? (res.json() as Promise<BootstrapPayload>) : null))
      .then((data) => {
        if (!active || !data) return;
        setScenarios(data.goldenScenarios ?? []);
      })
      .catch(() => {
        // Ignore scenario fetch failures
      });

    return () => {
      active = false;
    };
  }, [authReady, user?.uid, lang]);

  const handleSignIn = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setGmailAccessToken(result.accessToken);
      if (result.accessToken) {
        setGmailLinked(true);
        void markUserGmailConnected(result.user.uid);
      }
      setActiveTab('email');
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Google sign-in was cancelled or failed.',
              ru: 'Вход через Google отменен или завершился ошибкой.',
              uz: 'Google orqali kirish bekor qilindi yoki xatolik yuz berdi.',
            });
      setAuthError(message);
    } finally {
      setSigningIn(false);
    }
  }, [lang]);

  const handleConnectGmail = useCallback(async () => {
    setAuthError(null);
    try {
      const result = await connectGmail(lang, { previouslyLinked: gmailLinked });
      setUser(result.user);
      setGmailAccessToken(result.accessToken);
      setGmailLinked(true);
      await markUserGmailConnected(result.user.uid);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Could not connect Gmail permissions.',
              ru: 'Не удалось подключить доступ к Gmail.',
              uz: 'Gmail ruxsatlarini ulab bo‘lmadi.',
            });
      setAuthError(message);
    }
  }, [lang, gmailLinked]);

  const handleSignOut = useCallback(async () => {
    await logout();
    setUser(null);
    setGmailAccessToken(null);
    setGmailLinked(false);
    setSelectedScenarioId(null);
  }, []);

  const handleTokenExpired = useCallback(() => {
    clearAccessToken();
    setGmailAccessToken(null);
  }, []);

  const handleAddProjectFromWorkbench = useCallback(
    async (input: Partial<PmTask>): Promise<PmTask> => {
      if (!user) {
        throw new Error('Not signed in');
      }
      const ownerName =
        user.displayName ||
        user.email?.split('@')[0] ||
        tr(lang, { en: 'Account Owner', ru: 'Владелец аккаунта', uz: 'Hisob egasi' });
      const saved = await saveUserProject(user.uid, ownerName, input, lang);
      setTasks((prev) => {
        const exists = prev.some((t) => t.task_id === saved.task_id);
        return exists
          ? prev.map((t) => (t.task_id === saved.task_id ? saved : t))
          : [saved, ...prev];
      });
      return saved;
    },
    [user, lang]
  );

  function handleSelectScenario(scenario: GoldenScenario) {
    setSelectedScenarioId(scenario.id);
    setActiveTab(scenario.channel);
  }

  function navigateHome() {
    window.history.pushState({}, '', '/');
    setPathname('/');
  }

  if (pathname === '/privacy' || pathname === '/terms') {
    return (
      <MotionConfig reducedMotion="user">
        <LegalPage page={pathname === '/privacy' ? 'privacy' : 'terms'} onBack={navigateHome} />
      </MotionConfig>
    );
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <TopBar
          user={user}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          onSignIn={() => void handleSignIn()}
          onSignOut={() => void handleSignOut()}
          signingIn={signingIn}
        />

        {authError && user && (
          <div className="mx-auto max-w-6xl px-4 pt-4 sm:px-6">
            <div
              role="alert"
              className="flex items-center justify-between gap-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800"
            >
              <span>{authError}</span>
              <button
                type="button"
                onClick={() => setAuthError(null)}
                className="font-semibold underline hover:text-red-950"
              >
                {tr(lang, { en: 'Dismiss', ru: 'Закрыть', uz: 'Yopish' })}
              </button>
            </div>
          </div>
        )}

        {!authReady ? (
          <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
            <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
          </main>
        ) : !user ? (
          <main>
            <LandingPage
              onSignIn={() => void handleSignIn()}
              signingIn={signingIn}
              authError={authError}
            />
          </main>
        ) : workspaceLoading ? (
          <main className="mx-auto max-w-5xl px-4 py-8 pb-24 sm:px-6 sm:py-12 md:pb-12">
            <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
          </main>
        ) : workspaceError ? (
          <main className="mx-auto max-w-5xl px-4 py-8 pb-24 sm:px-6 sm:py-12 md:pb-12">
            <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
              {workspaceError}
            </div>
          </main>
        ) : (
          <main className="pb-20 md:pb-0">
            {activeTab === 'rules' && (
              <PoliciesView
                user={user}
                businessProfile={businessProfile}
                policies={policies}
                onBusinessProfileUpdated={setBusinessProfile}
                onPoliciesUpdated={setPolicies}
              />
            )}
            {activeTab === 'projects' && (
              <ProjectsView
                user={user}
                tasks={tasks}
                onTasksUpdated={setTasks}
              />
            )}
            {activeTab === 'products' && (
              <ProductsView
                user={user}
                products={products}
                onProductsUpdated={setProducts}
              />
            )}
            <div className={activeTab === 'email' || activeTab === 'message' ? '' : 'hidden'}>
              <WorkbenchView
                workspaceMode={workbenchMode}
                user={user}
                gmailAccessToken={gmailAccessToken}
                gmailLinked={gmailLinked}
                onConnectGmail={handleConnectGmail}
                onTokenExpired={handleTokenExpired}
                businessProfile={businessProfile}
                policies={policies}
                tasks={tasks}
                products={products}
                scenarios={scenarios}
                selectedScenarioId={selectedScenarioId}
                onSelectScenario={handleSelectScenario}
                onClearScenario={() => setSelectedScenarioId(null)}
                onAddProject={handleAddProjectFromWorkbench}
                onNavigateTab={setActiveTab}
              />
            </div>
          </main>
        )}
      </div>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <I18nProvider>
      <AppContent />
    </I18nProvider>
  );
}
