import { readonly, ref } from 'vue'

export function useToast(duration = 8000) {
  const toast = ref(null)
  let timer
  function show(message, actions = []) {
    clearTimeout(timer)
    toast.value = { message, actions }
    timer = setTimeout(dismiss, duration)
  }
  function dismiss() {
    clearTimeout(timer)
    toast.value = null
  }
  return { toast: readonly(toast), show, dismiss }
}
