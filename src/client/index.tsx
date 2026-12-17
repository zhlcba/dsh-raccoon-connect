/**
 * Browser half: 小浣熊 account status settings page, plus the composer-side
 * reasoning-effort control.
 *
 * A dsh client module is a plain ES module exporting `name`, `inject`, and
 * `apply(ctx, config)`; there is no definePlugin wrapper. This file registers
 * nothing at import time — the harness calls `apply` once its declared
 * services are live.
 */

import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-model-selection/client'
import { RaccoonProbeControl } from './RaccoonProbeControl.tsx'
import { CARD_VARIANTS, RaccoonPluginCard } from './RaccoonPluginCard.tsx'
import type { RaccoonPluginCardInjected } from './RaccoonPluginCard.tsx'
import { en, zh } from './locales.ts'
import type { RaccoonSettingsKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** 小浣熊 plugin card copy. */
    'settings.raccoon': RaccoonSettingsKey
  }
}

/** Stable browser-plugin name; distinct from the host plugin so both can coexist. */
export const name = 'dsh-raccoon-connect-client'
/**
 * Client services this contribution needs.
 *
 * `slots` is the renderer's registration API, `locale` the dictionary
 * registry, and the entry's composer control resolves the active session's
 * model directory through `remote.session` — declaring it is required by the
 * Desktop renderer; without it Cordis rejects `directoryFor()` before this
 * bundle can finish registering its contributions.
 */
export const inject = ['slots', 'locale', 'remote', 'remote.session']

/**
 * Register card copy, the per-variant status cards, and the composer control.
 *
 * The entire body is wrapped so that a DSH slot-API breaking change (for
 * example the rc.6→rc.7 `id`→`key` / `order`→`priority` rename) degrades to
 * a `console.error` instead of throwing into the DSH loader and raising the
 * red "Failed to load plugins" banner. The host provider keeps working: the
 * `raccoon` model channel is unaffected, and the status route still reports
 * host health to anything that reads it.
 */
export function apply(ctx: ClientContext): void {
  try {
    const namespace = 'settings.raccoon'
    ctx.effect(() => ctx.locale.register(namespace, { zh, en }), 'dsh-raccoon-connect: settings copy')
    const t = ctx.locale.bind(namespace) as RaccoonPluginCardInjected['t']
    // One settings page per variant. They show different accounts, balances,
    // and model sets, so a single merged page could not say which account a
    // number belongs to. DSH removed `settings.plugins.tab` (with the
    // Built-in plugins settings page) in 0.2.2-rc.3; the documented
    // replacement is a `settings.section` page: Settings lists every section
    // in its navigation, and the Plugins page also shows the section on the
    // bundle/row whose module registered it. Adding a product means appending
    // its descriptor to CARD_VARIANTS.
    for (const [index, variant] of CARD_VARIANTS.entries()) {
      ctx.slots.inject('settings.section', () => ctx.slots.register({
        name: 'settings.section',
        id: variant.id,
        order: 60 - index,
        label: () => variant.displayName,
        inject: (): RaccoonPluginCardInjected => ({ t, variant }),
      }, RaccoonPluginCard))
    }
    // A single composer entry for every session; the selected provider picks
    // the variant (and routes) it acts on, and any other provider renders the
    // control as nothing.
    ctx.inject(['modelDirectories'], scope => {
      scope.slots.inject('conversation.input.right', () => scope.slots.register({
        name: 'conversation.input.right',
        id: 'raccoon-probe',
        order: 10,
        inject: sessionId => ({
          directory: scope.modelDirectories.directoryFor(
            sessionId as Parameters<typeof scope.modelDirectories.directoryFor>[0],
          ).store,
          t,
        }),
      }, RaccoonProbeControl))
    })
  } catch (error: unknown) {
    // Degrade silently on the page: the host provider still serves models.
    // Developers see the full cause in the browser console; users see no banner.
    console.error('[dsh-raccoon-connect] client card failed to load (host provider unaffected):', error)
  }
}
