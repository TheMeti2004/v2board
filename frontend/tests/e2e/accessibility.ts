import { expect, type Locator } from '@playwright/test'

export async function hitTarget(control: Locator) {
  await expect(control).toBeVisible()
  expect(await control.evaluate(node => {
    const box = node.getBoundingClientRect()
    return [-11.5, 0, 11.5].every(dx => [-11.5, 0, 11.5].every(dy =>
      node.contains(document.elementFromPoint(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy))
    ))
  }), '24px target free of adjacent controls').toBe(true)
}

// These checks use solid backgrounds with a possible translucent input layer.
export async function textContrast(target: Locator) {
  await expect(target).toBeVisible()
  return target.evaluate(node => {
    const channels = (color: string) => color.match(/[\d.]+/g)!.map(Number)
    const blend = (rgba: number[], base: number[], alpha = rgba[3] ?? 1) =>
      base.map((value, i) => value * (1 - alpha) + rgba[i]! * alpha)
    const luminance = (rgb: number[]) => rgb.reduce((sum, channel, i) => {
      const c = channel / 255
      return sum + [0.2126, 0.7152, 0.0722][i]! * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    }, 0)
    const style = getComputedStyle(node, node.matches('input') ? '::placeholder' : null)
    const layers: number[][] = []
    for (let el: Element | null = node; el; el = el.parentElement) {
      const layer = channels(getComputedStyle(el).backgroundColor)
      layers.push(layer)
      if (layer[3] === undefined || layer[3] === 1) break
    }
    const bg = layers.reduceRight((base, layer) => blend(layer, base), [255, 255, 255])
    const color = channels(style.color)
    const a = luminance(blend(color, bg, Number(style.opacity) * (color[3] ?? 1)))
    const b = luminance(bg)
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  })
}
