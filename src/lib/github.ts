export interface ParsedGitHubRepo {
  owner: string;
  repo: string;
}

export interface RepoDetails {
  name: string;
  full_name: string;
  description: string | null;
  stars: number;
  forks: number;
  html_url: string;
  language: string | null;
  default_branch: string;
}

export interface GitHubTreeItem {
  path: string;
  mode?: string;
  type: "blob" | "tree";
  sha?: string;
  size?: number;
}

export interface GitHubCommit {
  sha?: string;
  commit: {
    message: string;
    author?: { name: string; email: string; date: string };
  };
}

export interface RepoSignals {
  owner: string;
  repo: string;
  description: string | null;
  primaryLanguage: string | null;
  stars: number;
  forks: number;
  openIssues: number;
  license: string | null;
  topics: string[];
  fileCount: number;
  directoryCount: number;
  hasReadme: boolean;
  readmeLength: number;
  readmeExcerpt: string;
  hasTests: boolean;
  testFileCount: number;
  hasCI: boolean;
  ciFiles: string[];
  hasDockerOrIaC: boolean;
  dependencyManifests: string[];
  commitCount: number;
  commitMessages: string[];
  languageStats: Record<string, number>;
  samplePaths: string[];
}

const VALID_SEGMENT_RE = /^[A-Za-z0-9_.-]+$/;

export function parseGitHubRepoUrl(input: string): ParsedGitHubRepo {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error("GitHub repository URL is required.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error("Invalid GitHub URL format.");
  }

  const host = parsed.hostname.toLowerCase();
  if (host !== "github.com" && host !== "www.github.com") {
    throw new Error("URL must point to github.com.");
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length < 2) {
    throw new Error("Invalid GitHub URL format (owner/repo missing).");
  }

  const owner = segments[0];
  const repo = segments[1].replace(/\.git$/i, "");

  if (!VALID_SEGMENT_RE.test(owner) || !VALID_SEGMENT_RE.test(repo)) {
    throw new Error("Invalid GitHub owner or repository name.");
  }

  return { owner, repo };
}

export function validateOwnerRepo(owner: string, repo: string): ParsedGitHubRepo {
  const cleanOwner = owner.trim();
  const cleanRepo = repo.trim().replace(/\.git$/i, "");

  if (!cleanOwner || !cleanRepo || !VALID_SEGMENT_RE.test(cleanOwner) || !VALID_SEGMENT_RE.test(cleanRepo)) {
    throw new Error("Valid owner and repository name are required.");
  }

  return { owner: cleanOwner, repo: cleanRepo };
}

export class GitHubApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "GitHubApiError";
    this.status = status;
  }
}

function buildGitHubHeaders(githubToken?: string, accept = "application/vnd.github.v3+json"): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    "User-Agent": "GitGrade-Repo-Analyzer",
  };
  if (githubToken?.trim()) {
    headers.Authorization = `Bearer ${githubToken.trim()}`;
  }
  return headers;
}

export async function callGitHubApi<T>(
  path: string,
  githubToken?: string,
  fetchImpl: typeof fetch = fetch
): Promise<T> {
  const response = await fetchImpl(`https://api.github.com/repos/${path}`, {
    headers: buildGitHubHeaders(githubToken),
  });

  if (!response.ok) {
    if (response.status === 404) {
      throw new GitHubApiError("Repository or resource not found on GitHub.", 404);
    }
    if (response.status === 401) {
      throw new GitHubApiError("GitHub token is invalid or unauthorized.", 401);
    }
    if (response.status === 403) {
      const remaining = response.headers.get("x-ratelimit-remaining");
      if (remaining === "0") {
        throw new GitHubApiError(
          "GitHub API rate limit exceeded. Configure GITHUB_TOKEN to increase quota.",
          403
        );
      }
    }
    const errorData = (await response.json().catch(() => ({ message: "Unknown GitHub API error" }))) as {
      message?: string;
    };
    throw new GitHubApiError(
      `GitHub API error (${response.status}): ${errorData.message || "Unknown error"}`,
      response.status
    );
  }

  return response.json() as Promise<T>;
}

interface RawGitHubRepoResponse {
  name: string;
  full_name: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  html_url: string;
  language: string | null;
  default_branch: string;
  topics?: string[];
  license?: { spdx_id?: string; name?: string } | null;
}

export async function fetchRepoMetadata(
  owner: string,
  repo: string,
  githubToken?: string,
  fetchImpl: typeof fetch = fetch
): Promise<RepoDetails & { open_issues_count: number; topics: string[]; license: string | null }> {
  const data = await callGitHubApi<RawGitHubRepoResponse>(`${owner}/${repo}`, githubToken, fetchImpl);
  return {
    name: data.name,
    full_name: data.full_name,
    description: data.description,
    stars: data.stargazers_count,
    forks: data.forks_count,
    html_url: data.html_url,
    language: data.language,
    default_branch: data.default_branch,
    open_issues_count: data.open_issues_count ?? 0,
    topics: data.topics ?? [],
    license: data.license?.spdx_id || data.license?.name || null,
  };
}

export async function fetchFileContent(
  owner: string,
  repo: string,
  path: string,
  githubToken?: string,
  fetchImpl: typeof fetch = fetch
): Promise<string | null> {
  try {
    const response = await fetchImpl(`https://api.github.com/repos/${owner}/${repo}/contents/${path}`, {
      headers: buildGitHubHeaders(githubToken, "application/vnd.github.v3.raw"),
    });
    if (!response.ok) return null;
    return response.text();
  } catch {
    return null;
  }
}

const TEST_PATH_RE = /(^|\/)(__tests__|tests?|spec)\/|(\.test\.|\.spec\.|_test\.(go|py)|test_[^/]+\.py$)/i;
const CI_PATH_RE = /^\.github\/workflows\/.+\.(yml|yaml)$|^\.gitlab-ci\.yml$|^Jenkinsfile$/i;
const IAC_DOCKER_RE = /(^|\/)(Dockerfile|docker-compose\.ya?ml)$|\.tf$/i;
const MANIFEST_NAMES = new Set([
  "package.json",
  "requirements.txt",
  "pyproject.toml",
  "setup.py",
  "go.mod",
  "cargo.toml",
  "pom.xml",
  "build.gradle",
  "gemfile",
  "composer.json",
]);

export function extractRepoSignals(params: {
  owner: string;
  repo: string;
  metadata: {
    description: string | null;
    language: string | null;
    stars: number;
    forks: number;
    open_issues_count: number;
    license: string | null;
    topics: string[];
  };
  tree: GitHubTreeItem[];
  readmeContent: string | null;
  commits: GitHubCommit[];
}): RepoSignals {
  const { owner, repo, metadata, tree, readmeContent, commits } = params;
  const blobs = tree.filter((item) => item.type === "blob");
  const directories = tree.filter((item) => item.type === "tree");

  const languageStats: Record<string, number> = {};
  const ciFiles: string[] = [];
  const dependencyManifests: string[] = [];
  let testFileCount = 0;
  let hasDockerOrIaC = false;

  for (const file of blobs) {
    const baseName = file.path.split("/").pop()?.toLowerCase() ?? "";
    const parts = baseName.split(".");
    if (parts.length > 1) {
      const ext = parts[parts.length - 1];
      languageStats[ext] = (languageStats[ext] || 0) + 1;
    }

    if (TEST_PATH_RE.test(file.path)) {
      testFileCount += 1;
    }
    if (CI_PATH_RE.test(file.path)) {
      ciFiles.push(file.path);
    }
    if (IAC_DOCKER_RE.test(file.path)) {
      hasDockerOrIaC = true;
    }
    if (MANIFEST_NAMES.has(baseName)) {
      dependencyManifests.push(file.path);
    }
  }

  const trimmedReadme = readmeContent?.trim() ?? "";

  return {
    owner,
    repo,
    description: metadata.description,
    primaryLanguage: metadata.language,
    stars: metadata.stars,
    forks: metadata.forks,
    openIssues: metadata.open_issues_count,
    license: metadata.license,
    topics: metadata.topics,
    fileCount: blobs.length,
    directoryCount: directories.length,
    hasReadme: trimmedReadme.length > 0,
    readmeLength: trimmedReadme.length,
    readmeExcerpt: trimmedReadme.slice(0, 2000),
    hasTests: testFileCount > 0,
    testFileCount,
    hasCI: ciFiles.length > 0,
    ciFiles: ciFiles.slice(0, 10),
    hasDockerOrIaC,
    dependencyManifests: dependencyManifests.slice(0, 10),
    commitCount: commits.length,
    commitMessages: commits
      .slice(0, 20)
      .map((c) => c.commit.message.split("\n")[0].trim())
      .filter(Boolean),
    languageStats,
    samplePaths: blobs.slice(0, 50).map((f) => f.path),
  };
}

export async function collectRepoAnalysisData(
  owner: string,
  repo: string,
  githubToken?: string,
  fetchImpl: typeof fetch = fetch
): Promise<RepoSignals> {
  const metadata = await fetchRepoMetadata(owner, repo, githubToken, fetchImpl);

  const [treeResult, readmeContent, commits] = await Promise.all([
    callGitHubApi<{ tree: GitHubTreeItem[] }>(
      `${owner}/${repo}/git/trees/${encodeURIComponent(metadata.default_branch)}?recursive=1`,
      githubToken,
      fetchImpl
    ).catch(() => ({ tree: [] as GitHubTreeItem[] })),
    fetchFileContent(owner, repo, "README.md", githubToken, fetchImpl),
    callGitHubApi<GitHubCommit[]>(`${owner}/${repo}/commits?per_page=100`, githubToken, fetchImpl).catch(
      () => [] as GitHubCommit[]
    ),
  ]);

  return extractRepoSignals({
    owner,
    repo,
    metadata,
    tree: treeResult.tree ?? [],
    readmeContent,
    commits,
  });
}
