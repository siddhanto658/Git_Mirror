import { NextResponse } from "next/server";
import { collectRepoAnalysisData, GitHubApiError, validateOwnerRepo } from "@/lib/github";
import { analyzeWithNvidiaNim, DEFAULT_NVIDIA_NIM_MODEL } from "@/lib/nimAnalyzer";

interface AnalyzePayload {
  owner?: string;
  repo?: string;
}

export async function POST(request: Request) {
  let body: AnalyzePayload;
  try {
    body = (await request.json()) as AnalyzePayload;
  } catch {
    return NextResponse.json({ detail: "Invalid JSON request body." }, { status: 400 });
  }

  let owner: string;
  let repo: string;
  try {
    ({ owner, repo } = validateOwnerRepo(body.owner ?? "", body.repo ?? ""));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Owner and repository name are required.";
    return NextResponse.json({ detail: message }, { status: 400 });
  }

  const nvidiaApiKey = process.env.NVIDIA_API_KEY || process.env.AI_API_KEY;
  if (!nvidiaApiKey) {
    return NextResponse.json(
      { detail: "NVIDIA_API_KEY (or AI_API_KEY) environment variable is not set." },
      { status: 500 }
    );
  }

  const githubToken = process.env.GITHUB_TOKEN;
  const model = process.env.NVIDIA_NIM_MODEL || DEFAULT_NVIDIA_NIM_MODEL;

  try {
    const signals = await collectRepoAnalysisData(owner, repo, githubToken);
    const report = await analyzeWithNvidiaNim(signals, {
      apiKey: nvidiaApiKey,
      model,
    });
    return NextResponse.json(report, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof GitHubApiError) {
      return NextResponse.json({ detail: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "An unexpected error occurred during analysis.";
    return NextResponse.json({ detail: message }, { status: 500 });
  }
}
