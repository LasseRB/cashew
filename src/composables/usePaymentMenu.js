import { inject, provide } from 'vue'

const KEY = Symbol('paymentMenu')

// Right-clicking a payment, anywhere: Save for later (or Remove from saved) and its
// category's colour. LedgerApp.vue provides { open(event, id), isSaved(id) }.
export const providePaymentMenu = (menu) => provide(KEY, menu)
export const usePaymentMenu = () => inject(KEY, { open: () => {}, isSaved: () => false })
