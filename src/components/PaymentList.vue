<script setup>
import { computed } from 'vue'
import { colorVar } from '../lib/colors.js'
import { dayLabel, dayName, kr, localToday, monthLabel, signed } from '../lib/format.js'
import { summarise } from '../lib/finance.js'
import { calcPeriod, calcValue } from '../lib/calcCard.js'
import AppIcon from './AppIcon.vue'
import CategoryFilter from './CategoryFilter.vue'
import PaymentRow from './PaymentRow.vue'

const props = defineProps({
  view: { type: Object, required: true },
  groups: { type: Array, required: true },
  optionsFor: { type: Function, required: true },
  accountName: { type: Function, required: true },
  accountColor: { type: Function, required: true },
  categoryColor: { type: Function, required: true },
  noteFor: { type: Function, required: true },
  openId: { type: String, default: null }, // the payment whose details are open
  filterOptions: { type: Array, default: () => [] }, // categories the filter offers
  account: { type: Object, default: null }, // the account shown, for names in the calculator
})
defineEmits(['categorise', 'filter-type', 'set-categories', 'set-group', 'set-sort', 'search', 'set-category-color', 'open'])

const GROUPS = [['date', 'By day'], ['cat', 'By category']]
const TYPES = [['all', 'All'], ['in', 'Money in'], ['out', 'Money out'], ['transfer', 'Transfers']]

const heading = (key) => (/^\d{4}-\d{2}-\d{2}$/.test(key) ? dayLabel(key) : key)
const showDate = computed(() => props.view.group === 'cat' || ['big', 'small'].includes(props.view.sort))
// By day, in date order: the days sit on a timeline, like the Latest page.
const timeline = computed(() => props.view.group === 'date' && ['new', 'old'].includes(props.view.sort))
const today = localToday()
const daySums = (items) => summarise(items)
const period = computed(() => calcPeriod(props.view.from, props.view.month, props.account))
const sortIcon = (down, up) => (props.view.sort === down ? 'sortDown' : props.view.sort === up ? 'sortUp' : 'switcher')
</script>

<template>
  <section id="payments" class="frame">
    <div class="fhead">
      <h2>Payments</h2>
      <div class="tabs" role="group" aria-label="Group payments">
        <button v-for="[key, label] in GROUPS" :key="key" :class="{ on: view.group === key }" :aria-pressed="view.group === key" @click="$emit('set-group', key)">{{ label }}</button>
      </div>
    </div>
    <div class="panel grid-panel">
      <div class="toolbar">
        <div class="inputwrap">
          <AppIcon name="search" />
          <input :value="view.search" placeholder="Search payments" aria-label="Search payments" @input="$emit('search', $event.target.value)" />
        </div>
        <div class="tabs" role="group" aria-label="Filter payments">
          <button v-for="[key, label] in TYPES" :key="key" :class="{ on: view.type === key }" :aria-pressed="view.type === key" @click="$emit('filter-type', key)">{{ label }}</button>
        </div>
      </div>
      <CategoryFilter :selected="view.categories" :options="filterOptions" :color-of="categoryColor" @change="$emit('set-categories', $event)" />
      <div class="thead">
        <button title="Sort by date" @click="$emit('set-sort', view.sort === 'new' ? 'old' : 'new')">Payment <AppIcon :name="sortIcon('new', 'old')" /></button>
        <span>Category</span>
        <button class="amount" title="Sort by size" @click="$emit('set-sort', view.sort === 'big' ? 'small' : 'big')">Amount <AppIcon :name="sortIcon('big', 'small')" /></button>
      </div>
      <div id="txs" :class="{ timeline }">
        <template v-for="group in groups" :key="group.key">
          <div v-if="group.monthStart" class="monthmark" :data-glide="`month-${group.monthStart.month}`" v-bind="calcValue(`Payments shown, ${monthLabel(group.monthStart.month)}`, group.monthStart.sum)">
            <strong>{{ monthLabel(group.monthStart.month) }}</strong>
            <span>{{ group.monthStart.count }} {{ group.monthStart.count === 1 ? 'payment' : 'payments' }} · <span class="num">{{ signed(group.monthStart.sum) }}</span></span>
          </div>
          <div v-if="timeline" class="tl-day" :data-glide="`day-${group.key}`">
            <span class="tl-dot" :class="{ in: daySums(group.items).moneyIn > 0, planned: group.key > today }" aria-hidden="true"></span>
            <h3>
              {{ dayName(group.key, today) }}
              <small>
                <template v-if="group.key > today">Planned · </template>
                <template v-if="daySums(group.items).moneyIn">{{ signed(daySums(group.items).moneyIn) }} in</template>
                <template v-if="daySums(group.items).moneyIn && daySums(group.items).moneyOut"> · </template>
                <template v-if="daySums(group.items).moneyOut">{{ kr(daySums(group.items).moneyOut) }} out</template>
              </small>
            </h3>
            <div class="tl-items">
              <PaymentRow
                v-for="t in group.items" :key="t.id" :payment="t"
                :options="t.transferTo ? [] : optionsFor(t)" :account-name="accountName(t.account)"
                :account-color="accountColor(t.account)" :category-color="t.transferTo ? null : categoryColor(t.category)" :color-of="categoryColor"
                @categorise="(id, category) => $emit('categorise', id, category)"
                @set-category-color="(name, c) => $emit('set-category-color', name, c)"
                :note="noteFor(t.id)" :selected="openId === t.id" @open="$emit('open', $event)"
              />
            </div>
          </div>
          <template v-else>
          <div class="group" :data-glide="`group-${group.key}`" v-bind="view.group === 'cat' ? calcValue(`${group.key}, ${period}`, group.sum) : {}"><span><i v-if="view.group === 'cat' && categoryColor(group.key)" class="dot" :style="{ background: colorVar(categoryColor(group.key)) }"></i>{{ heading(group.key) }}</span><span>{{ view.group === 'cat' ? signed(group.sum) : '' }}</span></div>
          <PaymentRow
            v-for="t in group.items" :key="t.id" :payment="t"
            :options="t.transferTo ? [] : optionsFor(t)" :account-name="accountName(t.account)" :show-date="showDate"
            :account-color="accountColor(t.account)" :category-color="t.transferTo ? null : categoryColor(t.category)" :color-of="categoryColor"
            @categorise="(id, category) => $emit('categorise', id, category)"
            @set-category-color="(name, c) => $emit('set-category-color', name, c)"
            :note="noteFor(t.id)" :selected="openId === t.id" @open="$emit('open', $event)"
          />
          </template>
        </template>
        <div v-if="!groups.length" class="empty">No payments match. Try another filter or other months.</div>
      </div>
    </div>
  </section>
</template>
