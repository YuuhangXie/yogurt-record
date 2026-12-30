import { toMarkdownFile, toPlainText, whoSaid } from '../shared/exportNotes'
import { mdToDoc, type PMNode } from '../shared/markdown'
import type { ExportFormat, Meeting, Segment } from '../shared/types'

const clean = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/gu, '')
const single = (text: string) => clean(text).replace(/\s+/gu, ' ').trim()
const pad = (n: number, width = 2) => Math.floor(n).toString().padStart(width, '0')
function timestamp(value: number) {
  const ms = Math.max(0, Math.round(value))
  return pad(ms / 3600000) + ':' + pad(ms / 60000 % 60) + ':' + pad(ms / 1000 % 60) + ',' + pad(ms % 1000, 3)
}

function captions(lines: Segment[]) {
  const cues = lines.filter(s => Number.isFinite(s.startMs) && Number.isFinite(s.endMs) && s.endMs > s.startMs && single(s.text))
  if (!cues.length) throw new Error('No timed transcript to export')
  return cues.map((s, i) => [
    String(i + 1), timestamp(s.startMs) + ' --> ' + timestamp(s.endMs),
    single(whoSaid(s)) + '  ' + single(s.text), '',
  ].join('\r\n')).join('\r\n')
}

// Use the same document tree as the note editor. Links stay visible text and
// nothing in a meeting is resolved as an embedded file or a remote resource.
async function word(title: string, markdown: string) {
  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import('docx')
  const paragraphs: InstanceType<typeof Paragraph>[] = []
  const headings = [HeadingLevel.TITLE, HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3]
  const visit = (node: PMNode, depth = 0, prefix = '') => {
    const kids = node.content ?? []
    if (node.type === 'bulletList' || node.type === 'orderedList') {
      let n = Number(node.attrs?.start ?? 1)
      for (const li of kids) {
        const label = node.type === 'orderedList' ? String(n++) + '. ' : '• '
        li.content?.forEach((child, index) => visit(child, depth + 1, index ? '' : label))
      }
      return
    }
    const heading = node.type === 'heading' ? headings[paragraphs.length ? Math.min(3, Number(node.attrs?.level ?? 2)) : 0] : undefined
    const runs = kids.map(child => {
      const marks = child.marks ?? []
      const link = marks.find(m => m.type === 'link')
      const value = child.text ?? ''
      const url = link?.type === 'link' && /^https?:/i.test(link.attrs.href) && link.attrs.href !== value ? ' (' + link.attrs.href + ')' : ''
      return new TextRun({ text: value + url, bold: !!heading || marks.some(m => m.type === 'bold'),
        italics: marks.some(m => m.type === 'italic'), font: { ascii: 'Calibri', eastAsia: 'Microsoft YaHei' } })
    })
    paragraphs.push(new Paragraph({ heading, keepNext: !!heading, indent: { left: depth * 320 },
      spacing: { after: 100, line: 320 }, children: prefix ? [new TextRun(prefix), ...runs] : runs }))
  }
  for (const block of mdToDoc(clean(markdown)).content ?? []) visit(block)
  return Packer.toBuffer(new Document({ title: clean(title), creator: 'Yogurt Record', sections: [{ children: paragraphs }] }))
}

export async function exportMeeting(format: ExportFormat, meeting: Meeting, notes: string, segments: Segment[], credit: boolean) {
  const lines = segments.filter(s => !s.hidden).sort((a, b) => a.startMs - b.startMs)
  if (format === 'srt') return '\ufeff' + captions(lines)
  const markdown = toMarkdownFile(meeting, notes, lines, credit)
  if (format === 'docx') return word(meeting.title, markdown)
  if (format === 'txt') return '\ufeff' + toPlainText(markdown).replace(/\r?\n/g, '\r\n') + '\r\n'
  return markdown
}
