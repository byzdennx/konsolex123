import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Calendar,
  ClipboardList,
  DoorOpen,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { AuditLogsPanel } from './components/AuditLogsPanel';
import { AuthGate } from './components/AuthGate';
import { ExamRoomsPanel } from './components/ExamRoomsPanel';
import { MonitoringPanel } from './components/MonitoringPanel';
import { OverviewPanel } from './components/OverviewPanel';
import { QuestionBankPanel } from './components/QuestionBankPanel';
import { ResultsAnalyticsPanel } from './components/ResultsAnalyticsPanel';
import { SchedulePanel } from './components/SchedulePanel';
import { UsersStudentsPanel } from './components/UsersStudentsPanel';
import { WhitelistAccessPanel } from './components/WhitelistAccessPanel';
import { apiRequest } from './lib/api';
import type { StaffUser } from './types/myexam';

type NavTabId =
  | 'overview'
  | 'rooms'
  | 'schedule'
  | 'questions'
  | 'users'
  | 'monitoring'
  | 'results'
  | 'audit'
  | 'whitelist';

const NAV_ITEMS: Array<{ id: NavTabId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'overview', label: 'Ringkasan', icon: LayoutDashboard },
  { id: 'rooms', label: 'Ruang Ujian', icon: DoorOpen },
  { id: 'schedule', label: 'Jadwal Ujian', icon: Calendar },
  { id: 'questions', label: 'Bank Soal', icon: BookOpen },
  { id: 'users', label: 'Peserta & Akun', icon: Users },
  { id: 'monitoring', label: 'Monitoring Live', icon: Activity },
  { id: 'results', label: 'Hasil & Analisis', icon: BarChart3 },
  { id: 'audit', label: 'Log Audit', icon: ClipboardList },
  { id: 'whitelist', label: 'Minta & Kirim Izin', icon: KeyRound },
];

export default function App() {
  const [user, setUser] = useState<StaffUser | null>(null);
  const [needsSetup, setNeedsSetup] = useState<boolean>(false);
  const [booting, setBooting] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<NavTabId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    async function initAuth() {
      try {
        const status = await apiRequest<{ needsSetup: boolean }>('/api/auth/bootstrap-status');
        setNeedsSetup(status.needsSetup);
        if (!status.needsSetup) {
          try {
            const me = await apiRequest<{ user: StaffUser }>('/api/auth/me');
            setUser(me.user);
          } catch {
            setUser(null);
          }
        }
      } catch {
        setUser(null);
      } finally {
        setBooting(false);
      }
    }
    void initAuth();
  }, []);

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
    }
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F7F7F4] flex items-center justify-center text-sm text-[#5C5E57]">
        Memuat server MyExam...
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        needsSetup={needsSetup}
        onAuthenticated={(loggedUser) => {
          setNeedsSetup(false);
          setUser(loggedUser);
        }}
      />
    );
  }

  const activeLabel = NAV_ITEMS.find((n) => n.id === activeTab)?.label ?? 'Ringkasan';

  return (
    <div className="min-h-screen bg-[#F7F7F4] text-[#1C1D1A] flex">
      {/* Mobile Sidebar Overlay */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 bg-black/30 z-30 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Left Sidebar (248px) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-[248px] bg-white border-r border-[#E4E4DF] flex flex-col transition-transform duration-150 lg:static lg:translate-x-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 border-b border-[#E4E4DF] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#1F6B4E] text-white">
              <ShieldCheck className="w-4 h-4" />
            </span>
            <span className="text-base font-bold tracking-tight text-[#1C1D1A] whitespace-nowrap">
              MyExam
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden text-[#5C5E57] hover:text-[#1C1D1A]"
            aria-label="Tutup menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-[#1F6B4E] text-white'
                    : 'text-[#5C5E57] hover:bg-[#F2F2EE] hover:text-[#1C1D1A]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E4E4DF] text-xs text-[#5C5E57] space-y-1">
          <div className="font-medium text-[#1C1D1A] truncate">{user.fullName}</div>
          <div className="flex items-center justify-between">
            <span>{user.role === 'admin' ? 'Administrator' : 'Guru / Pengawas'}</span>
            <span className="font-mono">{user.username}</span>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract */}
        <header className="h-14 bg-white border-b border-[#E4E4DF] px-6 flex items-center justify-between gap-6 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden text-[#1C1D1A] p-1"
              aria-label="Buka menu navigasi"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-[#5C5E57]">MyExam Server</span>
              <span aria-hidden="true" className="text-[#5C5E57]">/</span>
              <span className="font-semibold text-[#1C1D1A] truncate">{activeLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline text-xs text-[#5C5E57] whitespace-nowrap">
              {user.fullName} · {user.role === 'admin' ? 'Admin' : 'Guru'}
            </span>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-3 py-1.5 text-xs font-medium text-[#1C1D1A] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
          {activeTab === 'overview' && (
            <OverviewPanel onNavigate={(tab) => setActiveTab(tab as NavTabId)} />
          )}
          {activeTab === 'rooms' && <ExamRoomsPanel userRole={user.role} />}
          {activeTab === 'schedule' && <SchedulePanel />}
          {activeTab === 'questions' && <QuestionBankPanel />}
          {activeTab === 'users' && (
            <UsersStudentsPanel currentRole={user.role} currentUserId={user.id} />
          )}
          {activeTab === 'monitoring' && <MonitoringPanel />}
          {activeTab === 'results' && <ResultsAnalyticsPanel userRole={user.role} />}
          {activeTab === 'audit' && <AuditLogsPanel />}
          {activeTab === 'whitelist' && <WhitelistAccessPanel />}
        </main>
      </div>
    </div>
  );
}
