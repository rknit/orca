import { describe, expect, it } from 'vitest'
import { Terminal } from '@xterm/headless'
import { installTerminalCapabilityReplyHandlers } from './terminal-capability-replies'

function writeTerminal(term: Terminal, data: string): Promise<void> {
  return new Promise((resolve) => term.write(data, resolve))
}

describe('installTerminalCapabilityReplyHandlers', () => {
  it('answers XTGETTCAP Ms with the OSC 52 terminfo value for Neovim', async () => {
    const term = new Terminal({ cols: 80, rows: 24, allowProposedApi: true })
    const replies: string[] = []
    let replaying = false
    const disposable = installTerminalCapabilityReplyHandlers({
      terminal: term as never,
      parser: term.parser,
      sendInput: (data) => {
        replies.push(data)
      },
      isReplaying: () => replaying
    })
    try {
      await writeTerminal(term, '\x1bP+q4d73\x1b\\')
      expect(replies).toEqual(['\x1bP1+r4D73=1B5D35323B25703125733B257032257307\x1b\\'])
      replaying = true
      await writeTerminal(term, '\x1bP+q4d73\x1b\\')
      expect(replies).toHaveLength(1)
    } finally {
      disposable.dispose()
      term.dispose()
    }
  })

  it.each([
    ['OSC 11 then CPR', '\x1b]11;?\x1b\\\x1b[6n', ['osc', 'cpr']],
    ['CPR then OSC 11', '\x1b[6n\x1b]11;?\x1b\\', ['cpr', 'osc']]
  ] as const)('preserves combined query order (%s)', async (_name, input, expectedKinds) => {
    const term = new Terminal({ cols: 80, rows: 24, allowProposedApi: true })
    term.options.theme = { background: '#ffffff' }
    const replies: string[] = []
    const disposable = installTerminalCapabilityReplyHandlers({
      terminal: term as never,
      parser: term.parser,
      sendInput: (data) => {
        replies.push(data)
      },
      isReplaying: () => false
    })
    const onData = term.onData((data) => replies.push(data))

    try {
      await writeTerminal(term, input)
      const kinds = replies.map((reply) => (reply.startsWith('\x1b]11;') ? 'osc' : 'cpr'))
      expect(kinds).toEqual(expectedKinds)
    } finally {
      onData.dispose()
      disposable.dispose()
      term.dispose()
    }
  })
})
