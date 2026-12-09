const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const {createReadStream, readdirSync, writeFileSync} = require('node:fs');
const {join, resolve} = require('node:path');
const {readAndroidReleaseConfig, versionFromTag} = require('./release-config.cjs');

const abis = ['arm64-v8a', 'armeabi-v7a', 'x86', 'x86_64'];
const signerLine = '(?:Signer #\\d+|V\\d+(?:\\.\\d+)? Signer:)';

function verifyBadging(badging, config, variant) {
  const packageLine = badging.match(/^package:.*$/m)?.[0] ?? '';
  const fields = Object.fromEntries([...packageLine.matchAll(/(\w+)='([^']*)'/g)].map(([, key, value]) => [key, value]));
  if ('split' in fields || /^uses-split:/m.test(badging)) throw new Error('Expected a standalone APK.');
  if (fields.name !== config.applicationId || fields.versionName !== config.versionName || fields.versionCode !== config.versionCode) {
    throw new Error(`Expected ${config.applicationId} ${config.versionName} (${config.versionCode}). Found ${packageLine || 'no package metadata'}.`);
  }

  const nativeCode = badging.match(/^native-code:[^\r\n]*/m)?.[0] ?? '';
  const actual = [...nativeCode.matchAll(/'([^']+)'/g)].map(match => match[1]).sort();
  const expected = variant === 'universal' ? abis : [variant];
  if (actual.join(',') !== expected.join(',')) {
    throw new Error(`Expected native libraries for ${expected.join(', ')}. Found ${actual.join(', ') || 'none'}.`);
  }
}

function readSigner(signature) {
  const debug = new RegExp(`^${signerLine} certificate DN: .*\\bCN=Android Debug(?:,|\\s*$)`, 'mi');
  if (debug.test(signature)) throw new Error('The APK uses an Android debug signing certificate.');
  const digest = new RegExp(`^${signerLine} certificate SHA-256 digest: ([0-9a-f]{64})\\s*$`, 'mig');
  const fingerprints = [...new Set([...signature.matchAll(digest)].map(match => match[1].toLowerCase()))].sort();
  if (!fingerprints.length) throw new Error('Could not read the SHA-256 fingerprint of the APK signer.');
  return fingerprints.join(', ');
}

function runTool(command, args) {
  try {
    return execFileSync(command, args, {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
  } catch (error) {
    throw new Error(error.stderr?.trim() || error.stdout?.trim() || error.message);
  }
}

async function verifyReleaseApks(tag, apkDirectory, buildToolsDirectory) {
  const version = versionFromTag(tag);
  const config = readAndroidReleaseConfig();
  if (config.versionName !== version) throw new Error(`${tag} does not match the Android version ${config.versionName} in this checkout.`);

  const variants = ['universal', ...abis];
  const apks = variants.map(variant => ({variant, name: `MpeiApp-${version}-${variant}.apk`}));
  const directory = resolve(apkDirectory);
  const files = readdirSync(directory, {withFileTypes: true})
    .filter(entry => entry.isFile() && /\.apk$/i.test(entry.name)).map(entry => entry.name);
  if (files.length !== apks.length || apks.some(({name}) => !files.includes(name))) {
    throw new Error(`Expected exactly these APKs in ${directory}: ${apks.map(({name}) => name).join(', ')}.`);
  }

  const buildTools = resolve(buildToolsDirectory);
  const exe = process.platform === 'win32' ? '.exe' : '';
  const aapt2 = join(buildTools, `aapt2${exe}`);
  const apksigner = join(buildTools, 'lib', 'apksigner.jar');
  const java = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin', `java${exe}`) : 'java';
  let signer;
  const checksums = [];

  for (const {variant, name} of apks) {
    const apk = join(directory, name);
    try {
      verifyBadging(runTool(aapt2, ['dump', 'badging', apk]), config, variant);
      const currentSigner = readSigner(runTool(java, ['-jar', apksigner, 'verify', '--verbose', '--print-certs', apk]));
      if (signer && currentSigner !== signer) throw new Error('The signing certificate differs from the other APKs.');
      signer = currentSigner;
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(apk)) hash.update(chunk);
      checksums.push(`${hash.digest('hex')}  ${name}`);
      console.log(`Verified ${name}`);
    } catch (error) {
      throw new Error(`${name}: ${error.message}`);
    }
  }

  const manifest = join(directory, 'SHA256SUMS.txt');
  writeFileSync(manifest, checksums.join('\n') + '\n', 'utf8');
  console.log(`Certificate SHA-256: ${signer}`);
  console.log(`Created ${manifest}`);
}

if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 3) {
    verifyReleaseApks(...args).catch(error => {
      console.error(error.message);
      process.exitCode = 1;
    });
  } else {
    console.error('Usage: node scripts/verify-release-apks.cjs <tag> <apk-directory> <android-build-tools-directory>');
    process.exitCode = 1;
  }
}

module.exports = {verifyBadging, readSigner};
