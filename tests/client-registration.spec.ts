import { describe, expect, it } from 'vitest'
import { apply, inject, name } from '../src/client/index.tsx'
import { RACCOON_CARD, RaccoonPluginCard } from '../src/client/RaccoonPluginCard.tsx'
import { RaccoonProbeControl } from '../src/client/RaccoonProbeControl.tsx'

/**
 * Client-entry registration against the DSH 0.3.0 slot contract.
 *
 * Pinned because the old home of the card — the `settings.plugins.tab` slot —
 * was removed in 0.2.2-rc.3, and the documented replacement is a
 * `settings.section` page. A regression back to an undeclared slot name makes
 * the card silently vanish (the registration throws into the outer catch), so
 * this test asserts the exact slot names and options rather than only that
 * `apply` did not throw.
 */

interface Registered {
  options: Record<string, unknown>
  component: unknown
}

function fakeContext(): {
  ctx: unknown
  registered: Registered[]
  slotsInjected: string[]
  localeRegistered: Array<{ ns: string, dictionaries: Record<string, unknown> }>
  directoryFor: (sessionId: string) => unknown
} {
  const registered: Registered[] = []
  const slotsInjected: string[] = []
  const localeRegistered: Array<{ ns: string, dictionaries: Record<string, unknown> }> = []
  const directoryStore = { getSnapshot: () => ({ current: null }), subscribe: () => () => {} }
  const directoryFor = (sessionId: string): unknown => ({ sessionId, store: directoryStore })
  const t = (key: string): string => key

  const slots = {
    inject: (slot: string, callback: () => () => void): (() => void) => {
      slotsInjected.push(slot)
      return callback()
    },
    register: (options: Record<string, unknown>, component: unknown): () => void => {
      registered.push({ options, component })
      return () => {}
    },
  }

  const scope = {
    slots,
    modelDirectories: { directoryFor },
  }

  const ctx = {
    effect: (fn: () => unknown): unknown => fn(),
    locale: {
      register: (ns: string, dictionaries: Record<string, unknown>): (() => void) => {
        localeRegistered.push({ ns, dictionaries })
        return () => {}
      },
      bind: (): typeof t => t,
    },
    slots,
    inject: (deps: string[], callback: (scoped: typeof scope) => unknown): unknown => {
      expect(deps).toEqual(['modelDirectories'])
      return callback(scope)
    },
  }

  return { ctx, registered, slotsInjected, localeRegistered, directoryFor }
}

describe('client registration', () => {
  it('exports the browser plugin name and the services it resolves', () => {
    expect(name).toBe('dsh-raccoon-connect-client')
    expect(inject).toEqual(['slots', 'locale', 'remote', 'remote.session'])
  })

  it('registers the status card as a settings.section page, not the removed settings.plugins.tab', () => {
    const { ctx, registered, slotsInjected } = fakeContext()
    apply(ctx as Parameters<typeof apply>[0])

    expect(slotsInjected).not.toContain('settings.plugins.tab')
    expect(slotsInjected).toContain('settings.section')

    const card = registered.find(entry => entry.options['name'] === 'settings.section')
    expect(card).toBeDefined()
    expect(card?.component).toBe(RaccoonPluginCard)
    expect(card?.options['id']).toBe(RACCOON_CARD.id)
    expect(card?.options['label']).toBeTypeOf('function')
    expect((card?.options['label'] as () => string)()).toBe(RACCOON_CARD.displayName)
    const injected = (card?.options['inject'] as () => Record<string, unknown>)()
    expect(injected['variant']).toEqual(RACCOON_CARD)
    expect(injected['t']).toBeTypeOf('function')
  })

  it('keeps the composer probe control registered on conversation.input.right', () => {
    const { ctx, registered, slotsInjected } = fakeContext()
    apply(ctx as Parameters<typeof apply>[0])

    expect(slotsInjected).toContain('conversation.input.right')
    const probe = registered.find(entry => entry.options['name'] === 'conversation.input.right')
    expect(probe).toBeDefined()
    expect(probe?.component).toBe(RaccoonProbeControl)
    expect(probe?.options['id']).toBe('raccoon-probe')

    const injected = (probe?.options['inject'] as (sessionId: string) => Record<string, unknown>)('session-1')
    expect(injected['t']).toBeTypeOf('function')
    // The entry receives the directory's shared store, not the directory object.
    expect(injected['directory']).toEqual({
      getSnapshot: expect.any(Function),
      subscribe: expect.any(Function),
    })
  })

  it('registers the card copy under the settings.raccoon locale namespace', () => {
    const { ctx, localeRegistered } = fakeContext()
    apply(ctx as Parameters<typeof apply>[0])

    expect(localeRegistered).toHaveLength(1)
    expect(localeRegistered[0]?.ns).toBe('settings.raccoon')
    expect(Object.keys(localeRegistered[0]?.dictionaries ?? {})).toEqual(['zh', 'en'])
  })
})
