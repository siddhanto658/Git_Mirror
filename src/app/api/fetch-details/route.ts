import { NextResponse } from "next/server";
import { fetchRepoMetadata, GitHubApiError, parseGitHubRepoUrl } from "@/lib/github";

interface GitHubUrlPayload {
  url?: string;
}

export async function POST(request: Request) {
  let body: GitHubUrlPayload;
  try {
    body = (await request.json()) as GitHubUrlPayload;
  } catch {
    return NextResponse.json({ detail: "Invalid JSON request body." }, { status: 400 });
  }

  let owner: string;
  let repo: string;
  try {
    ({ owner, repo } = parseGitHubRepoUrl(body.url ?? ""));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Invalid GitHub URL format.";
    return NextResponse.json({ detail: message }, { status: 400 });
  }

  const githubToken = process.env.GITHUB_TOKEN;

  try {
    const repoDetails = await fetchRepoMetadata(owner, repo, githubToken);
    return NextResponse.json(repoDetails, { status: 200 });
  } catch (err: unknown) {
    if (err instanceof GitHubApiError) {
      return NextResponse.json({ detail: err.message }, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "Network error while connecting to GitHub.";
    return NextResponse.json({ detail: message }, { status: 500 });
  }
}
