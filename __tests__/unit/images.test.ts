// @vitest-environment node
import { describe, test, expect } from 'vitest'
import sharp from 'sharp'
import { optimizeImage, UnsupportedImageError } from '@/lib/images'

const solid = (width: number, height: number) =>
  sharp({ create: { width, height, channels: 3, background: { r: 200, g: 30, b: 30 } } })

/** BMP 24 bits mínimo, vermelho */
function bmp(width: number, height: number) {
  const row = Math.ceil((width * 3) / 4) * 4
  const buffer = Buffer.alloc(54 + row * height)
  buffer.write('BM', 0)
  buffer.writeUInt32LE(buffer.length, 2)
  buffer.writeUInt32LE(54, 10)
  buffer.writeUInt32LE(40, 14)
  buffer.writeInt32LE(width, 18)
  buffer.writeInt32LE(height, 22)
  buffer.writeUInt16LE(1, 26)
  buffer.writeUInt16LE(24, 28)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) buffer[54 + y * row + x * 3 + 2] = 255
  return buffer
}

describe('optimizeImage', () => {
  test.each(['png', 'jpeg', 'tiff', 'gif', 'avif'] as const)('converte %s para WebP', async (format) => {
    const out = await optimizeImage(await solid(40, 20).toFormat(format).toBuffer())
    expect((await sharp(out.data).metadata()).format).toBe('webp')
    expect([out.width, out.height]).toEqual([40, 20])
  })

  test('converte BMP preservando a cor', async () => {
    const out = await optimizeImage(bmp(5, 3))
    const [r, g, b] = await sharp(out.data).raw().toBuffer()
    expect(r).toBeGreaterThan(230)
    expect(g + b).toBeLessThan(30)
  })

  test('reduz a largura para 2560', async () => {
    const out = await optimizeImage(await solid(4000, 1000).png().toBuffer())
    expect([out.width, out.height]).toEqual([2560, 640])
  })

  test('print comprido mantém a largura', async () => {
    const out = await optimizeImage(await solid(1200, 9000).png().toBuffer())
    expect([out.width, out.height]).toEqual([1200, 9000])
  })

  test('aplica a orientação do EXIF e descarta os metadados', async () => {
    const input = await solid(40, 20).jpeg().withMetadata({ orientation: 6 }).toBuffer()
    const out = await optimizeImage(input)
    expect([out.width, out.height]).toEqual([20, 40])
    expect((await sharp(out.data).metadata()).exif).toBeUndefined()
  })

  test('recusa o que não é imagem', async () => {
    await expect(optimizeImage(Buffer.from('só texto'))).rejects.toThrow(UnsupportedImageError)
  })
})
