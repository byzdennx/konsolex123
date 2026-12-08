import { useEffect, useState } from 'react';
import { Copy, Check, RefreshCw } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AuditLogRow, ExamRoom } from '../types/myexam';

interface OverviewResponse {
  stats: {
    activeRooms: number;
    totalRooms: number;
    totalQuestions: number;
    totalStudents: number;
    activeSessions: number;
    flaggedSessions: number;
    submittedToday: number;
  };
  recentAudit: AuditLogRow[];
}

interface OverviewPanelProps {
  onNavigate: (tab: string) => void;
}

export function OverviewPanel({ onNavigate }: OverviewPanelProps) {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [rooms, setRooms] = useState<ExamRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  async function loadOverview() {
    setLoading(true);
    setError(null);
    try {
      const [ov, rm] = await Promise.all([
        apiRequest<OverviewResponse>('/api/overview'),
        apiRequest<{ rooms: ExamRoom[] }>('/api/exam-rooms'),
      ]);
      setData(ov);
      setRooms(rm.rooms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat ringkasan server.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadOverview();
  }, []);

  function copyToken(token: string) {
    void navigator.clipboard?.writeText(token);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 1600);
  }

  if (loading && !data) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-[#E4E4DF] rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-[#E4E4DF] rounded-lg animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-[#B91C1C]/30 rounded-lg p-5 text-sm text-[#B91C1C]">
        {error}
      </div>
    );
  }

  const stats = data?.stats;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1D1A]">Ringkasan Operasional Server</h2>
          <p className="text-sm text-[#5C5E57] mt-0.5">
            Pantau ruang ujian aktif, sesi peserta langsung, dan aktivitas sistem sekolah.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="inline-flex items-center gap-2 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-3.5 py-2 text-xs font-medium text-[#1C1D1A] transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E4E4DF] rounded-lg p-5">
          <div className="text-xs font-medium text-[#5C5E57]">Ruang Ujian Aktif</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#1C1D1A] tabular-nums">
              {stats?.activeRooms ?? 0}
            </span>
            <span className="text-xs text-[#5C5E57] tabular-nums">
              dari {stats?.totalRooms ?? 0} ruangan
            </span>
          </div>
        </div>

        <div className="bg-white border border-[#E4E4DF] rounded-lg p-5">
          <div className="text-xs font-medium text-[#5C5E57]">Peserta Sedang Ujian</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#1C1D1A] tabular-nums">
              {stats?.activeSessions ?? 0}
            </span>
            <span className="text-xs text-[#5C5E57] tabular-nums">
              {stats?.flaggedSessions
                ? `${stats.flaggedSessions} ditandai`
                : 'Semua terpantau normal'}
            </span>
          </div>
        </div>

        <div className="bg-white border border-[#E4E4DF] rounded-lg p-5">
          <div className="text-xs font-medium text-[#5C5E57]">Bank Soal Objektif</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#1C1D1A] tabular-nums">
              {stats?.totalQuestions ?? 0}
            </span>
            <span className="text-xs text-[#5C5E57]">PG · PGK · Benar/Salah</span>
          </div>
        </div>

        <div className="bg-white border border-[#E4E4DF] rounded-lg p-5">
          <div className="text-xs font-medium text-[#5C5E57]">Sesi Selesai &amp; Terdaftar</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-semibold text-[#1C1D1A] tabular-nums">
              {stats?.submittedToday ?? 0}
            </span>
            <span className="text-xs text-[#5C5E57] tabular-nums">
              {stats?.totalStudents ?? 0} siswa aktif
            </span>
          </div>
        </div>
      </div>

      {/* Active & Scheduled Rooms Table */}
      <div className="bg-white border border-[#E4E4DF] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E4E4DF]">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1D1A]">Daftar Ruang Ujian</h3>
            <p className="text-xs text-[#5C5E57] mt-0.5">
              Bagikan token 6 karakter ke aplikasi Android peserta untuk memulai ujian.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('rooms')}
            className="text-xs font-medium text-[#1F6B4E] hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            Kelola Ruangan
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E4E4DF] bg-[#FAFAF8] text-xs font-medium text-[#5C5E57]">
                <th className="py-2.5 px-5">Ruang Ujian</th>
                <th className="py-2.5 px-4">Mata Pelajaran</th>
                <th className="py-2.5 px-4">Token</th>
                <th className="py-2.5 px-4 text-right">Durasi</th>
                <th className="py-2.5 px-4 text-right">Soal</th>
                <th className="py-2.5 px-4">Visibilitas Nilai</th>
                <th className="py-2.5 px-5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4DF] text-sm">
              {rooms.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-[#5C5E57]">
                    Belum ada ruang ujian. Buat ruang ujian baru melalui menu Ruang Ujian.
                  </td>
                </tr>
              ) : (
                rooms.map((room) => (
                  <tr key={room.id} className="hover:bg-[#FAFAF8] transition-colors">
                    <td className="py-2.5 px-5 font-medium text-[#1C1D1A]">{room.title}</td>
                    <td className="py-2.5 px-4 text-xs text-[#5C5E57]">
                      {room.subject_code} · {room.subject_name}
                    </td>
                    <td className="py-2.5 px-4">
                      {room.is_simulation === 1 ? (
                        <span className="font-mono text-xs text-[#5C5E57]">Tanpa Token</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => copyToken(room.room_token)}
                          className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#1C1D1A] hover:text-[#1F6B4E] cursor-pointer"
                          title="Salin token ruangan"
                        >
                          <span>{room.room_token}</span>
                          {copiedToken === room.room_token ? (
                            <Check className="w-3.5 h-3.5 text-[#15803D]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-[#5C5E57]" />
                          )}
                        </button>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-[#1C1D1A]">
                      {room.duration_minutes} mnt
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-[#1C1D1A]">
                      {room.question_count}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-[#5C5E57]">
                      {room.show_result === 1 ? 'Tampil otomatis' : 'Disembunyikan'}
                    </td>
                    <td className="py-2.5 px-5 text-xs font-medium">
                      {room.status === 'active' && (
                        <span className="text-[#15803D]">Aktif</span>
                      )}
                      {room.status === 'draft' && (
                        <span className="text-[#B45309]">Draf</span>
                      )}
                      {room.status === 'closed' && (
                        <span className="text-[#B91C1C]">Ditutup</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Audit Activity */}
      <div className="bg-white border border-[#E4E4DF] rounded-lg overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E4E4DF]">
          <h3 className="text-sm font-semibold text-[#1C1D1A]">Aktivitas Audit Terbaru</h3>
          <button
            type="button"
            onClick={() => onNavigate('audit')}
            className="text-xs font-medium text-[#1F6B4E] hover:underline cursor-pointer whitespace-nowrap shrink-0"
          >
            Lihat Semua Log
          </button>
        </div>
        <div className="divide-y divide-[#E4E4DF]">
          {(data?.recentAudit ?? []).length === 0 ? (
            <div className="px-5 py-6 text-center text-xs text-[#5C5E57]">
              Belum ada aktivitas audit tercatat.
            </div>
          ) : (
            (data?.recentAudit ?? []).map((log) => (
              <div
                key={log.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2 text-[#1C1D1A]">
                  <span className="font-mono font-medium">{log.action}</span>
                  <span aria-hidden="true" className="text-[#5C5E57]">·</span>
                  <span className="text-[#5C5E57]">
                    {log.actor_username} ({log.actor_type})
                  </span>
                  <span aria-hidden="true" className="text-[#5C5E57]">·</span>
                  <span className="text-[#5C5E57]">
                    {log.resource_type}
                    {log.resource_id ? ` #${log.resource_id}` : ''}
                  </span>
                </div>
                <div className="font-mono text-[#5C5E57] tabular-nums">
                  {log.ip_address} · {log.created_at}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
