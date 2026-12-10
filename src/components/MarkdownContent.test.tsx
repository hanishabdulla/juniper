import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { MarkdownContent } from './MarkdownContent'

describe('MarkdownContent', () => {
  it('renders bold, inline code, ordered lists, and paragraphs from Ask Juniper answers', () => {
    const sample = [
      'For the latest lecture week, **COMP2870 is the priority**.',
      '',
      '1. **PCA: explain variance.** See `COMP287001/LEC 2/01` at [05:28].',
      '2. **Confidence intervals:** sample mean `x̄`.',
    ].join('\n')

    const html = renderToStaticMarkup(<MarkdownContent content={sample} />)

    expect(html).toContain('<strong')
    expect(html).toContain('COMP2870 is the priority')
    expect(html).toContain('<ol')
    expect(html).toContain('<li')
    expect(html).toContain('<code')
    expect(html).toContain('COMP287001/LEC 2/01')
    expect(html).not.toContain('**')
  })

  it('renders GFM tables, blockquotes, and fenced code blocks', () => {
    const sample = [
      '## Key Formulas',
      '',
      '> Remember to show assumptions.',
      '',
      '```python',
      'mean = sum(xs) / len(xs)',
      '```',
      '',
      '| Topic | Module |',
      '| --- | --- |',
      '| PCA | COMP2870 |',
    ].join('\n')

    const html = renderToStaticMarkup(<MarkdownContent content={sample} />)

    expect(html).toContain('<h2')
    expect(html).toContain('<blockquote')
    expect(html).toContain('<pre')
    expect(html).toContain('<table')
    expect(html).toContain('COMP2870')
  })
})
