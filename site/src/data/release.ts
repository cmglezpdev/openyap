export type Release = { version: string; dmg: string | null }

export const endpoint = 'https://api.github.com/repos/cmglezpdev/openyap/releases/latest'

const downloadPrefix = 'https://github.com/cmglezpdev/openyap/releases/download/'
const dmgName = /^OpenYap-.+-arm64\.dmg$/

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export function parseRelease(data: unknown): Release {
  const tag = isRecord(data) ? data.tag_name : undefined

  if (typeof tag !== 'string' || !/^v?\d+\.\d+\.\d+/.test(tag)) {
    throw new Error('GitHub returned a release without a version tag.')
  }

  const assets = isRecord(data) && Array.isArray(data.assets) ? data.assets : []

  const dmg = assets.find(
    (asset): asset is Record<string, unknown> =>
      isRecord(asset) && typeof asset.name === 'string' && dmgName.test(asset.name),
  )?.browser_download_url

  return {
    version: tag.replace(/^v/, ''),
    dmg: typeof dmg === 'string' && dmg.startsWith(downloadPrefix) ? dmg : null,
  }
}
