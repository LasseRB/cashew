// Pictures made into a small square (PICTURE_SIZE) as a data URL short enough to keep in your
// choices. Browser only (canvas).
//   shrinkImage(file)  a picture you upload: cropped from the middle to fill the square
//   shrinkLogo(url)    a logo from the picture window: all of it fits inside the square
import { MAX_PICTURE, PICTURE_SIZE } from './pictures.js'

export async function shrinkImage(file) {
  if (!file?.type?.startsWith('image/')) throw new Error('Please choose a picture file, like a JPG or PNG.')
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('That picture could not be opened. Try a JPG or PNG.')
  }
  return squash(bitmap, 'cover', 'That picture is too detailed to keep. Try another one.')
}

export async function shrinkLogo(url) {
  let bitmap
  try {
    const res = await fetch(url)
    if (!res.ok) throw new Error(res.status)
    bitmap = await createImageBitmap(await res.blob())
  } catch {
    throw new Error('That logo could not be fetched. Check your internet connection and try again.')
  }
  return squash(bitmap, 'contain', 'That logo is too detailed to keep. Try another one.')
}

function squash(bitmap, fit, tooBig) {
  const S = PICTURE_SIZE
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = S
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  const draw = () => {
    if (fit === 'cover') {
      const side = Math.min(bitmap.width, bitmap.height)
      ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, S, S)
    } else {
      const k = S / Math.max(bitmap.width, bitmap.height)
      const w = bitmap.width * k
      const h = bitmap.height * k
      ctx.drawImage(bitmap, (S - w) / 2, (S - h) / 2, w, h)
    }
  }
  draw()
  try {
    // WebP where the browser makes it (Safari makes PNG instead, which keeps a logo's
    // see-through background if it is small enough), else JPEG; less quality until it fits.
    for (const type of ['image/webp', 'image/png', 'image/jpeg']) {
      if (type === 'image/jpeg' && fit === 'contain') {
        // JPEG has no see-through: logos sit on white, like the round logo pictures.
        ctx.globalCompositeOperation = 'destination-over'
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, S, S)
        ctx.globalCompositeOperation = 'source-over'
      }
      for (const quality of type === 'image/png' ? [1] : [0.85, 0.7, 0.55, 0.4]) {
        const url = canvas.toDataURL(type, quality)
        if (url.startsWith(`data:${type}`) && url.length <= MAX_PICTURE) return url
      }
    }
  } finally {
    bitmap.close?.()
  }
  throw new Error(tooBig)
}
