import { describe, expect, it, vi } from "vitest";
import {
  extractRepoSignals,
  fetchRepoMetadata,
  GitHubApiError,
  parseGitHubRepoUrl,
  validateOwnerRepo,
} from "../github";

describe("parseGitHubRepoUrl", () => {
  it("parses standard GitHub repository URLs", () => {
    expect(parseGitHubRepoUrl("https://github.com/facebook/react")).toEqual({
      owner: "facebook",
      repo: "react",
    });
  });

  it("handles .git suffixes, trailing slashes, and subpaths", () => {
    expect(parseGitHubRepoUrl("https://github.com/siddhanto658/Git_Mirror.git")).toEqual({
      owner: "siddhanto658",
      repo: "Git_Mirror",
    });
    expect(parseGitHubRepoUrl("github.com/vercel/next.js/tree/canary")).toEqual({
      owner: "vercel",
      repo: "next.js",
    });
  });

  it("rejects non-GitHub hosts or missing repo segments", () => {
    expect(() => parseGitHubRepoUrl("https://gitlab.com/org/repo")).toThrow(/github\.com/i);
    expect(() => parseGitHubRepoUrl("https://github.com/onlyowner")).toThrow(/owner\/repo/i);
    expect(() => parseGitHubRepoUrl("")).toThrow(/required/i);
  });
});

describe("validateOwnerRepo", () => {
  it("accepts valid owner/repo and rejects traversal characters", () => {
    expect(validateOwnerRepo("siddhanto658", "Git_Mirror")).toEqual({
      owner: "siddhanto658",
      repo: "Git_Mirror",
    });
    expect(() => validateOwnerRepo("../etc", "passwd")).toThrow();
    expect(() => validateOwnerRepo("owner", "repo/extra")).toThrow();
  });
});

describe("extractRepoSignals", () => {
  it("detects tests, CI workflows, IaC/Docker, manifests, and README excerpts", () => {
    const signals = extractRepoSignals({
      owner: "acme",
      repo: "service",
      metadata: {
        description: "Demo service",
        language: "TypeScript",
        stars: 42,
        forks: 5,
        open_issues_count: 2,
        license: "MIT",
        topics: ["nextjs", "ai"],
      },
      tree: [
        { path: "src", type: "tree" },
        { path: "src/index.ts", type: "blob" },
        { path: "src/__tests__/index.test.ts", type: "blob" },
        { path: ".github/workflows/ci.yml", type: "blob" },
        { path: "Dockerfile", type: "blob" },
        { path: "package.json", type: "blob" },
      ],
      readmeContent: "# Service\nDetailed documentation here.",
      commits: [{ commit: { message: "feat: add API endpoint\n\ndetails" } }],
    });

    expect(signals.fileCount).toBe(5);
    expect(signals.directoryCount).toBe(1);
    expect(signals.hasTests).toBe(true);
    expect(signals.testFileCount).toBe(1);
    expect(signals.hasCI).toBe(true);
    expect(signals.ciFiles).toEqual([".github/workflows/ci.yml"]);
    expect(signals.hasDockerOrIaC).toBe(true);
    expect(signals.dependencyManifests).toEqual(["package.json"]);
    expect(signals.commitMessages).toEqual(["feat: add API endpoint"]);
    expect(signals.languageStats.ts).toBe(2);
  });
});

describe("fetchRepoMetadata", () => {
  it("works without GITHUB_TOKEN for public repos", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          name: "Git_Mirror",
          full_name: "siddhanto658/Git_Mirror",
          description: "Repo analyzer",
          stargazers_count: 3,
          forks_count: 1,
          open_issues_count: 0,
          html_url: "https://github.com/siddhanto658/Git_Mirror",
          language: "TypeScript",
          default_branch: "master",
        }),
        { status: 200 }
      )
    );

    const details = await fetchRepoMetadata("siddhanto658", "Git_Mirror", undefined, mockFetch as unknown as typeof fetch);
    expect(details.full_name).toBe("siddhanto658/Git_Mirror");
    const callInit = mockFetch.mock.calls[0][1] as { headers: Record<string, string> };
    expect(callInit.headers.Authorization).toBeUndefined();
  });

  it("throws GitHubApiError with helpful message on rate limit", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "API rate limit exceeded" }), {
        status: 403,
        headers: { "x-ratelimit-remaining": "0" },
      })
    );

    await expect(
      fetchRepoMetadata("siddhanto658", "Git_Mirror", undefined, mockFetch as unknown as typeof fetch)
    ).rejects.toBeInstanceOf(GitHubApiError);
  });
});
