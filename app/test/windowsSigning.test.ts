import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// The default for stable builds is Artifact Signing. Preview builds can run without signing credentials.
const root = join(__dirname, '../..')
const preview = readFileSync(join(root, '.github/workflows/preview.yml'), 'utf8')
const release = readFileSync(join(root, '.github/workflows/release.yml'), 'utf8')

describe('desktop builds and Windows signing', () => {
  it('packages every desktop by default and publishes the complete signed list', () => {
    expect(preview).not.toMatch(/skip_mac|inputs\.linux|inputs\.release/)
    expect(preview).toContain('macOS ARM64 installer')
    expect(preview).toContain('platform: --win')
    expect(preview).toContain('platform: --linux')
    expect(preview).toContain('app/dist/Yogurt-linux-*.AppImage')
    expect(preview).toContain('dist/latest-linux.yml')
    expect(release).not.toContain('skip_mac')
    expect(release).toContain('node app/scripts/sign-update-manifest.mjs files "$RELEASE_TAG"')
    expect(release).toContain('sha256sum -c SHA256SUMS.txt')
    expect(release).toContain('.payload | fromjson | .assets[].name')
    expect(release).toContain('diff -u - uploaded.txt')
  })
  it('separates the two signing decisions and keeps strict checks when signing is requested', () => {
    expect(release).toContain('WINDOWS_SIGNING: ${{ vars.YOGURT_WINDOWS_SIGNING }}')
    expect(release).toContain('UNSIGNED_WINDOWS_TAG: ${{ vars.YOGURT_UNSIGNED_WINDOWS_TAG }}')
    expect(release).toContain('[ "$RELEASE_TAG" = "$UNSIGNED_WINDOWS_TAG" ]')
    expect(release).toContain("sign_windows: ${{ needs.version.outputs.sign_windows == 'true' }}")
    expect(release).toContain("notarize_mac: ${{ needs.version.outputs.notarize_mac == 'true' }}")
    expect(preview).toContain('NOTARIZE_MAC: ${{ inputs.notarize_mac == true }}')
    expect(preview).toContain('Missing release-signing credential')
    expect(preview).toContain('codesign --verify --deep --strict')
    expect(preview).toContain('node app/scripts/sign-sparkle.mjs')
  })
  it('release.yml lets the Windows build ask GitHub for a sign-in token', () => {
    expect(release).toMatch(/uses: \.\/\.github\/workflows\/preview\.yml[\s\S]*?id-token: write/)
  })
  it('a release signs in to Azure with that token (no stored secret), only in the signing environment, and checks the signature', () => {
    expect(preview).not.toContain('AZURE_CLIENT_SECRET')
    expect(preview).toContain("environment: ${{ matrix.platform == '--win' && inputs.sign_windows && 'release-signing' || 'preview-build' }}")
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
