import { useEffect, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { LandingPage } from './components/LandingPage.tsx';
import { PoliciesView } from './components/PoliciesView.tsx';
import { TopBar, type ActiveTab } from './components/TopBar.tsx';
import { WorkbenchView } from './components/WorkbenchView.tsx';
import type { GoldenScenario, PmTask, PolicyDocument } from './shared/types.ts';

interface BootstrapPayload {
  policies: PolicyDocument[];
  tasks: PmTask[];
  goldenScenarios: GoldenScenario[];
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [policies, setPolicies] = useState<PolicyDocument[]>([]);
  const [tasks, setTasks] = useState<PmTask[]>([]);
  const [scenarios, setScenarios] = useState<GoldenScenario[]>([]);
  const [selectedScenarioId, setSelectedScenarioId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch('/api/bootstrap');
        if (!res.ok) {
          throw new Error('Could not load workspace.');
        }
        const data = (await res.json()) as BootstrapPayload;
        if (!active) return;
        setPolicies(data.policies);
        setTasks(data.tasks);
        setScenarios(data.goldenScenarios);
        if (data.goldenScenarios.length > 0) {
          setSelectedScenarioId(data.goldenScenarios[0].id);
        }
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Connection error.');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  function handleSelectScenario(scenario: GoldenScenario) {
    setSelectedScenarioId(scenario.id);
    setActiveTab('reply');
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-slate-50 text-slate-900">
        <TopBar activeTab={activeTab} onSelectTab={setActiveTab} />

        {activeTab === 'home' ? (
          <main>
            <LandingPage
              onStartDrafting={() => setActiveTab('reply')}
              onOpenRules={() => setActiveTab('rules')}
            />
          </main>
        ) : loading ? (
          <main className="mx-auto max-w-5xl px-6 py-12">
            <div className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white" />
          </main>
        ) : loadError ? (
          <main className="mx-auto max-w-5xl px-6 py-12">
            <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
              {loadError}
            </div>
          </main>
        ) : (
          <main>
            {activeTab === 'reply' ? (
              <WorkbenchView
                scenarios={scenarios}
                selectedScenarioId={selectedScenarioId}
                onSelectScenario={handleSelectScenario}
                onClearScenario={() => setSelectedScenarioId(null)}
              />
            ) : (
              <PoliciesView
                policies={policies}
                tasks={tasks}
                onPoliciesUpdated={setPolicies}
                onTasksUpdated={setTasks}
              />
            )}
          </main>
        )}
      </div>
    </MotionConfig>
  );
}
