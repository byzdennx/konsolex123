import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Download, FileSpreadsheet, Info, Plus, Trash2, Upload } from 'lucide-react';
import * as XLSX from 'xlsx';
import { apiRequest } from '../lib/api';
import type { ExamRoom, QuestionItem, QuestionType, Subject } from '../types/myexam';

const TYPE_LABELS: Record<QuestionType, string> = {
  multiple_choice: 'Pilihan Ganda',
  complex_multiple_choice: 'Pilihan Ganda Kompleks',
  true_false: 'Benar / Salah',
};

export function QuestionBankPanel() {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [rooms, setRooms] = useState<ExamRoom[]>([]);
  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [filterRoomId, setFilterRoomId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // New question form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [subjectId, setSubjectId] = useState<number>(0);
  const [examRoomId, setExamRoomId] = useState<number>(0);
  const [questionType, setQuestionType] = useState<QuestionType>('multiple_choice');
  const [prompt, setPrompt] = useState('');
  const [points, setPoints] = useState(10);
  const [optA, setOptA] = useState('');
  const [optB, setOptB] = useState('');
  const [optC, setOptC] = useState('');
  const [optD, setOptD] = useState('');
  const [correctAnswers, setCorrectAnswers] = useState<string[]>(['A']);

  // Bulk import state
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkJsonText, setBulkJsonText] = useState('');
  const [bulkRoomId, setBulkRoomId] = useState<number>(0);
  const [bulkSubjectId, setBulkSubjectId] = useState<number>(0);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  async function loadData() {
    setLoading(true);
    try {
      const qUrl = filterRoomId
        ? `/api/questions?exam_room_id=${encodeURIComponent(filterRoomId)}`
        : '/api/questions';
      const [subRes, roomRes, qRes] = await Promise.all([
        apiRequest<{ subjects: Subject[] }>('/api/subjects'),
        apiRequest<{ rooms: ExamRoom[] }>('/api/exam-rooms'),
        apiRequest<{ questions: QuestionItem[] }>(qUrl),
      ]);
      setSubjects(subRes.subjects);
      setRooms(roomRes.rooms);
      setQuestions(qRes.questions);

      if (subRes.subjects.length > 0 && subjectId === 0) {
        setSubjectId(subRes.subjects[0].id);
        setBulkSubjectId(subRes.subjects[0].id);
      }
      const regularRooms = roomRes.rooms.filter((r) => r.is_simulation !== 1);
      if (regularRooms.length > 0 && examRoomId === 0) {
        setExamRoomId(regularRooms[0].id);
        setBulkRoomId(regularRooms[0].id);
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat bank soal.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
  }, [filterRoomId]);

  function toggleCorrectAnswer(id: string) {
    if (questionType === 'multiple_choice' || questionType === 'true_false') {
      setCorrectAnswers([id]);
    } else {
      setCorrectAnswers((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    }
  }

  async function handleCreateQuestion(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);

    const options =
      questionType === 'true_false'
        ? [
            { id: 'true', text: 'Benar' },
            { id: 'false', text: 'Salah' },
          ]
        : [
            { id: 'A', text: optA },
            { id: 'B', text: optB },
            ...(optC.trim() ? [{ id: 'C', text: optC }] : []),
            ...(optD.trim() ? [{ id: 'D', text: optD }] : []),
          ];

    try {
      await apiRequest('/api/questions', {
        method: 'POST',
        body: JSON.stringify({
          subject_id: subjectId,
          exam_room_id: examRoomId || null,
          question_type: questionType,
          prompt,
          options,
          correct_answer: correctAnswers,
          points,
        }),
      });
      setPrompt('');
      setOptA('');
      setOptB('');
      setOptC('');
      setOptD('');
      setShowCreateForm(false);
      setFeedback({ type: 'ok', text: 'Soal objektif berhasil ditambahkan.' });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan soal.',
      });
    }
  }

  async function handleDeleteQuestion(id: number) {
    setFeedback(null);
    try {
      await apiRequest(`/api/questions/${id}`, { method: 'DELETE' });
      setFeedback({ type: 'ok', text: 'Soal dihapus dari bank soal.' });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus soal.',
      });
    }
  }

  function downloadExcelTemplate() {
    const sampleRows = [
      {
        question_type: 'multiple_choice',
        prompt: 'Hasil dari 12 x 8 adalah...',
        option_a: '84',
        option_b: '96',
        option_c: '108',
        option_d: '92',
        correct_answer: 'B',
        points: 10,
      },
      {
        question_type: 'complex_multiple_choice',
        prompt: 'Pilih bilangan prima di bawah 10:',
        option_a: '2',
        option_b: '4',
        option_c: '5',
        option_d: '7',
        correct_answer: 'A,C,D',
        points: 15,
      },
      {
        question_type: 'true_false',
        prompt: 'Jakarta adalah ibu kota Provinsi DKI Jakarta.',
        option_a: 'Benar',
        option_b: 'Salah',
        option_c: '',
        option_d: '',
        correct_answer: 'true',
        points: 10,
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Soal');
    XLSX.writeFile(wb, 'myexam_template_soal.xlsx');
  }

  async function handleExcelFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer);
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet);

      const converted = rows.map((r) => {
        const qType = String(r.question_type || 'multiple_choice').trim().toLowerCase();
        const ansRaw = String(r.correct_answer || '').trim();
        const ansList = ansRaw
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);

        if (qType === 'true_false') {
          return {
            question_type: 'true_false',
            prompt: String(r.prompt || ''),
            options: [
              { id: 'true', text: 'Benar' },
              { id: 'false', text: 'Salah' },
            ],
            correct_answer: ansList,
            points: Number(r.points || 10),
          };
        }

        const opts = [
          { id: 'A', text: String(r.option_a || '') },
          { id: 'B', text: String(r.option_b || '') },
          ...(r.option_c ? [{ id: 'C', text: String(r.option_c) }] : []),
          ...(r.option_d ? [{ id: 'D', text: String(r.option_d) }] : []),
        ].filter((o) => o.text.trim().length > 0);

        return {
          question_type: qType,
          prompt: String(r.prompt || ''),
          options: opts,
          correct_answer: ansList,
          points: Number(r.points || 10),
        };
      });

      setBulkJsonText(JSON.stringify(converted, null, 2));
      setFeedback({
        type: 'ok',
        text: `Berhasil membaca ${converted.length} baris dari Excel/CSV ke payload JSON. Klik Kirim ke /bulk untuk menyimpan.`,
      });
    } catch {
      setFeedback({
        type: 'err',
        text: 'Gagal membaca file Excel/CSV. Pastikan kolom sesuai template.',
      });
    }
  }

  async function handleBulkSubmit() {
    setFeedback(null);
    setBulkSubmitting(true);
    try {
      const parsed = JSON.parse(bulkJsonText);
      const questionsArray = Array.isArray(parsed) ? parsed : parsed.questions;
      const res = await apiRequest<{
        inserted: number;
        skipped: number;
        errors: Array<{ row: number; reason: string }>;
      }>('/api/questions/bulk', {
        method: 'POST',
        body: JSON.stringify({
          subject_id: bulkSubjectId,
          exam_room_id: bulkRoomId || null,
          questions: questionsArray,
        }),
      });
      setShowBulkModal(false);
      setBulkJsonText('');
      setFeedback({
        type: res.inserted > 0 ? 'ok' : 'err',
        text: `Bulk import selesai: ${res.inserted} soal tersimpan, ${res.skipped} dilewati.${
          res.errors.length > 0 ? ` Contoh error baris ${res.errors[0].row}: ${res.errors[0].reason}` : ''
        }`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Payload JSON bulk tidak valid.',
      });
    } finally {
      setBulkSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1D1A]">Bank Soal &amp; Editor Ujian</h2>
          <p className="text-sm text-[#5C5E57] mt-0.5">
            Kelola soal objektif dan impor massal dari Excel/CSV melalui endpoint `/api/questions/bulk`.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setShowBulkModal((v) => !v);
              setShowCreateForm(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-3.5 py-2 text-xs font-medium text-[#1C1D1A] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#1F6B4E]" />
            <span>Import Massal (Excel/JSON)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowCreateForm((v) => !v);
              setShowBulkModal(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1F6B4E] hover:bg-[#18553E] px-4 py-2 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Soal</span>
          </button>
        </div>
      </div>

      {/* Explicit Policy Notice: Objective-Only / No Essay */}
      <div className="bg-white border border-[#E4E4DF] rounded-lg px-4 py-3 flex items-start gap-3 text-xs text-[#5C5E57]">
        <Info className="w-4 h-4 text-[#1F6B4E] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong className="text-[#1C1D1A]">Mode Soal Objektif Terkunci:</strong> Tipe soal Esai/Uraian
          dinonaktifkan secara permanen di server maupun editor karena keyboard perangkat klien dikunci
          selama sesi ujian berlangsung untuk mencegah kecurangan. Hanya{' '}
          <span className="font-medium text-[#1C1D1A]">
            Pilihan Ganda, Pilihan Ganda Kompleks, dan Benar/Salah
          </span>{' '}
          yang diterima.
        </p>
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

      {/* Bulk Import Panel */}
      {showBulkModal && (
        <div className="bg-white border border-[#E4E4DF] rounded-lg p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#1C1D1A]">
                Import Soal Massal (`POST /api/questions/bulk`)
              </h3>
              <p className="text-xs text-[#5C5E57] mt-0.5">
                Unggah file `.xlsx`/`.csv` untuk dikonversi ke JSON di browser, atau tempel payload JSON langsung.
              </p>
            </div>
            <button
              type="button"
              onClick={downloadExcelTemplate}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-3 py-1.5 text-xs font-medium text-[#1C1D1A] cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Unduh Template Excel</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Mata Pelajaran Target</label>
              <select
                value={bulkSubjectId}
                onChange={(e) => setBulkSubjectId(Number(e.target.value))}
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
              >
                {subjects.length === 0 ? (
                  <option value={0}>Belum ada mata pelajaran</option>
                ) : (
                  subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Ruang Ujian Target</label>
              <select
                value={bulkRoomId}
                onChange={(e) => setBulkRoomId(Number(e.target.value))}
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
              >
                <option value={0}>Bank Soal Umum (Otomatis masuk Simulasi)</option>
                {rooms
                  .filter((r) => r.is_simulation !== 1)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.room_token} — {r.title}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">
                Pilih File Excel (.xlsx / .csv)
              </label>
              <label className="flex items-center gap-2 rounded-md border border-dashed border-[#B8B8B0] bg-[#FAFAF8] px-3 py-2 text-xs text-[#1C1D1A] hover:border-[#1F6B4E] cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#1F6B4E]" />
                <span>Pilih berkas spreadsheet...</span>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleExcelFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5C5E57] mb-1">
              Payload JSON (Hasil Konversi Excel / Input Manual)
            </label>
            <textarea
              rows={7}
              value={bulkJsonText}
              onChange={(e) => setBulkJsonText(e.target.value)}
              placeholder='[{"question_type":"multiple_choice","prompt":"2+2=?","options":[{"id":"A","text":"3"},{"id":"B","text":"4"}],"correct_answer":["B"],"points":10}]'
              className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#1F6B4E]"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowBulkModal(false)}
              className="rounded-md border border-[#D4D4CE] px-3.5 py-1.5 text-xs font-medium text-[#5C5E57] hover:bg-[#F2F2EE] cursor-pointer"
            >
              Tutup
            </button>
            <button
              type="button"
              disabled={bulkSubmitting || !bulkJsonText.trim()}
              onClick={() => void handleBulkSubmit()}
              className="rounded-md bg-[#1F6B4E] hover:bg-[#18553E] disabled:opacity-60 px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
            >
              {bulkSubmitting ? 'Mengimpor...' : 'Kirim ke /api/questions/bulk'}
            </button>
          </div>
        </div>
      )}

      {/* Single Question Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateQuestion}
          className="bg-white border border-[#E4E4DF] rounded-lg p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-[#1C1D1A]">Tambah Soal Objektif Baru</h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Mata Pelajaran</label>
              <select
                value={subjectId}
                onChange={(e) => setSubjectId(Number(e.target.value))}
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
              >
                {subjects.length === 0 ? (
                  <option value={0}>Belum ada mata pelajaran</option>
                ) : (
                  subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Ruang Ujian</label>
              <select
                value={examRoomId}
                onChange={(e) => setExamRoomId(Number(e.target.value))}
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
              >
                <option value={0}>Bank Soal Umum (Otomatis masuk Simulasi)</option>
                {rooms
                  .filter((r) => r.is_simulation !== 1)
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.room_token} — {r.title}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Tipe Soal (Objektif)</label>
              <select
                value={questionType}
                onChange={(e) => {
                  const next = e.target.value as QuestionType;
                  setQuestionType(next);
                  setCorrectAnswers(next === 'true_false' ? ['true'] : ['A']);
                }}
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
              >
                <option value="multiple_choice">Pilihan Ganda</option>
                <option value="complex_multiple_choice">Pilihan Ganda Kompleks</option>
                <option value="true_false">Benar / Salah</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Bobot Poin</label>
              <input
                type="number"
                min={1}
                max={1000}
                value={points}
                onChange={(e) => setPoints(Number(e.target.value))}
                className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#1F6B4E]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#5C5E57] mb-1">Pertanyaan</label>
            <textarea
              required
              rows={3}
              maxLength={4000}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Tuliskan teks pertanyaan di sini..."
              className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
            />
          </div>

          {questionType === 'true_false' ? (
            <div className="flex items-center gap-6">
              <span className="text-xs font-medium text-[#5C5E57]">Kunci Jawaban:</span>
              {['true', 'false'].map((val) => (
                <label key={val} className="inline-flex items-center gap-2 text-sm cursor-pointer">
                  <input
                    type="radio"
                    name="tf-answer"
                    checked={correctAnswers.includes(val)}
                    onChange={() => setCorrectAnswers([val])}
                    className="accent-[#1F6B4E]"
                  />
                  <span>{val === 'true' ? 'Benar' : 'Salah'}</span>
                </label>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {[
                { id: 'A', val: optA, set: setOptA, req: true },
                { id: 'B', val: optB, set: setOptB, req: true },
                { id: 'C', val: optC, set: setOptC, req: false },
                { id: 'D', val: optD, set: setOptD, req: false },
              ].map((opt) => (
                <div key={opt.id} className="flex items-center gap-2.5">
                  <input
                    type={questionType === 'complex_multiple_choice' ? 'checkbox' : 'radio'}
                    name="mc-correct"
                    checked={correctAnswers.includes(opt.id)}
                    onChange={() => toggleCorrectAnswer(opt.id)}
                    title={`Tandai opsi ${opt.id} sebagai kunci jawaban`}
                    className="accent-[#1F6B4E] h-4 w-4 shrink-0"
                  />
                  <span className="font-mono text-xs font-semibold w-5 text-[#5C5E57]">{opt.id}.</span>
                  <input
                    type="text"
                    required={opt.req}
                    maxLength={1000}
                    value={opt.val}
                    onChange={(e) => opt.set(e.target.value)}
                    placeholder={`Teks opsi ${opt.id}`}
                    className="w-full rounded-md border border-[#D4D4CE] px-3 py-1.5 text-sm focus:outline-none focus:border-[#1F6B4E]"
                  />
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="rounded-md border border-[#D4D4CE] px-3.5 py-1.5 text-xs font-medium text-[#5C5E57] hover:bg-[#F2F2EE] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#1F6B4E] hover:bg-[#18553E] px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
            >
              Simpan Soal
            </button>
          </div>
        </form>
      )}

      {/* Filter & Questions List */}
      <div className="bg-white border border-[#E4E4DF] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E4DF] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#1C1D1A]">
            Daftar Soal ({questions.length})
          </h3>
          <select
            value={filterRoomId}
            onChange={(e) => setFilterRoomId(e.target.value)}
            className="rounded-md border border-[#D4D4CE] bg-white px-3 py-1.5 text-xs text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E]"
          >
            <option value="">Semua Ruang Ujian</option>
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.is_simulation === 1 ? `Simulasi — ${r.title}` : `${r.room_token} — ${r.title}`}
              </option>
            ))}
          </select>
        </div>

        <div className="divide-y divide-[#E4E4DF]">
          {loading && questions.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#5C5E57]">Memuat soal...</div>
          ) : questions.length === 0 ? (
            <div className="py-8 text-center text-sm text-[#5C5E57]">
              Belum ada soal pada filter ini. Tambahkan soal atau gunakan Import Massal.
            </div>
          ) : (
            questions.map((q, idx) => (
              <div key={q.id} className="px-5 py-4 hover:bg-[#FAFAF8] transition-colors">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#5C5E57]">
                      <span className="font-mono font-semibold text-[#1C1D1A]">#{idx + 1}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#1F6B4E]">{TYPE_LABELS[q.question_type]}</span>
                      <span aria-hidden="true">·</span>
                      <span>{q.subject_code}</span>
                      {q.room_title && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{q.room_title}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{q.points} poin</span>
                    </div>
                    <p className="text-sm text-[#1C1D1A] leading-relaxed">{q.prompt}</p>
                    <div className="pt-1 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                      {q.options.map((opt) => {
                        const isCorrect = q.correct_answer.includes(opt.id);
                        return (
                          <span
                            key={opt.id}
                            className={
                              isCorrect ? 'font-semibold text-[#15803D]' : 'text-[#5C5E57]'
                            }
                          >
                            <span className="font-mono">{opt.id}.</span> {opt.text}
                            {isCorrect && ' (Kunci)'}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteQuestion(q.id)}
                    className="text-[#5C5E57] hover:text-[#B91C1C] cursor-pointer shrink-0"
                    title="Hapus soal"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
