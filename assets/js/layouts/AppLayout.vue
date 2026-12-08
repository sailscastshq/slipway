<script setup>
import Wrench from '@/components/ui/icons/Wrench.vue'
import SignOut from '@/components/ui/icons/SignOut.vue'
import Settings from '@/components/ui/icons/Settings.vue'
import Refresh from '@/components/ui/icons/Refresh.vue'
import Plus from '@/components/ui/icons/Plus.vue'
import Heart from '@/components/ui/icons/Heart.vue'
import ChevronDown from '@/components/ui/icons/ChevronDown.vue'
import Check from '@/components/ui/icons/Check.vue'
import ChartBar from '@/components/ui/icons/ChartBar.vue'
import BookOpen from '@/components/ui/icons/BookOpen.vue'
import { Link, usePage, router } from '@inertiajs/vue3'
import { computed, ref, provide, onMounted, onUnmounted, watch } from 'vue'
import { useEventSource } from '@/composables/sse'
import { createDeploymentFaviconManager } from '@/lib/deployment-favicon.mjs'
import ToastContainer from '@/components/ToastContainer.vue'
import UpdateBanner from '@/components/UpdateBanner.vue'
import UpdateModal from '@/components/UpdateModal.vue'
import CommandPalette from '@/components/CommandPalette.vue'
import Avatar from '@/components/ui/avatar/Avatar.vue'
import Menu from '@/components/ui/menu/Menu.vue'
import Sheet from '@/components/ui/sheet/Sheet.vue'
import Sidebar from '@/components/ui/sidebar/Sidebar.vue'
import Badge from '@/components/ui/badge/Badge.vue'
import Folder from '@/components/ui/icons/Folder.vue'
import Search from '@/components/ui/icons/Search.vue'
import User from '@/components/ui/icons/User.vue'
import X from '@/components/ui/icons/X.vue'
import { createToast } from '@/composables/toast'
import { createHostCleanup } from '@/composables/host-cleanup'
import { useFlashToast } from '@/composables/flash-toast'
import {
  createServiceActions,
  provideServiceActions
} from '@/composables/service-actions'
import { createCommandPalette } from '@/composables/useCommandPalette'
import { useUpdateCheck } from '@/composables/useUpdateCheck'
import {
  LEGACY_LOCAL_STORAGE_KEYS,
  LOCAL_STORAGE_KEYS,
  readLocalStorageValue
} from '@/lib/localStorageKeys'

const page = usePage()
const loggedInUser = computed(() => page.props.loggedInUser)
const canManageInstance = computed(
  () => loggedInUser.value?.isGenesisUser === true
)

const currentPath = computed(() => page.url)

const isActive = (path) => {
  if (path === '/') {
    // Projects: active on home or any /projects/* path (but not /lookout sub-routes)
    return (
      currentPath.value === '/' ||
      (currentPath.value.startsWith('/projects') &&
        !currentPath.value.includes('/lookout'))
    )
  }
  if (path === '/lookout') {
    return (
      currentPath.value.startsWith('/lookout') ||
      currentPath.value.includes('/lookout')
    )
  }
  return currentPath.value.startsWith(path)
}

// Mobile menu state
const mobileMenuOpen = ref(false)
const mobileSheet = ref()
let desktopMediaQuery

const toggleMobileMenu = (event) => {
  if (mobileMenuOpen.value) {
    mobileSheet.value?.close()
    return
  }

  const invoker = event?.currentTarget ?? event
  if (mobileSheet.value) mobileSheet.value.showModal(invoker)
  else mobileMenuOpen.value = true
}

const closeMobileMenu = () => {
  if (mobileSheet.value) mobileSheet.value.close()
  else mobileMenuOpen.value = false
}

function handleMobileNavigation(event) {
  if (event.target.closest('a')) closeMobileMenu()
}

function handleDesktopViewport(event) {
  if (event.matches) closeMobileMenu()
}

function legacySidebarDefault() {
  if (typeof window === 'undefined') return true
  const saved = readLocalStorageValue(
    LOCAL_STORAGE_KEYS.sidebarCollapsed,
    LEGACY_LOCAL_STORAGE_KEYS.sidebarCollapsed
  )
  return saved !== 'true'
}

// Preserve the established page contract while Klean owns the durable state.
const desktopSidebar = ref()
const sidebarOpen = ref(true)
const sidebarCollapsed = computed(() => !sidebarOpen.value)
const defaultSidebarOpen = legacySidebarDefault()

const toggleSidebar = () => desktopSidebar.value?.toggle()
const updateSidebarOpen = (open) => {
  sidebarOpen.value = open
}

provide('toggleMobileMenu', toggleMobileMenu)
provide('toggleSidebar', toggleSidebar)
provide('sidebarCollapsed', sidebarCollapsed)

// Get user's teams (current team + owned teams)
const userTeams = computed(() => {
  if (!loggedInUser.value) return []
  const teams = []
  if (loggedInUser.value?.team) {
    teams.push(loggedInUser.value?.team)
  }
  // Add owned teams if different from current
  if (loggedInUser.value?.ownedTeams) {
    for (const team of loggedInUser.value?.ownedTeams) {
      if (!teams.find((t) => t.id === team.id)) {
        teams.push(team)
      }
    }
  }
  return teams
})

function switchTeam(teamId) {
  router.flushAll()
  router.post(
    '/switch-team',
    { teamId },
    {
      onSuccess: () => router.flushAll(),
      onError: (errors) => {
        toast({
          message: errors.teamId || 'Slipway could not switch teams.',
          type: 'error'
        })
      }
    }
  )
}

function createNewTeam() {
  router.visit('/teams/create')
}

function logout() {
  deploymentFavicon.reset()
  router.flushAll()
  router.delete('/logout')
}

function handleMobileProfileClick() {
  closeMobileMenu()
}

function handleMobileSettingsClick() {
  closeMobileMenu()
}

function openUpdateModalFromMobileMenu() {
  closeMobileMenu()
  showUpdateModal.value = true
}

function openCommandPaletteFromMobileMenu() {
  closeMobileMenu()
  openCommandPalette()
}

function openUpdateModalFromUserMenu() {
  showUpdateModal.value = true
}

function openCommandPaletteFromUserMenu() {
  openCommandPalette()
}

// Toast system
const toast = createToast({ max: 0 })
createHostCleanup(
  toast,
  computed(() => loggedInUser.value?.isGenesisUser === true)
)
useFlashToast(toast)

// Service actions (global tracking for service start/stop/restart)
const { startAction, completeAction, dismissAction } =
  createServiceActions(toast)
provideServiceActions({ startAction, completeAction, dismissAction })

// Command palette (Cmd+K)
const { open: openCommandPalette } = createCommandPalette()

// Update check (shared singleton state populated by UpdateBanner)
const { updateInfo } = useUpdateCheck()
const showUpdateModal = ref(false)

// Active deployments tracking (SSE-based — no polling)
const activeDeployments = new Map()
const deploymentSnapshotReady = ref(false)
const deploymentFavicon = createDeploymentFaviconManager()
const operationalToastClass =
  'block overflow-visible bg-transparent p-0 shadow-none ring-0 dark:bg-transparent'

function deploymentToastId(id) {
  return `deployment-${id}`
}

function showDeployment(deployment) {
  const id = String(deployment.id)
  activeDeployments.set(id, deployment)
  toast({
    id: deploymentToastId(id),
    kind: 'deployment',
    deployment,
    class: operationalToastClass,
    dismissible: false,
    duration: false
  })
}

const unsubscribeToast = toast.subscribe(() => {
  const visibleIds = new Set(
    toast
      .getSnapshot()
      .filter((item) => item.kind === 'deployment')
      .map((item) => String(item.deployment.id))
  )

  for (const id of activeDeployments.keys()) {
    if (!visibleIds.has(id)) activeDeployments.delete(id)
  }
})

const { close: disconnectDeploymentStream } = useEventSource(
  loggedInUser ? '/api/v1/deployments/active/stream' : null,
  {
    immediate: !!loggedInUser,
    onError() {
      deploymentSnapshotReady.value = false
    },
    onMessage(data) {
      if (data.closed || data.error) deploymentSnapshotReady.value = false
      if (Array.isArray(data.deployments)) {
        deploymentSnapshotReady.value = true
        deploymentFavicon.replaceActiveDeployments(data.deployments)

        // Only add new deployments, don't remove ones we're already tracking
        // (DeploymentToast handles its own lifecycle via per-deployment SSE)
        for (const dep of data.deployments) {
          if (!activeDeployments.has(String(dep.id))) showDeployment(dep)
        }
      }
    }
  }
)

function updateDeploymentStatus({ deploymentId, ...state }) {
  const id = String(deploymentId)
  const deployment = activeDeployments.get(id)
  if (deployment) Object.assign(deployment, state)

  toast.update(deploymentToastId(id), {
    deployment,
    duration: ['running', 'stopped', 'failed', 'cancelled'].includes(
      state.status
    )
      ? 5000
      : false
  })

  deploymentFavicon.noteDeploymentStatus(deploymentId, state.status)
}

function dismissDeployment(deploymentId) {
  const id = String(deploymentId)
  activeDeployments.delete(id)
  toast.dismiss(deploymentToastId(id))
}

function acknowledgeDeploymentFavicon() {
  if (document.visibilityState === 'visible') {
    deploymentFavicon.acknowledgeTerminalStates()
  }
}

onMounted(() => {
  desktopMediaQuery = window.matchMedia('(min-width: 768px)')
  desktopMediaQuery.addEventListener('change', handleDesktopViewport)

  document.addEventListener('visibilitychange', acknowledgeDeploymentFavicon)
  window.addEventListener('focus', acknowledgeDeploymentFavicon)
  window.addEventListener('pagehide', deploymentFavicon.reset)
})

onUnmounted(() => {
  unsubscribeToast()
  toast.destroy()
  desktopMediaQuery?.removeEventListener('change', handleDesktopViewport)
  disconnectDeploymentStream()
  deploymentFavicon.destroy()
  document.removeEventListener('visibilitychange', acknowledgeDeploymentFavicon)
  window.removeEventListener('focus', acknowledgeDeploymentFavicon)
  window.removeEventListener('pagehide', deploymentFavicon.reset)
})

watch(() => page.url, closeMobileMenu)
</script>

<template>
  <div
    class="flex h-screen overflow-hidden bg-white dark:bg-gray-950"
    :data-deployment-snapshot="deploymentSnapshotReady ? 'ready' : 'waiting'"
  >
    <!-- Mobile navigation is modal; desktop navigation remains a landmark. -->
    <Sheet
      v-if="loggedInUser"
      id="primary-navigation-mobile"
      ref="mobileSheet"
      v-model:open="mobileMenuOpen"
      aria-label="Primary navigation"
      class="starting:open:-translate-x-full left-0 right-auto ml-0 mr-auto w-72 -translate-x-full flex-col border-none bg-gray-50 shadow-2xl open:flex dark:bg-gray-950 md:hidden"
      @click="handleMobileNavigation"
    >
      <div class="contents">
        <!-- Header with Team Selector -->
        <div class="flex items-center justify-between px-3 py-4">
          <div class="relative min-w-0 flex-1">
            <button
              data-test="mobile-team-selector"
              popovertarget="mobile-team-menu"
              class="flex w-full min-w-0 items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm text-gray-700 hover:bg-gray-200 dark:text-gray-200 dark:hover:bg-gray-800"
            >
              <div class="flex min-w-0 flex-1 items-center space-x-2">
                <Avatar
                  data-test="mobile-current-team-avatar"
                  :src="loggedInUser.team?.logoUrl || ''"
                  alt=""
                  class="bg-brand h-6 w-6 rounded object-cover text-xs font-medium text-white"
                >
                  {{ loggedInUser.team?.name?.charAt(0)?.toUpperCase() || 'T' }}
                </Avatar>
                <span
                  data-test="mobile-team-name"
                  class="truncate font-medium"
                  :title="loggedInUser.team?.name || 'Team'"
                  >{{ loggedInUser.team?.name || 'Team' }}</span
                >
              </div>
              <ChevronDown
                class="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500"
                stroke-width="2"
              />
            </button>
            <!-- Team Dropdown -->
            <Menu
              id="mobile-team-menu"
              aria-label="Switch team"
              placement="bottom-start"
              :offset="4"
              class="w-64 rounded-lg border-gray-200 bg-white px-0 py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900"
            >
              <div class="contents">
                <div
                  class="px-3 py-1.5 text-xs font-medium text-gray-400 dark:text-gray-500"
                >
                  Teams
                </div>
                <button
                  v-for="team in userTeams"
                  :key="team.id"
                  @click="switchTeam(team.id)"
                  :class="[
                    'flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-800',
                    team.id === loggedInUser.team?.id
                      ? 'text-gray-900 dark:text-white'
                      : 'text-gray-600 dark:text-gray-400'
                  ]"
                >
                  <Avatar
                    :src="team.logoUrl"
                    alt=""
                    class="bg-brand h-5 w-5 rounded object-cover text-[10px] font-medium text-white"
                  >
                    {{ team.name?.charAt(0)?.toUpperCase() }}
                  </Avatar>
                  <span class="flex-1 truncate">{{
                    team.membershipStatus === 'invited'
                      ? `Join ${team.name}`
                      : team.name
                  }}</span>
                  <Check
                    v-if="team.id === loggedInUser.team?.id"
                    class="h-4 w-4 text-emerald-500"
                    stroke-width="2"
                  />
                </button>
                <div
                  role="separator"
                  class="my-1 border-t border-gray-100 dark:border-gray-800"
                ></div>
                <button
                  @click="createNewTeam"
                  class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
                >
                  <Plus class="h-5 w-5 text-gray-400" stroke-width="2" />
                  <span>Create team</span>
                </button>
              </div>
            </Menu>
          </div>
          <button
            data-test="mobile-menu-close"
            aria-label="Close navigation"
            @click="closeMobileMenu"
            class="ml-2 rounded-md p-1.5 text-gray-500 hover:bg-gray-200 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200"
          >
            <X class="h-5 w-5" stroke-width="2" />
          </button>
        </div>

        <!-- Navigation -->
        <nav class="flex-1 px-3 py-4">
          <ul class="space-y-1">
            <li>
              <Link
                prefetch
                cache-for="5s"
                href="/"
                @click="closeMobileMenu"
                :class="[
                  'flex items-center space-x-3 rounded-md px-3 py-2.5 text-sm transition-colors',
                  isActive('/')
                    ? 'text-gray-900 dark:text-white'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
                ]"
              >
                <Folder class="h-5 w-5" />
                <span>Projects</span>
              </Link>
            </li>
            <li>
              <Link
                prefetch
                cache-for="5s"
                href="/lookout"
                @click="closeMobileMenu"
                :class="[
                  'flex items-center space-x-3 rounded-md px-3 py-2.5 text-sm transition-colors',
                  isActive('/lookout')
                    ? 'text-gray-900 dark:text-white'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
                ]"
              >
                <ChartBar class="h-5 w-5" />
                <span>Lookout</span>
              </Link>
            </li>
            <li v-if="canManageInstance">
              <Link
                prefetch
                cache-for="5s"
                href="/bosun"
                @click="closeMobileMenu"
                :class="[
                  'flex items-center space-x-3 rounded-md px-3 py-2.5 text-sm transition-colors',
                  isActive('/bosun')
                    ? 'text-gray-900 dark:text-white'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
                ]"
              >
                <Wrench class="h-5 w-5" />
                <span>Bosun</span>
              </Link>
            </li>
            <li>
              <Link
                prefetch
                cache-for="5s"
                href="/settings"
                @click="closeMobileMenu"
                :class="[
                  'flex items-center space-x-3 rounded-md px-3 py-2.5 text-sm transition-colors',
                  isActive('/settings')
                    ? 'text-gray-900 dark:text-white'
                    : 'text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-gray-200'
                ]"
              >
                <Settings class="h-5 w-5" />
                <span>Settings</span>
              </Link>
            </li>
          </ul>
        </nav>

        <!-- User Profile Dropdown (Mobile) -->
        <div class="relative px-3 py-3">
          <button
            popovertarget="mobile-user-menu"
            class="flex w-full items-center space-x-3 rounded-md px-3 py-2.5 text-sm text-gray-600 transition-colors hover:bg-gray-200/50 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800/50 dark:hover:text-gray-200"
          >
            <Avatar
              :src="loggedInUser.photoUrl || ''"
              :alt="`${loggedInUser.fullName} profile photo`"
              class="bg-brand h-8 w-8 rounded-full text-xs font-medium text-white"
              >{{ loggedInUser.initials }}</Avatar
            >
            <span class="flex-1 truncate text-left">{{
              loggedInUser.email
            }}</span>
            <ChevronDown class="h-4 w-4 text-gray-400" stroke-width="2" />
          </button>
          <!-- User Dropdown -->
          <Menu
            id="mobile-user-menu"
            aria-label="Account actions"
            placement="top-start"
            :offset="4"
            class="w-64 rounded-lg border-gray-200 bg-white px-0 py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900"
          >
            <div class="contents">
              <Link
                prefetch
                cache-for="5s"
                href="/profile"
                @click="handleMobileProfileClick"
                class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                <User class="h-4 w-4 text-gray-400" stroke-width="2" />
                Profile
              </Link>
              <Link
                prefetch
                cache-for="5s"
                href="/settings"
                @click="handleMobileSettingsClick"
                class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                <Settings class="h-4 w-4 text-gray-400" stroke-width="2" />
                Settings
              </Link>
              <!-- Update available (conditional) -->
              <button
                v-if="canManageInstance && updateInfo?.updateAvailable"
                @click="openUpdateModalFromMobileMenu"
                class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                <Refresh class="h-4 w-4" stroke-width="2" />
                <span class="flex-1">Update available</span>
                <Badge
                  class="bg-gray-100 px-2 py-0.5 text-[10px] text-gray-600 dark:bg-gray-800 dark:text-gray-400"
                >
                  {{ updateInfo.latestVersion }}
                </Badge>
              </button>
              <button
                @click="openCommandPaletteFromMobileMenu"
                class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                <Search class="h-4 w-4 text-gray-400" stroke-width="2" />
                <span class="flex-1">Search</span>
                <kbd
                  class="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-400 dark:bg-gray-800 dark:text-gray-500"
                  >&#8984;K</kbd
                >
              </button>
              <div
                role="separator"
                class="my-1 border-t border-gray-100 dark:border-gray-800"
              ></div>
              <a
                href="https://docs.sailscasts.com/slipway"
                target="_blank"
                class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                <BookOpen class="h-4 w-4 text-gray-400" stroke-width="2" />
                Docs
              </a>
              <a
                href="https://github.com/sailscastshq/slipway"
                target="_blank"
                class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                <svg
                  class="h-4 w-4 text-gray-400"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path
                    d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"
                  />
                </svg>
                Star on GitHub
              </a>
              <a
                href="https://github.com/sponsors/DominusKelvin"
                target="_blank"
                class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                <Heart class="h-4 w-4 text-pink-400" />
                Sponsor Slipway
              </a>
              <div
                role="separator"
                class="my-1 border-t border-gray-100 dark:border-gray-800"
              ></div>
              <button
                @click="logout"
                class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
              >
                <SignOut class="h-4 w-4" stroke-width="2" />
                Sign out
              </button>
            </div>
          </Menu>
        </div>
      </div>
    </Sheet>

    <!-- Desktop Sidebar -->
    <Sidebar
      v-if="loggedInUser"
      id="primary-navigation"
      ref="desktopSidebar"
      :default-open="defaultSidebarOpen"
      aria-label="Primary navigation"
      class="hidden w-56 flex-col border-r border-gray-200 bg-gray-50 data-[state=closed]:w-0 data-[state=closed]:border-r-0 data-[state=closed]:opacity-0 dark:border-gray-800 dark:bg-gray-950 md:flex"
      @update:open="updateSidebarOpen"
    >
      <!-- Team Selector + Collapse -->
      <div class="flex items-center justify-between px-3 py-4">
        <div class="relative min-w-0 flex-1">
          <button
            data-test="desktop-team-selector"
            popovertarget="desktop-team-menu"
            class="flex w-full min-w-0 items-center space-x-2 rounded-md px-2 py-1.5 text-sm text-gray-700 hover:bg-gray-200 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            <Avatar
              data-test="desktop-current-team-avatar"
              :src="loggedInUser.team?.logoUrl || ''"
              alt=""
              class="bg-brand h-6 w-6 rounded object-cover text-xs font-medium text-white"
            >
              {{ loggedInUser.team?.name?.charAt(0)?.toUpperCase() || 'T' }}
            </Avatar>
            <span
              data-test="desktop-team-name"
              class="min-w-0 flex-1 truncate text-left font-medium"
              :title="loggedInUser.team?.name || 'Team'"
              >{{ loggedInUser.team?.name || 'Team' }}</span
            >
            <ChevronDown
              class="h-4 w-4 shrink-0 text-gray-400 dark:text-gray-500"
              stroke-width="2"
            />
          </button>
          <!-- Team Dropdown -->
          <Menu
            id="desktop-team-menu"
            aria-label="Switch team"
            placement="bottom-start"
            :offset="4"
            class="w-52 rounded-lg border-gray-200 bg-white px-0 py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900"
          >
            <div class="contents">
              <div
                class="px-3 py-1.5 text-xs font-medium text-gray-400 dark:text-gray-500"
              >
                Teams
              </div>
              <button
                v-for="team in userTeams"
                :key="team.id"
                @click="switchTeam(team.id)"
                :class="[
                  'flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-800',
                  team.id === loggedInUser.team?.id
                    ? 'text-gray-900 dark:text-white'
                    : 'text-gray-600 dark:text-gray-400'
                ]"
              >
                <Avatar
                  :src="team.logoUrl"
                  alt=""
                  class="bg-brand h-5 w-5 rounded object-cover text-[10px] font-medium text-white"
                >
                  {{ team.name?.charAt(0)?.toUpperCase() }}
                </Avatar>
                <span class="flex-1 truncate">{{
                  team.membershipStatus === 'invited'
                    ? `Join ${team.name}`
                    : team.name
                }}</span>
                <Check
                  v-if="team.id === loggedInUser.team?.id"
                  class="h-4 w-4 text-emerald-500"
                  stroke-width="2"
                />
              </button>
              <div
                role="separator"
                class="my-1 border-t border-gray-100 dark:border-gray-800"
              ></div>
              <button
                @click="createNewTeam"
                class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
              >
                <Plus class="h-5 w-5 text-gray-400" stroke-width="2" />
                <span>Create team</span>
              </button>
            </div>
          </Menu>
        </div>
      </div>

      <!-- Navigation -->
      <nav class="flex-1 px-3 py-4">
        <ul class="space-y-1">
          <li>
            <Link
              prefetch
              cache-for="5s"
              href="/"
              :class="[
                'flex items-center space-x-3 rounded-md px-2 py-2 text-sm transition-colors',
                isActive('/')
                  ? 'text-gray-900 dark:text-white'
                  : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
              ]"
            >
              <Folder class="h-4 w-4" />
              <span>Projects</span>
            </Link>
          </li>
          <li>
            <Link
              prefetch
              cache-for="5s"
              href="/lookout"
              :class="[
                'flex items-center space-x-3 rounded-md px-2 py-2 text-sm transition-colors',
                isActive('/lookout')
                  ? 'text-gray-900 dark:text-white'
                  : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
              ]"
            >
              <ChartBar class="h-4 w-4" />
              <span>Lookout</span>
            </Link>
          </li>
          <li v-if="canManageInstance">
            <Link
              prefetch
              cache-for="5s"
              href="/bosun"
              :class="[
                'flex items-center space-x-3 rounded-md px-2 py-2 text-sm transition-colors',
                isActive('/bosun')
                  ? 'text-gray-900 dark:text-white'
                  : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
              ]"
            >
              <Wrench class="h-4 w-4" />
              <span>Bosun</span>
            </Link>
          </li>
          <li>
            <Link
              prefetch
              cache-for="5s"
              href="/settings"
              :class="[
                'flex items-center space-x-3 rounded-md px-2 py-2 text-sm transition-colors',
                isActive('/settings')
                  ? 'text-gray-900 dark:text-white'
                  : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'
              ]"
            >
              <Settings class="h-4 w-4" />
              <span>Settings</span>
            </Link>
          </li>
        </ul>
      </nav>

      <!-- User Profile Dropdown (Desktop) -->
      <div class="relative px-3 py-3">
        <button
          data-test="desktop-user-menu-button"
          popovertarget="desktop-user-menu"
          class="flex w-full items-center space-x-3 rounded-md px-2 py-2 text-sm text-gray-500 transition-colors hover:bg-gray-200/50 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800/50 dark:hover:text-gray-200"
        >
          <Avatar
            :src="loggedInUser.photoUrl || ''"
            :alt="`${loggedInUser.fullName} profile photo`"
            class="bg-brand h-7 w-7 rounded-full text-xs font-medium text-white"
            >{{ loggedInUser.initials }}</Avatar
          >
          <span class="flex-1 truncate text-left">{{
            loggedInUser.email
          }}</span>
          <ChevronDown class="h-4 w-4 text-gray-400" stroke-width="2" />
        </button>
        <!-- User Dropdown -->
        <Menu
          id="desktop-user-menu"
          aria-label="Account actions"
          placement="top-start"
          :offset="4"
          class="w-52 rounded-lg border-gray-200 bg-white px-0 py-1 shadow-lg dark:border-gray-700 dark:bg-gray-900"
        >
          <div class="contents">
            <Link
              prefetch
              cache-for="5s"
              href="/profile"
              class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              <User class="h-4 w-4 text-gray-400" stroke-width="2" />
              Profile
            </Link>
            <Link
              prefetch
              cache-for="5s"
              href="/settings"
              class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              <Settings class="h-4 w-4 text-gray-400" stroke-width="2" />
              Settings
            </Link>
            <!-- Update available (conditional) -->
            <button
              v-if="canManageInstance && updateInfo?.updateAvailable"
              @click="openUpdateModalFromUserMenu"
              class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              <Refresh class="h-4 w-4" stroke-width="2" />
              <span class="flex-1">Update available</span>
              <Badge
                class="bg-gray-100 px-2 py-0.5 text-[10px] text-gray-600 dark:bg-gray-800 dark:text-gray-400"
              >
                {{ updateInfo.latestVersion }}
              </Badge>
            </button>
            <button
              @click="openCommandPaletteFromUserMenu"
              class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              <Search class="h-4 w-4 text-gray-400" stroke-width="2" />
              <span class="flex-1">Search</span>
              <kbd
                class="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-400 dark:bg-gray-800 dark:text-gray-500"
                >&#8984;K</kbd
              >
            </button>
            <div
              role="separator"
              class="my-1 border-t border-gray-100 dark:border-gray-800"
            ></div>
            <a
              href="https://docs.sailscasts.com/slipway"
              target="_blank"
              class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              <BookOpen class="h-4 w-4 text-gray-400" stroke-width="2" />
              Docs
            </a>
            <a
              href="https://github.com/sailscastshq/slipway"
              target="_blank"
              class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              <svg
                class="h-4 w-4 text-gray-400"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path
                  d="M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"
                />
              </svg>
              Star on GitHub
            </a>
            <a
              href="https://github.com/sponsors/DominusKelvin"
              target="_blank"
              class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              <Heart class="h-4 w-4 text-pink-400" />
              Sponsor Slipway
            </a>
            <div
              role="separator"
              class="my-1 border-t border-gray-100 dark:border-gray-800"
            ></div>
            <button
              @click="logout"
              class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-900/20"
            >
              <SignOut class="h-4 w-4" stroke-width="2" />
              Sign out
            </button>
          </div>
        </Menu>
      </div>
    </Sidebar>

    <!-- Main Content -->
    <main class="min-w-0 flex-1 overflow-y-auto bg-white dark:bg-gray-950">
      <!-- Update Banner (only for logged in users) -->
      <UpdateBanner v-if="canManageInstance" />

      <slot></slot>
    </main>

    <!-- Toasts -->
    <ToastContainer
      :controller="toast"
      @deployment-status-change="updateDeploymentStatus"
      @dismiss-deployment="dismissDeployment"
    />

    <!-- Command Palette (Cmd+K) -->
    <CommandPalette v-if="loggedInUser" />

    <!-- Update Confirmation Modal -->
    <UpdateModal
      v-if="canManageInstance && showUpdateModal"
      :updateInfo="updateInfo"
      @close="showUpdateModal = false"
    />
  </div>
</template>
