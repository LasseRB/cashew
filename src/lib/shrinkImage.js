// A picture you upload, made into a small square (PICTURE_SIZE, cropped from the middle) as
// a data URL short enough to keep in your choices. Browser only (canvas).
import { MAX_PICTURE, PICTURE_SIZE } from './pictures.js'

export async function shrinkImage(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Please choose a picture file, like a JPG or PNG.')
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('That picture could not be opened. Try a JPG or PNG.')
  }
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = PICTURE_SIZE
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, PICTURE_SIZE, PICTURE_SIZE)
  bitmap.close?.()
  // WebP where the browser makes it (Safari makes PNG instead), else JPEG; less quality until it fits.
  for (const type of ['image/webp', 'image/jpeg']) {
    for (const quality of [0.85, 0.7, 0.55, 0.4]) {
      const url = canvas.toDataURL(type, quality)
      if (url.startsWith(`data:${type}`) && url.length <= MAX_PICTURE) return url
    }
  }
  throw new Error('That picture is too detailed to keep. Try another one.')
}
