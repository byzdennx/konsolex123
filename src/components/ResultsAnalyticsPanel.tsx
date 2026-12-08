import { useEffect, useMemo, useState } from 'react';
import { Download, Save, Trash2 } from 'lucide-react';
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

type ScoreCategoryKey = 'merah' | 'orange' | 'kuning' | 'biru' | 'hijau';

interface ScoreCategoryMeta {
  key: ScoreCategoryKey;
  colorName: string;
  rangeLabel: string;
  meaning: string;
  textClass: string;
  boxClass: string;
  swatchClass: string;
}

const SCORE_CATEGORIES: Record<ScoreCategoryKey, ScoreCategoryMeta> = {
  merah: {
    key: 'merah',
    colorName: 'Merah',
    rangeLabel: '0–20',
    meaning: 'Sangat Kurang',
    textClass: 'text-[#B91C1C]',
    boxClass: 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]',
    swatchClass: 'bg-[#DC2626]',
  },
  orange: {
    key: 'orange',
    colorName: 'Orange',
    rangeLabel: '21–74',
    meaning: 'Belum Tuntas',
    textClass: 'text-[#C2410C]',
    boxClass: 'border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]',
    swatchClass: 'bg-[#EA580C]',
  },
  kuning: {
    key: 'kuning',
    colorName: 'Kuning',
    rangeLabel: '75–80',
    meaning: 'Cukup',
    textClass: 'text-[#A16207]',
    boxClass: 'border-[#FEF08A] bg-[#FEFCE8] text-[#A16207]',
    swatchClass: 'bg-[#CA8A04]',
  },
  biru: {
    key: 'biru',
    colorName: 'Biru',
    rangeLabel: '81–90',
    meaning: 'Baik',
    textClass: 'text-[#1D4ED8]',
    boxClass: 'border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]',
    swatchClass: 'bg-[#2563EB]',
  },
  hijau: {
    key: 'hijau',
    colorName: 'Hijau',
    rangeLabel: '91–100',
    meaning: 'Sangat Baik',
    textClass: 'text-[#15803D]',
    boxClass: 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D]',
    swatchClass: 'bg-[#16A34A]',
  },
};

const CATEGORY_ORDER: ScoreCategoryKey[] = ['merah', 'orange', 'kuning', 'biru', 'hijau'];

function getScoreCategory(rawScore: number | null | undefined): ScoreCategoryMeta {
  const score = Number.isFinite(rawScore) ? Number(rawScore) : 0;
  if (score <= 20) return SCORE_CATEGORIES.merah;
  if (score < 75) return SCORE_CATEGORIES.orange;
  if (score <= 80) return SCORE_CATEGORIES.kuning;
  if (score <= 90) return SCORE_CATEGORIES.biru;
  return SCORE_CATEGORIES.hijau;
}

function sanitizeSheetName(name: string, usedNames: Set<string>): string {
  const cleaned = name
    .replace(/[:\\/?*[\]]/g, ' ')
    .trim()
    .slice(0, 31) || 'Tanpa_Kelas';
  let candidate = cleaned;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const suffix = `_${counter}`;
    candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
    counter += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

export function ResultsAnalyticsPanel({ userRole }: ResultsAnalyticsPanelProps) {
  const [viewMode, setViewMode] = useState<'results' | 'items'>('results');
  const [results, setResults] = useState<ExamResultRow[]>([]);
  const [items, setItems] = useState<ItemAnalysisRow[]>([]);
  const [rooms, setRooms] = useState<ExamRoom[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [students, setStudents] = useState<StudentRow[]>([]);
  const [classes, setClasses] = useState<string[]>([]);

  const [filterRoomId, setFilterRoomId] = useState('');
  const [filterSubjectId, setFilterSubjectId] = useState('');
  const [filterClassName, setFilterClassName] = useState('');
  const [filterStudentId, setFilterStudentId] = useState('');
  const [filterCategory, setFilterCategory] = useState<ScoreCategoryKey | ''>('');

  const [kkmValue, setKkmValue] = useState<number>(75);
  const [savingKkm, setSavingKkm] = useState(false);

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
      if (filterClassName) qs.set('class_name', filterClassName);
      if (filterStudentId) qs.set('student_id', filterStudentId);

      const itemQs = new URLSearchParams();
      if (filterRoomId) itemQs.set('exam_room_id', filterRoomId);
      if (filterSubjectId) itemQs.set('subject_id', filterSubjectId);
      if (filterClassName) itemQs.set('class_name', filterClassName);

      const [resData, itemData] = await Promise.all([
        apiRequest<{ results: ExamResultRow[]; kkm?: number; classes?: string[] }>(
          `/api/results?${qs.toString()}`
        ),
        apiRequest<{ items: ItemAnalysisRow[] }>(`/api/analytics/item-analysis?${itemQs.toString()}`),
      ]);
      setResults(resData.results);
      setItems(itemData.items);
      if (typeof resData.kkm === 'number') {
        setKkmValue(resData.kkm);
      }
      if (Array.isArray(resData.classes)) {
        setClasses(resData.classes);
      }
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
  }, [filterRoomId, filterSubjectId, filterClassName, filterStudentId]);

  const classOptions = useMemo(() => {
    const set = new Set<string>(classes);
    for (const st of students) {
      if (st.class_name) set.add(st.class_name);
    }
    for (const r of results) {
      if (r.class_name) set.add(r.class_name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [classes, students, results]);

  const visibleStudents = useMemo(() => {
    if (!filterClassName) return students;
    return students.filter((s) => s.class_name === filterClassName);
  }, [students, filterClassName]);

  const filteredResults = useMemo(() => {
    if (!filterCategory) return results;
    return results.filter((r) => getScoreCategory(r.score).key === filterCategory);
  }, [results, filterCategory]);

  const categoryCounts = useMemo(() => {
    const counts: Record<ScoreCategoryKey, number> = {
      merah: 0,
      orange: 0,
      kuning: 0,
      biru: 0,
      hijau: 0,
    };
    for (const r of results) {
      counts[getScoreCategory(r.score).key] += 1;
    }
    return counts;
  }, [results]);

  const kkmStats = useMemo(() => {
    const total = filteredResults.length;
    if (total === 0) {
      return { total: 0, passed: 0, below: 0, passRate: '0.0', avg: '0.00' };
    }
    const passed = filteredResults.filter((r) => (r.score ?? 0) >= kkmValue).length;
    const sum = filteredResults.reduce((acc, r) => acc + (r.score ?? 0), 0);
    return {
      total,
      passed,
      below: total - passed,
      passRate: ((passed / total) * 100).toFixed(1),
      avg: (sum / total).toFixed(2),
    };
  }, [filteredResults, kkmValue]);

  async function handleSaveKkm() {
    setFeedback(null);
    if (!Number.isFinite(kkmValue) || kkmValue < 0 || kkmValue > 100) {
      setFeedback({ type: 'err', text: 'Nilai KKM harus berada pada rentang 0 sampai 100.' });
      return;
    }
    setSavingKkm(true);
    try {
      const res = await apiRequest<{ kkm: number }>('/api/settings/kkm', {
        method: 'PUT',
        body: JSON.stringify({ kkm: kkmValue }),
      });
      setKkmValue(res.kkm);
      setFeedback({ type: 'ok', text: `Nilai KKM (${res.kkm}) berhasil disimpan.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan nilai KKM.',
      });
    } finally {
      setSavingKkm(false);
    }
  }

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

  function mapResultToExcelRow(r: ExamResultRow) {
    const score = Number(r.score ?? 0);
    const diff = Math.round((score - kkmValue) * 100) / 100;
    const category = getScoreCategory(score);
    return {
      NISN: r.nisn,
      Nama_Peserta: r.student_name,
      Kelas: r.class_name,
      Kode_Mapel: r.subject_code,
      Mata_Pelajaran: r.subject_name,
      Ruang_Ujian: r.room_title,
      Token: r.is_simulation === 1 ? 'Tanpa Token (Simulasi)' : r.room_token,
      Benar: r.correct_count,
      Total_Soal: r.total_questions,
      Nilai_Ujian: score,
      Nilai_KKM: kkmValue,
      Selisih_KKM: diff,
      Status_KKM: score >= kkmValue ? 'Tuntas (>= KKM)' : 'Di Bawah KKM (< KKM)',
      Kategori_Warna: `${category.colorName} (${category.rangeLabel})`,
      Predikat_Kategori: category.meaning,
      Pelanggaran: r.violation_count,
      Status_Sesi: r.status,
      Waktu_Selesai: r.submitted_at,
    };
  }

  function handleExportAllData() {
    if (filteredResults.length === 0) return;
    const rows = filteredResults.map(mapResultToExcelRow);
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Semua_Data');
    XLSX.writeFile(wb, 'myexam_rekap_all_data.xlsx');
  }

  function handleExportPerClass() {
    if (filteredResults.length === 0) return;
    const grouped = new Map<string, ExamResultRow[]>();
    for (const r of filteredResults) {
      const key = r.class_name || 'Tanpa_Kelas';
      const arr = grouped.get(key) ?? [];
      arr.push(r);
      grouped.set(key, arr);
    }

    const sortedClasses = Array.from(grouped.keys()).sort((a, b) => a.localeCompare(b));
    const wb = XLSX.utils.book_new();
    const usedSheetNames = new Set<string>();

    // Summary sheet per class
    const summaryRows = sortedClasses.map((cls) => {
      const list = grouped.get(cls) ?? [];
      const avg =
        list.length > 0
          ? Math.round((list.reduce((s, r) => s + (r.score ?? 0), 0) / list.length) * 100) / 100
          : 0;
      const tuntas = list.filter((r) => (r.score ?? 0) >= kkmValue).length;
      return {
        Kelas: cls,
        Jumlah_Peserta: list.length,
        Nilai_KKM: kkmValue,
        Rata_Rata: avg,
        Tuntas_KKM: tuntas,
        Belum_Tuntas: list.length - tuntas,
        Persentase_Tuntas: list.length > 0 ? `${((tuntas / list.length) * 100).toFixed(1)}%` : '0%',
        Merah_0_20: list.filter((r) => getScoreCategory(r.score).key === 'merah').length,
        Orange_21_74: list.filter((r) => getScoreCategory(r.score).key === 'orange').length,
        Kuning_75_80: list.filter((r) => getScoreCategory(r.score).key === 'kuning').length,
        Biru_81_90: list.filter((r) => getScoreCategory(r.score).key === 'biru').length,
        Hijau_91_100: list.filter((r) => getScoreCategory(r.score).key === 'hijau').length,
      };
    });

    const summarySheetName = sanitizeSheetName('Ringkasan_Per_Kelas', usedSheetNames);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), summarySheetName);

    for (const cls of sortedClasses) {
      const classRows = (grouped.get(cls) ?? []).map(mapResultToExcelRow);
      const sheetName = sanitizeSheetName(cls, usedSheetNames);
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(classRows), sheetName);
    }

    const fileName = filterClassName
      ? `myexam_rekap_kelas_${filterClassName.replace(/[^a-zA-Z0-9_-]+/g, '_')}.xlsx`
      : 'myexam_rekap_per_kelas.xlsx';
    XLSX.writeFile(wb, fileName);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1D1A]">
            Rekapitulasi Hasil &amp; Analisis Butir Soal
          </h2>
          <p className="text-sm text-[#5C5E57] mt-0.5">
            Filter hasil berdasarkan Ruang Ujian, Mapel, Kelas, atau Siswa, bandingkan dengan nilai KKM, serta ekspor Excel.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
              Rekap Nilai ({filteredResults.length})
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
            disabled={filteredResults.length === 0}
            onClick={handleExportAllData}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1F6B4E] hover:bg-[#18553E] disabled:opacity-50 px-3.5 py-2 text-xs font-medium text-white cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor Excel (All Data)</span>
          </button>

          <button
            type="button"
            disabled={filteredResults.length === 0}
            onClick={handleExportPerClass}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#1F6B4E] bg-white hover:bg-[#F2F2EE] disabled:opacity-50 px-3.5 py-2 text-xs font-medium text-[#1F6B4E] cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Ekspor Excel (Per Kelas)</span>
          </button>
        </div>
      </div>

      {/* Filters + KKM Control Bar */}
      <div className="bg-white border border-[#E4E4DF] rounded-lg p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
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
                {r.is_simulation === 1 ? `Simulasi — ${r.title}` : `${r.room_token} — ${r.title}`}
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

        <div>
          <label className="block text-xs font-medium text-[#5C5E57] mb-1">Filter Kelas</label>
          <select
            value={filterClassName}
            onChange={(e) => {
              setFilterClassName(e.target.value);
              setFilterStudentId('');
            }}
            className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-1.5 text-xs text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E]"
          >
            <option value="">Semua Kelas</option>
            {classOptions.map((cls) => (
              <option key={cls} value={cls}>
                {cls}
              </option>
            ))}
          </select>
        </div>

        {viewMode === 'results' ? (
          <div>
            <label className="block text-xs font-medium text-[#5C5E57] mb-1">Filter Siswa</label>
            <select
              value={filterStudentId}
              onChange={(e) => setFilterStudentId(e.target.value)}
              className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-1.5 text-xs text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E]"
            >
              <option value="">Semua Siswa</option>
              {visibleStudents.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.full_name} ({st.class_name})
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="text-xs text-[#5C5E57] py-1.5">
            Menampilkan <strong className="font-mono text-[#1C1D1A] tabular-nums">{items.length}</strong> butir soal
          </div>
        )}

        <div>
          <label htmlFor="kkm-input" className="block text-xs font-medium text-[#5C5E57] mb-1">
            Nilai KKM Sekolah (0–100)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id="kkm-input"
              type="number"
              min={0}
              max={100}
              step={1}
              value={kkmValue}
              onChange={(e) => setKkmValue(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
              className="w-full rounded-md border border-[#D4D4CE] bg-white px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E]"
            />
            <button
              type="button"
              disabled={savingKkm}
              onClick={() => void handleSaveKkm()}
              className="inline-flex items-center gap-1 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] disabled:opacity-50 px-2.5 py-1.5 text-xs font-medium text-[#1C1D1A] cursor-pointer whitespace-nowrap shrink-0"
              title="Simpan Nilai KKM"
            >
              <Save className="w-3.5 h-3.5 text-[#1F6B4E]" />
              <span>Simpan</span>
            </button>
          </div>
        </div>
      </div>

      {/* Ringkasan KKM & 5 Kategori Nilai Khusus */}
      {viewMode === 'results' && (
        <div className="bg-white border border-[#E4E4DF] rounded-lg p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4 text-[#5C5E57]">
              <span>
                Rata-rata Skor:{' '}
                <strong className="font-mono text-sm text-[#1C1D1A] tabular-nums">{kkmStats.avg}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Tuntas KKM (&ge; <span className="font-mono tabular-nums">{kkmValue}</span>):{' '}
                <strong className="font-mono text-sm text-[#15803D] tabular-nums">
                  {kkmStats.passed}/{kkmStats.total} ({kkmStats.passRate}%)
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Di Bawah KKM:{' '}
                <strong className="font-mono text-sm text-[#B91C1C] tabular-nums">
                  {kkmStats.below}
                </strong>
              </span>
            </div>

            {filterCategory && (
              <button
                type="button"
                onClick={() => setFilterCategory('')}
                className="text-xs font-medium text-[#1F6B4E] hover:underline cursor-pointer"
              >
                Tampilkan Semua Kategori
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            {CATEGORY_ORDER.map((key) => {
              const meta = SCORE_CATEGORIES[key];
              const isSelected = filterCategory === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilterCategory((prev) => (prev === key ? '' : key))}
                  className={`text-left rounded-md border px-3 py-2 transition-colors cursor-pointer ${
                    isSelected
                      ? meta.boxClass
                      : 'border-[#E4E4DF] bg-[#FAFAF8] hover:bg-[#F2F2EE] text-[#1C1D1A]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                      <span className={`inline-block w-2.5 h-2.5 rounded-xs shrink-0 ${meta.swatchClass}`} />
                      <span>
                        {meta.colorName} ({meta.rangeLabel})
                      </span>
                    </span>
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {categoryCounts[key]}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#5C5E57] mt-0.5">{meta.meaning}</div>
                </button>
              );
            })}
          </div>
        </div>
      )}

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
                  <th className="py-2.5 px-5">Peserta &amp; Kelas</th>
                  <th className="py-2.5 px-4">Ruang &amp; Mapel</th>
                  <th className="py-2.5 px-4 text-right">Benar</th>
                  <th className="py-2.5 px-4 text-right">Nilai</th>
                  <th className="py-2.5 px-4 text-right">Pembanding KKM ({kkmValue})</th>
                  <th className="py-2.5 px-4">Kategori Nilai</th>
                  <th className="py-2.5 px-4">Selesai</th>
                  <th className="py-2.5 px-5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4DF] text-sm">
                {loading && results.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-[#5C5E57]">
                      Memuat hasil ujian...
                    </td>
                  </tr>
                ) : filteredResults.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-[#5C5E57]">
                      Belum ada hasil ujian pada filter yang dipilih.
                    </td>
                  </tr>
                ) : (
                  filteredResults.map((r) => {
                    const score = Number(r.score ?? 0);
                    const diff = score - kkmValue;
                    const isPassed = score >= kkmValue;
                    const category = getScoreCategory(score);

                    return (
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
                          {score.toFixed(2)}
                        </td>
                        <td className="py-3 px-4 text-right text-xs">
                          <div
                            className={`font-mono font-semibold tabular-nums ${
                              isPassed ? 'text-[#15803D]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {diff >= 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)}
                          </div>
                          <div className="text-[11px] text-[#5C5E57]">
                            {isPassed ? 'Tuntas KKM' : 'Di Bawah KKM'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 font-medium whitespace-nowrap ${category.boxClass}`}
                          >
                            <span className={`inline-block w-2 h-2 rounded-xs ${category.swatchClass}`} />
                            <span>
                              {category.colorName} ({category.rangeLabel}) · {category.meaning}
                            </span>
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-[#5C5E57] tabular-nums whitespace-nowrap">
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
                    );
                  })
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
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#5C5E57]">
                      Belum ada butir soal atau jawaban peserta untuk dianalisis.
                    </td>
                  </tr>
                ) : (
                  items.map((item, idx) => (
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
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
