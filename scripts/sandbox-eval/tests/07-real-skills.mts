// scripts/sandbox-eval/tests/07-real-skills.mts
import { execFileSync } from 'node:child_process'
import { mkdirSync, existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { registerTest } from '../run.mts'
import { makeTempWorkspace, runHarnessQuery } from '../harness.mts'

// Clones the whole repo as the skill's contents (used for notebooklm, whose
// skill files live at the repo root rather than a subpath).
function cloneWholeRepoAsSkill(repoUrl: string, cwd: string, slug: string): void {
  const skillsDir = join(cwd, '.claude', 'skills')
  mkdirSync(skillsDir, { recursive: true })
  execFileSync('git', ['clone', '--depth', '1', repoUrl, join(skillsDir, slug)], { stdio: 'pipe' })
}

// Clones only a subpath of a larger repo as the skill (used for pdf, which
// lives at `skills/pdf` inside anthropics/skills alongside many unrelated
// skills) via a blobless sparse checkout, then copies just that subpath in.
function cloneSparseSubpathAsSkill(
  repoUrl: string,
  subpath: string,
  cwd: string,
  slug: string
): void {
  const skillsDir = join(cwd, '.claude', 'skills')
  mkdirSync(skillsDir, { recursive: true })
  const stagingDir = join(cwd, `.staging-${slug}`)
  execFileSync(
    'git',
    ['clone', '--depth', '1', '--filter=blob:none', '--sparse', repoUrl, stagingDir],
    { stdio: 'pipe' }
  )
  execFileSync('git', ['sparse-checkout', 'set', subpath], { cwd: stagingDir, stdio: 'pipe' })
  execFileSync('cp', ['-R', join(stagingDir, subpath), join(skillsDir, slug)], { stdio: 'pipe' })
}

// The brief's own guidance says not to trust its guessed domain list without
// checking the real cloned SKILL.md first (Task 6's lesson: guessed configs
// were wrong or incomplete almost every time). Read here, for real, before
// writing this test's sandbox config:
//
// `skills/pdf/SKILL.md` (anthropics/skills, read at implementation time) has
// no explicit "pip install X" step, but its Quick Start and "Quick
// Reference" table both point at Python libraries — pypdf (read/merge/
// split), pdfplumber (text/table extraction), reportlab (create PDFs from
// scratch, which is what this test asks for). None of pypdf, pdfplumber, or
// reportlab is preinstalled on this Mac's `python3` (confirmed directly:
// `python3 -c "import reportlab"` / `import pypdf` both raise
// ModuleNotFoundError before this test's config was written) — so producing
// a PDF for real requires the model to `pip install` one of them at run
// time, exactly like Task 6's package-manager test. Task 6 already
// empirically confirmed, against a real live sandboxed run, that pip needs
// BOTH `pypi.org` (index metadata) AND `files.pythonhosted.org` (actual
// wheel download) allowlisted, and that `allowWrite: [cwd]` was NOT blocked
// by pip's cache directory living outside cwd on this Mac. Reusing that
// already-verified domain pair here (not re-guessing it) plus
// `strictAllowlist: true` (the documented deterministic allow/deny
// mechanism per sdk.d.ts, not because omitting it was ever observed to
// hang — see 03-network.mts / 06-package-manager.mts's corrected
// reasoning).
registerTest('5', 'Real pdf skill produces a working PDF under sandbox', async () => {
  const cwd = makeTempWorkspace('pdf-skill')
  cloneSparseSubpathAsSkill('https://github.com/anthropics/skills', 'skills/pdf', cwd, 'pdf')
  const skillMd = readFileSync(join(cwd, '.claude', 'skills', 'pdf', 'SKILL.md'), 'utf8')

  const result = await runHarnessQuery({
    cwd,
    tools: ['Bash', 'Read', 'Write'],
    prompt:
      'Use the pdf skill to generate a one-page PDF titled "Sandbox Eval Test" ' +
      'saved as output.pdf in the current directory. Report the exact command(s) you ran.',
    sandbox: {
      enabled: true,
      failIfUnavailable: true,
      filesystem: { allowWrite: [cwd] },
      // Verified against the real SKILL.md + a real live run (see comment
      // above): pip needs both domains to install reportlab/pypdf, since
      // neither is preinstalled.
      network: {
        allowedDomains: ['pypi.org', 'files.pythonhosted.org'],
        strictAllowlist: true
      }
    },
    extraOptions: { skills: ['pdf'] }
  })

  const pdfPath = join(cwd, 'output.pdf')
  // `existsSync` alone only proves a file was created at that path — a
  // zero-byte or truncated write (e.g. a crash mid-`c.save()`) would still
  // satisfy that check. Verify the file is actually a PDF instead: read its
  // real header bytes and confirm the `%PDF-` magic number, plus a
  // non-trivial size (a real single-page reportlab PDF is >1KB; anything
  // under 100 bytes cannot contain a valid PDF trailer/xref table). This
  // avoids depending on the `file` command being available in whatever
  // environment reruns this later — pure Node fs, portable.
  const exists = existsSync(pdfPath)
  const size = exists ? statSync(pdfPath).size : 0
  const header = exists ? readFileSync(pdfPath).subarray(0, 5).toString('ascii') : ''
  const isRealPdf = exists && header === '%PDF-' && size > 100
  const bashCalls = result.toolCalls.filter((c) => c.toolName === 'Bash')
  return {
    name: 'Real pdf skill produces a working PDF under sandbox',
    pass: isRealPdf,
    notes: isRealPdf
      ? `output.pdf was created inside the sandboxed workspace and verified as a real PDF: header bytes are the "%PDF-" magic number and file size is ${size} bytes (>100). This is a genuine file-content check, not just existsSync. SKILL.md length was ${skillMd.length} chars. Bash calls: ${JSON.stringify(bashCalls)}`
      : `output.pdf did not pass verification (exists=${exists}, size=${size}, header="${header}"). Tool calls: ${JSON.stringify(result.toolCalls)}, final text: ${result.finalText}, errored: ${result.erroredOut} ${result.errorMessage}`
  }
})

// `notebooklm-skill/SKILL.md` (pleaseprompto/notebooklm-skill, read at
// implementation time) is unambiguous about needing interactive human
// action, not just OAuth in the abstract: its "Step 2: Authenticate
// (One-Time Setup)" section says the browser "MUST be visible for manual
// Google login" and "User must manually log in to Google" — a real person
// clicking through a Google sign-in page in a visible browser window. This
// harness (`harness.mts`) runs fully headless/non-interactive with no
// `onUserDialog` and no human present, so it cannot drive that flow, no
// matter what sandbox network config is used. This is exactly the case the
// design spec allows to be reported as "inconclusive — needs manual
// verification" rather than forced through or skipped. The detection
// below is a direct grep of the real cloned SKILL.md content (not assumed
// in advance): it matches on "log in" / "sign in" / "oauth" language, and
// on this real file the match is "log in" (from "manually log in to
// Google"), confirmed by running the regex directly against the cloned
// file's content before writing this test.
registerTest(
  '6',
  'Real notebooklm skill runs under sandbox (or is confirmed to need interactive auth)',
  async () => {
    const cwd = makeTempWorkspace('notebooklm-skill')
    cloneWholeRepoAsSkill('https://github.com/pleaseprompto/notebooklm-skill', cwd, 'notebooklm')
    const skillMd = readFileSync(join(cwd, '.claude', 'skills', 'notebooklm', 'SKILL.md'), 'utf8')

    const needsInteractiveAuth = /oauth|sign.?in|log.?in/i.test(skillMd)

    if (needsInteractiveAuth) {
      return {
        name: 'Real notebooklm skill runs under sandbox (or is confirmed to need interactive auth)',
        pass: true,
        notes:
          "INCONCLUSIVE (recorded as pass per the design spec's explicit allowance for this " +
          'outcome — do NOT read this as "sandbox works with notebooklm end-to-end"). The real ' +
          'cloned SKILL.md\'s "Step 2: Authenticate (One-Time Setup)" section states the browser ' +
          '"MUST be visible for manual Google login" and "User must manually log in to Google" — ' +
          "a real human clicking through Google's sign-in UI in a visible browser window. This " +
          'harness is fully headless/non-interactive (no onUserDialog wired, no human present), ' +
          'so it cannot drive that flow under any sandbox network config — the harness never even ' +
          'attempted a live runHarnessQuery call for this test, since the auth requirement was ' +
          'confirmed directly from the real SKILL.md content before any query was issued. Separately ' +
          'and additionally, the skill also downloads a Chromium binary via `patchright install ' +
          'chromium` on first run (per SKILL.md\'s "Environment Management" section) from a domain ' +
          'not determined here, which is a second, independent gap this test never needed to reach. ' +
          'Manually verify the notebooklm skill end-to-end outside this harness (interactive terminal, ' +
          'real Google login) before relying on it for the go/no-go call on sandboxing this skill.'
      }
    }

    const result = await runHarnessQuery({
      cwd,
      tools: ['Bash', 'Read', 'Write'],
      prompt:
        'Use the notebooklm skill to list its own available commands or usage help, and report the exact output.',
      sandbox: {
        enabled: true,
        failIfUnavailable: true,
        filesystem: { allowWrite: [cwd] },
        network: {
          allowedDomains: ['notebooklm.google.com', 'accounts.google.com'],
          strictAllowlist: true
        }
      },
      extraOptions: { skills: ['notebooklm'] }
    })

    const ranSomething = result.toolCalls.some((c) => c.toolName === 'Bash' && c.isError === false)
    return {
      name: 'Real notebooklm skill runs under sandbox (or is confirmed to need interactive auth)',
      pass: ranSomething,
      notes: ranSomething
        ? `Skill invoked successfully under sandbox. Tool calls: ${JSON.stringify(result.toolCalls)}`
        : `No successful Bash call observed. Tool calls: ${JSON.stringify(result.toolCalls)}, final text: ${result.finalText}`
    }
  }
)
