/** Experimental, opt-in synchronous HTML postprocessor for a trusted same-origin DSH host.
 * No script loading, postMessage HTML injection or persistence. The host is already
 * same-origin with the editor; this is a lifecycle/API boundary, not a sandbox.
 */
export interface HostRenderInput {
  html: string
  markdown: string
  themeMode: 'light' | 'dark'
}
export type HostRenderTransform = (input: Readonly<HostRenderInput>) => string

export function createHostRenderExtension() {
  let transform: HostRenderTransform | null = null
  let revision = 0
  return {
    get revision() { return revision },
    get active() { return transform !== null },
    set(next: HostRenderTransform | null) {
      if (next !== null && typeof next !== 'function')
        throw new TypeError('Invalid host render transform')
      transform = next
      revision++
    },
    apply(input: HostRenderInput): string {
      if (!transform)
        return input.html
      const result = transform(Object.freeze({ ...input }))
      if (typeof result !== 'string' || (input.html.trim() && !result.trim()))
        throw new TypeError('Host render transform must return non-empty HTML for non-empty input')
      return result
    },
  }
}

export interface HostRenderBridgeV1 {
  readonly version: 1
  setTransform(owner: Window, transform: HostRenderTransform | null): void
  refresh(owner: Window): void
  getState(owner: Window): { active: boolean, error: string | null, revision: number }
}

export function installHostRenderBridge(target: Window, actions: {
  setTransform: (transform: HostRenderTransform | null) => void
  refresh: () => void
  getState: () => { active: boolean, error: string | null, revision: number }
}): boolean {
  // Standalone web editor and other embedded contexts remain unchanged.
  if (target.parent === target || !/^\/md-wechat\/editor\/?$/.test(target.location.pathname))
    return false
  try {
    if (target.parent.location.origin !== target.location.origin)
      return false
  }
  catch {
    return false
  }
  function verify(owner: Window) {
    if (owner !== target.parent || owner.location.origin !== target.location.origin)
      throw new Error('Host render bridge requires the same-origin parent')
  }
  const api: HostRenderBridgeV1 = Object.freeze({
    version: 1,
    setTransform(owner: Window, transform: HostRenderTransform | null) {
      verify(owner)
      actions.setTransform(transform)
    },
    refresh(owner: Window) {
      verify(owner)
      actions.refresh()
    },
    getState(owner: Window) {
      verify(owner)
      return actions.getState()
    },
  })
  Object.defineProperty(target, 'doocsMdHostRender', { value: api, configurable: true })
  return true
}
