import { describe, expect, it } from 'vitest'
import {
  LIST_GAP,
  LIST_MAX_WIDTH,
  LIST_MIN_WIDTH,
  PICTURE_ROWS,
  SMALL_PICTURE_ROWS,
  SMALL_TILE_INNER_WIDTH,
  SPINNER_FRAMES,
  TILE_INNER_WIDTH,
  drawsPictures,
  fitBand,
  pictureBox,
  readRendererEnv,
  spinnerCells,
  tileInnerWidth,
  tilesPerRow,
} from '../src/layout'
import { createEngine } from './helpers/engine'

function words(base64: string): number[] {
  const bytes = Buffer.from(base64, 'base64')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  return Array.from({ length: bytes.length / 4 }, (_unused, index) => view.getUint32(index * 4, true))
}

describe('constants', () => {
  it('uses a 20 wide tile and a 5 row picture', () => {
    expect(TILE_INNER_WIDTH).toBe(20)
    expect(PICTURE_ROWS).toBe(5)
  })

  it('uses 14 wide small tiles, 4 to 2 row small pictures and a 18 to 34 wide list with a 2 column gap', () => {
    expect(SMALL_TILE_INNER_WIDTH).toBe(14)
    expect(SMALL_PICTURE_ROWS).toEqual([4, 3, 2])
    expect(LIST_MIN_WIDTH).toBe(18)
    expect(LIST_MAX_WIDTH).toBe(34)
    expect(LIST_GAP).toBe(2)
  })

  it('has ten braille spinner frames', () => {
    expect(SPINNER_FRAMES).toEqual(['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'])
  })
})

describe('pictureBox', () => {
  it('makes a square image 10 columns by 5 rows because a cell is twice as tall as wide', () => {
    expect(pictureBox(100, 100)).toEqual({ columns: 10, rows: 5 })
  })

  it('fills 20 columns and 5 rows when a wide image fits exactly', () => {
    expect(pictureBox(200, 100)).toEqual({ columns: 20, rows: 5 })
  })

  it('limits a very wide image to 20 columns and shortens the rows', () => {
    expect(pictureBox(400, 100)).toEqual({ columns: 20, rows: 3 })
  })

  it('keeps full height for a tall image and narrows the columns', () => {
    expect(pictureBox(80, 200)).toEqual({ columns: 4, rows: 5 })
  })

  it('never goes below one column', () => {
    expect(pictureBox(1, 1000)).toEqual({ columns: 1, rows: 5 })
  })

  it('never goes below one row', () => {
    expect(pictureBox(1000, 1)).toEqual({ columns: 20, rows: 1 })
  })

  it.for([
    [2, { columns: 4, rows: 2 }],
    [3, { columns: 6, rows: 3 }],
    [4, { columns: 8, rows: 4 }],
  ])('makes a square picture for a row limit of %i rows', ([maxRows, expected]) => {
    expect(pictureBox(100, 100, TILE_INNER_WIDTH, maxRows as number)).toEqual(expected)
  })

  it('makes a wide picture 8 columns by 2 rows for a row limit of 2', () => {
    expect(pictureBox(200, 100, TILE_INNER_WIDTH, 2)).toEqual({ columns: 8, rows: 2 })
  })

  it('makes a tall picture 3 columns by 4 rows for a row limit of 4', () => {
    expect(pictureBox(80, 200, TILE_INNER_WIDTH, 4)).toEqual({ columns: 3, rows: 4 })
  })

  it('caps a very wide picture at a 14 column inner width and shortens it to 2 rows', () => {
    expect(pictureBox(400, 100, SMALL_TILE_INNER_WIDTH, 4)).toEqual({ columns: 14, rows: 2 })
  })
})

describe('tilesPerRow with a small inner width', () => {
  it('fits four 16 wide small tiles in 80 columns', () => {
    expect(tilesPerRow(80, SMALL_TILE_INNER_WIDTH)).toBe(4)
  })

  it('fits one small tile in 10 columns', () => {
    expect(tilesPerRow(10, SMALL_TILE_INNER_WIDTH)).toBe(1)
  })
})

describe('fitBand', () => {
  const photo = ['photo.png']
  const long = ['abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRS']
  const fullTiles = { mode: 'tiles', innerWidth: 20, pictureRows: 5, perRow: 3, wrapNames: true, hint: true }
  const smallTiles = (pictureRows: number) => ({
    mode: 'tiles',
    innerWidth: 14,
    pictureRows,
    perRow: 4,
    wrapNames: false,
    hint: true,
  })

  it('keeps full tiles when the row limit is well above their height', () => {
    expect(fitBand({ labels: photo, bodyColumns: 80, maxRows: 20, pictures: true })).toEqual(fullTiles)
  })

  it('keeps full tiles when they exactly fit the row limit of 10', () => {
    expect(fitBand({ labels: photo, bodyColumns: 80, maxRows: 10, pictures: true })).toEqual(fullTiles)
  })

  it('switches to 4 row small pictures when full tiles are one row short', () => {
    expect(fitBand({ labels: photo, bodyColumns: 80, maxRows: 9, pictures: true })).toEqual(smallTiles(4))
  })

  it('switches to 3 row small pictures for a row limit of 8', () => {
    expect(fitBand({ labels: photo, bodyColumns: 80, maxRows: 8, pictures: true })).toEqual(smallTiles(3))
  })

  it('switches to 2 row small pictures for a row limit of 7', () => {
    expect(fitBand({ labels: photo, bodyColumns: 80, maxRows: 7, pictures: true })).toEqual(smallTiles(2))
  })

  it('falls back to the list when even 2 row small pictures do not fit a row limit of 6', () => {
    expect(fitBand({ labels: photo, bodyColumns: 80, maxRows: 6, pictures: true })).toEqual({
      mode: 'list',
      entryWidth: 34,
      perRow: 1,
      hint: true,
    })
  })

  it('lays six images in a list of 3 per row, 25 wide, with the hint in 3 rows', () => {
    const labels = Array.from({ length: 6 }, () => 'photo.png')
    expect(fitBand({ labels, bodyColumns: 80, maxRows: 3, pictures: true })).toEqual({
      mode: 'list',
      entryWidth: 25,
      perRow: 3,
      hint: true,
    })
  })

  it('drops the hint and packs four 18 wide entries per row when six images have only 2 rows', () => {
    const labels = Array.from({ length: 6 }, () => 'photo.png')
    expect(fitBand({ labels, bodyColumns: 80, maxRows: 2, pictures: true })).toEqual({
      mode: 'list',
      entryWidth: 18,
      perRow: 4,
      hint: false,
    })
  })

  it('raises the full tile height for a long label that wraps to three lines', () => {
    expect(fitBand({ labels: long, bodyColumns: 80, maxRows: 12, pictures: true })).toEqual(fullTiles)
  })

  it('shrinks a long label to a one line small tile when the wrapped full tile is one row short', () => {
    expect(fitBand({ labels: long, bodyColumns: 80, maxRows: 11, pictures: true })).toEqual(smallTiles(4))
  })

  it('goes from full tiles straight to the list when pictures are off', () => {
    expect(fitBand({ labels: photo, bodyColumns: 80, maxRows: 5, pictures: false })).toMatchObject({
      mode: 'tiles',
      innerWidth: 20,
      wrapNames: true,
      hint: true,
    })
    expect(fitBand({ labels: photo, bodyColumns: 80, maxRows: 4, pictures: false })).toEqual({
      mode: 'list',
      entryWidth: 34,
      perRow: 1,
      hint: true,
    })
  })

  it('takes each tile row as tall as its tallest tile', () => {
    const labels = ['a', 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRS']
    expect(fitBand({ labels, bodyColumns: 80, maxRows: 7, pictures: false })).toMatchObject({ mode: 'tiles', perRow: 3 })
    expect(fitBand({ labels, bodyColumns: 80, maxRows: 6, pictures: false })).toMatchObject({ mode: 'list' })
  })

  it('lists one image with no hint for a row limit of 0', () => {
    expect(fitBand({ labels: photo, bodyColumns: 80, maxRows: 0, pictures: true })).toEqual({
      mode: 'list',
      entryWidth: 34,
      perRow: 1,
      hint: false,
    })
  })

  it('lists one image with no hint for a row limit of 1', () => {
    expect(fitBand({ labels: photo, bodyColumns: 80, maxRows: 1, pictures: true })).toEqual({
      mode: 'list',
      entryWidth: 34,
      perRow: 1,
      hint: false,
    })
  })

  it('lists one image one entry per row in a narrow body of 10 columns', () => {
    expect(fitBand({ labels: photo, bodyColumns: 10, maxRows: 3, pictures: true })).toEqual({
      mode: 'list',
      entryWidth: 10,
      perRow: 1,
      hint: true,
    })
  })

  it('keeps full tiles one per row in a narrow body of 10 columns when the rows fit', () => {
    expect(fitBand({ labels: photo, bodyColumns: 10, maxRows: 20, pictures: true })).toEqual({
      mode: 'tiles',
      innerWidth: 16,
      pictureRows: 5,
      perRow: 1,
      wrapNames: true,
      hint: true,
    })
  })

  it('returns full tiles with only the hint when there are no labels, even with no room', () => {
    expect(fitBand({ labels: [], bodyColumns: 80, maxRows: 0, pictures: true })).toEqual(fullTiles)
  })
})

describe('tileInnerWidth', () => {
  it.for([
    [200, 20],
    [33, 20],
    [32, 20],
    [31, 20],
    [21, 19],
    [18, 16],
    [0, 16],
  ])('gives %i body columns an inner width of %i', ([columns, expected]) => {
    expect(tileInnerWidth(columns as number)).toBe(expected)
  })

  it('caps picture columns at a given inner width', () => {
    expect(pictureBox(200, 100, 20)).toEqual({ columns: 20, rows: 5 })
  })
})

describe('tilesPerRow', () => {
  it.for([
    [64, 2],
    [65, 2],
    [80, 3],
    [97, 4],
    [98, 4],
    [127, 5],
    [128, 5],
    [44, 1],
    [18, 1],
    [0, 1],
    [200, 8],
  ])('fits tiles in %i columns: %i per row', ([columns, expected]) => {
    expect(tilesPerRow(columns as number)).toBe(expected)
  })
})

describe('readRendererEnv', () => {
  it('reads every variable the renderer decision uses', async () => {
    const values = {
      TERM: 'xterm-kitty',
      TERM_PROGRAM: 'ghostty',
      TMUX: '/tmp/tmux',
      STY: '123.pts',
      KITTY_WINDOW_ID: '4',
      GHOSTTY_RESOURCES_DIR: '/g',
      CLAUDE_CODE_FORCE_TERMINAL_IMAGES: '1',
      CLAUDE_CODE_SESSION_KIND: 'bg',
      CLAUDE_IMAGE_HANDLER_RENDERER: 'blocks',
    }
    const engine = createEngine({ env: values })
    expect(await readRendererEnv(engine.$ as never)).toEqual(values)
  })

  it('leaves missing variables undefined', async () => {
    const env = await readRendererEnv(createEngine().$ as never)
    expect(env.TERM).toBeUndefined()
    expect(env.CLAUDE_IMAGE_HANDLER_RENDERER).toBeUndefined()
  })
})

describe('drawsPictures', () => {
  it('draws no pictures on a plain terminal', () => {
    expect(drawsPictures({}, true)).toBe(false)
    expect(drawsPictures({ TERM: 'xterm-256color', TERM_PROGRAM: 'Apple_Terminal' }, true)).toBe(false)
  })

  it('draws pictures when the override says image, even inside tmux', () => {
    expect(drawsPictures({ CLAUDE_IMAGE_HANDLER_RENDERER: 'image', TMUX: '1' }, false)).toBe(true)
  })

  it('draws no pictures when the override says blocks, even in kitty', () => {
    expect(
      drawsPictures({ CLAUDE_IMAGE_HANDLER_RENDERER: 'blocks', KITTY_WINDOW_ID: '1', CLAUDE_CODE_FORCE_TERMINAL_IMAGES: '1' }, true),
    ).toBe(false)
  })

  it('ignores an unknown override value', () => {
    expect(drawsPictures({ CLAUDE_IMAGE_HANDLER_RENDERER: 'auto' }, true)).toBe(false)
    expect(drawsPictures({ CLAUDE_IMAGE_HANDLER_RENDERER: 'auto', KITTY_WINDOW_ID: '1' }, true)).toBe(true)
  })

  it('draws pictures when Claude Code forces terminal images, even inside tmux', () => {
    expect(drawsPictures({ CLAUDE_CODE_FORCE_TERMINAL_IMAGES: '1', TMUX: '1' }, false)).toBe(true)
  })

  it('draws no pictures inside tmux', () => {
    expect(drawsPictures({ TMUX: '/tmp/tmux', KITTY_WINDOW_ID: '1' }, true)).toBe(false)
  })

  it('draws no pictures inside screen', () => {
    expect(drawsPictures({ STY: '1.pts', KITTY_WINDOW_ID: '1' }, true)).toBe(false)
  })

  it('draws no pictures in a background session', () => {
    expect(drawsPictures({ CLAUDE_CODE_SESSION_KIND: 'bg', KITTY_WINDOW_ID: '1' }, true)).toBe(false)
  })

  it('draws pictures in iTerm2 only in fullscreen', () => {
    expect(drawsPictures({ TERM_PROGRAM: 'iTerm.app' }, true)).toBe(true)
    expect(drawsPictures({ TERM_PROGRAM: 'iTerm.app' }, false)).toBe(false)
  })

  it('draws pictures in kitty by window id', () => {
    expect(drawsPictures({ KITTY_WINDOW_ID: '3' }, false)).toBe(true)
  })

  it('draws pictures in Ghostty by resources dir', () => {
    expect(drawsPictures({ GHOSTTY_RESOURCES_DIR: '/Applications/Ghostty' }, false)).toBe(true)
  })

  it('draws pictures when TERM names kitty or ghostty', () => {
    expect(drawsPictures({ TERM: 'xterm-kitty' }, false)).toBe(true)
    expect(drawsPictures({ TERM: 'xterm-ghostty' }, false)).toBe(true)
  })

  it('draws pictures when TERM_PROGRAM is ghostty in any case', () => {
    expect(drawsPictures({ TERM_PROGRAM: 'Ghostty' }, false)).toBe(true)
  })

  it('does not take a TERM_PROGRAM that merely contains ghostty', () => {
    expect(drawsPictures({ TERM_PROGRAM: 'notghostty' }, false)).toBe(false)
  })
})

describe('spinnerCells', () => {
  it('encodes the glyph, a blue foreground and the default background for frame 0', () => {
    expect(words(spinnerCells(0))).toEqual([0x280b, 0x8ab4f8, 0x01000000])
  })

  it('moves to the next braille glyph per frame', () => {
    expect(words(spinnerCells(3))[0]).toBe('⠸'.codePointAt(0))
  })

  it('wraps after the last frame', () => {
    expect(spinnerCells(10)).toBe(spinnerCells(0))
    expect(words(spinnerCells(19))[0]).toBe('⠏'.codePointAt(0))
  })
})
