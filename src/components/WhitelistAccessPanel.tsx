import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, Lock, Mail, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';

interface SchoolAccessSettings {
  school_name: string;
  domain_url: string;
  access_key: string;
  whitelist_submitted_at: string | null;
  access_key_updated_at: string | null;
  updated_at: string;
  is_permanent: boolean;
  can_edit_access_key: boolean;
  next_editable_at: string | null;
  remaining_lock_days: number;
  cooldown_days: number;
  env_configured: boolean;
}

const REG_ENDPOINT = 'https://myexam-urlandkeys-production.up.railway.app/api/req';

function generateAccessKey(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let out = 'MYX-';
  for (let i = 0; i < 8; i++) {
    out += chars[bytes[i] % chars.length];
  }
  return out;
}

function formatDateId(isoOrSql: string | null): string {
  if (!isoOrSql) return '-';
  const normalized = isoOrSql.includes('T')
    ? isoOrSql
    : isoOrSql.replace(' ', 'T') + (isoOrSql.endsWith('Z') ? '' : 'Z');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return isoOrSql;
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function WhitelistAccessPanel() {
  const [schoolName, setSchoolName] = useState('');
  const [domainUrl, setDomainUrl] = useState('');
  const [accessKey, setAccessKey] = useState('');
  const [submittedAt, setSubmittedAt] = useState<string | null>(null);
  const [keyUpdatedAt, setKeyUpdatedAt] = useState<string | null>(null);
  const [isPermanent, setIsPermanent] = useState(false);
  const [canEditAccessKey, setCanEditAccessKey] = useState(true);
  const [nextEditableAt, setNextEditableAt] = useState<string | null>(null);
  const [remainingLockDays, setRemainingLockDays] = useState(0);
  const [envConfigured, setEnvConfigured] = useState(false);

  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [savingLocal, setSavingLocal] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedEnv, setCopiedEnv] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  function applySettings(s: SchoolAccessSettings) {
    setSchoolName(s.school_name || '');
    setDomainUrl(s.domain_url || window.location.origin);
    setAccessKey(s.access_key || '');
    setSubmittedAt(s.whitelist_submitted_at || null);
    setKeyUpdatedAt(s.access_key_updated_at || null);
    setIsPermanent(Boolean(s.is_permanent));
    setCanEditAccessKey(Boolean(s.can_edit_access_key));
    setNextEditableAt(s.next_editable_at || null);
    setRemainingLockDays(Number(s.remaining_lock_days || 0));
    setEnvConfigured(Boolean(s.env_configured));
  }

  useEffect(() => {
    async function loadSettings() {
      setLoading(true);
      try {
        const res = await apiRequest<{ settings: SchoolAccessSettings }>(
          '/api/settings/access-key'
        );
        applySettings(res.settings);
      } catch (err) {
        setFeedback({
          type: 'err',
          text: err instanceof Error ? err.message : 'Gagal memuat konfigurasi kode akses.',
        });
      } finally {
        setLoading(false);
      }
    }
    void loadSettings();
  }, []);

  function copyKey() {
    if (!accessKey) return;
    void navigator.clipboard?.writeText(accessKey);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  function buildEnvBlock(): string {
    return [
      `SCHOOL_NAME=${schoolName.trim() || 'Nama Sekolah Anda'}`,
      `SCHOOL_DOMAIN_URL=${domainUrl.trim() || window.location.origin}`,
      `SCHOOL_ACCESS_KEY=${accessKey.trim() || 'MYX-KODEEPERMANEN'}`,
    ].join('\n');
  }

  function copyEnvBlock() {
    void navigator.clipboard?.writeText(buildEnvBlock());
    setCopiedEnv(true);
    setTimeout(() => setCopiedEnv(false), 1600);
  }

  async function handleSaveLocalOnly() {
    setFeedback(null);
    setSavingLocal(true);
    try {
      const res = await apiRequest<{ settings: SchoolAccessSettings }>(
        '/api/settings/access-key',
        {
          method: 'PUT',
          body: JSON.stringify({
            school_name: schoolName,
            domain_url: domainUrl,
            access_key: accessKey,
            mark_submitted: false,
          }),
        }
      );
      applySettings(res.settings);
      setFeedback({
        type: 'ok',
        text: 'Kode Akses permanen dan info server sekolah berhasil disimpan. Kode Akses tetap aktif selamanya dan terkunci untuk perubahan selama 30 hari.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan lokal.',
      });
    } finally {
      setSavingLocal(false);
    }
  }

  async function handleSubmitWhitelist(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSending(true);

    try {
      // 1. Simpan ke database server sekolah terlebih dahulu (validasi, kunci 30 hari & audit log)
      const saved = await apiRequest<{ settings: SchoolAccessSettings }>(
        '/api/settings/access-key',
        {
          method: 'PUT',
          body: JSON.stringify({
            school_name: schoolName,
            domain_url: domainUrl,
            access_key: accessKey,
            mark_submitted: true,
          }),
        }
      );
      applySettings(saved.settings);

      // 2. Kirim permohonan ke API pusat MyExam (/api/req) via server relay
      await apiRequest<{ ok: boolean; message?: string }>('/api/settings/relay-whitelist', {
        method: 'POST',
        body: JSON.stringify({
          school_name: schoolName.trim(),
          domain_url: domainUrl.trim(),
          access_key: accessKey.trim(),
        }),
      });

      setFeedback({
        type: 'ok',
        text: 'Permohonan whitelist berhasil dikirim ke server pusat MyExam (/api/req) dan Kode Akses permanen telah disimpan.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `Pengaturan lokal tersimpan, namun pengiriman ke server pusat gagal: ${err.message}`
            : 'Gagal mengirim permohonan izin.',
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h2 className="text-xl font-semibold text-[#1C1D1A]">Minta &amp; Kirim Izin Whitelist</h2>
        <p className="text-sm text-[#5C5E57] mt-0.5">
          Tetapkan Kode Akses sekolah permanen (aktif selamanya, dapat diubah maksimal 1 kali setiap
          30 hari) dan daftarkan domain atau IP server sekolah ke server pusat MyExam agar tidak perlu
          mengulang izin saat server di-restart atau di-update.
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-md border px-4 py-3 text-sm leading-relaxed ${
            feedback.type === 'ok'
              ? 'border-[#15803D]/30 bg-[#15803D]/5 text-[#15803D]'
              : 'border-[#B91C1C]/30 bg-[#B91C1C]/5 text-[#B91C1C]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {!loading && isPermanent && (
        <div className="bg-white border border-[#E4E4DF] rounded-lg px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#15803D] shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed text-[#5C5E57]">
              <p className="text-sm font-semibold text-[#1C1D1A]">
                Kode Akses Sekolah Permanen Aktif Selamanya
              </p>
              <p className="mt-0.5">
                {canEditAccessKey ? (
                  <>
                    Masa tunggu 30 hari telah selesai — Anda dapat mengubah Kode Akses sekarang
                    (perubahan berikutnya terkunci kembali selama 30 hari).
                  </>
                ) : (
                  <>
                    Terakhir ditetapkan{' '}
                    <span className="font-medium text-[#1C1D1A]">
                      {formatDateId(keyUpdatedAt)}
                    </span>
                    . Terkunci dari perubahan selama 30 hari (1x sebulan) — dapat diedit kembali
                    pada{' '}
                    <span className="font-medium text-[#1C1D1A]">
                      {formatDateId(nextEditableAt)}
                    </span>{' '}
                    (<span className="tabular-nums">{remainingLockDays}</span> hari lagi).
                  </>
                )}
              </p>
            </div>
          </div>
          <span className="text-xs font-medium text-[#15803D] whitespace-nowrap">
            {envConfigured ? 'Tersinkronisasi .env & DB' : 'Tersimpan Permanen di DB'}
          </span>
        </div>
      )}

      <div className="bg-white border border-[#E4E4DF] rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-[#E4E4DF]">
          <div className="flex items-center gap-2.5">
            <Mail className="w-4 h-4 text-[#1F6B4E]" />
            <h3 className="text-sm font-semibold text-[#1C1D1A]">
              Formulir Pendaftaran Server &amp; Whitelist (`POST /api/req`)
            </h3>
          </div>
          <span className="text-xs text-[#5C5E57] font-mono truncate max-w-xs">
            {REG_ENDPOINT}
          </span>
        </div>

        {loading ? (
          <div className="py-8 text-sm text-[#5C5E57]">Memuat konfigurasi server...</div>
        ) : (
          <form onSubmit={handleSubmitWhitelist} className="space-y-5">
            <div>
              <label
                htmlFor="whitelist-school-name"
                className="block text-xs font-medium text-[#5C5E57] mb-1.5"
              >
                Nama Sekolah / Institusi (`nama_sekolah`)
              </label>
              <input
                id="whitelist-school-name"
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="Contoh: SMA Negeri 3 Cendekia"
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-3.5 py-2 text-sm text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E] focus:ring-1 focus:ring-[#1F6B4E]"
              />
            </div>

            <div>
              <label
                htmlFor="whitelist-domain-url"
                className="block text-xs font-medium text-[#5C5E57] mb-1.5"
              >
                Domain / URL / IP Server Sekolah (`url_server`)
              </label>
              <input
                id="whitelist-domain-url"
                type="text"
                required
                minLength={4}
                maxLength={240}
                value={domainUrl}
                onChange={(e) => setDomainUrl(e.target.value)}
                placeholder="https://exam.sman3cendekia.sch.id atau http://192.168.1.10:3000"
                className="w-full rounded-md border border-[#D4D4CE] bg-white px-3.5 py-2 text-sm font-mono text-[#1C1D1A] focus:outline-none focus:border-[#1F6B4E] focus:ring-1 focus:ring-[#1F6B4E]"
              />
              <p className="mt-1.5 text-xs text-[#5C5E57]">
                URL server ujian mandiri dengan protokol http:// atau https://.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="whitelist-access-key"
                  className="block text-xs font-medium text-[#5C5E57]"
                >
                  Kode Akses Sekolah Permanen (`access_code`)
                </label>
                {canEditAccessKey ? (
                  <button
                    type="button"
                    onClick={() => setAccessKey(generateAccessKey())}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1F6B4E] hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Buat Kode Acak</span>
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-[#5C5E57]">
                    <Lock className="w-3 h-3" />
                    <span>Terkunci 30 hari (1x/bulan)</span>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  {canEditAccessKey ? (
                    <KeyRound className="w-4 h-4 text-[#5C5E57] absolute left-3 top-1/2 -translate-y-1/2" />
                  ) : (
                    <Lock className="w-4 h-4 text-[#5C5E57] absolute left-3 top-1/2 -translate-y-1/2" />
                  )}
                  <input
                    id="whitelist-access-key"
                    type="text"
                    required
                    readOnly={!canEditAccessKey}
                    minLength={3}
                    maxLength={40}
                    value={accessKey}
                    onChange={(e) => {
                      if (canEditAccessKey) setAccessKey(e.target.value);
                    }}
                    placeholder="MYX-3C9D2E7F"
                    className={`w-full rounded-md border border-[#D4D4CE] pl-9 pr-3.5 py-2 text-sm font-mono focus:outline-none ${
                      canEditAccessKey
                        ? 'bg-white text-[#1C1D1A] focus:border-[#1F6B4E] focus:ring-1 focus:ring-[#1F6B4E]'
                        : 'bg-[#FAFAF8] text-[#5C5E57] cursor-not-allowed'
                    }`}
                  />
                </div>
                <button
                  type="button"
                  onClick={copyKey}
                  disabled={!accessKey}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] disabled:opacity-50 px-3 py-2 text-xs font-medium text-[#1C1D1A] cursor-pointer whitespace-nowrap shrink-0"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-[#15803D]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#5C5E57]" />
                  )}
                  <span>{copied ? 'Disalin' : 'Salin'}</span>
                </button>
              </div>
              <p className="mt-1.5 text-xs text-[#5C5E57]">
                Kode akses (3–40 karakter) berlaku selamanya dan hanya dapat diubah maksimal{' '}
                <strong>1 kali setiap 30 hari</strong>. Peserta memasukkannya di halaman{' '}
                <strong>Akses Key</strong> aplikasi Android.
              </p>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4DF]">
              <div className="text-xs text-[#5C5E57]">
                {submittedAt ? (
                  <span>
                    Terakhir dikirim:{' '}
                    <span className="font-mono text-[#1C1D1A]">{submittedAt}</span> (tidak perlu
                    kirim ulang jika key &amp; domain sama)
                  </span>
                ) : (
                  <span>Belum pernah mengirimkan pendaftaran ke server pusat.</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={savingLocal || sending}
                  onClick={() => void handleSaveLocalOnly()}
                  className="rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] disabled:opacity-60 px-3.5 py-2 text-xs font-medium text-[#1C1D1A] transition-colors cursor-pointer whitespace-nowrap"
                >
                  {savingLocal ? 'Menyimpan...' : 'Simpan Lokal Saja'}
                </button>
                <button
                  type="submit"
                  disabled={sending || savingLocal}
                  className="inline-flex items-center gap-2 rounded-md bg-[#1F6B4E] hover:bg-[#18553E] disabled:opacity-60 px-4 py-2 text-xs font-medium text-white transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{sending ? 'Mengirim ke Inbox...' : 'Kirim Pendaftaran ke /api/req'}</span>
                </button>
              </div>
            </div>
          </form>
        )}
      </div>

      {/* Backup Permanen untuk Redeploy / Update Server */}
      <div className="bg-white border border-[#E4E4DF] rounded-lg p-6 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#1C1D1A]">
              Cadangan Permanen Saat Update / Restart Server (`.env` / Railway Variables)
            </h3>
            <p className="text-xs text-[#5C5E57] mt-0.5">
              Tambahkan 3 baris berikut ke file <span className="font-mono">.env</span> atau
              Environment Variables hosting Anda. Jika container diperbarui atau dijalankan ulang
              tanpa volume, server otomatis memulihkan Kode Akses ini tanpa perlu minta izin ulang.
            </p>
          </div>
          <button
            type="button"
            onClick={copyEnvBlock}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#D4D4CE] bg-white hover:bg-[#F2F2EE] px-3 py-1.5 text-xs font-medium text-[#1C1D1A] cursor-pointer whitespace-nowrap"
          >
            {copiedEnv ? (
              <Check className="w-3.5 h-3.5 text-[#15803D]" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#5C5E57]" />
            )}
            <span>{copiedEnv ? 'Disalin' : 'Salin Variabel .env'}</span>
          </button>
        </div>
        <pre className="rounded-md border border-[#E4E4DF] bg-[#FAFAF8] p-3.5 text-xs font-mono text-[#1C1D1A] overflow-x-auto leading-relaxed">
          {buildEnvBlock()}
        </pre>
      </div>
    </div>
  );
}
