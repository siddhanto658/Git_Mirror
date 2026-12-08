import { describe, expect, it, vi } from "vitest";
import { RepoSignals } from "../github";
import {
  analyzeWithNvidiaNim,
  DEFAULT_NVIDIA_NIM_MODEL,
  extractJsonObject,
  NVIDIA_NIM_URL,
  parseAnalysisReport,
} from "../nimAnalyzer";

const sampleSignals: RepoSignals = {
  owner: "siddhanto658",
  repo: "Git_Mirror",
  description: "AI GitHub repository grader",
  primaryLanguage: "TypeScript",
  stars: 10,
  forks: 2,
  openIssues: 1,
  license: "MIT",
  topics: ["nextjs"],
  fileCount: 15,
  directoryCount: 4,
  hasReadme: true,
  readmeLength: 1800,
  readmeExcerpt: "# GitGrade\nAnalyzes public repos.",
  hasTests: true,
  testFileCount: 2,
  hasCI: true,
  ciFiles: [".github/workflows/ci.yml"],
  hasDockerOrIaC: false,
  dependencyManifests: ["package.json"],
  commitCount: 18,
  commitMessages: ["feat: integrate NVIDIA NIM"],
  languageStats: { ts: 8, tsx: 2 },
  samplePaths: ["package.json", "src/app/page.tsx"],
};

describe("extractJsonObject", () => {
  it("strips markdown fences and extracts JSON object", () => {
    const raw = 'Here is the review:\n```json\n{"score": 82, "rating": "Advanced"}\n```';
    expect(extractJsonObject(raw)).toBe('{"score": 82, "rating": "Advanced"}');
  });

  it("throws if no JSON object is present", () => {
    expect(() => extractJsonObject("plain text without braces")).toThrow(/valid JSON/i);
  });
});

describe("parseAnalysisReport", () => {
  it("clamps scores and attaches repo telemetry", () => {
    const raw = JSON.stringify({
      score: 120,
      rating: "Advanced",
      summary: "Strong modular structure with clear docs.",
      roadmap: [
        { title: "Add E2E tests", explanation: "Cover Next.js UI flows." },
        { title: "Add rate limiting", explanation: "Protect API endpoints from abuse." },
        { title: "Cache GitHub calls", explanation: "Reduce redundant API lookups." },
      ],
    });

    const report = parseAnalysisReport(raw, sampleSignals, DEFAULT_NVIDIA_NIM_MODEL);
    expect(report.score).toBe(100);
    expect(report.rating).toBe("Advanced");
    expect(report.provider).toBe("NVIDIA NIM");
    expect(report.signals.hasTests).toBe(true);
    expect(report.roadmap).toHaveLength(3);
  });

  it("throws when roadmap is missing", () => {
    const bad = JSON.stringify({ score: 75, rating: "Intermediate", summary: "Okay", roadmap: [] });
    expect(() => parseAnalysisReport(bad, sampleSignals, DEFAULT_NVIDIA_NIM_MODEL)).toThrow(/roadmap/i);
  });
});

describe("analyzeWithNvidiaNim", () => {
  it("posts to NVIDIA NIM OpenAI-compatible endpoint and parses live response", async () => {
    const nimPayload = {
      choices: [
        {
          message: {
            content: JSON.stringify({
              score: 84,
              rating: "Advanced",
              summary: "Well-organized Next.js app with automated tests and CI.",
              roadmap: [
                { title: "Add E2E coverage", explanation: "Add Playwright specs for happy paths." },
                { title: "Enforce rate limits", explanation: "Throttle unauthenticated requests." },
                { title: "Add response caching", explanation: "Cache repository metadata briefly." },
              ],
            }),
          },
        },
      ],
    };

    const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(nimPayload), { status: 200 }));

    const result = await analyzeWithNvidiaNim(sampleSignals, {
      apiKey: "nvapi-test-key",
      fetchImpl: mockFetch as unknown as typeof fetch,
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toBe(NVIDIA_NIM_URL);
    const reqInit = mockFetch.mock.calls[0][1] as { headers: Record<string, string>; body: string };
    expect(reqInit.headers.Authorization).toBe("Bearer nvapi-test-key");
    expect(JSON.parse(reqInit.body).model).toBe(DEFAULT_NVIDIA_NIM_MODEL);
    expect(result.score).toBe(84);
    expect(result.provider).toBe("NVIDIA NIM");
  });

  it("fails fast when API key is missing", async () => {
    await expect(analyzeWithNvidiaNim(sampleSignals, { apiKey: "" })).rejects.toThrow(/NVIDIA_API_KEY/i);
  });

  it("surfaces upstream HTTP errors cleanly", async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response("Unauthorized", { status: 401 }));
    await expect(
      analyzeWithNvidiaNim(sampleSignals, {
        apiKey: "nvapi-bad",
        fetchImpl: mockFetch as unknown as typeof fetch,
      })
    ).rejects.toThrow(/401/);
  });
});
