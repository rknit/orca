// XTGETTCAP (DCS + q Pt ST) answers terminfo capability probes without relying
// on the remote host's terminfo database. Neovim queries `Ms` to decide whether
// the terminal accepts OSC 52 clipboard writes, which is what makes yank reach
// the local clipboard over SSH.

const DCS = '\u001bP'
const ST = '\u001b\\'
const MAX_QUERY_HEX_CHARS = 4096

// xterm/kitty reply with the compiled terminfo value; parameter placeholders stay for the TUI.
const TERMCAP_VALUES: Record<string, string> = {
  Ms: '\u001b]52;%p1%s;%p2%s\u0007'
}

type DcsHandlerParser = {
  registerDcsHandler: (
    ident: { intermediates?: string; final: string },
    callback: (data: string) => boolean
  ) => { dispose: () => void }
}

export function terminalTermcapQueryReplies(data: string): string[] {
  if (!data || data.length > MAX_QUERY_HEX_CHARS) {
    return []
  }
  const replies: string[] = []
  for (const rawName of data.split(';')) {
    const nameHex = rawName.trim()
    if (nameHex.length === 0 || nameHex.length % 2 !== 0 || !/^[0-9A-Fa-f]+$/.test(nameHex)) {
      continue
    }
    const name = decodeHexAscii(nameHex)
    if (name === null) {
      continue
    }
    const value = TERMCAP_VALUES[name]
    if (value === undefined) {
      continue
    }
    replies.push(`${DCS}1+r${nameHex.toUpperCase()}=${encodeHexAscii(value)}${ST}`)
  }
  return replies
}

/** Share XTGETTCAP replies across visible xterm, hidden-pane emulators and mobile documents. */
export function installTerminalTermcapQueryResponder(deps: {
  parser: DcsHandlerParser
  /** Must already be gated to the reply owner for the chunk being parsed. */
  emitReply: (reply: string) => void
  /** False while replaying restored bytes, whose queries answer no one. */
  shouldReply?: () => boolean
}): { dispose: () => void } {
  return deps.parser.registerDcsHandler({ intermediates: '+', final: 'q' }, (data) => {
    if (deps.shouldReply?.() !== false) {
      for (const reply of terminalTermcapQueryReplies(data)) {
        deps.emitReply(reply)
      }
    }
    return true
  })
}

function decodeHexAscii(hex: string): string | null {
  let text = ''
  for (let index = 0; index < hex.length; index += 2) {
    const code = Number.parseInt(hex.slice(index, index + 2), 16)
    if (code < 0x20 || code > 0x7e) {
      return null
    }
    text += String.fromCharCode(code)
  }
  return text
}

function encodeHexAscii(value: string): string {
  let hex = ''
  for (let index = 0; index < value.length; index += 1) {
    hex += value.charCodeAt(index).toString(16).padStart(2, '0')
  }
  return hex.toUpperCase()
}
