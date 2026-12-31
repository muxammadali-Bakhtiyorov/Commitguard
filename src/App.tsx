import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { MotionConfig } from 'motion/react';
import { AgentsView } from './components/AgentsView.tsx';
import { ContactsView } from './components/ContactsView.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { LegalPage } from './components/LegalPages.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { StudioView } from './components/StudioView.tsx';
import { TopBar, type ActiveTab } from './components/TopBar.tsx';
import {
  clearAccessToken,
  connectGmail,
  googleSignIn,
  initAuth,
  logout,
} from './lib/firebase.ts';
import { clearInMemoryUserKeys } from './lib/keyVault.ts';
import {
  defaultAgentConfig,
  deleteOutreachLead,
  emptyOutreachProfile,
  ensureOutreachWorkspace,
  markUserGmailConnected,
  saveAgentConfig,
  saveOutreachCampaign,
  saveOutreachLead,
  saveOutreachLog,
  saveOutreachProfile,
} from './lib/firestoreStore.ts';
import {
  createGmailOutreachDraft,
  GmailAuthError,
  sendGmailOutreach,
} from './lib/gmailClient.ts';
import { I18nProvider, tr, useI18n } from './lib/i18n.tsx';
import type {
  AgentConfig,
  OutreachCampaign,
  OutreachLead,
  OutreachLogEntry,
  OutreachProfile,
} from './shared/types.ts';

function AppContent() {
  const { lang } = useI18n();

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [gmailAccessToken, setGmailAccessToken] = useState<string | null>(null);
  const [gmailLinked, setGmailLinked] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const [profile, setProfile] = useState<OutreachProfile>(() => emptyOutreachProfile());
  const [agentConfig, setAgentConfig] = useState<AgentConfig>(() => defaultAgentConfig());
  const [leads, setLeads] = useState<OutreachLead[]>([]);
  const [logs, setLogs] = useState<OutreachLogEntry[]>([]);

  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );

  const navigatePath = useCallback((nextPath: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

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
      clearInMemoryUserKeys();
      setProfile(emptyOutreachProfile());
      setAgentConfig(defaultAgentConfig());
      setLeads([]);
      setLogs([]);
      setGmailLinked(false);
      return;
    }

    let active = true;
    setWorkspaceLoading(true);
    setWorkspaceError(null);

    async function loadWorkspace(signedInUser: User) {
      try {
        const workspace = await ensureOutreachWorkspace(signedInUser, lang);
        if (!active) return;
        setProfile(workspace.profile);
        setAgentConfig(workspace.agentConfig);
        setLeads(workspace.leads);
        setLogs(workspace.logs);
        setGmailLinked(workspace.gmailLinked);
      } catch (err) {
        if (!active) return;
        setWorkspaceError(
          err instanceof Error
            ? err.message
            : tr(lang, {
                en: 'Could not load your saved workspace.',
                ru: 'Не удалось загрузить рабочее пространство.',
                uz: 'Ish maydoningizni yuklab bo‘lmadi.',
              })
        );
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
      setActiveTab('studio');
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Google sign-in was cancelled or failed.',
              ru: 'Вход через Google отменен или завершился ошибкой.',
              uz: 'Google orqali kirish bekor qilindi yoki xatolik yuz berdi.',
            })
      );
    } finally {
      setSigningIn(false);
    }
  }, [lang]);

  const handleSignOut = useCallback(async () => {
    clearInMemoryUserKeys();
    await logout();
    setUser(null);
    setGmailAccessToken(null);
    setGmailLinked(false);
    setActiveTab('studio');
  }, []);

  const handleConnectGmail = useCallback(async (): Promise<string | null> => {
    if (!user) return null;
    try {
      const result = await connectGmail(lang, { previouslyLinked: gmailLinked });
      setUser(result.user);
      setGmailAccessToken(result.accessToken);
      setGmailLinked(true);
      await markUserGmailConnected(result.user.uid);
      return result.accessToken;
    } catch (err) {
      setWorkspaceError(
        err instanceof Error
          ? err.message
          : tr(lang, {
              en: 'Could not connect Gmail.',
              ru: 'Не удалось подключить Gmail.',
              uz: 'Gmailni ulab bo‘lmadi.',
            })
      );
      return null;
    }
  }, [user, lang, gmailLinked]);

  const handleSaveProfile = useCallback(
    async (next: Partial<OutreachProfile>): Promise<OutreachProfile> => {
      if (!user) throw new Error('Sign in required.');
      const saved = await saveOutreachProfile(user.uid, next);
      setProfile(saved);
      return saved;
    },
    [user]
  );

  const handleSaveConfig = useCallback(
    async (next: Partial<AgentConfig>): Promise<AgentConfig> => {
      if (!user) throw new Error('Sign in required.');
      const saved = await saveAgentConfig(user.uid, next);
      setAgentConfig(saved);
      return saved;
    },
    [user]
  );

  const handleSaveCampaign = useCallback(
    async (campaign: Partial<OutreachCampaign>): Promise<OutreachCampaign> => {
      if (!user) throw new Error('Sign in required.');
      return saveOutreachCampaign(user.uid, campaign);
    },
    [user]
  );

  const handleSaveLead = useCallback(
    async (lead: Partial<OutreachLead>): Promise<OutreachLead> => {
      if (!user) throw new Error('Sign in required.');
      const saved = await saveOutreachLead(user.uid, lead);
      setLeads((prev) => {
        const exists = prev.some((item) => item.leadId === saved.leadId);
        if (exists) {
          return prev.map((item) => (item.leadId === saved.leadId ? saved : item));
        }
        return [saved, ...prev];
      });
      return saved;
    },
    [user]
  );

  const handleDeleteLead = useCallback(
    async (leadId: string): Promise<void> => {
      if (!user) return;
      await deleteOutreachLead(user.uid, leadId);
      setLeads((prev) => prev.filter((item) => item.leadId !== leadId));
    },
    [user]
  );

  const handleSaveGmailDraft = useCallback(
    async (lead: OutreachLead): Promise<OutreachLead> => {
      if (!user) throw new Error('Sign in required.');
      let token = gmailAccessToken;
      if (!token) {
        token = await handleConnectGmail();
      }
      if (!token) throw new Error('Gmail access token unavailable.');
      try {
        const draftRes = await createGmailOutreachDraft(
          token,
          {
            to: lead.email,
            subject: lead.draftSubject,
            body: lead.draftBody,
          },
          lang
        );
        const savedLead = await handleSaveLead({
          ...lead,
          status: 'gmail_draft',
          gmailDraftId: draftRes.id,
        });
        const log = await saveOutreachLog(user.uid, {
          leadId: savedLead.leadId,
          recipientEmail: savedLead.email,
          recipientName: savedLead.name,
          subject: savedLead.draftSubject || 'Outreach draft',
          action: 'gmail_draft',
          modelUsed: agentConfig.mode === 'single' ? agentConfig.primaryModel : agentConfig.writerModel,
        });
        setLogs((prev) => [log, ...prev]);
        return savedLead;
      } catch (err) {
        if (err instanceof GmailAuthError) {
          clearAccessToken();
          setGmailAccessToken(null);
        }
        throw err;
      }
    },
    [user, gmailAccessToken, handleConnectGmail, lang, handleSaveLead, agentConfig]
  );

  const handleSendLeadEmail = useCallback(
    async (lead: OutreachLead): Promise<OutreachLead> => {
      if (!user) throw new Error('Sign in required.');
      let token = gmailAccessToken;
      if (!token) {
        token = await handleConnectGmail();
      }
      if (!token) throw new Error('Gmail access token unavailable.');
      try {
        const sentRes = await sendGmailOutreach(
          token,
          {
            to: lead.email,
            subject: lead.draftSubject,
            body: lead.draftBody,
          },
          lang
        );
        const savedLead = await handleSaveLead({
          ...lead,
          status: 'sent',
          sentAt: new Date().toISOString(),
          gmailMessageId: sentRes.id,
        });
        const log = await saveOutreachLog(user.uid, {
          leadId: savedLead.leadId,
          recipientEmail: savedLead.email,
          recipientName: savedLead.name,
          subject: savedLead.draftSubject || 'Outreach email',
          action: 'sent',
          modelUsed: agentConfig.mode === 'single' ? agentConfig.primaryModel : agentConfig.writerModel,
        });
        setLogs((prev) => [log, ...prev]);
        return savedLead;
      } catch (err) {
        if (err instanceof GmailAuthError) {
          clearAccessToken();
          setGmailAccessToken(null);
        }
        throw err;
      }
    },
    [user, gmailAccessToken, handleConnectGmail, lang, handleSaveLead, agentConfig]
  );

  const handleCopyLeadEmail = useCallback(
    async (lead: OutreachLead): Promise<void> => {
      const formatted = lead.draftSubject
        ? `Subject: ${lead.draftSubject}\n\n${lead.draftBody}`
        : lead.draftBody;
      await navigator.clipboard.writeText(formatted);
      if (user) {
        const log = await saveOutreachLog(user.uid, {
          leadId: lead.leadId,
          recipientEmail: lead.email,
          recipientName: lead.name,
          subject: lead.draftSubject || 'Outreach email',
          action: 'copied',
          modelUsed: agentConfig.mode === 'single' ? agentConfig.primaryModel : agentConfig.writerModel,
        }).catch(() => null);
        if (log) setLogs((prev) => [log, ...prev]);
      }
    },
    [user, agentConfig]
  );

  if (pathname === '/privacy') {
    return <LegalPage page="privacy" onBack={() => navigatePath('/')} />;
  }
  if (pathname === '/terms') {
    return <LegalPage page="terms" onBack={() => navigatePath('/')} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopBar
        user={user}
        activeTab={activeTab}
        onSelectTab={(tab) => {
          setActiveTab(tab);
          if (tab !== 'contacts') setSelectedLeadId(null);
        }}
        onSignIn={() => void handleSignIn()}
        onSignOut={() => void handleSignOut()}
        signingIn={signingIn}
        contactsCount={leads.length}
      />

      {!authReady ? (
        <div className="flex min-h-[60vh] items-center justify-center">
          <p className="text-sm text-slate-500">
            {tr(lang, {
              en: 'Loading workspace...',
              ru: 'Загрузка рабочего пространства...',
              uz: 'Ish maydoni yuklanmoqda...',
            })}
          </p>
        </div>
      ) : !user ? (
        <LandingPage
          onSignIn={() => void handleSignIn()}
          signingIn={signingIn}
          authError={authError}
          onNavigatePath={navigatePath}
        />
      ) : workspaceLoading ? (
        <div className="flex min-h-[60vh] items-center justify-center">
          <p className="text-sm text-slate-500">
            {tr(lang, {
              en: 'Loading your profile and contacts...',
              ru: 'Загрузка профиля и контактов...',
              uz: 'Profil va kontaktlar yuklanmoqda...',
            })}
          </p>
        </div>
      ) : (
        <>
          {workspaceError && (
            <div className="mx-auto mt-4 max-w-5xl px-4 sm:px-6">
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                {workspaceError}
              </div>
            </div>
          )}

          <div className={activeTab === 'studio' ? '' : 'hidden'}>
            <StudioView
              existingLeads={leads}
              profile={profile}
              agentConfig={agentConfig}
              gmailConnected={Boolean(gmailAccessToken)}
              onConnectGmail={handleConnectGmail}
              onSaveCampaign={handleSaveCampaign}
              onSaveLead={handleSaveLead}
              onSaveProfile={handleSaveProfile}
              onSaveGmailDraft={handleSaveGmailDraft}
              onSendLeadEmail={handleSendLeadEmail}
              onCopyLeadEmail={handleCopyLeadEmail}
              onOpenContacts={(leadId) => {
                setSelectedLeadId(leadId ?? null);
                setActiveTab('contacts');
              }}
              onOpenProfile={() => setActiveTab('profile')}
              onOpenAgents={() => setActiveTab('agents')}
            />
          </div>

          {activeTab === 'contacts' && (
            <ContactsView
              leads={leads}
              profile={profile}
              agentConfig={agentConfig}
              gmailConnected={Boolean(gmailAccessToken)}
              initialLeadId={selectedLeadId}
              onConnectGmail={handleConnectGmail}
              onSaveLead={handleSaveLead}
              onDeleteLead={handleDeleteLead}
              onSaveGmailDraft={handleSaveGmailDraft}
              onSendLeadEmail={handleSendLeadEmail}
              onCopyLeadEmail={handleCopyLeadEmail}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              profile={profile}
              agentConfig={agentConfig}
              onSaveProfile={handleSaveProfile}
            />
          )}

          {activeTab === 'agents' && (
            <AgentsView
              agentConfig={agentConfig}
              logs={logs}
              gmailConnected={Boolean(gmailAccessToken)}
              gmailLinked={gmailLinked}
              onSaveConfig={handleSaveConfig}
              onConnectGmail={handleConnectGmail}
            />
          )}
        </>
      )}
    </div>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <I18nProvider>
        <AppContent />
      </I18nProvider>
    </MotionConfig>
  );
}

export default App;
