import { describe, expect, it } from 'vitest'
import { parseRelease } from './release'

const dmg = 'https://github.com/cmglezpdev/openyap/releases/download/v0.2.1/OpenYap-0.2.1-arm64.dmg'

const release = (assets: unknown[]) => ({
  tag_name: 'v0.2.1',
  assets: [
    { name: 'latest-mac.yml', browser_download_url: 'https://github.com/x/latest-mac.yml' },
    { name: 'OpenYap-0.2.1-arm64.zip', browser_download_url: dmg.replace('.dmg', '.zip') },
    ...assets,
  ],
})

describe('parseRelease', () => {
  it('reads the version without the v and the arm64 DMG link', () => {
    expect(
      parseRelease(release([{ name: 'OpenYap-0.2.1-arm64.dmg', browser_download_url: dmg }])),
    ).toEqual({
      version: '0.2.1',
      dmg,
    })
  })

  it('keeps the version when the release has no DMG', () => {
    expect(parseRelease(release([]))).toEqual({ version: '0.2.1', dmg: null })
  })

  it('ignores a DMG link that points outside the OpenYap releases', () => {
    const asset = {
      name: 'OpenYap-0.2.1-arm64.dmg',
      browser_download_url: 'https://evil.example/x.dmg',
    }

    expect(parseRelease(release([asset])).dmg).toBeNull()
  })

  it('rejects a response without a version tag', () => {
    expect(() => parseRelease({ message: 'API rate limit exceeded' })).toThrow()
    expect(() => parseRelease({ tag_name: 'nightly', assets: [] })).toThrow()
  })
})
