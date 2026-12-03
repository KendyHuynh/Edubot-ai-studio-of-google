import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStudentJoinUrl,
  buildTeacherPortalUrl,
  buildTenGroupArenaUrl,
  parseEntryParams,
  resolveShareableBaseUrl,
  resolveShareableOrigin,
} from './routing';

test('parseEntryParams detects student join links with class, tablet, and ws params', () => {
  const res = parseEntryParams('/', '?class=lop-5b&tablet=4&ws=WS-1234ABCD');
  assert.equal(res.portal, 'student');
  assert.equal(res.classId, 'LOP-5B');
  assert.equal(res.tabletNumber, 4);
  assert.equal(res.workspaceCode, 'WS-1234ABCD');
});

test('parseEntryParams detects teacher portal via /teacher, subpath /repo/teacher, hash, or ?role=teacher', () => {
  assert.equal(parseEntryParams('/teacher', '').portal, 'teacher');
  assert.equal(parseEntryParams('/edubot/teacher', '').portal, 'teacher');
  assert.equal(parseEntryParams('/giao-vien', '').portal, 'teacher');
  assert.equal(parseEntryParams('/edubot/', '?role=teacher').portal, 'teacher');
  assert.equal(parseEntryParams('/edubot/', '', '#/teacher').portal, 'teacher');
});

test('resolveShareableOrigin rewrites ais-dev- URLs to public ais-pre- Share App URLs', () => {
  assert.equal(
    resolveShareableOrigin('https://ais-dev-74lhqf4gdw7r3g5pnltlxr-197088726295.asia-southeast1.run.app'),
    'https://ais-pre-74lhqf4gdw7r3g5pnltlxr-197088726295.asia-southeast1.run.app',
  );
  assert.equal(
    resolveShareableOrigin('http://localhost:3000'),
    'http://localhost:3000',
  );
});

test('resolveShareableBaseUrl preserves GitHub Pages repository subpath', () => {
  assert.equal(
    resolveShareableBaseUrl('https://huynhnhuy.github.io', '/edubot-cong-dan-so/'),
    'https://huynhnhuy.github.io/edubot-cong-dan-so',
  );
  assert.equal(
    resolveShareableBaseUrl('https://huynhnhuy.github.io', '/edubot-cong-dan-so/teacher'),
    'https://huynhnhuy.github.io/edubot-cong-dan-so',
  );
});

test('buildStudentJoinUrl and buildTeacherPortalUrl generate clean URLs for both root and GitHub Pages', () => {
  assert.equal(
    buildStudentJoinUrl('https://edubot.example.com/', 'lop-6a'),
    'https://edubot.example.com/?class=LOP-6A',
  );
  assert.equal(
    buildStudentJoinUrl('https://huynhnhuy.github.io/edubot', 'LOP-5A', 7, 'WS-ABC123'),
    'https://huynhnhuy.github.io/edubot/?class=LOP-5A&tablet=7&ws=WS-ABC123',
  );
  assert.equal(
    buildTeacherPortalUrl('https://edubot.example.com/'),
    'https://edubot.example.com/teacher',
  );
  assert.equal(
    buildTeacherPortalUrl('https://huynhnhuy.github.io/edubot'),
    'https://huynhnhuy.github.io/edubot/?role=teacher',
  );
});

test('parseEntryParams distinguishes classroom focus mode vs home self-assessment mode', () => {
  const homeByQuery = parseEntryParams('/', '?mode=home');
  assert.equal(homeByQuery.portal, 'student');
  assert.equal(homeByQuery.experienceMode, 'home');

  const homeByPath = parseEntryParams('/tu-danh-gia', '');
  assert.equal(homeByPath.experienceMode, 'home');

  // Teacher classroom join link ALWAYS locks into classroom focus mode even if ?mode=home was tampered
  const classLocked = parseEntryParams('/', '?class=LOP-5A&tablet=2&mode=home');
  assert.equal(classLocked.experienceMode, 'classroom');
  assert.equal(classLocked.classId, 'LOP-5A');
});

test('buildTenGroupArenaUrl and parseEntryParams detect locked 10-Group Arena links', () => {
  const url = buildTenGroupArenaUrl('https://huynhnhuy.github.io/edubot', 'lop-9-5', 6, 'WS-99');
  assert.equal(
    url,
    'https://huynhnhuy.github.io/edubot/?class=LOP-9-5&mode=arena10&tablet=6&ws=WS-99',
  );
  const parsed = parseEntryParams('/edubot/', '?class=LOP-9-5&mode=arena10&tablet=6&ws=WS-99');
  assert.equal(parsed.portal, 'student');
  assert.equal(parsed.experienceMode, 'classroom');
  assert.equal(parsed.tenGroupArenaMode, true);
  assert.equal(parsed.classId, 'LOP-9-5');
  assert.equal(parsed.tabletNumber, 6);
  assert.equal(parsed.workspaceCode, 'WS-99');
});
