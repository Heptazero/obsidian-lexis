// PDF text remains owned by PDF.js. Overlay anchors carry interaction geometry only.
export interface PdfTarget {
  anchor: HTMLElement;
  source: Range;
  left?: number;
  top?: number;
  right?: number;
  bottom?: number;
}

interface IndexedBox {
  anchor: HTMLElement;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface IndexedPdfLayer {
  hlLayer: HTMLElement | null;
  boxes: IndexedBox[];
  maxBottom: Float64Array;
  fallback: PdfTarget[];
}

const layers = new WeakMap<HTMLElement, IndexedPdfLayer>();
const sources = new WeakMap<HTMLElement, Range>();

export function setPdfTargets(layer: HTMLElement, items: PdfTarget[], hlLayer: HTMLElement | null = null): void {
  const boxes: IndexedBox[] = [];
  for (const item of items) {
    sources.set(item.anchor, item.source);
    if (item.left != null && item.top != null && item.right != null && item.bottom != null) {
      boxes.push({ anchor: item.anchor, left: item.left, top: item.top, right: item.right, bottom: item.bottom });
    }
  }
  boxes.sort((a, b) => a.top - b.top || a.left - b.left);
  const maxBottom = new Float64Array(boxes.length);
  let runningMax = -Infinity;
  for (let i = 0; i < boxes.length; i++) {
    if (boxes[i].bottom > runningMax) runningMax = boxes[i].bottom;
    maxBottom[i] = runningMax;
  }
  layers.set(layer, { hlLayer, boxes, maxBottom, fallback: items });
}

export function pdfTargetSource(anchor: HTMLElement): Range | undefined {
  return sources.get(anchor);
}

function isEligible(anchor: HTMLElement): boolean {
  return anchor.isConnected && !anchor.closest(".is-geometry-changing, .lexis-page-highlights-hidden");
}

function queryIndexed(indexed: IndexedPdfLayer, clientX: number, clientY: number): HTMLElement | null {
  const hl = indexed.hlLayer;
  if (!hl || !hl.isConnected || !indexed.boxes.length) return null;
  if (hl.classList.contains("is-geometry-changing") || hl.closest(".lexis-page-highlights-hidden")) return null;

  // Single O(1) layout read for the entire page instead of O(M) per-anchor getBoundingClientRect().
  const hlBB = hl.getBoundingClientRect();
  if (!hlBB.width || !hlBB.height) return null;
  if (clientX < hlBB.left || clientX > hlBB.right || clientY < hlBB.top || clientY > hlBB.bottom) return null;

  const scaleX = hlBB.width / (hl.offsetWidth || hlBB.width || 1);
  const scaleY = hlBB.height / (hl.offsetHeight || hlBB.height || 1);
  const x = (clientX - hlBB.left) / scaleX;
  const y = (clientY - hlBB.top) / scaleY;

  const { boxes, maxBottom } = indexed;
  // Binary search for the rightmost box with box.top <= y.
  let lo = 0;
  let hi = boxes.length - 1;
  let right = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (boxes[mid].top <= y) {
      right = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  for (let i = right; i >= 0 && maxBottom[i] >= y; i--) {
    const box = boxes[i];
    if (y <= box.bottom && x >= box.left && x <= box.right && isEligible(box.anchor)) {
      return box.anchor;
    }
  }
  return null;
}

export function pdfHighlightAt(event: MouseEvent): HTMLElement | null {
  const node = event.target as Node | null;
  const element = node?.nodeType === 1 ? node as Element : node?.parentElement;
  if (!element || element.closest(".lexis-popover, .annotationLayer, a, button")) return null;
  const layer = element.closest(".textLayer") || element.closest(".page")?.querySelector(":scope > .textLayer");
  if (!layer) return null;
  const indexed = layers.get(layer as HTMLElement);
  if (!indexed) return null;
  if (indexed.hlLayer && indexed.boxes.length) {
    return queryIndexed(indexed, event.clientX, event.clientY);
  }
  for (const { anchor } of indexed.fallback) {
    if (!isEligible(anchor)) continue;
    const rect = anchor.getBoundingClientRect();
    if (event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom) return anchor;
  }
  return null;
}
