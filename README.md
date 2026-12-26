# JSONLocal LLM Completion Gate

**v0.1.0 release candidate.** A zero-dependency GitHub JavaScript Action to check the syntax and reported stop metadata of an extracted model response before CI consumes it.

A model can produce valid JSON even if it stops at its output limit. That should not silently enter a release, data pipeline, or agent handoff. This gate fails closed on a limit, continuation, filtering/refusal, tool workflow, malformed JSON, unsupported metadata, or unconfirmed final candidate. A pass is **not** proof of schema adherence or business completeness.

Try the equivalent interactive synthetic examples before integrating: [JSONLocal LLM JSON Completion Checker](https://jsonlocal.com/llm-json-completion-checker). A scoped optional paid diagnostic is separate; the check itself is free and makes no API requests.

## Example after installation

The following example assumes this action is present in your checkout at `.github/actions/llm-completion-gate` and you have already captured a sanitized output file. The caller must obtain metadata from the same **final** provider candidate, not guess it.

```yaml
- name: Check extracted model output
  id: completion
  uses: ./.github/actions/llm-completion-gate
  with:
    payload-path: fixtures/response.json
    provider: openai
    finish-reason: stop
    final-candidate-confirmed: 'true'
# For actual automated use, source both metadata fields from
# the response-capture step, never hard-code the expected reason.
```

This synthetic example uses a file containing `{"entities":["a","b"]}`. Change only the provided reason from `stop` to `length` and the step fails even though the file is still valid JSON.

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

The action uses Node 24. The 36 integration tests passed locally; the release must also pass the GitHub-hosted CI test. The action is available under the MIT license. For a released version, pin the action to the verified commit SHA in your workflow. Once the v0.1.0 tag exists, use `jitender94136/llm-json-completion-gate@v0.1.0` instead of the local action path.
