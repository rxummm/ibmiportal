<script setup lang="ts">
import { computed, reactive, ref } from 'vue'

// 组件名与路由 name 一致，keep-alive 的 include 才能命中缓存。
defineOptions({ name: 'password' })
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { changePassword } from '../api/portal'
import { formDraftKey, useFormDraft } from '../composables/useFormDraft'
import { focusFirstError } from '../utils/form'
import { useFormFeedback } from '../composables/useFormFeedback'

const { t } = useI18n()
const formRef = ref()
const { shake } = useFormFeedback()
const submitting = ref(false)

const form = reactive({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
})

// 只持久化新密码 / 确认密码：当前密码（以及任何已提交的值）不写入 localStorage。
const { restore: restorePasswordDraft, clear: clearPasswordDraft } = useFormDraft(
  formDraftKey('password'),
  form,
  { pick: ['newPassword', 'confirmPassword'] },
)
restorePasswordDraft()

const rules = computed(() => ({
  newPassword: [
    { required: true, message: t('validation.newPasswordRequired'), trigger: 'blur' },
    { min: 6, message: t('validation.passwordMinLength'), trigger: 'blur' },
  ],
  confirmPassword: [
    { required: true, message: t('validation.confirmPasswordRequired'), trigger: 'blur' },
    {
      validator: (_rule: unknown, value: string, callback: (error?: Error) => void) => {
        if (value !== form.newPassword) {
          callback(new Error(t('validation.passwordMismatch')))
        } else {
          callback()
        }
      },
      trigger: 'blur',
    },
  ],
}))

async function handleSubmit() {
  if (submitting.value || !formRef.value) return
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) {
    shake(formRef.value)
    focusFirstError(formRef.value)
    return
  }

  submitting.value = true
  try {
    await changePassword({ ...form })
    ElMessage.success(t('password.success'))
    formRef.value.resetFields()
    clearPasswordDraft()
  } catch {
    // 错误提示由 Axios 拦截器统一展示
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="page-container">
    <el-card shadow="never" class="password-card">
      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        :validate-on-rule-change="false"
        label-position="top"
        @submit.prevent="handleSubmit"
      >
        <el-form-item :label="t('password.currentPasswordOptional')" prop="currentPassword">
          <el-input
            v-model="form.currentPassword"
            type="password"
            show-password
            autocomplete="current-password"
            :placeholder="t('password.currentPasswordPlaceholder')"
            :disabled="submitting"
          />
          <div class="field-hint">{{ t('password.currentPasswordHint') }}</div>
        </el-form-item>

        <el-form-item :label="t('password.newPassword')" prop="newPassword">
          <el-input
            v-model="form.newPassword"
            type="password"
            show-password
            autocomplete="new-password"
            :placeholder="t('password.newPasswordPlaceholder')"
            :disabled="submitting"
          />
        </el-form-item>

        <el-form-item :label="t('password.confirmPassword')" prop="confirmPassword">
          <el-input
            v-model="form.confirmPassword"
            type="password"
            show-password
            autocomplete="new-password"
            :placeholder="t('password.confirmPasswordPlaceholder')"
            :disabled="submitting"
            @keyup.enter="handleSubmit"
          />
        </el-form-item>

        <el-button type="primary" native-type="submit" :loading="submitting" :disabled="submitting">
          {{ t('password.submit') }}
        </el-button>
      </el-form>
    </el-card>
  </div>
</template>

<style scoped>
.field-hint {
  width: 100%;
  margin-top: 4px;
  color: var(--app-text-muted);
  font-size: var(--app-font-xs);
}

.password-card {
  max-width: 520px;
}
</style>
