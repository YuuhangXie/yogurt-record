import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The default for stable builds is Artifact Signing. Preview builds can run without signing credentials.
const root = join(__dirname, '../..')
const preview = readFileSync(join(root, '.github/workflows/preview.yml'), 'utf8')
const release = readFileSync(join(root, '.github/workflows/release.yml'), 'utf8')

describe('Windows signing', () => {
  it('requires an exact unsigned Windows tag and still signs the update manifest', () => {
    expect(release).toContain('UNSIGNED_WINDOWS_TAG: ${{ vars.YOGURT_UNSIGNED_WINDOWS_TAG }}')
    expect(release).toContain('if [ "$RELEASE_TAG" = "$UNSIGNED_WINDOWS_TAG" ]; then')
    expect(release).toContain('test "$mac" = false ||')
    expect(release).toContain("release: ${{ needs.version.outputs.signed == 'true' }}")
    expect(release).toContain('run: node app/scripts/sign-update-manifest.mjs files "$RELEASE_TAG"')
    expect(release).toContain('assets=(files/Yogurt-windows-x64.exe files/SHA256SUMS.txt files/update-manifest.json)')
  })
  it('allows a signed Windows-only stable tag without Apple credentials', () => {
    expect(release).toContain('YOGURT_INCLUDE_MAC_STABLE')
    expect(release).toContain("skip_mac: ${{ needs.version.outputs.mac != 'true' }}")
    expect(preview).toContain('if: ${{ !inputs.skip_mac }}')
    expect(release).toContain('required=(Yogurt-windows-x64.exe)')
    expect(release).toContain('INCLUDE_MAC: ${{ needs.version.outputs.mac }}')
    expect(readFileSync(join(root, 'app/scripts/sign-update-manifest.mjs'), 'utf8')).toContain("process.env.INCLUDE_MAC !== 'false'")
  })
  it('release.yml lets the Windows build ask GitHub for a sign-in token', () => {
    expect(release).toMatch(/uses: \.\/\.github\/workflows\/preview\.yml[\s\S]*?id-token: write/)
  })
  it('a release signs in to Azure with that token (no stored secret), only in the signing environment, and checks the signature', () => {
    expect(preview).not.toContain('AZURE_CLIENT_SECRET')
    expect(preview).toContain("environment: ${{ inputs.release && 'release-signing' || 'preview-build' }}")
    expect(preview).toMatch(/uses: azure\/login@[0-9a-f]{40}/)
    for (const v of ['AZURE_TENANT_ID', 'AZURE_CLIENT_ID', 'AZURE_SUBSCRIPTION_ID', 'WINDOWS_SIGNING_ACCOUNT', 'WINDOWS_SIGNING_ENDPOINT']) {
      expect(preview).toContain(`vars.${v}`)
    }
    expect(preview).toContain('azureSignOptions.codeSigningAccountName=$ACCOUNT')
    expect(preview).toContain('azureSignOptions.endpoint=$ENDPOINT')
    expect(preview).toContain('Missing release-signing variable')
    expect(preview).toContain('Get-AuthenticodeSignature')
  })
  it("signs the libraries too (#99: Code Integrity blocked an unsigned whisper.dll), and a release fails if a helper of Yogurt's own isn't signed", () => {
    const builder = readFileSync(join(root, 'app/electron-builder.yml'), 'utf8')
    expect(builder).toMatch(/signExts: \[".dll", ".node"\]/)
    expect(preview).toContain('resources\\\\bin')
  })
})
