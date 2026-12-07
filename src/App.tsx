import { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext.tsx';
import DashboardLayout, { WorkspaceTab } from './layouts/DashboardLayout.tsx';
import AIAssistantPage from './pages/AIAssistantPage.tsx';
import AuthPage from './pages/AuthPage.tsx';
import DashboardPage from './pages/DashboardPage.tsx';
import DeductionOptimisationPage from './pages/DeductionOptimisationPage.tsx';
import IncomeManagementPage from './pages/IncomeManagementPage.tsx';
import LandingPage from './pages/LandingPage.tsx';
import ProfileHistoryPage from './pages/ProfileHistoryPage.tsx';
import RegimeComparisonPage from './pages/RegimeComparisonPage.tsx';
import ReportsPage from './pages/ReportsPage.tsx';
import TaxCalculatorPage from './pages/TaxCalculatorPage.tsx';

type ViewMode = 'landing' | 'auth' | 'workspace';

function AppRouter() {
  const { user } = useApp();
  const [view, setView] = useState<ViewMode>('landing');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('dashboard');

  // Protected route enforcement: never render workspace unless authenticated
  if (view === 'workspace' && user) {
    return (
      <DashboardLayout activeTab={activeTab} onSelectTab={setActiveTab}>
        {activeTab === 'dashboard' && <DashboardPage onNavigate={setActiveTab} />}
        {activeTab === 'income' && <IncomeManagementPage onNavigate={setActiveTab} />}
        {activeTab === 'calculator' && <TaxCalculatorPage />}
        {activeTab === 'comparison' && <RegimeComparisonPage onNavigate={setActiveTab} />}
        {activeTab === 'optimisation' && <DeductionOptimisationPage />}
        {activeTab === 'assistant' && <AIAssistantPage />}
        {activeTab === 'reports' && <ReportsPage />}
        {activeTab === 'profile' && <ProfileHistoryPage />}
      </DashboardLayout>
    );
  }

  if (view === 'auth' && !user) {
    return (
      <AuthPage
        initialMode={authMode}
        onBackHome={() => setView('landing')}
        onSuccess={() => {
          setActiveTab('dashboard');
          setView('workspace');
        }}
      />
    );
  }

  return (
    <LandingPage
      isAuthenticated={Boolean(user)}
      onNavigateAuth={(mode) => {
        setAuthMode(mode);
        setView('auth');
      }}
      onEnterWorkspace={() => {
        if (user) {
          setView('workspace');
        } else {
          setAuthMode('login');
          setView('auth');
        }
      }}
    />
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppRouter />
    </AppProvider>
  );
}
