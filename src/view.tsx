import type { Elements, RenderElement } from 'claude-code'
import type { ClipboardOffer, PreviewItem } from '../types'
import type { RawImage } from './decode/types'
import { LIST_GAP, TILE_BORDER, TILE_GAP, fitBand, pictureBox, spinnerCells } from './layout'
import type { ListFit, TileFit } from './layout'
import { wrapName } from './names'

export type Thumb = {
  image: RawImage
  rgba: string
}

export type BandOptions = {
  elements: Elements['terminal']
  items: readonly PreviewItem[]
  thumbs: ReadonlyMap<string, Thumb>
  frame: number
  bodyColumns: number
  maxRows: number
  pictures: boolean
  offer: ClipboardOffer | null
  onRemove: (id: string) => void
  onOpen: (id: string) => void
  onAdd: () => void
  onDismiss: () => void
}

export const CLIPBOARD_ID = 'clipboard'
export const CLIPBOARD_LABEL = 'Clipboard picture'
export const HINT = 'ctrl+x tab: focus previews, Tab: next, Enter: press, Esc: back'

type ButtonSpec = {
  key: string
  label: string
  text: string
  variant?: 'primary'
  onPress: () => void
}

type Entry = {
  item: PreviewItem
  action: ButtonSpec
  remove: ButtonSpec
}

function entries(options: BandOptions): Entry[] {
  const files = options.items.map(
    (item): Entry => ({
      item,
      action: {
        key: `open:${item.id}`,
        label: `Open ${item.label}`,
        text: 'open',
        onPress: () => options.onOpen(item.id),
      },
      remove: {
        key: `remove:${item.id}`,
        label: `Remove ${item.label}`,
        text: 'x',
        onPress: () => options.onRemove(item.id),
      },
    }),
  )
  if (options.offer === null) return files
  return [...files, clipboardEntry(options, options.offer)]
}

function clipboardEntry(options: BandOptions, offer: ClipboardOffer): Entry {
  return {
    item: { id: CLIPBOARD_ID, kind: 'path', label: CLIPBOARD_LABEL, ...offer },
    action: {
      key: `add:${CLIPBOARD_ID}`,
      label: 'Add clipboard picture',
      text: 'Add',
      variant: 'primary',
      onPress: options.onAdd,
    },
    remove: {
      key: `dismiss:${CLIPBOARD_ID}`,
      label: 'Dismiss clipboard picture',
      text: 'x',
      onPress: options.onDismiss,
    },
  }
}

function button(options: BandOptions, spec: ButtonSpec, plain: boolean): RenderElement {
  const { Button } = options.elements
  return (
    <Button
      key={spec.key}
      label={spec.label}
      variant={spec.variant}
      plain={plain ? true : undefined}
      onPress={spec.onPress}
    >
      {spec.text}
    </Button>
  )
}

function tileBody(options: BandOptions, item: PreviewItem, fit: TileFit): RenderElement {
  const { Box, Image, Raster, Text } = options.elements
  const thumb = options.thumbs.get(item.id)
  if (item.status === 'failed') {
    return <Text dimColor>No preview</Text>
  }
  if (item.status === 'ready' && thumb !== undefined) {
    const { columns, rows } = pictureBox(item.width, item.height, fit.innerWidth, fit.pictureRows)
    return (
      <Image
        key={`picture:${item.id}`}
        source={{ rgba: thumb.rgba, width: thumb.image.width, height: thumb.image.height }}
        columns={columns}
        rows={rows}
        alt={`Preview of ${item.label}`}
      />
    )
  }
  return (
    <Box flexDirection="column" alignItems="center">
      <Raster key={`spinner:${item.id}`} columns={1} rows={1} cells={spinnerCells(options.frame)} />
      <Text dimColor>Loading</Text>
    </Box>
  )
}

function tile(options: BandOptions, entry: Entry, fit: TileFit): RenderElement {
  const { Box, Text } = options.elements
  const { item } = entry
  const header = (
    <Box justifyContent="space-between">
      {button(options, entry.action, false)}
      {button(options, entry.remove, false)}
    </Box>
  )
  const body = options.pictures
    ? [
        <Box
          key={`body:${item.id}`}
          width={fit.innerWidth}
          height={fit.pictureRows}
          alignItems="center"
          justifyContent="center"
        >
          {tileBody(options, item, fit)}
        </Box>,
      ]
    : []
  const name = fit.wrapNames
    ? wrapName(item.label, fit.innerWidth).map((line, index) => (
        <Text key={`name:${item.id}:${index}`}>{line}</Text>
      ))
    : [
        <Text key={`name:${item.id}:0`} wrap="truncate-middle">
          {item.label}
        </Text>,
      ]
  return (
    <Box
      key={`tile:${item.id}`}
      flexDirection="column"
      width={fit.innerWidth + TILE_BORDER}
      borderStyle="round"
      borderDimColor
    >
      {header}
      {body}
      {name}
    </Box>
  )
}

function listEntry(options: BandOptions, entry: Entry, fit: ListFit): RenderElement {
  const { Box, Text } = options.elements
  return (
    <Box key={`entry:${entry.item.id}`} flexDirection="row" columnGap={1} width={fit.entryWidth}>
      <Box flexGrow={1} flexShrink={1}>
        <Text wrap="truncate-middle">{entry.item.label}</Text>
      </Box>
      {button(options, entry.action, true)}
      {button(options, entry.remove, true)}
    </Box>
  )
}

function inRows(elements: RenderElement[], perRow: number): RenderElement[][] {
  const rows: RenderElement[][] = []
  for (let start = 0; start < elements.length; start += perRow) {
    rows.push(elements.slice(start, start + perRow))
  }
  return rows
}

export function buildBand(options: BandOptions): RenderElement {
  const { Box, Text } = options.elements
  const all = entries(options)
  const fit = fitBand({
    labels: all.map((entry) => entry.item.label),
    bodyColumns: options.bodyColumns,
    maxRows: options.maxRows,
    pictures: options.pictures,
  })
  const rows =
    fit.mode === 'tiles'
      ? inRows(
          all.map((entry) => tile(options, entry, fit)),
          fit.perRow,
        )
      : inRows(
          all.map((entry) => listEntry(options, entry, fit)),
          fit.perRow,
        )
  const gap = fit.mode === 'tiles' ? TILE_GAP : LIST_GAP
  return (
    <Box flexDirection="column">
      {rows.map((row, index) => (
        <Box key={`row:${index}`} flexDirection="row" columnGap={gap}>
          {row}
        </Box>
      ))}
      {fit.hint ? (
        <Text dimColor wrap="truncate">
          {HINT}
        </Text>
      ) : null}
    </Box>
  )
}
