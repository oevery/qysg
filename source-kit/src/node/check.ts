import type { Chapter, SourceDefinition } from '../types/index.ts'
import type { EvidenceReport } from './evidence.ts'
import type { RunOptions, RunResult, Scenario } from './run.ts'
import { checkExpectation, EvidenceError, nodeValue, scenarioEvidence } from './evidence.ts'
import { seedInputs } from './record.ts'
import { runOperation, summarizeRun } from './run.ts'
import { loadScenario, scenarioFiles, scenarioPath } from './samples.ts'

type Step = 'search' | 'find' | 'info' | 'chapter' | 'content'
type Status = 'passed' | 'failed' | 'incomplete' | 'inconclusive'
type CheckRun = ReturnType<typeof summarizeRun> & {
  file?: string
  count?: number
  index?: number
  evidence?: EvidenceReport
}

interface CheckOptions extends RunOptions {
  files?: string[]
  bookUrl?: string
  chapter?: string
}

function failureStatus(result: RunResult, online: boolean) {
  const { code, statusCode } = result.diagnostic ?? {}
  if (code === 'unsupported')
    return 'incomplete'
  if (online && (code === 'timeout' || code === 'transport' || statusCode === 429 || (statusCode && statusCode >= 500)))
    return 'inconclusive'
  return 'failed'
}

function readable(chapter: Chapter) {
  return !chapter.isVolume && (!chapter.isVip || chapter.isPay)
}

function valid(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

/** 仅沿上一步返回的标识读取。离线时选用有对应输入的样本，每步保留独立回放环境。 */
export async function checkSource(source: SourceDefinition, options: CheckOptions = {}) {
  const online = options.network === true
  const runs: CheckRun[] = []
  const report = (status: Status, field?: string) => ({
    version: 1,
    sourceId: source.id,
    mode: online ? 'network' : 'offline',
    status,
    runs,
    ...(field
      ? {
          diagnostic: { field },
        }
      : {}),
  })
  const samples = online
    ? []
    : (options.files ?? scenarioFiles(source.id)).map(file => ({
        file,
        scenario: loadScenario(file),
      }))
  if (samples.some(item => item.scenario.sourceId !== source.id))
    return report('failed', 'scenario.sourceId')
  // 保留样本身份。同一搜索可以有不同 env、线路或初始缓存。
  const listings = online
    ? (await seedInputs(source.id, false)).map(([operation, args]) => ({ operation, args, sample: undefined }))
    : samples.map(sample => ({ operation: sample.scenario.operation, args: sample.scenario.args, sample }))
        .sort((a, b) => Number(b.operation === 'search') - Number(a.operation === 'search'))
  const hasDetail = (url: string) => online || samples.some(({ scenario }) => scenario.operation === 'info' && scenario.args[0] === url)
  const matches = (scenario: Scenario, op: Step, args: unknown[]) =>
    scenario.operation === op && scenario.args.every((value, i) => (i === 1 && value === null) || value === args[i])

  async function run<K extends Step>(op: K, args: unknown[], sample = samples.find(({ scenario }) => matches(scenario, op, args))) {
    if (!online && !sample) {
      return {
        stop: report('incomplete', `${op}.sample`),
      }
    }
    const result = await runOperation(source, op, sample?.scenario.args ?? args, {
      ...options,
      scenario: sample?.scenario,
    })
    const entry: CheckRun = {
      ...summarizeRun(result),
      file: sample && scenarioPath(sample.file),
      count: Array.isArray(result.data)
        ? result.data.length
        : undefined,
      index: op === 'content'
        ? Number(args[2])
        : undefined,
    }
    runs.push(entry)
    if (result.status === 'failed') {
      return {
        stop: report(failureStatus(result, online), result.diagnostic?.field ?? op),
      }
    }
    if (sample) {
      try {
        const { expectation, ...evidence } = scenarioEvidence(sample.file, sample.scenario)
        entry.evidence = evidence
        if (evidence.expected === 'unsupported') {
          return {
            stop: report('incomplete', 'evidence.expected'),
          }
        }
        if (expectation) {
          checkExpectation(nodeValue(source, op, result.data), expectation)
          evidence.expected = 'passed'
        }
      }
      catch (error) {
        if (entry.evidence)
          entry.evidence.expected = 'failed'
        return {
          stop: report('failed', error instanceof EvidenceError
            ? error.field
            : 'evidence.input'),
        }
      }
    }
    return { data: result.data }
  }

  let bookUrl: string | undefined
  for (const { operation: op, args, sample } of listings) {
    if (op !== 'search' && op !== 'find')
      continue
    const listing = await run(op, args, sample)
    if (listing.stop)
      return listing.stop
    const books = listing.data
    if (!Array.isArray(books) || books.some(book => !valid(book?.bookUrl) || !valid(book.name)))
      return report('failed', `${op}.items`)
    bookUrl = books.find(book => (!options.bookUrl || book.bookUrl === options.bookUrl) && hasDetail(book.bookUrl))?.bookUrl
    if (online || bookUrl)
      break
  }
  if (!bookUrl)
    return report('incomplete', runs.length ? 'info.bookUrl' : 'listing.input')
  const detail = await run('info', [bookUrl])
  if (detail.stop)
    return detail.stop
  const book = detail.data
  if (book?.bookUrl !== bookUrl || !valid(book.name) || !valid(book.tocUrl))
    return report('failed', 'info.identity')
  const toc = await run('chapter', [book.tocUrl, bookUrl])
  if (toc.stop)
    return toc.stop
  const chapters = toc.data
  if (!Array.isArray(chapters) || !chapters.length)
    return report('failed', 'chapter.items')
  const ids = new Set<string>()
  for (const [index, item] of chapters.entries()) {
    if (item?.index !== index || !valid(item.name))
      return report('failed', `chapter.items[${index}]`)
    if (!item.isVolume) {
      if (!valid(item.chapterId) || ids.has(item.chapterId))
        return report('failed', `chapter.items[${index}].chapterId`)
      ids.add(item.chapterId)
    }
  }
  const available = chapters.filter(readable)
  const selected = options.chapter ?? (online ? 'first' : undefined)
  let chapter: Chapter | undefined
  if (selected === undefined)
    chapter = available.find(item => samples.some(({ scenario }) => matches(scenario, 'content', [item.chapterId, bookUrl, item.index])))
  else if (selected === 'first')
    chapter = available[0]
  else if (selected === 'last')
    chapter = available.at(-1)
  else if (selected === 'middle')
    chapter = available[Math.floor(available.length / 2)]
  else
    chapter = available.find(item => item.index === Number(selected))
  if (!chapter)
    return report('incomplete', 'content.chapterId')
  const content = await run('content', [chapter.chapterId, bookUrl, chapter.index])
  if (content.stop)
    return content.stop
  return valid(content.data)
    ? report('passed')
    : report('failed', 'content.text')
}
