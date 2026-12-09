const {readFileSync} = require('node:fs');
const {join, resolve} = require('node:path');

const projectRoot = resolve(__dirname, '..');

function versionFromTag(tag) {
  if (typeof tag !== 'string' || !/^v(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(tag)) {
    throw new Error('Expected a stable release tag in the form vX.Y.Z.');
  }
  return tag.slice(1);
}

function readAndroidReleaseConfig(root = projectRoot) {
  const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
  const applicationId = gradle.match(/^\s*applicationId\s+['"]([^'"]+)['"]/m)?.[1];
  const versionName = gradle.match(/^\s*versionName\s+['"]([^'"]+)['"]/m)?.[1];
  const versionCode = gradle.match(/^\s*versionCode\s+(\d+)\s*$/m)?.[1];
  if (!applicationId || !versionName || !versionCode) {
    throw new Error('Could not read the app ID, version name and version code from android/app/build.gradle.');
  }
  return {applicationId, versionName, versionCode};
}

module.exports = {projectRoot, versionFromTag, readAndroidReleaseConfig};
