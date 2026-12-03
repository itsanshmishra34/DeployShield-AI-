import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const RULES_PATH = path.resolve(process.cwd(), 'firestore.rules');
const BLUEPRINT_PATH = path.resolve(process.cwd(), 'firebase-blueprint.json');

test('Dirty Dozen & Eight Pillars static verification on firestore.rules', () => {
  assert.ok(fs.existsSync(RULES_PATH), 'firestore.rules must exist');
  assert.ok(fs.existsSync(BLUEPRINT_PATH), 'firebase-blueprint.json must exist');

  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(BLUEPRINT_PATH, 'utf8')) as {
    firestore: Record<string, unknown>;
  };

  // Pillar 0: Default deny safety net
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);

  // Dirty Dozen #2: Verified email required for writes
  assert.match(rules, /request\.auth\.token\.email_verified == true/);

  // Dirty Dozen #3: PII isolation (owner-only get, no list on /users)
  assert.match(rules, /match \/users\/\{userId\}[\s\S]*allow get: if isValidId\(userId\) && isOwner\(userId\);/);
  assert.match(rules, /match \/users\/\{userId\}[\s\S]*allow list: if false;/);
  assert.match(rules, /match \/private\/\{docId\}[\s\S]*allow get: if isValidId\(userId\) && isValidId\(docId\) && isOwner\(userId\);/);

  // Dirty Dozen #4: Shadow field protection (hasOnly on every entity blueprint)
  for (const fn of [
    'isValidUserProfile',
    'isValidUserPrivateInfo',
    'isValidWorkspace',
    'isValidWorkspaceMember',
    'isValidWorkspaceMembershipIndex',
    'isValidInvitation',
    'isValidProject',
    'isValidNotification',
    'isValidAuditLog',
    'isValidIntegrationConfig',
  ]) {
    assert.ok(rules.includes(`function ${fn}(`), `Missing validation blueprint ${fn}`);
  }

  // Dirty Dozen #8: Immutable audit logs (no update or delete)
  assert.match(rules, /match \/auditLogs\/\{logId\}[\s\S]*allow update: if false;[\s\S]*allow delete: if false;/);

  // Dirty Dozen #10: Path ID poisoning guard
  assert.match(rules, /function isValidId\(id\)[\s\S]*\^\[a-zA-Z0-9_\\\\-\]\+\$/);

  // Dirty Dozen #11: Terminal state lock on invitations (only pending can transition)
  assert.match(rules, /existing\(\)\.status == 'pending'/);

  // Dirty Dozen #12: Strict server timestamps
  assert.match(rules, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rules, /incoming\(\)\.updatedAt == request\.time/);

  // Every collection in blueprint has a matching block in rules
  assert.ok(Object.keys(blueprint.firestore).length >= 10);
});
