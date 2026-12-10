// ============================================================================
// LAYER 1 — FILE IDENTIFICATION FROM MAGIC BYTES (NEVER TRUSTS EXTENSION)
// Handles wrong/missing extensions, empty files, corrupt binaries, >50 MB
// guard, password-protected OLE2/OOXML detection, and byte-level text encoding.
// ============================================================================

import {
  MAX_INTAKE_FILE_BYTES,
  type DetectedMagicType,
  type FileIdentificationResult,
  type TextEncodingOption,
} from './types';

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
const ZIP_MAGIC_1 = [0x50, 0x4b, 0x03, 0x04]; // PK..
const ZIP_MAGIC_2 = [0x50, 0x4b, 0x05, 0x06]; // empty zip
const OLE2_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPG_MAGIC = [0xff, 0xd8, 0xff];

function startsWithBytes(bytes: Uint8Array, sig: number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) {
    if (bytes[offset + i] !== sig[i]) return false;
  }
  return true;
}

function findAsciiSubstring(bytes: Uint8Array, needle: string, maxScan = 524_288): boolean {
  const len = Math.min(bytes.length, maxScan);
  const nLen = needle.length;
  if (nLen === 0 || len < nLen) return false;
  const firstCode = needle.charCodeAt(0);
  for (let i = 0; i <= len - nLen; i++) {
    if (bytes[i] !== firstCode) continue;
    let match = true;
    for (let j = 1; j < nLen; j++) {
      if (bytes[i + j] !== needle.charCodeAt(j)) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

function findUtf16LeSubstring(bytes: Uint8Array, needle: string, maxScan = 524_288): boolean {
  const len = Math.min(bytes.length, maxScan);
  const nLen = needle.length;
  if (len < nLen * 2) return false;
  for (let i = 0; i <= len - nLen * 2; i++) {
    if (bytes[i] !== needle.charCodeAt(0) || bytes[i + 1] !== 0) continue;
    let match = true;
    for (let j = 1; j < nLen; j++) {
      if (bytes[i + j * 2] !== needle.charCodeAt(j) || bytes[i + j * 2 + 1] !== 0) {
        match = false;
        break;
      }
    }
    if (match) return true;
  }
  return false;
}

/**
 * Parse entry filenames directly from the outer ZIP Central Directory (PK\x01\x02)
 * starting from the End-Of-Central-Directory record (PK\x05\x06).
 * This avoids false positives when a regular .zip archive contains uncompressed
 * .xlsx/.docx/.ods files whose inner bytes contain strings like "xl/workbook.xml".
 */
function extractZipCentralDirectoryEntries(bytes: Uint8Array): string[] | null {
  const minEocd = 22;
  if (bytes.length < minEocd) return null;

  // Locate End of Central Directory (PK\x05\x06) scanning backwards up to 65KB + 22 bytes
  const searchStart = Math.max(0, bytes.length - 65_557);
  let eocdOffset = -1;
  for (let i = bytes.length - minEocd; i >= searchStart; i--) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return null;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset + cdSize > bytes.length) return null;

  const names: string[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let pos = cdOffset;
  const cdEnd = cdOffset + cdSize;
  let guard = 0;

  while (pos + 46 <= cdEnd && guard < 10_000) {
    guard++;
    if (
      bytes[pos] !== 0x50 ||
      bytes[pos + 1] !== 0x4b ||
      bytes[pos + 2] !== 0x01 ||
      bytes[pos + 3] !== 0x02
    ) {
      break;
    }
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const nameStart = pos + 46;
    if (nameStart + nameLen > bytes.length) break;
    names.push(decoder.decode(bytes.subarray(nameStart, nameStart + nameLen)));
    pos = nameStart + nameLen + extraLen + commentLen;
  }

  return names;
}

/**
 * Inspect ZIP central directory entries to accurately distinguish XLSX, XLSM,
 * XLSB, ODS, and DOCX from multi-file .zip archives purely from container bytes.
 */
function inspectZipContainer(bytes: Uint8Array, declaredExt: string): DetectedMagicType {
  const cdEntries = extractZipCentralDirectoryEntries(bytes);

  const hasEntry = (needle: string): boolean => {
    if (cdEntries && cdEntries.length > 0) {
      return cdEntries.some((entry) => entry === needle || entry.startsWith(needle));
    }
    // Fallback for truncated/non-standard ZIP headers
    const tailStart = Math.max(0, bytes.length - 131_072);
    const tail = bytes.subarray(tailStart);
    return findAsciiSubstring(bytes, needle, 262_144) || findAsciiSubstring(tail, needle, tail.length);
  };

  if (
    hasEntry('META-INF/manifest.xml') &&
    (hasEntry('content.xml') || hasEntry('mimetype'))
  ) {
    return 'ods';
  }
  if (hasEntry('xl/workbook.bin')) {
    return 'xlsb';
  }
  if (hasEntry('xl/vbaProject.bin') || (hasEntry('xl/workbook.xml') && declaredExt === 'xlsm')) {
    return 'xlsm';
  }
  if (hasEntry('xl/workbook.xml') || hasEntry('xl/worksheets/')) {
    return 'xlsx';
  }
  if (hasEntry('word/document.xml')) {
    return 'docx';
  }
  return 'unknown';
}

/**
 * Inspect OLE2 compound binary container to distinguish XLS vs DOC vs encrypted OOXML.
 */
function inspectOleContainer(bytes: Uint8Array, declaredExt: string): {
  type: DetectedMagicType;
  encrypted: boolean;
} {
  const isEncryptedOoxml =
    findUtf16LeSubstring(bytes, 'EncryptedPackage') ||
    findUtf16LeSubstring(bytes, 'EncryptionInfo');

  if (isEncryptedOoxml) {
    const type: DetectedMagicType =
      declaredExt === 'xlsm' || declaredExt === 'xlsb' || declaredExt === 'xlsx'
        ? (declaredExt as DetectedMagicType)
        : 'xlsx';
    return { type, encrypted: true };
  }

  const isWord =
    findUtf16LeSubstring(bytes, 'WordDocument') ||
    findAsciiSubstring(bytes, 'WordDocument', 262_144);
  if (isWord) {
    return { type: 'doc', encrypted: false };
  }

  const isExcel =
    findUtf16LeSubstring(bytes, 'Workbook') ||
    findUtf16LeSubstring(bytes, 'Book') ||
    declaredExt === 'xls';
  if (isExcel) {
    return { type: 'xls', encrypted: false };
  }

  return { type: declaredExt === 'doc' ? 'doc' : 'xls', encrypted: false };
}

/**
 * Detect text encoding from BOM and UTF-8 validity check.
 */
export function detectTextEncoding(bytes: Uint8Array): {
  encoding: Exclude<TextEncodingOption, 'auto'>;
  hasBom: boolean;
  isLikelyText: boolean;
} {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { encoding: 'utf-8', hasBom: true, isLikelyText: true };
  }
  if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) {
    return { encoding: 'utf-16le', hasBom: true, isLikelyText: true };
  }
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    return { encoding: 'utf-16be', hasBom: true, isLikelyText: true };
  }

  const sampleLen = Math.min(bytes.length, 32_768);
  if (sampleLen === 0) {
    return { encoding: 'utf-8', hasBom: false, isLikelyText: false };
  }

  // Heuristic UTF-16 without BOM: high ratio of NUL bytes on odd or even positions
  let nulEven = 0;
  let nulOdd = 0;
  let controlBytes = 0;
  let highBytes = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i];
    if (b === 0) {
      if (i % 2 === 0) nulEven++;
      else nulOdd++;
    } else if (b < 0x09 || (b > 0x0d && b < 0x20 && b !== 0x1b)) {
      controlBytes++;
    } else if (b >= 0x80) {
      highBytes++;
    }
  }
  const half = sampleLen / 2;
  if (nulOdd > half * 0.35 && nulEven < half * 0.05) {
    return { encoding: 'utf-16le', hasBom: false, isLikelyText: true };
  }
  if (nulEven > half * 0.35 && nulOdd < half * 0.05) {
    return { encoding: 'utf-16be', hasBom: false, isLikelyText: true };
  }

  // Reject binary blobs with significant NUL or control bytes
  if (nulEven + nulOdd > 0 || controlBytes / sampleLen > 0.03) {
    return { encoding: 'utf-8', hasBom: false, isLikelyText: false };
  }

  // Strict UTF-8 validation via TextDecoder
  try {
    const dec = new TextDecoder('utf-8', { fatal: true });
    dec.decode(bytes.subarray(0, sampleLen));
    return { encoding: 'utf-8', hasBom: false, isLikelyText: true };
  } catch {
    // Non-UTF-8 8-bit text: distinguish Windows-1252 (0x80..0x9F printable punctuation/€) vs ISO-8859-1
    let hasWin1252Chars = false;
    for (let i = 0; i < sampleLen; i++) {
      if (bytes[i] >= 0x80 && bytes[i] <= 0x9f) {
        hasWin1252Chars = true;
        break;
      }
    }
    return {
      encoding: hasWin1252Chars || highBytes > 0 ? 'windows-1252' : 'iso-8859-1',
      hasBom: false,
      isLikelyText: true,
    };
  }
}

export function decodeBytesWithEncoding(
  bytes: Uint8Array,
  encoding: Exclude<TextEncodingOption, 'auto'>
): string {
  const decoder = new TextDecoder(encoding, { fatal: false });
  const text = decoder.decode(bytes);
  // Strip leading BOM if present
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

function classifyTextFlavor(sample: string, declaredExt: string): 'csv' | 'tsv' | 'txt' {
  const lines = sample
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 25);

  if (lines.length === 0) return 'txt';

  let tabLines = 0;
  let commaOrSemiLines = 0;
  let pipeLines = 0;
  for (const line of lines) {
    if (line.includes('\t')) tabLines++;
    if (line.includes(',') || line.includes(';')) commaOrSemiLines++;
    if ((line.match(/\|/g) || []).length >= 2) pipeLines++;
  }

  if (declaredExt === 'tsv' || (tabLines >= Math.max(2, lines.length * 0.4) && tabLines >= commaOrSemiLines)) {
    return 'tsv';
  }
  if (declaredExt === 'csv' || commaOrSemiLines >= Math.max(2, lines.length * 0.4)) {
    return 'csv';
  }
  if (pipeLines >= Math.max(2, lines.length * 0.4)) {
    return 'csv';
  }
  return 'txt';
}

export function identifyFileFromBytes(
  fileName: string,
  bytes: Uint8Array
): FileIdentificationResult {
  const warnings: string[] = [];
  const baseName = fileName || 'unnamed_file';
  const dotIdx = baseName.lastIndexOf('.');
  const declaredExt = dotIdx >= 0 ? baseName.slice(dotIdx + 1).toLowerCase() : '';

  if (bytes.length === 0) {
    throw new Error(`File "${baseName}" is empty (0 bytes). Please upload a readable financial file.`);
  }
  if (bytes.length > MAX_INTAKE_FILE_BYTES) {
    throw new Error(
      `File "${baseName}" (${(bytes.length / (1024 * 1024)).toFixed(1)} MB) exceeds the 50 MB local-processing limit. Split the file or export the relevant sheets and re-upload.`
    );
  }

  // 1. PDF (%PDF- anywhere within first 1024 bytes per PDF 1.7 spec)
  let pdfOffset = -1;
  const pdfScanLimit = Math.min(bytes.length - 5, 1024);
  for (let i = 0; i <= pdfScanLimit; i++) {
    if (startsWithBytes(bytes, PDF_MAGIC, i)) {
      pdfOffset = i;
      break;
    }
  }
  if (pdfOffset >= 0) {
    const mismatch = Boolean(declaredExt && declaredExt !== 'pdf');
    if (mismatch) {
      warnings.push(
        `Extension mismatch: file is named ".${declaredExt}" but magic bytes identify a PDF document. Parsing as PDF.`
      );
    }
    return {
      fileName: baseName,
      fileSize: bytes.length,
      declaredExt,
      detectedType: 'pdf',
      extensionMismatch: mismatch,
      isEncryptedZipOrOle: false,
      warnings,
    };
  }

  // 2. PNG / JPEG images (for Layer 4 local OCR)
  if (startsWithBytes(bytes, PNG_MAGIC)) {
    const mismatch = Boolean(declaredExt && declaredExt !== 'png');
    if (mismatch) warnings.push(`Extension ".${declaredExt}" differs from PNG magic bytes. Parsing as PNG image (OCR).`);
    return {
      fileName: baseName,
      fileSize: bytes.length,
      declaredExt,
      detectedType: 'png',
      extensionMismatch: mismatch,
      isEncryptedZipOrOle: false,
      warnings,
    };
  }
  if (startsWithBytes(bytes, JPG_MAGIC)) {
    const mismatch = Boolean(declaredExt && declaredExt !== 'jpg' && declaredExt !== 'jpeg');
    if (mismatch) warnings.push(`Extension ".${declaredExt}" differs from JPEG magic bytes. Parsing as JPEG image (OCR).`);
    return {
      fileName: baseName,
      fileSize: bytes.length,
      declaredExt,
      detectedType: 'jpg',
      extensionMismatch: mismatch,
      isEncryptedZipOrOle: false,
      warnings,
    };
  }

  // 3. ZIP-based office containers (.xlsx, .xlsm, .xlsb, .ods, .docx) or generic .zip archive
  if (startsWithBytes(bytes, ZIP_MAGIC_1) || startsWithBytes(bytes, ZIP_MAGIC_2)) {
    const zipType = inspectZipContainer(bytes, declaredExt);
    if (zipType === 'unknown') {
      const mismatch = Boolean(declaredExt && declaredExt !== 'zip');
      if (mismatch) {
        warnings.push(
          `Extension mismatch: file is named ".${declaredExt}" but magic bytes identify a ZIP archive. Unpacking supported financial files.`
        );
      }
      return {
        fileName: baseName,
        fileSize: bytes.length,
        declaredExt,
        detectedType: 'zip',
        extensionMismatch: mismatch,
        isEncryptedZipOrOle: false,
        warnings,
      };
    }
    const mismatch = Boolean(declaredExt && declaredExt !== zipType);
    if (mismatch) {
      warnings.push(
        `Extension mismatch: file is named ".${declaredExt}" but ZIP container bytes identify ".${zipType}". Parsing as ${zipType.toUpperCase()}.`
      );
    }
    return {
      fileName: baseName,
      fileSize: bytes.length,
      declaredExt,
      detectedType: zipType,
      extensionMismatch: mismatch,
      isEncryptedZipOrOle: false,
      warnings,
    };
  }

  // 4. OLE2 compound binary (.xls, .doc, or password-encrypted OOXML workbook)
  if (startsWithBytes(bytes, OLE2_MAGIC)) {
    const ole = inspectOleContainer(bytes, declaredExt);
    const mismatch = Boolean(declaredExt && declaredExt !== ole.type && !ole.encrypted);
    if (mismatch) {
      warnings.push(
        `Extension mismatch: file is named ".${declaredExt}" but OLE2 container identifies ".${ole.type}". Parsing as ${ole.type.toUpperCase()}.`
      );
    }
    return {
      fileName: baseName,
      fileSize: bytes.length,
      declaredExt,
      detectedType: ole.type,
      extensionMismatch: mismatch,
      isEncryptedZipOrOle: ole.encrypted,
      warnings,
    };
  }

  // 5. Text / CSV / TSV
  const encInfo = detectTextEncoding(bytes);
  if (encInfo.isLikelyText) {
    const sampleText = decodeBytesWithEncoding(
      bytes.subarray(0, Math.min(bytes.length, 32_768)),
      encInfo.encoding
    );
    const flavor = classifyTextFlavor(sampleText, declaredExt);
    const textExts = new Set(['csv', 'tsv', 'txt', 'tab', 'prn', '']);
    const mismatch = Boolean(declaredExt && !textExts.has(declaredExt));
    if (mismatch) {
      warnings.push(
        `Extension mismatch: file is named ".${declaredExt}" but contains ${encInfo.encoding.toUpperCase()} plain/delimited text. Parsing as ${flavor.toUpperCase()}.`
      );
    }
    return {
      fileName: baseName,
      fileSize: bytes.length,
      declaredExt,
      detectedType: flavor,
      extensionMismatch: mismatch,
      isEncryptedZipOrOle: false,
      detectedEncoding: encInfo.encoding,
      warnings,
    };
  }

  throw new Error(
    `File "${baseName}" appears corrupted or is an unsupported binary format. Supported formats: PDF, Excel (XLS/XLSX/XLSM/XLSB/ODS), CSV/TSV/TXT, DOCX/DOC, and PNG/JPG images.`
  );
}
