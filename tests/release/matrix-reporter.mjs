import { writeFileSync } from 'node:fs'

// Preserve individual results even when a worker stops before the last case.
// Do not copy console output, URLs or browser attachments into the summary.
export default class MatrixReporter {
  onBegin(_config, suite) {
    this.tests = suite.allTests()
  }

  onEnd({ status }) {
    const cases = this.tests.map(test => ({
      title: test.title,
      status: test.results.at(-1)?.status ?? 'skipped',
      durationMs: test.results.reduce((sum, item) => sum + item.duration, 0),
      attempts: test.results.length,
    }))
    writeFileSync(process.env.READINESS_MATRIX, JSON.stringify({ status, cases }, null, 2), { flag: 'wx' })
  }
}
