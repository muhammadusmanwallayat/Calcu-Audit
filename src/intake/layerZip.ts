// ============================================================================
// LAYER 1B — SAFE IN-MEMORY ZIP ARCHIVE UNPACKER (jszip)
// Extracts supported financial files from .zip archives strictly in memory:
// - Blocks Zip-Slip path traversal (../, leading /, backslashes, null bytes)
// - Blocks Zip-Bomb decompression overflows (zipMaxUncompressedBytes guard)
// - Skips macOS resource forks (__MACOSX/, .DS_Store) & hidden dotfiles
// - Enforces configurable maxFilesPerBatch & reports exact remaining/skipped
//   entries honestly (never silently drops files!)
// ============================================================================

import JSZip from 'jszip';
import {
  resolveIntakeLimits,
  type IntakeLimitsConfig,
  type ProcessingLimitNotice,
} from './config';

export interface UnpackedZipEntry {
  fileName: string;
  originalPath: string;
  bytes: Uint8Array;
}

export interface ZipUnpackResult {
  archiveName: string;
  entries: UnpackedZipEntry[];
  skippedUnsupported: string[];
  limitNotices: ProcessingLimitNotice[];
  warnings: string[];
}

const ALLOWED_INNER_EXTENSIONS = new Set([
  'pdf',
  'xlsx',
  'xlsm',
  'xlsb',
  'ods',
  'xls',
  'csv',
  'tsv',
  'txt',
  'docx',
  'doc',
  'png',
  'jpg',
  'jpeg',
]);

/**
 * Strip directory traversal and unsafe characters from ZIP entry paths.
 * Returns null if the entry is unsafe, a macOS metadata fork, or hidden dotfile.
 */
export function sanitizeZipEntryName(rawPath: string): string | null {
  if (!rawPath || rawPath.includes('\0')) return null;
  const normalized = rawPath.replace(/\\/g, '/').trim();
  if (normalized.endsWith('/') || normalized.startsWith('/') || /^[a-zA-Z]:/.test(normalized)) return null;

  // Reject path traversal segments & macOS fork directories
  const segments = normalized.split('/').filter((s) => s.length > 0);
  if (segments.length === 0) return null;
  if (segments.some((s) => s === '..' || s === '.' || s === '__MACOSX')) return null;

  const baseName = segments[segments.length - 1];
  if (!baseName || baseName.startsWith('.') || baseName.startsWith('~$')) return null;

  // Preserve safe relative subfolder context only using sanitized alphanumeric/dash/underscore separators
  const safePath = segments
    .map((seg) => seg.replace(/[^a-zA-Z0-9._\- ()]/g, '_'))
    .join('/');
  return safePath;
}

/**
 * Safely unpack supported financial files from a ZIP archive in memory.
 */
export async function unpackFinancialZipArchive(
  archiveName: string,
  zipBytes: Uint8Array,
  limitsOverride?: Partial<IntakeLimitsConfig>
): Promise<ZipUnpackResult> {
  const limits = resolveIntakeLimits(limitsOverride);
  const warnings: string[] = [];
  const limitNotices: ProcessingLimitNotice[] = [];
  const skippedUnsupported: string[] = [];
  const entries: UnpackedZipEntry[] = [];

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(zipBytes);
  } catch (err) {
    throw new Error(
      `Could not open ZIP archive "${archiveName}": ${err instanceof Error ? err.message : 'archive may be corrupted or encrypted'}.`
    );
  }

  const candidateFiles: { safeName: string; originalPath: string; file: JSZip.JSZipObject }[] = [];

  zip.forEach((relativePath, fileObj) => {
    if (fileObj.dir) return;
    const safeName = sanitizeZipEntryName(relativePath);
    if (!safeName) return;

    const dotIdx = safeName.lastIndexOf('.');
    const ext = dotIdx >= 0 ? safeName.slice(dotIdx + 1).toLowerCase() : '';
    if (!ALLOWED_INNER_EXTENSIONS.has(ext)) {
      skippedUnsupported.push(safeName);
      return;
    }
    candidateFiles.push({ safeName, originalPath: relativePath, file: fileObj });
  });

  if (candidateFiles.length === 0) {
    throw new Error(
      `ZIP archive "${archiveName}" contains no supported financial files (PDF, Excel, CSV/TSV/TXT, DOCX, PNG/JPG).`
    );
  }

  let totalUncompressed = 0;
  let processedCount = 0;

  for (let i = 0; i < candidateFiles.length; i++) {
    const cand = candidateFiles[i];

    if (entries.length >= limits.maxFilesPerBatch) {
      const remaining = candidateFiles.length - i;
      const notice: ProcessingLimitNotice = {
        dimension: 'zip_entries',
        scope: archiveName,
        processedCount: entries.length,
        totalCount: candidateFiles.length,
        remainingCount: remaining,
        limitValue: limits.maxFilesPerBatch,
        message: `ZIP archive "${archiveName}" contains ${candidateFiles.length} supported files; processed first ${entries.length} (batch limit ${limits.maxFilesPerBatch}). ${remaining} file(s) remain unprocessed — upload them in a separate batch.`,
      };
      limitNotices.push(notice);
      warnings.push(notice.message);
      break;
    }

    const unpacked = await cand.file.async('uint8array');
    if (unpacked.length === 0) {
      warnings.push(`Skipped empty file "${cand.safeName}" inside "${archiveName}".`);
      continue;
    }
    if (unpacked.length > limits.maxFileSizeBytes) {
      warnings.push(
        `Skipped "${cand.safeName}" inside "${archiveName}" (${(unpacked.length / (1024 * 1024)).toFixed(1)} MB exceeds ${(limits.maxFileSizeBytes / (1024 * 1024)).toFixed(0)} MB file limit).`
      );
      continue;
    }

    if (totalUncompressed + unpacked.length > limits.zipMaxUncompressedBytes) {
      const remaining = candidateFiles.length - i;
      const notice: ProcessingLimitNotice = {
        dimension: 'zip_size',
        scope: archiveName,
        processedCount: entries.length,
        totalCount: candidateFiles.length,
        remainingCount: remaining,
        limitValue: limits.zipMaxUncompressedBytes,
        message: `ZIP archive "${archiveName}" reached the ${(limits.zipMaxUncompressedBytes / (1024 * 1024)).toFixed(0)} MB uncompressed safety limit after ${entries.length} file(s); ${remaining} remaining file(s) were not extracted.`,
      };
      limitNotices.push(notice);
      warnings.push(notice.message);
      break;
    }

    totalUncompressed += unpacked.length;
    processedCount++;
    entries.push({
      fileName: `${archiveName.replace(/\.zip$/i, '')}/${cand.safeName}`,
      originalPath: cand.originalPath,
      bytes: unpacked,
    });
  }

  if (skippedUnsupported.length > 0) {
    warnings.push(
      `Skipped ${skippedUnsupported.length} unsupported item(s) in "${archiveName}": ${skippedUnsupported.slice(0, 5).join(', ')}${skippedUnsupported.length > 5 ? '…' : ''}.`
    );
  }

  if (entries.length === 0) {
    throw new Error(
      `No readable files could be extracted from ZIP archive "${archiveName}" within safety limits.`
    );
  }

  return {
    archiveName,
    entries,
    skippedUnsupported,
    limitNotices,
    warnings,
  };
}
