// Reads a price from a screenshot on the phone itself. Used when no screenshot-reading service is set up.
// The picture never leaves the device.

/** Finds prices in pounds in a block of text. Returns pence, lowest first. */
export function pricesIn(text: string): number[] {
  const found = new Set<number>();
  const add = (raw: string) => {
    const pence = Math.round(Number(raw.replace(",", ".")) * 100);
    if (pence >= 300 && pence <= 50_000) found.add(pence);
  };
  for (const m of text.matchAll(/£\s?(\d{1,3}(?:[.,]\d{2})?)(?!\d)/g)) add(m[1]);
  // Some screens are read without the pound sign. Fall back to numbers that look like money.
  if (!found.size) for (const m of text.matchAll(/(?<![\d.,:])(\d{1,3}\.\d{2})(?![\d.,:])/g)) add(m[1]);
  return [...found].sort((a, b) => a - b);
}

/** Reads the picture and returns the lowest ride price on it, in pence, or null if none was found. */
export async function readPriceFromImage(image: HTMLCanvasElement): Promise<number | null> {
  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, { workerPath: "/ocr/worker.min.js", corePath: "/ocr", langPath: "/ocr", gzip: true });
  try {
    const { data } = await worker.recognize(image);
    return pricesIn(data.text)[0] ?? null;
  } finally {
    await worker.terminate();
  }
}
