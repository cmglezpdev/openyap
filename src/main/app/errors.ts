/** Every way the process refuses its environment or a system setting. */
export const appErrors = {
  badVariable: (name: string, problem: string | undefined) => new Error(`${name} ${problem}`),
  loginItemUnchanged: () =>
    new Error(
      'macOS did not change the login item. Check System Settings > General > Login Items.',
    ),
}
