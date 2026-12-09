const {execFileSync, spawnSync} = require('node:child_process');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {projectRoot, readAndroidReleaseConfig, versionFromTag} = require('../../scripts/release-config.cjs');

const SHA = /^[a-f0-9]{40}$/i;
const whatsNewPath = 'src/Screens/Settings/WhatsNewScreen.tsx';
const storeBadges = [
  {label: 'Доступно в Google Play', asset: 'google-play-ru.svg', width: 135, url: 'https://play.google.com/store/apps/details?id=com.mpeiapp'},
  {label: 'Загрузите в App Store', asset: 'app-store-ru.svg', width: 120, url: 'https://apps.apple.com/ru/app/mpeiapp/id1618910681'},
];

function verifyReleaseRef(tag, eventSha, cwd = projectRoot) {
  versionFromTag(tag);
  if (!SHA.test(eventSha ?? '')) throw new Error('Expected the commit SHA from the tag push.');

  const commitOf = ref => execFileSync('git', ['rev-parse', '--verify', `${ref}^{commit}`], {cwd, encoding: 'utf8'}).trim();
  const commit = commitOf(`refs/tags/${tag}`);
  if (commit !== commitOf(eventSha) || commit !== commitOf('HEAD')) {
    throw new Error(`${tag} and the checkout must point to the commit in the push event.`);
  }

  const ancestry = spawnSync('git', ['merge-base', '--is-ancestor', commit, 'refs/remotes/origin/v2'], {cwd, encoding: 'utf8'});
  if (ancestry.error) throw ancestry.error;
  if (ancestry.status === 1) throw new Error(`${tag} is not on origin/v2.`);
  if (ancestry.status !== 0) throw new Error(`Could not check origin/v2: ${ancestry.stderr.trim()}`);
  return commit;
}

function readWhatsNew(source, version) {
  const ts = require(require.resolve('typescript', {paths: [process.env.MPEI_RELEASE_TOOLS || projectRoot]}));
  const file = ts.createSourceFile(whatsNewPath, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  if (file.parseDiagnostics.length) {
    const detail = ts.flattenDiagnosticMessageText(file.parseDiagnostics[0].messageText, '\n');
    throw new Error(`Could not parse ${whatsNewPath}: ${detail}`);
  }

  function component(node, name) {
    const tag = ts.isJsxElement(node) ? node.openingElement : node;
    if ((ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) &&
      ts.isIdentifier(tag.tagName) && tag.tagName.text === name) return tag;
  }

  function attribute(tag, name) {
    const props = tag.attributes.properties.filter(prop => ts.isJsxAttribute(prop) && prop.name.getText(file) === name);
    const value = props[0]?.initializer;
    const literal = value && ts.isJsxExpression(value) ? value.expression : value;
    if (props.length !== 1 || !literal ||
      !(ts.isStringLiteral(literal) || ts.isNoSubstitutionTemplateLiteral(literal)) || !literal.text.trim()) {
      throw new Error(`${tag.tagName.getText(file)}.${name} must be a non-empty string literal.`);
    }
    return literal.text.trim();
  }

  const matches = [];
  function visit(node) {
    const logo = component(node, 'WhatsNewLogo');
    if (logo && attribute(logo, 'version') === version) matches.push(node);
    ts.forEachChild(node, visit);
  }
  visit(file);
  if (matches.length !== 1) throw new Error(`Expected one WhatsNewLogo for ${version}, found ${matches.length}.`);

  const [logo] = matches;
  const siblings = logo.parent.children;
  if (!siblings) throw new Error(`WhatsNewLogo for ${version} must be grouped with its changes in JSX.`);
  const changes = [];
  for (const node of siblings.slice(siblings.indexOf(logo) + 1)) {
    if (component(node, 'WhatsNewLogo')) break;
    const change = component(node, 'WhatsNewChange');
    if (change) changes.push(attribute(change, 'title'));
  }
  if (!changes.length) throw new Error(`No WhatsNewChange entries for ${version}.`);
  return {title: attribute(component(logo, 'WhatsNewLogo'), 'title'), changes};
}

function buildDraft(tag, repository, commit, root = projectRoot) {
  const version = versionFromTag(tag);
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? '') || !SHA.test(commit ?? '')) {
    throw new Error('Expected a GitHub owner/repository and a commit SHA for the badge links.');
  }

  const read = path => readFileSync(join(root, path), 'utf8');
  const packageVersion = JSON.parse(read('package.json')).version;
  const android = readAndroidReleaseConfig(root);
  const ios = [...read('ios/MpeiApp.xcodeproj/project.pbxproj').matchAll(/^\s*MARKETING_VERSION\s*=\s*"?([^;"\s]+)"?\s*;/gm)]
    .map(match => match[1]);
  if (packageVersion !== version || android.versionName !== version || !ios.length || ios.some(value => value !== version)) {
    throw new Error(`${tag} does not match the project versions (package.json: ${packageVersion}, Android: ${android.versionName}, iOS: ${[...new Set(ios)].join(', ')}).`);
  }

  const notes = readWhatsNew(read(whatsNewPath), version);
  const badges = storeBadges.map(({label, asset, width, url}) => {
    const path = `assets/images/releases/${asset}`;
    read(path); // A badge must be present in the tagged checkout before linking to it.
    const source = `https://raw.githubusercontent.com/${repository}/${commit}/${path}`;
    return `<a href="${url}"><img src="${source}" width="${width}" height="40" alt="${label}"></a>`;
  }).join(' &emsp; ');
  const changes = notes.changes.map(change => `- ${change.replace(/\s+/g, ' ').replace(/[\\`*_\[\]<>~]/g, '\\$&')}`);
  return {
    title: `MpeiApp ${tag} — ${notes.title.replace(/\s+/g, ' ')}`,
    body: [
      '## Что нового', '', ...changes, '',
      '## Скачать', '', badges, '',
      'Если вы установили MpeiApp из Google Play или App Store, обновляйте приложение в том же магазине.', '',
      'Если вы знаете архитектуру своего устройства Android - используйте соответствующий apk, **а если не уверены - берите universal**', '',
    ].join('\n'),
  };
}

if (require.main === module) {
  try {
    const [command, ...args] = process.argv.slice(2);
    if (command === 'verify-ref' && args.length === 2) console.log(verifyReleaseRef(...args));
    else if (command === 'notes' && args.length === 3) console.log(JSON.stringify(buildDraft(...args)));
    else throw new Error('Usage: prepare-release.cjs verify-ref <tag> <event-sha> | notes <tag> <owner/repo> <commit>');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {verifyReleaseRef, readWhatsNew, buildDraft};
