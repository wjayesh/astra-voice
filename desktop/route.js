// Codex owns the real model selection and the two existing Voice controls.
// A changed toggle identity also invalidates both memoized button layouts.
export function voiceChoice(original, model, pending, remoteUnsupported, realtime, open) {
  if (model !== 'gpt-6.3-astra' || pending || remoteUnsupported ||
      !original.isStartButtonVisible || realtime.thread.phase !== 'inactive' ||
      realtime.isSubmitStarting) return original
  return {...original, label:'Start Astra Voice', toggle:open}
}
