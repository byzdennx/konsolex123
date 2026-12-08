import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Calendar,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Image as ImageIcon,
  RefreshCw,
  Save,
  Upload,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { apiRequest } from '../lib/api';

interface ScheduleConfig {
  mode: 'image' | 'excel';
  img_source: 'url' | 'upload';
  img_url: string;
  has_uploaded_image: boolean;
  uploaded_image_url: string;
  jadwal_rows: Array<Record<string, string>>;
  jadwal_text: string;
  jadwal_format: 'json' | 'string';
  updated_at: string;
}

function formatRowsAsText(rows: Array<Record<string, string>>): string {
  return rows
    .map((row) =>
      Object.entries(row)
        .filter(([, val]) => val !== undefined && String(val).trim() !== '')
        .map(([key, val]) => `${key}: ${val}`)
        .join(' · ')
    )
    .filter(Boolean)
    .join('\n');
}

export function SchedulePanel() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<'image' | 'excel'>('image');

  // Image mode states
  const [imgSource, setImgSource] = useState<'url' | 'upload'>('url');
  const [imgUrl, setImgUrl] = useState('https://example.com/example.png');
  const [uploadedImgDataUrl, setUploadedImgDataUrl] = useState('');
  const [uploadedImgServerUrl, setUploadedImgServerUrl] = useState('');
  const [hasUploadedImage, setHasUploadedImage] = useState(false);
  const [imgPreviewError, setImgPreviewError] = useState(false);

  // Excel mode states
  const [jadwalFormat, setJadwalFormat] = useState<'string' | 'json'>('string');
  const [jadwalRows, setJadwalRows] = useState<Array<Record<string, string>>>([]);
  const [jadwalText, setJadwalText] = useState('');
  const [excelFileName, setExcelFileName] = useState('');

  // Live API response preview
  const [livePayload, setLivePayload] = useState<unknown>(null);
  const [copiedEndpoint, setCopiedEndpoint] = useState<'main' | 'excel' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const imgFileRef = useRef<HTMLInputElement | null>(null);
  const excelFileRef = useRef<HTMLInputElement | null>(null);

  async function refreshLivePreview() {
    try {
      const data = await apiRequest<unknown>('/api/jadwal');
      setLivePayload(data);
    } catch {
      setLivePayload(null);
    }
  }

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const res = await apiRequest<{ config: ScheduleConfig }>('/api/jadwal/config');
        const c = res.config;
        setMode(c.mode);
        setImgSource(c.img_source);
        setImgUrl(c.img_url || '');
        setHasUploadedImage(c.has_uploaded_image);
        setUploadedImgServerUrl(c.uploaded_image_url || '');
        setJadwalRows(Array.isArray(c.jadwal_rows) ? c.jadwal_rows : []);
        setJadwalText(c.jadwal_text || '');
        setJadwalFormat(c.jadwal_format === 'json' ? 'json' : 'string');
        await refreshLivePreview();
      } catch (err) {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Gagal memuat konfigurasi jadwal ujian.',
        });
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, []);

  function handleImageFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setFeedback({
        type: 'err',
        text: 'Format file gambar harus PNG, JPG/JPEG, atau WEBP.',
      });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFeedback({
        type: 'err',
        text: 'Ukuran file gambar maksimal 2 MB.',
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadedImgDataUrl(reader.result);
        setImgPreviewError(false);
        setFeedback(null);
      }
    };
    reader.readAsDataURL(file);
  }

  function handleDownloadExcelTemplate() {
    const sampleRows = [
      {
        Hari_Tanggal: 'Senin, 14 Des 2026',
        Jam: '07:30 - 09:00',
        Mata_Pelajaran: 'Matematika Wajib',
        Kelas: 'XII IPA 1-4',
        Token_Ruang: 'MTK842',
      },
      {
        Hari_Tanggal: 'Selasa, 15 Des 2026',
        Jam: '07:30 - 09:00',
        Mata_Pelajaran: 'Bahasa Indonesia',
        Kelas: 'XII IPA / IPS',
        Token_Ruang: 'IND310',
      },
      {
        Hari_Tanggal: 'Rabu, 16 Des 2026',
        Jam: '09:30 - 11:00',
        Mata_Pelajaran: 'Bahasa Inggris',
        Kelas: 'XII IPA / IPS',
        Token_Ruang: 'ENG520',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Jadwal_Ujian');
    XLSX.writeFile(wb, 'template-jadwal-myexam.xlsx');
  }

  async function handleExcelFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFeedback(null);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        setFeedback({ type: 'err', text: 'File Excel tidak memiliki sheet.' });
        return;
      }
      const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[firstSheet], {
        defval: '',
      });

      if (rawRows.length === 0) {
        setFeedback({ type: 'err', text: 'Sheet pertama file Excel kosong.' });
        return;
      }

      const cleanRows = rawRows.slice(0, 500).map((row) => {
        const mapped: Record<string, string> = {};
        for (const [key, val] of Object.entries(row)) {
          const cleanKey = String(key).trim();
          if (!cleanKey) continue;
          mapped[cleanKey] = val == null ? '' : String(val).trim();
        }
        return mapped;
      });

      setExcelFileName(file.name);
      setJadwalRows(cleanRows);
      setJadwalText(formatRowsAsText(cleanRows));
      setFeedback({
        type: 'ok',
        text: `${cleanRows.length} baris jadwal berhasil dibaca dari ${file.name}. Klik "Simpan Konfigurasi Jadwal" untuk mengaktifkan endpoint.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membaca file Excel/CSV.',
      });
    }
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);

    try {
      if (mode === 'image') {
        await apiRequest('/api/jadwal/config', {
          method: 'PUT',
          body: JSON.stringify({
            mode: 'image',
            img_source: imgSource,
            img_url: imgUrl,
            img_data_url: imgSource === 'upload' ? uploadedImgDataUrl : '',
          }),
        });
      } else {
        await apiRequest('/api/jadwal/config', {
          method: 'PUT',
          body: JSON.stringify({
            mode: 'excel',
            jadwal_format: jadwalFormat,
            jadwal_rows: jadwalRows,
            jadwal_text: jadwalText,
          }),
        });
      }

      const refreshed = await apiRequest<{ config: ScheduleConfig }>('/api/jadwal/config');
      setHasUploadedImage(refreshed.config.has_uploaded_image);
      setUploadedImgServerUrl(refreshed.config.uploaded_image_url || '');
      setUploadedImgDataUrl('');
      await refreshLivePreview();

      setFeedback({
        type: 'ok',
        text:
          mode === 'image'
            ? 'Jadwal mode Gambar berhasil disimpan. Endpoint GET /api/jadwal kini mengembalikan {"img": "..."}.'
            : 'Jadwal mode Excel berhasil disimpan. Endpoint GET /api/jadwal dan GET /api/jadwal/excel telah diperbarui.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan konfigurasi jadwal.',
      });
    } finally {
      setSaving(false);
    }
  }

  function copyUrl(kind: 'main' | 'excel', url: string) {
    void navigator.clipboard?.writeText(url);
    setCopiedEndpoint(kind);
    setTimeout(() => setCopiedEndpoint(null), 1600);
  }

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const mainEndpointUrl = `${origin}/api/jadwal`;
  const excelEndpointUrl = `${origin}/api/jadwal/excel`;
  const activeImagePreviewSrc =
    imgSource === 'upload'
      ? uploadedImgDataUrl || uploadedImgServerUrl
      : imgUrl.trim();
  const tableColumns = jadwalRows.length > 0 ? Object.keys(jadwalRows[0]) : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-[#1C1D1A]">
            Jadwal Ujian (Endpoint API)
          </h1>
          <p className="text-sm text-[#5C5E57] mt-1">
            Atur sumber jadwal yang dikonsumsi aplikasi peserta melalui{' '}
            <code className="font-mono text-xs bg-[#EFEFE9] px-1.5 py-0.5 rounded">GET /api/jadwal</code>{' '}
            dengan 2 pilihan sumber: Gambar atau Excel.
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-md border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]'
              : 'border-[#B91C1C]/30 bg-[#FEF2F2] text-[#B91C1C]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Endpoint Summary Strip */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-[#E4E4DF] rounded-lg p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#5C5E57]">
              Endpoint Jadwal Utama (Otomatis sesuai pilihan aktif)
            </div>
            <div className="font-mono text-xs text-[#1C1D1A] truncate mt-1">{mainEndpointUrl}</div>
          </div>
          <button
            type="button"
            onClick={() => copyUrl('main', mainEndpointUrl)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-2.5 py-1.5 text-xs font-medium text-[#1C1D1A] cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedEndpoint === 'main' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin URL</span>
              </>
            )}
          </button>
        </div>

        <div className="bg-white border border-[#E4E4DF] rounded-lg p-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-xs font-medium text-[#5C5E57]">
              Endpoint Khusus Excel (<code className="font-mono">{`{"jadwal": ...}`}</code>)
            </div>
            <div className="font-mono text-xs text-[#1C1D1A] truncate mt-1">{excelEndpointUrl}</div>
          </div>
          <button
            type="button"
            onClick={() => copyUrl('excel', excelEndpointUrl)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-2.5 py-1.5 text-xs font-medium text-[#1C1D1A] cursor-pointer whitespace-nowrap shrink-0"
          >
            {copiedEndpoint === 'excel' ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#15803D]" />
                <span>Tersalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin URL</span>
              </>
            )}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-[#E4E4DF] rounded-lg p-6 text-sm text-[#5C5E57]">
          Memuat konfigurasi jadwal...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Form Konfigurasi (7 cols) */}
          <form
            onSubmit={(e) => void handleSave(e)}
            className="lg:col-span-7 bg-white border border-[#E4E4DF] rounded-lg p-6 space-y-5"
          >
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#5C5E57] mb-2">
                Pilih Mode Sumber Jadwal
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setMode('image')}
                  className={`flex items-center justify-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'image'
                      ? 'border-[#1F6B4E] bg-[#1F6B4E] text-white'
                      : 'border-[#D4D4CE] bg-white text-[#1C1D1A] hover:bg-[#F2F2EE]'
                  }`}
                >
                  <ImageIcon className="w-4 h-4 shrink-0" />
                  <span>Pilihan 1: Gambar (Image)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('excel')}
                  className={`flex items-center justify-center gap-2 rounded-md border px-4 py-2.5 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    mode === 'excel'
                      ? 'border-[#1F6B4E] bg-[#1F6B4E] text-white'
                      : 'border-[#D4D4CE] bg-white text-[#1C1D1A] hover:bg-[#F2F2EE]'
                  }`}
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>Pilihan 2: Excel (.xlsx / Teks)</span>
                </button>
              </div>
            </div>

            {mode === 'image' ? (
              <div className="space-y-4 pt-2 border-t border-[#E4E4DF]">
                <div className="flex items-center gap-4 text-sm">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="img_source"
                      checked={imgSource === 'url'}
                      onChange={() => {
                        setImgSource('url');
                        setImgPreviewError(false);
                      }}
                      className="accent-[#1F6B4E]"
                    />
                    <span className="font-medium text-[#1C1D1A]">Input URL Gambar</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="radio"
                      name="img_source"
                      checked={imgSource === 'upload'}
                      onChange={() => {
                        setImgSource('upload');
                        setImgPreviewError(false);
                      }}
                      className="accent-[#1F6B4E]"
                    />
                    <span className="font-medium text-[#1C1D1A]">Upload File Gambar</span>
                  </label>
                </div>

                {imgSource === 'url' ? (
                  <div>
                    <label
                      htmlFor="schedule-img-url"
                      className="block text-sm font-medium text-[#1C1D1A] mb-1.5"
                    >
                      URL Gambar Jadwal (HTTPS / HTTP)
                    </label>
                    <input
                      id="schedule-img-url"
                      type="url"
                      required
                      value={imgUrl}
                      onChange={(e) => {
                        setImgUrl(e.target.value);
                        setImgPreviewError(false);
                      }}
                      placeholder="https://example.com/example.png"
                      className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 font-mono text-sm text-[#1C1D1A] focus:border-[#1F6B4E] focus:outline-none"
                    />
                    <p className="text-xs text-[#5C5E57] mt-1.5">
                      Endpoint <code className="font-mono">GET /api/jadwal</code> akan merespons:{' '}
                      <code className="font-mono">{`{"img":"${imgUrl || 'https://example.com/example.png'}"}`}</code>
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <label className="block text-sm font-medium text-[#1C1D1A]">
                      Unggah Gambar Jadwal (PNG, JPG/JPEG, WEBP · Maks 2 MB)
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        ref={imgFileRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleImageFileChange}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => imgFileRef.current?.click()}
                        className="inline-flex items-center gap-2 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-3 py-2 text-sm font-medium text-[#1C1D1A] cursor-pointer whitespace-nowrap"
                      >
                        <Upload className="w-4 h-4" />
                        <span>Pilih File Gambar</span>
                      </button>
                      <span className="text-xs text-[#5C5E57]">
                        {uploadedImgDataUrl
                          ? 'File baru siap disimpan'
                          : hasUploadedImage
                            ? 'Menggunakan gambar tersimpan di server'
                            : 'Belum ada file dipilih'}
                      </span>
                    </div>
                  </div>
                )}

                {/* Image Preview */}
                <div className="border border-[#E4E4DF] rounded-md bg-[#F7F7F4] p-3">
                  <div className="text-xs font-medium text-[#5C5E57] mb-2">Pratinjau Gambar Jadwal</div>
                  {activeImagePreviewSrc && !imgPreviewError ? (
                    <img
                      src={activeImagePreviewSrc}
                      alt="Pratinjau jadwal ujian"
                      referrerPolicy="no-referrer"
                      onError={() => setImgPreviewError(true)}
                      className="max-h-56 w-auto rounded border border-[#E4E4DF] bg-white object-contain"
                    />
                  ) : (
                    <div className="h-32 flex items-center justify-center text-xs text-[#5C5E57] border border-dashed border-[#D4D4CE] rounded bg-white">
                      {imgPreviewError
                        ? 'Gambar tidak dapat dimuat dari URL tersebut (pastikan URL dapat diakses publik).'
                        : 'Belum ada gambar jadwal untuk ditampilkan.'}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4 pt-2 border-t border-[#E4E4DF]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-[#1C1D1A]">
                      Impor File Excel (.xlsx / .xls / .csv)
                    </div>
                    <div className="text-xs text-[#5C5E57]">
                      Unggah jadwal dari Excel atau isi teks/link langsung di bawah.
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadExcelTemplate}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-3 py-1.5 text-xs font-medium text-[#1C1D1A] cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh Template .xlsx</span>
                    </button>
                    <input
                      ref={excelFileRef}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={(ev) => void handleExcelFileChange(ev)}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => excelFileRef.current?.click()}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#1F6B4E] bg-[#1F6B4E]/10 hover:bg-[#1F6B4E]/15 px-3 py-1.5 text-xs font-medium text-[#1F6B4E] cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Unggah Excel</span>
                    </button>
                  </div>
                </div>

                {excelFileName && (
                  <div className="text-xs text-[#15803D]">
                    File terbaca: <span className="font-mono font-medium">{excelFileName}</span> (
                    <span className="tabular-nums">{jadwalRows.length}</span> baris)
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium text-[#1C1D1A] mb-1.5">
                    Format Nilai <code className="font-mono text-xs">"jadwal"</code> pada Respons JSON
                  </label>
                  <div className="flex flex-wrap gap-4 text-sm">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="jadwal_format"
                        checked={jadwalFormat === 'string'}
                        onChange={() => setJadwalFormat('string')}
                        className="accent-[#1F6B4E]"
                      />
                      <span>
                        String / Teks (<code className="font-mono text-xs">{`{"jadwal":"..."}`}</code>)
                      </span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="jadwal_format"
                        checked={jadwalFormat === 'json'}
                        onChange={() => setJadwalFormat('json')}
                        className="accent-[#1F6B4E]"
                      />
                      <span>
                        Array Objek Excel (<code className="font-mono text-xs">{`{"jadwal":[...]}`}</code>)
                      </span>
                    </label>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="schedule-jadwal-text"
                    className="block text-sm font-medium text-[#1C1D1A] mb-1.5"
                  >
                    {jadwalFormat === 'string'
                      ? 'Isi String / URL / Teks Jadwal (Dikembalikan pada {"jadwal":"..."})'
                      : 'Ringkasan Teks Jadwal (Opsional untuk mode Array)'}
                  </label>
                  <textarea
                    id="schedule-jadwal-text"
                    rows={5}
                    value={jadwalText}
                    onChange={(e) => setJadwalText(e.target.value)}
                    placeholder="Contoh: Senin 14 Des 2026 | 07:30-09:00 | Matematika Wajib (Token: MTK842) atau https://example.com/jadwal.xlsx"
                    className="w-full rounded-md border border-[#D4D4CE] bg-white px-3 py-2 font-mono text-xs text-[#1C1D1A] focus:border-[#1F6B4E] focus:outline-none"
                  />
                </div>

                {jadwalRows.length > 0 && (
                  <div className="border border-[#E4E4DF] rounded-md overflow-hidden">
                    <div className="bg-[#F7F7F4] px-3 py-2 border-b border-[#E4E4DF] flex items-center justify-between text-xs text-[#5C5E57]">
                      <span>Data Baris Excel Tersimpan</span>
                      <span className="font-mono tabular-nums">{jadwalRows.length} baris</span>
                    </div>
                    <div className="overflow-x-auto max-h-56">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[#F7F7F4] text-[#5C5E57] border-b border-[#E4E4DF]">
                          <tr>
                            {tableColumns.map((col) => (
                              <th key={col} className="px-3 py-2 font-semibold whitespace-nowrap">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E4E4DF]">
                          {jadwalRows.slice(0, 20).map((row, idx) => (
                            <tr key={idx} className="bg-white">
                              {tableColumns.map((col) => (
                                <td key={col} className="px-3 py-2 text-[#1C1D1A] whitespace-nowrap">
                                  {row[col] || '—'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-[#E4E4DF] flex items-center justify-end">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-md bg-[#1F6B4E] hover:bg-[#19573F] disabled:opacity-60 px-4 py-2 text-sm font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? 'Menyimpan...' : 'Simpan Konfigurasi Jadwal'}</span>
              </button>
            </div>
          </form>

          {/* Live Response Inspector (5 cols) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="bg-white border border-[#E4E4DF] rounded-lg p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#1C1D1A]">
                  <Calendar className="w-4 h-4 text-[#1F6B4E]" />
                  <span>Respons Live GET /api/jadwal</span>
                </div>
                <button
                  type="button"
                  onClick={() => void refreshLivePreview()}
                  className="inline-flex items-center gap-1 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-2.5 py-1 text-xs font-medium text-[#1C1D1A] cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Muat Ulang</span>
                </button>
              </div>
              <pre className="rounded-md border border-[#E4E4DF] bg-[#F7F7F4] p-3 font-mono text-xs text-[#1C1D1A] overflow-x-auto max-h-80 whitespace-pre-wrap break-all">
                {livePayload ? JSON.stringify(livePayload, null, 2) : 'Belum ada data.'}
              </pre>
              <p className="text-xs text-[#5C5E57]">
                Endpoint ini bersifat publik (tanpa token staf) dengan rate-limit agar aplikasi Android peserta dapat menampilkan jadwal ujian sebelum login maupun di halaman Home.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
