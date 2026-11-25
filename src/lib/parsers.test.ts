import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { scanLocalDirectory } from '../../scripts/sync/local-import'
import {
  classifyMaterialKind,
  inferModuleCode,
  parseIcalDeadlines,
  parseTranscript,
} from './parsers'

describe('inferModuleCode', () => {
  it('extracts University of Leeds module codes', () => {
    expect(inferModuleCode('202627_COMP3811_Computer_Graphics')).toBe('COMP3811')
    expect(inferModuleCode('Lecture 4 - MATH2010M Linear Algebra')).toBe('MATH2010M')
    expect(inferModuleCode('No code here')).toBeUndefined()
  })
})

describe('classifyMaterialKind', () => {
  it('classifies slides, labs, readings, and handouts deterministically', () => {
    expect(classifyMaterialKind('Week07_PBR.pptx')).toBe('slides')
    expect(classifyMaterialKind('COMP3811_CW2_Specification.pdf')).toBe('lab')
    expect(classifyMaterialKind('raft-extended-paper.pdf')).toBe('reading')
    expect(classifyMaterialKind('Marking_Rubric_2026.pdf')).toBe('handout')
  })
})

describe('parseTranscript', () => {
  it('parses WebVTT captions with speaker tags and timestamps', () => {
    const vtt = `WEBVTT

00:00:12.500 --> 00:00:18.000
<v Dr. Billeter>Good morning everyone. Today we derive the Cook-Torrance BRDF.

00:04:05.000 --> 00:04:11.200
Energy conservation requires that reflected light never exceeds incoming light.
`
    const res = parseTranscript(vtt, 'lecture07.vtt')
    expect(res.format).toBe('vtt')
    expect(res.segments).toHaveLength(2)
    expect(res.segments[0]).toEqual({
      startSeconds: 12.5,
      endSeconds: 18,
      speaker: 'Dr. Billeter',
      text: 'Good morning everyone. Today we derive the Cook-Torrance BRDF.',
    })
    expect(res.segments[1].startSeconds).toBe(245)
    expect(res.plainText).toContain('Cook-Torrance BRDF')
  })

  it('parses Panopto SRT captions', () => {
    const srt = `1
00:01:02,000 --> 00:01:08,500
Welcome to Distributed Systems.

2
00:01:08,500 --> 00:01:14,000
Today we examine Raft leader election.
`
    const res = parseTranscript(srt, 'panopto.srt')
    expect(res.format).toBe('srt')
    expect(res.segments).toHaveLength(2)
    expect(res.segments[0].startSeconds).toBe(62)
    expect(res.plainText).toContain('Raft leader election')
  })

  it('parses Panopto plain-text timestamp format', () => {
    const txt = `0:00:15
Welcome back to Machine Learning.

0:05:40
Support vectors are the points on the margin boundary.
`
    const res = parseTranscript(txt, 'transcript.txt')
    expect(res.format).toBe('panopto-txt')
    expect(res.segments).toHaveLength(2)
    expect(res.segments[1].startSeconds).toBe(340)
  })
})

describe('parseIcalDeadlines', () => {
  it('parses Minerva .ics events including folded lines and module codes', () => {
    const ics = `BEGIN:VCALENDAR
VERSION:2.0
BEGIN:VEVENT
UID:minerva-evt-101
SUMMARY:COMP3811 Coursework 2 Submission
DTSTART:20261204T140000Z
DTEND:20261204T150000Z
DESCRIPTION:Submit PBR shader code and report on
  Minerva before 15:00.
END:VEVENT
BEGIN:VEVENT
UID:minerva-evt-102
SUMMARY:COMP3611 Written Exam
DTSTART:20270118T090000Z
END:VEVENT
END:VCALENDAR`

    const items = parseIcalDeadlines(ics)
    expect(items).toHaveLength(2)
    expect(items[0].moduleCode).toBe('COMP3811')
    expect(items[0].kind).toBe('assignment')
    expect(items[0].description).toContain('Minerva before 15:00.')
    expect(items[0].externalId).toBe('ical_minerva-evt-101')
    expect(items[1].moduleCode).toBe('COMP3611')
    expect(items[1].kind).toBe('exam')
  })
})

describe('scanLocalDirectory', () => {
  it('scans module folders with transcripts, slides, and .ics calendars', async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'juniper-test-'))
    try {
      await fs.mkdir(path.join(tmp, 'COMP3811'), { recursive: true })
      await fs.writeFile(
        path.join(tmp, 'COMP3811', '2026-11-12-lecture-07-pbr.vtt'),
        'WEBVTT\n\n00:00:05.000 --> 00:00:10.000\nHello PBR world.\n',
      )
      await fs.writeFile(
        path.join(tmp, 'COMP3811', 'Week07_Slides.pdf'),
        Buffer.from('%PDF-1.4 mock'),
      )
      await fs.writeFile(
        path.join(tmp, 'calendar.ics'),
        'BEGIN:VCALENDAR\nBEGIN:VEVENT\nUID:u1\nSUMMARY:COMP3811 Lab 4\nDTSTART:20261201T120000Z\nEND:VEVENT\nEND:VCALENDAR',
      )

      const payload = await scanLocalDirectory(tmp, () => {})
      expect(payload.modules.map((m) => m.code)).toContain('COMP3811')
      expect(payload.lectures).toHaveLength(1)
      expect(payload.lectures[0].transcriptSegments).toHaveLength(1)
      expect(payload.materials).toHaveLength(1)
      expect(payload.materials[0].kind).toBe('slides')
      expect(payload.deadlines).toHaveLength(1)
      expect(payload.deadlines[0].moduleCode).toBe('COMP3811')
    } finally {
      await fs.rm(tmp, { recursive: true, force: true })
    }
  })
})
