<script setup>
import AppNavbarVersion from '@/components/AppNavbarVersion.vue'
import SidebarOpen from '@/components/ui/icons/SidebarOpen.vue'
import SidebarClose from '@/components/ui/icons/SidebarClose.vue'
import ExternalLink from '@/components/ui/icons/ExternalLink.vue'
import Input from '@/components/ui/input/Input.vue'
import Avatar from '@/components/ui/avatar/Avatar.vue'
import FileUpload from '@/components/ui/file-upload/FileUpload.vue'
import { Link, Head, usePage, useForm, router } from '@inertiajs/vue3'
import { computed, inject, ref } from 'vue'
import AppLayout from '@/layouts/AppLayout.vue'
import ConfirmModal from '@/components/ConfirmModal.vue'
import { useToast } from '@/composables/toast'
import { usePrecognitionValidation } from '@/composables/precognition'

defineOptions({
  layout: AppLayout
})

const toggleMobileMenu = inject('toggleMobileMenu')
const toggleSidebar = inject('toggleSidebar')
const sidebarCollapsed = inject('sidebarCollapsed')

const toast = useToast()
const props = defineProps({ uploadsConfigured: Boolean })
const page = usePage()
const loggedInUser = computed(() => page.props.loggedInUser)
const photoForm = useForm({ photo: null })
function validatePhoto(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    return 'Choose a PNG, JPEG or WebP photo.'
  if (file.size > 5 * 1024 * 1024) return 'Photo must be smaller than 5 MB.'
}
function rejectPhoto(rejection) {
  photoForm.setError(
    'photo',
    rejection.reason === 'accept'
      ? 'Choose a PNG, JPEG or WebP photo.'
      : rejection.message || 'The photo was rejected.'
  )
}
function uploadPhoto() {
  if (!photoForm.photo) return
  photoForm.post('/profile/photo', {
    forceFormData: true,
    preserveScroll: true,
    onSuccess: () => {
      photoForm.reset()
      toast({ message: 'Profile photo updated', type: 'success' })
    },
    onError: () => {
      photoForm.photo = null
    }
  })
}

const form = useForm({
  email: loggedInUser.value.email,
  fullName: loggedInUser.value.fullName,
  currentPassword: '',
  password: '',
  confirmPassword: ''
})
  .withPrecognition('patch', '/profile')
  .setValidationTimeout(350)

const { revalidateWhenInvalid, validateOnBlur } =
  usePrecognitionValidation(form)

const deleteAccountForm = useForm({
  password: ''
})

function updateProfile() {
  form.patch('/profile', {
    preserveScroll: true,
    preserveState: true,
    onSuccess: () => {
      form.currentPassword = ''
      form.password = ''
      form.confirmPassword = ''
      // The action's native flash event owns this notification.
    }
  })
}

const showDeleteModal = ref(false)

function deleteAccount() {
  showDeleteModal.value = true
}

function executeDeleteAccount() {
  deleteAccountForm.delete('/profile', {
    preserveScroll: true,
    onSuccess: () => {
      showDeleteModal.value = false
    },
    onError: () => {
      showDeleteModal.value = true
    }
  })
}

function cancelDeleteAccount() {
  showDeleteModal.value = false
}

function logout() {
  router.delete('/logout')
}
</script>

<template>
  <Head title="Profile | Slipway"></Head>
  <div class="flex h-full flex-col">
    <!-- Header -->
    <div
      class="flex items-center justify-between py-4 pl-4 pr-4 sm:pl-4 sm:pr-8"
    >
      <div class="flex items-center space-x-3">
        <!-- Mobile menu button -->
        <button
          @click="toggleMobileMenu"
          class="rounded-md p-1 text-gray-500 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-white md:hidden"
        >
          <SidebarOpen class="h-5 w-5" stroke-width="1" />
        </button>
        <!-- Desktop sidebar toggle -->
        <button
          @click="toggleSidebar"
          class="hidden text-gray-400 dark:text-gray-500 md:block"
        >
          <SidebarOpen
            v-if="sidebarCollapsed"
            class="h-5 w-5"
            stroke-width="1"
          />
          <SidebarClose v-else class="h-5 w-5" stroke-width="1" />
        </button>
        <nav class="flex items-center text-sm">
          <span class="font-medium text-gray-900 dark:text-white">Profile</span>
        </nav>
      </div>
      <div class="flex items-center space-x-4">
        <a
          href="https://docs.sailscasts.com/slipway"
          target="_blank"
          class="flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
        >
          Docs
          <ExternalLink class="h-3.5 w-3.5" stroke-width="2" />
        </a>

        <AppNavbarVersion />
      </div>
    </div>

    <!-- Content -->
    <div class="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
      <div class="mx-auto max-w-2xl space-y-10">
        <section aria-labelledby="profile-photo-heading">
          <h2
            id="profile-photo-heading"
            class="text-sm font-medium text-gray-900 dark:text-white"
          >
            Profile photo
          </h2>
          <FileUpload
            v-model="photoForm.photo"
            accept="image/png,image/jpeg,image/webp"
            :disabled="photoForm.processing || !props.uploadsConfigured"
            :validate="validatePhoto"
            @change="uploadPhoto"
            @reject="rejectPhoto"
            v-slot="upload"
          >
            <div class="mt-4 flex items-center gap-4">
              <Avatar
                data-test="profile-photo-avatar"
                :src="loggedInUser.photoUrl || ''"
                :alt="`${loggedInUser.fullName} profile photo`"
                class="bg-brand h-16 w-16 rounded-full text-lg font-medium text-white"
                >{{ loggedInUser.initials }}</Avatar
              >
              <div>
                <button
                  type="button"
                  :disabled="photoForm.processing || !props.uploadsConfigured"
                  @click="upload.choose"
                  class="min-h-11 focus-visible:outline-brand rounded-md bg-gray-100 px-3 py-2 text-sm text-gray-900 focus-visible:outline focus-visible:outline-2 disabled:opacity-50 dark:bg-gray-800 dark:text-white"
                >
                  {{
                    photoForm.processing
                      ? 'Uploading…'
                      : loggedInUser.photoUrl
                      ? 'Change photo'
                      : 'Upload photo'
                  }}
                </button>
                <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  PNG, JPEG or WebP. Up to 5 MB.
                </p>
                <p
                  v-if="!props.uploadsConfigured"
                  class="mt-1 text-xs text-gray-500 dark:text-gray-400"
                >
                  Photo uploads need configured file storage.
                </p>
              </div>
            </div>
          </FileUpload>
          <p
            v-if="photoForm.errors.photo"
            role="alert"
            class="mt-2 text-sm text-red-600 dark:text-red-400"
          >
            {{ photoForm.errors.photo }}
          </p>
        </section>

        <!-- Profile Info -->
        <form @submit.prevent="updateProfile" class="space-y-2">
          <div class="py-2">
            <h2 class="text-sm font-medium text-gray-900 dark:text-white">
              Profile Information
            </h2>
            <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              Update your account's profile information and email address.
            </p>
          </div>
          <div class="space-y-3">
            <div class="py-2">
              <label
                for="profile-full-name"
                class="mb-2 block text-sm text-gray-700 dark:text-gray-300"
                >Full Name</label
              >
              <Input
                id="profile-full-name"
                v-model="form.fullName"
                type="text"
                autocomplete="name"
                :aria-invalid="form.invalid('fullName') ? 'true' : undefined"
                :aria-describedby="
                  form.invalid('fullName')
                    ? 'profile-full-name-error'
                    : undefined
                "
                class="focus-visible:outline-brand w-full rounded-md border-0 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 dark:bg-gray-900 dark:text-white dark:placeholder-gray-500"
                @blur="validateOnBlur('fullName', $event)"
                @input="revalidateWhenInvalid('fullName')"
              />
              <p
                v-if="form.errors.fullName"
                id="profile-full-name-error"
                class="mt-1 text-xs text-red-600 dark:text-red-400"
              >
                {{ form.errors.fullName }}
              </p>
            </div>
            <div class="py-2">
              <label
                for="profile-email"
                class="mb-2 block text-sm text-gray-700 dark:text-gray-300"
                >Email</label
              >
              <Input
                id="profile-email"
                v-model="form.email"
                type="email"
                autocomplete="email"
                :aria-invalid="form.invalid('email') ? 'true' : undefined"
                :aria-describedby="
                  form.invalid('email')
                    ? 'profile-email-error'
                    : 'profile-email-description'
                "
                class="focus-visible:outline-brand w-full rounded-md border-0 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 dark:bg-gray-900 dark:text-white dark:placeholder-gray-500"
                @blur="validateOnBlur('email', $event)"
                @input="revalidateWhenInvalid('email')"
              />
              <p
                v-if="form.errors.email"
                id="profile-email-error"
                class="mt-1 text-xs text-red-600 dark:text-red-400"
              >
                {{ form.errors.email }}
              </p>
              <p
                v-else
                id="profile-email-description"
                class="mt-1 text-xs text-gray-400 dark:text-gray-500"
              >
                Changing your email requires verification and your current
                password below.
              </p>
            </div>
            <div class="flex items-center justify-end py-2">
              <button
                type="submit"
                :disabled="form.processing || !form.isDirty || form.hasErrors"
                class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100"
              >
                {{ form.processing ? 'Saving...' : 'Save changes' }}
              </button>
            </div>
          </div>
        </form>

        <!-- Change Password -->
        <form @submit.prevent="updateProfile" class="space-y-2">
          <div class="py-2">
            <h2 class="text-sm font-medium text-gray-900 dark:text-white">
              Change Password
            </h2>
            <p class="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
              Enter your current password to change your email or password.
              Changing your password signs out other sessions and revokes CLI
              tokens.
            </p>
          </div>
          <div class="space-y-3">
            <div class="py-2">
              <label
                for="profile-current-password"
                class="mb-2 block text-sm text-gray-700 dark:text-gray-300"
                >Current Password</label
              >
              <Input
                id="profile-current-password"
                v-model="form.currentPassword"
                type="password"
                autocomplete="current-password"
                :aria-invalid="
                  form.invalid('currentPassword') ? 'true' : undefined
                "
                :aria-describedby="
                  form.invalid('currentPassword')
                    ? 'profile-current-password-error'
                    : undefined
                "
                class="focus-visible:outline-brand w-full rounded-md border-0 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 dark:bg-gray-900 dark:text-white dark:placeholder-gray-500"
                @blur="validateOnBlur('currentPassword', $event)"
                @input="revalidateWhenInvalid('currentPassword')"
              />
              <p
                v-if="form.errors.currentPassword"
                id="profile-current-password-error"
                class="mt-1 text-xs text-red-600 dark:text-red-400"
              >
                {{ form.errors.currentPassword }}
              </p>
            </div>
            <div class="py-2">
              <label
                for="profile-new-password"
                class="mb-2 block text-sm text-gray-700 dark:text-gray-300"
                >New Password</label
              >
              <Input
                id="profile-new-password"
                v-model="form.password"
                type="password"
                autocomplete="new-password"
                :aria-invalid="form.invalid('password') ? 'true' : undefined"
                :aria-describedby="
                  form.invalid('password')
                    ? 'profile-new-password-error'
                    : undefined
                "
                class="focus-visible:outline-brand w-full rounded-md border-0 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 dark:bg-gray-900 dark:text-white dark:placeholder-gray-500"
                @blur="validateOnBlur('password', $event)"
                @input="revalidateWhenInvalid('password')"
              />
              <p
                v-if="form.errors.password"
                id="profile-new-password-error"
                class="mt-1 text-xs text-red-600 dark:text-red-400"
              >
                {{ form.errors.password }}
              </p>
            </div>
            <div class="py-2">
              <label
                for="profile-confirm-password"
                class="mb-2 block text-sm text-gray-700 dark:text-gray-300"
                >Confirm Password</label
              >
              <Input
                id="profile-confirm-password"
                v-model="form.confirmPassword"
                type="password"
                autocomplete="new-password"
                :aria-invalid="
                  form.invalid('confirmPassword') ? 'true' : undefined
                "
                :aria-describedby="
                  form.invalid('confirmPassword')
                    ? 'profile-confirm-password-error'
                    : undefined
                "
                class="focus-visible:outline-brand w-full rounded-md border-0 bg-gray-50 px-3 py-2.5 text-sm text-gray-900 placeholder-gray-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 dark:bg-gray-900 dark:text-white dark:placeholder-gray-500"
                @blur="validateOnBlur('confirmPassword', $event)"
                @input="revalidateWhenInvalid('confirmPassword')"
              />
              <p
                v-if="form.errors.confirmPassword"
                id="profile-confirm-password-error"
                class="mt-1 text-xs text-red-600 dark:text-red-400"
              >
                {{ form.errors.confirmPassword }}
              </p>
            </div>
            <div class="flex items-center justify-end py-2">
              <button
                type="submit"
                :disabled="
                  form.processing ||
                  !form.isDirty ||
                  !form.currentPassword ||
                  !form.password ||
                  form.hasErrors
                "
                class="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50 dark:bg-white dark:text-gray-900 dark:hover:bg-gray-100"
              >
                {{ form.processing ? 'Updating...' : 'Update password' }}
              </button>
            </div>
          </div>
        </form>

        <!-- Danger Zone -->
        <div class="space-y-2">
          <div class="py-2">
            <h2 class="text-sm font-medium text-red-600 dark:text-red-400">
              Danger Zone
            </h2>
          </div>
          <div class="space-y-3">
            <div class="flex items-center justify-between py-2">
              <div>
                <p class="text-sm font-medium text-gray-900 dark:text-white">
                  Sign out
                </p>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  Sign out of your account on this device
                </p>
              </div>
              <button
                @click="logout"
                type="button"
                class="rounded-md border border-gray-200 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
              >
                Sign out
              </button>
            </div>
            <div class="flex items-center justify-between py-2">
              <div>
                <p class="text-sm font-medium text-gray-900 dark:text-white">
                  Delete account
                </p>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  Permanently delete your account and all data
                </p>
              </div>
              <button
                @click="deleteAccount"
                type="button"
                class="rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-700"
              >
                Delete account
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <ConfirmModal
      :show="showDeleteModal"
      title="Delete account"
      message="Are you sure you want to delete your account? All of your data will be permanently removed. This action cannot be undone."
      confirm-label="Delete account"
      :destructive="true"
      @confirm="executeDeleteAccount"
      @cancel="cancelDeleteAccount"
    >
      <template #form>
        <div class="mt-4">
          <label
            for="delete-account-password"
            class="mb-1 block text-sm text-gray-700 dark:text-gray-300"
            >Enter your password to confirm</label
          >
          <Input
            id="delete-account-password"
            :aria-invalid="Boolean(deleteAccountForm.errors.password)"
            aria-describedby="delete-account-error"
            v-model="deleteAccountForm.password"
            type="password"
            autocomplete="current-password"
            class="focus:border-brand w-full border-b border-dashed border-gray-200 bg-transparent px-1 py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none dark:border-gray-700 dark:text-white dark:placeholder-gray-500"
          />
          <p
            v-if="deleteAccountForm.errors.password"
            id="delete-account-error"
            role="alert"
            class="mt-2 text-sm text-red-600"
          >
            {{ deleteAccountForm.errors.password }}
          </p>
        </div>
      </template>
    </ConfirmModal>
  </div>
</template>
