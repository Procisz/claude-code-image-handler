import type { CoreEngineInterface } from 'claude-code'
import { encodeBase64 } from './base64'
import { wrapName } from './names'

export type CellBox = { columns: number; rows: number }

export type RendererEnv = Readonly<Record<string, string | undefined>>

export const TILE_INNER_WIDTH = 20
export const MIN_TILE_INNER_WIDTH = 16
export const PICTURE_ROWS = 5
export const TILE_BORDER = 2
export const TILE_GAP = 1
export const SMALL_TILE_INNER_WIDTH = 14
export const SMALL_PICTURE_ROWS = [4, 3, 2]
export const LIST_MIN_WIDTH = 18
export const LIST_MAX_WIDTH = 34
export const LIST_GAP = 2

export const SPINNER_FRAMES: readonly string[] = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']

const CELL_ASPECT = 2
const SPINNER_COLOR = 0x8ab4f8
const DEFAULT_COLOR = 0x01000000

export function tileInnerWidth(bodyColumns: number): number {
  return Math.min(TILE_INNER_WIDTH, Math.max(MIN_TILE_INNER_WIDTH, bodyColumns - TILE_BORDER))
}

export function pictureBox(
  width: number,
  height: number,
  innerWidth = TILE_INNER_WIDTH,
  maxRows = PICTURE_ROWS,
): CellBox {
  let rows = maxRows
  let columns = Math.round((rows * CELL_ASPECT * width) / height)
  if (columns > innerWidth) {
    columns = innerWidth
    rows = Math.round((columns * height) / (CELL_ASPECT * width))
  }
  return { columns: Math.max(1, columns), rows: Math.max(1, rows) }
}

export function tilesPerRow(bodyColumns: number, innerWidth = tileInnerWidth(bodyColumns)): number {
  const tile = innerWidth + TILE_BORDER
  return Math.max(1, Math.floor((bodyColumns + TILE_GAP) / (tile + TILE_GAP)))
}

export type TileFit = {
  mode: 'tiles'
  innerWidth: number
  pictureRows: number
  perRow: number
  wrapNames: boolean
  hint: boolean
}

export type ListFit = {
  mode: 'list'
  entryWidth: number
  perRow: number
  hint: boolean
}

export type BandFit = TileFit | ListFit

export type FitInput = {
  labels: readonly string[]
  bodyColumns: number
  maxRows: number
  pictures: boolean
}

type TileCandidate = Omit<TileFit, 'mode' | 'hint'>

const TILE_HEADER_ROWS = 1
const HINT_ROWS = 1

function tileBandHeight(labels: readonly string[], candidate: TileCandidate, pictures: boolean): number {
  const heights = labels.map(
    (label) =>
      TILE_BORDER +
      TILE_HEADER_ROWS +
      (pictures ? candidate.pictureRows : 0) +
      (candidate.wrapNames ? wrapName(label, candidate.innerWidth).length : 1),
  )
  let height = HINT_ROWS
  for (let start = 0; start < heights.length; start += candidate.perRow) {
    height += Math.max(...heights.slice(start, start + candidate.perRow))
  }
  return height
}

function fitList(count: number, bodyColumns: number, maxRows: number): ListFit {
  const maxPerRow = Math.max(1, Math.floor((bodyColumns + LIST_GAP) / (LIST_MIN_WIDTH + LIST_GAP)))
  const perRow = Math.min(maxPerRow, Math.max(1, Math.ceil(count / Math.max(1, maxRows - 1))))
  const entryWidth = Math.max(
    1,
    Math.min(LIST_MAX_WIDTH, Math.floor((bodyColumns - LIST_GAP * (perRow - 1)) / perRow)),
  )
  const rows = Math.ceil(count / perRow)
  return { mode: 'list', entryWidth, perRow, hint: rows + HINT_ROWS <= maxRows }
}

export function fitBand({ labels, bodyColumns, maxRows, pictures }: FitInput): BandFit {
  const full: TileCandidate = {
    innerWidth: tileInnerWidth(bodyColumns),
    pictureRows: PICTURE_ROWS,
    perRow: tilesPerRow(bodyColumns),
    wrapNames: true,
  }
  if (labels.length === 0) return { mode: 'tiles', ...full, hint: true }
  const small = SMALL_PICTURE_ROWS.map((pictureRows): TileCandidate => ({
    innerWidth: SMALL_TILE_INNER_WIDTH,
    pictureRows,
    perRow: tilesPerRow(bodyColumns, SMALL_TILE_INNER_WIDTH),
    wrapNames: false,
  }))
  const candidates = pictures ? [full, ...small] : [full]
  for (const candidate of candidates) {
    if (tileBandHeight(labels, candidate, pictures) <= maxRows) return { mode: 'tiles', ...candidate, hint: true }
  }
  return fitList(labels.length, bodyColumns, maxRows)
}

export async function readRendererEnv($: Pick<CoreEngineInterface, 'env'>): Promise<RendererEnv> {
  return {
    TERM: await $.env.get('TERM'),
    TERM_PROGRAM: await $.env.get('TERM_PROGRAM'),
    TMUX: await $.env.get('TMUX'),
    STY: await $.env.get('STY'),
    KITTY_WINDOW_ID: await $.env.get('KITTY_WINDOW_ID'),
    GHOSTTY_RESOURCES_DIR: await $.env.get('GHOSTTY_RESOURCES_DIR'),
    CLAUDE_CODE_FORCE_TERMINAL_IMAGES: await $.env.get('CLAUDE_CODE_FORCE_TERMINAL_IMAGES'),
    CLAUDE_CODE_SESSION_KIND: await $.env.get('CLAUDE_CODE_SESSION_KIND'),
    CLAUDE_IMAGE_HANDLER_RENDERER: await $.env.get('CLAUDE_IMAGE_HANDLER_RENDERER'),
  }
}

export function drawsPictures(env: RendererEnv, isFullscreen: boolean): boolean {
  const forced = env.CLAUDE_IMAGE_HANDLER_RENDERER
  if (forced === 'image' || forced === 'blocks') return forced === 'image'
  if (env.CLAUDE_CODE_FORCE_TERMINAL_IMAGES) return true
  if (env.TMUX || env.STY || env.CLAUDE_CODE_SESSION_KIND === 'bg') return false
  if (env.TERM_PROGRAM === 'iTerm.app') return isFullscreen
  return (
    Boolean(env.KITTY_WINDOW_ID || env.GHOSTTY_RESOURCES_DIR) ||
    /kitty|ghostty/i.test(env.TERM ?? '') ||
    /^ghostty$/i.test(env.TERM_PROGRAM ?? '')
  )
}

function packCells(words: Uint32Array): string {
  const bytes = new Uint8Array(words.length * 4)
  const view = new DataView(bytes.buffer)
  words.forEach((word, index) => view.setUint32(index * 4, word, true))
  return encodeBase64(bytes)
}

export function spinnerCells(frame: number): string {
  const glyph = SPINNER_FRAMES[frame % SPINNER_FRAMES.length] as string
  return packCells(Uint32Array.of(glyph.codePointAt(0) as number, SPINNER_COLOR, DEFAULT_COLOR))
}
