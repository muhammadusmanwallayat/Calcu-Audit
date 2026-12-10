// ============================================================================
// CALCUAUDIT — ROLE-BASED ACCESS CONTROL (RBAC), ENGAGEMENT ISOLATION &
// SEGREGATION OF DUTIES ENGINE (SECTION 20)
// ============================================================================

export type AuditPlatformRole =
  | 'Administrator'
  | 'Engagement Partner'
  | 'Audit Manager'
  | 'Senior Auditor'
  | 'Auditor'
  | 'Reviewer'
  | 'Read-only user';

export type AuditPermission =
  | 'engagement:read'
  | 'engagement:create'
  | 'engagement:update'
  | 'engagement:delete'
  | 'documents:upload'
  | 'mapping:edit'
  | 'aje:propose'
  | 'aje:approve'
  | 'aje:post'
  | 'working_paper:prepare'
  | 'working_paper:review'
  | 'completion_gate:override'
  | 'report:export'
  | 'report:final_approve'
  | 'admin:manage_roles';

export interface AuthenticatedActor {
  uid: string;
  email: string;
  emailVerified: boolean;
  role: AuditPlatformRole;
  assignedEngagementIds: string[];
}

export interface EngagementAccessRecord {
  engagementId: string;
  ownerId: string;
  teamMemberUids: string[];
  status: 'Planning' | 'Fieldwork' | 'Review' | 'Completed';
}

export const ROLE_PERMISSION_MATRIX: Record<AuditPlatformRole, ReadonlySet<AuditPermission>> = {
  Administrator: new Set<AuditPermission>([
    'engagement:read',
    'engagement:create',
    'engagement:update',
    'engagement:delete',
    'documents:upload',
    'mapping:edit',
    'aje:propose',
    'aje:approve',
    'aje:post',
    'working_paper:prepare',
    'working_paper:review',
    'completion_gate:override',
    'report:export',
    'report:final_approve',
    'admin:manage_roles',
  ]),
  'Engagement Partner': new Set<AuditPermission>([
    'engagement:read',
    'engagement:create',
    'engagement:update',
    'documents:upload',
    'mapping:edit',
    'aje:propose',
    'aje:approve',
    'aje:post',
    'working_paper:prepare',
    'working_paper:review',
    'completion_gate:override',
    'report:export',
    'report:final_approve',
  ]),
  'Audit Manager': new Set<AuditPermission>([
    'engagement:read',
    'engagement:create',
    'engagement:update',
    'documents:upload',
    'mapping:edit',
    'aje:propose',
    'aje:approve',
    'working_paper:prepare',
    'working_paper:review',
    'report:export',
  ]),
  'Senior Auditor': new Set<AuditPermission>([
    'engagement:read',
    'engagement:update',
    'documents:upload',
    'mapping:edit',
    'aje:propose',
    'working_paper:prepare',
    'working_paper:review',
    'report:export',
  ]),
  Auditor: new Set<AuditPermission>([
    'engagement:read',
    'documents:upload',
    'mapping:edit',
    'aje:propose',
    'working_paper:prepare',
    'report:export',
  ]),
  Reviewer: new Set<AuditPermission>([
    'engagement:read',
    'working_paper:review',
    'report:export',
  ]),
  'Read-only user': new Set<AuditPermission>([
    'engagement:read',
    'report:export',
  ]),
};

export interface AccessDecision {
  allowed: boolean;
  reason: string;
}

export function hasRolePermission(role: AuditPlatformRole, permission: AuditPermission): boolean {
  return ROLE_PERMISSION_MATRIX[role]?.has(permission) ?? false;
}

/**
 * Enforces engagement-level tenant isolation + RBAC + Completed engagement immutability.
 */
export function evaluateEngagementAccess(
  actor: AuthenticatedActor | null,
  engagement: EngagementAccessRecord,
  permission: AuditPermission
): AccessDecision {
  if (!actor || !actor.uid) {
    return { allowed: false, reason: 'Authentication required to access engagement resources.' };
  }

  const isMutation = permission !== 'engagement:read' && permission !== 'report:export';
  if (isMutation && !actor.emailVerified) {
    return { allowed: false, reason: 'Verified email identity is required before mutating engagement records.' };
  }

  // Tenant / Engagement isolation check
  const isOwner = engagement.ownerId === actor.uid;
  const isAssignedTeamMember =
    engagement.teamMemberUids.includes(actor.uid) ||
    actor.assignedEngagementIds.includes(engagement.engagementId);

  if (actor.role !== 'Administrator' && !isOwner && !isAssignedTeamMember) {
    return {
      allowed: false,
      reason: `Access denied: user ${actor.uid} is not authorized for engagement ${engagement.engagementId}.`,
    };
  }

  if (!hasRolePermission(actor.role, permission)) {
    return {
      allowed: false,
      reason: `Role "${actor.role}" does not hold permission "${permission}".`,
    };
  }

  // Completed engagements are immutable except for read/export
  if (engagement.status === 'Completed' && isMutation) {
    return {
      allowed: false,
      reason: `Engagement ${engagement.engagementId} is Completed and locked against further edits or deletions.`,
    };
  }

  return { allowed: true, reason: `Authorized (${actor.role} · ${permission}).` };
}

/**
 * ISA 220 / ISQM 1 Segregation of Duties check:
 * Prevents the preparer of a working paper from self-reviewing or self-approving it.
 */
export function evaluateWorkingPaperReviewAccess(
  actor: AuthenticatedActor | null,
  engagement: EngagementAccessRecord,
  preparerUid: string
): AccessDecision {
  const base = evaluateEngagementAccess(actor, engagement, 'working_paper:review');
  if (!base.allowed) return base;
  if (actor && actor.uid === preparerUid) {
    return {
      allowed: false,
      reason: 'Segregation of duties violation (ISA 220): working paper preparer cannot perform independent review/sign-off on their own work.',
    };
  }
  return { allowed: true, reason: `Independent reviewer verified (${actor!.role}).` };
}

/**
 * Authorizes an override of the audit completion gate ONLY for Engagement Partner / Administrator
 * with a non-empty documented professional rationale.
 */
export function evaluateCompletionGateOverride(
  actor: AuthenticatedActor | null,
  engagement: EngagementAccessRecord,
  documentedReason: string
): AccessDecision {
  const base = evaluateEngagementAccess(actor, engagement, 'completion_gate:override');
  if (!base.allowed) return base;
  if (!documentedReason || documentedReason.trim().length < 20) {
    return {
      allowed: false,
      reason: 'Completion gate override requires a documented professional rationale of at least 20 characters.',
    };
  }
  return { allowed: true, reason: `Override authorized by ${actor!.role} with documented rationale.` };
}

/**
 * Prevents spreadsheet formula injection (CSV/Excel DDE injection) when exporting untrusted cell strings.
 */
export function sanitizeSpreadsheetCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}
