import { Unzip, UnzipInflate } from "fflate";

/**
 * Streaming reader for Apple Health exports (export.zip or a bare export.xml).
 *
 * Exports are often 100 MB - 2 GB of XML, so nothing here ever holds the whole document:
 * bytes are read from Blob.stream(), unzipped chunk by chunk (fflate Unzip), decoded with a
 * streaming TextDecoder and fed to {@link HealthXmlScanner}, which keeps only the unfinished
 * tail of the text between chunks.
 */

// ------------------------------------------------------------------ XML scanner

export interface ScanHandlers {
  /** Start tag of every <Record ...> (self-closing or not; children are ignored). */
  record?: (tag: string) => void;
  /** Complete <Workout ...>...</Workout> element (children included). */
  workout?: (xml: string) => void;
}

/** Index of the '>' that ends the tag starting before `from`, skipping quoted attribute values. -1 = need more text. */
function tagEnd(b: string, from: number): number {
  let i = from;
  for (;;) {
    const gt = b.indexOf(">", i);
    if (gt < 0) return -1;
    const q = b.indexOf('"', i);
    if (q < 0 || gt < q) return gt;
    const q2 = b.indexOf('"', q + 1);
    if (q2 < 0) return -1;
    i = q2 + 1;
  }
}

/**
 * Incremental scanner: push() text in any chunking, it emits complete Record start tags and
 * complete Workout elements. Everything else (DTD, ActivitySummary, Correlation wrappers, closing
 * tags) is skipped.
 */
export class HealthXmlScanner {
  private buf = "";
  /** Elements given up on because they grew past maxElement chars. */
  oversized = 0;

  constructor(private h: ScanHandlers, private maxElement = 32 * 1024 * 1024) {}

  push(text: string) {
    if (!text) return;
    this.buf = this.buf ? this.buf + text : text;
    this.drain();
  }

  end() {
    this.drain();
    this.buf = "";
  }

  private drain() {
    const b = this.buf;
    let pos = 0;
    for (;;) {
      const lt = b.indexOf("<", pos);
      if (lt < 0) { pos = b.length; break; }
      // Need enough text to recognise "<Workout " (9 chars).
      if (b.length - lt < 9) { pos = lt; break; }
      const c = b.charCodeAt(lt + 1);
      if (c === 82 /* R */ && b.startsWith("<Record ", lt)) {
        const gt = tagEnd(b, lt + 8);
        if (gt < 0) { pos = this.wait(b, lt); if (pos !== lt) continue; break; }
        this.h.record?.(b.slice(lt, gt + 1));
        pos = gt + 1;
        continue;
      }
      if (c === 87 /* W */ && b.startsWith("<Workout ", lt)) {
        const gt = tagEnd(b, lt + 9);
        if (gt < 0) { pos = this.wait(b, lt); if (pos !== lt) continue; break; }
        if (b.charCodeAt(gt - 1) === 47 /* / */) {
          this.h.workout?.(b.slice(lt, gt + 1));
          pos = gt + 1;
          continue;
        }
        const close = b.indexOf("</Workout>", gt);
        if (close < 0) { pos = this.wait(b, lt); if (pos !== lt) continue; break; }
        this.h.workout?.(b.slice(lt, close + 10));
        pos = close + 10;
        continue;
      }
      pos = lt + 1;
    }
    this.buf = pos >= b.length ? "" : b.slice(pos);
  }

  /** Keep waiting for the element at `lt`, unless it is absurdly large: then skip past its '<'. */
  private wait(b: string, lt: number): number {
    if (b.length - lt > this.maxElement) {
      this.oversized++;
      return lt + 1;
    }
    return lt;
  }
}

// ------------------------------------------------------------------ attributes

const ENTITY: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

export function decodeXml(s: string): string {
  if (s.indexOf("&") < 0) return s;
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : "";
    }
    return ENTITY[e];
  });
}

const ATTR_RE = /([A-Za-z_:][\w:.-]*)\s*=\s*"([^"]*)"/g;

/** All attributes of one start tag, entities decoded. */
export function parseAttrs(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  ATTR_RE.lastIndex = 0;
  // Only the start tag: stop at the first unquoted '>'.
  const end = tagEnd(tag, 1);
  const head = end < 0 ? tag : tag.slice(0, end);
  let m: RegExpExecArray | null;
  while ((m = ATTR_RE.exec(head))) out[m[1]] = decodeXml(m[2]);
  return out;
}

/** Fast single-attribute read for hot paths (millions of Records). Raw value, not entity-decoded. */
export function attr(tag: string, name: string): string | null {
  const key = ` ${name}="`;
  const i = tag.indexOf(key);
  if (i < 0) return null;
  const s = i + key.length;
  const e = tag.indexOf('"', s);
  return e < 0 ? null : tag.slice(s, e);
}

/** Child start tags of an element, e.g. all <WorkoutStatistics .../> inside a Workout. */
export function childTags(xml: string, name: string): Record<string, string>[] {
  const out: Record<string, string>[] = [];
  const open = `<${name} `;
  let i = xml.indexOf(open, 1);
  while (i >= 0) {
    const gt = tagEnd(xml, i + open.length);
    if (gt < 0) break;
    out.push(parseAttrs(xml.slice(i, gt + 1)));
    i = xml.indexOf(open, gt);
  }
  return out;
}

// ------------------------------------------------------------------ dates

const HEALTH_DATE = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})(?:\.\d+)?\s*(?:([+-])(\d{2}):?(\d{2})|Z)?$/;

/** "2024-12-10 18:30:12 +0530" -> epoch ms (NaN if unparseable). */
export function parseHealthDate(s: string | null | undefined): number {
  if (!s) return NaN;
  const m = HEALTH_DATE.exec(s.trim());
  if (!m) return Date.parse(s);
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  if (!m[7]) return utc;
  const off = (+m[8] * 60 + +m[9]) * 60_000;
  return m[7] === "+" ? utc - off : utc + off;
}

// ------------------------------------------------------------------ byte stream -> text

export interface StreamResult {
  kind: "zip" | "xml";
}

/**
 * Read a Health export byte stream and hand decoded text to `onText` in order.
 * Zip archives are detected by the "PK" magic; only the `export.xml` entry is inflated
 * (export_cda.xml, GPX routes and ECGs are skipped without decompressing).
 */
export async function streamHealthText(
  stream: ReadableStream<Uint8Array>,
  totalBytes: number,
  onText: (text: string) => void,
  onProgress?: (fraction: number) => void,
): Promise<StreamResult> {
  const reader = stream.getReader();
  const decoder = new TextDecoder("utf-8");
  let read = 0;
  let head: Uint8Array | null = new Uint8Array(0);
  let kind: "zip" | "xml" | null = null;
  let unzip: Unzip | null = null;
  let found = false;
  let failure: unknown = null;

  const startZip = () => {
    unzip = new Unzip((file) => {
      if (found || !/(^|\/)export\.xml$/i.test(file.name)) return; // unstarted entries are skipped
      found = true;
      file.ondata = (err, data, final) => {
        if (failure) return;
        if (err) { failure = err; return; }
        try { onText(decoder.decode(data, { stream: !final })); } catch (e) { failure = e; }
      };
      file.start();
    });
    unzip.register(UnzipInflate);
  };

  const feed = (bytes: Uint8Array, final: boolean) => {
    if (kind === "zip") unzip!.push(bytes, final);
    else {
      const t = decoder.decode(bytes, { stream: !final });
      if (t) onText(t);
    }
    if (failure) throw failure;
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (value) read += value.byteLength;
    let chunk = value ?? new Uint8Array(0);
    if (head) {
      // Sniff the first bytes (may arrive split across tiny chunks).
      const merged: Uint8Array = new Uint8Array(head.length + chunk.length);
      merged.set(head);
      merged.set(chunk, head.length);
      if (merged.length < 4 && !done) { head = merged; continue; }
      head = null;
      chunk = merged;
      kind = merged[0] === 0x50 && merged[1] === 0x4b ? "zip" : "xml";
      if (kind === "zip") startZip();
    }
    feed(chunk, done);
    if (totalBytes > 0) onProgress?.(Math.min(1, read / totalBytes));
    if (done) break;
  }
  if (kind === "zip" && !found) throw new Error("This zip has no export.xml. Export it from the Health app: profile > Export All Health Data.");
  return { kind: kind ?? "xml" };
}
