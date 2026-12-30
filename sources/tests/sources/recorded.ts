import type { Scenario } from '@oevery/qysg-source-kit/testing'
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkExpectation, loadScenario, scenarioEvidence } from '@oevery/qysg-source-kit/testing'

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
    return {
      name,
      subdirectory,
      scenario,
      evidence,
    }
  })
}

/** Node 与正式 HTML 共同核对从页面材料独立确认的事实，不互相充当正确答案。 */
export function assertRecordedResult(
  input: { scenario: Scenario, evidence: ReturnType<typeof scenarioEvidence> },
  value: unknown,
) {
  const { evidence } = input
  assert.equal(evidence.requests, 'complete')
  assert.ok(evidence.expectation, '真实场景必须有关联的独立预期')
  checkExpectation(value, evidence.expectation)
}
