import { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ExamRoom, MonitoringSession } from '../types/myexam';

function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function MonitoringPanel() {
  const [sessions, setSessions] = useState<MonitoringSession[]>([]);
  const [rooms, setRooms] = useState<ExamRoom[]>([]);
  const [filterRoomId, setFilterRoomId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  async function loadMonitoring() {
    try {
      const url = filterRoomId
        ? `/api/monitoring/sessions?exam_room_id=${encodeURIComponent(filterRoomId)}`
        : '/api/monitoring/sessions';
      const [sessRes, roomRes] = await Promise.all([
        apiRequest<{ sessions: MonitoringSession[] }>(url),
        apiRequest<{ rooms: ExamRoom[] }>('/api/exam-rooms'),
      ]);
      setSessions(sessRes.sessions);
      setRooms(roomRes.rooms);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat status monitoring.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadMonitoring();
    const timer = setInterval(() => {
      void loadMonitoring();
    }, 8000);
    return () => clearInterval(timer);
  }, [filterRoomId]);

  async function handleForceSubmit(sessionId: number, studentName: string) {
    setFeedback(null);
    try {
      await apiRequest(`/api/monitoring/sessions/${sessionId}/force-submit`, {
        method: 'POST',
      });
      setFeedback({
        type: 'ok',
        text: `Sesi ujian ${studentName} berhasil diselesaikan paksa dan dinilai.`,
      });
      await loadMonitoring();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal melakukan force submit.',
      });
    }
  }

  const onlineCount = sessions.filter((s) => s.connection_health === 'online').length;
  const disconnectedCount = sessions.filter((s) => s.connection_health === 'disconnected').length;
  const violationCount = sessions.filter((s) => s.violation_count > 0).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1D1A]">
            Monitoring Heartbeat &amp; Pengawasan Live
          </h2>
          <p className="text-sm text-[#5C5E57] mt-0.5">
            Deteksi otomatis perangkat terputus, sisa waktu (`remaining_seconds`), dan percobaan keluar aplikasi.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={filterRoomId}
            onChange={(e) => setFilterRoomId(e.target.value)}
            className="rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-xs text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E]"
          >
            <option value="">Semua Ruang Ujian</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.is_simulation === 1 ? `Simulasi — ${r.title}` : `${r.room_token} — ${r.title}`}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => void loadMonitoring()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-3.5 py-2 text-xs font-medium text-[#1C1D1A] cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      {/* Live Status Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-[#E4E4DF] rounded-lg p-4">
          <div className="text-xs font-medium text-[#5C5E57]">Peserta Online (Heartbeat &le; 35d)</div>
          <div className="mt-1.5 text-2xl font-semibold text-[#15803D] tabular-nums">
            {onlineCount}
          </div>
        </div>
        <div className="bg-white border border-[#E4E4DF] rounded-lg p-4">
          <div className="text-xs font-medium text-[#5C5E57]">Terputus (&gt; 75d tanpa sinyal)</div>
          <div className="mt-1.5 text-2xl font-semibold text-[#B91C1C] tabular-nums">
            {disconnectedCount}
          </div>
        </div>
        <div className="bg-white border border-[#E4E4DF] rounded-lg p-4">
          <div className="text-xs font-medium text-[#5C5E57]">Sesi dengan Peringatan Pelanggaran</div>
          <div className="mt-1.5 text-2xl font-semibold text-[#B45309] tabular-nums">
            {violationCount}
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-md border px-4 py-2.5 text-sm ${
            feedback.type === 'ok'
              ? 'border-[#15803D]/30 bg-[#15803D]/5 text-[#15803D]'
              : 'border-[#B91C1C]/30 bg-[#B91C1C]/5 text-[#B91C1C]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="bg-white border border-[#E4E4DF] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E4E4DF] bg-[#FAFAF8] text-xs font-medium text-[#5C5E57]">
                <th className="py-2.5 px-5">Peserta</th>
                <th className="py-2.5 px-4">Ruang Ujian</th>
                <th className="py-2.5 px-4">Koneksi Heartbeat</th>
                <th className="py-2.5 px-4 text-right">Sisa Waktu</th>
                <th className="py-2.5 px-4">Pelanggaran</th>
                <th className="py-2.5 px-4">Perangkat &amp; IP</th>
                <th className="py-2.5 px-5 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4DF] text-sm">
              {loading && sessions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#5C5E57]">
                    Memuat sesi peserta...
                  </td>
                </tr>
              ) : sessions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#5C5E57]">
                    Belum ada sesi peserta yang tercatat.
                  </td>
                </tr>
              ) : (
                sessions.map((s) => (
                  <tr key={s.id} className="hover:bg-[#FAFAF8]">
                    <td className="py-3 px-5">
                      <div className="font-medium text-[#1C1D1A]">{s.student_name}</div>
                      <div className="text-xs text-[#5C5E57] font-mono">
                        {s.nisn} · {s.class_name}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#5C5E57]">
                      <div className="font-mono font-semibold text-[#1C1D1A]">
                        {s.is_simulation === 1 ? 'Tanpa Token (Simulasi)' : s.room_token}
                      </div>
                      <div className="truncate max-w-[200px]">{s.room_title}</div>
                    </td>
                    <td className="py-3 px-4 text-xs font-medium">
                      {s.connection_health === 'online' && (
                        <span className="text-[#15803D]">
                          Online · {Math.max(0, s.seconds_since_heartbeat)}d lalu
                        </span>
                      )}
                      {s.connection_health === 'idle' && (
                        <span className="text-[#B45309]">
                          Lambat · {s.seconds_since_heartbeat}d lalu
                        </span>
                      )}
                      {s.connection_health === 'disconnected' && (
                        <span className="inline-flex items-center gap-1 text-[#B91C1C]">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Terputus ({s.seconds_since_heartbeat}d)</span>
                        </span>
                      )}
                      {s.connection_health === 'finished' && (
                        <span className="text-[#5C5E57]">
                          {s.status === 'force_submitted' ? 'Selesai Paksa' : 'Selesai'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#1C1D1A]">
                      {formatCountdown(s.remaining_seconds)}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {s.violation_count > 0 ? (
                        <div className="text-[#B91C1C] font-medium">
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <ShieldAlert className="w-3.5 h-3.5" />
                            {s.violation_count}/{s.max_violations}
                          </span>
                          {s.last_violation_reason && (
                            <div className="font-mono text-[11px] text-[#5C5E57]">
                              {s.last_violation_reason}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="font-mono text-[#5C5E57] tabular-nums">
                          0/{s.max_violations}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#5C5E57]">
                      <div>{s.device_info || 'Android App'}</div>
                      <div className="font-mono text-[11px]">{s.ip_address || '-'}</div>
                    </td>
                    <td className="py-3 px-5 text-right">
                      {s.status === 'in_progress' && (
                        <button
                          type="button"
                          onClick={() => void handleForceSubmit(s.id, s.student_name)}
                          className="rounded border border-[#B91C1C]/40 px-2.5 py-1 text-xs font-medium text-[#B91C1C] hover:bg-[#B91C1C]/5 cursor-pointer whitespace-nowrap"
                        >
                          Paksa Selesai
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
