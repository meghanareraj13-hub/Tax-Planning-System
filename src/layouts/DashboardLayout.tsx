import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Bot,
  Calculator,
  FileText,
  GitCompare,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  SlidersHorizontal,
  UserCircle,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext.tsx';
import { formatInr } from '../utils/format.ts';

export type WorkspaceTab =
  | 'dashboard'
  | 'income'
  | 'calculator'
  | 'comparison'
  | 'optimisation'
  | 'assistant'
  | 'reports'
  | 'profile';

interface DashboardLayoutProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  children: React.ReactNode;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'income', label: 'Income Sources', icon: IndianRupee },
  { id: 'calculator', label: 'Tax Calculator', icon: Calculator },
  { id: 'comparison', label: 'Regime Comparison', icon: GitCompare },
  { id: 'optimisation', label: 'Optimisation', icon: SlidersHorizontal },
  { id: 'assistant', label: 'AI Tax Assistant', icon: Bot },
  { id: 'reports', label: 'Financial Reports', icon: FileText },
  { id: 'profile', label: 'Profile & History', icon: UserCircle },
];

export default function DashboardLayout({
  activeTab,
  onSelectTab,
  children,
}: DashboardLayoutProps) {
  const { user, profile, calculations, logoutUser } = useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const latestCalc = calculations[0] || null;
  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab);

  // Real data-driven workspace alerts (zero fabricated notifications)
  const alerts: Array<{ title: string; detail: string }> = [];
  if (!latestCalc) {
    alerts.push({
      title: 'No calculation saved yet',
      detail: 'Run your first calculation to unlock comparison charts and AI advisory context.',
    });
  } else {
    if (latestCalc.result.unsupportedCategories.length > 0) {
      alerts.push({
        title: 'Unsupported category flagged',
        detail: `${latestCalc.result.unsupportedCategories[0].category} (${formatInr(
          latestCalc.result.unsupportedCategories[0].amount
        )}) requires manual CA review.`,
      });
    }
    const headroomItem = latestCalc.result.optimisationOpportunities.find(
      (o) => o.remainingHeadroom > 0
    );
    if (headroomItem) {
      alerts.push({
        title: `${headroomItem.section} headroom available`,
        detail: `${formatInr(headroomItem.remainingHeadroom)} remaining under statutory cap.`,
      });
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-slate-950 text-slate-200 shrink-0 border-r border-slate-800">
        <div className="h-16 px-6 flex items-center border-b border-slate-800">
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            Tax Saving Assistant
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-indigo-900 text-white'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800">
          <div className="mb-3 px-2">
            <p className="text-xs font-medium text-white truncate">{user?.fullName}</p>
            <p className="text-xs text-slate-400 truncate">{user?.email}</p>
          </div>
          <button
            onClick={logoutUser}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-900 hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[80vw] bg-slate-950 text-slate-200 flex flex-col h-full z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <span className="font-display text-base font-bold text-white">
                Tax Saving Assistant
              </span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white cursor-pointer"
                aria-label="Close navigation menu"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onSelectTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium cursor-pointer ${
                      active ? 'bg-indigo-900 text-white' : 'text-slate-300 hover:bg-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-800">
              <button
                onClick={logoutUser}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Workspace</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {activeNav?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-xs text-slate-500 font-mono">
              {profile?.defaultFy || 'FY 2025-26'}
            </span>

            {/* Real Notifications Popover */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((prev) => !prev)}
                className="relative p-2 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                aria-label="Workspace notifications"
              >
                <Bell className="w-4 h-4" />
                {alerts.length > 0 && (
                  <span className="sr-only">{alerts.length} alerts</span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-4 z-40">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                    <span className="text-xs font-semibold text-slate-900">Tax Alerts</span>
                    <button
                      onClick={() => setNotifOpen(false)}
                      className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                  {alerts.length === 0 ? (
                    <p className="text-xs text-slate-500 py-2">No pending alerts.</p>
                  ) : (
                    <div className="space-y-3">
                      {alerts.map((a, i) => (
                        <div key={i} className="text-xs">
                          <p className="font-semibold text-slate-900">{a.title}</p>
                          <p className="text-slate-600 mt-0.5">{a.detail}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              onClick={() => onSelectTab('profile')}
              className="flex items-center gap-2 text-xs font-medium text-slate-700 hover:text-slate-950 cursor-pointer whitespace-nowrap"
            >
              <BarChart3 className="w-4 h-4 text-indigo-800 hidden sm:inline" />
              <span>{user?.fullName.split(' ')[0]}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
