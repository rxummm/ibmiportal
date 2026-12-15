<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { CircleCheckFilled, WarningFilled } from '@element-plus/icons-vue'
import { useOnlineStatus } from '../composables/useOnlineStatus'

const { t } = useI18n()
const { online, restored } = useOnlineStatus()
</script>

<template>
  <Transition name="network-fade">
    <div
      v-if="!online || restored"
      class="network-status"
      :class="online ? 'is-online' : 'is-offline'"
      role="status"
      aria-live="polite"
    >
      <el-icon :size="14">
        <component :is="online ? CircleCheckFilled : WarningFilled" />
      </el-icon>
      <span>{{ online ? t('network.restored') : t('network.offline') }}</span>
    </div>
  </Transition>
</template>

<style scoped>
.network-status {
  position: fixed;
  bottom: 20px;
  left: 50%;
  z-index: calc(var(--app-z-header) + 2);
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: calc(100vw - 32px);
  padding: 8px 14px;
  border: 1px solid var(--app-border);
  border-radius: var(--app-radius-pill);
  background: var(--app-card-bg);
  box-shadow: var(--app-shadow-md);
  color: var(--app-text);
  font-size: var(--app-font-sm);
  transform: translateX(-50%);
}

.network-status.is-offline {
  border-color: color-mix(in srgb, var(--app-danger) 45%, var(--app-border));
  color: var(--app-danger);
}

.network-status.is-online {
  border-color: color-mix(in srgb, var(--app-success) 45%, var(--app-border));
  color: var(--app-success);
}

.network-fade-enter-active,
.network-fade-leave-active {
  transition:
    opacity var(--app-transition-base),
    transform var(--app-transition-base);
}

.network-fade-enter-from,
.network-fade-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}
</style>
