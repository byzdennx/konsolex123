import { useEffect, useState } from 'react';
import { Download, Trash2 } from 'lucide-react';
import * as XLSX from 'xlsx';
import { apiRequest } from '../lib/api';
import type {
  ExamResultRow,
  ExamRoom,
  ItemAnalysisRow,
  StaffRole,
  StudentRow,
  Subject,
} from '../types/myexam';

interface ResultsAnalyticsPanelProps {
  userRole: StaffRole;
}

export function ResultsAnalyticsPanel({ userRole }: ResultsAnalyticsPanelProps) {
  const [viewMode, setViewMode] = useState<'results' | 'items'>('results');
  const [results, setResults] = useState<ExamResultRow[]>([]);
  const [items, setItems] = useState<ItemAnalysisRow[]>([]);
  const [rooms, setRooms] = useState<ExamRoom[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);

  const [filterRoomId, setFilterRoomId] = useState('');
  const [filterSubjectId, setFilterSubjectId] = useState('');
  const [filterStudentId, setFilterStudentId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadFilters() {
    const [rRes, subRes, stRes] = await Promise.all([
      apiRequest<{ rooms: ExamRoom[] }>('/api/exam-rooms'),
      apiRequest<{ subjects: Subject[] }>('/api/subjects'),
      apiRequest<{ students: StudentRow[] }>('/api/students'),
    ]);
    setRooms(rRes.rooms);
    setSubjects(subRes.subjects);
    setStudents(stRes.students);
  }

  async function loadData() {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (filterRoomId) qs.set('exam_room_id', filterRoomId);
      if (filterSubjectId) qs.set('subject_id', filterSubjectId);
      if (filterStudentId) qs.set('student_id', filterStudentId);

      const itemQs = new URLSearchParams();
      if (filterRoomId) itemQs.set('exam_room_id', filterRoomId);
      if (filterSubjectId) itemQs.set('subject_id', filterSubjectId);

      const [resData, itemData] = await Promise.all([
        apiRequest<{ results: ExamResultRow[] }>(`/api/results?${qs.toString()}`),
        apiRequest<{ items: ItemAnalysisRow[] }>(`/api/analytics/item-analysis?${itemQs.toString()}`),
      ]);
      setResults(resData.results);
      setItems(itemData.items);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat data hasil ujian.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadFilters();
  }, []);

  useEffect(() => {
    void loadData();
  }, [filterRoomId, filterSubjectId, filterStudentId]);

  async function handleDeleteResult(sessionId: number) {
    setFeedback(null);
    try {
      await apiRequest(`/api/results/${sessionId}`, { method: 'DELETE' });
      setConfirmDeleteId(null);
      setFeedback({ type: 'ok', text: 'Nilai peserta dihapus dan dicatat di Log Audit.' });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus nilai.',
      });
    }
  }

  function handleExportExcel() {
    const rows = results.map((r) => ({
      NISN: r.nisn,
      Nama_Peserta: r.student_name,
      Kelas: r.class_name,
      Kode_Mapel: r.subject_code,
      Mata_Pelajaran: r.subject_name,
      Ruang_Ujian: r.room_title,
      Token: r.room_token,
      Benar: r.correct_count,
      Total_Soal: r.total_questions,
      Skor: r.score,
      Pelanggaran: r.violation_count,
      Status: r.status,
      Waktu_Selesai: r.submitted_at,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap_Nilai');
    XLSX.writeFile(wb, 'myexam_rekap_hasil.xlsx');
  }

  const avgScore =
    results.length > 0
      ? (results.reduce((acc, r) => acc + (r.score ?? 0), 0) / results.length).toFixed(2)
      : '0.00';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1D1A]">
            Rekapitulasi Hasil &amp; Analisis Butir Soal
          </h2>
          <p className="text-sm text-[#5C5E57] mt-0.5">
            Filter hasil berdasarkan Ruang Ujian, Mata Pelajaran, atau Siswa, serta evaluasi tingkat kesulitan soal.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-[#EAEAE4] rounded-lg">
            <button
              type="button"
              onClick={() => setViewMode('results')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                viewMode === 'results'
                  ? 'bg-white text-[#1C1D1A] shadow-xs'
                  : 'text-[#5C5E57] hover:text-[#1C1D1A]'
              }`}
            >
              Rekap Nilai ({results.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('items')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                viewMode === 'items'
                  ? 'bg-white text-[#1C1D1A] shadow-xs'
                  : 'text-[#5C5E57] hover:text-[#1C1D1A]'
              }`}
            >
              Analisis Butir Soal ({items.length})
            </button>
          </div>

          <button
            type="button"
            disabled={results.length === 0}
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1F6B4E] hover:bg-[#18553E] disabled:opacity-50 px-3.5 py-2 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor Excel</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-[#E4E4DF] rounded-lg p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
        <div>
          <label className="block text-xs font-medium text-[#5C5E57] mb-1">Filter Ruang Ujian</label>
          <select
            value={filterRoomId}
            onChange={(e) => setFilterRoomId(e.target.value)}
            className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-1.5 text-xs text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E]"
          >
            <option value="">Semua Ruangan</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.room_token} — {r.title}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-[#5C5E57] mb-1">Filter Mata Pelajaran</label>
          <select
            value={filterSubjectId}
            onChange={(e) => setFilterSubjectId(e.target.value)}
            className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-1.5 text-xs text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E]"
          >
            <option value="">Semua Mata Pelajaran</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>
        </div>
        {viewMode === 'results' && (
          <div>
            <label className="block text-xs font-medium text-[#5C5E57] mb-1">Filter Siswa</label>
            <select
              value={filterStudentId}
              onChange={(e) => setFilterStudentId(e.target.value)}
              className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-1.5 text-xs text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E]"
            >
              <option value="">Semua Siswa</option>
              {students.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name} ({st.class_name})
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="flex items-center justify-between md:justify-end gap-4 text-xs text-[#5C5E57]">
          <span>
            Rata-rata Skor:{' '}
            <strong className="font-mono text-sm text-[#1C1D1A] tabular-nums">{avgScore}</strong>
          </span>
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

      {viewMode === 'results' ? (
        <div className="bg-white border border-[#E4E4DF] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E4DF] bg-[#FAFAF8] text-xs font-medium text-[#5C5E57]">
                  <th className="py-2.5 px-5">Peserta</th>
                  <th className="py-2.5 px-4">Ruang &amp; Mapel</th>
                  <th className="py-2.5 px-4 text-right">Benar</th>
                  <th className="py-2.5 px-4 text-right">Skor</th>
                  <th className="py-2.5 px-4">Mode Nilai</th>
                  <th className="py-2.5 px-4">Selesai</th>
                  <th className="py-2.5 px-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4DF] text-sm">
                {loading && results.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[#5C5E57]">
                      Memuat hasil ujian...
                    </td>
                  </tr>
                ) : results.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-[#5C5E57]">
                      Belum ada hasil ujian pada filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  results.map((r) => (
                    <tr key={r.id} className="hover:bg-[#FAFAF8]">
                      <td className="py-3 px-5">
                        <div className="font-medium text-[#1C1D1A]">{r.student_name}</div>
                        <div className="text-xs text-[#5C5E57] font-mono">
                          {r.nisn} · {r.class_name}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#5C5E57]">
                        <div className="font-medium text-[#1C1D1A]">{r.room_title}</div>
                        <div>
                          {r.subject_code} · {r.subject_name}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                        {r.correct_count}/{r.total_questions}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-sm font-semibold tabular-nums text-[#1C1D1A]">
                        {r.score?.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#5C5E57]">
                        {r.show_result === 1 ? 'Tampil ke siswa' : 'Disembunyikan'}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-[#5C5E57] tabular-nums">
                        {r.submitted_at}
                      </td>
                      <td className="py-3 px-5 text-right">
                        {userRole === 'admin' &&
                          (confirmDeleteId === r.id ? (
                            <span className="inline-flex items-center gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => void handleDeleteResult(r.id)}
                                className="font-medium text-[#B91C1C] hover:underline cursor-pointer"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="text-[#5C5E57] hover:underline cursor-pointer"
                              >
                                Batal
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(r.id)}
                              className="text-[#5C5E57] hover:text-[#B91C1C] cursor-pointer"
                              title="Hapus hasil nilai (tercatat di audit)"
                            >
                              <Trash2 className="w-4 h-4 inline" />
                            </button>
                          ))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-white border border-[#E4E4DF] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E4E4DF] bg-[#FAFAF8] text-xs font-medium text-[#5C5E57]">
                  <th className="py-2.5 px-5">Butir Soal</th>
                  <th className="py-2.5 px-4">Kunci</th>
                  <th className="py-2.5 px-4 text-right">Dijawab</th>
                  <th className="py-2.5 px-4 text-right">Akurasi</th>
                  <th className="py-2.5 px-4">Tingkat Kesulitan</th>
                  <th className="py-2.5 px-5">Distribusi Jawaban</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4DF] text-sm">
                {items.map((item, idx) => (
                  <tr key={item.question_id} className="hover:bg-[#FAFAF8]">
                    <td className="py-3 px-5 max-w-md">
                      <div className="text-xs text-[#5C5E57]">
                        #{idx + 1} · {item.subject_name}
                      </div>
                      <div className="text-sm text-[#1C1D1A] line-clamp-2 mt-0.5">{item.prompt}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-[#15803D]">
                      {item.correct_answer.join(', ')}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {item.correct_attempts}/{item.total_attempts}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs font-semibold tabular-nums">
                      {item.correct_rate_pct}%
                    </td>
                    <td className="py-3 px-4 text-xs font-medium">
                      {item.difficulty === 'Mudah' && (
                        <span className="text-[#15803D]">Mudah</span>
                      )}
                      {item.difficulty === 'Sedang' && (
                        <span className="text-[#B45309]">Sedang</span>
                      )}
                      {item.difficulty === 'Sulit' && (
                        <span className="text-[#B91C1C]">Sulit</span>
                      )}
                      {item.difficulty === 'Belum Ada Data' && (
                        <span className="text-[#5C5E57]">Belum Ada Data</span>
                      )}
                    </td>
                    <td className="py-3 px-5 font-mono text-xs text-[#5C5E57]">
                      {Object.keys(item.option_counts).length === 0
                        ? '-'
                        : Object.entries(item.option_counts)
                            .map(([k, v]) => `${k}:${v}`)
                            .join(' · ')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
