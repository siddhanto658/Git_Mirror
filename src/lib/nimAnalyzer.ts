import { RepoSignals } from "./github";

export interface RoadmapItem {
  title: string;
  explanation: string;
}

export interface AnalysisReport {
  score: number;
  rating: string;
  summary: string;
  roadmap: RoadmapItem[];
  provider: string;
  model: string;
  signals: {
    fileCount: number;
    commitCount: number;
    hasReadme: boolean;
    hasTests: boolean;
    testFileCount: number;
    hasCI: boolean;
    hasDockerOrIaC: boolean;
  };
}

export const NVIDIA_NIM_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
export const DEFAULT_NVIDIA_NIM_MODEL = "meta/llama-3.3-70b-instruct";

export function buildAnalysisPrompt(signals: RepoSignals): string {
  return `You are a Principal Software Engineer reviewing a GitHub repository for engineering rigor, production readiness, and portfolio quality.

Repository Telemetry:
- Repository: ${signals.owner}/${signals.repo}
- Description: ${signals.description ?? "None"}
- Primary Language: ${signals.primaryLanguage ?? "Unknown"}
- Stars / Forks / Open Issues: ${signals.stars} / ${signals.forks} / ${signals.openIssues}
- License: ${signals.license ?? "Missing"}
- Topics: ${signals.topics.length > 0 ? signals.topics.join(", ") : "None"}
- Files / Directories: ${signals.fileCount} files across ${signals.directoryCount} directories
- File Extensions Breakdown: ${JSON.stringify(signals.languageStats)}
- Dependency Manifests: ${signals.dependencyManifests.length > 0 ? signals.dependencyManifests.join(", ") : "None detected"}
- Tests Detected: ${signals.hasTests ? `Yes (${signals.testFileCount} test files)` : "No"}
- CI/CD Workflows Detected: ${signals.hasCI ? signals.ciFiles.join(", ") : "None"}
- Docker / IaC Detected: ${signals.hasDockerOrIaC ? "Yes" : "No"}
- Recent Commits Inspected: ${signals.commitCount}
- Recent Commit Headlines: ${signals.commitMessages.length > 0 ? signals.commitMessages.join(" | ") : "None"}
- Sample Repository Paths: ${signals.samplePaths.join(", ")}
- README Present: ${signals.hasReadme} (${signals.readmeLength} chars)
- README Excerpt:
"""
${signals.readmeExcerpt || "(No README.md found)"}
"""

Evaluate this repository strictly against senior engineering standards:
1. Score from 0 to 100 based on code organization, test coverage presence, CI/CD, documentation clarity, commit hygiene, and production readiness. Penalize missing tests, missing CI, or sparse READMEs realistically.
2. Assign "rating" as one of: "Beginner", "Intermediate", "Advanced", or "Production-Ready".
3. Write a concise 3-4 sentence "summary" referencing specific observed repository strengths and concrete gaps.
4. Provide a "roadmap" array of exactly 3 specific, high-impact engineering action items tailored to the actual files/signals above. Each item must have "title" and "explanation".

Respond ONLY with a valid JSON object matching this exact schema (no markdown fences or extra commentary):
{
  "score": number,
  "rating": "Beginner" | "Intermediate" | "Advanced" | "Production-Ready",
  "summary": "string",
  "roadmap": [
    { "title": "string", "explanation": "string" }
  ]
}`;
}

export function extractJsonObject(rawText: string): string {
  const withoutFences = rawText
    .replace(/```json\s*/gi, "")
    .replace(/```\s*/g, "")
    .trim();

  const firstBrace = withoutFences.indexOf("{");
  const lastBrace = withoutFences.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error("NVIDIA NIM response did not contain a valid JSON object.");
  }

  return withoutFences.slice(firstBrace, lastBrace + 1);
}

const ALLOWED_RATINGS = new Set(["Beginner", "Intermediate", "Advanced", "Production-Ready"]);

export function parseAnalysisReport(
  rawText: string,
  signals: RepoSignals,
  model: string
): AnalysisReport {
  const jsonText = extractJsonObject(rawText);
  const parsed = JSON.parse(jsonText) as Record<string, unknown>;

  const rawScore = typeof parsed.score === "number" ? parsed.score : Number(parsed.score);
  if (!Number.isFinite(rawScore)) {
    throw new Error("AI response missing a numeric score.");
  }
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  const rawRating = typeof parsed.rating === "string" ? parsed.rating.trim() : "";
  const rating = ALLOWED_RATINGS.has(rawRating)
    ? rawRating
    : score >= 85
      ? "Production-Ready"
      : score >= 70
        ? "Advanced"
        : score >= 45
          ? "Intermediate"
          : "Beginner";

  const summary = typeof parsed.summary === "string" ? parsed.summary.trim() : "";
  if (!summary) {
    throw new Error("AI response missing a valid summary.");
  }

  const rawRoadmap = Array.isArray(parsed.roadmap) ? parsed.roadmap : [];
  const roadmap: RoadmapItem[] = rawRoadmap
    .map((item): RoadmapItem | null => {
      if (!item || typeof item !== "object") return null;
      const obj = item as Record<string, unknown>;
      const title = typeof obj.title === "string" ? obj.title.trim() : "";
      const explanation = typeof obj.explanation === "string" ? obj.explanation.trim() : "";
      if (!title || !explanation) return null;
      return { title, explanation };
    })
    .filter((item): item is RoadmapItem => item !== null)
    .slice(0, 5);

  if (roadmap.length === 0) {
    throw new Error("AI response missing actionable roadmap items.");
  }

  return {
    score,
    rating,
    summary,
    roadmap,
    provider: "NVIDIA NIM",
    model,
    signals: {
      fileCount: signals.fileCount,
      commitCount: signals.commitCount,
      hasReadme: signals.hasReadme,
      hasTests: signals.hasTests,
      testFileCount: signals.testFileCount,
      hasCI: signals.hasCI,
      hasDockerOrIaC: signals.hasDockerOrIaC,
    },
  };
}

interface NimChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: {
    message?: string;
  };
}

export async function analyzeWithNvidiaNim(
  signals: RepoSignals,
  options: {
    apiKey: string;
    model?: string;
    fetchImpl?: typeof fetch;
  }
): Promise<AnalysisReport> {
  const apiKey = options.apiKey.trim();
  if (!apiKey) {
    throw new Error("NVIDIA_API_KEY (or AI_API_KEY) environment variable is not set.");
  }

  const model = options.model?.trim() || DEFAULT_NVIDIA_NIM_MODEL;
  const fetchImpl = options.fetchImpl ?? fetch;

  const response = await fetchImpl(NVIDIA_NIM_URL, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: "system",
          content:
            "You are a concise, technically rigorous software architecture reviewer. Always return valid JSON matching the requested schema.",
        },
        {
          role: "user",
          content: buildAnalysisPrompt(signals),
        },
      ],
      temperature: 0.2,
      top_p: 0.9,
      max_tokens: 1024,
      stream: false,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "Unknown NVIDIA NIM error");
    throw new Error(`NVIDIA NIM API error (${response.status}): ${errText}`);
  }

  const payload = (await response.json()) as NimChatCompletionResponse;
  const content = payload.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error(payload.error?.message || "NVIDIA NIM returned an empty completion.");
  }

  return parseAnalysisReport(content, signals, model);
}
