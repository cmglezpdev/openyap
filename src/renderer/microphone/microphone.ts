import type { Microphone } from '@shared/microphone'

export type MicrophoneList = {
  systemDefault: string | null
  names: string[]
  // Without the microphone permission, inputs are listed with blank names.
  named: boolean
}

const defaultId = 'default'

async function audioInputs(): Promise<MediaDeviceInfo[]> {
  const devices = await navigator.mediaDevices.enumerateDevices()

  return devices.filter((device) => device.kind === 'audioinput')
}

// The label identifies a microphone, because the pill and the app window have separate session
// partitions and Chromium gives the same device a different deviceId in each.
export async function openMicrophone(choice: Microphone): Promise<MediaStream> {
  const open = (audio: MediaStreamConstraints['audio']) =>
    navigator.mediaDevices.getUserMedia({ audio, video: false })

  if (choice === null) return open(true)

  const device = (await audioInputs()).find(
    ({ deviceId, label }) => deviceId !== defaultId && label === choice,
  )

  if (!device) return open(true)

  try {
    // Chromium ignores an ideal deviceId for audio and opens the system default.
    return await open({ deviceId: { exact: device.deviceId } })
  } catch (error) {
    // The microphone was unplugged after the list was read.
    if (error instanceof DOMException && error.name === 'OverconstrainedError') return open(true)

    throw error
  }
}

export async function listMicrophones(): Promise<MicrophoneList> {
  const inputs = await audioInputs()
  const systemDefault = inputs.find(({ deviceId }) => deviceId === defaultId)
  const names = inputs.filter((device) => device !== systemDefault).map(({ label }) => label)

  return {
    systemDefault: systemDefault?.label.replace(/^Default - /, '') || null,
    names: [...new Set(names.filter(Boolean))],
    named: inputs.length === 0 || inputs.some(({ label }) => label !== ''),
  }
}
