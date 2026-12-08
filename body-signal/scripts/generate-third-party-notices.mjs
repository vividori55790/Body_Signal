#!/usr/bin/env node
/**
 * Generates body-signal/public/THIRD_PARTY_NOTICES.txt from runtime npm dependencies
 * and bundled AndroidX / Capacitor Android runtime libraries (C-02 compliance).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PACKAGE_JSON_PATH = path.join(PROJECT_ROOT, 'package.json');
const NODE_MODULES_DIR = path.join(PROJECT_ROOT, 'node_modules');
const OUTPUT_PATH = path.join(PROJECT_ROOT, 'public', 'THIRD_PARTY_NOTICES.txt');

const LICENSE_FILE_CANDIDATES = [
  'LICENSE',
  'LICENSE.md',
  'LICENSE.txt',
  'LICENCE',
  'LICENCE.md',
  'LICENCE.txt',
  'COPYING',
];

function readPackageMeta(pkgName) {
  const pkgDir = path.join(NODE_MODULES_DIR, ...pkgName.split('/'));
  const pkgJsonPath = path.join(pkgDir, 'package.json');
  if (!fs.existsSync(pkgJsonPath)) {
    return null;
  }
  const meta = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
  let licenseText = '';
  for (const candidate of LICENSE_FILE_CANDIDATES) {
    const candidatePath = path.join(pkgDir, candidate);
    if (fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
      licenseText = fs.readFileSync(candidatePath, 'utf8').trim();
      break;
    }
  }
  const licenseId =
    typeof meta.license === 'string'
      ? meta.license
      : meta.license && typeof meta.license.type === 'string'
      ? meta.license.type
      : 'See package license';

  const author =
    typeof meta.author === 'string'
      ? meta.author
      : meta.author && typeof meta.author.name === 'string'
      ? meta.author.name
      : '';

  const repository =
    typeof meta.repository === 'string'
      ? meta.repository
      : meta.repository && typeof meta.repository.url === 'string'
      ? meta.repository.url
      : meta.homepage || '';

  return {
    name: meta.name || pkgName,
    version: meta.version || 'unknown',
    license: licenseId,
    author,
    repository,
    licenseText,
  };
}

function collectRuntimePackages(rootPkg) {
  const visited = new Set();
  const queue = Object.keys(rootPkg.dependencies || {}).filter(
    (name) => !name.startsWith('@types/') && name !== 'typescript' && name !== '@capacitor/cli'
  );

  while (queue.length > 0) {
    const pkgName = queue.shift();
    if (!pkgName || visited.has(pkgName)) continue;
    visited.add(pkgName);

    const pkgDir = path.join(NODE_MODULES_DIR, ...pkgName.split('/'));
    const pkgJsonPath = path.join(pkgDir, 'package.json');
    if (!fs.existsSync(pkgJsonPath)) continue;

    const meta = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    for (const dep of Object.keys(meta.dependencies || {})) {
      if (!visited.has(dep) && !dep.startsWith('@types/')) {
        queue.push(dep);
      }
    }
  }

  return Array.from(visited)
    .sort((a, b) => a.localeCompare(b))
    .map(readPackageMeta)
    .filter(Boolean);
}

const ANDROID_RUNTIME_NOTICES = [
  {
    name: 'AndroidX Libraries (androidx.appcompat, androidx.biometric, androidx.core, androidx.activity, androidx.fragment, androidx.coordinatorlayout, androidx.core:core-splashscreen)',
    license: 'Apache-2.0',
    copyright: 'Copyright (C) The Android Open Source Project',
    url: 'https://developer.android.com/jetpack/androidx',
  },
  {
    name: 'Capacitor Android Runtime (@capacitor/android, @capacitor/app, @capacitor/core, @capacitor/haptics, @capacitor/local-notifications)',
    license: 'MIT',
    copyright: 'Copyright (c) 2017-present Drifty Co.',
    url: 'https://github.com/ionic-team/capacitor',
  },
];

const APACHE_2_NOTICE = `Apache License, Version 2.0 (Summary Notice)
Licensed under the Apache License, Version 2.0 (the "License");
you may not use these files except in compliance with the License.
You may obtain a copy of the License at:
    http://www.apache.org/licenses/LICENSE-2.0
Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.`;

function buildNoticesDocument() {
  const rootPkg = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, 'utf8'));
  const npmPackages = collectRuntimePackages(rootPkg);

  const sections = [];
  sections.push(`================================================================================
BODY SIGNAL (BIGNAL) — OPEN SOURCE LICENSES & THIRD-PARTY NOTICES
================================================================================
Application: Body Signal (com.bodysignal.app)
Version: ${rootPkg.version}
Application License: GNU General Public License v3.0 only (GPL-3.0-only)
Corresponding Source (GPLv3 Section 6): https://github.com/vividori55790/Body_Signal

This software is free and open-source software licensed under GPL-3.0-only.
It bundles the following third-party open-source components, whose copyright
notices and license terms are reproduced below.
`);

  sections.push(`================================================================================
PART 1. ANDROID / NATIVE RUNTIME COMPONENTS
================================================================================`);

  for (const item of ANDROID_RUNTIME_NOTICES) {
    sections.push(`
Package: ${item.name}
License: ${item.license}
${item.copyright}
Source: ${item.url}
--------------------------------------------------------------------------------`);
  }

  sections.push(`
${APACHE_2_NOTICE}
`);

  sections.push(`================================================================================
PART 2. WEB / JAVASCRIPT RUNTIME DEPENDENCIES (${npmPackages.length} packages)
================================================================================`);

  for (const pkg of npmPackages) {
    const headerLines = [
      `Package: ${pkg.name}@${pkg.version}`,
      `License: ${pkg.license}`,
      pkg.author ? `Author: ${pkg.author}` : '',
      pkg.repository ? `Repository: ${pkg.repository}` : '',
    ].filter(Boolean);

    sections.push(`
${headerLines.join('\n')}
--------------------------------------------------------------------------------
${pkg.licenseText || `Licensed under ${pkg.license}.`}
`);
  }

  return `${sections.join('\n').trim()}\n`;
}

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
const output = buildNoticesDocument();
fs.writeFileSync(OUTPUT_PATH, output, 'utf8');
console.log(`Generated ${OUTPUT_PATH} (${output.length} bytes)`);
