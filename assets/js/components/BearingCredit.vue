<script setup>
import SlipwayLogo from '@/components/SlipwayLogo.vue'
</script>

<template>
  <a
    href="https://docs.sailscasts.com/slipway/bearing"
    target="_blank"
    rel="noreferrer"
    class="inline-flex items-center gap-1.5 transition hover:text-gray-700 dark:hover:text-gray-200"
  >
    <span>Powered by</span>
    <SlipwayLogo :animated="false" class="h-4 w-4" aria-hidden="true" />
    <span class="font-semibold">slipway</span>
  </a>
</template>
