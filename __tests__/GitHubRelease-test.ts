/// <reference types="node" />
import {execFileSync} from 'node:child_process';
import {mkdtempSync, realpathSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';

const {versionFromTag} = require('../scripts/release-config.cjs');
const {buildDraft, readWhatsNew, verifyReleaseRef} = require('../.github/scripts/prepare-release.cjs');
const {readSigner, verifyBadging} = require('../scripts/verify-release-apks.cjs');
const {version: projectVersion} = require('../package.json');

describe('GitHub release notes', () => {
  it('only accepts stable v-prefixed tags', () => {
    expect(versionFromTag('v12.34.56')).toBe('12.34.56');
    for (const tag of ['2.7.0', 'ios-dev-2.7.0', 'v2.7.0-rc.1', 'v02.7.0', 'v2.7']) {
      expect(() => versionFromTag(tag)).toThrow('vX.Y.Z');
    }
  });

  it('uses the exact section and its own changes, with archive ranges and comments present', () => {
    const source = `<ScrollView>
      <WhatsNewLogo version={'2.7.0 - 2.7.2'} title={'Архив'}/>
      <WhatsNewChange title={'Изменение из архива'}/>
      <WhatsNewLogo title="Почта" version={'2.7.0'}/>
      {/* <WhatsNewChange title={'Черновик'}/> */}
      <WhatsNewChange title={'Открытие вложений'}/>
      <WhatsNewLogo version={'2.6.1'} title={'Расписание'}/>
      <WhatsNewChange title={'Изменение из другой версии'}/>
    </ScrollView>`;
    expect(readWhatsNew(source, '2.7.0')).toEqual({title: 'Почта', changes: ['Открытие вложений']});
    expect(() => readWhatsNew(source, '2.7.1')).toThrow('found 0');
    expect(() => readWhatsNew(`<View>${source}${source}</View>`, '2.7.0')).toThrow('found 2');
    expect(() => readWhatsNew(source.replace("{'Открытие вложений'}", '{message}'), '2.7.0')).toThrow('string literal');
  });

  it('generates the current release with pinned localized badges and both download notices', () => {
    const commit = 'a'.repeat(40);
    const repository = 'TheKeeroll/MpeiApp-Public';
    const draft = buildDraft(`v${projectVersion}`, repository, commit);
    expect(draft.title).toMatch(/^MpeiApp v\d+\.\d+\.\d+ — .+/);
    expect(draft.body).toContain(`<a href="https://play.google.com/store/apps/details?id=com.mpeiapp"><img src="https://raw.githubusercontent.com/${repository}/${commit}/assets/images/releases/google-play-ru.svg" width="135" height="40" alt="Доступно в Google Play"></a>`);
    expect(draft.body).toContain(`<a href="https://apps.apple.com/ru/app/mpeiapp/id1618910681"><img src="https://raw.githubusercontent.com/${repository}/${commit}/assets/images/releases/app-store-ru.svg" width="120" height="40" alt="Загрузите в App Store"></a>`);
    expect(draft.body).toContain('Если вы установили MpeiApp из Google Play или App Store, обновляйте приложение в том же магазине.');
    expect(draft.body).toContain('Если вы знаете архитектуру своего устройства Android - используйте соответствующий apk, **а если не уверены - берите universal**');
    expect(() => buildDraft('v99.99.99', repository, commit)).toThrow('does not match the project versions');
  });
});

describe('GitHub release tag checkout', () => {
  const fixtureRoot = realpathSync(tmpdir());
  let repo: string;
  let releaseCommit: string;
  let tagObject: string;
  let devCommit: string;
  const git = (...args: string[]) => execFileSync('git', args, {cwd: repo, encoding: 'utf8'}).trim();
  const commit = (text: string) => {
    writeFileSync(join(repo, 'fixture.txt'), text);
    git('add', 'fixture.txt');
    git('commit', '--quiet', '-m', text);
    return git('rev-parse', 'HEAD');
  };

  beforeAll(() => {
    repo = mkdtempSync(join(fixtureRoot, 'mpei-release-tag-'));
    git('init', '--quiet', '--initial-branch=v2');
    git('config', 'user.name', 'Release fixture');
    git('config', 'user.email', 'release-fixture@example.invalid');
    git('config', 'commit.gpgSign', 'false');
    git('config', 'tag.gpgSign', 'false');
    git('config', 'core.hooksPath', join(repo, 'no-hooks'));
    releaseCommit = commit('release');
    git('tag', '-a', 'v2.7.0', '-m', 'v2.7.0');
    tagObject = git('rev-parse', 'refs/tags/v2.7.0');
    git('update-ref', 'refs/remotes/origin/v2', commit('v2 advanced'));
    git('switch', '--quiet', '-c', 'dev', releaseCommit);
    devCommit = commit('dev only');
    git('tag', 'v2.8.0');
  });

  afterAll(() => {
    if (repo && dirname(repo) === fixtureRoot && basename(repo).startsWith('mpei-release-tag-')) {
      rmSync(repo, {recursive: true, force: true});
    }
  });

  it('peels an annotated tag and accepts its commit in v2 history', () => {
    git('checkout', '--quiet', '--detach', releaseCommit);
    expect(verifyReleaseRef('v2.7.0', tagObject, repo)).toBe(releaseCommit);
    expect(verifyReleaseRef('v2.7.0', releaseCommit, repo)).toBe(releaseCommit);
    expect(() => verifyReleaseRef('v2.7.0', devCommit, repo)).toThrow('push event');
  });

  it('rejects a stable-looking tag pointing only to dev', () => {
    git('checkout', '--quiet', '--detach', devCommit);
    expect(() => verifyReleaseRef('v2.8.0', devCommit, repo)).toThrow('not on origin/v2');
  });
});

describe('release APK checks', () => {
  const config = {applicationId: 'com.mpeiapp', versionName: '2.7.0', versionCode: '84'};
  const packageLine = "package: name='com.mpeiapp' versionCode='84' versionName='2.7.0'";
  const single = `${packageLine}\nnative-code: 'x86_64'\r\n`;

  it('checks the package, version, standalone manifest and exact ABI set', () => {
    expect(() => verifyBadging(single, config, 'x86_64')).not.toThrow();
    expect(() => verifyBadging(`${packageLine}\nnative-code: 'x86' 'arm64-v8a' 'armeabi-v7a' 'x86_64'`, config, 'universal')).not.toThrow();
    expect(() => verifyBadging(single, config, 'universal')).toThrow('native libraries');
    expect(() => verifyBadging(single.replace("'84'", "'83'"), config, 'x86_64')).toThrow('com.mpeiapp 2.7.0 (84)');
    expect(() => verifyBadging(single.replace(packageLine, `${packageLine} split='config.x86_64'`), config, 'x86_64')).toThrow('standalone');
  });

  it('recognizes signing fingerprints in both apksigner formats and rejects debug signing', () => {
    const digest = '2a'.repeat(32);
    expect(readSigner(`Signer #1 certificate SHA-256 digest: ${digest}\n`)).toBe(digest);
    expect(readSigner(`V2 Signer: certificate SHA-256 digest: ${digest}\nV3.0 Signer: certificate SHA-256 digest: ${digest}\n`)).toBe(digest);
    expect(() => readSigner(`V2 Signer: certificate DN: CN=Android Debug, OU=Android\nV2 Signer: certificate SHA-256 digest: ${digest}`)).toThrow('debug signing');
  });
});
