'use client'

import { useState, useSyncExternalStore } from 'react'

type BeforeInstallPromptEvent = Event & { prompt: () => Promise<unknown>; userChoice: Promise<unknown> }

declare global {
  interface Window {
    // Set by the early capture script in the root layout (eventlog-install-capture).
    __eventlogInstallPrompt?: BeforeInstallPromptEvent | null
  }
}

const HINT_KEY = 'eventlog.installHintDismissed'

function isStandalone(): boolean {
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
  return window.matchMedia('(display-mode: standalone)').matches || iosStandalone
}

function isIosSafari(): boolean {
  const ua = navigator.userAgent
  const iosDevice = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  return iosDevice && !/CriOS|FxiOS|EdgiOS|OPiOS/.test(ua)
}

function hintWasDismissed(): boolean {
  try {
    return localStorage.getItem(HINT_KEY) === '1'
  } catch {
    return false
  }
}

function getInstallPrompt(): BeforeInstallPromptEvent | null {
  if (isStandalone()) return null
  return window.__eventlogInstallPrompt ?? null
}

function subscribeInstallPrompt(onChange: () => void): () => void {
  const onBeforeInstall = (event: Event) => {
    event.preventDefault()
    window.__eventlogInstallPrompt = event as BeforeInstallPromptEvent
    onChange()
  }
  const onInstalled = () => {
    window.__eventlogInstallPrompt = null
    onChange()
  }
  window.addEventListener('eventlog:installprompt', onChange)
  window.addEventListener('beforeinstallprompt', onBeforeInstall)
  window.addEventListener('appinstalled', onInstalled)
  return () => {
    window.removeEventListener('eventlog:installprompt', onChange)
    window.removeEventListener('beforeinstallprompt', onBeforeInstall)
    window.removeEventListener('appinstalled', onInstalled)
  }
}

function subscribeNothing(): () => void {
  return () => {}
}

function getIosHintEligible(): boolean {
  return !isStandalone() && isIosSafari() && !hintWasDismissed()
}

export function InstallPrompt() {
  const deferred = useSyncExternalStore(subscribeInstallPrompt, getInstallPrompt, () => null)
  const iosHintEligible = useSyncExternalStore(subscribeNothing, getIosHintEligible, () => false)
  const [hintDismissed, setHintDismissed] = useState(false)

  async function install() {
    if (!deferred) return
    window.__eventlogInstallPrompt = null
    window.dispatchEvent(new Event('eventlog:installprompt'))
    try {
      // Called before any await so the browser still sees the user gesture.
      await deferred.prompt()
    } catch {
      // The prompt was already used or the browser declined to show it.
    }
  }

  function dismissHint() {
    try {
      localStorage.setItem(HINT_KEY, '1')
    } catch {
      // Storage is unavailable. The hint stays hidden for this page view only.
    }
    setHintDismissed(true)
  }

  if (deferred) {
    return (
      <button type="button" onClick={install}>
        Install app
      </button>
    )
  }

  if (iosHintEligible && !hintDismissed) {
    return (
      <aside aria-label="Install EventLog">
        <p>Tap Share, then Add to Home Screen.</p>
        <button type="button" aria-label="Dismiss install hint" onClick={dismissHint}>
          Dismiss
        </button>
      </aside>
    )
  }

  return null
}
