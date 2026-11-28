<script setup>
import AppNavbarVersion from '@/components/AppNavbarVersion.vue'
import Check from '@/components/ui/icons/Check.vue'
import Copy from '@/components/ui/icons/Copy.vue'
import ExternalLink from '@/components/ui/icons/ExternalLink.vue'
import SidebarClose from '@/components/ui/icons/SidebarClose.vue'
import SidebarOpen from '@/components/ui/icons/SidebarOpen.vue'
import Input from '@/components/ui/input/Input.vue'
import Checkbox from '@/components/ui/checkbox/Checkbox.vue'
import Radio from '@/components/ui/radio/Radio.vue'
import { Head, Link, router, useForm, usePage } from '@inertiajs/vue3'
import {
  computed,
  inject,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  watch
} from 'vue'
import AppLayout from '@/layouts/AppLayout.vue'
import Breadcrumb from '@/components/ContextBreadcrumb.vue'
import MarkdownEditor from '@/components/content/MarkdownEditor.vue'
import ConfirmModal from '@/components/ConfirmModal.vue'
import ActionMenu from '@/components/ActionMenu.vue'
import Alert from '@/components/ui/alert/Alert.vue'
import BareSelect from '@/components/BareSelect.vue'
import Tabs from '@/components/ui/tabs/Tabs.vue'
import { useQueryState } from '@/components/ui/durable-ui/useQueryState'

defineOptions({ layout: AppLayout })

const props = defineProps({
  project: Object,
  environment: Object,
  app: Object,
  bearing: Object,
  feedback: Array,
  focusedFeedback: Object,
  updates: Array,
  publicUrls: Object,
  uploadsConfigured: Boolean,
  hookDetected: Boolean
})

const toggleMobileMenu = inject('toggleMobileMenu')
const toggleSidebar = inject('toggleSidebar')
const sidebarCollapsed = inject('sidebarCollapsed')

const basePath = computed(
  () =>
    `/projects/${props.project.slug}/environments/${props.environment.slug}/apps/${props.app.slug}`
)
const bearingPath = computed(() => `${basePath.value}/bearing`)
const updateImageUploadPath = computed(
  () =>
    `/api/v1/projects/${props.project.slug}/environments/${props.environment.slug}/apps/${props.app.slug}/bearing/updates/images`
)
const navItems = [
  ['feedback', 'Feedback'],
  ['roadmap', 'Roadmap'],
  ['updates', 'Updates'],
  ['settings', 'Settings']
]
const queryView = useQueryState('view', 'feedback', {
  validate: (view) => navItems.some(([candidate]) => candidate === view)
})
const selectedView = computed({
  get: () => (props.focusedFeedback ? 'feedback' : queryView.value),
  set(view) {
    if (props.focusedFeedback && view !== 'feedback') {
      router.get(
        `${bearingPath.value}?view=${view}`,
        {},
        { preserveScroll: true }
      )
      return
    }
    queryView.value = view
  }
})
const tablist = ref(null)
const copiedSurface = ref(null)
let copyResetTimer
const roadmapGroups = computed(() =>
  ['planned', 'in_progress', 'shipped'].map((status) => ({
    status,
    items: props.feedback.filter((item) => item.status === status)
  }))
)
const publicSurfaces = computed(() => {
  if (!props.publicUrls) return []

  return [
    {
      key: 'feedback',
      label: 'Feedback',
      url: props.publicUrls.feedback,
      enabled: props.bearing.enabled
    },
    {
      key: 'roadmap',
      label: 'Roadmap',
      url: props.publicUrls.roadmap,
      enabled: props.bearing.enabled && props.bearing.showPublicRoadmap
    },
    {
      key: 'updates',
      label: 'Updates',
      url: props.publicUrls.updates,
      enabled: props.bearing.enabled && props.bearing.showPublicUpdates
    }
  ]
})

const form = useForm({
  enabled: props.bearing.enabled,
  acceptFeedback: props.bearing.acceptFeedback,
  allowAnonymousParticipation: props.bearing.allowAnonymousParticipation,
  feedbackCategories: props.bearing.feedbackCategories.map((category) => ({
    ...category
  })),
  showPublicRoadmap: props.bearing.showPublicRoadmap,
  showPublicUpdates: props.bearing.showPublicUpdates,
  widgetEnabled: props.bearing.widgetEnabled,
  widgetSide: props.bearing.widgetSide,
  widgetOpeningView: props.bearing.widgetOpeningView,
  showUnread: props.bearing.showUnread
})
const updateForm = useForm({
  title: '',
  excerpt: '',
  body: '',
  feedbackIds: [],
  publish: false
})
const editingDraft = ref(null)
const draftToDelete = ref(null)
const deletingDraft = ref(false)

const snapshot = () =>
  JSON.stringify({
    title: updateForm.title,
    excerpt: updateForm.excerpt,
    body: updateForm.body,
    feedbackIds: [...updateForm.feedbackIds]
  })
const savedSnapshot = ref(snapshot())
const hasUpdateChanges = computed(() => snapshot() !== savedSnapshot.value)
const recoveredUpdate = ref(null)
const recoveryError = ref(false)
const saveNotice = ref('')
const pendingUpdateAction = ref(null)
const recoveryKey =
  'slipway:bearing-update-draft:' +
  JSON.stringify([
    usePage().props.loggedInUser.id,
    props.project.id,
    props.environment.id,
    props.app.id
  ])
let recoveryTimer
let removeUpdateGuard
let allowUpdateVisit = false

function clearRecovery() {
  clearTimeout(recoveryTimer)
  try {
    sessionStorage.removeItem(recoveryKey)
  } catch {
    /* unavailable storage */
  }
  recoveredUpdate.value = null
}
function persistUpdate() {
  clearTimeout(recoveryTimer)
  if (!hasUpdateChanges.value) return
  try {
    sessionStorage.setItem(
      recoveryKey,
      JSON.stringify({
        data: JSON.parse(snapshot()),
        editingDraft: editingDraft.value,
        savedSnapshot: savedSnapshot.value,
        expiresAt: Date.now() + 30 * 60 * 1000
      })
    )
    recoveryError.value = false
  } catch {
    recoveryError.value = true
  }
}
function restoreUpdate() {
  const draft = recoveredUpdate.value
  if (!draft) return
  for (const key of ['title', 'excerpt', 'body', 'feedbackIds'])
    updateForm[key] = draft.data[key]
  editingDraft.value = props.updates.some(
    (item) => item.publicId === draft.editingDraft && item.status === 'draft'
  )
    ? draft.editingDraft
    : null
  savedSnapshot.value = editingDraft.value
    ? draft.savedSnapshot
    : JSON.stringify({ title: '', excerpt: '', body: '', feedbackIds: [] })
  recoveredUpdate.value = null
  selectedView.value = 'updates'
  persistUpdate()
}
function requestUpdateAction(action) {
  if (updateForm.processing) return
  if (hasUpdateChanges.value || recoveredUpdate.value)
    pendingUpdateAction.value = action
  else action()
}
function discardUpdateAndContinue() {
  const action = pendingUpdateAction.value
  pendingUpdateAction.value = null
  clearDraft()
  allowUpdateVisit = true
  try {
    action?.()
  } finally {
    allowUpdateVisit = false
  }
}
function beforeUpdateUnload(event) {
  persistUpdate()
  if (hasUpdateChanges.value) {
    event.preventDefault()
    event.returnValue = ''
  }
}
watch(snapshot, () => {
  clearTimeout(recoveryTimer)
  if (hasUpdateChanges.value) recoveryTimer = setTimeout(persistUpdate, 300)
  else if (!recoveredUpdate.value) clearRecovery()
})

function loadDraft(item) {
  if (item.status !== 'draft') return
  clearRecovery()
  saveNotice.value = ''
  editingDraft.value = item.publicId
  updateForm.clearErrors()
  updateForm.title = item.title
  updateForm.excerpt = item.excerpt
  updateForm.body = item.body
  updateForm.feedbackIds = item.linkedFeedback.map(
    (feedback) => feedback.publicId
  )
  updateForm.publish = false
  savedSnapshot.value = snapshot()
  nextTick(() => document.getElementById('bearing-update-title')?.focus())
}

function editDraft(item) {
  requestUpdateAction(() => loadDraft(item))
}
function clearDraft() {
  clearRecovery()
  saveNotice.value = ''
  editingDraft.value = null
  updateForm.reset()
  updateForm.clearErrors()
  savedSnapshot.value = snapshot()
}

function save() {
  form.patch(bearingPath.value, { preserveScroll: true })
}

function toggle(field) {
  form[field] = !form[field]
}

function addCategory() {
  if (form.feedbackCategories.length >= 6) return
  form.feedbackCategories.push({
    key: `category_${crypto.randomUUID().slice(0, 8)}`,
    label: 'New category',
    active: true
  })
}

function moveCategory(index, offset) {
  const nextIndex = index + offset
  if (nextIndex < 0 || nextIndex >= form.feedbackCategories.length) return
  const [category] = form.feedbackCategories.splice(index, 1)
  form.feedbackCategories.splice(nextIndex, 0, category)
}

function toggleCategory(category) {
  const activeCount = form.feedbackCategories.filter(
    (item) => item.active
  ).length
  if (category.active && activeCount === 1) return
  category.active = !category.active
}

const feedbackToDelete = ref(null)
const deletingFeedback = ref(false)
const displayedFeedback = computed(() =>
  props.focusedFeedback ? [props.focusedFeedback] : props.feedback
)
function feedbackLink(item) {
  return `${bearingPath.value}?view=feedback&publicId=${encodeURIComponent(
    item.publicId
  )}`
}
function deleteFeedback() {
  if (!feedbackToDelete.value || deletingFeedback.value) return
  deletingFeedback.value = true
  router.delete(
    `${bearingPath.value}/feedback/${feedbackToDelete.value.publicId}`,
    {
      preserveScroll: true,
      onSuccess: () => {
        feedbackToDelete.value = null
      },
      onFinish: () => {
        deletingFeedback.value = false
      }
    }
  )
}

function moveFeedback(item, status) {
  router.patch(
    `${bearingPath.value}/feedback/${item.publicId}`,
    { status },
    { preserveScroll: true }
  )
}

function saveUpdate(publish) {
  if (updateForm.processing || deletingDraft.value || recoveredUpdate.value)
    return
  const submitted = snapshot()
  const submittedId = editingDraft.value
  saveNotice.value = ''
  updateForm.publish = publish
  const path = editingDraft.value
    ? `${bearingPath.value}/updates/${editingDraft.value}`
    : `${bearingPath.value}/updates`
  updateForm[editingDraft.value ? 'patch' : 'post'](path, {
    preserveScroll: true,
    onHttpException: (response) => {
      // Inertia error pages otherwise navigate to the write-only URL and run
      // onSuccess when they have no validation errors. Keep this composer alive.
      const message =
        response.data?.component === 'errors/status'
          ? response.data.props?.message
          : null
      updateForm.setError(
        'update',
        `The save could not be confirmed (${response.status}). ${
          typeof message === 'string'
            ? message
            : 'Your edits are still here. Try again.'
        }`
      )
      persistUpdate()
      return false
    },
    onNetworkError: () => {
      updateForm.setError(
        'update',
        'The connection was interrupted before the save was confirmed. Your edits are still here. Try again.'
      )
      persistUpdate()
      return false
    },
    onSuccess: (page) => {
      if (snapshot() === submitted) {
        clearDraft()
        return
      }
      savedSnapshot.value = submitted
      editingDraft.value = publish
        ? null
        : submittedId || page.props.flash?.bearingSavedUpdateId || null
      if (publish)
        savedSnapshot.value = JSON.stringify({
          title: '',
          excerpt: '',
          body: '',
          feedbackIds: []
        })
      saveNotice.value = publish
        ? 'Update published. Your newer edits are kept here as a new update.'
        : 'Draft saved. Your newer edits are still unsaved.'
      persistUpdate()
    }
  })
}

function deleteDraft() {
  if (!draftToDelete.value || deletingDraft.value || updateForm.processing)
    return
  const publicId = draftToDelete.value.publicId
  deletingDraft.value = true
  router.delete(`${bearingPath.value}/updates/${publicId}`, {
    preserveScroll: true,
    onSuccess: () => {
      if (editingDraft.value === publicId) clearDraft()
      draftToDelete.value = null
    },
    onFinish: () => {
      deletingDraft.value = false
    }
  })
}

function publishUpdate(item) {
  router.post(
    `${bearingPath.value}/updates/${item.publicId}/publish`,
    {},
    { preserveScroll: true }
  )
}

function roadmapLabel(status) {
  return {
    planned: 'Planned',
    in_progress: 'In progress',
    shipped: 'Shipped'
  }[status]
}

function selectView(view) {
  selectedView.value = view
}

function revealSelectedTab() {
  nextTick(() => {
    tablist.value
      ?.querySelector(`#bearing-tab-${selectedView.value}`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  })
}

async function copyPublicUrl(surface) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(surface.url)
    } else {
      const field = document.createElement('textarea')
      field.value = surface.url
      field.setAttribute('readonly', '')
      field.style.position = 'fixed'
      field.style.opacity = '0'
      document.body.appendChild(field)
      field.select()
      const copied = document.execCommand('copy')
      field.remove()
      if (!copied) throw new Error('Copy is unavailable')
    }

    copiedSurface.value = surface.key
    window.clearTimeout(copyResetTimer)
    copyResetTimer = window.setTimeout(() => {
      copiedSurface.value = null
    }, 2200)
  } catch {
    copiedSurface.value = null
  }
}

function publicUrlPath(url) {
  try {
    const parsed = new URL(url)
    return `${parsed.host}${parsed.pathname}`
  } catch {
    return url
  }
}

watch(selectedView, revealSelectedTab)
onMounted(() => {
  try {
    const draft = JSON.parse(sessionStorage.getItem(recoveryKey) || 'null')
    if (
      draft?.expiresAt > Date.now() &&
      typeof draft.savedSnapshot === 'string' &&
      draft.data &&
      ['title', 'excerpt', 'body'].every(
        (key) => typeof draft.data[key] === 'string'
      ) &&
      Array.isArray(draft.data.feedbackIds) &&
      draft.data.feedbackIds.every((id) => typeof id === 'string') &&
      (draft.editingDraft === null || typeof draft.editingDraft === 'string')
    )
      recoveredUpdate.value = draft
    else clearRecovery()
  } catch {
    clearRecovery()
  }
  window.addEventListener('beforeunload', beforeUpdateUnload)
  removeUpdateGuard = router.on('before', (event) => {
    const visit = event.detail.visit
    if (
      allowUpdateVisit ||
      visit.method !== 'get' ||
      (!hasUpdateChanges.value && !recoveredUpdate.value)
    )
      return
    event.preventDefault()
    persistUpdate()
    pendingUpdateAction.value = () => router.visit(visit.url, { ...visit })
  })
  revealSelectedTab()
  window.addEventListener('resize', revealSelectedTab)
})
onUnmounted(() => {
  persistUpdate()
  window.removeEventListener('beforeunload', beforeUpdateUnload)
  removeUpdateGuard?.()
  window.removeEventListener('resize', revealSelectedTab)
  window.clearTimeout(copyResetTimer)
})
</script>

<template>
  <Head :title="`Bearing - ${app.name} | Slipway`"></Head>
  <div class="flex min-h-full flex-col">
    <header
      class="flex items-center justify-between border-b border-gray-200 py-4 pl-4 pr-4 dark:border-gray-800 sm:pr-8"
    >
      <div class="flex min-w-0 items-center gap-3">
        <button
          type="button"
          class="rounded-md p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white md:hidden"
          aria-label="Open navigation"
          @click="toggleMobileMenu"
        >
          <SidebarOpen class="h-5 w-5" />
        </button>
        <button
          type="button"
          class="hidden text-gray-400 dark:text-gray-500 md:block"
          :aria-label="sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'"
          @click="toggleSidebar"
        >
          <SidebarOpen v-if="sidebarCollapsed" class="h-5 w-5" />
          <SidebarClose v-else class="h-5 w-5" />
        </button>
        <Breadcrumb
          :items="[
            { label: 'projects', href: '/' },
            {
              label: project.name.toLowerCase(),
              href: `/projects/${project.slug}`
            },
            {
              label: environment.name.toLowerCase(),
              href: `/projects/${project.slug}/environments/${environment.slug}`
            },
            { label: app.name.toLowerCase(), href: basePath },
            { label: 'bearing' }
          ]"
        />
      </div>

      <div class="ml-auto shrink-0 pl-2"><AppNavbarVersion /></div>
    </header>

    <main
      class="flex-1 px-4 py-8 text-gray-950 dark:text-white sm:px-8 sm:py-12"
    >
      <Alert v-if="recoveredUpdate" role="status" class="mb-5">
        An unsaved update is available in this tab (kept for 30 minutes).
        <button type="button" class="ml-3 underline" @click="restoreUpdate">
          Restore update
        </button>
        <button type="button" class="ml-3 underline" @click="clearRecovery">
          Discard update
        </button>
      </Alert>
      <Alert v-if="recoveryError" role="alert" class="mb-5"
        >Draft recovery is unavailable in this browser. Save your work before
        leaving.</Alert
      >
      <Tabs
        v-model="selectedView"
        aria-label="Bearing sections"
        class="mx-auto max-w-6xl"
      >
        <div
          class="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between"
        >
          <div>
            <div class="flex items-center gap-2.5">
              <h1
                class="text-2xl font-semibold tracking-tight text-gray-950 dark:text-white"
              >
                Bearing
              </h1>
              <span
                :class="[
                  'inline-flex items-center gap-1.5 text-xs font-medium',
                  form.enabled
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-gray-500 dark:text-gray-400'
                ]"
              >
                <span
                  :class="[
                    'h-1.5 w-1.5 rounded-full',
                    form.enabled ? 'bg-emerald-500' : 'bg-gray-400'
                  ]"
                ></span>
                {{ form.enabled ? 'Live' : 'Off' }}
              </span>
            </div>
            <p
              class="mt-1 max-w-xl text-sm leading-6 text-gray-500 dark:text-gray-400"
            >
              Feedback and updates for {{ app.name }}.
            </p>
          </div>
          <button
            v-if="selectedView === 'settings'"
            type="button"
            data-test="save-bearing-settings"
            :disabled="!form.isDirty || form.processing"
            class="min-h-10 disabled:opacity-35 inline-flex shrink-0 items-center justify-center rounded-lg bg-gray-950 px-4 text-sm font-medium text-white transition hover:bg-gray-800 disabled:cursor-not-allowed dark:bg-white dark:text-gray-950 dark:hover:bg-gray-100"
            @click="save"
          >
            {{ form.processing ? 'Saving…' : 'Save changes' }}
          </button>
        </div>

        <Alert
          v-if="form.enabled && !hookDetected"
          class="mt-8 rounded-xl bg-amber-50 px-4 py-3 text-inherit dark:bg-amber-950/30"
          role="note"
        >
          <p class="text-sm font-medium text-amber-900 dark:text-amber-200">
            Update sails-hook-slipway, then redeploy this app.
          </p>
          <p class="mt-1 text-sm leading-6 text-amber-700 dark:text-amber-300">
            Public pages can be prepared now. The compatible hook will add the
            signed-in participant handshake and optional in-app widget.
          </p>
        </Alert>

        <div
          ref="tablist"
          data-slot="tabs-list"
          class="mt-10 flex items-center gap-7 overflow-x-auto"
        >
          <button
            v-for="item in navItems"
            :id="`bearing-tab-${item[0]}`"
            :key="item[0]"
            type="button"
            :data-value="item[0]"
            :aria-controls="`bearing-panel-${item[0]}`"
            :class="[
              'min-h-11 shrink-0 border-b-2 px-0.5 pb-3 pt-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 dark:focus-visible:ring-gray-600',
              selectedView === item[0]
                ? 'border-gray-950 text-gray-950 dark:border-white dark:text-white'
                : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-900 dark:text-gray-400 dark:hover:border-gray-600 dark:hover:text-white'
            ]"
          >
            {{ item[1] }}
          </button>
        </div>

        <section
          v-if="selectedView === 'feedback'"
          id="bearing-panel-feedback"
          data-slot="tab-panel"
          data-value="feedback"
          class="mt-10 max-w-5xl"
        >
          <div class="flex items-end justify-between gap-4">
            <div>
              <h2 class="text-base font-semibold">Review feedback</h2>
              <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Customer requests from this app.
              </p>
            </div>
            <span
              v-if="!focusedFeedback"
              class="hidden shrink-0 text-sm text-gray-400 sm:inline"
              >{{
                feedback.length === 100
                  ? 'Latest 100 requests'
                  : `${feedback.length} requests`
              }}</span
            >
          </div>
          <Link
            v-if="focusedFeedback"
            :href="`${bearingPath}?view=feedback`"
            class="mt-4 inline-block text-sm underline"
            >Back to feedback</Link
          >
          <div :class="focusedFeedback ? 'mt-8' : 'mt-9 space-y-10'">
            <article v-for="item in displayedFeedback" :key="item.publicId">
              <div
                :class="
                  focusedFeedback
                    ? 'grid gap-10 lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-14'
                    : 'flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between'
                "
              >
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2">
                    <h3
                      class="font-semibold tracking-tight"
                      :class="focusedFeedback ? 'text-2xl' : 'text-base'"
                    >
                      <Link
                        :href="feedbackLink(item)"
                        class="hover:underline"
                        >{{ item.title }}</Link
                      >
                    </h3>
                    <span v-if="!focusedFeedback" class="text-xs text-gray-400"
                      >▲ {{ item.voteCount }}</span
                    >
                  </div>
                  <p
                    v-if="item.details"
                    class="mt-2 whitespace-pre-wrap break-words leading-6 text-gray-500 dark:text-gray-400"
                    :class="[
                      focusedFeedback ? 'text-base' : 'text-sm',
                      { 'line-clamp-2': !focusedFeedback }
                    ]"
                  >
                    {{ item.details }}
                  </p>
                  <p class="mt-2 text-xs text-gray-400">
                    {{ item.authorName }} · {{ item.category }}
                  </p>
                  <div
                    v-if="item.images?.length"
                    class="mt-5 flex flex-wrap gap-3"
                  >
                    <a
                      v-for="(image, index) in item.images"
                      :key="image.url"
                      :href="image.url"
                      target="_blank"
                      rel="noreferrer"
                    >
                      <img
                        :src="image.url"
                        :alt="`${item.title} — image ${index + 1}`"
                        class="rounded-lg"
                        :class="
                          focusedFeedback
                            ? 'max-h-96 max-w-full object-contain'
                            : 'h-24 w-36 object-cover'
                        "
                      />
                    </a>
                  </div>
                </div>
                <div
                  :class="
                    focusedFeedback
                      ? 'flex flex-col items-start gap-8'
                      : 'flex shrink-0 items-center gap-3'
                  "
                >
                  <div v-if="focusedFeedback">
                    <p
                      class="text-xs font-medium text-gray-500 dark:text-gray-400"
                    >
                      Votes
                    </p>
                    <p class="mt-1 text-2xl font-semibold tabular-nums">
                      {{ item.voteCount }}
                    </p>
                  </div>
                  <label>
                    <span
                      :class="
                        focusedFeedback
                          ? 'mb-2 block text-xs font-medium text-gray-500 dark:text-gray-400'
                          : 'sr-only'
                      "
                      >{{
                        focusedFeedback ? 'Status' : `Status for ${item.title}`
                      }}</span
                    >
                    <BareSelect
                      :model-value="item.status"
                      :options="[
                        { value: 'reviewing', label: 'Reviewing' },
                        { value: 'planned', label: 'Planned' },
                        { value: 'in_progress', label: 'In progress' },
                        { value: 'shipped', label: 'Shipped' },
                        { value: 'closed', label: 'Closed' }
                      ]"
                      class="min-h-10 px-1 text-sm"
                      @change="moveFeedback(item, $event)"
                    />
                  </label>
                  <button
                    v-if="focusedFeedback"
                    type="button"
                    class="text-sm text-red-600 hover:underline"
                    :aria-label="`Delete ${item.title}`"
                    @click="feedbackToDelete = item"
                  >
                    Delete feedback
                  </button>
                </div>
              </div>
            </article>
            <p
              v-if="!feedback.length"
              class="py-14 text-center text-sm text-gray-400"
            >
              No feedback yet.
            </p>
          </div>
        </section>

        <section
          v-else-if="selectedView === 'roadmap'"
          id="bearing-panel-roadmap"
          data-slot="tab-panel"
          data-value="roadmap"
          class="mt-10"
        >
          <div class="grid gap-8 lg:grid-cols-3 lg:gap-10">
            <section v-for="group in roadmapGroups" :key="group.status">
              <div class="flex items-center justify-between">
                <h2 class="text-base font-semibold tracking-tight">
                  {{ roadmapLabel(group.status) }}
                </h2>
                <span class="text-xs text-gray-400">{{
                  group.items.length
                }}</span>
              </div>
              <div class="mt-5 space-y-5">
                <article
                  v-for="item in group.items"
                  :key="item.publicId"
                  class="py-1"
                >
                  <h3 class="text-sm font-medium leading-6">
                    <Link :href="feedbackLink(item)" class="hover:underline">{{
                      item.title
                    }}</Link>
                  </h3>
                  <p class="mt-2 text-xs text-gray-400">
                    ▲ {{ item.voteCount }}
                  </p>
                </article>
                <p
                  v-if="!group.items.length"
                  class="py-4 text-xs text-gray-400"
                >
                  Nothing here.
                </p>
              </div>
            </section>
          </div>
        </section>

        <section
          v-else-if="selectedView === 'updates'"
          id="bearing-panel-updates"
          data-slot="tab-panel"
          data-value="updates"
          class="mt-10 max-w-3xl"
        >
          <p v-if="saveNotice" role="status" class="mb-5 text-sm">
            {{ saveNotice }}
          </p>
          <form class="space-y-5" @submit.prevent="saveUpdate(false)">
            <fieldset
              :disabled="Boolean(recoveredUpdate)"
              :inert="Boolean(recoveredUpdate)"
              class="min-w-0 space-y-5"
            >
              <div>
                <div class="flex items-center justify-between gap-4">
                  <h2 class="text-base font-semibold">
                    {{ editingDraft ? 'Edit draft' : 'Write an update' }}
                  </h2>
                  <div v-if="editingDraft" class="flex items-center gap-3">
                    <button
                      type="button"
                      class="text-sm text-gray-500 hover:text-gray-950 dark:hover:text-white"
                      :disabled="updateForm.processing"
                      @click="requestUpdateAction(clearDraft)"
                    >
                      New update
                    </button>
                    <ActionMenu
                      :items="[
                        {
                          key: 'delete',
                          label: 'Delete draft',
                          destructive: true
                        }
                      ]"
                      label="Draft actions"
                      :disabled="updateForm.processing"
                      test-id="bearing-draft-actions"
                      @select="
                        draftToDelete = updates.find(
                          (item) => item.publicId === editingDraft
                        )
                      "
                    />
                  </div>
                </div>
                <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  Publishing also marks every linked request as shipped.
                </p>
              </div>
              <div>
                <label for="bearing-update-title" class="sr-only">
                  Update title
                </label>
                <Input
                  id="bearing-update-title"
                  v-model="updateForm.title"
                  required
                  maxlength="140"
                  placeholder="What shipped?"
                  class="focus:border-brand min-h-12 dark:focus:border-brand w-full rounded-none border-0 border-b border-dashed border-gray-200 bg-transparent px-0 text-xl font-semibold text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-0 disabled:opacity-50 dark:border-gray-700 dark:text-white dark:placeholder-gray-500"
                />
              </div>
              <div>
                <label for="bearing-update-excerpt" class="sr-only">
                  Update summary
                </label>
                <Input
                  id="bearing-update-excerpt"
                  v-model="updateForm.excerpt"
                  required
                  maxlength="280"
                  placeholder="A useful one-line summary"
                  class="focus:border-brand min-h-11 dark:focus:border-brand w-full rounded-none border-0 border-b border-dashed border-gray-200 bg-transparent px-0 text-sm text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-0 disabled:opacity-50 dark:border-gray-700 dark:text-white dark:placeholder-gray-500"
                />
              </div>
              <div>
                <p
                  id="bearing-update-body-label"
                  class="mb-1 text-xs font-medium text-gray-500 dark:text-gray-400"
                >
                  Update body
                </p>
                <MarkdownEditor
                  v-model="updateForm.body"
                  variant="field"
                  editor-id="bearing-update-body"
                  :uploads-configured="uploadsConfigured"
                  :upload-url="updateImageUploadPath"
                  show-upload-control
                  aria-labelledby="bearing-update-body-label"
                  placeholder="Tell customers what changed and why it matters."
                  required
                  deny-raw-html
                />
                <p
                  v-if="!uploadsConfigured"
                  class="mt-2 text-xs text-gray-500 dark:text-gray-400"
                >
                  Images need public file storage.
                  <Link
                    href="/settings/uploads"
                    class="font-medium text-gray-900 underline decoration-dotted underline-offset-4 dark:text-white"
                  >
                    Finish setup
                  </Link>
                </p>
              </div>
              <Alert
                v-if="updateForm.errors.update || updateForm.errors.feedbackIds"
                role="alert"
                class="border border-red-200 bg-red-50 text-sm text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200"
              >
                {{ updateForm.errors.update || updateForm.errors.feedbackIds }}
              </Alert>
              <fieldset v-if="feedback.length" class="min-w-0">
                <legend class="text-xs font-medium text-gray-500">
                  Delivered feedback
                </legend>
                <div class="mt-3 flex max-h-36 flex-wrap gap-2 overflow-y-auto">
                  <label
                    v-for="item in feedback"
                    :key="item.publicId"
                    class="has-[:checked]:bg-gray-950 has-[:checked]:text-white dark:has-[:checked]:bg-white dark:has-[:checked]:text-gray-950 relative max-w-full cursor-pointer break-words rounded-full bg-gray-50 px-3 py-2 text-xs focus-within:ring-2 focus-within:ring-gray-400 dark:bg-gray-900 dark:focus-within:ring-gray-600"
                  >
                    <Checkbox
                      v-model="updateForm.feedbackIds"
                      class="sr-only"
                      :value="item.publicId"
                    />
                    {{ item.title }}
                  </label>
                </div>
              </fieldset>
              <div class="flex gap-2">
                <button
                  type="submit"
                  :disabled="
                    updateForm.processing ||
                    !updateForm.title ||
                    !updateForm.excerpt ||
                    !updateForm.body
                  "
                  class="min-h-10 disabled:opacity-35 rounded-lg bg-gray-100 px-4 text-sm font-medium dark:bg-gray-800"
                >
                  {{ editingDraft ? 'Save changes' : 'Save draft' }}
                </button>
                <button
                  type="button"
                  :disabled="
                    updateForm.processing ||
                    !updateForm.title ||
                    !updateForm.excerpt ||
                    !updateForm.body
                  "
                  class="min-h-10 disabled:opacity-35 rounded-lg bg-gray-950 px-4 text-sm font-medium text-white dark:bg-white dark:text-gray-950"
                  @click="saveUpdate(true)"
                >
                  Publish update
                </button>
              </div>
            </fieldset>
          </form>
          <div class="mt-12 space-y-10">
            <article v-for="item in updates" :key="item.publicId">
              <div class="flex items-start justify-between gap-4">
                <button
                  v-if="item.status === 'draft'"
                  type="button"
                  class="min-w-0 flex-1 text-left focus-visible:rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-950 dark:focus-visible:outline-white"
                  :aria-label="`Edit draft ${item.title}`"
                  @click="editDraft(item)"
                >
                  <span
                    class="block text-xs font-medium uppercase tracking-wider text-gray-400"
                    >Draft</span
                  >
                  <span class="mt-1 block font-medium hover:underline">{{
                    item.title
                  }}</span>
                  <span
                    class="mt-1 block text-sm text-gray-500 dark:text-gray-400"
                    >{{ item.excerpt }}</span
                  >
                </button>
                <div v-else>
                  <p
                    class="text-xs font-medium uppercase tracking-wider text-gray-400"
                  >
                    {{ item.status }}
                  </p>
                  <h3 class="mt-1 font-medium">{{ item.title }}</h3>
                  <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
                    {{ item.excerpt }}
                  </p>
                </div>
                <button
                  v-if="item.status === 'draft'"
                  type="button"
                  class="min-h-10 shrink-0 rounded-lg px-3 text-sm font-medium hover:bg-gray-100 dark:hover:bg-gray-800"
                  @click="publishUpdate(item)"
                >
                  Publish
                </button>
              </div>
            </article>
          </div>
        </section>

        <form
          v-else
          id="bearing-panel-settings"
          data-slot="tab-panel"
          data-value="settings"
          class="mt-10 max-w-3xl space-y-12"
          @submit.prevent="save"
        >
          <Link
            :href="`${basePath}/appearance`"
            class="mb-8 flex items-center justify-between border-b border-gray-200 pb-5 dark:border-gray-800"
            ><span
              ><span class="block text-sm font-medium">App appearance</span
              ><span class="mt-1 block text-sm text-gray-500"
                >Brand Bearing with your name, logos and colours.</span
              ></span
            ><span aria-hidden="true">→</span></Link
          >

          <section aria-labelledby="bearing-availability-heading">
            <div>
              <h2
                id="bearing-availability-heading"
                class="text-sm font-semibold text-gray-950 dark:text-white"
              >
                Availability
              </h2>
              <p
                class="mt-1 text-sm leading-6 text-gray-500 dark:text-gray-400"
              >
                Keep the whole feedback loop under one app-level switch.
              </p>
            </div>

            <div class="mt-5 space-y-3">
              <div
                class="flex items-start justify-between gap-6 rounded-xl bg-gray-50 px-4 py-4 dark:bg-gray-900"
              >
                <div>
                  <p class="text-sm font-medium text-gray-950 dark:text-white">
                    Bearing
                  </p>
                  <p
                    class="mt-1 text-sm leading-6 text-gray-500 dark:text-gray-400"
                  >
                    Publish Feedback, Roadmap, and Updates for this app.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  data-test="bearing-enabled"
                  :aria-checked="form.enabled"
                  aria-label="Enable Bearing"
                  :class="[
                    'relative mt-0.5 inline-flex h-6 w-10 shrink-0 rounded-full p-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950',
                    form.enabled
                      ? 'bg-gray-950 dark:bg-white'
                      : 'bg-gray-300 dark:bg-gray-700'
                  ]"
                  @click="toggle('enabled')"
                >
                  <span
                    :class="[
                      'h-5 w-5 rounded-full bg-white shadow-sm transition dark:bg-gray-950',
                      form.enabled ? 'translate-x-4' : 'translate-x-0'
                    ]"
                  ></span>
                </button>
              </div>

              <div
                class="flex items-start justify-between gap-6 rounded-xl px-4 py-4"
              >
                <div>
                  <p class="text-sm font-medium text-gray-950 dark:text-white">
                    Accept new feedback
                  </p>
                  <p
                    class="mt-1 text-sm leading-6 text-gray-500 dark:text-gray-400"
                  >
                    Pause submissions without hiding anything already shared.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  :aria-checked="form.acceptFeedback"
                  aria-label="Accept new feedback"
                  :class="[
                    'relative mt-0.5 inline-flex h-6 w-10 shrink-0 rounded-full p-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950',
                    form.acceptFeedback
                      ? 'bg-gray-950 dark:bg-white'
                      : 'bg-gray-300 dark:bg-gray-700'
                  ]"
                  @click="toggle('acceptFeedback')"
                >
                  <span
                    :class="[
                      'h-5 w-5 rounded-full bg-white shadow-sm transition dark:bg-gray-950',
                      form.acceptFeedback ? 'translate-x-4' : 'translate-x-0'
                    ]"
                  ></span>
                </button>
              </div>
            </div>
          </section>

          <fieldset>
            <legend class="text-sm font-semibold text-gray-950 dark:text-white">
              Participation
            </legend>
            <p class="mt-1 text-sm leading-6 text-gray-500 dark:text-gray-400">
              Choose who can submit and vote. Public pages remain readable by
              everyone.
            </p>

            <div class="mt-5 grid gap-3 sm:grid-cols-2">
              <label
                :class="[
                  'relative cursor-pointer rounded-xl p-4 transition focus-within:ring-2 focus-within:ring-gray-400 focus-within:ring-offset-2 dark:focus-within:ring-offset-gray-950',
                  !form.allowAnonymousParticipation
                    ? 'bg-gray-950 text-white shadow-sm dark:bg-white dark:text-gray-950'
                    : 'bg-gray-50 text-gray-950 hover:bg-gray-100 dark:bg-gray-900 dark:text-white dark:hover:bg-gray-800'
                ]"
              >
                <Radio
                  v-model="form.allowAnonymousParticipation"
                  class="sr-only"
                  name="bearing-participation"
                  :value="false"
                />
                <span class="flex items-center justify-between gap-3">
                  <span class="text-sm font-medium">Logged-in users only</span>
                  <span
                    :class="[
                      'rounded-full px-2 py-0.5 text-[11px] font-medium',
                      !form.allowAnonymousParticipation
                        ? 'bg-white/15 text-white dark:bg-gray-950/10 dark:text-gray-700'
                        : 'bg-gray-200 text-gray-600 dark:bg-gray-800 dark:text-gray-400'
                    ]"
                  >
                    Recommended
                  </span>
                </span>
                <span
                  :class="[
                    'mt-2 block text-sm leading-6',
                    !form.allowAnonymousParticipation
                      ? 'text-gray-300 dark:text-gray-600'
                      : 'text-gray-500 dark:text-gray-400'
                  ]"
                >
                  Use {{ app.name }}'s existing account. Every submission and
                  vote has a person behind it.
                </span>
              </label>

              <label
                :class="[
                  'relative cursor-pointer rounded-xl p-4 transition focus-within:ring-2 focus-within:ring-gray-400 focus-within:ring-offset-2 dark:focus-within:ring-offset-gray-950',
                  form.allowAnonymousParticipation
                    ? 'bg-gray-950 text-white shadow-sm dark:bg-white dark:text-gray-950'
                    : 'bg-gray-50 text-gray-950 hover:bg-gray-100 dark:bg-gray-900 dark:text-white dark:hover:bg-gray-800'
                ]"
              >
                <Radio
                  v-model="form.allowAnonymousParticipation"
                  class="sr-only"
                  name="bearing-participation"
                  :value="true"
                />
                <span class="block text-sm font-medium">Anyone</span>
                <span
                  :class="[
                    'mt-2 block text-sm leading-6',
                    form.allowAnonymousParticipation
                      ? 'text-gray-300 dark:text-gray-600'
                      : 'text-gray-500 dark:text-gray-400'
                  ]"
                >
                  Anyone can participate. Activity from signed-in users stays
                  attached to their account; everyone else appears as Anonymous.
                </span>
              </label>
            </div>
          </fieldset>

          <section aria-labelledby="bearing-categories-heading">
            <div class="flex items-start justify-between gap-5">
              <div>
                <h2
                  id="bearing-categories-heading"
                  class="text-sm font-semibold text-gray-950 dark:text-white"
                >
                  Feedback categories
                </h2>
                <p
                  class="mt-1 text-sm leading-6 text-gray-500 dark:text-gray-400"
                >
                  Start with Feature and Bug, then shape the language around
                  {{ app.name }}.
                </p>
              </div>
              <button
                type="button"
                :disabled="form.feedbackCategories.length >= 6"
                class="min-h-10 disabled:opacity-35 shrink-0 rounded-lg px-3 text-sm font-medium text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed dark:text-gray-300 dark:hover:bg-gray-800"
                @click="addCategory"
              >
                Add category
              </button>
            </div>

            <div class="mt-5 space-y-2">
              <div
                v-for="(category, index) in form.feedbackCategories"
                :key="category.key"
                class="flex items-center gap-3 rounded-xl bg-gray-50 px-4 py-3 dark:bg-gray-900"
              >
                <span
                  class="h-2 w-2 shrink-0 rounded-full"
                  :class="
                    category.active
                      ? 'bg-gray-950 dark:bg-white'
                      : 'bg-gray-300 dark:bg-gray-700'
                  "
                  aria-hidden="true"
                ></span>
                <label class="min-w-0 flex-1">
                  <span class="sr-only">Category name</span>
                  <Input
                    v-model="category.label"
                    type="text"
                    maxlength="24"
                    class="focus:border-brand min-h-10 dark:focus:border-brand w-full rounded-none border-0 border-b border-dashed border-gray-200 bg-transparent px-0 text-sm font-medium text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-0 disabled:opacity-50 dark:border-gray-700 dark:text-white dark:placeholder-gray-500"
                  />
                </label>
                <div class="flex items-center gap-1">
                  <button
                    type="button"
                    :disabled="index === 0"
                    class="flex h-10 w-10 items-center justify-center rounded-lg text-gray-400 hover:bg-white hover:text-gray-700 disabled:opacity-25 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                    :aria-label="`Move ${category.label} up`"
                    @click="moveCategory(index, -1)"
                  >
                    <span aria-hidden="true">↑</span>
                  </button>
                  <button
                    type="button"
                    :disabled="index === form.feedbackCategories.length - 1"
                    class="flex h-10 w-10 items-center justify-center rounded-lg text-gray-400 hover:bg-white hover:text-gray-700 disabled:opacity-25 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                    :aria-label="`Move ${category.label} down`"
                    @click="moveCategory(index, 1)"
                  >
                    <span aria-hidden="true">↓</span>
                  </button>
                  <button
                    type="button"
                    class="min-h-10 rounded-lg px-2 text-xs font-medium text-gray-500 hover:bg-white hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white"
                    @click="toggleCategory(category)"
                  >
                    {{ category.active ? 'Archive' : 'Restore' }}
                  </button>
                </div>
              </div>
            </div>
            <p class="mt-3 text-xs leading-5 text-gray-400">
              Archived categories stay on existing feedback but disappear from
              the submission form.
            </p>
          </section>

          <section aria-labelledby="bearing-pages-heading">
            <div>
              <h2
                id="bearing-pages-heading"
                class="text-sm font-semibold text-gray-950 dark:text-white"
              >
                Public pages
              </h2>
              <p
                class="mt-1 text-sm leading-6 text-gray-500 dark:text-gray-400"
              >
                Share these pages on {{ app.name }}. Roadmap and Updates can be
                published separately.
              </p>
            </div>

            <ul class="mt-5 space-y-5">
              <li
                v-for="surface in publicSurfaces"
                :key="surface.key"
                :data-test="`bearing-public-surface-${surface.key}`"
                class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4"
              >
                <div class="min-w-0 flex-1">
                  <p class="text-sm font-medium text-gray-950 dark:text-white">
                    {{ surface.label }}
                  </p>
                  <p
                    class="mt-1 truncate text-xs text-gray-500 dark:text-gray-400"
                    :title="surface.url"
                  >
                    {{ publicUrlPath(surface.url) }}
                  </p>
                </div>
                <div class="flex shrink-0 items-center gap-1">
                  <template v-if="surface.enabled">
                    <button
                      type="button"
                      class="size-10 inline-flex items-center justify-center rounded-md text-gray-500 hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-950 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white dark:focus-visible:ring-white"
                      :aria-label="`${
                        copiedSurface === surface.key ? 'Copied' : 'Copy'
                      } ${surface.label} link`"
                      :title="`${
                        copiedSurface === surface.key ? 'Copied' : 'Copy'
                      } ${surface.label} link`"
                      @click="copyPublicUrl(surface)"
                    >
                      <Check
                        v-if="copiedSurface === surface.key"
                        class="size-4 text-emerald-600 dark:text-emerald-400"
                      />
                      <Copy v-else class="size-4" />
                    </button>
                    <a
                      :href="surface.url"
                      target="_blank"
                      rel="noreferrer"
                      class="size-10 inline-flex items-center justify-center rounded-md text-gray-700 hover:bg-gray-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-950 dark:text-gray-200 dark:hover:bg-gray-800 dark:focus-visible:ring-white"
                      :aria-label="`Open ${surface.label}`"
                      :title="`Open ${surface.label}`"
                    >
                      <ExternalLink class="size-4" />
                    </a>
                  </template>
                  <span v-else class="mr-2 text-xs text-gray-400"
                    >Not published</span
                  >
                  <button
                    v-if="surface.key !== 'feedback'"
                    type="button"
                    role="switch"
                    :aria-checked="
                      surface.key === 'roadmap'
                        ? form.showPublicRoadmap
                        : form.showPublicUpdates
                    "
                    :aria-label="`Show public ${surface.label.toLowerCase()}`"
                    :class="[
                      'relative ml-2 inline-flex h-6 w-10 shrink-0 rounded-full p-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950',
                      (
                        surface.key === 'roadmap'
                          ? form.showPublicRoadmap
                          : form.showPublicUpdates
                      )
                        ? 'bg-gray-950 dark:bg-white'
                        : 'bg-gray-300 dark:bg-gray-700'
                    ]"
                    @click="
                      toggle(
                        surface.key === 'roadmap'
                          ? 'showPublicRoadmap'
                          : 'showPublicUpdates'
                      )
                    "
                  >
                    <span
                      :class="[
                        'h-5 w-5 rounded-full bg-white shadow-sm transition dark:bg-gray-950',
                        (
                          surface.key === 'roadmap'
                            ? form.showPublicRoadmap
                            : form.showPublicUpdates
                        )
                          ? 'translate-x-4'
                          : 'translate-x-0'
                      ]"
                    ></span>
                  </button>
                </div>
              </li>
            </ul>
            <p class="sr-only" aria-live="polite">
              {{ copiedSurface ? `${copiedSurface} link copied.` : '' }}
            </p>
          </section>

          <section aria-labelledby="bearing-widget-heading">
            <div>
              <h2
                id="bearing-widget-heading"
                class="text-sm font-semibold text-gray-950 dark:text-white"
              >
                In-app widget
              </h2>
              <p
                class="mt-1 text-sm leading-6 text-gray-500 dark:text-gray-400"
              >
                A lazy in-app panel for feedback, roadmap, and updates. It stays
                out of the way until your app opens it or something new ships.
              </p>
            </div>

            <div
              class="mt-5 flex items-start justify-between gap-6 rounded-xl bg-gray-50 px-4 py-4 dark:bg-gray-900"
            >
              <div>
                <p class="text-sm font-medium text-gray-950 dark:text-white">
                  Show the widget
                </p>
                <p
                  class="mt-1 text-sm leading-6 text-gray-500 dark:text-gray-400"
                >
                  Host-app buttons can open it directly. Unseen updates add a
                  quiet lower-corner trigger until they are opened.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                :aria-checked="form.widgetEnabled"
                aria-label="Show the Bearing widget"
                :class="[
                  'relative mt-0.5 inline-flex h-6 w-10 shrink-0 rounded-full p-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-400 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-950',
                  form.widgetEnabled
                    ? 'bg-gray-950 dark:bg-white'
                    : 'bg-gray-300 dark:bg-gray-700'
                ]"
                @click="toggle('widgetEnabled')"
              >
                <span
                  :class="[
                    'h-5 w-5 rounded-full bg-white shadow-sm transition dark:bg-gray-950',
                    form.widgetEnabled ? 'translate-x-4' : 'translate-x-0'
                  ]"
                ></span>
              </button>
            </div>
          </section>

          <div class="flex items-center gap-3 pb-4">
            <button
              type="submit"
              :disabled="!form.isDirty || form.processing"
              class="min-h-10 disabled:opacity-35 inline-flex items-center justify-center rounded-lg bg-gray-950 px-4 text-sm font-medium text-white transition hover:bg-gray-800 disabled:cursor-not-allowed dark:bg-white dark:text-gray-950 dark:hover:bg-gray-100"
            >
              {{ form.processing ? 'Saving…' : 'Save changes' }}
            </button>
            <p
              v-if="form.recentlySuccessful"
              class="text-sm text-emerald-600 dark:text-emerald-400"
              role="status"
            >
              Saved.
            </p>
          </div>
        </form>
      </Tabs>
    </main>
  </div>
  <ConfirmModal
    :show="Boolean(pendingUpdateAction)"
    title="Unsaved changes"
    message="You have unsaved update changes. Keep editing to save them, or discard them and continue."
    confirm-label="Discard and continue"
    cancel-label="Keep editing"
    destructive
    :loading="updateForm.processing"
    @confirm="discardUpdateAndContinue"
    @cancel="pendingUpdateAction = null"
  />
  <ConfirmModal
    :show="Boolean(feedbackToDelete)"
    title="Delete feedback?"
    :message="`Delete “${
      feedbackToDelete?.title || ''
    }” and its votes and attachments? This cannot be undone.`"
    confirm-label="Delete feedback"
    destructive
    :loading="deletingFeedback"
    @confirm="deleteFeedback"
    @cancel="feedbackToDelete = null"
  />
  <ConfirmModal
    :show="Boolean(draftToDelete)"
    title="Delete draft?"
    :message="`Delete “${draftToDelete?.title || ''}”? This cannot be undone.`"
    confirm-label="Delete draft"
    destructive
    :loading="deletingDraft"
    @confirm="deleteDraft"
    @cancel="draftToDelete = null"
  />
</template>
