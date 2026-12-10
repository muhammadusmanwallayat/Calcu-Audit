import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  evaluateEngagementAccess,
  evaluateWorkingPaperReviewAccess,
  evaluateCompletionGateOverride,
  hasRolePermission,
  sanitizeSpreadsheetCell,
  type AuthenticatedActor,
  type EngagementAccessRecord,
} from '../src/lib/rbac';
import { sanitizeZipEntryName, unpackFinancialZipArchive } from '../src/intake/layerZip';
import JSZip from 'jszip';

describe('CalcuAudit — Security, Authorization, RBAC & Data Isolation Suite (Section 20 & 22)', () => {
  const engagementA: EngagementAccessRecord = {
    engagementId: 'ENG-2025-ALPHA',
    ownerId: 'uid-partner-1',
    teamMemberUids: ['uid-partner-1', 'uid-manager-1', 'uid-auditor-1', 'uid-reviewer-1', 'uid-readonly-1'],
    status: 'Fieldwork',
  };

  const partner: AuthenticatedActor = {
    uid: 'uid-partner-1',
    email: 'partner@firm.example',
    emailVerified: true,
    role: 'Engagement Partner',
    assignedEngagementIds: ['ENG-2025-ALPHA'],
  };

  const auditor: AuthenticatedActor = {
    uid: 'uid-auditor-1',
    email: 'auditor@firm.example',
    emailVerified: true,
    role: 'Auditor',
    assignedEngagementIds: ['ENG-2025-ALPHA'],
  };

  const readOnlyUser: AuthenticatedActor = {
    uid: 'uid-readonly-1',
    email: 'observer@firm.example',
    emailVerified: true,
    role: 'Read-only user',
    assignedEngagementIds: ['ENG-2025-ALPHA'],
  };

  const outsideTenantUser: AuthenticatedActor = {
    uid: 'uid-other-client-999',
    email: 'other@competitor.example',
    emailVerified: true,
    role: 'Engagement Partner',
    assignedEngagementIds: ['ENG-2025-OTHER'],
  };

  it('enforces engagement-level tenant isolation: unauthorized user cannot view or modify another engagement', () => {
    const readRes = evaluateEngagementAccess(outsideTenantUser, engagementA, 'engagement:read');
    assert.equal(readRes.allowed, false);
    assert.match(readRes.reason, /not authorized/i);

    const writeRes = evaluateEngagementAccess(outsideTenantUser, engagementA, 'aje:post');
    assert.equal(writeRes.allowed, false);
  });

  it('enforces 7-role RBAC matrix: Read-only user cannot mutate or post AJEs; only Partner/Admin can approve final audit or override gate', () => {
    assert.equal(evaluateEngagementAccess(readOnlyUser, engagementA, 'engagement:read').allowed, true);
    assert.equal(evaluateEngagementAccess(readOnlyUser, engagementA, 'aje:propose').allowed, false);
    assert.equal(evaluateEngagementAccess(readOnlyUser, engagementA, 'aje:post').allowed, false);
    assert.equal(evaluateEngagementAccess(auditor, engagementA, 'aje:propose').allowed, true);
    assert.equal(evaluateEngagementAccess(auditor, engagementA, 'report:final_approve').allowed, false);
    assert.equal(evaluateEngagementAccess(partner, engagementA, 'report:final_approve').allowed, true);
    assert.equal(hasRolePermission('Administrator', 'admin:manage_roles'), true);
    assert.equal(hasRolePermission('Audit Manager', 'completion_gate:override'), false);
  });

  it('enforces ISA 220 segregation of duties: preparer cannot self-review their own working paper', () => {
    const selfReview = evaluateWorkingPaperReviewAccess(partner, engagementA, partner.uid);
    assert.equal(selfReview.allowed, false);
    assert.match(selfReview.reason, /Segregation of duties/i);

    const independentReview = evaluateWorkingPaperReviewAccess(partner, engagementA, auditor.uid);
    assert.equal(independentReview.allowed, true);
  });

  it('locks Completed engagements against mutation and requires documented rationale for Partner completion overrides', () => {
    const completedEng: EngagementAccessRecord = { ...engagementA, status: 'Completed' };
    assert.equal(evaluateEngagementAccess(partner, completedEng, 'engagement:read').allowed, true);
    assert.equal(evaluateEngagementAccess(partner, completedEng, 'aje:post').allowed, false);

    assert.equal(evaluateCompletionGateOverride(partner, engagementA, 'short').allowed, false);
    assert.equal(
      evaluateCompletionGateOverride(
        partner,
        engagementA,
        'Engagement Partner reviewed immaterial disclosure item and documented formal sign-off per ISA 220.'
      ).allowed,
      true
    );
  });

  it('blocks Zip-Slip traversal and sanitizes spreadsheet formula injection payloads', async () => {
    assert.equal(sanitizeZipEntryName('../../../etc/passwd'), null);
    assert.equal(sanitizeZipEntryName('/absolute/path.csv'), null);
    assert.equal(sanitizeZipEntryName('C:\\Windows\\system32\\cmd.exe'), null);
    assert.equal(sanitizeZipEntryName('__MACOSX/._tb.csv'), null);
    assert.equal(sanitizeZipEntryName('schedules/TB_FY2025.csv'), 'schedules/TB_FY2025.csv');

    const zip = new JSZip();
    zip.file('__MACOSX/._hidden.csv', 'junk');
    zip.file('payload.exe', 'binary');
    zip.file('safe.csv', 'Account Code,Account Name,Debit,Credit\n1010,Cash,100,0\n3010,Equity,0,100\n');
    const bytes = new Uint8Array(await zip.generateAsync({ type: 'uint8array' }));
    const unpacked = await unpackFinancialZipArchive('test.zip', bytes);
    assert.equal(unpacked.entries.length, 1);
    assert.equal(unpacked.entries[0].originalPath, 'safe.csv');
    assert.equal(unpacked.entries[0].fileName, 'test/safe.csv');
    assert.ok(unpacked.skippedUnsupported.includes('payload.exe'));

    assert.equal(sanitizeSpreadsheetCell('=CMD("calc")'), "'=CMD(\"calc\")");
    assert.equal(sanitizeSpreadsheetCell('+SUM(A1:A2)'), "'+SUM(A1:A2)");
    assert.equal(sanitizeSpreadsheetCell('1010 Cash'), '1010 Cash');
  });

  it('static security audit: zero private API secrets in frontend src/, zero unsafe HTML injection, hardened firestore.rules', () => {
    const repoRoot = path.resolve(process.cwd());
    const rules = fs.readFileSync(path.join(repoRoot, 'firestore.rules'), 'utf8');
    // Default deny, verified email, owner isolation, append-only audit log
    assert.match(rules, /allow read, write: if false;/);
    assert.match(rules, /hasVerifiedEmail\(\)/);
    assert.match(rules, /isOwner\(/);
    assert.match(rules, /allow update, delete: if false;/);

    // Ensure frontend never references GEMINI_API_KEY or PAYMENT_PROVIDER_SECRET via import.meta.env
    const walkTsFiles = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walkTsFiles(full));
        else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
      }
      return out;
    };

    const srcFiles = walkTsFiles(path.join(repoRoot, 'src'));
    for (const filePath of srcFiles) {
      const content = fs.readFileSync(filePath, 'utf8');
      assert.equal(
        /VITE_GEMINI_API_KEY|VITE_PAYMENT_PROVIDER_SECRET/.test(content),
        false,
        `Private secret leaked into frontend env in ${filePath}`
      );
      assert.equal(
        /dangerouslySetInnerHTML|\.innerHTML\s*=/.test(content),
        false,
        `Unsafe HTML injection sink detected in ${filePath}`
      );
    }

    // Server.ts must keep API 404 JSON barrier before SPA fallback
    const serverSrc = fs.readFileSync(path.join(repoRoot, 'server.ts'), 'utf8');
    assert.match(serverSrc, /app\.all\('\/api\/\*'/);
  });
});
