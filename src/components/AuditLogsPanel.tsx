import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { AuditLogRow } from '../types/myexam';

export function AuditLogsPanel() {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [actorFilter, setActorFilter] = useState('');
  const [loading, setLoading] = useState(true);

  async function loadLogs() {
    setLoading(true);
    try {
      const qs = actorFilter ? `?actor_type=${encodeURIComponent(actorFilter)}` : '';
      const res = await apiRequest<{ logs: AuditLogRow[] }>(`/api/audit-logs${qs}`);
      setLogs(res.logs);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadLogs();
  }, [actorFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1D1A]">Log Audit Aktivitas Server</h2>
          <p className="text-sm text-[#5C5E57] mt-0.5">
            Rekam jejak perubahan soal, penghapusan nilai, login gagal, dan blokir rate-limit.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <select
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
            className="rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-xs text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E]"
          >
            <option value="">Semua Aktor</option>
            <option value="staff">Staf (Admin/Guru)</option>
            <option value="student">Peserta Ujian</option>
            <option value="system">Sistem &amp; Keamanan</option>
          </select>
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-3.5 py-2 text-xs font-medium text-[#1C1D1A] cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Segarkan</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-[#E4E4DF] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E4E4DF] bg-[#FAFAF8] text-xs font-medium text-[#5C5E57]">
                <th className="py-2.5 px-5">Waktu (UTC)</th>
                <th className="py-2.5 px-4">Aktor</th>
                <th className="py-2.5 px-4">Aksi</th>
                <th className="py-2.5 px-4">Sumber Daya</th>
                <th className="py-2.5 px-4">Detail</th>
                <th className="py-2.5 px-5 text-right">Alamat IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4DF] text-xs">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#5C5E57]">
                    Memuat log audit...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#5C5E57]">
                    Belum ada log audit tercatat.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#FAFAF8]">
                    <td className="py-2.5 px-5 font-mono text-[#5C5E57] tabular-nums whitespace-nowrap">
                      {log.created_at}
                    </td>
                    <td className="py-2.5 px-4 text-[#1C1D1A]">
                      <span className="font-medium">{log.actor_username}</span>
                      <span className="text-[#5C5E57]"> · {log.actor_type}</span>
                    </td>
                    <td className="py-2.5 px-4 font-mono font-medium text-[#1C1D1A]">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 text-[#5C5E57]">
                      {log.resource_type}
                      {log.resource_id ? ` #${log.resource_id}` : ''}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] text-[#5C5E57] max-w-xs truncate">
                      {log.details_json}
                    </td>
                    <td className="py-2.5 px-5 text-right font-mono text-[#5C5E57] tabular-nums">
                      {log.ip_address}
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
