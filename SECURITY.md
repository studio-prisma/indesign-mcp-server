# Security Policy

## Supported Versions

Only the latest minor release receives security fixes. Older tags are archived, not maintained.

| Version | Supported |
|---|---|
| `4.0.x` | yes |
| everything older | no |

## Reporting a Vulnerability

Use **[GitHub Security Advisories](https://github.com/studio-prisma/indesign-mcp-server/security/advisories/new)** — private by default. Do not open a public issue for a suspected vulnerability.

Include:

- affected version and host platform version
- what an attacker gains, not only what misbehaves
- reproduction steps, ideally against a clean install

Expected response: an acknowledgement within 7 days, an assessment within 30. This is a spare-time project, not a vendor with an on-call rotation — that is the honest number, not a target.

## In Scope

- A tool argument that reaches the ExtendScript source as code rather than as
  data. Escaping is the property this project exists to provide; a payload
  that leaves its string literal is a real finding.
- A file operation that escapes `INDESIGN_ALLOWED_DIRS`, including through
  symlinks, UNC paths, alternate data streams, URI escapes or path
  normalisation, or that reaches a refused folder (credentials, autostart,
  script folders) or writes an extension the tool does not take.
- A file operation that succeeds while `INDESIGN_ALLOWED_DIRS` is unset.
- A `set_properties` path that writes a file, folder, path or script
  property, or an application setting other than the find/change preferences.
- Reaching `execute_indesign_code` without `INDESIGN_ALLOW_ARBITRARY_CODE`
  being set.
- A destructive tool that runs without a yes from the user: when the client
  supports form elicitation, or when it does not and
  `INDESIGN_ALLOW_UNCONFIRMED` is not `1`. Tool arguments that forge the
  text of the confirmation dialog count as well.
- A temp file that is readable or writable by another local user, or that
  survives process exit with document content in it.
- Command injection into the PowerShell or osascript runner, including
  through the undo label the driver passes to `DoScript`.
- A property path, enum reference or method name that leaves its allow-list in
  `set_properties` or `call_method`. Those tools pass data, never statements;
  anything that turns one into a statement is the same finding as an escaped
  string literal.

A proof of concept is expected: the generated script text is enough, runtime
execution is not required.

## Out of Scope

- **The capabilities of the tools themselves.** Anything reachable through
  this server can create, open, export and delete documents. That is what the
  server is for. Restricting it is the operator's job, through
  `INDESIGN_ALLOWED_DIRS` and by not running the server unattended.
- **`execute_indesign_code` with `INDESIGN_ALLOW_ARBITRARY_CODE` set.** That
  switch exists to run arbitrary ExtendScript. It bypasses every check here by
  design, which is why it is off unless explicitly enabled.
- **Missing questions with `INDESIGN_ALLOW_UNCONFIRMED=1`** on a client
  without elicitation. The operator chose to rely on the approval prompt of
  the client. The same goes for a client that answers dialogs on its own.
- **Tools acting on `app.activeDocument`.** There is no document selection;
  a call can hit whichever document is in front. Documented, not a finding.
- Anything requiring an already-compromised account, or InDesign itself being
  compromised.
- Vulnerabilities in Adobe InDesign or in ExtendScript - report those to Adobe.
- Scanner output without a working proof of concept.

## Handling of Secrets

No credentials belong in this repository — not in tests, not commented out, not in fixtures. A secret that reached a commit is rotated first and removed second. The history stays readable either way.

## Disclosure

Coordinated. A fix ships first, the advisory follows once a patched release is available. Reporters are credited unless they ask not to be.
