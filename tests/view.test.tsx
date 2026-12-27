import { describe, expect, it, vi } from 'vitest'
import { spinnerCells } from '../src/layout'
import { HINT, buildBand } from '../src/view'
import type { BandOptions, Thumb } from '../src/view'

type Node = { type: unknown; props: Record<string, any>; children: any[] }

const elements = { Box: 'Box', Text: 'Text', Button: 'Button', Raster: 'Raster', Image: 'Image' } as never

function walk(node: unknown, visit: (node: Node) => void): void {
  if (typeof node !== 'object' || node === null) return
  const current = node as Node
  visit(current)
  for (const child of current.children) walk(child, visit)
}

function all(node: unknown, type: string): Node[] {
  const found: Node[] = []
  walk(node, (candidate) => {
    if (candidate.type === type) found.push(candidate)
  })
  return found
}

function tileOf(band: unknown, id: string): Node {
  const tile = all(band, 'Box').find((box) => box.props.key === `tile:${id}`)
  if (tile === undefined) throw new Error(`no tile ${id}`)
  return tile
}

function textsOf(node: unknown): string[] {
  return all(node, 'Text').map((text) => text.children.join(''))
}

function item(id: string, status: 'loading' | 'ready' | 'failed', label = 'photo.png', width = 100, height = 100) {
  return { id, kind: 'path' as const, label, status, width, height }
}

function thumb(width = 4, height = 4): Thumb {
  return {
    image: { width, height, rgba: new Uint8Array(width * height * 4) },
    rgba: 'RGBA-BASE64',
  }
}

function options(overrides: Partial<BandOptions> = {}): BandOptions {
  return {
    elements,
    items: [],
    thumbs: new Map(),
    frame: 0,
    bodyColumns: 80,
    maxRows: 1000,
    pictures: false,
    offer: null,
    onRemove: vi.fn(),
    onOpen: vi.fn(),
    onAdd: vi.fn(),
    onDismiss: vi.fn(),
    ...overrides,
  }
}

describe('buildBand layout', () => {
  it('shows only the hint when there are no items', () => {
    const band = buildBand(options()) as unknown as Node
    expect(all(band, 'Button')).toEqual([])
    expect(textsOf(band)).toEqual([HINT])
  })

  it('puts the keyboard hint under the tiles', () => {
    const band = buildBand(options({ items: [item('a', 'failed')] })) as unknown as Node
    const last = band.children.at(-1)
    expect(last.type).toBe('Text')
    expect(last.props.dimColor).toBe(true)
    expect(last.children).toEqual([HINT])
    expect(HINT).toBe('ctrl+x tab: focus previews, Tab: next, Enter: press, Esc: back')
  })

  it('gives 25 references 25 tiles and 25 remove buttons, three per row at 80 columns', () => {
    const items = Array.from({ length: 25 }, (_unused, index) => item(`path:/tmp/img${index}.png`, 'loading', `img${index}.png`))
    const band = buildBand(options({ items })) as unknown as Node
    const rows = band.children.filter((child) => child.type === 'Box')
    expect(rows).toHaveLength(9)
    expect(rows.map((row) => row.children.length)).toEqual([3, 3, 3, 3, 3, 3, 3, 3, 1])
    expect(rows.map((row) => row.props.key)).toEqual(Array.from({ length: 9 }, (_unused, index) => `row:${index}`))
    const buttons = all(band, 'Button')
    expect(buttons).toHaveLength(50)
    expect(new Set(buttons.map((button) => button.props.key)).size).toBe(50)
    expect(new Set(all(band, 'Box').map((box) => box.props.key).filter((key) => String(key).startsWith('tile:'))).size).toBe(25)
  })

  it('puts one tile per row on a narrow body', () => {
    const items = [item('a', 'failed'), item('b', 'failed')]
    const band = buildBand(options({ items, bodyColumns: 30 })) as unknown as Node
    expect(band.children.filter((child) => child.type === 'Box').map((row) => row.children.length)).toEqual([1, 1])
  })

  it('spaces tiles in a row by one column', () => {
    const band = buildBand(options({ items: [item('a', 'failed')] })) as unknown as Node
    expect(band.children[0].props).toMatchObject({ flexDirection: 'row', columnGap: 1 })
  })

  it('draws every tile as a 22 column column box with a round border', () => {
    const band = buildBand(options({ items: [item('a', 'failed')] }))
    expect(tileOf(band, 'a').props).toMatchObject({ key: 'tile:a', flexDirection: 'column', width: 22, borderStyle: 'round' })
  })
})

describe('buildBand remove button', () => {
  it('has a unique key, a label naming the file and an x, in a right aligned row first in the tile', () => {
    const band = buildBand(options({ items: [item('a', 'failed', 'cat.png')] }))
    const tile = tileOf(band, 'a')
    const top = tile.children[0]
    expect(top.props.justifyContent).toBe('space-between')
    const button = top.children[1]
    expect(button.type).toBe('Button')
    expect(button.props.key).toBe('remove:a')
    expect(button.props.label).toBe('Remove cat.png')
    expect(button.children).toEqual(['x'])
  })

  it('calls onRemove with the item id when pressed', () => {
    const onRemove = vi.fn()
    const band = buildBand(options({ items: [item('a', 'failed'), item('b', 'failed')], onRemove }))
    const buttons = all(band, 'Button').filter((button) => String(button.props.key).startsWith('remove:'))
    buttons[1]?.props.onPress()
    expect(onRemove).toHaveBeenCalledTimes(1)
    expect(onRemove).toHaveBeenCalledWith('b')
  })

  it('appears on loading, ready and failed tiles alike', () => {
    const items = [item('l', 'loading'), item('r', 'ready'), item('f', 'failed')]
    const band = buildBand(options({ items, thumbs: new Map([['r', thumb()]]) }))
    expect(all(band, 'Button').map((button) => button.props.key)).toEqual(['open:l', 'remove:l', 'open:r', 'remove:r', 'open:f', 'remove:f'])
  })
})

describe('buildBand open button', () => {
  it('sits left of the remove button with a label naming the file and calls onOpen with the id', () => {
    const onOpen = vi.fn()
    const band = buildBand(options({ items: [item('a', 'failed', 'cat.png')], onOpen }))
    const button = tileOf(band, 'a').children[0].children[0]
    expect(button.props.key).toBe('open:a')
    expect(button.props.label).toBe('Open cat.png')
    expect(button.children).toEqual(['open'])
    button.props.onPress()
    expect(onOpen).toHaveBeenCalledWith('a')
  })
})

describe('buildBand clipboard tile', () => {
  it('is absent without an offer', () => {
    const band = buildBand(options({ items: [item('a', 'failed')] }))
    expect(all(band, 'Box').some((box) => box.props.key === 'tile:clipboard')).toBe(false)
  })

  it('comes after the file tiles with Add and dismiss buttons wired to the callbacks', () => {
    const onAdd = vi.fn()
    const onDismiss = vi.fn()
    const band = buildBand(
      options({ items: [item('a', 'failed')], offer: { status: 'loading', width: 0, height: 0 }, bodyColumns: 200, onAdd, onDismiss }),
    )
    const keys = all(band, 'Box').map((box) => box.props.key).filter((key) => String(key).startsWith('tile:'))
    expect(keys).toEqual(['tile:a', 'tile:clipboard'])
    const tile = tileOf(band, 'clipboard')
    const [add, dismiss] = tile.children[0].children
    expect(add.props).toMatchObject({ key: 'add:clipboard', label: 'Add clipboard picture', variant: 'primary' })
    expect(add.children).toEqual(['Add'])
    expect(dismiss.props.key).toBe('dismiss:clipboard')
    expect(dismiss.props.label).toBe('Dismiss clipboard picture')
    expect(dismiss.children).toEqual(['x'])
    add.props.onPress()
    dismiss.props.onPress()
    expect(onAdd).toHaveBeenCalledTimes(1)
    expect(onDismiss).toHaveBeenCalledTimes(1)
    expect(textsOf(tile).at(-1)).toBe('Clipboard picture')
  })

  it('draws the picture from the clipboard thumbnail when ready and pictures are on', () => {
    const band = buildBand(
      options({
        offer: { status: 'ready', width: 100, height: 100 },
        thumbs: new Map([['clipboard', thumb()]]),
        pictures: true,
      }),
    )
    expect(all(tileOf(band, 'clipboard'), 'Image')[0]?.props.key).toBe('picture:clipboard')
  })

  it('shows the clipboard tile as a name line only when pictures are off', () => {
    const band = buildBand(options({ offer: { status: 'loading', width: 0, height: 0 } }))
    const tile = tileOf(band, 'clipboard')
    expect(tile.children.map((child) => child.type)).toEqual(['Box', 'Text'])
    expect(tile.children[1].children).toEqual(['Clipboard picture'])
  })

  it('packs into the same rows as file tiles', () => {
    const band = buildBand(
      options({ items: [item('a', 'failed')], offer: { status: 'failed', width: 0, height: 0 }, bodyColumns: 200, pictures: true }),
    )
    expect(band.children.filter((child) => child.type === 'Box')[0].children).toHaveLength(2)
    expect(textsOf(tileOf(band, 'clipboard'))).toContain('No preview')
  })
})

describe('buildBand tile bodies with pictures on', () => {
  it('shows a spinner raster and Loading while the preview is made', () => {
    const band = buildBand(options({ items: [item('a', 'loading')], frame: 4, pictures: true }))
    const [spinner] = all(tileOf(band, 'a'), 'Raster')
    expect(spinner?.props).toMatchObject({ key: 'spinner:a', columns: 1, rows: 1, cells: spinnerCells(4) })
    const loading = all(tileOf(band, 'a'), 'Text').find((text) => text.children.join('') === 'Loading')
    expect(loading?.props.dimColor).toBe(true)
  })

  it('changes the spinner cells with the frame', () => {
    const first = buildBand(options({ items: [item('a', 'loading')], frame: 0, pictures: true }))
    const second = buildBand(options({ items: [item('a', 'loading')], frame: 1, pictures: true }))
    expect(all(first, 'Raster')[0]?.props.cells).not.toBe(all(second, 'Raster')[0]?.props.cells)
  })

  it('shows the spinner for a ready item whose thumbnail is not in memory', () => {
    const band = buildBand(options({ items: [item('a', 'ready')], pictures: true }))
    expect(all(band, 'Raster')[0]?.props.key).toBe('spinner:a')
  })

  it('shows a No preview tile for a failed item', () => {
    const band = buildBand(options({ items: [item('a', 'failed')], pictures: true }))
    const tile = tileOf(band, 'a')
    expect(textsOf(tile)).toContain('No preview')
    expect(all(tile, 'Raster')).toEqual([])
    expect(all(tile, 'Image')).toEqual([])
    expect(all(tile, 'Text').find((text) => text.children[0] === 'No preview')?.props.dimColor).toBe(true)
  })

  it('draws an Image with the thumbnail pixels, an aspect box and alt text', () => {
    const entry = thumb(8, 4)
    const band = buildBand(
      options({ items: [item('a', 'ready', 'wide.png', 200, 100)], thumbs: new Map([['a', entry]]), pictures: true }),
    )
    const [image] = all(tileOf(band, 'a'), 'Image')
    expect(image?.props).toEqual({
      key: 'picture:a',
      source: { rgba: 'RGBA-BASE64', width: 8, height: 4 },
      columns: 20,
      rows: 5,
      alt: 'Preview of wide.png',
    })
    expect(all(tileOf(band, 'a'), 'Raster')).toEqual([])
  })

  it('centers the body in a box 20 wide and 5 rows tall', () => {
    const band = buildBand(options({ items: [item('a', 'failed')], pictures: true }))
    expect(tileOf(band, 'a').children[1].props).toMatchObject({ width: 20, height: 5, alignItems: 'center', justifyContent: 'center' })
  })
})

describe('buildBand name-only tile with pictures off', () => {
  it('has no body box, Raster, Image, Loading or No preview for any status', () => {
    const thumbs = new Map([['r', thumb()]])
    const items = [item('l', 'loading'), item('r', 'ready'), item('f', 'failed')]
    const band = buildBand(options({ items, thumbs }))
    for (const id of ['l', 'r', 'f']) {
      const tile = tileOf(band, id)
      expect(all(tile, 'Raster')).toEqual([])
      expect(all(tile, 'Image')).toEqual([])
      expect(textsOf(tile)).not.toContain('Loading')
      expect(textsOf(tile)).not.toContain('No preview')
      expect(tile.children.map((child) => child.type)).toEqual(['Box', 'Text'])
    }
  })

  it('shows the header first and then the name line', () => {
    const band = buildBand(options({ items: [item('a', 'ready', 'cat.png')], thumbs: new Map([['a', thumb()]]) }))
    const tile = tileOf(band, 'a')
    expect(tile.children[0].props.justifyContent).toBe('space-between')
    expect(tile.children[1].children).toEqual(['cat.png'])
  })

  it('shows a short name in one line without truncation', () => {
    const band = buildBand(options({ items: [item('a', 'failed', 'cat.png')] }))
    const name = tileOf(band, 'a').children.at(-1)
    expect(name.type).toBe('Text')
    expect(name.props.wrap).toBeUndefined()
    expect(name.children).toEqual(['cat.png'])
  })

  it('wraps a long name over several lines whose joined text is the full name', () => {
    const label = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRS'
    const band = buildBand(options({ items: [item('a', 'failed', label)] }))
    const names = tileOf(band, 'a').children.slice(1)
    expect(names.map((text) => text.children)).toEqual([
      ['abcdefghijklmnopqrst'],
      ['uvwxyzABCDEFGHIJKLMN'],
      ['OPQRS'],
    ])
    expect(names.map((text) => text.children.join('')).join('')).toBe(label)
    expect(names.every((text) => text.props.wrap === undefined)).toBe(true)
  })

  it('keys each name line by tile and line index', () => {
    const band = buildBand(options({ items: [item('a', 'failed', 'abcdefghijklmnopqrstuvw')] }))
    const names = tileOf(band, 'a').children.slice(1)
    expect(names.map((text) => text.props.key)).toEqual(['name:a:0', 'name:a:1'])
  })

  it('wraps the name in picture tiles too, below the picture box', () => {
    const label = 'abcdefghijklmnopqrstuvw'
    const band = buildBand(options({ items: [item('a', 'ready', label)], thumbs: new Map([['a', thumb()]]), pictures: true }))
    const names = tileOf(band, 'a').children.slice(2)
    expect(names.map((text) => text.children.join(''))).toEqual(['abcdefghijklmnopqrst', 'uvw'])
  })
})

describe('buildBand small picture tiles', () => {
  it('draws a 16 wide tile whose 14 wide body holds a picture of at most 4 rows when the row limit is 9', () => {
    const band = buildBand(
      options({
        items: [item('a', 'ready', 'wide.png', 400, 100)],
        thumbs: new Map([['a', thumb(8, 2)]]),
        pictures: true,
        maxRows: 9,
      }),
    ) as unknown as Node
    const tile = tileOf(band, 'a')
    expect(tile.props).toMatchObject({ width: 16, borderStyle: 'round' })
    expect(tile.children.map((child) => child.type)).toEqual(['Box', 'Box', 'Text'])
    expect(tile.children[1].props).toMatchObject({ width: 14, height: 4, alignItems: 'center', justifyContent: 'center' })
    const [image] = all(tile, 'Image')
    expect(image?.props).toMatchObject({ key: 'picture:a', columns: 14, rows: 2, alt: 'Preview of wide.png' })
    expect(band.children.at(-1)?.children).toEqual([HINT])
  })

  it('keeps the same open and remove buttons as full tiles, without the plain flag', () => {
    const band = buildBand(options({ items: [item('a', 'failed', 'wide.png')], pictures: true, maxRows: 9 })) as unknown as Node
    const [open, remove] = tileOf(band, 'a').children[0].children
    expect(open.props).toMatchObject({ key: 'open:a', label: 'Open wide.png' })
    expect(open.props.plain).toBeUndefined()
    expect(open.children).toEqual(['open'])
    expect(remove.props).toMatchObject({ key: 'remove:a', label: 'Remove wide.png' })
    expect(remove.props.plain).toBeUndefined()
    expect(remove.children).toEqual(['x'])
  })

  it('shows a long name on one line cut in the middle instead of wrapping it', () => {
    const label = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRS'
    const band = buildBand(options({ items: [item('a', 'failed', label)], pictures: true, maxRows: 9 })) as unknown as Node
    const names = tileOf(band, 'a').children.slice(2)
    expect(names).toHaveLength(1)
    expect(names[0]?.type).toBe('Text')
    expect(names[0]?.props).toMatchObject({ key: 'name:a:0', wrap: 'truncate-middle' })
    expect(names[0]?.children).toEqual([label])
  })

  it('keeps the No preview text in a small tile of a failed item', () => {
    const band = buildBand(options({ items: [item('a', 'failed', 'wide.png')], pictures: true, maxRows: 9 })) as unknown as Node
    expect(textsOf(tileOf(band, 'a'))).toContain('No preview')
    expect(all(tileOf(band, 'a'), 'Image')).toEqual([])
  })

  it('shows the name line under the header in a full tile with pictures off at a row limit of 5', () => {
    const band = buildBand(options({ items: [item('a', 'failed', 'wide.png')], maxRows: 5 })) as unknown as Node
    expect(tileOf(band, 'a').children.map((child) => child.type)).toEqual(['Box', 'Text'])
    expect(band.children.at(-1)?.children).toEqual([HINT])
  })
})

describe('buildBand list mode', () => {
  it('lists a file with its name and plain open and x buttons when pictures are off and the row limit is 4', () => {
    const band = buildBand(options({ items: [item('a', 'failed', 'photo.png')], maxRows: 4 })) as unknown as Node
    expect(all(band, 'Box').some((box) => String(box.props.key).startsWith('tile:'))).toBe(false)
    expect(band.children.map((child) => child.type)).toEqual(['Box', 'Text'])
    const row = band.children[0] as Node
    expect(row.props).toMatchObject({ key: 'row:0', flexDirection: 'row', columnGap: 2 })
    const entry = row.children[0] as Node
    expect(entry.props).toMatchObject({ key: 'entry:a', flexDirection: 'row', columnGap: 1, width: 34 })
    expect(entry.children.map((child: Node) => child.type)).toEqual(['Box', 'Button', 'Button'])
    const name = entry.children[0].children[0] as Node
    expect(name.type).toBe('Text')
    expect(name.props.wrap).toBe('truncate-middle')
    expect(name.children).toEqual(['photo.png'])
    const [open, remove] = entry.children.slice(1) as Node[]
    expect(open?.props).toMatchObject({ key: 'open:a', label: 'Open photo.png', plain: true })
    expect(open?.children).toEqual(['open'])
    expect(remove?.props).toMatchObject({ key: 'remove:a', label: 'Remove photo.png', plain: true })
    expect(remove?.children).toEqual(['x'])
  })

  it('calls onOpen and onRemove with the item id from the list buttons', () => {
    const onOpen = vi.fn()
    const onRemove = vi.fn()
    const band = buildBand(options({ items: [item('a', 'failed')], maxRows: 4, onOpen, onRemove })) as unknown as Node
    const [open, remove] = (band.children[0] as Node).children[0]!.children.slice(1) as Node[]
    open?.props.onPress()
    remove?.props.onPress()
    expect(onOpen).toHaveBeenCalledTimes(1)
    expect(onOpen).toHaveBeenCalledWith('a')
    expect(onRemove).toHaveBeenCalledTimes(1)
    expect(onRemove).toHaveBeenCalledWith('a')
  })

  it('packs six entries 18 wide into two rows of four with no hint at a row limit of 2', () => {
    const items = Array.from({ length: 6 }, (_unused, index) => item(`i${index + 1}`, 'failed', `photo${index + 1}.png`))
    const band = buildBand(options({ items, maxRows: 2 })) as unknown as Node
    const rows = band.children.filter((child) => child.type === 'Box') as Node[]
    expect(rows.map((row) => row.props.key)).toEqual(['row:0', 'row:1'])
    expect(rows.map((row) => row.children.map((entry: Node) => entry.props.key))).toEqual([
      ['entry:i1', 'entry:i2', 'entry:i3', 'entry:i4'],
      ['entry:i5', 'entry:i6'],
    ])
    expect(all(band, 'Box').filter((box) => String(box.props.key).startsWith('entry:')).every((entry) => entry.props.width === 18)).toBe(true)
    expect(textsOf(band)).not.toContain(HINT)
  })

  it('keeps the hint under a list of six entries that still has room for it at a row limit of 3', () => {
    const items = Array.from({ length: 6 }, (_unused, index) => item(`i${index + 1}`, 'failed', `photo${index + 1}.png`))
    const band = buildBand(options({ items, maxRows: 3 })) as unknown as Node
    const rows = band.children.filter((child) => child.type === 'Box') as Node[]
    expect(rows.map((row) => row.children.length)).toEqual([3, 3])
    expect(all(band, 'Box').filter((box) => String(box.props.key).startsWith('entry:')).every((entry) => entry.props.width === 25)).toBe(true)
    expect(band.children.at(-1)?.children).toEqual([HINT])
  })

  it('lists the clipboard entry last with plain Add and dismiss buttons wired to the callbacks', () => {
    const onAdd = vi.fn()
    const onDismiss = vi.fn()
    const band = buildBand(
      options({ items: [item('a', 'failed')], offer: { status: 'loading', width: 0, height: 0 }, maxRows: 4, onAdd, onDismiss }),
    ) as unknown as Node
    const rows = band.children.filter((child) => child.type === 'Box') as Node[]
    expect(rows.map((row) => row.children[0].props.key)).toEqual(['entry:a', 'entry:clipboard'])
    const entry = rows[1]?.children[0] as Node
    expect(textsOf(entry)).toEqual(['Clipboard picture'])
    const [add, dismiss] = entry.children.slice(1) as Node[]
    expect(add?.props).toMatchObject({ key: 'add:clipboard', label: 'Add clipboard picture', variant: 'primary', plain: true })
    expect(add?.children).toEqual(['Add'])
    expect(dismiss?.props).toMatchObject({ key: 'dismiss:clipboard', label: 'Dismiss clipboard picture', plain: true })
    expect(dismiss?.children).toEqual(['x'])
    add?.props.onPress()
    dismiss?.props.onPress()
    expect(onAdd).toHaveBeenCalledTimes(1)
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('draws no picture, spinner, Loading or No preview for any status', () => {
    const items = [item('l', 'loading'), item('r', 'ready'), item('f', 'failed')]
    const band = buildBand(options({ items, thumbs: new Map([['r', thumb()]]), pictures: true, maxRows: 2 })) as unknown as Node
    expect(all(band, 'Image')).toEqual([])
    expect(all(band, 'Raster')).toEqual([])
    expect(textsOf(band)).not.toContain('Loading')
    expect(textsOf(band)).not.toContain('No preview')
    expect(all(band, 'Box').some((box) => String(box.props.key).startsWith('body:'))).toBe(false)
  })
})
