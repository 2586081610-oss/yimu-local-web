import React from 'react';
import { LedgerProvider, useLedger } from './store/LedgerContext';
import { LeftNavRail } from './components/LeftNavRail';
import { HomeView } from './views/HomeView';
import { StatsView } from './views/StatsView';
import { SearchView } from './views/SearchView';
import { ConservationView } from './views/ConservationView';
import { AutoRulesModal } from './components/modals/AutoRulesModal';
import { BudgetModal } from './components/modals/BudgetModal';
import { CycleTemplatesModal } from './components/modals/CycleTemplatesModal';
import { ImportWorkbenchModal } from './components/modals/ImportWorkbenchModal';
import { ImportBatchesModal, PreferencesModal } from './components/modals/SettingsModals';
import { CategoryManagementModal } from './components/modals/CategoryManagementModal';
import { BatchReimburseModal } from './components/modals/BatchReimburseModal';

const AppShell: React.FC = () => {
  const {
    activeNav,
    toast,
    rulesModalOpen,
    setRulesModalOpen,
    budgetModalOpen,
    setBudgetModalOpen,
    cycleModalOpen,
    setCycleModalOpen,
  } = useLedger();

  return (
    <div className="w-screen h-screen flex overflow-hidden bg-[var(--bk-bg)] text-[var(--bk-text-1)]">
      <LeftNavRail />
      <main className="flex-1 h-full flex overflow-hidden min-w-0">
        {activeNav === 'home' && <HomeView />}
        {activeNav === 'stats' && <StatsView />}
        {activeNav === 'search' && <SearchView />}
        {activeNav === 'ecosystem' && <ConservationView />}
      </main>

      {/* Modals */}
      <ImportWorkbenchModal />
      <PreferencesModal />
      <ImportBatchesModal />
      <CategoryManagementModal />
      <BatchReimburseModal />
      <AutoRulesModal open={rulesModalOpen} onClose={() => setRulesModalOpen(false)} />
      <BudgetModal open={budgetModalOpen} onClose={() => setBudgetModalOpen(false)} />
      <CycleTemplatesModal open={cycleModalOpen} onClose={() => setCycleModalOpen(false)} />

      {/* Toast Notification */}
      {toast && (
        <div
          className="fixed top-4 right-5 z-[100] px-4 py-2.5 rounded-[10px] shadow-lg text-xs font-medium text-white transition-all"
          style={{
            backgroundColor:
              toast.type === 'error'
                ? '#FB5655'
                : toast.type === 'success'
                ? '#48ab93'
                : '#1f2329',
          }}
        >
          {toast.message}
        </div>
      )}
    </div>
  );
};

export function App() {
  return (
    <LedgerProvider>
      <AppShell />
    </LedgerProvider>
  );
}

export default App;
