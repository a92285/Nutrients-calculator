import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rulesText = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

test('firestore.rules enforces global default-deny and verified ownership primitives', () => {
  assert.match(rulesText, /rules_version = '2';/);
  assert.match(rulesText, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rulesText, /request\.auth\.token\.email_verified == true/);
  assert.match(rulesText, /function isValidId\(id\)/);
  assert.match(rulesText, /function parentUserExists\(userId\)/);
});

test('Dirty Dozen #1-#12 structural security gates exist in firestore.rules', () => {
  // #1 Unauth & #2 Unverified email
  assert.match(rulesText, /function isVerifiedOwner\(userId\)/);
  // #3 Cross-tenant & #8 Secure List Queries without get()/exists() in list
  const listMatch = rulesText.match(/allow list:\s*if[^;]+;/g) ?? [];
  assert.ok(listMatch.length >= 2);
  for (const block of listMatch) {
    assert.equal(block.includes('get('), false, 'allow list must not call get()');
    assert.equal(block.includes('exists('), false, 'allow list must not call exists()');
  }
  assert.match(rulesText, /allow list:\s*if isOwner\(userId\)\s*&& existing\(\)\.uid == request\.auth\.uid;/);
  // #4 Identity spoofing & #5/#6 Shadow fields (hasAll + hasOnly + affectedKeys().hasOnly)
  assert.match(rulesText, /data\.uid == request\.auth\.uid/);
  assert.match(rulesText, /data\.keys\(\)\.hasAll\(/);
  assert.match(rulesText, /data\.keys\(\)\.hasOnly\(/);
  assert.match(rulesText, /affectedKeys\(\)\.hasOnly\(/);
  // #7 Master Gate on subcollection writes
  assert.match(rulesText, /parentUserExists\(userId\)/);
  // #9 Immutability & #10 Strict server timestamps
  assert.match(rulesText, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);
  assert.match(rulesText, /incoming\(\)\.createdAt == request\.time/);
  assert.match(rulesText, /incoming\(\)\.updatedAt == request\.time/);
  // #11 Value poisoning & #12 Date/Enum bounds
  assert.match(rulesText, /data\.mealType in \['breakfast', 'lunch', 'dinner', 'snack'\]/);
  assert.match(rulesText, /data\.estimationScale in \['relaxed', 'standard', 'conservative'\]/);
  assert.match(rulesText, /data\.dateKey\.matches\('\^\[0-9\]\{4\}-\[0-9\]\{2\}-\[0-9\]\{2\}\$'\)/);
});

test('firebase-blueprint.json paths are all covered in firestore.rules', () => {
  const paths = Object.keys(blueprint.firestore ?? {});
  assert.ok(paths.includes('/users/{userId}'));
  assert.ok(paths.includes('/users/{userId}/meals/{mealId}'));
  assert.ok(paths.includes('/users/{userId}/presets/{presetId}'));
  assert.match(rulesText, /match \/users\/\{userId\}/);
  assert.match(rulesText, /match \/meals\/\{mealId\}/);
  assert.match(rulesText, /match \/presets\/\{presetId\}/);
  assert.match(rulesText, /function isValidFoodPreset\(data, userId\)/);
  assert.match(rulesText, /function isValidMealItem\(item\)/);
  assert.match(rulesText, /data\.items is list/);
  assert.match(rulesText, /data\.items\.size\(\) <= 20/);
});

