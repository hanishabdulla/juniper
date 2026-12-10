import ReactMarkdown from 'react-markdown'
import type { Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'

const markdownComponents: Components = {
  h1: ({ children }) => (
    <h1 className="font-display text-base font-semibold text-[var(--md-on-surface)] mt-4 mb-2 first:mt-0">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="font-display text-[15px] font-semibold text-[var(--md-on-surface)] mt-4 mb-2 first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="font-display text-sm font-semibold text-[var(--md-on-surface)] mt-3.5 mb-1.5 first:mt-0">
      {children}
    </h3>
  ),
  h4: ({ children }) => (
    <h4 className="font-display text-sm font-medium text-[var(--md-on-surface)] mt-3 mb-1 first:mt-0">
      {children}
    </h4>
  ),
  p: ({ children }) => <p className="mb-3 last:mb-0 leading-relaxed">{children}</p>,
  strong: ({ children }) => (
    <strong className="font-semibold text-[var(--md-on-surface)]">{children}</strong>
  ),
  em: ({ children }) => <em className="italic">{children}</em>,
  ul: ({ children }) => (
    <ul className="list-disc pl-5 mb-3 last:mb-0 space-y-1.5 marker:text-[var(--md-primary)]">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-5 mb-3 last:mb-0 space-y-1.5 marker:text-[var(--md-on-surface-variant)] marker:font-medium">
      {children}
    </ol>
  ),
  li: ({ children }) => (
    <li className="leading-relaxed pl-0.5 [&>p]:mb-1.5 [&>p:last-child]:mb-0">{children}</li>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-3 last:mb-0 pl-3.5 border-l-2 border-[var(--md-primary)] text-[var(--md-on-surface-variant)] italic">
      {children}
    </blockquote>
  ),
  pre: ({ children }) => (
    <pre className="my-3 last:mb-0 p-3.5 rounded-xl bg-[var(--md-surface-container-low)] border border-[var(--md-outline-variant)]/40 overflow-x-auto font-mono text-xs leading-relaxed text-[var(--md-on-surface)] [&_code]:bg-transparent [&_code]:p-0 [&_code]:text-inherit [&_code]:rounded-none [&_code]:text-xs">
      {children}
    </pre>
  ),
  code: ({ children }) => (
    <code className="font-mono text-[0.85em] px-1.5 py-0.5 rounded-md bg-[var(--md-surface-container-high)] text-[var(--md-on-surface)] break-words">
      {children}
    </code>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-[var(--md-primary)] underline underline-offset-2 hover:opacity-80 transition-opacity"
    >
      {children}
    </a>
  ),
  hr: () => <hr className="my-4 border-t border-[var(--md-outline-variant)]/50" />,
  table: ({ children }) => (
    <div className="my-3 last:mb-0 overflow-x-auto rounded-xl border border-[var(--md-outline-variant)]/50">
      <table className="w-full border-collapse text-xs text-left [&_tbody_tr:last-child_td]:border-b-0">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-[var(--md-surface-container-low)] text-[var(--md-on-surface)] font-semibold">
      {children}
    </thead>
  ),
  th: ({ children }) => (
    <th className="px-3 py-2 border-b border-[var(--md-outline-variant)]/50">{children}</th>
  ),
  td: ({ children }) => (
    <td className="px-3 py-2 border-b border-[var(--md-outline-variant)]/30 align-top">
      {children}
    </td>
  ),
}

export function MarkdownContent({
  content,
  className,
}: {
  content: string
  className?: string
}) {
  return (
    <div className={className}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={markdownComponents}>
        {content}
      </ReactMarkdown>
    </div>
  )
}
