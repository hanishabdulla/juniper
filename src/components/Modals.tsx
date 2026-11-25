import { useMutation } from 'convex/react'
import { Check, FileText, Upload, X } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { api } from '@convex/_generated/api'
import type { Id } from '@convex/_generated/dataModel'
import { useSessionToken } from '~/components/AuthGate'
import { classifyMaterialKind, parseTranscript } from '~/lib/parsers'

function ModalShell({
  title,
  subtitle,
  onClose,
  children,
}: {
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--j-scrim)] backdrop-blur-[2px]">
      <div className="j-surface-edge w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-[28px] bg-[var(--md-surface-container-high)] shadow-2xl dark:shadow-[var(--md-elev-3)]">
        <div className="flex items-start justify-between px-6 pt-6 pb-3">
          <div>
            <h2 className="font-display text-2xl font-medium text-[var(--md-on-surface)]">
              {title}
            </h2>
            {subtitle && (
              <p className="text-xs text-[var(--md-on-surface-variant)] mt-1 leading-relaxed">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-on-surface-variant)] hover:bg-[var(--md-surface-container-highest)]"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-6 pb-6 pt-2">{children}</div>
      </div>
    </div>
  )
}

export function CreateModuleModal({ onClose }: { onClose: () => void }) {
  const sessionToken = useSessionToken()
  const createModule = useMutation(api.modules.create)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [term, setTerm] = useState('2026/27 · Semester 1')
  const [instructor, setInstructor] = useState('')
  const [credits, setCredits] = useState('15')
  const [minervaUrl, setMinervaUrl] = useState('')
  const [panoptoFolderUrl, setPanoptoFolderUrl] = useState('')
  const [saving, setSaving] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!code.trim() || !name.trim()) return
    setSaving(true)
    try {
      await createModule({
        sessionToken,
        code,
        name,
        term,
        instructor: instructor || undefined,
        credits: credits ? Number(credits) : undefined,
        minervaUrl: minervaUrl || undefined,
        panoptoFolderUrl: panoptoFolderUrl || undefined,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalShell
      title="New module"
      subtitle="Create a University of Leeds module to organize lectures, slides, and deadlines."
      onClose={onClose}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Module code
            </label>
            <input
              required
              placeholder="COMP2850"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className="md-input w-full px-3.5 py-2.5 text-sm font-mono"
            />
          </div>
          <div className="col-span-2">
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Module title
            </label>
            <input
              required
              placeholder="Software Engineering"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="md-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Term
            </label>
            <input
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              className="md-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Credits
            </label>
            <input
              type="number"
              value={credits}
              onChange={(e) => setCredits(e.target.value)}
              className="md-input w-full px-3.5 py-2.5 text-sm font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
            Lecturer / Module leader
          </label>
          <input
            placeholder="Optional"
            value={instructor}
            onChange={(e) => setInstructor(e.target.value)}
            className="md-input w-full px-3.5 py-2.5 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Minerva URL
            </label>
            <input
              placeholder="https://minerva.leeds.ac.uk/..."
              value={minervaUrl}
              onChange={(e) => setMinervaUrl(e.target.value)}
              className="md-input w-full px-3.5 py-2.5 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Panopto folder
            </label>
            <input
              placeholder="https://leeds.cloud.panopto.eu/..."
              value={panoptoFolderUrl}
              onChange={(e) => setPanoptoFolderUrl(e.target.value)}
              className="md-input w-full px-3.5 py-2.5 text-xs"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3">
          <button type="button" onClick={onClose} className="md-btn-text px-5 py-2.5 text-sm">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="md-btn-filled px-6 py-2.5 text-sm disabled:opacity-50"
          >
            {saving ? 'Adding…' : 'Create'}
          </button>
        </div>
      </form>
    </ModalShell>
  )
}

export function UploadMaterialModal({
  moduleId,
  lectureId,
  onClose,
}: {
  moduleId: Id<'modules'>
  lectureId?: Id<'lectures'>
  onClose: () => void
}) {
  const sessionToken = useSessionToken()
  const generateUploadUrl = useMutation(api.materials.generateUploadUrl)
  const createMaterial = useMutation(api.materials.create)

  const [file, setFile] = useState<File | null>(null)
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<'slides' | 'reading' | 'lab' | 'handout' | 'other'>(
    'slides',
  )
  const [weekNumber, setWeekNumber] = useState('')
  const [uploading, setUploading] = useState(false)

  function handleFileChange(selected: File | null) {
    setFile(selected)
    if (selected) {
      if (!title) {
        setTitle(selected.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '))
      }
      setKind(classifyMaterialKind(selected.name))
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!file || !title.trim()) return
    setUploading(true)
    try {
      const uploadUrl = await generateUploadUrl({ sessionToken })
      const res = await fetch(uploadUrl, {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      })
      if (!res.ok) throw new Error('File upload failed')
      const { storageId } = (await res.json()) as { storageId: Id<'_storage'> }

      await createMaterial({
        sessionToken,
        moduleId,
        lectureId,
        title,
        kind,
        fileName: file.name,
        mimeType: file.type || undefined,
        fileSizeBytes: file.size,
        storageId,
        weekNumber: weekNumber ? Number(weekNumber) : undefined,
      })
      onClose()
    } finally {
      setUploading(false)
    }
  }

  return (
    <ModalShell
      title="Upload slides or file"
      subtitle="Stored in Convex File Storage and linked to this module."
      onClose={onClose}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <label className="flex flex-col items-center justify-center gap-2 p-6 rounded-[20px] border-2 border-dashed border-[var(--md-outline-variant)] bg-[var(--md-surface-container-low)] cursor-pointer hover:border-[var(--md-primary)] transition-colors">
          <div className="w-11 h-11 rounded-2xl bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)] flex items-center justify-center">
            <Upload className="w-5 h-5" />
          </div>
          <span className="text-sm font-medium text-[var(--md-on-surface)]">
            {file ? file.name : 'Choose PDF, PPTX, handout, or worksheet'}
          </span>
          <span className="text-xs text-[var(--md-on-surface-variant)]">
            {file ? `${(file.size / 1024).toFixed(1)} KB` : 'Click to browse files'}
          </span>
          <input
            type="file"
            className="hidden"
            onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
          />
        </label>

        <div>
          <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
            Title
          </label>
          <input
            required
            placeholder="Week 7 Slides"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="md-input w-full px-3.5 py-2.5 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Type
            </label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as typeof kind)}
              className="md-input w-full px-3.5 py-2.5 text-sm"
            >
              <option value="slides">Slides</option>
              <option value="lab">Lab / Worksheet</option>
              <option value="reading">Reading / Paper</option>
              <option value="handout">Handout / Rubric</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Week (optional)
            </label>
            <input
              type="number"
              min={1}
              max={24}
              placeholder="7"
              value={weekNumber}
              onChange={(e) => setWeekNumber(e.target.value)}
              className="md-input w-full px-3.5 py-2.5 text-sm font-mono"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-3">
          <button type="button" onClick={onClose} className="md-btn-text px-5 py-2.5 text-sm">
            Cancel
          </button>
          <button
            type="submit"
            disabled={!file || uploading}
            className="md-btn-filled px-6 py-2.5 text-sm disabled:opacity-50"
          >
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
        </div>
      </form>
    </ModalShell>
  )
}

export function AddLectureModal({
  moduleId,
  onClose,
}: {
  moduleId: Id<'modules'>
  onClose: () => void
}) {
  const sessionToken = useSessionToken()
  const createLecture = useMutation(api.lectures.create)
  const [title, setTitle] = useState('')
  const [dateStr, setDateStr] = useState(() => new Date().toISOString().slice(0, 10))
  const [weekNumber, setWeekNumber] = useState('')
  const [panoptoUrl, setPanoptoUrl] = useState('')
  const [rawTranscript, setRawTranscript] = useState('')
  const [fileHint, setFileHint] = useState('')
  const [saving, setSaving] = useState(false)

  async function handleTranscriptFile(file: File | null) {
    if (!file) return
    const text = await file.text()
    setRawTranscript(text)
    setFileHint(file.name)
    if (!title) {
      setTitle(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '))
    }
  }

  const parsedPreview = rawTranscript.trim()
    ? parseTranscript(rawTranscript, fileHint)
    : null

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    try {
      const parsed = parseTranscript(rawTranscript, fileHint)
      await createLecture({
        sessionToken,
        moduleId,
        title,
        lectureDate: Date.parse(dateStr) || Date.now(),
        weekNumber: weekNumber ? Number(weekNumber) : undefined,
        panoptoUrl: panoptoUrl || undefined,
        transcriptText: parsed.plainText,
        transcriptSegments: parsed.segments,
        transcriptFormat: parsed.format,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalShell
      title="Add lecture & transcript"
      subtitle="Upload a Panopto .vtt / .srt / .txt transcript or paste it below."
      onClose={onClose}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
            Lecture title
          </label>
          <input
            required
            placeholder="Lecture 08 — Graph Algorithms"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="md-input w-full px-3.5 py-2.5 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Date
            </label>
            <input
              type="date"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              className="md-input w-full px-3.5 py-2.5 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Week (optional)
            </label>
            <input
              type="number"
              placeholder="8"
              value={weekNumber}
              onChange={(e) => setWeekNumber(e.target.value)}
              className="md-input w-full px-3.5 py-2.5 text-sm font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
            Panopto URL (optional)
          </label>
          <input
            placeholder="https://leeds.cloud.panopto.eu/Panopto/Pages/Viewer.aspx?id=..."
            value={panoptoUrl}
            onChange={(e) => setPanoptoUrl(e.target.value)}
            className="md-input w-full px-3.5 py-2.5 text-xs"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-xs font-medium text-[var(--md-on-surface-variant)]">
              Transcript (.vtt, .srt, .txt)
            </label>
            <label className="md-btn-text px-3 py-1 text-xs inline-flex items-center gap-1.5 cursor-pointer">
              <FileText className="w-3.5 h-3.5" />
              <span>Choose file</span>
              <input
                type="file"
                accept=".vtt,.srt,.txt"
                className="hidden"
                onChange={(e) => handleTranscriptFile(e.target.files?.[0] ?? null)}
              />
            </label>
          </div>
          <textarea
            rows={5}
            placeholder="Paste WebVTT, SRT, or Panopto transcript…"
            value={rawTranscript}
            onChange={(e) => setRawTranscript(e.target.value)}
            className="md-input w-full px-3.5 py-2.5 text-xs font-mono"
          />
          {parsedPreview && (
            <div className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-full bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]">
              {parsedPreview.format.toUpperCase()} · {parsedPreview.segments.length} cues
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-3">
          <button type="button" onClick={onClose} className="md-btn-text px-5 py-2.5 text-sm">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="md-btn-filled px-6 py-2.5 text-sm disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save lecture'}
          </button>
        </div>
      </form>
    </ModalShell>
  )
}

export function AddDeadlineModal({
  modules,
  defaultModuleId,
  onClose,
}: {
  modules: Array<{ _id: Id<'modules'>; code: string; name: string }>
  defaultModuleId?: Id<'modules'>
  onClose: () => void
}) {
  const sessionToken = useSessionToken()
  const createDeadline = useMutation(api.deadlines.create)
  const [title, setTitle] = useState('')
  const [moduleId, setModuleId] = useState<string>(defaultModuleId ?? '')
  const [kind, setKind] = useState<
    'assignment' | 'exam' | 'lab' | 'reading' | 'quiz' | 'other'
  >('assignment')
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
    return d.toISOString().slice(0, 16)
  })
  const [priority, setPriority] = useState<'low' | 'medium' | 'high'>('high')
  const [weightPercent, setWeightPercent] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    try {
      await createDeadline({
        sessionToken,
        moduleId: moduleId ? (moduleId as Id<'modules'>) : undefined,
        title,
        kind,
        dueAt: Date.parse(dueDate) || Date.now(),
        priority,
        weightPercent: weightPercent ? Number(weightPercent) : undefined,
        description: description || undefined,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <ModalShell
      title="New deadline"
      subtitle="Add coursework, quizzes, labs, or exams to your planner."
      onClose={onClose}
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
            Title
          </label>
          <input
            required
            placeholder="Portfolio 1.8 Submission"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="md-input w-full px-3.5 py-2.5 text-sm"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Module
            </label>
            <select
              value={moduleId}
              onChange={(e) => setModuleId(e.target.value)}
              className="md-input w-full px-3.5 py-2.5 text-sm"
            >
              <option value="">General</option>
              {modules.map((m) => (
                <option key={m._id} value={m._id}>
                  {m.code} — {m.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Type
            </label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as typeof kind)}
              className="md-input w-full px-3.5 py-2.5 text-sm"
            >
              <option value="assignment">Assignment / Coursework</option>
              <option value="exam">Exam</option>
              <option value="lab">Lab / Worksheet</option>
              <option value="quiz">Quiz</option>
              <option value="reading">Reading</option>
              <option value="other">Other</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Due date &amp; time
            </label>
            <input
              type="datetime-local"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="md-input w-full px-3.5 py-2.5 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
              Weight (%)
            </label>
            <input
              type="number"
              min={0}
              max={100}
              placeholder="20"
              value={weightPercent}
              onChange={(e) => setWeightPercent(e.target.value)}
              className="md-input w-full px-3.5 py-2.5 text-sm font-mono"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
            Priority
          </label>
          <div className="md-segmented w-full">
            {(['low', 'medium', 'high'] as const).map((p) => (
              <button
                key={p}
                type="button"
                data-active={priority === p}
                onClick={() => setPriority(p)}
                className="flex-1 justify-center capitalize"
              >
                {priority === p && <Check className="w-3.5 h-3.5" />}
                <span>{p}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[var(--md-on-surface-variant)] mb-1.5">
            Notes (optional)
          </label>
          <textarea
            rows={3}
            placeholder="Submission notes, rubric reminders…"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="md-input w-full px-3.5 py-2.5 text-sm"
          />
        </div>

        <div className="flex justify-end gap-2 pt-3">
          <button type="button" onClick={onClose} className="md-btn-text px-5 py-2.5 text-sm">
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="md-btn-filled px-6 py-2.5 text-sm disabled:opacity-50"
          >
            {saving ? 'Adding…' : 'Save'}
          </button>
        </div>
      </form>
    </ModalShell>
  )
}
