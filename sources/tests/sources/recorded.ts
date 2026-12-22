import type { Book } from '@oevery/qysg-source-kit'
import type { Scenario } from '@oevery/qysg-source-kit/testing'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkContentExpectation, loadScenario, scenarioEvidence } from '@oevery/qysg-source-kit/testing'

interface Observations {
  sourceId: string
  info: Pick<Book, 'name' | 'bookUrl' | 'tocUrl'>
  search: { href: string, text: string }
  find: { href: string, text: string }
  chapter: { complete: boolean, items: { href: string, text: string }[] }
}

export function recordedCases(id: string, subdirectory = '') {
  const directory = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', id, subdirectory)
  // 显式清单防止文件缺失后自动减少用例，或把历史适配升级为真实采集。
  const names = id === 'fqsk'
    ? ['content-live', 'content-live-462751']
    : [
        'search-live',
        'info-live',
        'chapter-live',
        'content-live',
        'find-live',
      ]
  if (id === 'alicesw')
    names.push('content-illustrated')
  return names.map((name) => {
    const file = join(directory, `${name}.scenario.json`)
    const scenario = loadScenario(file)
    assert.equal(scenario.sourceId, id)
    assert.equal(scenario.operation, name.split('-')[0])
    const evidence = scenarioEvidence(file, scenario)
    let observations: Observations | undefined
    if (scenario.operation !== 'content') {
      const bytes = readFileSync(join(directory, 'live.observations.json'))
      const stored = JSON.parse(readFileSync(file, 'utf8'))
      assert.equal(createHash('sha256').update(bytes).digest('hex'), stored.evidence.observation.sha256)
      observations = JSON.parse(bytes.toString('utf8'))
      assert.equal(observations!.sourceId, id)
    }
    return {
      name,
      subdirectory,
      scenario,
      evidence,
      observations,
    }
  })
}

/** Node 与正式 HTML 共同核对从页面材料独立确认的事实，不互相充当正确答案。 */
export function assertRecordedResult(
  input: { scenario: Scenario, evidence: ReturnType<typeof scenarioEvidence>, observations?: Observations },
  value: unknown,
) {
  const { scenario, evidence, observations } = input
  assert.equal(evidence.requests, 'complete')
  if (scenario.operation === 'content') {
    assert.ok(evidence.expectation, '真实正文必须有关联的独立预期')
    checkContentExpectation(value, evidence.expectation)
    return
  }
  assert.ok(observations, '非正文必须有从页面材料独立确认的字段与链接')
  if (scenario.operation === 'info') {
    const book = value as Book
    assert.deepEqual({ name: book.name, bookUrl: book.bookUrl, tocUrl: book.tocUrl }, observations.info)
    return
  }
  assert.ok(Array.isArray(value))
  if (scenario.operation === 'chapter') {
    assert.equal(observations.chapter.complete, true)
    assert.deepEqual(value.map(chapter => chapter.chapterId), observations.chapter.items.map(item => item.href))
    assert.deepEqual(value.map(chapter => chapter.index), observations.chapter.items.map((_, index) => index))
    assert.deepEqual(value.map(chapter => chapter.name), observations.chapter.items.map(item => item.text))
    return
  }
  assert.ok(scenario.operation === 'search' || scenario.operation === 'find')
  const first = observations[scenario.operation]
  assert.equal(value[0].name, first.text)
  assert.equal(value[0].bookUrl, first.href)
}
