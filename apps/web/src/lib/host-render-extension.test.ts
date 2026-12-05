import type { HostRenderInput } from './host-render-extension'
import { describe, expect, it, vi } from 'vitest'
import { createHostRenderExtension, installHostRenderBridge } from './host-render-extension'

const input = { html: '<h1>Hello</h1>', markdown: '# Hello', themeMode: 'light' as const }

describe('host render extension', () => {
  it('preserves native output by default and restores it after unregistering', () => {
    const extension = createHostRenderExtension()
    expect(extension.active).toBe(false)
    expect(extension.apply(input)).toBe(input.html)
    extension.set(({ html }) => '<section data-brand="test">' + html + '</section>')
    expect(extension.active).toBe(true)
    expect(extension.apply(input)).toBe('<section data-brand="test"><h1>Hello</h1></section>')
    expect(extension.revision).toBe(1)
    extension.set(null)
    expect(extension.apply(input)).toBe(input.html)
    expect(extension.revision).toBe(2)
  })

  it('runs once against each fresh native render and passes the full source and theme', () => {
    const extension = createHostRenderExtension()
    const transform = vi.fn(({ html }: Readonly<HostRenderInput>) => '<section>' + html + '</section>')
    extension.set(transform)
    expect(extension.apply(input)).toBe('<section><h1>Hello</h1></section>')
    const dark = { ...input, html: '<p>New</p>', markdown: 'New', themeMode: 'dark' as const }
    expect(extension.apply(dark)).toBe('<section><p>New</p></section>')
    expect(transform).toHaveBeenCalledTimes(2)
    expect(transform).toHaveBeenLastCalledWith(dark)
    expect(Object.isFrozen(transform.mock.calls[0][0])).toBe(true)
  })

  it('rejects malformed and empty replacements instead of silently exporting native HTML', () => {
    const extension = createHostRenderExtension()
    extension.set(() => '')
    expect(() => extension.apply(input)).toThrow()
    extension.set(() => { throw new Error('brand failed') })
    expect(() => extension.apply(input)).toThrow('brand failed')
    expect(extension.active).toBe(true)
    extension.set(null)
    expect(extension.apply(input)).toBe(input.html)
  })
})

function windowFixture(path = '/md-wechat/editor/', sameOrigin = true, standalone = false) {
  const origin = 'https://host.example'
  const parent = { location: { origin: sameOrigin ? origin : 'https://other.example' } }
  const target = { location: { origin, pathname: path }, parent }
  if (standalone)
    target.parent = target
  const actions = { setTransform: vi.fn(), refresh: vi.fn(), getState: vi.fn(() => ({ active: false, error: null, revision: 0 })) }
  return { target: target as unknown as Window, parent: parent as unknown as Window, actions }
}

describe('host render bridge', () => {
  it('exposes the versioned API only in the same-origin embedded editor', () => {
    for (const args of [
      ['/md-wechat/editor/', false, false],
      ['/md-wechat/editor/', true, true],
      ['/editor/', true, false],
    ] as const) {
      const { target, actions } = windowFixture(args[0], args[1], args[2])
      expect(installHostRenderBridge(target, actions)).toBe(false)
      expect('doocsMdHostRender' in target).toBe(false)
    }
    const { target, parent, actions } = windowFixture()
    expect(installHostRenderBridge(target, actions)).toBe(true)
    const api = (target as unknown as { doocsMdHostRender: import('./host-render-extension').HostRenderBridgeV1 }).doocsMdHostRender
    const transform = () => '<p>Example</p>'
    expect(api.version).toBe(1)
    api.setTransform(parent, transform)
    expect(actions.setTransform).toHaveBeenCalledWith(transform)
    api.refresh(parent)
    expect(actions.refresh).toHaveBeenCalledTimes(1)
    expect(api.getState(parent)).toEqual({ active: false, error: null, revision: 0 })
    expect(() => api.setTransform({} as Window, transform)).toThrow()
    api.setTransform(parent, null)
    expect(actions.setTransform).toHaveBeenLastCalledWith(null)
  })
})
