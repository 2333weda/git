<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { api } from '../api';

const form = reactive({});
const keys = reactive({});
const loading = ref(false);
const saving = ref(false);

const LABELS = {
  MIN_SLOT_MINUTES: '时隙粒度（分钟）',
  MAX_DURATION_MINUTES: '单次最长（分钟）',
  GAP_MINUTES: '前后间隔（分钟）',
  BOOKING_WINDOW_DAYS: '可预约窗口（天）',
  NO_SHOW_MINUTES: '签到宽限（分钟）',
  SUSPEND_THRESHOLD: '停权阈值（次/90 天）',
  SUSPEND_DAYS: '停权天数',
  CREDIT_INIT: '初始信用分',
  CREDIT_NO_SHOW: '爽约扣分',
  LOG_RETENTION_DAYS: '日志保留（天）',
};

async function load() {
  loading.value = true;
  try {
    const data = await api.rules();
    Object.assign(keys, data.keys);
    Object.assign(form, data.rules);
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    loading.value = false;
  }
}

async function save() {
  saving.value = true;
  try {
    await api.updateRules({ ...form });
    ElMessage.success('规则已保存，立即生效');
    load();
  } catch (err) {
    ElMessage.error(err.message);
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<template>
  <div class="card">
    <el-alert
      type="warning"
      :closable="false"
      title="规则参数影响所有预约校验，修改会写操作日志。场地管理员只读，学院管理员可改。"
      style="margin-bottom: 16px"
    />
    <el-form v-loading="loading" label-width="180px" style="max-width: 520px">
      <el-form-item v-for="(range, key) in keys" :key="key" :label="LABELS[key] || key">
        <el-input-number v-model="form[key]" :min="range[0]" :max="range[1]" :step="key.startsWith('CREDIT') ? 5 : 1" />
        <span style="margin-left: 8px; color: #94a3b8">{{ key }}</span>
      </el-form-item>
      <el-form-item>
        <el-button type="primary" :loading="saving" @click="save">保存规则</el-button>
        <el-button @click="load">重置</el-button>
      </el-form-item>
    </el-form>
  </div>
</template>
