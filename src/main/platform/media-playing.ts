import { execFile } from 'node:child_process'

// MediaRemote tells only Apple binaries such as osascript whether media plays. Inside our helper the same read is always false.
const script = `ObjC.import('Foundation');
$.NSBundle.bundleWithPath('/System/Library/PrivateFrameworks/MediaRemote.framework/').load;
const request = $.NSClassFromString('MRNowPlayingRequest');
Boolean(request.localIsPlaying);`

export function mediaPlaying(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      '/usr/bin/osascript',
      ['-l', 'JavaScript', '-e', script],
      { timeout: 1000 },
      (error, stdout) => {
        resolve(!error && stdout.trim() === 'true')
      },
    )
  })
}
