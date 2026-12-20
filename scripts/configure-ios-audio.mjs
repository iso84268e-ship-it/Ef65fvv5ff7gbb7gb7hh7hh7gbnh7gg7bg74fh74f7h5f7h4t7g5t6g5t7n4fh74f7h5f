import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Bundles local spoken Azkar MP3s and 29s Adhan alert clips into `ios/App/App/`
 * so iOS local notifications play real Adhan/Azkar audio instead of the default chime.
 * (Apple hard-caps local notification sound duration at 30 seconds.)
 */
function hasFfmpeg() {
  try {
    execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function addBackgroundAudioToInfoPlist(plistPath) {
  if (!fs.existsSync(plistPath)) return;
  let plist = fs.readFileSync(plistPath, 'utf8');
  let changed = false;

  if (!plist.includes('<string>audio</string>')) {
    if (plist.includes('<key>UIBackgroundModes</key>')) {
      plist = plist.replace(
        /(<key>UIBackgroundModes<\/key>\s*<array>)/,
        '$1\n\t\t<string>audio</string>'
      );
    } else {
      plist = plist.replace(
        /<\/dict>\s*<\/plist>\s*$/,
        '\t<key>UIBackgroundModes</key>\n\t<array>\n\t\t<string>audio</string>\n\t</array>\n</dict>\n</plist>\n'
      );
    }
    changed = true;
  }

  if (!plist.includes('<key>NSLocationWhenInUseUsageDescription</key>')) {
    plist = plist.replace(
      /<\/dict>\s*<\/plist>\s*$/,
      '\t<key>NSLocationWhenInUseUsageDescription</key>\n\t<string>يحتاج التطبيق إلى موقعك الجغرافي لحساب مواقيت الصلاة واتجاه القبلة بدقة في مدينتك.</string>\n</dict>\n</plist>\n'
    );
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(plistPath, plist, 'utf8');
  }
}

function main() {
  const root = process.cwd();
  const iosAppDir = path.join(root, 'ios/App/App');
  if (!fs.existsSync(iosAppDir)) {
    throw new Error(`Missing ${iosAppDir}. Run "npx cap add ios" first.`);
  }

  const azkarSrcDir = path.join(root, 'public/audio/azkar');
  const adhanSrcDir = path.join(root, 'public/audio/adhan');
  const copied = [];

  if (fs.existsSync(azkarSrcDir)) {
    for (const file of fs.readdirSync(azkarSrcDir)) {
      if (!file.endsWith('.mp3')) continue;
      fs.copyFileSync(path.join(azkarSrcDir, file), path.join(iosAppDir, file));
      copied.push(file);
    }
  }

  const ffmpegOk = hasFfmpeg();
  if (fs.existsSync(adhanSrcDir)) {
    for (const file of fs.readdirSync(adhanSrcDir)) {
      if (!file.endsWith('.mp3')) continue;
      const src = path.join(adhanSrcDir, file);
      const outName = file.replace(/\.mp3$/i, '_ios.caf');
      const dst = path.join(iosAppDir, outName);
      if (ffmpegOk) {
        execFileSync(
          'ffmpeg',
          ['-y', '-v', 'error', '-i', src, '-t', '29', '-af', 'afade=t=out:st=26:d=3', '-ac', '1', '-ar', '22050', '-c:a', 'pcm_s16le', dst],
          { stdio: 'inherit' }
        );
        copied.push(outName);
      }
    }
  }

  addBackgroundAudioToInfoPlist(path.join(iosAppDir, 'Info.plist'));

  // Register copied audio files into Xcode Copy Bundle Resources phase
  const pbxPath = path.join(root, 'ios/App/App.xcodeproj/project.pbxproj');
  if (fs.existsSync(pbxPath) && copied.length > 0) {
    let pbx = fs.readFileSync(pbxPath, 'utf8');
    let idx = 1;
    const buildFiles = [];
    const fileRefs = [];
    const groupChildren = [];
    const resourceEntries = [];

    for (const file of copied) {
      if (pbx.includes(`/* ${file} */`)) continue;
      const hex = idx.toString(16).padStart(4, '0').toUpperCase();
      idx++;
      const refId = `F1A00001000000000000${hex}`;
      const buildId = `F1B00001000000000000${hex}`;
      const fileType = file.endsWith('.caf') ? 'audio.caf' : 'audio.mp3';
      buildFiles.push(`\t\t${buildId} /* ${file} in Resources */ = {isa = PBXBuildFile; fileRef = ${refId} /* ${file} */; };`);
      fileRefs.push(`\t\t${refId} /* ${file} */ = {isa = PBXFileReference; lastKnownFileType = ${fileType}; path = ${file}; sourceTree = "<group>"; };`);
      groupChildren.push(`\t\t\t\t${refId} /* ${file} */,`);
      resourceEntries.push(`\t\t\t\t${buildId} /* ${file} in Resources */,`);
    }

    if (buildFiles.length > 0) {
      pbx = pbx.replace('/* Begin PBXBuildFile section */', `/* Begin PBXBuildFile section */\n${buildFiles.join('\n')}`);
      pbx = pbx.replace('/* Begin PBXFileReference section */', `/* Begin PBXFileReference section */\n${fileRefs.join('\n')}`);
      pbx = pbx.replace(/(504EC3061FED79650016851F \/\* App \*\/ = \{[\s\S]*?children = \()/, `$1\n${groupChildren.join('\n')}`);
      pbx = pbx.replace(/(504EC3021FED79650016851F \/\* Resources \*\/ = \{[\s\S]*?files = \()/, `$1\n${resourceEntries.join('\n')}`);
      fs.writeFileSync(pbxPath, pbx, 'utf8');
    }
  }

  console.log(JSON.stringify({ ok: true, ffmpegOk, iosAudioFiles: copied.length, files: copied }));
}

main();
