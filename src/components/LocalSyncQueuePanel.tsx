import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileAudio,
  Loader2,
  RotateCcw,
  Sliders,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  localPreUploadSync,
  type LocalSyncJob,
  type LocalSyncSnapshot,
} from '../services/localPreUploadSync';
import { SURAHS_META } from '../data/quranData';
import { formatArabicClock, toArabicDigits } from '../utils/arabicNumbers';
import { Button, IconButton, Select, Surface, Switch } from '../design/ui';
import { useUiStore, useUserDataStore } from '../stores';

export interface LocalSyncQueuePanelProps {
  defaultRewaya?: string;
  defaultStatus?: 'published' | 'needs_review' | 'draft';
  showDropzone?: boolean;
}

const PHASE_LABEL: Record<LocalSyncJob['phase'], string> = {
  queued: 'في الانتظار',
  fetching: 'جاري تحميل الصوت',
  probing: 'قراءة المدة والبصمة',
  analyzing: 'تحليل محلي بالخلفية',
  transcribing: 'تحويل الصوت لنص',
  validating: 'فحص سلامة التوقيت',
  ready: 'جاهز للرفع',
  uploading: 'جاري الرفع والحفظ',
  completed: 'مكتمل',
  failed: 'يحتاج انتباه',
  cancelled: 'ملغي',
};

export const LocalSyncQueuePanel: React.FC<LocalSyncQueuePanelProps> = ({
  defaultRewaya = 'حفص عن عاصم',
  defaultStatus = 'published',
  showDropzone = true,
}) => {
  const navigate = useNavigate();
  const user = useUserDataStore((s) => s.user);
  const digitsMode = useUserDataStore((s) => s.settings.digitsMode);
  const showToast = useUiStore((s) => s.showToast);

  const [snapshot, setSnapshot] = useState<LocalSyncSnapshot>(() => localPreUploadSync.getSnapshot());
  const [dragOver, setDragOver] = useState(false);
  const [expandedTranscriptId, setExpandedTranscriptId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return localPreUploadSync.subscribe(setSnapshot);
  }, []);

  if (!user || (user.role !== 'owner' && user.role !== 'reader')) return null;

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList).filter(
      (f) => f.type.startsWith('audio/') || /\.(mp3|m4a|ogg|opus|wav|aac|webm)$/i.test(f.name)
    );
    if (!files.length) {
      showToast('يرجى اختيار ملفات صوتية صالحة (MP3, M4A, OGG, WAV).', 'warning');
      return;
    }
    localPreUploadSync.enqueueFiles(files, {
      rewaya: defaultRewaya,
      status: defaultStatus,
      actorUid: user.uid,
      onNotify: (msg, kind) => showToast(msg, kind),
    });
    showToast(
      files.length === 1
        ? 'بدأت المزامنة المحلية في الخلفية تلقائيًا.'
        : `أُضيفت ${toArabicDigits(files.length, digitsMode)} ملفات إلى طابور المزامنة المحلية في الخلفية.`,
      'info'
    );
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const hasFinished = snapshot.jobs.some((j) => j.phase === 'completed' || j.phase === 'cancelled');

  return (
    <Surface variant="default" padding="md" className="space-y-4 w-full min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-full bg-[var(--primary-tint)] text-[var(--primary)] flex items-center justify-center shrink-0">
            <Cpu className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-amiri text-base font-bold text-[var(--ink)]">
              المزامنة المحلية قبل الرفع
            </h3>
            <p className="text-xs text-[var(--ink-2)] leading-relaxed mt-0.5">
              تعمل تلقائيًا في الخلفية دون تدخل منك: تقيس المدة الدقيقة، تحلل الموجة ومواضع الوقف محليًا، وتحوّل الصوت لنص عند توفر الاتصال ثم ترفع التلاوة متزامنة جاهزة.
            </p>
          </div>
        </div>
        {hasFinished && (
          <Button
            size="sm"
            variant="ghost"
            icon={<Trash2 className="w-3.5 h-3.5" />}
            onClick={() => localPreUploadSync.clearFinished()}
          >
            مسح المكتمل
          </Button>
        )}
      </div>

      {/* Automatic Mode Toggles */}
      <div className="space-y-2 rounded-sm bg-[var(--surface-2)] p-3">
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-[var(--ink)]">
            رفع ونشر تلقائي فور اكتمال المزامنة
          </span>
          <Switch
            checked={snapshot.autoUploadDefault}
            onChange={(val) => localPreUploadSync.setPreferences({ autoUpload: val })}
            ariaLabel="رفع ونشر تلقائي فور اكتمال المزامنة"
          />
        </div>
        <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--line)]">
          <span className="text-xs font-medium text-[var(--ink)]">
            تحويل الصوت لنص تلقائيًا عند توفر الاتصال
          </span>
          <Switch
            checked={snapshot.autoTranscribeDefault}
            onChange={(val) => localPreUploadSync.setPreferences({ autoTranscribe: val })}
            ariaLabel="تحويل الصوت لنص تلقائيًا عند توفر الاتصال"
          />
        </div>
      </div>

      {/* Multi-file Dropzone */}
      {showDropzone && (
        <>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.m4a,.ogg,.opus,.wav,.aac"
            className="hidden"
            onChange={(e) => handleFilesSelected(e.target.files)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              handleFilesSelected(e.dataTransfer.files);
            }}
            className={`w-full min-h-[112px] p-4 rounded-md border border-dashed flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors ${
              dragOver
                ? 'border-[var(--primary)] bg-[var(--primary-tint)]'
                : 'border-[var(--line-strong)] bg-[var(--surface-2)] hover:border-[var(--primary)]'
            }`}
          >
            <Upload className="w-6 h-6 text-[var(--primary)]" />
            <span className="text-xs font-semibold text-[var(--primary)] text-center">
              اختر ملفًا أو عدة سور دفعة واحدة للمزامنة المحلية التلقائية
            </span>
            <span className="text-xs text-[var(--ink-2)] text-center">
              يمكنك تسميتها بالرقم أو اسم السورة (مثل 018.mp3 أو الكهف.mp3) ومتابعة التصفح أثناء العمل
            </span>
          </button>
        </>
      )}

      {/* Active & Recent Jobs Queue */}
      {snapshot.jobs.length > 0 && (
        <div className="space-y-2.5">
          {snapshot.jobs.map((job) => {
            const isWorking = ['fetching', 'probing', 'analyzing', 'transcribing', 'validating', 'uploading'].includes(job.phase);
            const isDone = job.phase === 'completed';
            const isFailed = job.phase === 'failed';
            const isReady = job.phase === 'ready';
            const targetId = job.uploadedRecitationId || job.recitationId || null;

            return (
              <div
                key={job.id}
                className={`rounded-sm border p-3 space-y-2 ${
                  isDone
                    ? 'bg-[var(--success-tint)] border-[var(--success)]'
                    : isFailed
                      ? 'bg-[var(--warning-tint)] border-[var(--warning)]'
                      : 'bg-[var(--surface)] border-[var(--line)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="flex items-start gap-2 min-w-0 flex-1">
                    {isWorking ? (
                      <Loader2 className="w-4 h-4 text-[var(--primary)] animate-spin shrink-0 mt-0.5" />
                    ) : isDone ? (
                      <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0 mt-0.5" />
                    ) : isFailed ? (
                      <AlertCircle className="w-4 h-4 text-[var(--warning)] shrink-0 mt-0.5" />
                    ) : (
                      <FileAudio className="w-4 h-4 text-[var(--primary)] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold text-[var(--ink)] truncate">
                          {job.surahName}
                        </span>
                        <span className="text-xs text-[var(--ink-2)]">
                          · {PHASE_LABEL[job.phase]}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--ink-2)] truncate mt-0.5" dir="ltr">
                        {job.filename}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isWorking && (
                      <IconButton
                        label="إلغاء المهمة"
                        variant="ghost"
                        onClick={() => localPreUploadSync.cancelJob(job.id)}
                      >
                        <X className="w-4 h-4 text-[var(--ink-2)]" />
                      </IconButton>
                    )}
                    {isFailed && job.surahNumber && (
                      <IconButton
                        label="إعادة المحاولة"
                        variant="ghost"
                        onClick={() => localPreUploadSync.retryJob(job.id)}
                      >
                        <RotateCcw className="w-4 h-4 text-[var(--primary)]" />
                      </IconButton>
                    )}
                  </div>
                </div>

                {/* Progress Bar */}
                {(isWorking || job.phase === 'queued') && (
                  <div className="space-y-1">
                    <div className="h-1.5 w-full rounded-full bg-[var(--surface-2)] overflow-hidden">
                      <div
                        className="h-full bg-[var(--primary)] transition-[width] duration-200"
                        style={{ width: `${Math.max(4, job.progress)}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[var(--ink-2)]">
                      <span className="truncate">{job.statusText}</span>
                      <span className="tabular-nums shrink-0">{job.progress}%</span>
                    </div>
                  </div>
                )}

                {!isWorking && job.phase !== 'queued' && (
                  <p className="text-xs text-[var(--ink-2)] leading-relaxed">{job.statusText}</p>
                )}

                {/* Key Measured Metadata */}
                {(job.durationSec || job.timing) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-2)] tabular-nums">
                    {job.durationSec && (
                      <span>المدة: {formatArabicClock(job.durationSec, digitsMode)}</span>
                    )}
                    {job.timing && (
                      <span>
                        المقاطع: {toArabicDigits(job.timing.segments.length, digitsMode)}
                      </span>
                    )}
                    {job.totalBoundaries > 0 && (
                      <span>
                        مطابقة الوقف: {toArabicDigits(job.snappedBoundaries, digitsMode)} /{' '}
                        {toArabicDigits(job.totalBoundaries, digitsMode)}
                      </span>
                    )}
                    {job.usedTranscription && (
                      <span className="font-medium text-[var(--primary)]">تفريغ نصي مؤكد</span>
                    )}
                  </div>
                )}

                {/* Surah selector fallback when filename did not reveal surah number */}
                {isFailed && !job.surahNumber && job.mode === 'upload' && (
                  <div className="flex items-center gap-2 pt-1">
                    <Select
                      size="sm"
                      label="اختر السورة لهذه التلاوة"
                      ariaLabel="اختر السورة لهذه التلاوة"
                      placeholder="اختر السورة للبدء فورًا…"
                      searchable
                      searchPlaceholder="ابحث باسم السورة أو رقمها..."
                      value=""
                      onChange={(val) => {
                        const num = Number(val);
                        if (num >= 1 && num <= 114) {
                          localPreUploadSync.assignSurahAndRetry(job.id, num);
                        }
                      }}
                      options={SURAHS_META.map((s) => ({
                        value: String(s.number),
                        label: `${toArabicDigits(s.number, digitsMode)}. سورة ${s.name}`,
                      }))}
                    />
                  </div>
                )}

                {/* Extracted Transcript Preview */}
                {job.transcript && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTranscriptId((prev) => (prev === job.id ? null : job.id))
                      }
                      className="text-xs font-medium text-[var(--primary)] flex items-center gap-1 cursor-pointer"
                    >
                      {expandedTranscriptId === job.id ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      <span>معاينة التفريغ الصوتي النصي</span>
                    </button>
                    {expandedTranscriptId === job.id && (
                      <p className="mt-1.5 text-xs text-[var(--ink)] bg-[var(--surface-2)] rounded-sm p-2.5 leading-relaxed max-h-36 overflow-y-auto">
                        {job.transcript}
                      </p>
                    )}
                  </div>
                )}

                {/* Action buttons */}
                {(isReady || (isDone && targetId)) && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {isReady && (
                      <Button
                        size="sm"
                        variant="primary"
                        icon={<Upload className="w-3.5 h-3.5" />}
                        onClick={() => void localPreUploadSync.uploadReadyJob(job.id)}
                      >
                        رفع الآن مع التزامن
                      </Button>
                    )}
                    {isDone && targetId && (
                      <Button
                        size="sm"
                        variant="secondary"
                        icon={<Sliders className="w-3.5 h-3.5" />}
                        onClick={() => navigate(`/studio/sync/${targetId}`)}
                      >
                        معاينة التزامن
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Surface>
  );
};
