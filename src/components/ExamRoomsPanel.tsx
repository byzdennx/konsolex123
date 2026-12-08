import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Eye, EyeOff, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ExamRoom, StaffRole, Subject } from '../types/myexam';

interface ExamRoomsPanelProps {
  userRole: StaffRole;
}

export function ExamRoomsPanel({ userRole }: ExamRoomsPanelProps) {
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [rooms, setRooms] = useState<ExamRoom[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  // Subject form
  const [showSubjectForm, setShowSubjectForm] = useState(false);
  const [subCode, setSubCode] = useState('');
  const [subName, setSubName] = useState('');
  const [subGrade, setSubGrade] = useState('Kelas XII');

  // Room form
  const [showRoomForm, setShowRoomForm] = useState(false);
  const [roomSubjectId, setRoomSubjectId] = useState<number>(0);
  const [roomTitle, setRoomTitle] = useState('');
  const [roomDuration, setRoomDuration] = useState(60);
  const [roomMaxViolations, setRoomMaxViolations] = useState(3);
  const [roomShowResult, setRoomShowResult] = useState(false);
  const [roomStatus, setRoomStatus] = useState<'draft' | 'active' | 'closed'>('active');
  const [confirmDeleteRoomId, setConfirmDeleteRoomId] = useState<number | null>(null);

  async function loadAll() {
    setLoading(true);
    try {
      const [subRes, roomRes] = await Promise.all([
        apiRequest<{ subjects: Subject[] }>('/api/subjects'),
        apiRequest<{ rooms: ExamRoom[] }>('/api/exam-rooms'),
      ]);
      setSubjects(subRes.subjects);
      setRooms(roomRes.rooms);
      if (subRes.subjects.length > 0 && roomSubjectId === 0) {
        setRoomSubjectId(subRes.subjects[0].id);
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memuat data ruangan.',
      });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  async function handleCreateSubject(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/subjects', {
        method: 'POST',
        body: JSON.stringify({ code: subCode, name: subName, grade_level: subGrade }),
      });
      setSubCode('');
      setSubName('');
      setShowSubjectForm(false);
      setFeedback({ type: 'ok', text: 'Mata pelajaran berhasil ditambahkan.' });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menambah mata pelajaran.',
      });
    }
  }

  async function handleCreateRoom(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    try {
      await apiRequest('/api/exam-rooms', {
        method: 'POST',
        body: JSON.stringify({
          subject_id: roomSubjectId,
          title: roomTitle,
          duration_minutes: roomDuration,
          max_violations: roomMaxViolations,
          show_result: roomShowResult,
          status: roomStatus,
        }),
      });
      setRoomTitle('');
      setShowRoomForm(false);
      setFeedback({ type: 'ok', text: 'Ruang ujian baru berhasil dibuat.' });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat ruang ujian.',
      });
    }
  }

  async function patchRoom(roomId: number, payload: Record<string, unknown>, message: string) {
    setFeedback(null);
    try {
      await apiRequest(`/api/exam-rooms/${roomId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setFeedback({ type: 'ok', text: message });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui ruang ujian.',
      });
    }
  }

  async function handleDeleteRoom(roomId: number) {
    setFeedback(null);
    try {
      await apiRequest(`/api/exam-rooms/${roomId}`, { method: 'DELETE' });
      setConfirmDeleteRoomId(null);
      setFeedback({ type: 'ok', text: 'Ruang ujian berhasil dihapus.' });
      await loadAll();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menghapus ruang ujian.',
      });
    }
  }

  function copyToken(token: string) {
    void navigator.clipboard?.writeText(token);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 1600);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#1C1D1A]">Ruang Ujian &amp; Mata Pelajaran</h2>
          <p className="text-sm text-[#5C5E57] mt-0.5">
            Atur jadwal, token masuk ruangan, durasi pengerjaan, dan kebijakan visibilitas nilai.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setShowSubjectForm((v) => !v);
              setShowRoomForm(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-3.5 py-2 text-xs font-medium text-[#1C1D1A] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah Mapel</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowRoomForm((v) => !v);
              setShowSubjectForm(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-md bg-[#1F6B4E] hover:bg-[#18553E] px-4 py-2 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Buat Ruang Ujian</span>
          </button>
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

      {showSubjectForm && (
        <form
          onSubmit={handleCreateSubject}
          className="bg-white border border-[#E4E4DF] rounded-lg p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-[#1C1D1A]">Tambah Mata Pelajaran Baru</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Kode Mapel</label>
              <input
                type="text"
                required
                maxLength={24}
                placeholder="FIS-XII"
                value={subCode}
                onChange={(e) => setSubCode(e.target.value.toUpperCase())}
                className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm font-mono focus:outline-none focus:border-[#1F6B4E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Nama Mata Pelajaran</label>
              <input
                type="text"
                required
                maxLength={100}
                placeholder="Fisika Peminatan"
                value={subName}
                onChange={(e) => setSubName(e.target.value)}
                className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Tingkat / Kelas</label>
              <input
                type="text"
                required
                maxLength={40}
                placeholder="Kelas XII"
                value={subGrade}
                onChange={(e) => setSubGrade(e.target.value)}
                className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowSubjectForm(false)}
              className="rounded-md border border-[#D4D4CE] px-3.5 py-1.5 text-xs font-medium text-[#5C5E57] hover:bg-[#F2F2EE] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#1F6B4E] hover:bg-[#18553E] px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
            >
              Simpan Mapel
            </button>
          </div>
        </form>
      )}

      {showRoomForm && (
        <form
          onSubmit={handleCreateRoom}
          className="bg-white border border-[#E4E4DF] rounded-lg p-5 space-y-4"
        >
          <h3 className="text-sm font-semibold text-[#1C1D1A]">Buat Ruang Ujian Baru</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Judul Sesi Ujian</label>
              <input
                type="text"
                required
                maxLength={140}
                placeholder="Penilaian Harian 1 - Aljabar Linear"
                value={roomTitle}
                onChange={(e) => setRoomTitle(e.target.value)}
                className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Mata Pelajaran</label>
              <select
                required
                value={roomSubjectId}
                onChange={(e) => setRoomSubjectId(Number(e.target.value))}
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
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Status Awal</label>
              <select
                value={roomStatus}
                onChange={(e) => setRoomStatus(e.target.value as 'draft' | 'active' | 'closed')}
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#1F6B4E]"
              >
                <option value="active">Aktif (Langsung Dibuka)</option>
                <option value="draft">Draf (Terjadwal)</option>
                <option value="closed">Ditutup</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Durasi (Menit)</label>
              <input
                type="number"
                min={5}
                max={360}
                value={roomDuration}
                onChange={(e) => setRoomDuration(Number(e.target.value))}
                className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#1F6B4E]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#5C5E57] mb-1">Batas Pelanggaran</label>
              <input
                type="number"
                min={1}
                max={20}
                value={roomMaxViolations}
                onChange={(e) => setRoomMaxViolations(Number(e.target.value))}
                className="w-full rounded-md border border-[#D4D4CE] px-3 py-2 text-sm font-mono tabular-nums focus:outline-none focus:border-[#1F6B4E]"
              />
            </div>
            <div className="md:col-span-2 flex items-center pt-5">
              <label className="inline-flex items-center gap-2.5 text-sm text-[#1C1D1A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={roomShowResult}
                  onChange={(e) => setRoomShowResult(e.target.checked)}
                  className="h-4 w-4 accent-[#1F6B4E] rounded"
                />
                <span>Tampilkan skor otomatis ke peserta setelah selesai (`show_result=true`)</span>
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowRoomForm(false)}
              className="rounded-md border border-[#D4D4CE] px-3.5 py-1.5 text-xs font-medium text-[#5C5E57] hover:bg-[#F2F2EE] cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              className="rounded-md bg-[#1F6B4E] hover:bg-[#18553E] px-4 py-1.5 text-xs font-medium text-white cursor-pointer"
            >
              Buat Ruang Ujian
            </button>
          </div>
        </form>
      )}

      {/* Exam Rooms Table */}
      <div className="bg-white border border-[#E4E4DF] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E4DF] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#1C1D1A]">
            Ruang Ujian Terdaftar ({rooms.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E4E4DF] bg-[#FAFAF8] text-xs font-medium text-[#5C5E57]">
                <th className="py-2.5 px-5">Judul &amp; Mapel</th>
                <th className="py-2.5 px-4">Token</th>
                <th className="py-2.5 px-4 text-right">Durasi</th>
                <th className="py-2.5 px-4 text-right">Soal / Sesi</th>
                <th className="py-2.5 px-4">Visibilitas Nilai</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-5 text-right">Tindakan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4DF] text-sm">
              {loading && rooms.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-[#5C5E57]">
                    Memuat ruang ujian...
                  </td>
                </tr>
              ) : (
                rooms.map((room) => (
                  <tr key={room.id} className="hover:bg-[#FAFAF8]">
                    <td className="py-3 px-5">
                      <div className="font-medium text-[#1C1D1A]">{room.title}</div>
                      <div className="text-xs text-[#5C5E57] mt-0.5">
                        {room.is_simulation === 1
                          ? `Simulasi Permanen · Semua Mapel · Maks ${room.max_violations} pelanggaran`
                          : `${room.subject_code} · ${room.subject_name} · Maks ${room.max_violations} pelanggaran`}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {room.is_simulation === 1 ? (
                        <span className="font-mono text-xs text-[#5C5E57]">Tanpa Token</span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => copyToken(room.room_token)}
                            className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#1C1D1A] hover:text-[#1F6B4E] cursor-pointer"
                          >
                            <span>{room.room_token}</span>
                            {copiedToken === room.room_token ? (
                              <Check className="w-3.5 h-3.5 text-[#15803D]" />
                            ) : (
                              <Copy className="w-3.5 h-3.5 text-[#5C5E57]" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void patchRoom(
                                room.id,
                                { regenerate_token: true },
                                `Token ruangan ${room.title} diperbarui.`
                              )
                            }
                            title="Buat ulang token ruangan"
                            className="text-[#5C5E57] hover:text-[#1C1D1A] cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                      {room.duration_minutes} mnt
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#5C5E57]">
                      {room.question_count} / {room.session_count}
                    </td>
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() =>
                          void patchRoom(
                            room.id,
                            { show_result: room.show_result === 1 ? false : true },
                            `Visibilitas skor diperbarui.`
                          )
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1C1D1A] hover:text-[#1F6B4E] cursor-pointer whitespace-nowrap"
                      >
                        {room.show_result === 1 ? (
                          <>
                            <Eye className="w-3.5 h-3.5 text-[#15803D]" />
                            <span className="text-[#15803D]">Skor Tampil</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="w-3.5 h-3.5 text-[#5C5E57]" />
                            <span className="text-[#5C5E57]">Disembunyikan</span>
                          </>
                        )}
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={room.status}
                        onChange={(e) =>
                          void patchRoom(
                            room.id,
                            { status: e.target.value },
                            `Status ruangan diubah menjadi ${e.target.value}.`
                          )
                        }
                        className="rounded border border-[#D4D4CE] bg-white px-2 py-1 text-xs font-medium text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E]"
                      >
                        <option value="draft">Draf</option>
                        <option value="active">Aktif</option>
                        <option value="closed">Ditutup</option>
                      </select>
                    </td>
                    <td className="py-3 px-5 text-right">
                      {room.is_simulation === 1 ? (
                        <span className="text-xs text-[#5C5E57]">Permanen</span>
                      ) : (
                        userRole === 'admin' &&
                        (confirmDeleteRoomId === room.id ? (
                          <span className="inline-flex items-center gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => void handleDeleteRoom(room.id)}
                              className="font-medium text-[#B91C1C] hover:underline cursor-pointer"
                            >
                              Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteRoomId(null)}
                              className="text-[#5C5E57] hover:underline cursor-pointer"
                            >
                              Batal
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRoomId(room.id)}
                            className="text-[#5C5E57] hover:text-[#B91C1C] cursor-pointer"
                            title="Hapus ruang ujian"
                          >
                            <Trash2 className="w-4 h-4 inline" />
                          </button>
                        ))
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Subjects Compact Table */}
      <div className="bg-white border border-[#E4E4DF] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E4E4DF]">
          <h3 className="text-sm font-semibold text-[#1C1D1A]">
            Daftar Mata Pelajaran ({subjects.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#E4E4DF] bg-[#FAFAF8] text-xs font-medium text-[#5C5E57]">
                <th className="py-2 px-5">Kode</th>
                <th className="py-2 px-4">Mata Pelajaran</th>
                <th className="py-2 px-4">Tingkat</th>
                <th className="py-2 px-4 text-right">Ruangan</th>
                <th className="py-2 px-5 text-right">Jumlah Soal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E4DF] text-sm">
              {subjects.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-xs text-[#5C5E57]">
                    Belum ada mata pelajaran. Klik &quot;Tambah Mapel&quot; untuk menambahkan mata pelajaran.
                  </td>
                </tr>
              ) : (
                subjects.map((sub) => (
                  <tr key={sub.id} className="hover:bg-[#FAFAF8]">
                    <td className="py-2.5 px-5 font-mono text-xs font-semibold text-[#1C1D1A]">
                      {sub.code}
                    </td>
                    <td className="py-2.5 px-4 text-[#1C1D1A]">{sub.name}</td>
                    <td className="py-2.5 px-4 text-xs text-[#5C5E57]">{sub.grade_level}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums">
                      {sub.room_count ?? 0}
                    </td>
                    <td className="py-2.5 px-5 text-right font-mono text-xs tabular-nums">
                      {sub.question_count ?? 0}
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
