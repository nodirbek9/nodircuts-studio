#!/usr/bin/env node
/**
 * Pure-Node verification script for bundled @fontsource/schibsted-grotesk.
 * Verifies OFL-1.1 license, exact 'Schibsted Grotesk' family declarations,
 * weights 400..900 (normal + italic), zero external/CDN URLs in CSS, and
 * genuine WOFF2 decompression + OpenType cmap (format 4 & 12) glyph coverage
 * for Uzbek Latin apostrophes and modifier target letters.
 */

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";

const EXPECTED_PACKAGE = "@fontsource/schibsted-grotesk";
const EXPECTED_LICENSE = "OFL-1.1";
const EXPECTED_FAMILY = "Schibsted Grotesk";
const EXPECTED_WEIGHTS = [400, 500, 600, 700, 800, 900];
const MAX_DECOMPRESSED_BYTES = 16 * 1024 * 1024;

const REQUIRED_CODEPOINTS = [
  { cp: 0x0027, label: "U+0027 (ASCII apostrophe)" },
  { cp: 0x02bb, label: "U+02BB (modifier letter turned comma)" },
  { cp: 0x02bc, label: "U+02BC (modifier letter apostrophe)" },
  { cp: 0x2018, label: "U+2018 (left single quotation mark)" },
  { cp: 0x2019, label: "U+2019 (right single quotation mark)" },
  { cp: 0x006f, label: "U+006F (o)" },
  { cp: 0x0067, label: "U+0067 (g)" },
  { cp: 0x004f, label: "U+004F (O)" },
  { cp: 0x0047, label: "U+0047 (G)" },
];

// W3C WOFF2 Specification section 5, Table 1: Known Table Tags (0..62; 63 = arbitrary 4-byte tag)
const KNOWN_TABLE_TAGS = [
  "cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post",
  "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ", "VORG", "EBDT",
  "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea",
  "vmtx", "BASE", "GDEF", "GPOS", "GSUB", "EBSC", "JSTF", "MATH",
  "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar",
  "bdat", "bloc", "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar",
  "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop",
  "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill",
];

function parseArgs(argv) {
  let fontDir = null;
  let jsonOutput = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--json") {
      jsonOutput = true;
    } else if (arg === "--font-dir") {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error("CLI_ERROR: --font-dir requires a directory path");
      }
      fontDir = next;
      i++;
    } else if (arg.startsWith("--font-dir=")) {
      const val = arg.slice("--font-dir=".length);
      if (!val) {
        throw new Error("CLI_ERROR: --font-dir= requires a non-empty directory path");
      }
      fontDir = val;
    } else if (arg === "--help" || arg === "-h") {
      process.stdout.write(
        "Usage: node scripts/check-fonts.mjs [--font-dir <path>] [--json]\n",
      );
      process.exit(0);
    } else {
      throw new Error(`CLI_ERROR: Unknown argument: ${arg}`);
    }
  }
  return { fontDir, jsonOutput };
}

function resolveDefaultFontDir() {
  const candidates = [
    path.resolve("spikes/stage1-render/package.json"),
    path.resolve("apps/desktop/package.json"),
    path.resolve("packages/templates/package.json"),
    path.resolve("package.json"),
  ];
  for (const manifest of candidates) {
    if (!fs.existsSync(manifest)) continue;
    try {
      const req = createRequire(manifest);
      const pkgJsonPath = req.resolve(`${EXPECTED_PACKAGE}/package.json`);
      return path.dirname(pkgJsonPath);
    } catch {
      // Try next workspace manifest
    }
  }
  const fallback = path.resolve("node_modules", EXPECTED_PACKAGE);
  if (fs.existsSync(fallback)) return fallback;
  throw new Error(
    `Could not resolve ${EXPECTED_PACKAGE}. Run pnpm install or pass --font-dir <path>.`,
  );
}

function readUIntBase128(buf, offsetObj) {
  let accum = 0;
  for (let i = 0; i < 5; i++) {
    if (offsetObj.pos >= buf.length) {
      throw new Error("Unexpected EOF while reading UIntBase128");
    }
    const byte = buf[offsetObj.pos++];
    if (i === 0 && byte === 0x80) {
      throw new Error("Invalid UIntBase128 with leading 0x80 byte");
    }
    if ((accum & 0xfe000000) !== 0) {
      throw new Error("UIntBase128 integer overflow");
    }
    accum = (accum << 7) | (byte & 0x7f);
    if ((byte & 0x80) === 0) {
      return accum >>> 0;
    }
  }
  throw new Error("UIntBase128 exceeds 5 bytes");
}

function parseWoff2Codepoints(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 48) {
    throw new Error(`File too small for WOFF2 header (${buf.length} bytes)`);
  }

  const signature = buf.readUInt32BE(0);
  if (signature !== 0x774f4632) {
    throw new Error(`Invalid WOFF2 signature: 0x${signature.toString(16)}`);
  }

  const flavor = buf.readUInt32BE(4);
  if (flavor === 0x74746366) {
    throw new Error("TTC font collections (flavor 0x74746366) are not supported");
  }
  if (flavor !== 0x00010000 && flavor !== 0x4f54544f) {
    throw new Error(`Unsupported SFNT flavor: 0x${flavor.toString(16)}`);
  }

  const length = buf.readUInt32BE(8);
  if (length !== buf.length) {
    throw new Error(
      `Header length mismatch: header declares ${length} bytes, file is ${buf.length} bytes`,
    );
  }

  const numTables = buf.readUInt16BE(12);
  const reserved = buf.readUInt16BE(14);
  const totalSfntSize = buf.readUInt32BE(16);
  const totalCompressedSize = buf.readUInt32BE(20);

  if (reserved !== 0) {
    throw new Error(`WOFF2 header reserved field must be 0, got ${reserved}`);
  }
  if (numTables === 0) {
    throw new Error("WOFF2 contains 0 tables");
  }
  if (totalCompressedSize === 0) {
    throw new Error("WOFF2 totalCompressedSize is 0");
  }

  const cursor = { pos: 48 };
  const tables = [];
  let runningOffset = 0;

  for (let i = 0; i < numTables; i++) {
    if (cursor.pos >= buf.length) {
      throw new Error(`Unexpected EOF reading table directory entry ${i}`);
    }
    const flags = buf[cursor.pos++];
    const tagIdx = flags & 0x3f;
    const transformVersion = (flags >>> 6) & 0x03;

    let tag;
    if (tagIdx === 63) {
      if (cursor.pos + 4 > buf.length) {
        throw new Error(`Unexpected EOF reading custom tag for table ${i}`);
      }
      tag = buf.subarray(cursor.pos, cursor.pos + 4).toString("ascii");
      cursor.pos += 4;
    } else {
      const known = KNOWN_TABLE_TAGS[tagIdx];
      if (!known) {
        throw new Error(`Unknown WOFF2 table tag index: ${tagIdx}`);
      }
      tag = known;
    }

    const origLength = readUIntBase128(buf, cursor);
    const isTransformed =
      tag === "glyf" || tag === "loca"
        ? transformVersion === 0
        : transformVersion !== 0;

    let transformLength = origLength;
    if (isTransformed) {
      transformLength = readUIntBase128(buf, cursor);
    }

    tables.push({
      tag,
      origLength,
      transformVersion,
      isTransformed,
      transformLength,
      offset: runningOffset,
    });
    runningOffset += transformLength;
  }

  if (cursor.pos + totalCompressedSize > buf.length) {
    throw new Error(
      `Compressed stream exceeds file length (${cursor.pos} + ${totalCompressedSize} > ${buf.length})`,
    );
  }

  const cmapEntry = tables.find((t) => t.tag === "cmap");
  if (!cmapEntry) {
    throw new Error("WOFF2 is missing required cmap table");
  }
  if (cmapEntry.isTransformed) {
    throw new Error("Transformed cmap table is invalid/unsupported");
  }

  const compressed = buf.subarray(cursor.pos, cursor.pos + totalCompressedSize);
  const sfntStream = zlib.brotliDecompressSync(compressed, {
    maxOutputLength: MAX_DECOMPRESSED_BYTES,
  });

  if (sfntStream.length !== runningOffset) {
    throw new Error(
      `Decompressed table stream length mismatch: expected ${runningOffset} bytes, got ${sfntStream.length} bytes (totalSfntSize=${totalSfntSize})`,
    );
  }

  if (cmapEntry.offset + cmapEntry.transformLength > sfntStream.length) {
    throw new Error("cmap table bounds exceed decompressed stream length");
  }

  const cmap = sfntStream.subarray(
    cmapEntry.offset,
    cmapEntry.offset + cmapEntry.transformLength,
  );
  return {
    flavor,
    numTables,
    tableTags: tables.map((t) => t.tag.trim()),
    ...decodeCmap(cmap),
  };
}

function decodeCmap(cmap) {
  if (cmap.length < 4) {
    throw new Error("cmap table too short");
  }
  const numSubtables = cmap.readUInt16BE(2);
  if (4 + numSubtables * 8 > cmap.length) {
    throw new Error("cmap encoding record array out of bounds");
  }

  const codepoints = new Set();
  const subtables = [];

  for (let i = 0; i < numSubtables; i++) {
    const recOff = 4 + i * 8;
    const platformID = cmap.readUInt16BE(recOff);
    const encodingID = cmap.readUInt16BE(recOff + 2);
    const subOff = cmap.readUInt32BE(recOff + 4);

    const isUnicode =
      platformID === 0 ||
      (platformID === 3 && (encodingID === 1 || encodingID === 10));
    if (!isUnicode) continue;

    if (subOff + 2 > cmap.length) {
      throw new Error(`cmap subtable ${i} offset ${subOff} out of bounds`);
    }
    const format = cmap.readUInt16BE(subOff);
    subtables.push({ platformID, encodingID, format });

    if (format === 4) {
      decodeCmapFormat4(cmap, subOff, codepoints);
    } else if (format === 12) {
      decodeCmapFormat12(cmap, subOff, codepoints);
    }
  }

  if (codepoints.size === 0) {
    throw new Error("No mapped Unicode codepoints found in cmap format 4/12 subtables");
  }

  return { codepoints, subtables };
}

function decodeCmapFormat4(cmap, subOff, codepoints) {
  if (subOff + 14 > cmap.length) {
    throw new Error("cmap format 4 header out of bounds");
  }
  const length = cmap.readUInt16BE(subOff + 2);
  if (length < 16 || subOff + length > cmap.length) {
    throw new Error("cmap format 4 length out of bounds");
  }
  const segCountX2 = cmap.readUInt16BE(subOff + 6);
  if (segCountX2 === 0 || segCountX2 % 2 !== 0) {
    throw new Error(`Invalid cmap format 4 segCountX2: ${segCountX2}`);
  }
  const segCount = segCountX2 / 2;
  const endCodeOff = subOff + 14;
  const startCodeOff = endCodeOff + segCountX2 + 2;
  const idDeltaOff = startCodeOff + segCountX2;
  const idRangeOffsetOff = idDeltaOff + segCountX2;

  if (idRangeOffsetOff + segCountX2 > subOff + length) {
    throw new Error("cmap format 4 segment arrays exceed subtable length");
  }

  for (let s = 0; s < segCount; s++) {
    const endCode = cmap.readUInt16BE(endCodeOff + s * 2);
    const startCode = cmap.readUInt16BE(startCodeOff + s * 2);
    const idDelta = cmap.readInt16BE(idDeltaOff + s * 2);
    const idRangeOffset = cmap.readUInt16BE(idRangeOffsetOff + s * 2);

    if (startCode === 0xffff && endCode === 0xffff) break;
    if (startCode > endCode) {
      throw new Error(
        `Invalid cmap format 4 segment: startCode ${startCode} > endCode ${endCode}`,
      );
    }

    const roAddr = idRangeOffsetOff + s * 2;
    for (let cp = startCode; cp <= endCode; cp++) {
      let gid = 0;
      if (idRangeOffset === 0) {
        gid = (cp + idDelta) & 0xffff;
      } else {
        const glyphAddr = roAddr + idRangeOffset + (cp - startCode) * 2;
        if (glyphAddr + 2 > subOff + length) {
          throw new Error(
            `cmap format 4 glyphIdArray lookup out of bounds for U+${cp.toString(16).toUpperCase()}`,
          );
        }
        const rawGid = cmap.readUInt16BE(glyphAddr);
        gid = rawGid === 0 ? 0 : (rawGid + idDelta) & 0xffff;
      }
      if (gid !== 0) {
        codepoints.add(cp);
      }
    }
  }
}

function decodeCmapFormat12(cmap, subOff, codepoints) {
  if (subOff + 16 > cmap.length) {
    throw new Error("cmap format 12 header out of bounds");
  }
  const length = cmap.readUInt32BE(subOff + 4);
  const numGroups = cmap.readUInt32BE(subOff + 12);
  if (subOff + length > cmap.length || subOff + 16 + numGroups * 12 > subOff + length) {
    throw new Error("cmap format 12 groups exceed subtable bounds");
  }
  for (let g = 0; g < numGroups; g++) {
    const grpOff = subOff + 16 + g * 12;
    const startCharCode = cmap.readUInt32BE(grpOff);
    const endCharCode = cmap.readUInt32BE(grpOff + 4);
    const startGlyphID = cmap.readUInt32BE(grpOff + 8);
    if (startCharCode > endCharCode) {
      throw new Error(
        `Invalid cmap format 12 group: ${startCharCode} > ${endCharCode}`,
      );
    }
    for (let cp = startCharCode; cp <= endCharCode; cp++) {
      const gid = startGlyphID + (cp - startCharCode);
      if (gid !== 0) {
        codepoints.add(cp);
      }
    }
  }
}

function stripQuotes(str) {
  return str.trim().replace(/^['"]|['"]$/g, "").trim();
}

function parseFontFaceBlocks(cssText) {
  const blocks = [];
  const regex = /@font-face\s*\{([^}]*)\}/gi;
  let match;
  while ((match = regex.exec(cssText)) !== null) {
    const body = match[1];
    const familyMatch = /font-family\s*:\s*([^;]+)/i.exec(body);
    const styleMatch = /font-style\s*:\s*([^;]+)/i.exec(body);
    const weightMatch = /font-weight\s*:\s*([^;]+)/i.exec(body);
    const srcUrls = [];
    const urlRegex = /url\(\s*([^)]+?)\s*\)/gi;
    let urlMatch;
    while ((urlMatch = urlRegex.exec(body)) !== null) {
      srcUrls.push(stripQuotes(urlMatch[1]));
    }
    blocks.push({
      fontFamily: familyMatch ? stripQuotes(familyMatch[1]) : "",
      fontStyle: styleMatch ? styleMatch[1].trim().toLowerCase() : "",
      fontWeight: weightMatch ? weightMatch[1].trim() : "",
      srcUrls,
    });
  }
  return blocks;
}

function listCssFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listCssFiles(full));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".css")) {
      results.push(full);
    }
  }
  return results;
}

function isPathInside(parentDir, candidatePath) {
  const rel = path.relative(parentDir, candidatePath);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exit(2);
  }

  const errors = [];
  let fontDir;
  try {
    fontDir = path.resolve(args.fontDir ?? resolveDefaultFontDir());
  } catch (err) {
    process.stderr.write(`ERROR: ${err.message}\n`);
    process.exit(1);
  }

  if (!fs.existsSync(fontDir) || !fs.statSync(fontDir).isDirectory()) {
    process.stderr.write(`ERROR: Font directory does not exist: ${fontDir}\n`);
    process.exit(1);
  }

  // 1. package.json verification
  const pkgPath = path.join(fontDir, "package.json");
  let pkg = null;
  if (!fs.existsSync(pkgPath)) {
    errors.push(`Missing package.json at ${pkgPath}`);
  } else {
    try {
      pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (pkg.name !== EXPECTED_PACKAGE) {
        errors.push(
          `package.json name must be "${EXPECTED_PACKAGE}", got "${String(pkg.name)}"`,
        );
      }
      if (pkg.license !== EXPECTED_LICENSE) {
        errors.push(
          `package.json license must be "${EXPECTED_LICENSE}", got "${String(pkg.license)}"`,
        );
      }
    } catch (err) {
      errors.push(`Invalid package.json JSON: ${err.message}`);
    }
  }

  // 2. LICENSE verification
  const licensePath = path.join(fontDir, "LICENSE");
  if (!fs.existsSync(licensePath)) {
    errors.push(`Missing LICENSE file at ${licensePath}`);
  } else {
    const licenseText = fs.readFileSync(licensePath, "utf8");
    if (!licenseText.trim()) {
      errors.push("LICENSE file is empty");
    } else if (!/SIL OPEN FONT LICENSE Version 1\.1/i.test(licenseText)) {
      errors.push('LICENSE file does not contain "SIL OPEN FONT LICENSE Version 1.1"');
    }
  }

  // 3. Scan ALL *.css files for forbidden external/CDN URLs
  const cssFiles = listCssFiles(fontDir);
  if (cssFiles.length === 0) {
    errors.push(`No CSS files found under ${fontDir}`);
  }
  const externalPatterns = [
    { re: /https?:\/\//i, desc: "http:// or https:// URL" },
    { re: /url\(\s*['"]?\/\//i, desc: "protocol-relative url(//...)" },
    { re: /@import\s+['"]?\/\//i, desc: "protocol-relative @import //..." },
    { re: /fonts\.googleapis\.com/i, desc: "fonts.googleapis.com reference" },
    { re: /fonts\.gstatic\.com/i, desc: "fonts.gstatic.com reference" },
    { re: /\bcdn\./i, desc: "CDN domain reference" },
  ];
  for (const cssFile of cssFiles) {
    const rel = path.relative(fontDir, cssFile);
    const content = fs.readFileSync(cssFile, "utf8");
    for (const pat of externalPatterns) {
      if (pat.re.test(content)) {
        errors.push(`External URL detected in ${rel}: matched ${pat.desc}`);
      }
    }
  }

  // 4. Verify latin.css & latin-italic.css @font-face declarations
  const fontFilesToCheck = new Map();
  const cssSpecs = [
    { file: "latin.css", style: "normal" },
    { file: "latin-italic.css", style: "italic" },
  ];

  for (const spec of cssSpecs) {
    const cssPath = path.join(fontDir, spec.file);
    if (!fs.existsSync(cssPath)) {
      errors.push(`Missing required CSS file: ${spec.file}`);
      continue;
    }
    const content = fs.readFileSync(cssPath, "utf8");
    const blocks = parseFontFaceBlocks(content);
    const foundWeights = new Set();

    for (const block of blocks) {
      if (block.fontFamily !== EXPECTED_FAMILY) {
        errors.push(
          `${spec.file}: @font-face font-family must be "${EXPECTED_FAMILY}", got "${block.fontFamily}"`,
        );
      }
      if (block.fontStyle !== spec.style) {
        errors.push(
          `${spec.file}: expected font-style "${spec.style}", got "${block.fontStyle}"`,
        );
      }
      const w = Number.parseInt(block.fontWeight, 10);
      if (EXPECTED_WEIGHTS.includes(w)) {
        foundWeights.add(w);
      }
      const woffUrls = block.srcUrls.filter((u) => u.toLowerCase().endsWith(".woff2"));
      if (woffUrls.length === 0) {
        errors.push(
          `${spec.file}: @font-face weight ${block.fontWeight} ${block.fontStyle} has no .woff2 src url()`,
        );
      }
      for (const relUrl of woffUrls) {
        const resolved = path.resolve(path.dirname(cssPath), relUrl);
        if (!isPathInside(fontDir, resolved)) {
          errors.push(
            `${spec.file}: font URL escapes font directory: ${relUrl}`,
          );
          continue;
        }
        if (!fs.existsSync(resolved)) {
          errors.push(`${spec.file}: missing font file referenced by CSS: ${relUrl}`);
          continue;
        }
        fontFilesToCheck.set(resolved, {
          weight: block.fontWeight,
          style: block.fontStyle,
          relPath: path.relative(fontDir, resolved),
        });
      }
    }

    for (const w of EXPECTED_WEIGHTS) {
      if (!foundWeights.has(w)) {
        errors.push(`${spec.file}: missing @font-face declaration for weight ${w} (${spec.style})`);
      }
    }
  }

  // 5. Also verify all 12 canonical latin .woff2 files exist and parse WOFF2 + cmap
  const filesDir = path.join(fontDir, "files");
  for (const style of ["normal", "italic"]) {
    for (const w of EXPECTED_WEIGHTS) {
      const name = `schibsted-grotesk-latin-${w}-${style}.woff2`;
      const full = path.join(filesDir, name);
      if (!fs.existsSync(full)) {
        errors.push(`Missing expected latin font file: files/${name}`);
      } else if (!fontFilesToCheck.has(full)) {
        fontFilesToCheck.set(full, {
          weight: String(w),
          style,
          relPath: `files/${name}`,
        });
      }
    }
  }

  const verifiedFonts = [];
  for (const [fullPath, meta] of [...fontFilesToCheck.entries()].sort((a, b) =>
    a[1].relPath.localeCompare(b[1].relPath),
  )) {
    try {
      const parsed = parseWoff2Codepoints(fullPath);
      const missing = REQUIRED_CODEPOINTS.filter((req) => !parsed.codepoints.has(req.cp));
      if (missing.length > 0) {
        errors.push(
          `${meta.relPath}: missing required codepoints: ${missing.map((m) => m.label).join(", ")}`,
        );
      }
      verifiedFonts.push({
        file: meta.relPath,
        weight: meta.weight,
        style: meta.style,
        codepointCount: parsed.codepoints.size,
        subtables: parsed.subtables,
        missingCount: missing.length,
        hasBacktick: parsed.codepoints.has(0x0060),
      });
    } catch (err) {
      errors.push(`${meta.relPath}: WOFF2/cmap parse error: ${err.message}`);
    }
  }

  const report = {
    ok: errors.length === 0,
    fontDir,
    packageName: pkg?.name ?? null,
    version: pkg?.version ?? null,
    license: pkg?.license ?? null,
    family: EXPECTED_FAMILY,
    cssFilesScanned: cssFiles.length,
    verifiedFontCount: verifiedFonts.filter((f) => f.missingCount === 0).length,
    expectedFontCount: EXPECTED_WEIGHTS.length * 2,
    requiredCodepoints: REQUIRED_CODEPOINTS.map((r) => r.label),
    fonts: verifiedFonts,
    errors,
  };

  if (args.jsonOutput) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else if (errors.length === 0) {
    process.stdout.write(`Font check PASS: ${EXPECTED_PACKAGE}@${pkg.version}\n`);
    process.stdout.write(`  Directory: ${fontDir}\n`);
    process.stdout.write(`  License: ${pkg.license} (LICENSE verified)\n`);
    process.stdout.write(`  CSS scanned: ${cssFiles.length} files, 0 external/CDN URLs\n`);
    process.stdout.write(
      `  Family: "${EXPECTED_FAMILY}" (weights 400..900 normal + italic)\n`,
    );
    process.stdout.write(
      `  Required codepoints verified: ${REQUIRED_CODEPOINTS.map((r) => `U+${r.cp.toString(16).toUpperCase().padStart(4, "0")}`).join(", ")}\n`,
    );
    for (const f of verifiedFonts) {
      process.stdout.write(
        `  OK ${f.file}: ${f.codepointCount} codepoints (cmap formats: ${f.subtables.map((s) => `${s.platformID}/${s.encodingID}:f${s.format}`).join(", ")})\n`,
      );
    }
  } else {
    process.stderr.write(`Font check FAIL (${errors.length} error(s)):\n`);
    for (const e of errors) {
      process.stderr.write(`  - ${e}\n`);
    }
  }

  process.exit(errors.length === 0 ? 0 : 1);
}

main();
