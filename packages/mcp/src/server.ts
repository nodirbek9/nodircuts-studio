import { McpServer } from "@modelcontextprotocol/server";
import type { EngineError } from "@nodircuts/schema";
import {
  ApplyCommandsInputSchema,
  ApplyCommandsOutputSchema,
  CheckQualityInputSchema,
  CheckQualityOutputSchema,
  CreateProjectInputSchema,
  CreateProjectOutputSchema,
  ExportProjectInputSchema,
  ExportProjectOutputSchema,
  GetBrandKitInputSchema,
  GetBrandKitOutputSchema,
  GetJobInputSchema,
  GetJobOutputSchema,
  GetProjectInputSchema,
  GetProjectOutputSchema,
  GetReviewInputSchema,
  GetReviewOutputSchema,
  ImportAssetInputSchema,
  ImportAssetOutputSchema,
  ListProjectsInputSchema,
  ListProjectsOutputSchema,
  ListTemplatesInputSchema,
  ListTemplatesOutputSchema,
  RenderFramesInputSchema,
  RenderFramesOutputSchema,
  RequestReviewInputSchema,
  RequestReviewOutputSchema,
  SetCaptionsInputSchema,
  SetCaptionsOutputSchema,
  StudioStatusInputSchema,
  StudioStatusOutputSchema,
} from "@nodircuts/schema";
import type { z } from "zod/v4";
import { StudioSocketClient } from "./socket-client.js";
import type { StudioSocketClientOptions } from "./socket-client.js";

function formatErrorToolResult(error: EngineError) {
  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(error, null, 2),
      },
    ],
  };
}

function formatJsonToolResult<T extends Record<string, unknown>>(payload: T) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
    structuredContent: payload,
  };
}

/**
 * Create the Nodircuts Studio MCP Server exposing EXACTLY 15 tools.
 * No delete, settings-mutation, or approval tools are exposed.
 */
export function createStudioMcpServer(options?: StudioSocketClientOptions): McpServer {
  const client = new StudioSocketClient(options);
  const server = new McpServer({
    name: "nodircuts-studio",
    version: "0.1.0",
  });

  function registerJsonTool(
    name: string,
    description: string,
    inputSchema: z.ZodObject<z.ZodRawShape>,
    outputSchema: z.ZodTypeAny,
    method: string,
  ) {
    server.registerTool(
      name,
      {
        title: name,
        description,
        inputSchema,
      },
      async (args) => {
        const res = await client.call(method, (args ?? {}) as Record<string, unknown>);
        if (!res.ok) {
          return formatErrorToolResult(res.error);
        }
        const validated = outputSchema.parse(res.result) as Record<string, unknown>;
        return formatJsonToolResult(validated);
      },
    );
  }

  // 1. studio_status — returns graceful closed-app payload offering to open Studio when socket is down
  server.registerTool(
    "studio_status",
    {
      title: "studio_status",
      description:
        "Check whether Nodircuts Studio is running, its readiness, active project, free disk, and allowed folder count.",
      inputSchema: StudioStatusInputSchema,
    },
    async () => {
      const res = await client.call("studio_status", {});
      if (!res.ok) {
        if (res.error.code === "STUDIO_CLOSED") {
          const closedStatus = StudioStatusOutputSchema.parse({
            running: false,
            version: "0.1.0",
            socketPath: client.socketPath,
            activeProjectId: null,
            connectedAgents: [],
            allowedFoldersCount: 0,
            freeDiskMb: null,
            activeJobsCount: 0,
            readiness: "closed",
            message: res.error.message,
          });
          return formatJsonToolResult(closedStatus);
        }
        return formatErrorToolResult(res.error);
      }
      const validated = StudioStatusOutputSchema.parse(res.result);
      return formatJsonToolResult(validated);
    },
  );

  // 2–9
  registerJsonTool(
    "list_projects",
    "List recent Nodircuts Studio projects with revision and pending draft counts.",
    ListProjectsInputSchema,
    ListProjectsOutputSchema,
    "list_projects",
  );
  registerJsonTool(
    "create_project",
    "Create a new project (Reel, Cover, Carousel, or Single) inside Nodircuts Studio.",
    CreateProjectInputSchema,
    CreateProjectOutputSchema,
    "create_project",
  );
  registerJsonTool(
    "get_project",
    "Fetch full project JSON state, optionally including the materialized agent draft preview.",
    GetProjectInputSchema,
    GetProjectOutputSchema,
    "get_project",
  );
  registerJsonTool(
    "list_templates",
    "List the 6 v1 templates with supported formats, slots, and crop guide support.",
    ListTemplatesInputSchema,
    ListTemplatesOutputSchema,
    "list_templates",
  );
  registerJsonTool(
    "get_brand_kit",
    "Get the active BrandKit (colors, Schibsted Grotesk font, caption style, safe areas, apostropheStyle).",
    GetBrandKitInputSchema,
    GetBrandKitOutputSchema,
    "get_brand_kit",
  );
  registerJsonTool(
    "import_asset",
    "Register an immutable media, SRT, or script file from an owner-added allowlisted folder.",
    ImportAssetInputSchema,
    ImportAssetOutputSchema,
    "import_asset",
  );
  registerJsonTool(
    "apply_commands",
    "Apply a batch of commands as a draft layer on top of approved state. Requires expected_rev; supports dry_run.",
    ApplyCommandsInputSchema,
    ApplyCommandsOutputSchema,
    "apply_commands",
  );
  registerJsonTool(
    "set_captions",
    "Set project captions from captions array, SRT file (allowlisted), or script text. Paid ASR is off by default.",
    SetCaptionsInputSchema,
    SetCaptionsOutputSchema,
    "set_captions",
  );

  // 10. render_frames (cap <= 6 images, returns image content blocks)
  server.registerTool(
    "render_frames",
    {
      title: "render_frames",
      description:
        "Render up to 6 preview frames (PNG) for visual inspection at specific timestamps or slide indices.",
      inputSchema: RenderFramesInputSchema,
    },
    async (args: unknown) => {
      const res = await client.call("render_frames", (args ?? {}) as Record<string, unknown>);
      if (!res.ok) {
        return formatErrorToolResult(res.error);
      }
      const parsed = RenderFramesOutputSchema.parse(res.result);
      const content: Array<
        | { type: "text"; text: string }
        | { type: "image"; data: string; mimeType: string }
      > = [];

      if (parsed.frames) {
        for (const frame of parsed.frames) {
          content.push({
            type: "image",
            data: frame.dataBase64,
            mimeType: frame.mimeType,
          });
        }
      }
      content.push({
        type: "text",
        text: JSON.stringify(
          {
            projectId: parsed.projectId,
            rev: parsed.rev,
            status: parsed.status,
            frameCount: parsed.frames?.length ?? 0,
            labels: parsed.frames?.map((f) => f.label) ?? [],
            jobId: parsed.jobId,
          },
          null,
          2,
        ),
      });

      return { content };
    },
  );

  // 11–15
  registerJsonTool(
    "check_quality",
    "Run pre-export quality checks (dimensions, fps, duration, caption overlap, contrast, loudness, attribution/AI warnings).",
    CheckQualityInputSchema,
    CheckQualityOutputSchema,
    "check_quality",
  );
  registerJsonTool(
    "request_review",
    "Submit pending draft changes for owner review. Refuses if there are no pending draft changes.",
    RequestReviewInputSchema,
    RequestReviewOutputSchema,
    "request_review",
  );
  registerJsonTool(
    "get_review",
    "Fetch the latest or specified owner review status and comment for a project.",
    GetReviewInputSchema,
    GetReviewOutputSchema,
    "get_review",
  );
  registerJsonTool(
    "export_project",
    "Queue a non-overwrite export job. Refuses unless approvedRev === rev and pendingDraftCount === 0.",
    ExportProjectInputSchema,
    ExportProjectOutputSchema,
    "export_project",
  );
  registerJsonTool(
    "get_job",
    "Inspect status and progress of an asynchronous export, render, or quality check job.",
    GetJobInputSchema,
    GetJobOutputSchema,
    "get_job",
  );

  return server;
}
