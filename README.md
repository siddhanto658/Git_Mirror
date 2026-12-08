# GitGrade (Git_Mirror)

GitGrade analyzes any public GitHub repository by extracting concrete engineering signals (file structure, test suites, CI/CD workflows, dependency manifests, README depth, and commit history) and evaluating them via the **NVIDIA NIM** API (`meta/llama-3.3-70b-instruct` by default).

## Project Links

- **GitHub Repository:** [github.com/siddhanto658/Git_Mirror](https://github.com/siddhanto658/Git_Mirror)
- **Live Demo:** [git-mirror.vercel.app](https://git-mirror.vercel.app/)

---

## How It Works

1. **Fetch Details (`POST /api/fetch-details`):** Validates the GitHub repository URL and retrieves live repository metadata (name, description, stars, forks, primary language).
2. **Collect Engineering Signals:** Inspects the default branch tree, test directories/files, CI workflows (`.github/workflows/*`), Docker/Terraform files, dependency manifests, `README.md` content, and recent commit headlines.
3. **Live AI Grading (`POST /api/analyze`):** Sends the collected repository telemetry to **NVIDIA NIM** (`https://integrate.api.nvidia.com/v1/chat/completions`), validates the structured JSON output, and returns a `0-100` score, rating tier, architectural summary, and a 3-step roadmap tailored to the repository.

---

## Tech Stack

- **Framework:** Next.js 16 (App Router) + React 19
- **Language:** TypeScript (strict mode)
- **AI Inference:** NVIDIA NIM (`meta/llama-3.3-70b-instruct`, configurable via `NVIDIA_NIM_MODEL`)
- **Styling:** Tailwind CSS v4
- **Testing:** Vitest
- **Deployment:** Vercel

---

## Getting Started

### Prerequisites

- Node.js 18+ and npm
- An NVIDIA NIM API key from [build.nvidia.com](https://build.nvidia.com/)

### Installation

```bash
git clone https://github.com/siddhanto658/Git_Mirror.git
cd Git_Mirror
npm install
```

### Environment Variables

Copy `.env.example` to `.env.local`:

```bash
cp .env.example .env.local
```

```env
# Required for live AI analysis
NVIDIA_API_KEY=nvapi-your-nvidia-nim-api-key

# Optional: override model (defaults to meta/llama-3.3-70b-instruct)
NVIDIA_NIM_MODEL=meta/llama-3.3-70b-instruct

# Optional: recommended to raise GitHub API rate limit from 60 to 5,000 req/hr
GITHUB_TOKEN=
```

*(Backwards-compatible alias: `AI_API_KEY` is also accepted if `NVIDIA_API_KEY` is not set.)*

### Run Locally & Test

```bash
npm run dev       # Start dev server on http://localhost:3000
npm test          # Run Vitest unit tests
npm run typecheck # Run TypeScript check
npm run lint      # Run ESLint
npm run build     # Verify production build
```

---

## API Endpoints

- **`POST /api/fetch-details`**
  - Body: `{ "url": "https://github.com/owner/repo" }`
  - Returns repository metadata from GitHub.
- **`POST /api/analyze`**
  - Body: `{ "owner": "owner", "repo": "repo" }`
  - Collects repo signals and returns `{ score, rating, summary, roadmap, provider, model, signals }` from NVIDIA NIM.

---

## Project Structure

```text
Git_Mirror/
├── .github/workflows/ci.yml        # Lint, typecheck, Vitest, and Next.js build CI
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── fetch-details/route.ts
│   │   │   └── analyze/route.ts
│   │   ├── layout.tsx
│   │   └── page.tsx
│   └── lib/
│       ├── github.ts               # URL parser, GitHub API client & signal extractor
│       ├── nimAnalyzer.ts          # NVIDIA NIM prompt builder, client & JSON validator
│       └── __tests__/              # Vitest unit tests
├── .env.example
├── package.json
└── vitest.config.ts
```

---

## Author

Built by **[siddhanto658](https://github.com/siddhanto658)**
