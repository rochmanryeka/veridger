import { MobileShell } from './components/MobileShell';
import { LoginGateScreen } from './features/auth/LoginGateScreen';
import { HomeScreen } from './features/home/HomeScreen';
import { PlansScreen } from './features/plans/PlansScreen';
import { ReportsScreen } from './features/reports/ReportsScreen';
import { SettingsSheet } from './features/settings/SettingsSheet';
import { SyncQueueSheet } from './features/sync/SyncQueueSheet';
import { TransactionSheet } from './features/transactions/TransactionSheet';
import { TransactionsScreen } from './features/transactions/TransactionsScreen';
import { VoiceCaptureSheet } from './features/voice/VoiceCaptureSheet';
import { AppProvider, useApp } from './store/AppContext';

function VeridgerAppContent() {
  const { ready, session, activeTab } = useApp();

  if (!ready) {
    return (
      <div
        className="flex min-h-[100dvh] items-center justify-center text-[13px] font-medium"
        style={{ backgroundColor: 'var(--v-bg)', color: 'var(--v-ink-muted)' }}
      >
        Memuat Veridger...
      </div>
    );
  }

  if (!session) {
    return <LoginGateScreen />;
  }

  return (
    <MobileShell>
      {activeTab === 'home' && <HomeScreen />}
      {activeTab === 'transactions' && <TransactionsScreen />}
      {activeTab === 'reports' && <ReportsScreen />}
      {activeTab === 'plans' && <PlansScreen />}

      <TransactionSheet />
      <VoiceCaptureSheet />
      <SyncQueueSheet />
      <SettingsSheet />
    </MobileShell>
  );
}

export default function App() {
  return (
    <AppProvider>
      <VeridgerAppContent />
    </AppProvider>
  );
}
