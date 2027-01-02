import { ByteReader } from '../core/ByteReader.ts'
import { DEMO_HEADER_SIZE, netMsgPayload, nextFrameOffset, readFrameHeader, readHeader } from './container.ts'
import { createDeltaTable } from './delta.ts'
import { parseNetMessages, type ParserState } from './messages.ts'
import { FrameType } from './types.ts'

/** Many HLTV demos leave the container checksum zero. Recover the first
 * matching protocol-48 svc_serverinfo from the bounded sign-on prefix,
 * using actual frame/message parsing (never pattern-search arbitrary bytes).
 */
export function readStartupMapCrc(bytes: Uint8Array): number {
  const header = readHeader(bytes)
  const fallback = header.mapCrc >>> 0
  if (header.netProtocol !== 48) return fallback
  const reader = new ByteReader(bytes)
  const state: ParserState = { hltv: false, deltas: createDeltaTable(), userMessages: new Map(), maxPlayers: 32 }
  const normalizedMap = (name: string) => name.toLowerCase().replace(/^maps\//, '').replace(/\.bsp$/, '')
  let result = 0
  const end = Math.min(bytes.length, header.directoryOffset)
  let offset = DEMO_HEADER_SIZE
  // ServerInfo normally appears in the first network frame. Bound all work.
  for (let count = 0; count < 256 && offset + 9 <= end; count++) {
    try {
      const frame = readFrameHeader(reader, offset)
      const next = nextFrameOffset(reader, frame)
      if (next <= offset || next > end) break
      if (frame.type === FrameType.NetMsgStart || frame.type === FrameType.NetMsg) {
        try {
          parseNetMessages(netMsgPayload(reader, frame), state, {
            onServerInfo: info => {
              if (info.protocol === 48 && info.gameDir.toLowerCase() === header.gameDir.toLowerCase()
                && normalizedMap(info.mapFileName) === normalizedMap(header.mapName)) result = info.mapCrc
            }
          })
        } catch { /* A later unsupported message does not invalidate parsed ServerInfo. */ }
        if (result !== 0) return result >>> 0
      }
      offset = next
    } catch { break }
  }
  return fallback
}
