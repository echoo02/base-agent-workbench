# Base GitHub Contributor Agent

A guarded GitHub Actions agent that turns an issue explicitly labeled **agent-ready** into a focused, reviewable pull request for this repository.

The agent reads repository contribution context and official Base guidance from [base.org/AGENTS.md](https://www.base.org/AGENTS.md) and [Base AI-agent resources](https://docs.base.org/get-started/resources-for-ai-agents.md). It asks an OpenAI model to draft one dependency-free Node.js example, validates generated paths, and opens a pull request.

## What it does

1. Waits for an issue to receive the agent-ready label, or for a manual workflow dispatch with an issue number.
2. Reads the issue and selected repository documentation.
3. Loads current Base agent guidance from first-party Base sources.
4. Requests one focused example with an implementation, README, and offline tests.
5. Restricts generated files to a new examples/<slug>/ directory.
6. Updates the examples index, commits a new branch, and opens a pull request that closes the source issue.
7. Runs tests in the separate pull-request workflow, without exposing generation secrets to generated code.

## Required repository configuration

Add these Actions secrets:

- OPENAI_API_KEY: an API key authorized to call the OpenAI Responses API.

Add this Actions variable:

- OPENAI_MODEL: a model ID available to your API account.

The workflow uses the built-in GITHUB_TOKEN. Its permissions are limited to reading issues and creating branches and pull requests in this repository. If repository settings prevent GitHub Actions from creating pull requests, enable **Settings → Actions → General → Allow GitHub Actions to create and approve pull requests**.

## Run it

1. Create a GitHub issue describing a small, testable improvement to Base Agent Workbench.
2. Add the agent-ready label to the issue.
3. The workflow starts automatically and opens a pull request if it can produce a safe implementation.
4. Review the diff and wait for pull-request checks before merging.

You can also run **Actions → Base GitHub Contributor Agent → Run workflow** and provide an open issue number.

## Safety boundaries

- Restricted to echoo02/base-agent-workbench.
- Only creates files in a new examples/<slug>/ directory; it cannot overwrite existing examples or workflow files.
- Generated examples must include README.md, index.mjs, and index.test.mjs.
- Generated code is not executed in the job that has access to OPENAI_API_KEY or the write-enabled GitHub token. Pull-request tests run separately with read-only repository permissions and no generation secrets.
- Does not merge pull requests, approve its own changes, access wallet credentials, sign transactions, or broadcast onchain transactions.
- The model's output is untrusted until reviewed and merged by a maintainer.

## Local validation

Run the agent's own validation tests with:

    node --test examples/base-github-contributor-agent/index.test.mjs

The agent itself runs in GitHub Actions and requires the repository secrets and variable listed above.
