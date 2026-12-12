import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { MotionConfig } from 'motion/react';
import { LandingPage } from './components/LandingPage.tsx';
import { LegalPage } from './components/LegalPages.tsx';
import { PoliciesView } from './components/PoliciesView.tsx';
import { ProductsView } from './components/ProductsView.tsx';
import { TopBar, type ActiveTab } from './components/TopBar.tsx';
import { WorkbenchView } from './components/WorkbenchView.tsx';
import {
  clearAccessToken,
  connectGmail,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebase.ts';
import { ensureUserWorkspace } from './lib/firestoreStore.ts';
import { I18nProvider, useI18n } from './lib/i18n.tsx';
import type { GoldenScenario, PmTask, PolicyDocument, ProductItem } from './shared/types.ts';

interface BootstrapPayload {
  goldenScenarios: GoldenScenario[];
}

function AppContent() {
  const { lang } = useI18n();
  const isRu = lang === 'ru';

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [gmailAccessToken, setGmailAccessToken] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('email');
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [policies, setPolicies] = useState<PolicyDocument[]>([]);
  const [tasks, setTasks] = useState<PmTask[]>([]);
  const [products, setProducts] = useState<ProductItem[]>([]);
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
    if (!authReady || !user) {
      setPolicies([]);
      setTasks([]);
      setProducts([]);
      return;
    }

    let active = true;
    setWorkspaceLoading(true);
    setWorkspaceError(null);

    async function loadWorkspace(signedInUser: User) {
      try {
        const [workspace, bootstrapRes] = await Promise.all([
          ensureUserWorkspace(signedInUser, lang),
          fetch(`/api/bootstrap?lang=${lang}`).catch(() => null),
        ]);
        if (!active) return;

        setPolicies(workspace.policies);
        setTasks(workspace.tasks);
        setProducts(workspace.products);

        if (bootstrapRes && bootstrapRes.ok) {
          const data = (await bootstrapRes.json()) as BootstrapPayload;
          if (!active) return;
          setScenarios(data.goldenScenarios ?? []);
        }
      } catch (err) {
        if (active) {
          setWorkspaceError(
            err instanceof Error
              ? err.message
              : isRu
                ? 'Не удалось загрузить рабочее пространство.'
                : 'Could not load your saved workspace.'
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
  }, [authReady, user?.uid, lang]);

  const handleSignIn = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const result = await googleSignIn();
      setUser(result.user);
      setGmailAccessToken(result.accessToken);
      setActiveTab('email');
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : isRu
            ? 'Вход через Google отменен или завершился ошибкой.'
            : 'Google sign-in was cancelled or failed.';
      setAuthError(message);
    } finally {
      setSigningIn(false);
    }
  }, [isRu]);

  const handleConnectGmail = useCallback(async () => {
    setAuthError(null);
    try {
      const result = await connectGmail(lang);
      setUser(result.user);
      setGmailAccessToken(result.accessToken);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : isRu
            ? 'Не удалось подключить доступ к Gmail.'
            : 'Could not connect Gmail permissions.';
      setAuthError(message);
    }
  }, [isRu, lang]);

  const handleSignOut = useCallback(async () => {
    await logout();
    setUser(null);
    setGmailAccessToken(null);
    setSelectedScenarioId(null);
  }, []);

  const handleTokenExpired = useCallback(() => {
    clearAccessToken();
    setGmailAccessToken(null);
  }, []);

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
          <div className="mx-auto max-w-6xl px-6 pt-4">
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
                {isRu ? 'Закрыть' : 'Dismiss'}
              </button>
            </div>
          </div>
        )}

        {!authReady ? (
          <main className="mx-auto max-w-5xl px-6 py-12">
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
          <main className="mx-auto max-w-5xl px-6 py-12">
            <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
          </main>
        ) : workspaceError ? (
          <main className="mx-auto max-w-5xl px-6 py-12">
            <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
              {workspaceError}
            </div>
          </main>
        ) : (
          <main>
            {activeTab === 'rules' ? (
              <PoliciesView
                user={user}
                policies={policies}
                tasks={tasks}
                onPoliciesUpdated={setPolicies}
                onTasksUpdated={setTasks}
              />
            ) : activeTab === 'products' ? (
              <ProductsView
                user={user}
                products={products}
                onProductsUpdated={setProducts}
              />
            ) : (
              <WorkbenchView
                workspaceMode={activeTab}
                user={user}
                gmailAccessToken={gmailAccessToken}
                onConnectGmail={handleConnectGmail}
                onTokenExpired={handleTokenExpired}
                policies={policies}
                tasks={tasks}
                products={products}
                scenarios={scenarios}
                selectedScenarioId={selectedScenarioId}
                onSelectScenario={handleSelectScenario}
                onClearScenario={() => setSelectedScenarioId(null)}
              />
            )}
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
