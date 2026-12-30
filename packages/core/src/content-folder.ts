import * as fs from "node:fs/promises";
import * as path from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod/v4";

export const ScriptSegmentSchema = z.object({
  id: z.string().min(1),
  start: z.number().nonnegative(),
  end: z.number().positive(),
  text: z.string().min(1),
  emphasis: z.array(z.string()).default([]),
});

export const ScriptYamlSchema = z.object({
  schemaVersion: z.number().int().positive().default(1),
  id: z.string().min(1).optional(),
  title: z.string().min(1),
  label: z.string().optional(),
  isSample: z.boolean().default(false),
  language: z.string().default("uz-Latn"),
  apostropheStyle: z.enum(["typographic", "ascii"]).default("typographic"),
  durationSeconds: z.number().positive().optional(),
  sourceNote: z.string().optional(),
  segments: z.array(ScriptSegmentSchema).default([]),
});
export type ScriptYaml = z.infer<typeof ScriptYamlSchema>;

/**
 * Parse a script.yaml document safely as untrusted data (never executed as instructions).
 */
export function parseScriptYaml(rawYaml: string): ScriptYaml {
  const data = parseYaml(rawYaml);
  return ScriptYamlSchema.parse(data);
}

export interface DetectedContentSource {
  mode: "content_folder" | "loose_files";
  folderPath: string;
  scriptPath?: string;
  videoPath?: string;
  srtPath?: string;
  slug?: string;
}

const CONTENT_FOLDER_RE = /(?:^|[\\/])content[\\/]([^\\/]+)$/;

/**
 * Detect whether a directory matches Nodircuts Content's `content/<date-slug>/`
 * convention or should be handled as loose files.
 */
export async function detectContentFolder(dirPath: string): Promise<DetectedContentSource> {
  const normalized = path.resolve(dirPath);
  const match = CONTENT_FOLDER_RE.exec(normalized);
  const isContentFolder = Boolean(match);

  let entries: string[] = [];
  try {
    entries = await fs.readdir(normalized);
  } catch {
    return {
      mode: isContentFolder ? "content_folder" : "loose_files",
      folderPath: normalized,
      ...(match?.[1] ? { slug: match[1] } : {}),
    };
  }

  const scriptFile = entries.find((f) => f === "script.yaml" || f.endsWith("-script.yaml") || f.endsWith(".yaml"));
  const videoFile = entries.find((f) => /\.(mp4|mov|webm)$/i.test(f));
  const srtFile = entries.find((f) => /\.srt$/i.test(f));

  return {
    mode: isContentFolder && scriptFile ? "content_folder" : "loose_files",
    folderPath: normalized,
    ...(match?.[1] ? { slug: match[1] } : {}),
    ...(scriptFile ? { scriptPath: path.join(normalized, scriptFile) } : {}),
    ...(videoFile ? { videoPath: path.join(normalized, videoFile) } : {}),
    ...(srtFile ? { srtPath: path.join(normalized, srtFile) } : {}),
  };
}

/**
 * Resolve export destination: back into `content/<date-slug>/` when present,
 * otherwise into the fallback directory (loose files workflow).
 */
export function resolveExportDestination(
  source: Pick<DetectedContentSource, "mode" | "folderPath">,
  fallbackDir: string,
  fileName: string,
): string {
  const baseDir = source.mode === "content_folder" ? source.folderPath : fallbackDir;
  return path.join(baseDir, path.basename(fileName));
}
