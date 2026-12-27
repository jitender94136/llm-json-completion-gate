# JSONLocal LLM Completion Gate

**[v0.1.0 released](https://github.com/jitender94136/llm-json-completion-gate/releases/tag/v0.1.0).** A zero-dependency GitHub JavaScript Action to check the syntax and reported stop metadata of an extracted model response before CI consumes it.

A model can produce valid JSON even if it stops at its output limit. That should not silently enter a release, data pipeline, or agent handoff. This gate fails closed on a limit, continuation, filtering/refusal, tool workflow, malformed JSON, unsupported metadata, or unconfirmed final candidate. A pass is **not** proof of schema adherence or business completeness.

Try the equivalent interactive synthetic examples before integrating: [one-click valid-at-limit fixture](https://jsonlocal.com/llm-json-completion-checker#example=limit-valid). A scoped optional paid diagnostic is separate; the check itself is free and makes no API requests.

## Try it in a browser first

The same fictional JSON can be held when the provider reports an output limit and pass the narrow check when a final candidate reports a normal stop. There is no model API call. [Try the fixture](https://jsonlocal.com/llm-json-completion-checker#example=limit-valid) and switch to the normal-stop example.

## Use the local Agent Skill

The free [JSONLocal LLM Completion Check Agent Skill](skills/jsonlocal-llm-completion-check/SKILL.md) packages the same v0.1.0 diagnostic core with a bounded stdin-only Node.js CLI. It follows the [Agent Skills specification](https://agentskills.io/specification), requires no model API, dependency installation, or network to run, and does not change the released GitHub Action. Review the skill before enabling it in your agent. From the skill directory, try the fictional example in its instructions; production metadata must come from the actual final response. A pass is not proof of schema or business completeness.

If you already use the [Skills CLI](https://www.skills.sh/docs/cli), discover the skill without installing it or reporting an install event:

```sh
npx skills add jitender94136/llm-json-completion-gate --list --no-telemetry
```

After reviewing the source, opt in to installation using your agent's normal setup and permissions:

```sh
npx skills add jitender94136/llm-json-completion-gate --skill jsonlocal-llm-completion-check --no-telemetry
```

The installer may download its own package and fetch this repository; the bundled checker itself runs locally without installation or network access. The `--no-telemetry` option is optional and respects the installer's documented privacy controls. Do not run either command if the user has not authorized the corresponding network or installation step.

## Run a fictional CI smoke test

[Install from GitHub Marketplace](https://github.com/marketplace/actions/jsonlocal-llm-completion-gate). In a **disposable public test repository**, add the following file at `.github/workflows/completion-smoke.yml`, then manually run it via Actions. It uses standard GitHub-hosted Ubuntu, no secrets, no model credits and one fictional file. It intentionally skips private repositories; check your runner/billing setup before running workflows elsewhere. Nothing is triggered automatically on push.

The example pins the exact v0.1.0 commit. The assertions are adapted from the [successful release CI run](https://github.com/jitender94136/llm-json-completion-gate/actions/runs/51945763137), which exercised the local action at that same commit. The copy-paste remote-action variant below has not separately been executed.

```yaml
name: JSONLocal fictional completion smoke test

on:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  test:
    if: ${{ github.event.repository.private == false }}
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803 # v6
        with:
          persist-credentials: false
      - name: Create fictional response
        run: printf '%s\n' '{"entities":["a","b"]}' > response.json
      - name: Normal stop passes syntax and termination checks
        id: normal
        uses: jitender94136/llm-json-completion-gate@8e161776a1bb048fb1b6eb38106a683f42b38e19
        with:
          payload-path: response.json
          provider: openai
          finish-reason: stop
          final-candidate-confirmed: 'true'
      - name: Same valid JSON at output limit must fail
        id: limited
        continue-on-error: true
        uses: jitender94136/llm-json-completion-gate@8e161776a1bb048fb1b6eb38106a683f42b38e19
        with:
          payload-path: response.json
          provider: openai
          finish-reason: length
          final-candidate-confirmed: 'true'
      - name: Missing finish reason must fail
        id: missing
        continue-on-error: true
        uses: jitender94136/llm-json-completion-gate@8e161776a1bb048fb1b6eb38106a683f42b38e19
        with:
          payload-path: response.json
          provider: openai
          finish-reason: ''
          final-candidate-confirmed: 'true'
      - name: Assert actual action outputs and outcomes
        env:
          NORMAL: ${{ steps.normal.outputs.gate-pass }}
          NORMAL_VERDICT: ${{ steps.normal.outputs.verdict }}
          LIMITED: ${{ steps.limited.outputs.gate-pass }}
          LIMITED_VERDICT: ${{ steps.limited.outputs.verdict }}
          LIMITED_OUTCOME: ${{ steps.limited.outcome }}
          MISSING: ${{ steps.missing.outputs.gate-pass }}
          MISSING_VERDICT: ${{ steps.missing.outputs.verdict }}
          MISSING_OUTCOME: ${{ steps.missing.outcome }}
        run: |
          test "$NORMAL" = true
          test "$NORMAL_VERDICT" = VALID_JSON_STOP_REPORTED
          test "$LIMITED" = false
          test "$LIMITED_VERDICT" = LIMIT_REPORTED
          test "$LIMITED_OUTCOME" = failure
          test "$MISSING" = false
          test "$MISSING_VERDICT" = COMPLETION_UNKNOWN
          test "$MISSING_OUTCOME" = failure
```

A successful smoke-test job means the normal-stop fictional fixture passed, and the output-limit and missing-metadata fixtures were correctly rejected (even though all have the same valid JSON). It does not mean the JSON satisfies a business contract.

## Integrate with an existing workflow

Once your response-capture step writes a **sanitized extracted JSON value** to a workspace file, add the pinned action step. Replace the two expression names below with outputs from your own capture step; they are not supplied by this action.

```yaml
- name: Check extracted response
  id: completion
  uses: jitender94136/llm-json-completion-gate@8e161776a1bb048fb1b6eb38106a683f42b38e19 # v0.1.0
  with:
    payload-path: response.json
    provider: openai
    finish-reason: ${{ steps.capture.outputs['finish-reason'] }}
    final-candidate-confirmed: ${{ steps.capture.outputs['final-candidate-confirmed'] }}
```

Both metadata fields must come from the **same final provider candidate**. Independently verify there is no refusal, tool/continuation request or incomplete candidate. Do not guess a stop reason from parse success or hard-code the fixture’s metadata in a production workflow. The action fails the step by default for held/rejected content. Only use the approved output after the gate passes **and** your own schema, business and human-review checks pass.

## Inputs and outputs

| Input | Description |
|--|--|
| `payload-path` | Relative regular file under `GITHUB_WORKSPACE`, UTF-8, at most 1 MiB / 1 million characters. No raw envelope, absolute paths, traversal or out-of-workspace links. |
| `provider` | `openai` Chat Completions, `claude` Messages, or `gemini` generateContent. |
| `finish-reason` | Provider's exact final reason, e.g. `stop`, `max_tokens`, `CONTINUATION`. Unknown or missing reasons are held. |
| `final-candidate-confirmed` | Explicit lowercase `true` only if the caller independently verifies final candidate and separate refusal/tool/continuation indicators. Defaults false. Never infer from valid JSON. |

Outputs are `verdict`, `syntax`, and `gate-pass` (strings). Exit 0 only for VALID_JSON_STOP_REPORTED; 1 for a held/rejected response or unreadable input; 2 if output cannot be written. Failures use fixed diagnostic categories, no response text, raw paths or untrusted reason strings. If you deliberately use `continue-on-error`, check `gate-pass` before proceeding.

## Privacy and limits
The Action reads only the explicitly selected workspace file (up to the stated bound), writes fixed results to the runner-provided GitHub output file, and has no network calls, dependency install, shell invocation, model credentials, or telemetry. The workflow and runner may have their own logging or other steps; do not put secrets in workflow inputs or artifacts. Use sanitized fixtures. This is a workflow-level diagnostic, not a security boundary against other code running on the same runner. It checks JSON syntax including scalar values, not duplicate keys, data values, precision, schema, or semantic completeness. It does not assemble streams, extract provider envelopes, handle tool argument semantics or support OpenAI Responses API.

Relevant provider docs: [OpenAI Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create), [Claude stop reasons](https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons), [Gemini finish reasons](https://ai.google.dev/api/generate-content#FinishReason).

## Test locally

```sh
node --test test.cjs
```

The action uses Node 24. The 36 integration tests passed locally and the [release CI run](https://github.com/jitender94136/llm-json-completion-gate/actions/runs/51945763137) passed the actual action integration assertions. The action is available under the MIT license. Pin to the verified v0.1.0 commit SHA shown above. The release tag is unchanged.

## Agent plugin packages (self-hosted)

The same [Agent Skill](skills/jsonlocal-llm-completion-check/SKILL.md) is bundled by the portable, Claude Code and Antigravity plugin manifests. No duplicate skill implementation, hooks, MCP servers or onboarding commands are added. Node.js 24 is required for the local checker; the skill does not make model calls or send payloads to JSONLocal.

### Codex local marketplace

After reviewing a local checkout of this repository, use the Codex CLI:

```sh
codex plugin marketplace add /absolute/path/to/llm-json-completion-gate
codex plugin list --available --marketplace jsonlocal-tools
codex plugin add jsonlocal-llm-completion@jsonlocal-tools
codex plugin list --marketplace jsonlocal-tools
```

These commands were exercised with Codex CLI 0.172.0-alpha.2 in an isolated local configuration: the plugin installed and enabled successfully, all four installed skill files matched the source, and synthetic normal-stop, length-limit and missing-metadata cases produced the expected results. No authenticated model invocation or public directory listing was tested. See [Codex plugin packaging](https://developers.openai.com/plugins/build/plugins) for marketplace requirements and other supported clients.

### Google Antigravity local plugin

After reviewing a local checkout of this repository, use the Antigravity CLI:

```sh
agy plugin validate /absolute/path/to/llm-json-completion-gate
agy plugin install /absolute/path/to/llm-json-completion-gate
agy plugin list
```

The real Antigravity CLI 1.6.4 validated the multi-provider repository (only the expected shadowed portable manifest warning) and strictly validated a standalone package without findings. In a separate temporary local configuration, the standalone plugin installed and enabled one exact skill; synthetic Gemini STOP and MAX_TOKENS cases passed and held as expected. See [Antigravity plugin docs](https://antigravity.google/docs/build-plugins/). No authenticated model invocation or marketplace listing was tested.

### Claude Code and portable package

The root `plugin.json` is the portable skill-only package. The `.claude-plugin/` marketplace shares the existing `skills/` folder. Follow [Claude Code marketplace docs](https://code.claude.com/docs/en/plugins/create-marketplace) or [Claude custom skill ZIP docs](https://support.claude.com/en/articles/12512198-how-to-create-custom-skills) for local import. The Claude package structure, exact skill bytes and bundled CLI behavior were checked; native Claude import has not been verified. No official marketplace listing or partner status is claimed.

The existing Action release tag and its pinned commit are unchanged. These package wrappers do not modify the Action or the skill scripts.
