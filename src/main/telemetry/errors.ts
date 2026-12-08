/** Every way sending usage numbers fails. */
export const telemetryErrors = {
  installIdMissing: () => new Error('The install ID was not saved'),
  rejected: (status: number) => new Error(`PostHog returned ${status}`),
}
