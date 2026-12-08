"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";

interface RepoDetails {
  name: string;
  full_name: string;
  description: string | null;
  stars: number;
  forks: number;
  html_url: string;
  language?: string | null;
}

interface AnalysisReport {
  score: number;
  rating: string;
  summary: string;
  roadmap: { title: string; explanation: string }[];
  provider?: string;
  model?: string;
  signals?: {
    fileCount: number;
    commitCount: number;
    hasReadme: boolean;
    hasTests: boolean;
    testFileCount: number;
    hasCI: boolean;
    hasDockerOrIaC: boolean;
  };
}

type AppState = "initial" | "fetching" | "confirming" | "grading" | "results";

export default function Home() {
  const [githubUrl, setGithubUrl] = useState("");
  const [appState, setAppState] = useState<AppState>("initial");
  const [error, setError] = useState<string | null>(null);
  const [repoDetails, setRepoDetails] = useState<RepoDetails | null>(null);
  const [analysisReport, setAnalysisReport] = useState<AnalysisReport | null>(null);

  const handleFetch = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!githubUrl || !githubUrl.includes("github.com")) {
      setError("Please enter a valid GitHub repository URL.");
      return;
    }

    setAppState("fetching");
    setError(null);

    try {
      const response = await fetch("/api/fetch-details", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ url: githubUrl }),
      });

      if (!response.ok) {
        const errorData = (await response.json()) as { detail?: string };
        throw new Error(errorData.detail || "Failed to fetch repository details.");
      }

      const data = (await response.json()) as RepoDetails;
      setRepoDetails(data);
      setAppState("confirming");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred during fetch.");
      setAppState("initial");
    }
  };

  const handleGrade = async () => {
    if (!repoDetails) return;

    setAppState("grading");
    setError(null);
    setAnalysisReport(null);

    try {
      const [owner, repo] = repoDetails.full_name.split("/");

      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ owner, repo }),
      });

      if (!response.ok) {
        const errorData = (await response.json()) as { detail?: string };
        throw new Error(errorData.detail || "Failed to analyze repository.");
      }

      const data = (await response.json()) as AnalysisReport;
      setAnalysisReport(data);
      setAppState("results");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "An unexpected error occurred during analysis.");
      setAppState("confirming");
    }
  };

  const handleReset = () => {
    setGithubUrl("");
    setAppState("initial");
    setError(null);
    setRepoDetails(null);
    setAnalysisReport(null);
  };

  const renderContent = () => {
    switch (appState) {
      case "initial":
      case "fetching":
        return (
          <form onSubmit={handleFetch} className="w-full flex flex-col items-center gap-4 mt-6">
            <input
              type="text"
              className="w-full p-4 rounded-lg bg-gray-700 border border-gray-600 text-white placeholder-gray-400 focus:ring-2 focus:ring-teal-500 focus:border-transparent text-lg"
              placeholder="e.g., https://github.com/facebook/react"
              value={githubUrl}
              onChange={(e) => {
                setGithubUrl(e.target.value);
                setError(null);
              }}
              disabled={appState === "fetching"}
            />
            {error && <p className="text-red-400 text-sm">{error}</p>}
            <button
              type="submit"
              className="w-full md:w-auto px-8 py-3 rounded-lg bg-teal-500 text-gray-900 font-bold text-lg hover:bg-teal-400 transition-colors duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              disabled={appState === "fetching" || !githubUrl}
            >
              {appState === "fetching" ? "Fetching..." : "Fetch Repository"}
            </button>
          </form>
        );

      case "confirming":
        if (!repoDetails) return null;

        return (
          <div className="w-full flex flex-col items-center gap-4 mt-6">
            <div className="bg-gray-700 p-6 rounded-lg w-full shadow-md">
              <h2 className="text-2xl font-bold text-teal-400">
                <Link href={repoDetails.html_url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  {repoDetails.full_name}
                </Link>
              </h2>
              {repoDetails.description && <p className="text-gray-300 mt-2">{repoDetails.description}</p>}
              <div className="flex flex-wrap items-center gap-4 text-gray-400 text-sm mt-4">
                <span>Stars: {repoDetails.stars.toLocaleString()}</span>
                <span>Forks: {repoDetails.forks.toLocaleString()}</span>
                {repoDetails.language && <span>Language: {repoDetails.language}</span>}
              </div>
            </div>
            {error && <p className="text-red-400 text-sm mt-4">{error}</p>}
            <div className="flex flex-col md:flex-row gap-4 w-full justify-center mt-4">
              <button
                onClick={handleGrade}
                className="flex-1 px-8 py-3 rounded-lg bg-teal-500 text-gray-900 font-bold text-lg hover:bg-teal-400 transition-colors duration-200"
              >
                Grade with NVIDIA NIM
              </button>
              <button
                onClick={handleReset}
                className="flex-1 px-8 py-3 rounded-lg border border-gray-600 text-gray-300 font-bold text-lg hover:bg-gray-700 transition-colors duration-200"
              >
                Try a Different URL
              </button>
            </div>
          </div>
        );

      case "grading":
        return (
          <div className="w-full flex flex-col items-center gap-6 mt-6">
            <div className="h-10 w-10 rounded-full border-4 border-gray-600 border-t-teal-400 animate-spin" />
            <p className="text-xl text-gray-300 text-center">
              Inspecting repository signals and running NVIDIA NIM analysis...
            </p>
          </div>
        );

      case "results":
        if (!repoDetails || !analysisReport) return null;

        return (
          <div className="w-full flex flex-col gap-6 mt-6">
            <div className="bg-gray-700 p-6 rounded-lg w-full shadow-md text-center">
              <h2 className="text-2xl font-bold text-teal-400">
                <Link href={repoDetails.html_url} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  {repoDetails.full_name}
                </Link>
              </h2>
              {repoDetails.description && <p className="text-gray-300 mt-2">{repoDetails.description}</p>}
              {analysisReport.model && (
                <p className="text-xs text-gray-400 mt-3">
                  Evaluated via {analysisReport.provider ?? "NVIDIA NIM"} ({analysisReport.model})
                </p>
              )}
              {error && <p className="text-red-400 text-sm mt-4">{error}</p>}
            </div>

            <div className="bg-gray-700 p-6 rounded-lg shadow-md flex flex-col items-center justify-center gap-2">
              <h3 className="text-3xl font-bold text-teal-400">Score: {analysisReport.score}/100</h3>
              <p className="text-xl text-gray-300">Rating: {analysisReport.rating}</p>
            </div>

            {analysisReport.signals && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="bg-gray-700 p-3 rounded-lg">
                  <div className="text-xs text-gray-400 uppercase">Files</div>
                  <div className="text-lg font-bold text-white">{analysisReport.signals.fileCount}</div>
                </div>
                <div className="bg-gray-700 p-3 rounded-lg">
                  <div className="text-xs text-gray-400 uppercase">Commits</div>
                  <div className="text-lg font-bold text-white">{analysisReport.signals.commitCount}</div>
                </div>
                <div className="bg-gray-700 p-3 rounded-lg">
                  <div className="text-xs text-gray-400 uppercase">Tests</div>
                  <div className="text-lg font-bold text-white">
                    {analysisReport.signals.hasTests ? `${analysisReport.signals.testFileCount} files` : "None"}
                  </div>
                </div>
                <div className="bg-gray-700 p-3 rounded-lg">
                  <div className="text-xs text-gray-400 uppercase">CI/CD</div>
                  <div className="text-lg font-bold text-white">
                    {analysisReport.signals.hasCI ? "Configured" : "None"}
                  </div>
                </div>
              </div>
            )}

            <div className="bg-gray-700 p-6 rounded-lg shadow-md">
              <h3 className="text-2xl font-bold text-teal-400 mb-3">Summary</h3>
              <p className="text-gray-300 leading-relaxed">{analysisReport.summary}</p>
            </div>

            <div className="bg-gray-700 p-6 rounded-lg shadow-md">
              <h3 className="text-2xl font-bold text-teal-400 mb-3">Personalized Roadmap</h3>
              <ul className="list-disc pl-5 text-gray-300 space-y-3">
                {analysisReport.roadmap.map((item, index) => (
                  <li key={index}>
                    <p className="font-semibold text-white">{item.title}</p>
                    <p className="text-sm text-gray-300">{item.explanation}</p>
                  </li>
                ))}
              </ul>
            </div>

            <button
              onClick={handleReset}
              className="px-8 py-3 rounded-lg border border-gray-600 text-gray-300 font-bold text-lg hover:bg-gray-700 transition-colors duration-200"
            >
              Analyze Another Repository
            </button>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center p-6 bg-gradient-to-br from-gray-900 to-black text-white">
      <main className="flex w-full max-w-2xl flex-col items-center justify-center gap-8 rounded-lg bg-gray-800 p-8 shadow-lg">
        <h1 className="text-5xl font-extrabold text-teal-400 mb-2">GitGrade</h1>
        <p className="text-xl text-gray-300 text-center max-w-md">
          Live NVIDIA NIM repository grading from real GitHub architecture, test, CI, and commit signals.
        </p>
        {renderContent()}
      </main>
    </div>
  );
}
