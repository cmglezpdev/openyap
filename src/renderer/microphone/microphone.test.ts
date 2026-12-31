import { afterEach, expect, test, vi } from 'vitest'
import { listMicrophones, openMicrophone } from './microphone'

afterEach(() => {
  vi.unstubAllGlobals()
})

function connect(...devices: [kind: MediaDeviceKind, deviceId: string, label: string][]) {
  const getUserMedia = vi.fn(async () => ({}))

  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia,
      enumerateDevices: async () =>
        devices.map(([kind, deviceId, label]) => ({ kind, deviceId, label })),
    },
  })

  return getUserMedia
}

test('opens the chosen microphone when it is connected', async () => {
  const getUserMedia = connect(
    ['audioinput', 'default', 'Default - Built-in'],
    ['audioinput', 'built-in-id', 'Built-in'],
    ['audiooutput', 'speaker-id', 'USB Mic'],
    ['audioinput', 'usb-id', 'USB Mic'],
  )

  await openMicrophone('USB Mic')

  expect(getUserMedia).toHaveBeenCalledExactlyOnceWith({
    audio: { deviceId: { exact: 'usb-id' } },
    video: false,
  })
})

test('opens the system default when the chosen microphone is not connected', async () => {
  const getUserMedia = connect(
    ['audioinput', 'default', 'Default - Built-in'],
    ['audioinput', 'built-in-id', 'Built-in'],
  )

  await openMicrophone('USB Mic')

  expect(getUserMedia).toHaveBeenCalledExactlyOnceWith({ audio: true, video: false })
})

test('opens the system default when the chosen microphone is unplugged while it opens', async () => {
  const getUserMedia = connect(['audioinput', 'usb-id', 'USB Mic'])

  getUserMedia.mockRejectedValueOnce(new DOMException('', 'OverconstrainedError'))
  await openMicrophone('USB Mic')

  expect(getUserMedia).toHaveBeenLastCalledWith({ audio: true, video: false })
})

test('lists the system default without its prefix and each other input once', async () => {
  connect(
    ['audioinput', 'default', 'Default - Built-in'],
    ['audioinput', 'built-in-id', 'Built-in'],
    ['audioinput', 'usb-1', 'USB Mic'],
    ['audioinput', 'usb-2', 'USB Mic'],
    ['audioinput', 'unnamed', ''],
    ['audiooutput', 'speaker-id', 'Speakers'],
  )

  expect(await listMicrophones()).toEqual({
    systemDefault: 'Built-in',
    names: ['Built-in', 'USB Mic'],
    named: true,
  })
})

test('tells inputs without a name from no input at all', async () => {
  connect(['audioinput', '', ''])
  expect(await listMicrophones()).toEqual({ systemDefault: null, names: [], named: false })

  connect(['audiooutput', 'speaker-id', 'Speakers'])
  expect(await listMicrophones()).toEqual({ systemDefault: null, names: [], named: true })
})
