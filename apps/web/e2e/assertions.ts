import { expect, type Locator, type Page } from "@playwright/test";

export async function expectNoHorizontalOverflow(page: Page) {
  await page.evaluate(async () => { await document.fonts.ready; });
  const geometry = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth;
    return {
      viewport,
      width: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth),
      // Diagnostics only: off-canvas decorative art inside a clipped parent is legal.
      widest: [...document.querySelectorAll("main *")].map(element => ({
        tag: element.tagName, name: element.getAttribute("aria-label") ?? element.className?.toString().slice(0, 80),
        left: element.getBoundingClientRect().left, right: element.getBoundingClientRect().right,
      })).filter(item => item.left < -1 || item.right > viewport + 1).slice(0, 8),
    };
  });
  expect(geometry.width, `No page-level horizontal scrolling: ${JSON.stringify(geometry)}`).toBeLessThanOrEqual(geometry.viewport + 1);
}

export async function expectWithinViewportX(locator: Locator) {
  const bounds = await locator.evaluate(element => ({
    left: element.getBoundingClientRect().left,
    right: element.getBoundingClientRect().right,
    viewport: document.documentElement.clientWidth,
  }));
  expect(bounds.left, "Important content is not clipped at the left edge").toBeGreaterThanOrEqual(-1);
  expect(bounds.right, "Important content fits without horizontal scrolling").toBeLessThanOrEqual(bounds.viewport + 1);
}

/** Resolve actual rendered styles on the target and every ancestor, including translucent surfaces.
 * This deliberately does not assert CSS variable spellings or assume that a card has the canvas background.
 * Unsupported background images/gradients fail explicitly rather than reporting a made-up contrast ratio.
 */
export async function expectReadable(locator: Locator, options: { ratio?: number; minFontSize?: number; stroke?: boolean } = {}) {
  await expect(locator).toBeVisible();
  const reading = await locator.evaluate((element, stroke) => {
    type RGBA = [number, number, number, number];
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true })!;
    function color(css: string): RGBA {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = css;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = [...context.getImageData(0, 0, 1, 1).data];
      return [r!, g!, b!, a! / 255];
    }
    function over(top: RGBA, bottom: RGBA): RGBA {
      const alpha = top[3] + bottom[3] * (1 - top[3]);
      if (!alpha) return [0, 0, 0, 0];
      return [0, 1, 2].map(index => (top[index]! * top[3] + bottom[index]! * bottom[3] * (1 - top[3])) / alpha).concat(alpha) as RGBA;
    }
    const chain: Element[] = [];
    for (let node: Element | null = element; node; node = node.parentElement) chain.unshift(node);
    let background: RGBA = [255, 255, 255, 1];
    const backgrounds: RGBA[] = [];
    const images: string[] = [];
    for (const node of chain) {
      const style = getComputedStyle(node);
      background = over(color(style.backgroundColor), background);
      backgrounds.push(background);
      if (style.backgroundImage !== "none") images.push(`${node.tagName}: ${style.backgroundImage}`);
    }
    const style = getComputedStyle(element);
    const foreground = color(stroke ? style.stroke === "none" ? style.color : style.stroke : style.color);
    if (stroke) foreground[3] *= Number(style.strokeOpacity);
    let painted = over(foreground, background);
    let renderedBackground = background;
    // CSS opacity composites the entire group (both text and its surface) against its parent.
    for (let index = chain.length - 1; index >= 0; index--) {
      const opacity = Number(getComputedStyle(chain[index]!).opacity);
      if (opacity < 1) {
        const backdrop: RGBA = backgrounds[index - 1] ?? [255, 255, 255, 1];
        painted = over([painted[0], painted[1], painted[2], opacity], backdrop);
        renderedBackground = over([renderedBackground[0], renderedBackground[1], renderedBackground[2], opacity], backdrop);
      }
    }
    function luminance(value: RGBA) {
      const linear = value.slice(0, 3).map(component => {
        const channel = component / 255;
        return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
      });
      return .2126 * linear[0]! + .7152 * linear[1]! + .0722 * linear[2]!;
    }
    const foregroundLuminance = luminance(painted), backgroundLuminance = luminance(renderedBackground);
    return {
      foreground, background: renderedBackground, painted, images,
      ratio: (Math.max(foregroundLuminance, backgroundLuminance) + .05) / (Math.min(foregroundLuminance, backgroundLuminance) + .05),
      fontSize: parseFloat(style.fontSize), text: element.textContent?.trim().slice(0, 100),
    };
  }, Boolean(options.stroke));
  expect(reading.images, `Contrast target needs an explicit image/gradient sampling strategy, not an assumed flat background: ${JSON.stringify(reading)}`).toEqual([]);
  expect(reading.ratio, `Actual foreground/background contrast: ${JSON.stringify(reading)}`).toBeGreaterThanOrEqual(options.ratio ?? 4.5);
  if (!options.stroke) expect(reading.fontSize, `Important data remains readable: ${reading.text}`).toBeGreaterThanOrEqual(options.minFontSize ?? 12);
}

/** Match the provided nonlinear series, independent of SVG dimensions/padding or CSS classes. */
export async function expectProviderSeries(chart: Locator, supplied: readonly number[]) {
  await expect(chart).toBeVisible();
  const polyline = chart.locator("polyline");
  await expect(polyline).toHaveCount(1);
  const coordinates = (await polyline.getAttribute("points"))!.trim().split(/\s+/).map(pair => pair.split(",").map(Number));
  expect(coordinates).toHaveLength(supplied.length);
  const ys = coordinates.map(point => point[1]!);
  const top = Math.min(...ys), bottom = Math.max(...ys);
  const low = Math.min(...supplied), high = Math.max(...supplied);
  expect(bottom - top).toBeGreaterThan(0);
  coordinates.forEach(([x, y], index) => {
    expect(Number.isFinite(x) && Number.isFinite(y), `Finite chart point ${index}`).toBe(true);
    if (index) expect(x!).toBeGreaterThan(coordinates[index - 1]![0]!);
    expect(Math.abs((bottom - y!) / (bottom - top) - (supplied[index]! - low) / (high - low)), `Chart point ${index} comes from the supplied observation, not a decorative line`).toBeLessThan(.015);
  });
  await expectReadable(polyline, { ratio: 3, stroke: true });
}

export async function expectMainDataAboveFold(page: Page, locator: Locator) {
  await page.evaluate(async () => { await document.fonts.ready; });
  await expect(locator).toBeVisible();
  const row = await locator.boundingBox();
  expect(row, "The primary market row exists").not.toBeNull();
  if ((page.viewportSize()?.width ?? 0) >= 1000) {
    expect(row!.y, "A usable market row appears within the first 650 desktop pixels, not below a giant hero").toBeLessThanOrEqual(650);
  }
  expect(row!.y + row!.height, "The first complete market row is visible above the fold on desktop AND mobile").toBeLessThanOrEqual(page.viewportSize()!.height);
}

export function ribbonFrames(page: Page, canvas: Locator) {
  // Sample a strip through the wave instead of relying on CSS or a "running" flag.
  const pixels = () => canvas.evaluate((el: HTMLCanvasElement) =>
    el.getContext("2d")!.getImageData(Math.floor(el.width * .58), 0, 1, el.height).data
      .reduce((sum, value, i) => sum + value * (i + 1), 0));
  const settled = async () => {
    const frozen = await pixels();
    await page.evaluate(() => new Promise<void>(resolve => {
      let frames = 6;
      function step() { if (--frames) requestAnimationFrame(step); else resolve(); }
      requestAnimationFrame(step);
    }));
    expect(await pixels()).toBe(frozen);
    return frozen;
  };
  return { pixels, settled };
}
